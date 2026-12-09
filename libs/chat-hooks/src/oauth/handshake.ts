import { generateUUID } from '@epam/ai-dial-chat-shared';
import {
  BATCH_RETRY_INTERVAL_MS,
  getToolsetOAuthBatchChannelName,
  isToolsetOAuthBatchMessage,
} from './batch-channel';
import type {
  ToolsetOAuthBatchLateSuccess,
  ToolsetOAuthBatchMessage,
  ToolsetOAuthBatchProgress,
  ToolsetOAuthBatchStepOutcome,
  ToolsetOAuthChannelMessage,
  ToolsetOAuthResult,
  ToolsetOAuthSettings,
} from './models';
import {
  buildToolsetOAuthBatchStep,
  openToolsetOAuthBatchWindow,
} from './popup';
import {
  OAuthResourceKind,
  ToolsetCredentialsLevel,
  ToolsetOAuthBatchMessageType,
  ToolsetOAuthBatchStepOutcomeType,
  ToolsetOAuthCallbackQuery,
  ToolsetOAuthChannelControlType,
  ToolsetOAuthFailureReason,
  ToolsetOAuthResultType,
} from './types';

const TOOLSET_OAUTH_CHANNEL_PREFIX = 'toolset-oauth-';

/** Name of the same-origin `BroadcastChannel` shared by an OAuth flow's opener and its callback popup. */
export const getToolsetOAuthChannelName = (flowId: string): string =>
  `${TOOLSET_OAUTH_CHANNEL_PREFIX}${flowId}`;

const DEFAULT_OAUTH_RESULT_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_OAUTH_POPUP_POLL_INTERVAL_MS = 500;
/*
 * A popup that closes as the initiating window regains focus can still read
 * `closed === false` on that focus event: the close reaches this window
 * asynchronously. `closed` is read once more this long after the focus. A
 * single re-check, not a stretch of polls, because a provider page that
 * severs the `WindowProxy` also reads closed while its window stays open.
 */
const OAUTH_FOCUS_CLOSE_RECHECK_MS = 250;

const getOAuthFailureReason = (
  value: string | null,
): ToolsetOAuthFailureReason => {
  switch (value) {
    case ToolsetOAuthFailureReason.MissingCode:
    case ToolsetOAuthFailureReason.MissingRedirectState:
    case ToolsetOAuthFailureReason.StateMismatch:
    case ToolsetOAuthFailureReason.LoginRequestFailed:
      return value;
    default:
      return ToolsetOAuthFailureReason.LoginRequestFailed;
  }
};

const isToolsetOAuthChannelMessage = (
  value: unknown,
): value is ToolsetOAuthChannelMessage =>
  typeof value === 'object' &&
  value != null &&
  'type' in value &&
  (value.type === ToolsetOAuthResultType.Success ||
    value.type === ToolsetOAuthResultType.Failure);

/** Options for {@link waitForToolsetOAuthResult}. */
export interface WaitForToolsetOAuthResultOptions {
  /** Resource id echoed back in a success result. */
  toolsetId: string;
  /** Credentials level echoed back in a success result. */
  credentialsLevel: ToolsetCredentialsLevel;
  /**
   * The host's callback route — the same path the flow's popup was opened
   * against. The popup-URL reader treats a same-origin URL as a result only
   * when its pathname equals this value, so a host serving more than one
   * callback route passes whichever one it actually opened.
   */
  callbackPath: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  /** Stops the wait: the popup is closed and the flow resolves cancelled. */
  signal?: AbortSignal;
}

/**
 * Waits for the OAuth callback popup to report a result over BroadcastChannel
 * or through the completion marker in its same-origin URL. A cross-origin
 * provider can make the retained WindowProxy look closed even while the popup
 * remains open, so cancellation is confirmed only once the initiating window
 * regains focus. Reported results are acknowledged so the callback can close
 * itself even when the retained WindowProxy was severed.
 */
