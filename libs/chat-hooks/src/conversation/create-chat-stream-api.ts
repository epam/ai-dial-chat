import type { SendCompletionDtoModeEnum } from '@epam/ai-dial-chat-api-client';
import type {
  MessageCustomContent,
  StreamChunk,
} from '@epam/ai-dial-chat-shared';
import { BUDGET_HEADER } from '../api-transport/create-budget-header-middleware';
import {
  CsrfReplayStatus,
  readResponseBody,
  replayWithFreshCsrfToken,
  type CsrfRecoveryCallbacks,
} from '../api-transport/csrf-replay';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/** Status the completion endpoint returns when the conversation is already generating. */
const GENERATION_CONFLICT_STATUS = 409;

/**
 * Status the completion endpoint returns when DIAL Core cannot find the selected
 * agent (unpublished or deleted). 403 is deliberately not mapped: the CSRF
 * guard also answers 403, which must not read as an unavailable agent.
 */
const DEPLOYMENT_NOT_FOUND_STATUS = 404;

/** Safe fallback for hosts that do not supply a translated persistence warning. */
export const DEFAULT_GENERATION_PERSISTENCE_ERROR_MESSAGE =
  'The response could not be saved. It is still shown here, but may be lost if you reload or leave this page. Copy it before continuing.';

/** Safe fallback for hosts that do not supply a translated interrupted-generation text. */
export const DEFAULT_GENERATION_INTERRUPTED_ERROR_MESSAGE =
  'No answer was received for this message. The response may have been interrupted. Try again.';

/** Terminal markers the rejected write of a stopped, aborted, or failed answer carried. */
export interface GenerationPersistenceTerminalMarker {
  /** Error text the failed write stored; `''` asks the host for its localized fallback. */
  streamErrorMessage?: string;
  /** `true` when the rejected write recorded a user stop. */
  wasStoppedByUser?: boolean;
}

/** Identifies a failed terminal save independently of the model's generation outcome. */
export class GenerationPersistenceError extends Error {
  static readonly type = 'conversation_save_failed';

  /** HTTP status of the rejected terminal write, when the backend reported one. */
  readonly status?: number;

  /** Terminal markers of an answer that did not complete; `undefined` for a completed one. */
  readonly terminalMarker?: GenerationPersistenceTerminalMarker;

  /**
   * Creates the error with the default persistence message.
   * @param status - HTTP status of the rejected terminal write, if known
   * @param terminalMarker - markers the rejected write of an answer that did not complete carried
   */
  constructor(
    status?: number,
    terminalMarker?: GenerationPersistenceTerminalMarker,
  ) {
    super(DEFAULT_GENERATION_PERSISTENCE_ERROR_MESSAGE);
    this.name = 'GenerationPersistenceError';
    this.status = status;
    this.terminalMarker = terminalMarker;
  }
}

/** Fallback text of a {@link GenerationConflictError} when no message is supplied. */
export const DEFAULT_GENERATION_CONFLICT_MESSAGE =
  'A response is already being generated in this conversation. Wait for it to finish before sending another message.';

/**
 * Reported through `onError` when the backend rejects a completion because
 * another generation is already active on the same conversation — what a
 * second browser tab of the same session hits when it submits into a
 * conversation the first tab is still generating. Distinct from a generic
 * transport failure so callers can present it as an expected state.
 */
export class GenerationConflictError extends Error {
  constructor(message: string = DEFAULT_GENERATION_CONFLICT_MESSAGE) {
    super(message);
    this.name = 'GenerationConflictError';
  }
}

/** Fallback text of a {@link DeploymentUnavailableError} when no message is supplied. */
export const DEFAULT_DEPLOYMENT_UNAVAILABLE_MESSAGE =
  'This agent is no longer available. It may have been unpublished or deleted.';

/**
 * Reported through `onError` when the backend rejects a completion because the
 * selected agent cannot be used — unpublished or deleted. Distinct from a generic transport failure so callers can tell the
 * user why the answer did not arrive instead of showing a generic error.
 */
export class DeploymentUnavailableError extends Error {
  constructor(message: string = DEFAULT_DEPLOYMENT_UNAVAILABLE_MESSAGE) {
    super(message);
    this.name = 'DeploymentUnavailableError';
  }
}

