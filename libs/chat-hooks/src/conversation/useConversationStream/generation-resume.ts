import {
  BackgroundGenerationStatus,
  type Conversation,
  MessageRole,
  type Message,
  type StreamChunk,
} from '@epam/ai-dial-chat-shared';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { readSseEvents } from '../../shared/read-sse-events';
import { safeDecodeURI } from '../../shared/string-utils';
import {
  DEFAULT_GENERATION_INTERRUPTED_ERROR_MESSAGE,
  DEFAULT_GENERATION_PERSISTENCE_ERROR_MESSAGE,
  GenerationPersistenceError,
  type GenerationPersistenceTerminalMarker,
} from '../create-chat-stream-api';
import { applyChunkToMessages } from './apply-chunk';
import {
  type BufferedGeneration,
  restoreBufferedMessage,
} from './buffered-generation';
import { getConversationPath } from './conversation-path';
import type { ConversationStreamTransport } from './conversation-stream.types';
import type { FrameScheduler } from './frame-scheduler';
import {
  saveUnsavedAnswer,
  UNAUTHORIZED_STATUS,
  UnsavedAnswerRecoveryStatus,
} from './unsaved-answer-recovery';

/**
 * True when the assistant message carries anything the backend's finalize save
 * would have written. Text alone is not enough to tell a finished response from
 * the start-state placeholder: an image-generation answer settles with an empty
 * `content` and only `custom_content.attachments`, and a stage-only or
 * form-only answer is just as text-free.
 */
export const hasGeneratedPayload = (message: Message): boolean => {
  const customContent = message.custom_content;
  return (
    !!message.content ||
    message.responseId != null ||
    !!customContent?.attachments?.length ||
    !!customContent?.stages?.length ||
    !!customContent?.annotations?.length ||
    !!customContent?.form_schema ||
    !!message.custom_fields?.configuration ||
    customContent?.state != null
  );
};

/**
 * Index of the conversation's message that a background generation is still
 * producing (`backgroundGeneration.status` is `pending`), or -1. It can sit
 * anywhere, e.g. before a model-changed status message.
 */
export const findPendingBackgroundMessageIndex = (
  conversation: Conversation,
): number =>
  conversation.messages.findIndex(
    (message) =>
      message.backgroundGeneration?.status ===
      BackgroundGenerationStatus.Pending,
  );

/**
 * Index of the conversation's message whose `foregroundGeneration` marker is still live
 * at `now` (its `expiresAt` is later), or -1. A live marker means the answer is being
 * generated in another tab, on another device, or by another participant.
 * @param conversation - conversation to inspect
 * @param now - the client's clock, epoch ms
 */
export const findLiveForegroundMessageIndex = (
  conversation: Conversation,
  now: number = Date.now(),
): number =>
  conversation.messages.findIndex(
    (message) =>
      message.foregroundGeneration != null &&
      now < message.foregroundGeneration.expiresAt,
  );

/**
 * True when the conversation has a pending background message, or its last
 * message is an unresolved assistant placeholder: the backend only persists a
 * conversation at generation start (empty placeholder) and at generation end
 * (final content, or a partial flagged `streamErrorMessage`/`wasStoppedByUser`).
 * This can mean generation is still active elsewhere, or that its terminal save
 * failed.
 */
export const isAwaitingGenerationResume = (
  conversation: Conversation,
): boolean => {
  if (findPendingBackgroundMessageIndex(conversation) !== -1) return true;
  if (findLiveForegroundMessageIndex(conversation) !== -1) return true;
  const lastMessage = conversation.messages[conversation.messages.length - 1];
  return (
    !!lastMessage &&
    lastMessage.role === MessageRole.Assistant &&
    !hasGeneratedPayload(lastMessage) &&
    lastMessage.streamErrorMessage == null &&
    !lastMessage.wasStoppedByUser
  );
};

/*
 * Fallback-path safety net only (`runWatch`). The generic conversation-watch
 * channel has no guarantee it will ever emit again for a given path, so that
 * path bounds its wait. `runAttach` deliberately has no such timeout: it is
 * a direct subscription to the generation's own lifecycle (kept alive by the
 * backend's periodic SSE keepalive), so it naturally ends when a genuine
 * terminal event arrives — imposing an arbitrary cutoff there would abandon
 * (and visibly erase the progress of) a legitimately long-running generation
 * such as a multi-stage agent/Deep Research run ([#8494](https://github.com/epam/ai-dial-chat/issues/8494)).
 */