export const waitForToolsetOAuthResult = (
  popup: Window,
  flowId: string,
  {
    toolsetId,
    credentialsLevel,
    callbackPath,
    timeoutMs = DEFAULT_OAUTH_RESULT_TIMEOUT_MS,
    pollIntervalMs = DEFAULT_OAUTH_POPUP_POLL_INTERVAL_MS,
    signal,
  }: WaitForToolsetOAuthResultOptions,
): Promise<ToolsetOAuthResult> =>
  new Promise((resolve) => {
    let channel: BroadcastChannel | undefined;
    let isSettled = false;
    /* The pending re-check of `closed` after the last opener focus. */
    let focusRecheckId: ReturnType<typeof setTimeout> | undefined;

    /*
     * Deferred by a macrotask so an acknowledgement posted immediately before
     * this still reaches the callback popup — closing the channel in the same
     * tick discards it, which would strand a popup whose `WindowProxy` was
     * severed and which therefore relies on that acknowledgement to close
     * itself.
     */
    const closeChannelWhenFlushed = () => {
      const pending = channel;
      channel = undefined;
      if (pending == null) return;
      setTimeout(() => pending.close(), 0);
    };

    const finish = (outcome: ToolsetOAuthResult) => {
      if (isSettled) return;
      isSettled = true;
      clearInterval(pollId);
      clearTimeout(timeoutId);
      clearTimeout(focusRecheckId);
      window.removeEventListener('focus', handleOpenerFocus);
      signal?.removeEventListener('abort', handleAbort);
      closeChannelWhenFlushed();
      resolve(outcome);
    };

    const closePopup = () => {
      try {
        popup.close();
      } catch {
        // Popup cleanup is best-effort.
      }
    };

    const handleAbort = () => {
      closePopup();
      finish({ type: ToolsetOAuthResultType.Cancelled });
    };

    const finishReportedResult = (result: ToolsetOAuthChannelMessage) => {
      channel?.postMessage({
        type: ToolsetOAuthChannelControlType.ResultAcknowledged,
      });
      closePopup();
      finish(result);
    };

    const readResultFromPopupUrl = (): ToolsetOAuthChannelMessage | null => {
      try {
        const popupUrl = new URL(popup.location.href);
        if (
          popupUrl.origin !== window.location.origin ||
          popupUrl.pathname !== callbackPath
        ) {
          return null;
        }

        const result = popupUrl.searchParams.get(
          ToolsetOAuthCallbackQuery.Result,
        );
        if (result === ToolsetOAuthResultType.Success) {
          return {
            type: ToolsetOAuthResultType.Success,
            toolsetId,
            credentialsLevel,
          };
        }
        if (result === ToolsetOAuthResultType.Failure) {
          return {
            type: ToolsetOAuthResultType.Failure,
            reason: getOAuthFailureReason(
              popupUrl.searchParams.get(
                ToolsetOAuthCallbackQuery.FailureReason,
              ),
            ),
          };
        }
      } catch {
        // Cross-origin popup URLs are unreadable until the provider returns.
      }
      return null;
    };

    /* Settles a reported result or a closed popup; returns whether the flow settled. */
    const settleOnOpenerFocus = (): boolean => {
      const reportedResult = readResultFromPopupUrl();
      if (reportedResult != null) {
        finishReportedResult(reportedResult);
        return true;
      }
      if (popup.closed) {
        finish({ type: ToolsetOAuthResultType.Cancelled });
        return true;
      }
      return false;
    };

    const handleOpenerFocus = () => {
      if (settleOnOpenerFocus()) return;
      clearTimeout(focusRecheckId);
      focusRecheckId = setTimeout(() => {
        if (document.hasFocus()) settleOnOpenerFocus();
      }, OAUTH_FOCUS_CLOSE_RECHECK_MS);
    };

    try {
      channel = new BroadcastChannel(getToolsetOAuthChannelName(flowId));
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!isToolsetOAuthChannelMessage(event.data)) return;
        finishReportedResult(event.data);
      };
    } catch {
      // URL polling is the deterministic fallback when channels are unavailable.
    }
    window.addEventListener('focus', handleOpenerFocus);

    const pollId = setInterval(() => {
      const reportedResult = readResultFromPopupUrl();
      if (reportedResult != null) {
        finishReportedResult(reportedResult);
        return;
      }
    }, pollIntervalMs);

    const timeoutId = setTimeout(() => {
      popup.close();
      finish({ type: ToolsetOAuthResultType.Cancelled });
    }, timeoutMs);

    if (signal?.aborted) {
      handleAbort();
      return;
    }
    signal?.addEventListener('abort', handleAbort, { once: true });

    const reportedResult = readResultFromPopupUrl();
    if (reportedResult != null) finishReportedResult(reportedResult);
  });