/**
 * Reported through `onError` when DIAL Core itself signals a failure with an
 * in-band `{ error: { message, display_message? } }` SSE chunk. Its `message`
 * is upstream text intended for the user — the chunk's `display_message` when
 * present, else its `message` — unlike a transport failure (failed `fetch`, non-OK
 * status, broken stream), whose message is technical detail. A custom
 * transport raises this for any user-facing upstream error text.
 */
export class StreamUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StreamUpstreamError';
  }
}

/**
 * Reported through `onError` when the network connection carrying a
 * completion stream is lost (a rejected `fetch`, or a read that fails after a
 * 2xx response) or goes silent past the idle timeout — what a laptop sleep or
 * a phone lock mid-generation produces. The backend-owned generation may
 * still be running, so the caller can recover it rather than treat the
 * response as failed. `cause` holds the original error, when there is one.
 */
export class StreamInterruptedError extends Error {
  constructor(cause?: unknown) {
    super('The completion stream was interrupted', { cause });
    this.name = 'StreamInterruptedError';
  }
}

/** Thrown when the Stop endpoint answers with a non-OK status. */
export class StopCompletionError extends Error {
  /** HTTP status of the rejected Stop request. */
  readonly status: number;

  constructor(status: number) {
    super(`stopCompletion failed: ${status}`);
    this.name = 'StopCompletionError';
    this.status = status;
  }
}

/*
 * Three backend keepalive intervals (15 s each): one lost or late keepalive
 * plus jitter never trips it, while a dead socket is still caught promptly.
 */
export const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 45_000;

/** Callbacks {@link streamCompletion} reports streamed completion events through. */
export interface ChatStreamCompletionOptions {
  onChunk: (chunk: StreamChunk) => void;
  onComplete: () => void;
  onError: (error: Error) => void;
  signal?: AbortSignal;
}

/**
 * Host callbacks that let a completion or stop request recover from a stale CSRF token — the
 * same four `createUnauthorizedMiddleware` takes for generated-client calls.
 */
export type ChatStreamCsrfRecovery = CsrfRecoveryCallbacks;

/** Host capabilities {@link createChatStreamApi} needs to stream and stop completions. */
export interface CreateChatStreamApiDeps {
  /** Returns the currently held CSRF token, or `null` when none is set. */
  getCsrfToken: () => string | null;
  /** Stores a CSRF token captured from a response header. */
  setCsrfToken: (token: string | null) => void;
  /** Base path for the completion/stop endpoints, e.g. `/api/v1/conversations`. */
  completionsBasePath: string;
  /** Resolves the caller's current timezone, attached as `X-Timezone` when non-empty. */
  getTimezone?: () => string | undefined;
  /** Resolves the caller's current UI language, attached as `X-Lang` when non-empty. */
  getLanguage?: () => string | undefined;
  /** Resolves the picked package id, attached as `X-DIAL-BUDGET` when non-null. Read when each request starts. */
  getBudget?: () => string | null;
  /**
   * Signs the user out on a `401` and replays a request once with a fresh token when the backend
   * answers `403` with an invalid-CSRF body. Without it both answers are reported as plain transport failures.
   */
  csrfRecovery?: ChatStreamCsrfRecovery;
  /** `fetch` implementation to issue requests through. Defaults to the global `fetch`. */
  fetchImpl?: typeof fetch;
  /**
   * How long an open completion stream may go without receiving a byte
   * (keepalive comments included) before it is reported as a
   * {@link StreamInterruptedError}. Defaults to {@link DEFAULT_STREAM_IDLE_TIMEOUT_MS}.
   */
  idleTimeoutMs?: number;
}

/**
 * Watches an open stream for silence. Re-armed on every received byte, and
 * re-checked immediately when the page becomes visible, the network comes
 * back, or the page is restored from the back/forward cache: timers are
 * frozen or throttled while a device sleeps, so waking is exactly when a dead
 * socket has to be noticed. A no-op outside a browser.
 */
