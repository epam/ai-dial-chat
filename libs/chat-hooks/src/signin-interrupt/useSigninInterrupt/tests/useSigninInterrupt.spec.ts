import type {
  DialToolsetDto,
  GetExternalServiceResponseDto,
} from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ExternalServiceAuthType,
  ExternalServiceLoginOutcomeType,
} from '../../../external-services/useExternalServiceLogin';
import type {
  CreateToolsetOAuthBatchSessionOptions,
  ToolsetOAuthBatchSession,
} from '../../../oauth/handshake';
import { ToolsetAuthTypes } from '../../../oauth/types';
import {
  type ToolsetLoginOutcome,
  ToolsetLoginOutcomeType,
  type ToolsetLoginParams,
} from '../../../oauth/useToolsetLogin/useToolsetLogin';
import {
  type PendingExternalServiceSigninEvent,
  type PendingSigninEvent,
  PendingSigninEventKind,
  type PendingToolsetSigninEvent,
} from '../../../shared/client-channel';
import {
  SigninInterruptAnnouncementKind,
  SigninInterruptRowError,
  SigninInterruptRowStatus,
  SigninInterruptRunPhase,
} from '../../types';
import {
  type UseSigninInterruptOptions,
  useSigninInterrupt,
} from '../useSigninInterrupt';

const APP_ID = 'applications/public/finhub__1.0.0';
const SERVICE_NAME = 'finhub-api';

const apiKeyToolset = {
  id: 'toolsets/bucket/My%20Toolset__1.0',
  toolset: 'My Toolset',
  displayName: 'My Toolset',
  displayVersion: '1.0',
  authSettings: { authenticationType: ToolsetAuthTypes.ApiKey },
} as DialToolsetDto;

const toolsetEvent = (
  id: string,
  toolsetId = apiKeyToolset.id,
): PendingToolsetSigninEvent => ({
  kind: PendingSigninEventKind.Toolset,
  id,
  toolsetId,
});

const externalServiceEvent = (
  id: string,
  serviceName = SERVICE_NAME,
): PendingExternalServiceSigninEvent => ({
  kind: PendingSigninEventKind.ExternalService,
  id,
  appId: APP_ID,
  serviceName,
});

const makeOptions = (
  overrides: Partial<UseSigninInterruptOptions> = {},
): UseSigninInterruptOptions => ({
  pendingEvents: [],
  toolsets: [apiKeyToolset],
  activeLocale: 'en',
  primaryLocale: 'en',
  getToolset: vi.fn().mockRejectedValue(new Error('not found')),
  getExternalService: vi.fn().mockRejectedValue(new Error('not found')),
  loginToolset: vi
    .fn()
    .mockResolvedValue({ type: ToolsetLoginOutcomeType.Success }),
  loginExternalService: vi
    .fn()
    .mockResolvedValue({ type: ExternalServiceLoginOutcomeType.Success }),
  refetchToolsets: vi.fn().mockResolvedValue(undefined),
  reportEvent: vi.fn().mockResolvedValue(undefined),
  ...overrides,
});

const renderSigninInterrupt = (options: UseSigninInterruptOptions) =>
  renderHook((props: UseSigninInterruptOptions) => useSigninInterrupt(props), {
    initialProps: options,
  });

