import type {
  ToolsetOAuthBatchMessage,
  ToolsetOAuthBatchProgress,
} from './models';
import { writeToolsetRedirectState } from './redirect-state';
import {
  ToolsetOAuthBatchMessageType,
  ToolsetOAuthCallbackQuery,
} from './types';

/*
 * Window side of the bulk sign-in protocol. Not re-exported from the package:
 * only `useOAuthCallbackCompletion` (the window) and the session in
 * `handshake.ts` (the initiating tab) speak it.
 */

const TOOLSET_OAUTH_BATCH_CHANNEL_PREFIX = 'toolset-oauth-batch-';

/** Interval at which the window repeats its ready message. */
export const BATCH_RETRY_INTERVAL_MS = 500;

/** Time a window waits for a command from its run before it goes idle. */
export const BATCH_WINDOW_IDLE_TIMEOUT_MS = 60 * 1000;

const NAVIGABLE_PROTOCOLS = new Set(['http:', 'https:']);

/** Name of the same-origin channel shared by a bulk sign-in run and its windows. */
export const getToolsetOAuthBatchChannelName = (runId: string): string =>
  `${TOOLSET_OAUTH_BATCH_CHANNEL_PREFIX}${runId}`;

const BATCH_MESSAGE_TYPES = new Set<string>(
  Object.values(ToolsetOAuthBatchMessageType),
);

/** Whether a channel message is a bulk sign-in message of the given run. */
export const isToolsetOAuthBatchMessage = (
  value: unknown,
  runId: string,
): value is ToolsetOAuthBatchMessage =>
  typeof value === 'object' &&
  value != null &&
  'type' in value &&
  typeof value.type === 'string' &&
  BATCH_MESSAGE_TYPES.has(value.type) &&
  'runId' in value &&
  value.runId === runId;

/** Whether a URL may be navigated to by a bulk sign-in window. */
export const isNavigableProviderUrl = (url: unknown): url is string => {
  if (typeof url !== 'string') return false;
  try {
    return NAVIGABLE_PROTOCOLS.has(new URL(url).protocol);
  } catch {
    return false;
  }
};

/** Run and window a waiting bulk sign-in window belongs to. */
export interface BatchWindowIdentity {
  /** Run id. */
  runId: string;
  /** Window id within the run. */
  windowId: string;
}

/** Reads the run and window a waiting callback page was opened for, or `null`. */
export const readBatchWindowIdentity = (
  searchParams: URLSearchParams,
): BatchWindowIdentity | null => {
  const runId = searchParams.get(ToolsetOAuthCallbackQuery.BatchRun);
  const windowId = searchParams.get(ToolsetOAuthCallbackQuery.BatchWindow);
  return runId && windowId ? { runId, windowId } : null;
};

/** Options for {@link startBatchWindowWaiting}. */
export interface StartBatchWindowWaitingOptions extends BatchWindowIdentity {
  /** Last step this window accepted; `0` for a fresh window. */
  lastStepId: number;
  /** Receives each upcoming target the run sends. */
  onProgress: (progress: ToolsetOAuthBatchProgress) => void;
  /** Called once when no command arrived in time. */
  onIdle: () => void;
  /** Navigates this window; defaults to `window.location.assign`. */
  navigate?: (url: string) => void;
  /** Closes this window; defaults to `window.close`. */
  close?: () => void;
  idleTimeoutMs?: number;
  retryIntervalMs?: number;
}

/**
 * Makes this callback window wait for its run's next command: it repeats a
 * ready message, shows progress, runs a later step's navigation once, closes
 * on request, and goes idle when the run falls silent. Returns a cleanup.
 */