const DEFAULT_BATCH_READY_TIMEOUT_MS = 30 * 1000;
const DEFAULT_BATCH_ACCEPT_TIMEOUT_MS = 10 * 1000;
const DEFAULT_BATCH_CLOSE_GRACE_MS = 5 * 1000;

/** Options for {@link createToolsetOAuthBatchSession}. */
export interface CreateToolsetOAuthBatchSessionOptions {
  /** The host's OAuth callback route; every window of the run waits on it. */
  callbackPath: string;
  /** Receives a success that arrived after its step had resolved as `WindowLost`. */
  onLateSuccess?: (result: ToolsetOAuthBatchLateSuccess) => void;
  /** Called when a window of the run answers again while the session has none. */
  onWindowAvailable?: () => void;
  /** Time a step waits for its window to be ready. Defaults to 30 seconds. */
  readyTimeoutMs?: number;
  /** Time a step waits for its window to accept the navigation. Defaults to 10 seconds. */
  acceptTimeoutMs?: number;
  /** Time a step waits for its provider result. Defaults to 5 minutes. */
  resultTimeoutMs?: number;
  /** Interval at which a navigation command is repeated. Defaults to 500 ms. */
  retryIntervalMs?: number;
  /** Time after `close` during which a window that answers late is still told to close. Defaults to 5 seconds. */
  closeGraceMs?: number;
}

/** One provider step for {@link ToolsetOAuthBatchSession.runStep}. */
export interface ToolsetOAuthBatchStepParams {
  /** OAuth client settings of the target. */
  auth: ToolsetOAuthSettings;
  /** Resource id of the target. */
  toolsetId: string;
  /** Credentials level the step signs in at. */
  credentialsLevel: ToolsetCredentialsLevel;
  /** Resource kind of the target. Defaults to `Toolset`. */
  resourceKind?: OAuthResourceKind;
  /** Offline-use consent the exchange carries. */
  offlineUsageConsent?: boolean;
}

/** Initiating-tab side of a bulk sign-in run that reuses one window for successive providers. */
export interface ToolsetOAuthBatchSession {
  /** Random id of the run. */
  readonly runId: string;
  /** Whether the run currently has a window to run a step in. */
  hasWindow: () => boolean;
  /** Opens a window for the run; call synchronously inside a user gesture. Returns `false` when blocked. */
  openWindow: () => boolean;
  /** Shows the upcoming target in the run's window. */
  showProgress: (progress: ToolsetOAuthBatchProgress) => void;
  /** Runs one provider step in the run's window and resolves its outcome. */
  runStep: (
    params: ToolsetOAuthBatchStepParams,
  ) => Promise<ToolsetOAuthBatchStepOutcome>;
  /** Closes every window of the run and releases all listeners. */
  close: () => void;
}

interface BatchWindowEntry {
  proxy: Window;
  /** A ready message naming an earlier step than this one is stale. */
  minReadyStepId: number;
  isReady: boolean;
  hasProgress: boolean;
}

interface BatchStepEntry {
  stepId: number;
  toolsetId: string;
  credentialsLevel: ToolsetCredentialsLevel;
  channel?: BroadcastChannel;
  isAccepted: boolean;
  isLost: boolean;
  hasLateSuccess: boolean;
  result?: ToolsetOAuthChannelMessage;
}