const GENERATION_RESUME_WATCH_TIMEOUT_MS = 5 * 60 * 1000;

/*
 * Delay added after a live foreground marker's `expiresAt` before the watch
 * re-reads the conversation, so a slightly slow client clock never re-reads
 * while the marker still holds it. Also the shortest re-read delay, which keeps
 * a clock that disagrees with the server's from re-reading in a tight loop.
 */
const FOREGROUND_EXPIRY_RECHECK_GRACE_MS = 1000;

/**
 * `BufferedGeneration.generationId` for a resumed (not locally-started)
 * generation. `restoreBufferedGeneration`/`startStream`'s `onChunk` staleness
 * checks never compare against this value — a resume never sets
 * `activeGenerationIdRef` — so any stable placeholder works; it exists only
 * so the buffer entry has a value to carry.
 */
const RESUME_BUFFER_GENERATION_ID = 'awaiting-resume';

/*
 * Retry delays for the conversation re-fetch that follows an interrupted
 * stream: six attempts over ~31 s, covering a network that rejoins a few
 * seconds after the device wakes, without leaving the composer blocked
 * indefinitely when it never does.
 */
export const RECOVERY_REFETCH_DELAYS_MS = [1000, 2000, 4000, 8000, 16000];

/** Resolves after `delayMs`, or as soon as the browser reports it is back online. */
const waitForRetry = (delayMs: number): Promise<void> =>
  new Promise<void>((resolve) => {
    const hasWindow = typeof window !== 'undefined';
    const handleReady = () => {
      clearTimeout(timer);
      if (hasWindow) window.removeEventListener('online', handleReady);
      resolve();
    };
    const timer = setTimeout(handleReady, delayMs);
    if (hasWindow) window.addEventListener('online', handleReady);
  });

/**
 * Returns the conversation from `load`, retrying rejected attempts — and
 * results `isPending` flags as not yet settled — on the
 * {@link RECOVERY_REFETCH_DELAYS_MS} schedule; `null` once every attempt has
 * failed or stayed pending, or `shouldStop` turns true between attempts.
 */
export const fetchConversationForRecovery = async (
  load: () => Promise<Conversation>,
  shouldStop: () => boolean,
  isPending?: (conversation: Conversation) => boolean,
): Promise<Conversation | null> => {
  for (
    let attempt = 0;
    attempt <= RECOVERY_REFETCH_DELAYS_MS.length;
    attempt++
  ) {
    if (shouldStop()) return null;
    try {
      const conversation = await load();
      if (!isPending?.(conversation)) return conversation;
    } catch {
      /* Retried below, like a pending result. */
    }
    if (attempt === RECOVERY_REFETCH_DELAYS_MS.length) return null;
    await waitForRetry(RECOVERY_REFETCH_DELAYS_MS[attempt]);
  }
  return null;
};

/** One event on the `attachToGeneration` SSE stream (`generation-live-replay`). */
interface GenerationAttachErrorEvent {
  type: 'error';
  message?: string;
  errorType?: string;
  /** HTTP status of a rejected terminal save, when it raised one. */
  status?: number;
  /** Error text the rejected save of a failed answer carried. */
  streamErrorMessage?: string;
  /** Set when the rejected save recorded a user stop. */
  wasStoppedByUser?: boolean;
}

type GenerationAttachEvent =
  | { type: 'snapshot'; message: Message; generationId?: string }
  | { type: 'chunk'; chunk: StreamChunk }
  | { type: 'done' }
  | GenerationAttachErrorEvent
  | { type: 'stopped' };

/** The terminal markers a rejected save of an unfinished answer carried, if any. */
const terminalMarkerOf = (
  event: GenerationAttachErrorEvent,
): GenerationPersistenceTerminalMarker | undefined => {
  if (event.wasStoppedByUser) return { wasStoppedByUser: true };
  if (event.streamErrorMessage != null) {
    return { streamErrorMessage: event.streamErrorMessage };
  }
  return undefined;
};

