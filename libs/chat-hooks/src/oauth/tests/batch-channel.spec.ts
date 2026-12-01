import { decodeJsonFromBase64 } from '@epam/ai-dial-chat-shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getToolsetOAuthBatchChannelName,
  isNavigableProviderUrl,
  readBatchWindowIdentity,
  startBatchWindowWaiting,
} from '../batch-channel';
import type { ToolsetOAuthBatchMessage, ToolsetRedirectState } from '../models';
import {
  TOOLSET_REDIRECT_STATE_KEY,
  ToolsetCredentialsLevel,
  ToolsetOAuthBatchMessageType,
  ToolsetOAuthCallbackQuery,
} from '../types';

const RUN_ID = 'run-1';
const WINDOW_ID = 'window-1';
const PROVIDER_URL = 'https://auth.example.com/authorize?state=s2';

/** The initiating tab's end of the run channel, recording what the window sends. */
const createRunEnd = () => {
  const received: ToolsetOAuthBatchMessage[] = [];
  const channel = new BroadcastChannel(getToolsetOAuthBatchChannelName(RUN_ID));
  channel.onmessage = (event: MessageEvent<ToolsetOAuthBatchMessage>) => {
    received.push(event.data);
  };
  return {
    received,
    post: (message: unknown) => channel.postMessage(message),
    ofType: (type: ToolsetOAuthBatchMessageType) =>
      received.filter((message) => message.type === type),
    close: () => channel.close(),
  };
};

const redirectStateFor = (stepId: number): ToolsetRedirectState => ({
  toolsetId: 'toolsets/public/t2',
  credentialsLevel: ToolsetCredentialsLevel.User,
  state: 's2',
  batch: { runId: RUN_ID, windowId: WINDOW_ID, stepId },
});

const navigateCommand = (
  stepId: number,
  overrides: Partial<Record<string, unknown>> = {},
) => ({
  type: ToolsetOAuthBatchMessageType.Navigate,
  runId: RUN_ID,
  windowId: WINDOW_ID,
  stepId,
  url: PROVIDER_URL,
  redirectState: redirectStateFor(stepId),
  ...overrides,
});