describe('useSigninInterrupt', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resolves a listed toolset without fetching it', () => {
    const options = makeOptions({ pendingEvents: [toolsetEvent('evt-1')] });
    const { result } = renderSigninInterrupt(options);

    expect(result.current.rows[0].info).toMatchObject({
      displayName: 'My Toolset',
      displayVersion: '1.0',
    });
    expect(result.current.rows[0].requiresApiKey).toBe(true);
    expect(result.current.rows[0].canSubmitLogin).toBe(false);
    expect(options.getToolset).not.toHaveBeenCalled();
  });

  it('fetches an external service once and shows the fallback name until it resolves', async () => {
    let resolveService: (value: GetExternalServiceResponseDto) => void = () =>
      undefined;
    const getExternalService = vi.fn().mockReturnValue(
      new Promise<GetExternalServiceResponseDto>((resolve) => {
        resolveService = resolve;
      }),
    );
    const { result } = renderSigninInterrupt(
      makeOptions({
        pendingEvents: [externalServiceEvent('evt-1')],
        getExternalService,
      }),
    );

    expect(result.current.rows[0].info.displayName).toBe(SERVICE_NAME);
    await act(async () => {
      resolveService({
        displayName: 'FinHub API',
        authenticationType: ExternalServiceAuthType.ApiKey,
      });
    });

    expect(result.current.rows[0].info.displayName).toBe('FinHub API');
    expect(getExternalService).toHaveBeenCalledOnce();
    expect(getExternalService).toHaveBeenCalledWith(APP_ID, SERVICE_NAME);
  });

  it('logs in to a toolset with the typed key, refetches toolsets, then reports success', async () => {
    const options = makeOptions({ pendingEvents: [toolsetEvent('evt-1')] });
    const { result } = renderSigninInterrupt(options);

    act(() => result.current.changeApiKey('evt-1', 'secret-key'));
    expect(result.current.rows[0].canSubmitLogin).toBe(true);
    act(() => result.current.login('evt-1'));

    expect(options.loginToolset).toHaveBeenCalledWith(
      expect.objectContaining({
        toolsetId: apiKeyToolset.id,
        apiKey: 'secret-key',
        forceStale: true,
        offlineUsageConsent: true,
      }),
    );
    await waitFor(() =>
      expect(options.reportEvent).toHaveBeenCalledWith('evt-1', 'success'),
    );
    expect(options.refetchToolsets).toHaveBeenCalledOnce();
    expect(result.current.announcement).toEqual({
      kind: SigninInterruptAnnouncementKind.LoginSucceeded,
      name: 'My Toolset',
    });
  });

  it('reports success for a sibling event on the same resource and level', async () => {
    const options = makeOptions({
      pendingEvents: [toolsetEvent('evt-1'), toolsetEvent('evt-2')],
    });
    const { result } = renderSigninInterrupt(options);

    act(() => result.current.login('evt-1'));

    await waitFor(() =>
      expect(options.reportEvent).toHaveBeenCalledWith('evt-2', 'success'),
    );
    expect(options.reportEvent).toHaveBeenCalledWith('evt-1', 'success');
  });

  it('passes the offline-use consent the user chose', async () => {
    const options = makeOptions({ pendingEvents: [toolsetEvent('evt-1')] });
    const { result } = renderSigninInterrupt(options);

    expect(result.current.isOfflineUsageConsentShown).toBe(true);
    act(() => result.current.setOfflineUsageConsent(false));
    act(() => result.current.login('evt-1'));

    expect(options.loginToolset).toHaveBeenCalledWith(
      expect.objectContaining({ offlineUsageConsent: false }),
    );
    await waitFor(() =>
      expect(result.current.announcement?.name).toBe('My Toolset'),
    );
  });

  it.each([
    [
      ToolsetLoginOutcomeType.PopupBlocked,
      SigninInterruptRowError.PopupBlocked,
    ],
    [ToolsetLoginOutcomeType.Failure, SigninInterruptRowError.LoginFailed],
    [ToolsetLoginOutcomeType.Cancelled, undefined],
  ])(
    'returns a toolset row to idle with error %s → %s',
    async (type, error) => {
      const options = makeOptions({
        pendingEvents: [toolsetEvent('evt-1')],
        loginToolset: vi.fn().mockResolvedValue({ type }),
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.login('evt-1'));
      expect(result.current.rows[0].isProcessing).toBe(true);

      await waitFor(() =>
        expect(result.current.rows[0].status).toBe(
          SigninInterruptRowStatus.Idle,
        ),
      );
      expect(result.current.rows[0].error).toBe(error);
      expect(options.reportEvent).not.toHaveBeenCalled();
    },
  );

  it.each([
    [
      ExternalServiceLoginOutcomeType.AdminConsentRequired,
      SigninInterruptRowError.AdminConsentRequired,
    ],
    [
      ExternalServiceLoginOutcomeType.OfflineUnavailable,
      SigninInterruptRowError.OfflineUnavailable,
    ],
    [
      ExternalServiceLoginOutcomeType.PopupBlocked,
      SigninInterruptRowError.PopupBlocked,
    ],
    [
      ExternalServiceLoginOutcomeType.Failure,
      SigninInterruptRowError.LoginFailed,
    ],
  ])(
    'maps the external-service outcome %s to the row error %s',
    async (type, error) => {
      const options = makeOptions({
        pendingEvents: [externalServiceEvent('evt-1')],
        getExternalService: vi.fn().mockResolvedValue({
          displayName: 'DIAL native',
          authenticationType: ExternalServiceAuthType.DialNative,
        }),
        loginExternalService: vi.fn().mockResolvedValue({ type }),
      });
      const { result } = renderSigninInterrupt(options);
      await waitFor(() =>
        expect(result.current.rows[0].isDialNative).toBe(true),
      );
      expect(result.current.isOfflineUsageConsentShown).toBe(false);

      act(() => result.current.login('evt-1'));

      await waitFor(() => expect(result.current.rows[0].error).toBe(error));
      expect(options.loginExternalService).toHaveBeenCalledWith(
        expect.objectContaining({
          appId: APP_ID,
          serviceId: SERVICE_NAME,
          authenticationType: ExternalServiceAuthType.DialNative,
          forceStale: true,
        }),
      );
      expect(options.reportEvent).not.toHaveBeenCalled();
    },
  );

  it('auto-resolves a NONE-auth external service once', async () => {
    const options = makeOptions({
      pendingEvents: [externalServiceEvent('evt-1')],
      getExternalService: vi.fn().mockResolvedValue({
        displayName: 'No-auth Service',
        authenticationType: ExternalServiceAuthType.None,
      }),
    });
    const { result, rerender } = renderSigninInterrupt(options);

    await waitFor(() =>
      expect(options.reportEvent).toHaveBeenCalledWith('evt-1', 'success'),
    );
    rerender({ ...options, pendingEvents: [...options.pendingEvents] });

    expect(options.reportEvent).toHaveBeenCalledOnce();
    expect(result.current.rows[0].requiresNoCredentials).toBe(true);
  });

  it('declines an event and announces it', async () => {
    const options = makeOptions({ pendingEvents: [toolsetEvent('evt-1')] });
    const { result } = renderSigninInterrupt(options);

    await act(() => result.current.decline('evt-1'));

    expect(options.reportEvent).toHaveBeenCalledWith('evt-1', 'denied');
    expect(result.current.announcement).toEqual({
      kind: SigninInterruptAnnouncementKind.Declined,
      name: 'My Toolset',
    });
  });

  it('lists resolved requests until nothing is pending', async () => {
    const options = makeOptions({
      pendingEvents: [toolsetEvent('evt-1'), externalServiceEvent('evt-2')],
    });
    const { result, rerender } = renderSigninInterrupt(options);

    await act(() => result.current.decline('evt-1'));
    rerender({ ...options, pendingEvents: [externalServiceEvent('evt-2')] });

    expect(result.current.resolvedRows).toEqual([
      {
        id: '1',
        kind: SigninInterruptAnnouncementKind.Declined,
        name: 'My Toolset',
      },
    ]);

    rerender({ ...options, pendingEvents: [] });

    await waitFor(() => expect(result.current.resolvedRows).toEqual([]));
  });

  it('lists one resolved request per event that a sibling login resolves', async () => {
    const options = makeOptions({
      pendingEvents: [
        toolsetEvent('evt-1'),
        toolsetEvent('evt-2'),
        externalServiceEvent('evt-3'),
      ],
    });
    const { result } = renderSigninInterrupt(options);

    act(() => result.current.login('evt-1'));

    await waitFor(() =>
      expect(result.current.resolvedRows).toEqual([
        {
          id: '1',
          kind: SigninInterruptAnnouncementKind.LoginSucceeded,
          name: 'My Toolset',
        },
        {
          id: '2',
          kind: SigninInterruptAnnouncementKind.LoginSucceeded,
          name: 'My Toolset',
        },
      ]),
    );
  });

  it('marks a row as logging in while its login runs, but not while it is declined', async () => {
    const options = makeOptions({
      pendingEvents: [toolsetEvent('evt-1'), toolsetEvent('evt-2')],
      loginToolset: vi.fn().mockReturnValue(new Promise(() => undefined)),
      reportEvent: vi.fn().mockReturnValue(new Promise(() => undefined)),
    });
    const { result } = renderSigninInterrupt(options);
    expect(result.current.rows[0].isLoggingIn).toBe(false);

    act(() => result.current.login('evt-1'));
    await waitFor(() => expect(result.current.rows[0].isLoggingIn).toBe(true));

    act(() => {
      void result.current.decline('evt-2');
    });
    expect(result.current.rows[1].isProcessing).toBe(true);
    expect(result.current.rows[1].isLoggingIn).toBe(false);
  });

  it('keeps a declined event pending with an error when reporting fails', async () => {
    const options = makeOptions({
      pendingEvents: [toolsetEvent('evt-1')],
      reportEvent: vi.fn().mockRejectedValue(new Error('network')),
    });
    const { result } = renderSigninInterrupt(options);

    await act(() => result.current.decline('evt-1'));

    expect(result.current.rows[0]).toMatchObject({
      status: SigninInterruptRowStatus.Idle,
      error: SigninInterruptRowError.DeclineFailed,
    });
  });

  it('declines every pending event', async () => {
    const options = makeOptions({
      pendingEvents: [toolsetEvent('evt-1'), externalServiceEvent('evt-2')],
    });
    const { result } = renderSigninInterrupt(options);

    act(() => result.current.declineAll());

    await waitFor(() =>
      expect(options.reportEvent).toHaveBeenCalledWith('evt-2', 'denied'),
    );
    expect(options.reportEvent).toHaveBeenCalledWith('evt-1', 'denied');
  });

  describe('stopping a waiting OAuth login', () => {
    const notionToolset = {
      id: 'toolsets/bucket/Notion__1.0',
      toolset: 'Notion',
      displayName: 'Notion',
      displayVersion: '1.0',
      authSettings: {
        authenticationType: ToolsetAuthTypes.OAuth,
        clientId: 'client',
        authorizationEndpoint: 'https://mcp.notion.com/authorize',
      },
    } as DialToolsetDto;

    /* A login that waits until its signal aborts, as the popup handshake does. */
    const waitUntilAborted = <T>(outcome: T) =>
      vi.fn(
        (params: { signal?: AbortSignal }) =>
          new Promise<T>((resolve) => {
            params.signal?.addEventListener('abort', () => resolve(outcome));
          }),
      );

    const oauthOptions = (overrides: Partial<UseSigninInterruptOptions> = {}) =>
      makeOptions({
        toolsets: [apiKeyToolset, notionToolset],
        pendingEvents: [toolsetEvent('evt-1', notionToolset.id)],
        loginToolset: waitUntilAborted({
          type: ToolsetLoginOutcomeType.Cancelled,
        }),
        ...overrides,
      });

    it('lets a decline stop a waiting OAuth login and reports only the decline', async () => {
      const options = oauthOptions();
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.login('evt-1'));
      expect(result.current.rows[0]).toMatchObject({
        isLoggingIn: true,
        canStopLogin: true,
      });
      const [{ signal }] = vi.mocked(options.loginToolset).mock.calls[0];

      await act(() => result.current.decline('evt-1'));

      expect(signal?.aborted).toBe(true);
      expect(options.reportEvent).toHaveBeenCalledOnce();
      expect(options.reportEvent).toHaveBeenCalledWith('evt-1', 'denied');
      expect(result.current.announcement).toEqual({
        kind: SigninInterruptAnnouncementKind.Declined,
        name: 'Notion',
      });
      /* The stopped login's `Cancelled` outcome does not return the row to idle. */
      expect(result.current.rows[0]).toMatchObject({
        status: SigninInterruptRowStatus.Processing,
        isLoggingIn: false,
        canStopLogin: false,
      });
    });

    it('returns the row to idle with a decline error when the decline report fails', async () => {
      const options = oauthOptions({
        reportEvent: vi.fn().mockRejectedValue(new Error('network')),
      });
      const { result } = renderSigninInterrupt(options);
      act(() => result.current.login('evt-1'));

      await act(() => result.current.decline('evt-1'));

      expect(result.current.rows[0]).toMatchObject({
        status: SigninInterruptRowStatus.Idle,
        error: SigninInterruptRowError.DeclineFailed,
        canStopLogin: false,
      });
    });

    it('stops offering a stop as soon as the login resolves, before its success is reported', async () => {
      const options = oauthOptions({
        loginToolset: vi
          .fn()
          .mockResolvedValue({ type: ToolsetLoginOutcomeType.Success }),
        refetchToolsets: vi.fn().mockReturnValue(new Promise(() => undefined)),
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.login('evt-1'));

      await waitFor(() => expect(options.refetchToolsets).toHaveBeenCalled());
      expect(result.current.rows[0]).toMatchObject({
        isProcessing: true,
        canStopLogin: false,
      });
    });

    it('never offers a stop for an API-key login', () => {
      const options = makeOptions({
        pendingEvents: [toolsetEvent('evt-1')],
        loginToolset: vi.fn().mockReturnValue(new Promise(() => undefined)),
      });
      const { result } = renderSigninInterrupt(options);
      act(() => result.current.changeApiKey('evt-1', 'secret-key'));

      act(() => result.current.login('evt-1'));

      expect(result.current.rows[0]).toMatchObject({
        isLoggingIn: true,
        canStopLogin: false,
      });
    });

    it('stops a waiting external-service OAuth login on decline', async () => {
      const loginExternalService = waitUntilAborted({
        type: ExternalServiceLoginOutcomeType.Cancelled,
      });
      const options = makeOptions({
        pendingEvents: [externalServiceEvent('evt-1')],
        getExternalService: vi.fn().mockResolvedValue({
          displayName: 'FinHub API',
          authenticationType: ExternalServiceAuthType.OAuth,
        }),
        loginExternalService,
      });
      const { result } = renderSigninInterrupt(options);
      await waitFor(() =>
        expect(result.current.rows[0].info.displayName).toBe('FinHub API'),
      );

      act(() => result.current.login('evt-1'));
      expect(result.current.rows[0].canStopLogin).toBe(true);
      await act(() => result.current.decline('evt-1'));

      expect(loginExternalService.mock.calls[0][0].signal?.aborted).toBe(true);
      expect(options.reportEvent).toHaveBeenCalledWith('evt-1', 'denied');
    });

    it('stops a waiting login on unmount', () => {
      const options = oauthOptions();
      const { result, unmount } = renderSigninInterrupt(options);
      act(() => result.current.login('evt-1'));
      const [{ signal }] = vi.mocked(options.loginToolset).mock.calls[0];

      unmount();

      expect(signal?.aborted).toBe(true);
    });
  });

  it('drops a row state once its event is no longer pending', async () => {
    const options = makeOptions({ pendingEvents: [toolsetEvent('evt-1')] });
    const { result, rerender } = renderSigninInterrupt(options);
    act(() => result.current.changeApiKey('evt-1', 'secret-key'));

    rerender({ ...options, pendingEvents: [] });
    rerender({
      ...options,
      pendingEvents: [toolsetEvent('evt-1')] as PendingSigninEvent[],
    });

    expect(result.current.rows[0].apiKey).toBe('');
  });

  describe('success reports', () => {
    it('binds reports to the channel current when the login started', async () => {
      const options = makeOptions({
        pendingEvents: [toolsetEvent('evt-1'), toolsetEvent('evt-2')],
        channelId: 'channel-1',
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.changeApiKey('evt-1', 'secret-key'));
      act(() => result.current.login('evt-1'));

      await waitFor(() =>
        expect(options.reportEvent).toHaveBeenCalledWith(
          'evt-2',
          'success',
          'channel-1',
        ),
      );
      expect(options.reportEvent).toHaveBeenCalledWith(
        'evt-1',
        'success',
        'channel-1',
      );
    });

    it('keeps a sibling whose report failed with a report retry that does not log in again', async () => {
      const reportEvent = vi
        .fn()
        .mockImplementation((eventId: string) =>
          eventId === 'evt-2'
            ? Promise.reject(new Error('network'))
            : Promise.resolve(),
        );
      const options = makeOptions({
        pendingEvents: [toolsetEvent('evt-1'), toolsetEvent('evt-2')],
        reportEvent,
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.changeApiKey('evt-1', 'secret-key'));
      act(() => result.current.login('evt-1'));

      await waitFor(() =>
        expect(result.current.rows[1]).toMatchObject({
          error: SigninInterruptRowError.ReportFailed,
          isReportRetry: true,
          status: SigninInterruptRowStatus.Idle,
        }),
      );
      expect(result.current.announcement?.name).toBe('My Toolset');

      reportEvent.mockResolvedValue(undefined);
      await act(() => result.current.retryReport('evt-2'));

      expect(options.loginToolset).toHaveBeenCalledOnce();
      expect(reportEvent).toHaveBeenLastCalledWith('evt-2', 'success');
    });

    it('marks a failed primary report as a report retry, not a login failure', async () => {
      const options = makeOptions({
        pendingEvents: [toolsetEvent('evt-1')],
        reportEvent: vi.fn().mockRejectedValue(new Error('network')),
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.changeApiKey('evt-1', 'secret-key'));
      act(() => result.current.login('evt-1'));

      await waitFor(() =>
        expect(result.current.rows[0].isReportRetry).toBe(true),
      );
      expect(result.current.announcement).toBeUndefined();
    });
  });

  describe('Log in all', () => {
    const oauthToolset = (id: string, name: string) =>
      ({
        id,
        toolset: name,
        displayName: name,
        displayVersion: '1.0',
        authSettings: {
          authenticationType: ToolsetAuthTypes.OAuth,
          clientId: 'client',
          authorizationEndpoint: `https://${name.toLowerCase()}.example.com/authorize`,
        },
      }) as DialToolsetDto;

    const JIRA = oauthToolset('toolsets/bucket/Jira__1.0', 'Jira');
    const DOCS = oauthToolset('toolsets/bucket/Docs__1.0', 'Docs');

    interface FakeSession extends ToolsetOAuthBatchSession {
      options: Omit<CreateToolsetOAuthBatchSessionOptions, 'callbackPath'>;
    }

    const createSessionFactory = () => {
      const sessions: FakeSession[] = [];
      const factory = vi.fn(
        (
          options: Omit<CreateToolsetOAuthBatchSessionOptions, 'callbackPath'>,
        ) => {
          let hasWindow = false;
          const session: FakeSession = {
            options,
            runId: `run-${sessions.length + 1}`,
            hasWindow: vi.fn(() => hasWindow),
            openWindow: vi.fn(() => {
              hasWindow = true;
              return true;
            }),
            showProgress: vi.fn(),
            runStep: vi.fn(),
            close: vi.fn(() => {
              hasWindow = false;
            }),
          };
          sessions.push(session);
          return session;
        },
      );
      return { factory, sessions };
    };

    /** A login mock that resolves per toolset from a queue of outcomes, defaulting to success. */
    const createLogin = (
      outcomes: Record<
        string,
        (ToolsetLoginOutcome | Promise<ToolsetLoginOutcome>)[]
      > = {},
    ) =>
      vi.fn(async (params: ToolsetLoginParams) => {
        const next = outcomes[params.toolsetId]?.shift();
        return next ?? { type: ToolsetLoginOutcomeType.Success };
      });

    const runOptions = (
      overrides: Partial<UseSigninInterruptOptions> = {},
    ): UseSigninInterruptOptions =>
      makeOptions({
        toolsets: [apiKeyToolset, JIRA, DOCS],
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('key-1'),
          toolsetEvent('docs-1', DOCS.id),
        ],
        isBulkLoginEnabled: true,
        channelId: 'channel-1',
        ...overrides,
      });

    const deferred = <T>() => {
      let resolve: (value: T) => void = () => undefined;
      const promise = new Promise<T>((resolvePromise) => {
        resolve = resolvePromise;
      });
      return { promise, resolve };
    };

    it('offers Log in all only with the flag and two distinct toolset targets', () => {
      const cases: [Partial<UseSigninInterruptOptions>, boolean][] = [
        [{}, true],
        [{ isBulkLoginEnabled: false }, false],
        [
          {
            pendingEvents: [
              toolsetEvent('key-1'),
              toolsetEvent('key-2'),
              externalServiceEvent('svc-1'),
            ],
          },
          false,
        ],
        [
          {
            pendingEvents: [
              toolsetEvent('jira-1', JIRA.id),
              externalServiceEvent('svc-1'),
            ],
          },
          false,
        ],
        [
          {
            pendingEvents: [
              toolsetEvent('jira-1', JIRA.id),
              toolsetEvent('docs-1', DOCS.id),
              externalServiceEvent('svc-1'),
            ],
          },
          true,
        ],
      ];
      for (const [overrides, expected] of cases) {
        const { result, unmount } = renderSigninInterrupt(
          runOptions(overrides),
        );
        expect(result.current.canLogInAll).toBe(expected);
        unmount();
      }
    });

    it('does not offer Log in all while a toolset has no metadata yet', () => {
      const { result } = renderSigninInterrupt(
        runOptions({
          pendingEvents: [
            toolsetEvent('jira-1', JIRA.id),
            toolsetEvent('unknown-1', 'toolsets/bucket/Unknown__1.0'),
          ],
        }),
      );

      expect(result.current.canLogInAll).toBe(false);
    });

    it('refuses to start while an API key is empty and asks to focus that field', () => {
      const { factory } = createSessionFactory();
      const options = runOptions({ createBatchSession: factory });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());

      expect(options.loginToolset).not.toHaveBeenCalled();
      expect(factory).not.toHaveBeenCalled();
      expect(result.current.run).toBeUndefined();
      expect(result.current.rows[1].error).toBe(
        SigninInterruptRowError.ApiKeyRequired,
      );
      expect(result.current.apiKeyFocusRequest).toEqual({
        eventId: 'key-1',
        requestId: 1,
      });
    });

    it('runs API-key targets first, then OAuth targets in display order, in one window with the snapshotted consent', async () => {
      const { factory, sessions } = createSessionFactory();
      const loginToolset = createLogin();
      const options = runOptions({ createBatchSession: factory, loginToolset });
      const { result } = renderSigninInterrupt(options);
      act(() => result.current.changeApiKey('key-1', 'secret-key'));
      act(() => result.current.setOfflineUsageConsent(false));

      act(() => result.current.logInAll());
      expect(sessions[0].openWindow).toHaveBeenCalledOnce();
      act(() => result.current.setOfflineUsageConsent(true));

      await waitFor(() => expect(result.current.run).toBeUndefined());
      expect(
        loginToolset.mock.calls.map(([params]) => params.toolsetId),
      ).toEqual([apiKeyToolset.id, JIRA.id, DOCS.id]);
      expect(loginToolset).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          apiKey: 'secret-key',
          authenticationType: ToolsetAuthTypes.ApiKey,
          forceStale: true,
          offlineUsageConsent: false,
          batchSession: undefined,
        }),
      );
      expect(loginToolset).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          authenticationType: ToolsetAuthTypes.OAuth,
          forceStale: true,
          offlineUsageConsent: false,
          batchSession: sessions[0],
        }),
      );
      for (const id of ['key-1', 'jira-1', 'docs-1']) {
        expect(options.reportEvent).toHaveBeenCalledWith(
          id,
          'success',
          'channel-1',
        );
      }
      expect(options.refetchToolsets).toHaveBeenCalledTimes(3);
      expect(sessions[0].showProgress).toHaveBeenCalledWith({
        name: 'Jira',
        position: 2,
        total: 3,
      });
      expect(sessions[0].close).toHaveBeenCalled();
      expect(factory).toHaveBeenCalledOnce();
    });

    it('does not offer to stop a run step from its row', async () => {
      const { factory } = createSessionFactory();
      const step = deferred<ToolsetLoginOutcome>();
      const loginToolset = createLogin({ [JIRA.id]: [step.promise] });
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());

      await waitFor(() =>
        expect(result.current.rows[0].isLoggingIn).toBe(true),
      );
      expect(result.current.rows[0].canStopLogin).toBe(false);
      await act(async () => {
        step.resolve({ type: ToolsetLoginOutcomeType.Success });
      });
    });

    it('logs in once for duplicate requests of one target and reports each of them', async () => {
      const { factory } = createSessionFactory();
      const loginToolset = createLogin();
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('jira-2', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());

      await waitFor(() => expect(result.current.run).toBeUndefined());
      expect(loginToolset).toHaveBeenCalledTimes(2);
      expect(options.reportEvent).toHaveBeenCalledWith(
        'jira-2',
        'success',
        'channel-1',
      );
    });

    it('moves past a failed step and leaves its row with the login error', async () => {
      const { factory } = createSessionFactory();
      const loginToolset = createLogin({
        [apiKeyToolset.id]: [{ type: ToolsetLoginOutcomeType.Failure }],
        [JIRA.id]: [{ type: ToolsetLoginOutcomeType.Failure }],
      });
      const options = runOptions({ createBatchSession: factory, loginToolset });
      const { result } = renderSigninInterrupt(options);
      act(() => result.current.changeApiKey('key-1', 'wrong-key'));

      act(() => result.current.logInAll());

      await waitFor(() => expect(result.current.run).toBeUndefined());
      expect(loginToolset).toHaveBeenCalledTimes(3);
      expect(result.current.rows[0].error).toBe(
        SigninInterruptRowError.LoginFailed,
      );
      expect(result.current.rows[1].error).toBe(
        SigninInterruptRowError.LoginFailed,
      );
      expect(options.reportEvent).toHaveBeenCalledOnce();
      expect(options.reportEvent).toHaveBeenCalledWith(
        'docs-1',
        'success',
        'channel-1',
      );
    });

    it('pauses on a lost window and continues in a new window without a second logout', async () => {
      const { factory, sessions } = createSessionFactory();
      const loginToolset = createLogin({
        [JIRA.id]: [{ type: ToolsetLoginOutcomeType.WindowLost }],
      });
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());
      await waitFor(() =>
        expect(result.current.run?.phase).toBe(SigninInterruptRunPhase.Paused),
      );
      expect(result.current.run).toMatchObject({
        name: 'Jira',
        position: 1,
        total: 2,
        eventId: 'jira-1',
      });
      expect(result.current.rows[0].isProcessing).toBe(false);
      expect(result.current.rows[0].isLoginDisabled).toBe(true);

      /* The window was lost, so Continue opens a replacement inside the click. */
      vi.mocked(sessions[0].hasWindow).mockReturnValue(false);
      act(() => result.current.continueRun());
      expect(sessions[0].openWindow).toHaveBeenCalledTimes(2);

      await waitFor(() => expect(result.current.run).toBeUndefined());
      const jiraCalls = loginToolset.mock.calls.filter(
        ([params]) => params.toolsetId === JIRA.id,
      );
      expect(jiraCalls.map(([params]) => params.forceStale)).toEqual([
        true,
        false,
      ]);
    });

    it('confirms a late success without another login and continues once the window answers', async () => {
      const { factory, sessions } = createSessionFactory();
      const loginToolset = createLogin({
        [JIRA.id]: [{ type: ToolsetLoginOutcomeType.WindowLost }],
      });
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());
      await waitFor(() =>
        expect(result.current.run?.phase).toBe(SigninInterruptRunPhase.Paused),
      );

      act(() => {
        sessions[0].options.onLateSuccess?.({
          toolsetId: JIRA.id,
          credentialsLevel: loginToolset.mock.calls[0][0].credentialsLevel,
        });
      });

      await waitFor(() => expect(result.current.run).toBeUndefined());
      expect(options.reportEvent).toHaveBeenCalledWith(
        'jira-1',
        'success',
        'channel-1',
      );
      expect(
        loginToolset.mock.calls.map(([params]) => params.toolsetId),
      ).toEqual([JIRA.id, DOCS.id]);
    });

    it('keeps a target that arrives during the run out of it', async () => {
      const { factory } = createSessionFactory();
      const jiraLogin = deferred<ToolsetLoginOutcome>();
      const loginToolset = createLogin({ [JIRA.id]: [jiraLogin.promise] });
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result, rerender } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());
      await waitFor(() => expect(loginToolset).toHaveBeenCalledOnce());
      rerender({
        ...options,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
          toolsetEvent('key-1'),
        ],
      });
      await act(async () => {
        jiraLogin.resolve({ type: ToolsetLoginOutcomeType.Success });
      });

      await waitFor(() => expect(result.current.run).toBeUndefined());
      expect(
        loginToolset.mock.calls.map(([params]) => params.toolsetId),
      ).toEqual([JIRA.id, DOCS.id]);
      expect(result.current.rows[2]).toMatchObject({
        status: SigninInterruptRowStatus.Idle,
        isLoginDisabled: false,
      });
    });

    it('skips a target declined during the run', async () => {
      const { factory } = createSessionFactory();
      const jiraLogin = deferred<ToolsetLoginOutcome>();
      const loginToolset = createLogin({ [JIRA.id]: [jiraLogin.promise] });
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result, rerender } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());
      await waitFor(() => expect(loginToolset).toHaveBeenCalledOnce());
      await act(() => result.current.decline('docs-1'));
      expect(options.reportEvent).toHaveBeenCalledWith(
        'docs-1',
        'denied',
        'channel-1',
      );
      rerender({
        ...options,
        pendingEvents: [toolsetEvent('jira-1', JIRA.id)],
      });
      await act(async () => {
        jiraLogin.resolve({ type: ToolsetLoginOutcomeType.Success });
      });

      await waitFor(() => expect(result.current.run).toBeUndefined());
      expect(loginToolset).toHaveBeenCalledOnce();
    });

    it('starts one run for repeated activations and ignores row logins meanwhile', async () => {
      const { factory } = createSessionFactory();
      const jiraLogin = deferred<ToolsetLoginOutcome>();
      const loginToolset = createLogin({ [JIRA.id]: [jiraLogin.promise] });
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result } = renderSigninInterrupt(options);

      act(() => {
        result.current.logInAll();
        result.current.logInAll();
      });
      act(() => result.current.logInAll());
      act(() => result.current.login('docs-1'));

      expect(factory).toHaveBeenCalledOnce();
      expect(result.current.canLogInAll).toBe(false);
      await waitFor(() => expect(loginToolset).toHaveBeenCalledOnce());
      await act(async () => {
        jiraLogin.resolve({ type: ToolsetLoginOutcomeType.Success });
      });
      await waitFor(() => expect(result.current.run).toBeUndefined());
      expect(loginToolset).toHaveBeenCalledTimes(2);
    });

    it('keeps the run going past a failed report and retries only that report', async () => {
      const { factory } = createSessionFactory();
      const reportEvent = vi
        .fn()
        .mockImplementation((eventId: string) =>
          eventId === 'jira-1'
            ? Promise.reject(new Error('network'))
            : Promise.resolve(),
        );
      const loginToolset = createLogin();
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        reportEvent,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());
      await waitFor(() => expect(result.current.run).toBeUndefined());

      expect(result.current.rows[0].isReportRetry).toBe(true);
      expect(reportEvent).toHaveBeenCalledWith(
        'docs-1',
        'success',
        'channel-1',
      );

      reportEvent.mockResolvedValue(undefined);
      await act(() => result.current.retryReport('jira-1'));

      expect(loginToolset).toHaveBeenCalledTimes(2);
      expect(reportEvent).toHaveBeenLastCalledWith(
        'jira-1',
        'success',
        'channel-1',
      );
    });

    it('stops without declining anything, and closes the window', async () => {
      const { factory, sessions } = createSessionFactory();
      const jiraLogin = deferred<ToolsetLoginOutcome>();
      const loginToolset = createLogin({ [JIRA.id]: [jiraLogin.promise] });
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());
      await waitFor(() =>
        expect(result.current.rows[0].isProcessing).toBe(true),
      );
      act(() => result.current.stopRun());

      expect(result.current.run).toBeUndefined();
      expect(sessions[0].close).toHaveBeenCalledOnce();
      expect(result.current.rows[0].isProcessing).toBe(false);
      expect(result.current.rows[0].isLoginDisabled).toBe(false);

      await act(async () => {
        jiraLogin.resolve({ type: ToolsetLoginOutcomeType.Cancelled });
      });
      expect(loginToolset).toHaveBeenCalledOnce();
      expect(options.reportEvent).not.toHaveBeenCalled();
    });

    it('stops when the flag turns off or the channel is replaced', async () => {
      for (const change of [
        { isBulkLoginEnabled: false },
        { channelId: 'channel-2' },
      ]) {
        const { factory, sessions } = createSessionFactory();
        const jiraLogin = deferred<ToolsetLoginOutcome>();
        const loginToolset = createLogin({ [JIRA.id]: [jiraLogin.promise] });
        const options = runOptions({
          createBatchSession: factory,
          loginToolset,
          pendingEvents: [
            toolsetEvent('jira-1', JIRA.id),
            toolsetEvent('docs-1', DOCS.id),
          ],
        });
        const { result, rerender, unmount } = renderSigninInterrupt(options);

        act(() => result.current.logInAll());
        await waitFor(() => expect(loginToolset).toHaveBeenCalledOnce());
        rerender({ ...options, ...change });

        expect(result.current.run).toBeUndefined();
        expect(sessions[0].close).toHaveBeenCalled();
        await act(async () => {
          jiraLogin.resolve({ type: ToolsetLoginOutcomeType.Success });
        });
        expect(loginToolset).toHaveBeenCalledOnce();
        expect(options.reportEvent).not.toHaveBeenCalled();
        unmount();
      }
    });

    it('stops the run before declining everything', async () => {
      const { factory, sessions } = createSessionFactory();
      const jiraLogin = deferred<ToolsetLoginOutcome>();
      const loginToolset = createLogin({ [JIRA.id]: [jiraLogin.promise] });
      const options = runOptions({
        createBatchSession: factory,
        loginToolset,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
        ],
      });
      const { result } = renderSigninInterrupt(options);

      act(() => result.current.logInAll());
      await waitFor(() => expect(loginToolset).toHaveBeenCalledOnce());
      act(() => result.current.declineAll());

      expect(sessions[0].close).toHaveBeenCalled();
      await waitFor(() =>
        expect(options.reportEvent).toHaveBeenCalledWith(
          'docs-1',
          'denied',
          'channel-1',
        ),
      );
      expect(options.reportEvent).toHaveBeenCalledWith(
        'jira-1',
        'denied',
        'channel-1',
      );
    });
  });
});