/** Internal options a resume started by the stream hook itself passes; the public API passes none. */
export interface ResumeGenerationOptions {
  /** Initial buffered message, used instead of the stored placeholder — the live partial answer a dropped stream had already shown. */
  seedMessage?: Message;
  /** Called once when the resume has resolved or lost ownership of the path to a newer generation. */
  onSettled?: () => void;
  /** Resumes even though the path is already in `resumingPathsRef`, for a caller that reserved it itself. */
  skipDedupe?: boolean;
  /**
   * Takes the `generationId` the attach `snapshot` carries so Stop can reach a resumed
   * non-background generation. Set only by the public entry point: stream recovery
   * already knows its local id, and the conflict handover keeps Stop unavailable.
   */
  trackAttachGenerationId?: boolean;
  /**
   * Releases the chat and shows an unresolved placeholder as interrupted once nothing is
   * producing the answer here (attach unavailable, stored copy still the placeholder). Set
   * only by the public entry point: stream recovery and the conflict handover know a
   * generation exists, so they keep their own behaviour.
   */
  shouldMarkOrphanedAsInterrupted?: boolean;
}

/** Host-owned state {@link createResumeIfAwaitingGeneration} reads/writes through. */
export interface ResumeIfAwaitingGenerationDeps {
  transport: ConversationStreamTransport;
  setConversation: Dispatch<SetStateAction<Conversation | null>>;
  conversationRef: MutableRefObject<Conversation | null>;
  resumingPathsRef: MutableRefObject<Set<string>>;
  bufferedGenerationsRef: MutableRefObject<Map<string, BufferedGeneration>>;
  addStreamingPath: (path: string) => void;
  removeStreamingPath: (path: string) => void;
  isPathDisplayed: (path: string) => boolean;
  generationPersistenceErrorMessage?: string;
  /** Host-translated text shown on a placeholder nothing is producing. Defaults to {@link DEFAULT_GENERATION_INTERRUPTED_ERROR_MESSAGE}. */
  generationInterruptedMessage?: string;
  /** Records a terminal read failure and its guarded read-only retry. */
  onReloadError?: (
    path: string,
    retry: () => Promise<void>,
    isCurrent: () => boolean,
  ) => void;
  /** Clears a previous read failure after reconciliation. */
  onReloadSuccess?: (path: string) => void;
  /** When set, replayed chunks are published at most once per frame through it. */
  frameScheduler?: FrameScheduler;
  /**
   * Generation ids the user stopped. A resumed background generation in this set
   * ignores further replayed chunks (DIAL Core does not always honour the cancel), and
   * its id is removed when the resume settles.
   */
  stoppedGenerationIdsRef?: MutableRefObject<Set<string>>;
  /** Records the id an attach `snapshot` supplied for `path`, so the host can offer Stop for it. */
  rememberResumedGenerationId?: (path: string, generationId: string) => void;
  /**
   * Drops that id again once the resume no longer owns an attached generation. Compare-and-clear:
   * the host removes the entry only while it still holds `generationId`.
   */
  forgetResumedGenerationId?: (path: string, generationId: string) => void;
}

/**
 * Builds `resumeIfAwaitingGeneration`: a hard refresh mid-generation loads a
 * conversation whose last message is the backend's empty start-state
 * placeholder (no incremental save exists to show partial content). Rather
 * than leaving that static and forever empty, this marks the path as
 * streaming — for free, reusing the same typing indicator and any
 * `isStreaming` guards a composed handlers hook already applies — and
 * attaches to the backend's live replay of the in-flight generation
 * (`transport.attachToGeneration`), showing the assistant message populate
 * progressively. It falls back to watching the conversation's generic
 * resource-update channel (`transport.watchConversation`) until the
 * backend's finalize save resolves the placeholder whenever attach is
 * unavailable or ends without a terminal event.
 */
