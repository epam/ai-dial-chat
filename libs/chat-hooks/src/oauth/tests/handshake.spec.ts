import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getToolsetOAuthBatchChannelName } from '../batch-channel';
import {
  createToolsetOAuthBatchSession,
  getToolsetOAuthChannelName,
  type ToolsetOAuthBatchSession,
  waitForToolsetOAuthResult,
} from '../handshake';
import type {
  ToolsetOAuthBatchMessage,
  ToolsetOAuthChannelMessage,
} from '../models';
import {
  ToolsetCredentialsLevel,
  ToolsetOAuthBatchMessageType,
  ToolsetOAuthBatchStepOutcomeType,
  ToolsetOAuthCallbackQuery,
  ToolsetOAuthChannelControlType,
  ToolsetOAuthFailureReason,
  ToolsetOAuthResultType,
} from '../types';

const CALLBACK_PATH = '/auth/toolset-signin';

interface FakePopup {
  location: { href: string };
  closed: boolean;
  close: ReturnType<typeof vi.fn>;
}

const createFakePopup = (): FakePopup => ({
  location: { href: 'about:blank' },
  closed: false,
  close: vi.fn(function (this: FakePopup) {
    this.closed = true;
  }),
});

const asWindow = (popup: FakePopup): Window => popup as unknown as Window;

const callbackUrl = (params: string): string =>
  `${window.location.origin}${CALLBACK_PATH}?${params}`;

describe('getToolsetOAuthChannelName', () => {
  it('namespaces the channel by flow id', () => {
    expect(getToolsetOAuthChannelName('flow-1')).toBe('toolset-oauth-flow-1');
  });

  it('gives two flows different channel names', () => {
    expect(getToolsetOAuthChannelName('a')).not.toBe(
      getToolsetOAuthChannelName('b'),
    );
  });
});