/**
 * Creates the initiating tab's side of a bulk sign-in run. The tab builds
 * each step's `state` and authorize URL and sends them to the run's window
 * over a same-origin channel; the window stores the redirect state and
 * navigates itself, so the run survives a provider that severs this tab's
 * `WindowProxy`. Every step's result listener stays open until `close`, so a
 * success that arrives after its step looked lost still reaches
 * `onLateSuccess`.
 */
export const createToolsetOAuthBatchSession = ({
  callbackPath,
  onLateSuccess,
  onWindowAvailable,
  readyTimeoutMs = DEFAULT_BATCH_READY_TIMEOUT_MS,
  acceptTimeoutMs = DEFAULT_BATCH_ACCEPT_TIMEOUT_MS,
  resultTimeoutMs = DEFAULT_OAUTH_RESULT_TIMEOUT_MS,
  retryIntervalMs = BATCH_RETRY_INTERVAL_MS,
  closeGraceMs = DEFAULT_BATCH_CLOSE_GRACE_MS,
}: CreateToolsetOAuthBatchSessionOptions): ToolsetOAuthBatchSession => {
  const runId = generateUUID();
  const windows = new Map<string, BatchWindowEntry>();
  const steps = new Map<number, BatchStepEntry>();
  const changeListeners = new Set<() => void>();
  let channel: BroadcastChannel | undefined;
  let currentWindowId: string | undefined;
  let resultWaitWindowId: string | undefined;
  let nextStepId = 1;
  let latestProgress: ToolsetOAuthBatchProgress | undefined;
  let isClosed = false;

  const notifyChange = () => {
    for (const listener of Array.from(changeListeners)) listener();
  };

  const post = (message: ToolsetOAuthBatchMessage) => {
    try {
      channel?.postMessage(message);
    } catch {
      // A closed channel has nobody left to tell.
    }
  };

  const postProgress = (windowId: string, entry: BatchWindowEntry) => {
    entry.hasProgress = true;
    if (latestProgress == null) return;
    post({
      type: ToolsetOAuthBatchMessageType.Progress,
      runId,
      windowId,
      progress: latestProgress,
    });
  };

  const loseWindow = (windowId: string) => {
    const entry = windows.get(windowId);
    if (entry) entry.isReady = false;
    if (currentWindowId === windowId) currentWindowId = undefined;
    notifyChange();
  };

  /* Resolves `true` once `isDone` holds, `false` once `isFailed` holds or the time runs out. */
  const waitUntil = (
    isDone: () => boolean,
    isFailed: () => boolean,
    timeoutMs: number,
  ): Promise<boolean> =>
    new Promise((resolve) => {
      let isSettled = false;
      const finish = (value: boolean) => {
        if (isSettled) return;
        isSettled = true;
        clearTimeout(timeoutId);
        changeListeners.delete(check);
        resolve(value);
      };
      const check = () => {
        if (isDone()) finish(true);
        else if (isFailed()) finish(false);
      };
      const timeoutId = setTimeout(() => finish(false), timeoutMs);
      changeListeners.add(check);
      check();
    });

  const handleReady = (windowId: string, lastStepId: number) => {
    const entry = windows.get(windowId);
    if (!entry || lastStepId < entry.minReadyStepId) return;
    if (currentWindowId == null) {
      /* A window the run had given up on answers again: adopt it. */
      currentWindowId = windowId;
      entry.isReady = true;
      postProgress(windowId, entry);
      notifyChange();
      onWindowAvailable?.();
      return;
    }
    if (currentWindowId !== windowId) {
      post({ type: ToolsetOAuthBatchMessageType.Close, runId, windowId });
      return;
    }
    entry.isReady = true;
    if (!entry.hasProgress) postProgress(windowId, entry);
    notifyChange();
  };

  const handleMessage = (event: MessageEvent<unknown>) => {
    const message = event.data;
    if (isClosed || !isToolsetOAuthBatchMessage(message, runId)) return;

    switch (message.type) {
      case ToolsetOAuthBatchMessageType.Ready:
        handleReady(message.windowId, message.lastStepId);
        return;
      case ToolsetOAuthBatchMessageType.Accepted: {
        const step = steps.get(message.stepId);
        if (step) step.isAccepted = true;
        notifyChange();
        return;
      }
      case ToolsetOAuthBatchMessageType.Released:
        if (windows.has(message.windowId)) loseWindow(message.windowId);
        return;
      default:
    }
  };

  try {
    channel = new BroadcastChannel(getToolsetOAuthBatchChannelName(runId));
    channel.onmessage = handleMessage;
  } catch {
    // Without a channel no window can be driven; every step reports a lost window.
  }

  /*
   * A provider can sever this tab's WindowProxy, so `closed` may read true
   * while the window is still open. Losing the window on that is safe: a
   * result that still arrives is delivered through `onLateSuccess`.
   */
  const handleOpenerFocus = () => {
    if (resultWaitWindowId == null) return;
    if (windows.get(resultWaitWindowId)?.proxy.closed) {
      loseWindow(resultWaitWindowId);
    }
  };
  window.addEventListener('focus', handleOpenerFocus);

  const listenForStepResult = (step: BatchStepEntry, flowId: string) => {
    try {
      const flowChannel = new BroadcastChannel(
        getToolsetOAuthChannelName(flowId),
      );
      flowChannel.onmessage = (event: MessageEvent<unknown>) => {
        if (!isToolsetOAuthChannelMessage(event.data)) return;
        flowChannel.postMessage({
          type: ToolsetOAuthChannelControlType.ResultAcknowledged,
        });
        if (!step.isLost) {
          step.result ??= event.data;
          notifyChange();
          return;
        }
        if (
          event.data.type === ToolsetOAuthResultType.Success &&
          !step.hasLateSuccess
        ) {
          step.hasLateSuccess = true;
          onLateSuccess?.({
            toolsetId: step.toolsetId,
            credentialsLevel: step.credentialsLevel,
          });
        }
      };
      step.channel = flowChannel;
    } catch {
      // Without a channel the step cannot learn its result and ends as lost.
    }
  };

  const loseStep = (
    step: BatchStepEntry,
    windowId: string,
  ): ToolsetOAuthBatchStepOutcome => {
    step.isLost = true;
    loseWindow(windowId);
    return { type: ToolsetOAuthBatchStepOutcomeType.WindowLost };
  };

  const runStep = async ({
    auth,
    toolsetId,
    credentialsLevel,
    resourceKind,
    offlineUsageConsent,
  }: ToolsetOAuthBatchStepParams): Promise<ToolsetOAuthBatchStepOutcome> => {
    const stopped = { type: ToolsetOAuthBatchStepOutcomeType.Stopped } as const;
    if (isClosed) return stopped;
    const windowId = currentWindowId;
    const entry = windowId == null ? undefined : windows.get(windowId);
    if (windowId == null || entry == null || channel == null) {
      return { type: ToolsetOAuthBatchStepOutcomeType.WindowLost };
    }
    const isWindowGone = () => isClosed || currentWindowId !== windowId;

    const isReady = await waitUntil(
      () => entry.isReady && currentWindowId === windowId,
      isWindowGone,
      readyTimeoutMs,
    );
    if (isClosed) return stopped;
    if (!isReady) {
      loseWindow(windowId);
      return { type: ToolsetOAuthBatchStepOutcomeType.WindowLost };
    }

    const stepId = nextStepId++;
    const built = buildToolsetOAuthBatchStep({
      auth,
      toolsetId,
      callbackPath,
      credentialsLevel,
      resourceKind,
      offlineUsageConsent,
      batch: { runId, windowId, stepId },
    });
    if (built == null) {
      return { type: ToolsetOAuthBatchStepOutcomeType.InvalidConfig };
    }

    const step: BatchStepEntry = {
      stepId,
      toolsetId,
      credentialsLevel,
      isAccepted: false,
      isLost: false,
      hasLateSuccess: false,
    };
    steps.set(stepId, step);
    listenForStepResult(step, built.flowId);

    const sendNavigate = () =>
      post({
        type: ToolsetOAuthBatchMessageType.Navigate,
        runId,
        windowId,
        stepId,
        url: built.url,
        redirectState: built.redirectState,
      });
    sendNavigate();
    const resendId = setInterval(sendNavigate, retryIntervalMs);
    const isAccepted = await waitUntil(
      () => step.isAccepted || step.result != null,
      isWindowGone,
      acceptTimeoutMs,
    );
    clearInterval(resendId);
    if (isClosed) return stopped;
    if (!isAccepted) return loseStep(step, windowId);

    entry.isReady = false;
    entry.hasProgress = false;
    entry.minReadyStepId = stepId;
    resultWaitWindowId = windowId;
    const hasResult = await waitUntil(
      () => step.result != null,
      isWindowGone,
      resultTimeoutMs,
    );
    resultWaitWindowId = undefined;
    if (isClosed) return stopped;
    const { result } = step;
    if (!hasResult || result == null) return loseStep(step, windowId);
    if (result.type === ToolsetOAuthResultType.Success) {
      return { type: ToolsetOAuthBatchStepOutcomeType.Success };
    }
    return {
      type: ToolsetOAuthBatchStepOutcomeType.Failure,
      reason: result.reason,
    };
  };

  const openWindow = (): boolean => {
    if (isClosed) return false;
    const windowId = generateUUID();
    const proxy = openToolsetOAuthBatchWindow(callbackPath, runId, windowId);
    if (proxy == null) return false;
    if (currentWindowId != null) {
      post({
        type: ToolsetOAuthBatchMessageType.Close,
        runId,
        windowId: currentWindowId,
      });
    }
    windows.set(windowId, {
      proxy,
      minReadyStepId: 0,
      isReady: false,
      hasProgress: false,
    });
    currentWindowId = windowId;
    notifyChange();
    return true;
  };

  const showProgress = (progress: ToolsetOAuthBatchProgress) => {
    latestProgress = progress;
    const entry =
      currentWindowId == null ? undefined : windows.get(currentWindowId);
    if (currentWindowId != null && entry != null) {
      postProgress(currentWindowId, entry);
      /* A window still loading misses it; its first ready message re-sends it. */
      entry.hasProgress = entry.isReady;
    }
  };

  const close = () => {
    if (isClosed) return;
    isClosed = true;
    post({ type: ToolsetOAuthBatchMessageType.Close, runId });
    for (const { proxy } of windows.values()) {
      try {
        proxy.close();
      } catch {
        // A severed WindowProxy cannot close the window; the Close message does.
      }
    }
    window.removeEventListener('focus', handleOpenerFocus);
    currentWindowId = undefined;
    notifyChange();
    const runChannel = channel;
    if (runChannel) {
      /*
       * A window that was still reporting its last result opens its channel
       * only after this Close went out; answer its ready message for a while.
       */
      runChannel.onmessage = (event: MessageEvent<unknown>) => {
        const message = event.data;
        if (
          isToolsetOAuthBatchMessage(message, runId) &&
          message.type === ToolsetOAuthBatchMessageType.Ready
        ) {
          runChannel.postMessage({
            type: ToolsetOAuthBatchMessageType.Close,
            runId,
            windowId: message.windowId,
          });
        }
      };
      setTimeout(() => {
        channel = undefined;
        runChannel.close();
      }, closeGraceMs);
    }
    const stepChannels = Array.from(steps.values(), (step) => step.channel);
    /* Deferred so the last acknowledgements still leave. */
    setTimeout(() => {
      for (const item of stepChannels) item?.close();
    }, 0);
  };

  return {
    runId,
    hasWindow: () => !isClosed && currentWindowId != null,
    openWindow,
    showProgress,
    runStep,
    close,
  };
};