const watchStreamIdle = (
  idleTimeoutMs: number,
  onIdle: () => void,
): { touch: () => void; stop: () => void } => {
  let lastByteAt = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let isStopped = false;

  const check = () => {
    if (isStopped) return;
    const idleFor = Date.now() - lastByteAt;
    if (idleFor >= idleTimeoutMs) {
      onIdle();
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(check, idleTimeoutMs - idleFor);
  };
  const handleVisibilityChange = () => {
    if (document.visibilityState === 'visible') check();
  };

  const hasDom =
    typeof window !== 'undefined' && typeof document !== 'undefined';
  if (hasDom) {
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', check);
    window.addEventListener('pageshow', check);
  }
  timer = setTimeout(check, idleTimeoutMs);

  return {
    touch: () => {
      lastByteAt = Date.now();
    },
    stop: () => {
      if (isStopped) return;
      isStopped = true;
      clearTimeout(timer);
      if (hasDom) {
        document.removeEventListener(
          'visibilitychange',
          handleVisibilityChange,
        );
        window.removeEventListener('online', check);
        window.removeEventListener('pageshow', check);
      }
    },
  };
};

/*
 * Matched by name, not `instanceof Error`: an aborted `fetch` rejects with a
 * `DOMException`, which is not an `Error` instance in every runtime.
 */
const isAbortError = (err: unknown): boolean =>
  typeof err === 'object' &&
  err != null &&
  (err as { name?: unknown }).name === 'AbortError';

/**
 * Returns the numeric `status` the backend adds to a persistence error chunk,
 * or `undefined` when it is absent or not a number. `StreamChunk.error`
 * describes DIAL Core's in-band errors, which carry no such field.
 * @param error - the chunk's `error` object
 */
const readErrorStatus = (error: object): number | undefined => {
  const { status } = error as { status?: unknown };
  return typeof status === 'number' ? status : undefined;
};

/**
 * Returns the terminal markers the backend adds to a persistence error chunk
 * for an answer that did not complete, or `undefined` when it carries none.
 * @param error - the chunk's `error` object
 */
const readTerminalMarker = (
  error: object,
): GenerationPersistenceTerminalMarker | undefined => {
  const { streamErrorMessage, wasStoppedByUser } = error as {
    streamErrorMessage?: unknown;
    wasStoppedByUser?: unknown;
  };
  if (wasStoppedByUser === true) return { wasStoppedByUser: true };
  if (typeof streamErrorMessage === 'string') return { streamErrorMessage };
  return undefined;
};

/* An unauthorized error raised by CSRF recovery: the host already signalled sign-in, so it is not a lost connection. */
const isUnauthorizedError = (err: unknown): boolean =>
  typeof err === 'object' &&
  err != null &&
  (err as { status?: unknown }).status === 401;

const parseSSELine = (
  line: string,
  onChunk: (chunk: StreamChunk) => void,
  onError: (error: Error) => void,
): void => {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(':')) return;
  if (!trimmed.startsWith('data: ')) return;

  const data = trimmed.slice(6);
  if (data === '[DONE]') return;

  try {
    const parsed = JSON.parse(data) as StreamChunk;
    if (parsed.error) {
      onError(
        parsed.error.type === GenerationPersistenceError.type
          ? new GenerationPersistenceError(
              readErrorStatus(parsed.error),
              readTerminalMarker(parsed.error),
            )
          : new StreamUpstreamError(
              parsed.error.display_message ?? parsed.error.message,
            ),
      );
      return;
    }
    onChunk(parsed);
  } catch {
    // malformed chunk — skip silently
  }
};

/** DIAL Core completion streaming transport produced by {@link createChatStreamApi}. */
export interface ChatStreamApi {
  streamCompletion: (
    path: string,
    message: string | undefined,
    model: string,
    options: ChatStreamCompletionOptions,
    customContent?: MessageCustomContent,
    generationId?: string,
    mode?: SendCompletionDtoModeEnum,
    messageIndex?: number,
    clientChannelId?: string,
  ) => void;
  stopCompletion: (dto: {
    generationId: string;
    path: string;
    content?: string;
  }) => Promise<void>;
}

/**
 * Builds the streamed-completion transport `apps/chat/src/server-api/chat-stream.api.ts`
 * exposes today: SSE parsing across partial chunks, CSRF header attachment
 * and rotation, and an optional timezone header, backed by an injected
 * `fetch` implementation and base path.
 */