describe('waitForToolsetOAuthResult', () => {
  const waitOptions = {
    toolsetId: 'toolsets/public/t1',
    credentialsLevel: ToolsetCredentialsLevel.User,
    callbackPath: CALLBACK_PATH,
  };

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('resolves success from a broadcast message, acknowledges it, and closes the popup', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-1',
      waitOptions,
    );

    const responder = new BroadcastChannel(
      getToolsetOAuthChannelName('flow-1'),
    );
    const acknowledgements: unknown[] = [];
    responder.onmessage = (event: MessageEvent<unknown>) => {
      acknowledgements.push(event.data);
    };
    responder.postMessage({
      type: ToolsetOAuthResultType.Success,
      toolsetId: waitOptions.toolsetId,
      credentialsLevel: waitOptions.credentialsLevel,
    });

    await vi.advanceTimersByTimeAsync(0);
    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Success,
      toolsetId: waitOptions.toolsetId,
      credentialsLevel: waitOptions.credentialsLevel,
    });
    expect(popup.close).toHaveBeenCalledOnce();

    await vi.advanceTimersByTimeAsync(0);
    expect(acknowledgements).toContainEqual({
      type: ToolsetOAuthChannelControlType.ResultAcknowledged,
    });
    responder.close();
  });

  /*
   * Regression guard for the acknowledgement the flow exists to deliver: the
   * channel must stay open past the settling tick, or a callback popup whose
   * `WindowProxy` was severed never learns it may close itself.
   */
  it('keeps the flow channel open past the settling tick so the acknowledgement is delivered', async () => {
    const popup = createFakePopup();
    /* A severed `WindowProxy` — the opener cannot close the popup directly. */
    popup.close.mockImplementation(() => {
      throw new Error('cross-origin popup reference');
    });

    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-ack',
      waitOptions,
    );

    const responder = new BroadcastChannel(
      getToolsetOAuthChannelName('flow-ack'),
    );
    const acknowledgements: unknown[] = [];
    responder.onmessage = (event: MessageEvent<unknown>) => {
      acknowledgements.push(event.data);
    };
    responder.postMessage({
      type: ToolsetOAuthResultType.Success,
      toolsetId: waitOptions.toolsetId,
      credentialsLevel: waitOptions.credentialsLevel,
    });

    await vi.advanceTimersByTimeAsync(0);
    await expect(pending).resolves.toMatchObject({
      type: ToolsetOAuthResultType.Success,
    });

    await vi.advanceTimersByTimeAsync(0);
    expect(acknowledgements).toEqual([
      { type: ToolsetOAuthChannelControlType.ResultAcknowledged },
    ]);
    responder.close();
  });

  it('resolves failure with the reported reason', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-2',
      waitOptions,
    );

    const responder = new BroadcastChannel(
      getToolsetOAuthChannelName('flow-2'),
    );
    responder.postMessage({
      type: ToolsetOAuthResultType.Failure,
      reason: ToolsetOAuthFailureReason.StateMismatch,
    });

    await vi.advanceTimersByTimeAsync(0);
    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Failure,
      reason: ToolsetOAuthFailureReason.StateMismatch,
    });
    responder.close();
  });

  it('ignores control messages posted on the flow channel', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-3',
      waitOptions,
    );
    let isSettled = false;
    void pending.then(() => {
      isSettled = true;
    });

    const responder = new BroadcastChannel(
      getToolsetOAuthChannelName('flow-3'),
    );
    responder.postMessage({
      type: ToolsetOAuthChannelControlType.ResultAcknowledged,
    });
    responder.postMessage('not-an-object');
    await vi.advanceTimersByTimeAsync(0);

    expect(isSettled).toBe(false);
    responder.close();
    vi.advanceTimersByTime(5 * 60 * 1000);
    await pending;
  });

  it('reads the result from the popup URL when polling', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-4',
      waitOptions,
    );

    popup.location.href = callbackUrl(
      'toolsetOAuthResult=failure&toolsetOAuthFailureReason=missing-code',
    );
    await vi.advanceTimersByTimeAsync(500);

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Failure,
      reason: ToolsetOAuthFailureReason.MissingCode,
    });
  });

  it('falls back to LoginRequestFailed for an unrecognised failure reason in the popup URL', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-4b',
      waitOptions,
    );

    popup.location.href = callbackUrl(
      'toolsetOAuthResult=failure&toolsetOAuthFailureReason=who-knows',
    );
    await vi.advanceTimersByTimeAsync(500);

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Failure,
      reason: ToolsetOAuthFailureReason.LoginRequestFailed,
    });
  });

  it('resolves from the popup URL even when the channel is unavailable', async () => {
    const popup = createFakePopup();
    const channelSpy = vi
      .spyOn(globalThis, 'BroadcastChannel')
      .mockImplementation(function UnavailableBroadcastChannel(): never {
        throw new Error('channels unavailable');
      });

    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-5',
      waitOptions,
    );
    popup.location.href = callbackUrl('toolsetOAuthResult=success');
    await vi.advanceTimersByTimeAsync(500);

    await expect(pending).resolves.toMatchObject({
      type: ToolsetOAuthResultType.Success,
    });
    channelSpy.mockRestore();
  });

  it('does not settle while the popup URL is cross-origin and unreadable', async () => {
    const popup = createFakePopup();
    Object.defineProperty(popup.location, 'href', {
      get: () => {
        throw new Error('cross-origin');
      },
      set: () => undefined,
      configurable: true,
    });
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-6',
      waitOptions,
    );
    let isSettled = false;
    void pending.then(() => {
      isSettled = true;
    });

    await vi.advanceTimersByTimeAsync(2000);

    expect(isSettled).toBe(false);
    vi.advanceTimersByTime(5 * 60 * 1000);
    await pending;
  });

  it('ignores a same-origin popup URL on a path other than the callback path', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-6b',
      waitOptions,
    );
    let isSettled = false;
    void pending.then(() => {
      isSettled = true;
    });

    popup.location.href = `${window.location.origin}/some/other/route?toolsetOAuthResult=success`;
    await vi.advanceTimersByTimeAsync(2000);

    expect(isSettled).toBe(false);
    vi.advanceTimersByTime(5 * 60 * 1000);
    await pending;
  });

  it('reads a result from a second callback route when that is the path the flow was started with', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(asWindow(popup), 'flow-6c', {
      ...waitOptions,
      callbackPath: '/toolsets/editor-callback',
    });

    popup.location.href = `${window.location.origin}/toolsets/editor-callback?toolsetOAuthResult=success`;
    await vi.advanceTimersByTimeAsync(500);

    await expect(pending).resolves.toMatchObject({
      type: ToolsetOAuthResultType.Success,
    });
  });

  it('keeps waiting when a COOP-severed popup reference looks closed without an opener focus', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-7',
      waitOptions,
    );
    let isSettled = false;
    void pending.then(() => {
      isSettled = true;
    });

    popup.closed = true;
    await vi.advanceTimersByTimeAsync(2000);

    expect(isSettled).toBe(false);
    vi.advanceTimersByTime(5 * 60 * 1000);
    await pending;
  });

  it('resolves cancelled when the opener regains focus and the popup is closed', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-8',
      waitOptions,
    );

    popup.closed = true;
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Cancelled,
    });
  });

  it('resolves cancelled when the popup closes just after the opener regains focus', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-8b',
      waitOptions,
    );
    let isSettled = false;
    void pending.then(() => {
      isSettled = true;
    });

    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);
    expect(isSettled).toBe(false);

    popup.closed = true;
    await vi.advanceTimersByTimeAsync(250);

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Cancelled,
    });
  });

  /* A provider page that severs the WindowProxy reads closed while its window stays open. */
  it('keeps waiting when the popup reads closed only after the focus re-check', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-8c',
      waitOptions,
    );
    let isSettled = false;
    void pending.then(() => {
      isSettled = true;
    });

    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(300);
    popup.closed = true;
    await vi.advanceTimersByTimeAsync(2000);

    expect(isSettled).toBe(false);
    vi.advanceTimersByTime(5 * 60 * 1000);
    await pending;
  });

  it('keeps waiting when the popup looks closed after the opener lost focus again', async () => {
    const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-8d',
      waitOptions,
    );
    let isSettled = false;
    void pending.then(() => {
      isSettled = true;
    });

    window.dispatchEvent(new Event('focus'));
    hasFocus.mockReturnValue(false);
    popup.closed = true;
    await vi.advanceTimersByTimeAsync(2000);

    expect(isSettled).toBe(false);
    vi.advanceTimersByTime(5 * 60 * 1000);
    await pending;
  });

  it('drops the pending focus re-check once the flow settles', async () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const popup = createFakePopup();
    const controller = new AbortController();
    const pending = waitForToolsetOAuthResult(asWindow(popup), 'flow-8h', {
      ...waitOptions,
      signal: controller.signal,
    });

    window.dispatchEvent(new Event('focus'));
    controller.abort();

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Cancelled,
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes the popup and resolves cancelled when the signal aborts', async () => {
    const popup = createFakePopup();
    const controller = new AbortController();
    const pending = waitForToolsetOAuthResult(asWindow(popup), 'flow-8e', {
      ...waitOptions,
      signal: controller.signal,
    });

    controller.abort();

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Cancelled,
    });
    expect(popup.close).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('closes the popup at once for a signal that has already aborted', async () => {
    const popup = createFakePopup();

    const pending = waitForToolsetOAuthResult(asWindow(popup), 'flow-8f', {
      ...waitOptions,
      signal: AbortSignal.abort(),
    });

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Cancelled,
    });
    expect(popup.close).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
  });

  it('ignores an abort after the flow has settled', async () => {
    const popup = createFakePopup();
    const controller = new AbortController();
    const pending = waitForToolsetOAuthResult(asWindow(popup), 'flow-8g', {
      ...waitOptions,
      signal: controller.signal,
    });
    popup.location.href = callbackUrl('toolsetOAuthResult=success');
    await vi.advanceTimersByTimeAsync(500);
    await expect(pending).resolves.toMatchObject({
      type: ToolsetOAuthResultType.Success,
    });
    popup.close.mockClear();

    controller.abort();

    expect(popup.close).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
  });

  it('prefers a result in the popup URL over a cancel on opener focus', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-9',
      waitOptions,
    );

    popup.location.href = callbackUrl('toolsetOAuthResult=success');
    popup.closed = true;
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(0);

    await expect(pending).resolves.toMatchObject({
      type: ToolsetOAuthResultType.Success,
    });
  });

  it('closes the popup and resolves cancelled on timeout', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-10',
      waitOptions,
    );

    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Cancelled,
    });
    expect(popup.close).toHaveBeenCalledOnce();
  });

  it('honours a caller-configured timeout', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(asWindow(popup), 'flow-10b', {
      ...waitOptions,
      timeoutMs: 1000,
    });

    await vi.advanceTimersByTimeAsync(1000);

    await expect(pending).resolves.toEqual({
      type: ToolsetOAuthResultType.Cancelled,
    });
  });

  it('tears down its focus listener, interval, and timeout exactly once', async () => {
    const popup = createFakePopup();
    const removeListener = vi.spyOn(window, 'removeEventListener');
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-11',
      waitOptions,
    );

    popup.location.href = callbackUrl('toolsetOAuthResult=success');
    await vi.advanceTimersByTimeAsync(500);
    await pending;
    /* Flushes the deferred channel close, so only leaked timers remain. */
    await vi.advanceTimersByTimeAsync(1);

    expect(removeListener).toHaveBeenCalledWith('focus', expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
    popup.close.mockClear();
    window.dispatchEvent(new Event('focus'));
    await vi.advanceTimersByTimeAsync(1000);
    expect(popup.close).not.toHaveBeenCalled();
  });

  it('ignores a result reported on a different flow channel', async () => {
    const popup = createFakePopup();
    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-12',
      waitOptions,
    );
    let isSettled = false;
    void pending.then(() => {
      isSettled = true;
    });

    const otherFlow = new BroadcastChannel(
      getToolsetOAuthChannelName('flow-other'),
    );
    otherFlow.postMessage({
      type: ToolsetOAuthResultType.Success,
      toolsetId: waitOptions.toolsetId,
      credentialsLevel: waitOptions.credentialsLevel,
    });
    await vi.advanceTimersByTimeAsync(0);

    expect(isSettled).toBe(false);
    otherFlow.close();
    vi.advanceTimersByTime(5 * 60 * 1000);
    await pending;
  });

  it('resolves immediately when the popup URL already carries a result', async () => {
    const popup = createFakePopup();
    popup.location.href = callbackUrl('toolsetOAuthResult=success');

    const pending = waitForToolsetOAuthResult(
      asWindow(popup),
      'flow-13',
      waitOptions,
    );

    await expect(pending).resolves.toMatchObject({
      type: ToolsetOAuthResultType.Success,
    });
    expect(popup.close).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
  });
});