export const startBatchWindowWaiting = ({
  runId,
  windowId,
  lastStepId,
  onProgress,
  onIdle,
  navigate = (url) => window.location.assign(url),
  close = () => window.close(),
  idleTimeoutMs = BATCH_WINDOW_IDLE_TIMEOUT_MS,
  retryIntervalMs = BATCH_RETRY_INTERVAL_MS,
}: StartBatchWindowWaitingOptions): (() => void) => {
  let channel: BroadcastChannel | undefined;
  let acceptedStepId: number | undefined;
  let isIdle = false;
  let isStopped = false;
  const timers: {
    ready?: ReturnType<typeof setInterval>;
    idle?: ReturnType<typeof setTimeout>;
  } = {};

  const post = (message: ToolsetOAuthBatchMessage) => {
    try {
      channel?.postMessage(message);
    } catch {
      // A closed channel has nobody left to tell.
    }
  };

  const stopTimers = () => {
    clearInterval(timers.ready);
    clearTimeout(timers.idle);
  };

  const handlePageHide = () => {
    if (acceptedStepId != null || isIdle || isStopped) return;
    post({ type: ToolsetOAuthBatchMessageType.Released, runId, windowId });
  };

  const cleanup = () => {
    if (isStopped) return;
    isStopped = true;
    stopTimers();
    window.removeEventListener('pagehide', handlePageHide);
    const pending = channel;
    channel = undefined;
    /* Deferred so a message posted just before still reaches the run. */
    setTimeout(() => pending?.close(), 0);
  };

  const goIdle = () => {
    if (isIdle || isStopped) return;
    isIdle = true;
    stopTimers();
    post({ type: ToolsetOAuthBatchMessageType.Released, runId, windowId });
    onIdle();
  };

  const restartIdleTimer = () => {
    clearTimeout(timers.idle);
    timers.idle = setTimeout(goIdle, idleTimeoutMs);
  };

  const postReady = () =>
    post({
      type: ToolsetOAuthBatchMessageType.Ready,
      runId,
      windowId,
      lastStepId,
    });

  const acceptStep = (
    message: Extract<
      ToolsetOAuthBatchMessage,
      { type: ToolsetOAuthBatchMessageType.Navigate }
    >,
  ) => {
    if (acceptedStepId === message.stepId) {
      /* A repeat of the step already accepted: confirm again, run nothing. */
      post({
        type: ToolsetOAuthBatchMessageType.Accepted,
        runId,
        windowId,
        stepId: message.stepId,
      });
      return;
    }
    const { batch } = message.redirectState ?? {};
    if (
      acceptedStepId != null ||
      isIdle ||
      typeof message.stepId !== 'number' ||
      message.stepId <= lastStepId ||
      !isNavigableProviderUrl(message.url) ||
      typeof message.redirectState?.toolsetId !== 'string' ||
      batch?.runId !== runId ||
      batch.windowId !== windowId ||
      batch.stepId !== message.stepId
    ) {
      return;
    }

    acceptedStepId = message.stepId;
    stopTimers();
    writeToolsetRedirectState(sessionStorage, message.redirectState);
    post({
      type: ToolsetOAuthBatchMessageType.Accepted,
      runId,
      windowId,
      stepId: message.stepId,
    });
    /* A macrotask later, so the acceptance leaves before the page unloads. */
    setTimeout(() => navigate(message.url), 0);
  };

  const handleMessage = (event: MessageEvent<unknown>) => {
    const message = event.data;
    if (isStopped || !isToolsetOAuthBatchMessage(message, runId)) return;

    if (message.type === ToolsetOAuthBatchMessageType.Close) {
      if (message.windowId != null && message.windowId !== windowId) return;
      cleanup();
      close();
      return;
    }
    if (message.windowId !== windowId) return;

    switch (message.type) {
      case ToolsetOAuthBatchMessageType.Progress:
        if (isIdle || acceptedStepId != null) return;
        restartIdleTimer();
        onProgress(message.progress);
        return;
      case ToolsetOAuthBatchMessageType.Navigate:
        acceptStep(message);
        return;
      default:
    }
  };

  try {
    channel = new BroadcastChannel(getToolsetOAuthBatchChannelName(runId));
    channel.onmessage = handleMessage;
  } catch {
    /* Without a channel the run cannot reach this window. */
    goIdle();
    return cleanup;
  }

  window.addEventListener('pagehide', handlePageHide);
  postReady();
  timers.ready = setInterval(postReady, retryIntervalMs);
  restartIdleTimer();

  return cleanup;
};