export const createResumeIfAwaitingGeneration = ({
  transport,
  setConversation,
  conversationRef,
  resumingPathsRef,
  bufferedGenerationsRef,
  addStreamingPath,
  removeStreamingPath,
  isPathDisplayed,
  generationPersistenceErrorMessage = DEFAULT_GENERATION_PERSISTENCE_ERROR_MESSAGE,
  generationInterruptedMessage = DEFAULT_GENERATION_INTERRUPTED_ERROR_MESSAGE,
  frameScheduler,
  stoppedGenerationIdsRef,
  rememberResumedGenerationId,
  forgetResumedGenerationId,
  onReloadError,
  onReloadSuccess,
}: ResumeIfAwaitingGenerationDeps) => {
  return (
    currentConversationId: string,
    conversation: Conversation,
    options: ResumeGenerationOptions = {},
  ): void => {
    if (!isAwaitingGenerationResume(conversation)) {
      options.onSettled?.();
      return;
    }

    const conversationPath = getConversationPath(currentConversationId);
    /* Another resume already owns this path and will settle it. */
    if (!options.skipDedupe && resumingPathsRef.current.has(conversationPath))
      return;
    resumingPathsRef.current.add(conversationPath);
    addStreamingPath(conversationPath);

    const pendingBackgroundIndex =
      findPendingBackgroundMessageIndex(conversation);
    const isBackground = pendingBackgroundIndex !== -1;
    /* Another tab, device or participant is generating this message (`foregroundGeneration`). */
    const liveForegroundIndex = isBackground
      ? -1
      : findLiveForegroundMessageIndex(conversation);
    let messageIndex = conversation.messages.length - 1;
    if (isBackground) {
      messageIndex = pendingBackgroundIndex;
    } else if (liveForegroundIndex !== -1) {
      messageIndex = liveForegroundIndex;
    }
    const resumedBuffer: BufferedGeneration = {
      generationId: RESUME_BUFFER_GENERATION_ID,
      messageIndex,
      message: options.seedMessage ?? conversation.messages[messageIndex],
    };
    bufferedGenerationsRef.current.set(conversationPath, resumedBuffer);
    const ownsBuffer = () =>
      bufferedGenerationsRef.current.get(conversationPath) === resumedBuffer;
    const backgroundGenerationId = isBackground
      ? conversation.messages[messageIndex].backgroundGeneration?.generationId
      : undefined;
    /* The id an attach `snapshot` supplied for a non-background generation, while this resume owns it. */
    let attachGenerationId: string | undefined;
    const isStoppedByUser = () => {
      const stoppableId = backgroundGenerationId ?? attachGenerationId;
      return (
        stoppableId != null &&
        (stoppedGenerationIdsRef?.current.has(stoppableId) ?? false)
      );
    };
    const rememberAttachGenerationId = (generationId?: string) => {
      if (
        !options.trackAttachGenerationId ||
        isBackground ||
        generationId == null ||
        !ownsBuffer()
      ) {
        return;
      }
      attachGenerationId = generationId;
      rememberResumedGenerationId?.(conversationPath, generationId);
    };
    /* Safe to call repeatedly: only the first call after a `remember` reaches the host. */
    const forgetAttachGenerationId = () => {
      if (attachGenerationId == null) return;
      const generationId = attachGenerationId;
      attachGenerationId = undefined;
      stoppedGenerationIdsRef?.current.delete(generationId);
      forgetResumedGenerationId?.(conversationPath, generationId);
    };
    /*
     * A live marker names the generation, so Stop can reach it even when this page cannot
     * attach to it (another principal or instance); an attach snapshot's id replaces it.
     */
    if (liveForegroundIndex !== -1) {
      rememberAttachGenerationId(
        conversation.messages[liveForegroundIndex].foregroundGeneration
          ?.generationId,
      );
    }

    /*
     * Nothing is left to preserve and nothing is producing the answer: the stored
     * copy still ends this turn in the unresolved placeholder, and the page holds
     * no content for it. A pending background message is a running Core job.
     */
    const isOrphanedPlaceholder = (result?: Conversation): boolean =>
      !!options.shouldMarkOrphanedAsInterrupted &&
      !isBackground &&
      !!result &&
      result.messages.length - 1 === messageIndex &&
      findPendingBackgroundMessageIndex(result) === -1 &&
      findLiveForegroundMessageIndex(result) === -1 &&
      isAwaitingGenerationResume(result) &&
      !hasGeneratedPayload(resumedBuffer.message);

    const labelInterrupted = () => {
      resumedBuffer.message = {
        ...resumedBuffer.message,
        streamErrorMessage: generationInterruptedMessage,
      };
    };

    /* Releases the chat and labels the placeholder, keeping ownership so the watch can still deliver the answer. */
    const showInterrupted = () => {
      if (!ownsBuffer()) return;
      labelInterrupted();
      resumingPathsRef.current.delete(conversationPath);
      removeStreamingPath(conversationPath);
      forgetAttachGenerationId();
      if (!isPathDisplayed(conversationPath)) return;
      setConversation((prev) => {
        if (!prev || !ownsBuffer() || !isPathDisplayed(conversationPath))
          return prev;
        const next = restoreBufferedMessage(prev, resumedBuffer);
        conversationRef.current = next;
        return next;
      });
    };

    const finish = (result?: Conversation, persistenceFailed = false) => {
      frameScheduler?.flush(conversationPath);
      if (backgroundGenerationId != null) {
        stoppedGenerationIdsRef?.current.delete(backgroundGenerationId);
      }
      forgetAttachGenerationId();
      if (!ownsBuffer()) return;
      resumingPathsRef.current.delete(conversationPath);
      removeStreamingPath(conversationPath);
      /*
       * A reload that still shows a pending background message is not a lost
       * save: the job is still running in DIAL Core, so no warning is shown.
       * Nothing resumes it from here; the stored message stays pending until
       * the conversation is opened again.
       */
      const placeholderReload =
        !isBackground &&
        result &&
        result.messages.length - 1 === messageIndex &&
        isAwaitingGenerationResume(result) &&
        hasGeneratedPayload(resumedBuffer.message);
      if (persistenceFailed || placeholderReload) {
        resumedBuffer.message = {
          ...resumedBuffer.message,
          streamErrorMessage: generationPersistenceErrorMessage,
        };
        if (isPathDisplayed(conversationPath)) {
          setConversation((prev) => {
            if (!prev || !ownsBuffer() || !isPathDisplayed(conversationPath))
              return prev;
            const next = restoreBufferedMessage(prev, resumedBuffer);
            conversationRef.current = next;
            return next;
          });
        }
        return;
      }
      bufferedGenerationsRef.current.delete(conversationPath);
      if (result && isPathDisplayed(conversationPath)) {
        const isOrphaned = isOrphanedPlaceholder(result);
        if (isOrphaned) labelInterrupted();
        const displayed = isOrphaned
          ? restoreBufferedMessage(result, resumedBuffer)
          : result;
        setConversation(displayed);
        conversationRef.current = displayed;
      }
    };

    const finalCheck = async () => {
      if (!ownsBuffer()) return;
      try {
        const result = await transport.getConversation(
          safeDecodeURI(currentConversationId),
        );
        if (!ownsBuffer()) return;
        onReloadSuccess?.(conversationPath);
        finish(result);
      } catch {
        if (!ownsBuffer()) return;
        frameScheduler?.flush(conversationPath);
        resumingPathsRef.current.delete(conversationPath);
        removeStreamingPath(conversationPath);
        if (backgroundGenerationId != null) {
          stoppedGenerationIdsRef?.current.delete(backgroundGenerationId);
        }
        forgetAttachGenerationId();
        onReloadError?.(conversationPath, finalCheck, ownsBuffer);
      }
    };

    const applySnapshot = (message: Message) => {
      frameScheduler?.cancel(conversationPath);
      if (!ownsBuffer()) return;
      resumedBuffer.message = message;
      if (!isPathDisplayed(conversationPath)) return;
      setConversation((prev) => {
        if (!prev || !ownsBuffer() || !isPathDisplayed(conversationPath))
          return prev;
        const next = restoreBufferedMessage(prev, resumedBuffer);
        conversationRef.current = next;
        return next;
      });
    };

    const publishBuffer = () =>
      setConversation((prev) => {
        if (!prev || !ownsBuffer() || !isPathDisplayed(conversationPath))
          return prev;
        const next = restoreBufferedMessage(prev, resumedBuffer);
        conversationRef.current = next;
        return next;
      });

    const applyAttachChunk = (chunk: StreamChunk) => {
      if (!ownsBuffer() || isStoppedByUser()) return;
      const updated = applyChunkToMessages([resumedBuffer.message], 0, chunk);
      if (updated) resumedBuffer.message = updated[0];
      if (!isPathDisplayed(conversationPath)) return;
      if (frameScheduler) {
        frameScheduler.schedule(conversationPath, publishBuffer);
        return;
      }
      publishBuffer();
    };

    /*
     * Watch for a terminal update via the generic conversation-update SSE
     * channel and re-check `isAwaitingGenerationResume` — the pre-existing
     * behavior, unchanged, and the fallback whenever attach can't be used
     * (older backend during a rollout, attach opened but ended without a
     * terminal event, or its own timeout elapsed).
     */
    const runWatch = async () => {
      const watchController = new AbortController();
      let stream: ReadableStream<Uint8Array>;
      try {
        stream = await transport.watchConversation(
          conversationPath,
          watchController.signal,
        );
      } catch {
        await finalCheck();
        return;
      }

      /*
       * The watch only reports updates made after it subscribed, so a
       * generation that finished between the caller's last read and this
       * subscription would otherwise wait out the whole timeout. Events
       * arriving meanwhile stay buffered in the stream.
       */
      let initialCheck: Conversation | undefined;
      try {
        const current = await transport.getConversation(
          safeDecodeURI(currentConversationId),
        );
        if (!isAwaitingGenerationResume(current)) {
          watchController.abort();
          void stream.cancel().catch(() => undefined);
          finish(current);
          return;
        }
        if (isOrphanedPlaceholder(current)) showInterrupted();
        initialCheck = current;
      } catch {
        // Keep watching: a later update or the final check resolves it.
      }

      let resolved = false;
      const timeoutId = window.setTimeout(() => {
        watchController.abort();
      }, GENERATION_RESUME_WATCH_TIMEOUT_MS);

      /*
       * A live foreground marker stops holding the conversation when it
       * expires, but expiry writes nothing, so the watch gets no update for it
       * (a Stop only shortens the expiry, [#9370](https://github.com/epam/ai-dial-chat/issues/9370)). Re-read once at that moment,
       * and again for every newer expiry a reload reports, instead of waiting
       * out the watch timeout. A marker that is still live then keeps the chat
       * blocked exactly as before.
       */
      let expiryTimerId: number | undefined;
      let scheduledExpiresAt = 0;
      const scheduleExpiryRecheck = (
        reloaded: Conversation,
        isFromExpiryRecheck = false,
      ) => {
        /*
         * A re-read's own timer has already fired, and a newer timer may belong
         * to a watch update that arrived while that read was in flight.
         */
        if (!isFromExpiryRecheck) window.clearTimeout(expiryTimerId);
        const markerIndex = findLiveForegroundMessageIndex(reloaded);
        if (markerIndex === -1) return;
        const expiresAt =
          reloaded.messages[markerIndex].foregroundGeneration?.expiresAt;
        if (expiresAt == null) return;
        /* A re-read that finds the same expiry still live is left to the watch, so it cannot loop. */
        if (isFromExpiryRecheck && expiresAt <= scheduledExpiresAt) return;
        scheduledExpiresAt = expiresAt;
        window.clearTimeout(expiryTimerId);
        const delay = Math.max(
          expiresAt - Date.now() + FOREGROUND_EXPIRY_RECHECK_GRACE_MS,
          FOREGROUND_EXPIRY_RECHECK_GRACE_MS,
        );
        expiryTimerId = window.setTimeout(async () => {
          if (resolved || !ownsBuffer()) return;
          try {
            const result = await transport.getConversation(
              safeDecodeURI(currentConversationId),
            );
            if (resolved || !ownsBuffer()) return;
            if (!isAwaitingGenerationResume(result)) {
              resolved = true;
              watchController.abort();
              void stream.cancel().catch(() => undefined);
              finish(result);
              return;
            }
            /* The marker is gone but no answer was stored: release the chat as at the start of the watch. */
            if (isOrphanedPlaceholder(result)) showInterrupted();
            scheduleExpiryRecheck(result, true);
          } catch {
            // Keep watching: a later update or the watch timeout resolves it.
          }
        }, delay);
      };
      /* Without the first re-read, the marker the caller saw still gives an expiry to follow. */
      if (initialCheck) scheduleExpiryRecheck(initialCheck);
      else if (liveForegroundIndex !== -1) scheduleExpiryRecheck(conversation);

      try {
        await readSseEvents<{ action?: string }>(stream, async (event) => {
          if (event?.action !== 'UPDATE') return false;

          try {
            const result = await transport.getConversation(
              safeDecodeURI(currentConversationId),
            );
            if (resolved) return true;
            if (!isAwaitingGenerationResume(result)) {
              finish(result);
              resolved = true;
              return true;
            }
            scheduleExpiryRecheck(result);
          } catch {
            // Keep watching until stream ends or timeout.
          }
          return false;
        });
      } finally {
        window.clearTimeout(timeoutId);
        window.clearTimeout(expiryTimerId);
      }

      /*
       * Timed out or the stream ended without a qualifying event: do one
       * last check before giving up, so regenerate/edit become available
       * again either way.
       */
      if (!resolved) await finalCheck();
    };

    /*
     * A save the backend's credentials could not store gets one recovery save from
     * here, as a stream started in this tab does (`chat-hooks-conversation-stream`);
     * any other persistence failure keeps the answer with the warning.
     */
    const settlePersistenceFailure = async (
      event: GenerationAttachErrorEvent,
      generationId: string | undefined,
    ) => {
      const { saveConversation } = transport;
      /* `finish` alone may settle a buffer a newer generation took over: it never touches that one's path state. */
      if (
        event.status !== UNAUTHORIZED_STATUS ||
        generationId == null ||
        !saveConversation ||
        !ownsBuffer()
      ) {
        finish(undefined, true);
        return;
      }
      /* Streaming ends now; the answer stays buffered and displayed while it saves. */
      frameScheduler?.flush(conversationPath);
      resumingPathsRef.current.delete(conversationPath);
      removeStreamingPath(conversationPath);
      const result = await saveUnsavedAnswer({
        conversationId: safeDecodeURI(currentConversationId),
        conversationPath,
        generationId,
        buffered: resumedBuffer,
        terminalMarker: terminalMarkerOf(event),
        getConversation: (conversationId) =>
          transport.getConversation(conversationId),
        saveConversation: saveConversation.bind(transport),
        isAwaitingResume: isAwaitingGenerationResume,
        isCurrent: ownsBuffer,
      });
      if (result.status === UnsavedAnswerRecoveryStatus.Saved) {
        finish(result.conversation);
        return;
      }
      finish(undefined, result.status === UnsavedAnswerRecoveryStatus.Failed);
    };

    /*
     * Attaches to the backend's live replay of the in-flight generation, if
     * one is available. Waits indefinitely for a genuine terminal event —
     * see the note on `GENERATION_RESUME_WATCH_TIMEOUT_MS` above for why no
     * timeout is imposed here. Returns `true` when a terminal event arrived
     * (ending in a `finalCheck`), or `false` when the caller should fall
     * back to `runWatch` (attach couldn't open at all, or its stream ended
     * — e.g. a network drop or backend restart — without ever seeing one).
     */
    const runAttach = async (): Promise<boolean> => {
      const attachController = new AbortController();
      let stream: ReadableStream<Uint8Array>;
      try {
        stream = await transport.attachToGeneration(
          conversationPath,
          attachController.signal,
        );
      } catch {
        return false;
      }

      let sawTerminal = false;
      let persistenceError: GenerationAttachErrorEvent | undefined;
      let snapshotGenerationId: string | undefined;
      await readSseEvents<GenerationAttachEvent>(stream, (event) => {
        if (!ownsBuffer()) return true;
        switch (event.type) {
          case 'snapshot':
            snapshotGenerationId = event.generationId;
            rememberAttachGenerationId(event.generationId);
            applySnapshot(event.message);
            return false;
          case 'chunk':
            applyAttachChunk(event.chunk);
            return false;
          case 'done':
          case 'error':
          case 'stopped':
            if (
              event.type === 'error' &&
              event.errorType === GenerationPersistenceError.type
            ) {
              persistenceError = event;
            }
            sawTerminal = true;
            return true;
        }
      });

      if (sawTerminal) {
        if (persistenceError) {
          await settlePersistenceFailure(
            persistenceError,
            snapshotGenerationId,
          );
        } else {
          await finalCheck();
        }
        return true;
      }
      /* The watch fallback cannot prove this instance still runs the generation, so Stop goes away. */
      forgetAttachGenerationId();
      return !ownsBuffer();
    };

    /* `finish` has already run (or ownership was lost) by the time either run returns. */
    const resume = async () => {
      try {
        const handled = await runAttach();
        if (!handled) await runWatch();
      } finally {
        options.onSettled?.();
      }
    };
    void resume();
  };
};