describe('createToolsetOAuthBatchSession', () => {
  const AUTH = {
    clientId: 'client',
    authorizationEndpoint: 'https://auth.example.com/authorize',
  };
  const LEVEL = ToolsetCredentialsLevel.User;

  interface FakeBatchProxy {
    location: { href: string };
    opener: unknown;
    closed: boolean;
    close: ReturnType<typeof vi.fn>;
  }

  const createProxy = (): FakeBatchProxy => ({
    location: { href: 'about:blank' },
    opener: {},
    closed: false,
    close: vi.fn(function (this: FakeBatchProxy) {
      this.closed = true;
    }),
  });

  const windowIdOf = (proxy: FakeBatchProxy): string =>
    new URL(proxy.location.href).searchParams.get(
      ToolsetOAuthCallbackQuery.BatchWindow,
    ) ?? '';

  /** Plays the window side of the run channel by hand. */
  const createWindowEnd = (runId: string) => {
    const received: ToolsetOAuthBatchMessage[] = [];
    const channel = new BroadcastChannel(
      getToolsetOAuthBatchChannelName(runId),
    );
    channel.onmessage = (event: MessageEvent<ToolsetOAuthBatchMessage>) => {
      received.push(event.data);
    };
    const post = (message: ToolsetOAuthBatchMessage) =>
      channel.postMessage(message);
    return {
      navigates: () =>
        received.flatMap((message) =>
          message.type === ToolsetOAuthBatchMessageType.Navigate
            ? [message]
            : [],
        ),
      ofType: (type: ToolsetOAuthBatchMessageType) =>
        received.filter((message) => message.type === type),
      ready: (windowId: string, lastStepId: number) =>
        post({
          type: ToolsetOAuthBatchMessageType.Ready,
          runId,
          windowId,
          lastStepId,
        }),
      accept: (windowId: string, stepId: number) =>
        post({
          type: ToolsetOAuthBatchMessageType.Accepted,
          runId,
          windowId,
          stepId,
        }),
      release: (windowId: string) =>
        post({ type: ToolsetOAuthBatchMessageType.Released, runId, windowId }),
      close: () => channel.close(),
    };
  };

  /** Reports a step result as the callback page does and records the acknowledgements. */
  const reportStepResult = (
    flowId: string,
    message: ToolsetOAuthChannelMessage,
  ) => {
    const acknowledgements: unknown[] = [];
    const channel = new BroadcastChannel(getToolsetOAuthChannelName(flowId));
    channel.onmessage = (event: MessageEvent<unknown>) => {
      acknowledgements.push(event.data);
    };
    channel.postMessage(message);
    return {
      acknowledgements,
      repeat: () => channel.postMessage(message),
      close: () => channel.close(),
    };
  };

  const success = (toolsetId: string): ToolsetOAuthChannelMessage => ({
    type: ToolsetOAuthResultType.Success,
    toolsetId,
    credentialsLevel: LEVEL,
  });

  const disposers: (() => void)[] = [];
  let session: ToolsetOAuthBatchSession;
  let windowEnd: ReturnType<typeof createWindowEnd>;

  const startSession = (
    options: Partial<Parameters<typeof createToolsetOAuthBatchSession>[0]> = {},
  ) => {
    session = createToolsetOAuthBatchSession({
      callbackPath: CALLBACK_PATH,
      retryIntervalMs: 10,
      readyTimeoutMs: 300,
      acceptTimeoutMs: 300,
      resultTimeoutMs: 2000,
      closeGraceMs: 200,
      ...options,
    });
    windowEnd = createWindowEnd(session.runId);
    disposers.push(() => session.close(), windowEnd.close);
  };

  const openWindow = (): FakeBatchProxy => {
    const proxy = createProxy();
    vi.spyOn(window, 'open').mockReturnValue(asWindow(proxy));
    expect(session.openWindow()).toBe(true);
    return proxy;
  };

  /** Runs a step up to its acceptance and returns its pending outcome and command. */
  const startAcceptedStep = async (
    windowId: string,
    toolsetId: string,
    stepId: number,
  ) => {
    const outcome = session.runStep({
      auth: AUTH,
      toolsetId,
      credentialsLevel: LEVEL,
    });
    const findCommand = () =>
      windowEnd.navigates().find((message) => message.stepId === stepId);
    await vi.waitFor(() => expect(findCommand()).toBeTruthy());
    windowEnd.accept(windowId, stepId);
    const command = findCommand();
    return { outcome, flowId: command?.redirectState.state ?? '', command };
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const dispose of disposers.splice(0)) dispose();
    vi.restoreAllMocks();
  });

  it('runs two providers one after another in a single window', async () => {
    startSession();
    const proxy = openWindow();
    const windowId = windowIdOf(proxy);
    windowEnd.ready(windowId, 0);

    const first = await startAcceptedStep(windowId, 'toolsets/public/a', 1);
    expect(first.command?.redirectState).toMatchObject({
      toolsetId: 'toolsets/public/a',
      batch: { runId: session.runId, windowId, stepId: 1 },
    });
    const firstReport = reportStepResult(
      first.flowId,
      success('toolsets/public/a'),
    );
    disposers.push(firstReport.close);
    await expect(first.outcome).resolves.toEqual({
      type: ToolsetOAuthBatchStepOutcomeType.Success,
    });
    await vi.waitFor(() =>
      expect(firstReport.acknowledgements).toContainEqual({
        type: ToolsetOAuthChannelControlType.ResultAcknowledged,
      }),
    );

    windowEnd.ready(windowId, 1);
    const second = await startAcceptedStep(windowId, 'toolsets/public/b', 2);
    expect(second.flowId).not.toBe(first.flowId);
    const secondReport = reportStepResult(
      second.flowId,
      success('toolsets/public/b'),
    );
    disposers.push(secondReport.close);
    await expect(second.outcome).resolves.toEqual({
      type: ToolsetOAuthBatchStepOutcomeType.Success,
    });

    expect(window.open).toHaveBeenCalledOnce();
    expect(proxy.close).not.toHaveBeenCalled();
  });

  it('resolves a provider failure with its reason', async () => {
    startSession();
    const windowId = windowIdOf(openWindow());
    windowEnd.ready(windowId, 0);

    const step = await startAcceptedStep(windowId, 'toolsets/public/a', 1);
    disposers.push(
      reportStepResult(step.flowId, {
        type: ToolsetOAuthResultType.Failure,
        reason: ToolsetOAuthFailureReason.StateMismatch,
      }).close,
    );

    await expect(step.outcome).resolves.toEqual({
      type: ToolsetOAuthBatchStepOutcomeType.Failure,
      reason: ToolsetOAuthFailureReason.StateMismatch,
    });
  });

  it('keeps the first result and acknowledges every repeat of it', async () => {
    startSession();
    const windowId = windowIdOf(openWindow());
    windowEnd.ready(windowId, 0);

    const step = await startAcceptedStep(windowId, 'toolsets/public/a', 1);
    const report = reportStepResult(step.flowId, success('toolsets/public/a'));
    disposers.push(report.close);
    report.repeat();

    await expect(step.outcome).resolves.toEqual({
      type: ToolsetOAuthBatchStepOutcomeType.Success,
    });
    await vi.waitFor(() =>
      expect(report.acknowledgements.length).toBeGreaterThanOrEqual(2),
    );
  });

  it('sends the latest progress again when the window first answers', async () => {
    startSession();
    const windowId = windowIdOf(openWindow());
    const progress = { name: 'Jira', position: 1, total: 2 };

    session.showProgress(progress);
    windowEnd.ready(windowId, 0);

    await vi.waitFor(() =>
      expect(windowEnd.ofType(ToolsetOAuthBatchMessageType.Progress)).toEqual([
        {
          type: ToolsetOAuthBatchMessageType.Progress,
          runId: session.runId,
          windowId,
          progress,
        },
        {
          type: ToolsetOAuthBatchMessageType.Progress,
          runId: session.runId,
          windowId,
          progress,
        },
      ]),
    );
  });

  it('reports a lost window when it never becomes ready, and adopts it when it answers later', async () => {
    const onWindowAvailable = vi.fn();
    startSession({ readyTimeoutMs: 40, onWindowAvailable });
    const windowId = windowIdOf(openWindow());

    await expect(
      session.runStep({ auth: AUTH, toolsetId: 'a', credentialsLevel: LEVEL }),
    ).resolves.toEqual({ type: ToolsetOAuthBatchStepOutcomeType.WindowLost });
    expect(session.hasWindow()).toBe(false);

    windowEnd.ready(windowId, 0);

    await vi.waitFor(() => expect(onWindowAvailable).toHaveBeenCalledOnce());
    expect(session.hasWindow()).toBe(true);
  });

  it('reports a lost window when the window never accepts the step', async () => {
    startSession({ acceptTimeoutMs: 40 });
    const windowId = windowIdOf(openWindow());
    windowEnd.ready(windowId, 0);

    await expect(
      session.runStep({ auth: AUTH, toolsetId: 'a', credentialsLevel: LEVEL }),
    ).resolves.toEqual({ type: ToolsetOAuthBatchStepOutcomeType.WindowLost });
    expect(session.hasWindow()).toBe(false);
  });

  it('reports a lost window as soon as the window releases itself', async () => {
    startSession({ readyTimeoutMs: 5000 });
    const windowId = windowIdOf(openWindow());

    const outcome = session.runStep({
      auth: AUTH,
      toolsetId: 'a',
      credentialsLevel: LEVEL,
    });
    windowEnd.release(windowId);

    await expect(outcome).resolves.toEqual({
      type: ToolsetOAuthBatchStepOutcomeType.WindowLost,
    });
  });

  it('delivers a success that arrives after the window looked closed as one late success', async () => {
    const onLateSuccess = vi.fn();
    startSession({ onLateSuccess });
    const proxy = openWindow();
    const windowId = windowIdOf(proxy);
    windowEnd.ready(windowId, 0);

    const step = await startAcceptedStep(windowId, 'toolsets/public/a', 1);
    /* Let the acceptance arrive, then a provider severs the WindowProxy and the user returns. */
    await new Promise((resolve) => setTimeout(resolve, 30));
    proxy.closed = true;
    window.dispatchEvent(new Event('focus'));

    await expect(step.outcome).resolves.toEqual({
      type: ToolsetOAuthBatchStepOutcomeType.WindowLost,
    });

    const report = reportStepResult(step.flowId, success('toolsets/public/a'));
    disposers.push(report.close);
    report.repeat();

    await vi.waitFor(() =>
      expect(report.acknowledgements.length).toBeGreaterThanOrEqual(2),
    );
    expect(onLateSuccess).toHaveBeenCalledOnce();
    expect(onLateSuccess).toHaveBeenCalledWith({
      toolsetId: 'toolsets/public/a',
      credentialsLevel: LEVEL,
    });
  });

  it('resolves InvalidConfig without sending a command when the auth config cannot build a URL', async () => {
    startSession();
    const windowId = windowIdOf(openWindow());
    windowEnd.ready(windowId, 0);

    await expect(
      session.runStep({
        auth: { authorizationEndpoint: 'https://auth.example.com/authorize' },
        toolsetId: 'a',
        credentialsLevel: LEVEL,
      }),
    ).resolves.toEqual({
      type: ToolsetOAuthBatchStepOutcomeType.InvalidConfig,
    });
    expect(windowEnd.navigates()).toEqual([]);
    expect(session.hasWindow()).toBe(true);
  });

  it('has no window when the browser blocks it', async () => {
    startSession();
    vi.spyOn(window, 'open').mockReturnValue(null);

    expect(session.openWindow()).toBe(false);
    expect(session.hasWindow()).toBe(false);
    await expect(
      session.runStep({ auth: AUTH, toolsetId: 'a', credentialsLevel: LEVEL }),
    ).resolves.toEqual({ type: ToolsetOAuthBatchStepOutcomeType.WindowLost });
  });

  it('closes a replaced window when it opens a new one and again when the old one answers', async () => {
    startSession();
    const firstId = windowIdOf(openWindow());
    const secondId = windowIdOf(openWindow());

    windowEnd.ready(firstId, 0);
    windowEnd.ready('unknown-window', 0);

    const closeFirst = {
      type: ToolsetOAuthBatchMessageType.Close,
      runId: session.runId,
      windowId: firstId,
    };
    await vi.waitFor(() =>
      expect(windowEnd.ofType(ToolsetOAuthBatchMessageType.Close)).toEqual([
        closeFirst,
        closeFirst,
      ]),
    );
    expect(firstId).not.toBe(secondId);
  });

  it('closes every window and stops a running step on close', async () => {
    startSession();
    const proxy = openWindow();
    const windowId = windowIdOf(proxy);
    windowEnd.ready(windowId, 0);
    const step = await startAcceptedStep(windowId, 'a', 1);

    session.close();

    await expect(step.outcome).resolves.toEqual({
      type: ToolsetOAuthBatchStepOutcomeType.Stopped,
    });
    expect(proxy.close).toHaveBeenCalledOnce();
    await vi.waitFor(() =>
      expect(
        windowEnd.ofType(ToolsetOAuthBatchMessageType.Close),
      ).toContainEqual({
        type: ToolsetOAuthBatchMessageType.Close,
        runId: session.runId,
      }),
    );
    expect(session.hasWindow()).toBe(false);
    expect(session.openWindow()).toBe(false);
  });

  it('tells a window that answers just after close to close as well', async () => {
    startSession();
    const windowId = windowIdOf(openWindow());

    session.close();
    windowEnd.ready(windowId, 1);

    const closeThisWindow = {
      type: ToolsetOAuthBatchMessageType.Close,
      runId: session.runId,
      windowId,
    };
    await vi.waitFor(() =>
      expect(
        windowEnd.ofType(ToolsetOAuthBatchMessageType.Close),
      ).toContainEqual(closeThisWindow),
    );
  });
});