export const createChatStreamApi = (
  deps: CreateChatStreamApiDeps,
): ChatStreamApi => {
  const { completionsBasePath } = deps;
  /*
   * Resolved per-call (not captured once at factory-construction time) so a
   * test's `vi.stubGlobal('fetch', ...)` — applied after this factory is
   * constructed at module load — still takes effect, matching the pre-move
   * implementation's direct global `fetch` reference.
   */
  const doFetch: typeof fetch = (...args) => (deps.fetchImpl ?? fetch)(...args);

  const captureRotatedCsrfToken = (response: Response): void => {
    const rotatedCsrf = response.headers.get('x-csrf-token');
    if (rotatedCsrf) deps.setCsrfToken(rotatedCsrf);
  };

  /* Signs the user out through the host and reports the error it builds, as the generated-client middleware does. */
  const rejectAsUnauthorized = (
    recovery: ChatStreamCsrfRecovery,
    url: string,
  ): never => {
    recovery.notifyUnauthorized(url);
    throw recovery.createUnauthorizedError(url);
  };

  /*
   * Sends a request and, with `csrfRecovery` supplied, signs the user out on a `401` and, when the
   * backend rejects its CSRF token (a session recreated in another tab or after a re-login),
   * refreshes the token and replays the request exactly once. The guard rejects before anything is
   * persisted or generated, so the replay is safe. `buildInit` receives the token to send, so the
   * replay carries the refreshed one. Returns the last attempt's response, with any rotated token
   * already captured.
   */
  const fetchWithCsrfRecovery = async (
    url: string,
    buildInit: (token: string | null) => RequestInit,
  ): Promise<Response> => {
    const recovery = deps.csrfRecovery;
    const sentToken = deps.getCsrfToken();
    const response = await doFetch(url, buildInit(sentToken));
    captureRotatedCsrfToken(response);

    if (recovery == null) return response;
    if (response.status === 401) return rejectAsUnauthorized(recovery, url);
    if (response.status !== 403) return response;
    if (!recovery.isInvalidCsrfErrorBody(await readResponseBody(response))) {
      return response;
    }

    /* Forwarded through closures so a class-based `recovery` keeps its prototype methods and receiver. */
    const replay = await replayWithFreshCsrfToken(
      {
        getCsrfToken: () => deps.getCsrfToken(),
        refreshCsrfToken: () => recovery.refreshCsrfToken(),
        notifyUnauthorized: (failedUrl) =>
          recovery.notifyUnauthorized(failedUrl),
        createUnauthorizedError: (failedUrl) =>
          recovery.createUnauthorizedError(failedUrl),
      },
      {
        url,
        sentToken,
        send: async (token) => {
          const retryResponse = await doFetch(url, buildInit(token));
          captureRotatedCsrfToken(retryResponse);
          return retryResponse;
        },
      },
    );
    if (replay.status !== CsrfReplayStatus.Replayed) return response;

    /* A refreshed token that is still rejected means the session is unusable. */
    const { response: retryResponse } = replay;
    const isStillRejected =
      retryResponse.status === 401 ||
      (retryResponse.status === 403 &&
        recovery.isInvalidCsrfErrorBody(await readResponseBody(retryResponse)));
    if (isStillRejected) return rejectAsUnauthorized(recovery, url);
    return retryResponse;
  };

  const stopCompletion = async (dto: {
    generationId: string;
    path: string;
    content?: string;
  }): Promise<void> => {
    const response = await fetchWithCsrfRecovery(
      `${completionsBasePath}/completions/stop`,
      (token) => ({
        method: 'POST',
        credentials: 'include',
        headers: {
          ...JSON_HEADERS,
          ...(token != null ? { 'X-CSRF-Token': token } : {}),
        },
        body: JSON.stringify(dto),
      }),
    );

    if (!response.ok) {
      throw new StopCompletionError(response.status);
    }
  };

  const streamCompletion = (
    path: string,
    message: string | undefined,
    model: string,
    options: ChatStreamCompletionOptions,
    customContent?: MessageCustomContent,
    generationId?: string,
    mode?: SendCompletionDtoModeEnum,
    messageIndex?: number,
    clientChannelId?: string,
  ): void => {
    const { onChunk, onComplete, onError, signal } = options;

    const run = async () => {
      let response: Response;
      try {
        const timezone = deps.getTimezone?.();
        const language = deps.getLanguage?.();
        const budget = deps.getBudget?.() ?? null;
        response = await fetchWithCsrfRecovery(
          `${completionsBasePath}/completions`,
          (token) => ({
            method: 'POST',
            credentials: 'include',
            signal,
            headers: {
              ...JSON_HEADERS,
              ...(token != null ? { 'X-CSRF-Token': token } : {}),
              ...(timezone ? { 'X-Timezone': timezone } : {}),
              ...(language ? { 'X-Lang': language } : {}),
              ...(budget === null ? {} : { [BUDGET_HEADER]: budget }),
            },
            body: JSON.stringify({
              path,
              message: message ?? '',
              model,
              custom_content: customContent || {},
              ...(generationId != null && { generationId }),
              ...(mode != null && { mode }),
              ...(messageIndex != null && { messageIndex }),
              ...(clientChannelId != null && { clientChannelId }),
            }),
          }),
        );
      } catch (err) {
        if (signal?.aborted || isAbortError(err)) return;
        if (isUnauthorizedError(err)) {
          onError(err as Error);
          return;
        }
        onError(new StreamInterruptedError(err));
        return;
      }

      /* An abort that landed while the `403` body was read or the token refreshed stays silent. */
      if (signal?.aborted) return;

      if (!response.ok) {
        if (response.status === GENERATION_CONFLICT_STATUS) {
          onError(new GenerationConflictError());
          return;
        }
        if (response.status === DEPLOYMENT_NOT_FOUND_STATUS) {
          onError(new DeploymentUnavailableError());
          return;
        }
        onError(
          new Error(`Stream request failed with status ${response.status}`),
        );
        return;
      }

      if (!response.body) {
        onError(new Error('No response body'));
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      /* Exactly one of `onComplete`/`onError` is reported per stream. */
      let isSettled = false;
      /* Set once the idle watchdog cancels the reader: nothing read after that is delivered. */
      let isCancelledForIdle = false;

      /*
       * An upstream error is held until the stream ends: the backend follows
       * it with `conversation_save_failed` when it could not save the failed
       * answer, and that error is the one the caller must see to recover the
       * save ([#9370](https://github.com/epam/ai-dial-chat/issues/9370)).
       */
      let pendingUpstreamError: StreamUpstreamError | undefined;

      const handleError = (err: Error) => {
        if (isSettled) return;
        isSettled = true;
        idleWatch.stop();
        onError(err);
      };
      const handleLineError = (err: Error) => {
        if (err instanceof StreamUpstreamError) {
          pendingUpstreamError ??= err;
          return;
        }
        handleError(err);
      };
      const handleLineChunk = (chunk: StreamChunk) => {
        if (pendingUpstreamError == null) onChunk(chunk);
      };
      /*
       * The reader is cancelled by this transport, not through the caller's
       * `signal`: that signal belongs to the caller's generation lifecycle,
       * and aborting it would read as a user stop or a superseding request.
       */
      const idleWatch = watchStreamIdle(
        deps.idleTimeoutMs ?? DEFAULT_STREAM_IDLE_TIMEOUT_MS,
        () => {
          isCancelledForIdle = true;
          handleError(pendingUpstreamError ?? new StreamInterruptedError());
          reader.cancel().catch(() => undefined);
        },
      );

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (isCancelledForIdle) break;

          if (done) {
            if (buffer.trim())
              parseSSELine(buffer, handleLineChunk, handleLineError);
            break;
          }
          idleWatch.touch();

          buffer += decoder.decode(value, { stream: true });

          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            parseSSELine(line, handleLineChunk, handleLineError);
          }
        }
        if (pendingUpstreamError) {
          handleError(pendingUpstreamError);
        } else if (!isSettled) {
          isSettled = true;
          onComplete();
        }
      } catch (err) {
        if (isAbortError(err)) return;
        handleError(pendingUpstreamError ?? new StreamInterruptedError(err));
      } finally {
        idleWatch.stop();
        reader.releaseLock();
      }
    };

    run();
  };

  return { streamCompletion, stopCompletion };
};