describe('batch-channel', () => {
  describe('readBatchWindowIdentity', () => {
    it('reads the run and window ids of a waiting window', () => {
      const params = new URLSearchParams({
        [ToolsetOAuthCallbackQuery.BatchRun]: RUN_ID,
        [ToolsetOAuthCallbackQuery.BatchWindow]: WINDOW_ID,
      });

      expect(readBatchWindowIdentity(params)).toEqual({
        runId: RUN_ID,
        windowId: WINDOW_ID,
      });
    });

    it('returns null when either id is missing', () => {
      expect(
        readBatchWindowIdentity(
          new URLSearchParams({ [ToolsetOAuthCallbackQuery.BatchRun]: RUN_ID }),
        ),
      ).toBeNull();
    });
  });

  describe('isNavigableProviderUrl', () => {
    it.each([
      ['https://auth.example.com/authorize', true],
      ['http://localhost:4000/authorize', true],
      ['javascript:alert(1)', false],
      ['data:text/html,hi', false],
      ['not a url', false],
      [42, false],
    ])('reports whether %s is navigable (%s)', (url, expected) => {
      expect(isNavigableProviderUrl(url)).toBe(expected);
    });
  });

  describe('startBatchWindowWaiting', () => {
    let runEnd: ReturnType<typeof createRunEnd>;
    let cleanup: (() => void) | undefined;
    const navigate = vi.fn<(url: string) => void>();
    const close = vi.fn<() => void>();
    const onProgress = vi.fn();
    const onIdle = vi.fn();

    const start = (lastStepId = 0, idleTimeoutMs = 5000) => {
      cleanup = startBatchWindowWaiting({
        runId: RUN_ID,
        windowId: WINDOW_ID,
        lastStepId,
        onProgress,
        onIdle,
        navigate,
        close,
        idleTimeoutMs,
        retryIntervalMs: 10,
      });
    };

    beforeEach(() => {
      vi.clearAllMocks();
      sessionStorage.clear();
      runEnd = createRunEnd();
    });

    afterEach(() => {
      cleanup?.();
      cleanup = undefined;
      runEnd.close();
    });

    it('repeats a ready message naming its last step', async () => {
      start(3);

      await vi.waitFor(() =>
        expect(
          runEnd.ofType(ToolsetOAuthBatchMessageType.Ready).length,
        ).toBeGreaterThan(1),
      );
      expect(runEnd.ofType(ToolsetOAuthBatchMessageType.Ready)[0]).toEqual({
        type: ToolsetOAuthBatchMessageType.Ready,
        runId: RUN_ID,
        windowId: WINDOW_ID,
        lastStepId: 3,
      });
    });

    it('accepts a later step: stores its redirect state, confirms it and navigates once', async () => {
      start(1);

      runEnd.post(navigateCommand(2));

      await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());
      expect(navigate).toHaveBeenCalledWith(PROVIDER_URL);
      expect(runEnd.ofType(ToolsetOAuthBatchMessageType.Accepted)).toEqual([
        {
          type: ToolsetOAuthBatchMessageType.Accepted,
          runId: RUN_ID,
          windowId: WINDOW_ID,
          stepId: 2,
        },
      ]);
      const stored = sessionStorage.getItem(TOOLSET_REDIRECT_STATE_KEY);
      expect(decodeJsonFromBase64(stored ?? '')).toEqual(redirectStateFor(2));
    });

    it('confirms a repeated command for the accepted step without navigating again', async () => {
      start();

      runEnd.post(navigateCommand(1));
      runEnd.post(navigateCommand(1));

      await vi.waitFor(() =>
        expect(
          runEnd.ofType(ToolsetOAuthBatchMessageType.Accepted),
        ).toHaveLength(2),
      );
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());
    });

    it('stops repeating its ready message once it accepted a step', async () => {
      start();
      runEnd.post(navigateCommand(1));
      await vi.waitFor(() => expect(navigate).toHaveBeenCalledOnce());

      const count = runEnd.ofType(ToolsetOAuthBatchMessageType.Ready).length;
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(runEnd.ofType(ToolsetOAuthBatchMessageType.Ready)).toHaveLength(
        count,
      );
    });

    it.each([
      ['an earlier step', navigateCommand(2)],
      ['another window', navigateCommand(4, { windowId: 'window-2' })],
      ['a non-HTTP URL', navigateCommand(4, { url: 'javascript:alert(1)' })],
      [
        'a redirect state of another step',
        navigateCommand(4, { redirectState: redirectStateFor(5) }),
      ],
      [
        'a redirect state of another run',
        navigateCommand(4, {
          redirectState: {
            ...redirectStateFor(4),
            batch: { runId: 'run-2', windowId: WINDOW_ID, stepId: 4 },
          },
        }),
      ],
      [
        'a redirect state without a resource id',
        navigateCommand(4, {
          redirectState: { batch: redirectStateFor(4).batch },
        }),
      ],
    ])('ignores a command for %s', async (_label, command) => {
      start(2);

      runEnd.post(command);
      runEnd.post({ ...navigateCommand(9), runId: 'run-2' });
      await new Promise((resolve) => setTimeout(resolve, 50));

      expect(navigate).not.toHaveBeenCalled();
      expect(runEnd.ofType(ToolsetOAuthBatchMessageType.Accepted)).toEqual([]);
      expect(sessionStorage.getItem(TOOLSET_REDIRECT_STATE_KEY)).toBeNull();
    });

    it('shows the progress the run sends to this window', async () => {
      start();
      const progress = { name: 'Jira', position: 2, total: 3 };

      runEnd.post({
        type: ToolsetOAuthBatchMessageType.Progress,
        runId: RUN_ID,
        windowId: 'window-2',
        progress: { name: 'Other', position: 1, total: 3 },
      });
      runEnd.post({
        type: ToolsetOAuthBatchMessageType.Progress,
        runId: RUN_ID,
        windowId: WINDOW_ID,
        progress,
      });

      await vi.waitFor(() => expect(onProgress).toHaveBeenCalledWith(progress));
      expect(onProgress).toHaveBeenCalledOnce();
    });

    it('goes idle and releases itself when the run falls silent', async () => {
      start(0, 40);

      await vi.waitFor(() => expect(onIdle).toHaveBeenCalledOnce());
      await vi.waitFor(() =>
        expect(runEnd.ofType(ToolsetOAuthBatchMessageType.Released)).toEqual([
          {
            type: ToolsetOAuthBatchMessageType.Released,
            runId: RUN_ID,
            windowId: WINDOW_ID,
          },
        ]),
      );

      runEnd.post(navigateCommand(1));
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(navigate).not.toHaveBeenCalled();
    });

    it('releases itself when its page is hidden while waiting', async () => {
      start();

      window.dispatchEvent(new Event('pagehide'));

      await vi.waitFor(() =>
        expect(
          runEnd.ofType(ToolsetOAuthBatchMessageType.Released),
        ).toHaveLength(1),
      );
    });

    it('closes on a close command for this window or for the whole run', async () => {
      start();

      runEnd.post({
        type: ToolsetOAuthBatchMessageType.Close,
        runId: RUN_ID,
        windowId: 'window-2',
      });
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(close).not.toHaveBeenCalled();

      runEnd.post({ type: ToolsetOAuthBatchMessageType.Close, runId: RUN_ID });
      await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
    });
  });
});
