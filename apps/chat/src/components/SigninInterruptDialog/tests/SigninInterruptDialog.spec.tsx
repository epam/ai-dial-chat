import { ExternalServiceLoginOutcomeType } from '@epam/ai-dial-chat-hooks/external-services';
import {
  ToolsetAuthTypes,
  ToolsetLoginOutcomeType,
} from '@epam/ai-dial-chat-hooks/oauth';
import { PendingSigninEventKind } from '@epam/ai-dial-chat-hooks/utils';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ResourceConsentI18nKeys,
  ToolsetSigninI18nKeys,
} from '../../../constants/translation-keys';
import {
  useAppConfig,
  useFeatureFlag,
} from '../../../context/AppConfigContext';
import { useUser } from '../../../context/auth/UserContext';
import { useClientChannel } from '../../../context/ClientChannelContext';
import { useDeployments } from '../../../context/DeploymentsContext';
import { useExternalServiceLogin } from '../../../hooks/externalServices/useExternalServiceLogin';
import { useToolsetLogin } from '../../../hooks/toolsets/useToolsetLogin';
import { useUiFeature } from '../../../hooks/useUiFeature';
import {
  getResourceConsent,
  grantResourceConsent,
} from '../../../server-api/consent';
import { getExternalService } from '../../../server-api/external-services';
import { getToolset } from '../../../server-api/toolsets';
import SigninInterruptDialog from '../SigninInterruptDialog';

vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
vi.mock('../../../context/ClientChannelContext', () => ({
  useClientChannel: vi.fn(),
}));
vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: vi.fn(),
}));
vi.mock('../../../hooks/useUiFeature');
vi.mock('../../../context/auth/UserContext', () => ({ useUser: vi.fn() }));
vi.mock('../../../server-api/consent', () => ({
  getResourceConsent: vi.fn(),
  grantResourceConsent: vi.fn(),
}));
vi.mock('../../../hooks/toolsets/useToolsetLogin', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../../hooks/toolsets/useToolsetLogin')
    >();
  return { ...actual, useToolsetLogin: vi.fn() };
});
vi.mock(
  '../../../hooks/externalServices/useExternalServiceLogin',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../../hooks/externalServices/useExternalServiceLogin')
      >();
    return { ...actual, useExternalServiceLogin: vi.fn() };
  },
);
vi.mock('../../../server-api/toolsets', () => ({
  getToolset: vi.fn().mockRejectedValue(new Error('not found')),
}));
vi.mock('../../../server-api/external-services', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../../server-api/external-services')
    >();
  return { ...actual, getExternalService: vi.fn() };
});

const mockUseClientChannel = vi.mocked(useClientChannel);
const mockUseFeatureFlag = vi.mocked(useFeatureFlag);
const mockUseUiFeature = vi.mocked(useUiFeature);
const mockUseDeployments = vi.mocked(useDeployments);
const mockUseToolsetLogin = vi.mocked(useToolsetLogin);
const mockUseExternalServiceLogin = vi.mocked(useExternalServiceLogin);
const mockGetToolset = vi.mocked(getToolset);
const mockGetExternalService = vi.mocked(getExternalService);

const apiKeyToolset = {
  id: 'toolsets/bucket/My%20Toolset__1.0',
  toolset: 'My Toolset',
  displayName: 'My Toolset',
  displayVersion: '1.0',
  authSettings: { authenticationType: ToolsetAuthTypes.ApiKey },
};

const toolsetEvent = (id: string, toolsetId: string) => ({
  kind: PendingSigninEventKind.Toolset as const,
  id,
  toolsetId,
});

const externalServiceEvent = (
  id: string,
  appId: string,
  serviceName: string,
) => ({
  kind: PendingSigninEventKind.ExternalService as const,
  id,
  appId,
  serviceName,
});

const makeDeploymentsValue = (toolsets: unknown[] = []) => ({
  items: [],
  selectedItemId: null,
  setSelectedItemId: vi.fn(),
  restoreSelectedItemId: vi.fn(),
  restoreDefaultSelection: vi.fn(),
  selectedDeploymentConfiguration: null,
  isLoading: false,
  error: null,
  schemas: [],
  toolsets,
  refetchToolsets: vi.fn().mockResolvedValue(undefined),
  refetchDeployments: vi.fn().mockResolvedValue(undefined),
  selectedDeploymentDetails: null,
  isDeploymentDetailsLoading: false,
  mergeSharedItem: vi.fn(),
});

describe('SigninInterruptDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetToolset.mockRejectedValue(new Error('not found'));
    mockGetExternalService.mockRejectedValue(new Error('not found'));
    mockUseFeatureFlag.mockReturnValue(true);
    mockUseUiFeature.mockReturnValue(true);
    mockUseExternalServiceLogin.mockReturnValue({ login: vi.fn() });
    vi.mocked(useAppConfig).mockReturnValue({ config: {} } as never);
    vi.mocked(useUser).mockReturnValue({
      user: { bucket: 'b', isAdmin: false },
    } as never);
    vi.mocked(getResourceConsent).mockResolvedValue({
      accepted: false,
      resourceConsentStatus: { adminConsented: false, entries: [] },
    });
    vi.mocked(grantResourceConsent).mockResolvedValue(undefined);
  });

  it('keeps an empty announcement region without opening a dialog when there are no pending events', () => {
    mockUseClientChannel.mockReturnValue({
      channelId: 'channel-1',
      pendingEvents: [],
      reportEvent: vi.fn(),
      ensureConnected: vi.fn(),
      waitForChannel: vi.fn().mockResolvedValue('channel-1'),
      notifyGenerationSettled: vi.fn(),
    });
    mockUseDeployments.mockReturnValue(makeDeploymentsValue() as never);
    mockUseToolsetLogin.mockReturnValue({
      login: vi.fn(),
      createBatchSession: vi.fn(),
    });

    render(<SigninInterruptDialog />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(
      screen.getAllByRole('status').every((region) => !region.textContent),
    ).toBe(true);
  });

  it('never treats a resource-consent question as a sign-in request', async () => {
    mockUseClientChannel.mockReturnValue({
      channelId: 'channel-1',
      pendingEvents: [
        {
          kind: PendingSigninEventKind.ResourceConsent,
          id: 'applications/b/app/question',
          askingAppId: 'applications/b/app',
          application: 'applications/b/app',
        },
      ],
      reportEvent: vi.fn(),
      ensureConnected: vi.fn(),
      waitForChannel: vi.fn().mockResolvedValue('channel-1'),
      notifyGenerationSettled: vi.fn(),
    });
    mockUseDeployments.mockReturnValue(makeDeploymentsValue() as never);
    mockUseToolsetLogin.mockReturnValue({
      login: vi.fn(),
      createBatchSession: vi.fn(),
    });
    render(<SigninInterruptDialog />);
    expect(screen.getByRole('group', { name: 'app' })).toBeTruthy();
    expect(screen.queryByText('applications/b/app')).toBeNull();
    expect(screen.queryByText('resourceConsent.originOwn')).toBeNull();
    expect(
      screen.getByText(ResourceConsentI18nKeys.PermissionsDescription),
    ).toBeTruthy();
    expect(
      screen.getByText(ResourceConsentI18nKeys.FilesAndConversationsPermission),
    ).toBeTruthy();
    expect(
      screen.getByText(
        ResourceConsentI18nKeys.PromptsAndApplicationsPermission,
      ),
    ).toBeTruthy();
    expect(mockGetToolset).not.toHaveBeenCalled();
    expect(mockGetExternalService).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: ResourceConsentI18nKeys.Allow })
          .hasAttribute('disabled'),
      ).toBe(false),
    );
  });

  const renderConsent = (mixed = false) => {
    const reportEvent = vi.fn().mockResolvedValue(undefined);
    mockUseClientChannel.mockReturnValue({
      channelId: 'channel-1',
      pendingEvents: [
        ...(mixed ? [toolsetEvent('signin', apiKeyToolset.id)] : []),
        {
          kind: PendingSigninEventKind.ResourceConsent,
          id: 'applications/b/app/question',
          askingAppId: 'applications/b/app',
          application: 'applications/b/app',
        },
      ],
      reportEvent,
      ensureConnected: vi.fn(),
      waitForChannel: vi.fn(),
      notifyGenerationSettled: vi.fn(),
    });
    mockUseDeployments.mockReturnValue({
      ...makeDeploymentsValue([apiKeyToolset]),
      items: [
        {
          id: 'applications/b/app',
          displayName: 'Research assistant',
          iconUrl: 'research.svg',
        },
      ],
    } as never);
    mockUseToolsetLogin.mockReturnValue({
      login: vi.fn(),
      createBatchSession: vi.fn(),
    });
    const view = render(<SigninInterruptDialog />);
    return { ...view, reportEvent };
  };

  it.each([false, true])(
    'shows the consent identity and permissions without a resource path for administrator=%s',
    async (isAdmin) => {
      vi.mocked(useUser).mockReturnValue({
        user: { bucket: 'b', isAdmin },
      } as never);
      renderConsent();
      await waitFor(() =>
        expect(
          screen
            .getByRole('button', { name: ResourceConsentI18nKeys.Allow })
            .hasAttribute('disabled'),
        ).toBe(false),
      );
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(
        screen.getByRole('group', { name: 'Research assistant' }),
      ).toBeTruthy();
      expect(screen.queryByText('applications/b/app')).toBeNull();
      expect(screen.queryByText('resourceConsent.originOwn')).toBeNull();
      expect(
        screen.getByText(ResourceConsentI18nKeys.PermissionsDescription),
      ).toBeTruthy();
      expect(
        screen.getByText(
          ResourceConsentI18nKeys.FilesAndConversationsPermission,
        ),
      ).toBeTruthy();
      expect(
        screen.getByText(
          ResourceConsentI18nKeys.PromptsAndApplicationsPermission,
        ),
      ).toBeTruthy();
      expect(
        screen.queryByText(
          /Access to all your data|Including administrator rights|Read only|resourceConsent\.access(All|ReadOnly|AdminRights)/,
        ),
      ).toBeNull();
    },
  );

  it('grants consent before reporting success for the application', async () => {
    const { reportEvent } = renderConsent();
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: ResourceConsentI18nKeys.Allow })
          .hasAttribute('disabled'),
      ).toBe(false),
    );
    fireEvent.click(
      screen.getByRole('button', { name: ResourceConsentI18nKeys.Allow }),
    );
    await waitFor(() =>
      expect(reportEvent).toHaveBeenCalledWith(
        'applications/b/app/question',
        'success',
        'channel-1',
      ),
    );
    expect(vi.mocked(grantResourceConsent)).toHaveBeenCalledWith(
      'applications/b/app',
      ['read', 'write'],
    );
    expect(
      vi.mocked(grantResourceConsent).mock.invocationCallOrder[0],
    ).toBeLessThan(reportEvent.mock.invocationCallOrder[0]);
    expect(
      screen.queryByRole('group', { name: 'Research assistant' }),
    ).toBeNull();
    expect(
      screen
        .getAllByRole('status')
        .some(
          (region) =>
            region.textContent === ResourceConsentI18nKeys.StatusAllowed,
        ),
    ).toBe(true);
  });

  it('uses context-free permission rows without any project context', () => {
    renderConsent();
    expect(
      screen.getByText(ResourceConsentI18nKeys.FilesAndConversationsPermission),
    ).toBeTruthy();
    expect(
      screen.getByText(
        ResourceConsentI18nKeys.PromptsAndApplicationsPermission,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText('resourceConsent.projectFilesPermission'),
    ).toBeNull();
    expect(
      screen.queryByText('resourceConsent.personalChatFilesPermission'),
    ).toBeNull();
  });

  it('does not re-announce the last consent outcome when a toolset resolves', async () => {
    const { reportEvent } = renderConsent(true);
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: ResourceConsentI18nKeys.Allow })
          .hasAttribute('disabled'),
      ).toBe(false),
    );
    fireEvent.click(
      screen.getByRole('button', { name: ResourceConsentI18nKeys.Allow }),
    );
    await waitFor(() =>
      expect(reportEvent).toHaveBeenCalledWith(
        'applications/b/app/question',
        'success',
        'channel-1',
      ),
    );
    const consentRegion = screen
      .getAllByRole('status')
      .find(
        (region) =>
          region.textContent === ResourceConsentI18nKeys.StatusAllowed,
      );
    expect(consentRegion).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: ToolsetSigninI18nKeys.Skip }),
    );
    await waitFor(() =>
      expect(reportEvent).toHaveBeenCalledWith('signin', 'denied', 'channel-1'),
    );
    expect(screen.getAllByRole('status')).toContain(consentRegion);
    expect(consentRegion?.textContent).toBe(
      ResourceConsentI18nKeys.StatusAllowed,
    );
  });

  it('reports an explicit refusal without granting consent', async () => {
    const { reportEvent } = renderConsent();
    fireEvent.click(
      screen.getByRole('button', { name: ResourceConsentI18nKeys.Refuse }),
    );
    await waitFor(() =>
      expect(reportEvent).toHaveBeenCalledWith(
        'applications/b/app/question',
        'denied',
        'channel-1',
      ),
    );
    expect(grantResourceConsent).not.toHaveBeenCalled();
    expect(
      screen
        .getAllByRole('status')
        .some(
          (region) =>
            region.textContent === ResourceConsentI18nKeys.StatusRefused,
        ),
    ).toBe(true);
  });

  it('shows mixed requests and denies both', async () => {
    const { reportEvent } = renderConsent(true);
    expect(
      screen.getByRole('dialog', {
        name: ResourceConsentI18nKeys.MultipleRequestsTitle,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('group', { name: 'Research assistant' }),
    ).toBeTruthy();
    expect(screen.getByRole('group', { name: 'My Toolset' })).toBeTruthy();
    fireEvent.click(
      screen.getByRole('button', { name: ToolsetSigninI18nKeys.SkipRest }),
    );
    await waitFor(() => expect(reportEvent).toHaveBeenCalledTimes(2));
    expect(reportEvent).toHaveBeenCalledWith(
      'applications/b/app/question',
      'denied',
      'channel-1',
    );
    expect(reportEvent).toHaveBeenCalledWith('signin', 'denied', 'channel-1');
  });

  it('renders the toolset display name and version when known', () => {
    mockUseClientChannel.mockReturnValue({
      channelId: 'channel-1',
      pendingEvents: [toolsetEvent('evt-1', apiKeyToolset.id)],
      reportEvent: vi.fn(),
      ensureConnected: vi.fn(),
      waitForChannel: vi.fn().mockResolvedValue('channel-1'),
      notifyGenerationSettled: vi.fn(),
    });
    mockUseDeployments.mockReturnValue(
      makeDeploymentsValue([apiKeyToolset]) as never,
    );
    mockUseToolsetLogin.mockReturnValue({
      login: vi.fn(),
      createBatchSession: vi.fn(),
    });

    render(<SigninInterruptDialog />);

    expect(screen.getByRole('group', { name: 'My Toolset' })).toBeTruthy();
    expect(screen.getByText('1.0')).toBeTruthy();
  });

  it('disables the login button until an API key is entered, then logs in and reports success', async () => {
    const user = userEvent.setup();
    const reportEvent = vi.fn().mockResolvedValue(undefined);
    const login = vi.fn().mockResolvedValue({
      type: ToolsetLoginOutcomeType.Success,
    });
    mockUseClientChannel.mockReturnValue({
      channelId: 'channel-1',
      pendingEvents: [toolsetEvent('evt-1', apiKeyToolset.id)],
      reportEvent,
      ensureConnected: vi.fn(),
      waitForChannel: vi.fn().mockResolvedValue('channel-1'),
      notifyGenerationSettled: vi.fn(),
    });
    mockUseDeployments.mockReturnValue(
      makeDeploymentsValue([apiKeyToolset]) as never,
    );
    mockUseToolsetLogin.mockReturnValue({ login, createBatchSession: vi.fn() });

    render(<SigninInterruptDialog />);

    const loginButton = screen.getByRole('button', {
      name: ToolsetSigninI18nKeys.SaveAndContinue,
    });
    expect(loginButton.hasAttribute('disabled')).toBe(true);

    /*
     * The popup's focus manager pulls focus onto the dialog root shortly
     * after mount; typing before that lands loses the keystrokes. Wait for
     * the initial focus to settle so the click inside `type` keeps the input
     * focused.
     */
    await waitFor(() =>
      expect(document.activeElement?.getAttribute('role')).toBe('dialog'),
    );
    await user.type(
      screen.getByLabelText(ToolsetSigninI18nKeys.ApiKeyLabel),
      'secret-key',
    );
    expect(loginButton.hasAttribute('disabled')).toBe(false);

    await user.click(loginButton);

    await waitFor(() =>
      expect(login).toHaveBeenCalledWith(
        expect.objectContaining({
          toolsetId: apiKeyToolset.id,
          apiKey: 'secret-key',
          forceStale: true,
        }),
      ),
    );
    await waitFor(() =>
      expect(reportEvent).toHaveBeenCalledWith('evt-1', 'success', 'channel-1'),
    );
  });

  it('declines a single toolset event and reports denied', async () => {
    const user = userEvent.setup();
    const reportEvent = vi.fn().mockResolvedValue(undefined);
    mockUseClientChannel.mockReturnValue({
      channelId: 'channel-1',
      pendingEvents: [toolsetEvent('evt-1', apiKeyToolset.id)],
      reportEvent,
      ensureConnected: vi.fn(),
      waitForChannel: vi.fn().mockResolvedValue('channel-1'),
      notifyGenerationSettled: vi.fn(),
    });
    mockUseDeployments.mockReturnValue(
      makeDeploymentsValue([apiKeyToolset]) as never,
    );
    mockUseToolsetLogin.mockReturnValue({
      login: vi.fn(),
      createBatchSession: vi.fn(),
    });

    render(<SigninInterruptDialog />);
    await user.click(
      screen.getByRole('button', { name: ToolsetSigninI18nKeys.Skip }),
    );

    await waitFor(() =>
      expect(reportEvent).toHaveBeenCalledWith('evt-1', 'denied', 'channel-1'),
    );
  });

  it('skips an OAuth toolset while its sign-in window is still open, stopping the login (Issue #10217)', async () => {
    const user = userEvent.setup();
    const notionToolset = {
      id: 'toolsets/bucket/Notion__1.0',
      toolset: 'Notion',
      displayName: 'Notion',
      authSettings: {
        authenticationType: ToolsetAuthTypes.OAuth,
        clientId: 'client',
        authorizationEndpoint: 'https://mcp.notion.com/authorize',
      },
    };
    const reportEvent = vi.fn().mockResolvedValue(undefined);
    /* Waits like the popup handshake until the user acts or the signal aborts. */
    const login = vi.fn(
      ({ signal }: { signal?: AbortSignal }) =>
        new Promise((resolve) => {
          signal?.addEventListener('abort', () =>
            resolve({ type: ToolsetLoginOutcomeType.Cancelled }),
          );
        }),
    );
    mockUseClientChannel.mockReturnValue({
      channelId: 'channel-1',
      pendingEvents: [toolsetEvent('evt-1', notionToolset.id)],
      reportEvent,
      ensureConnected: vi.fn(),
      waitForChannel: vi.fn().mockResolvedValue('channel-1'),
      notifyGenerationSettled: vi.fn(),
    });
    mockUseDeployments.mockReturnValue(
      makeDeploymentsValue([notionToolset]) as never,
    );
    mockUseToolsetLogin.mockReturnValue({
      login,
      createBatchSession: vi.fn(),
    } as never);

    render(<SigninInterruptDialog />);
    await user.click(
      screen.getByRole('button', { name: ToolsetSigninI18nKeys.SignInWith }),
    );
    expect(screen.getByText(ToolsetSigninI18nKeys.WaitingTitle)).toBeTruthy();

    await user.click(
      screen.getByRole('button', { name: ToolsetSigninI18nKeys.Skip }),
    );

    await waitFor(() =>
      expect(reportEvent).toHaveBeenCalledWith('evt-1', 'denied', 'channel-1'),
    );
    expect(login.mock.calls[0][0].signal?.aborted).toBe(true);
    expect(reportEvent).toHaveBeenCalledOnce();
  });

  describe('external-service rows', () => {
    const APP_ID = 'applications/public/finhub-via-openapi__1.0.0';
    const SERVICE_NAME = 'finhub-api2';
    const apiKeyAppDetails = {
      displayName: 'FinHub API',
      authenticationType: 'API_KEY' as never,
    };

    it('renders the resolved display name for a pending external-service event', async () => {
      mockGetExternalService.mockResolvedValue(apiKeyAppDetails);
      mockUseClientChannel.mockReturnValue({
        channelId: 'channel-1',
        pendingEvents: [externalServiceEvent('evt-1', APP_ID, SERVICE_NAME)],
        reportEvent: vi.fn(),
        ensureConnected: vi.fn(),
        waitForChannel: vi.fn().mockResolvedValue('channel-1'),
        notifyGenerationSettled: vi.fn(),
      });
      mockUseDeployments.mockReturnValue(makeDeploymentsValue([]) as never);
      mockUseToolsetLogin.mockReturnValue({
        login: vi.fn(),
        createBatchSession: vi.fn(),
      });

      render(<SigninInterruptDialog />);

      expect(await screen.findByText('FinHub API')).toBeTruthy();
      expect(mockGetExternalService).toHaveBeenCalledWith(APP_ID, SERVICE_NAME);
    });

    it('renders a fallback label while metadata is loading', () => {
      mockGetExternalService.mockReturnValue(new Promise(() => undefined));
      mockUseClientChannel.mockReturnValue({
        channelId: 'channel-1',
        pendingEvents: [externalServiceEvent('evt-1', APP_ID, SERVICE_NAME)],
        reportEvent: vi.fn(),
        ensureConnected: vi.fn(),
        waitForChannel: vi.fn().mockResolvedValue('channel-1'),
        notifyGenerationSettled: vi.fn(),
      });
      mockUseDeployments.mockReturnValue(makeDeploymentsValue([]) as never);
      mockUseToolsetLogin.mockReturnValue({
        login: vi.fn(),
        createBatchSession: vi.fn(),
      });

      render(<SigninInterruptDialog />);

      expect(screen.getByText(SERVICE_NAME)).toBeTruthy();
    });

    it('logs in with an API key and reports success', async () => {
      const user = userEvent.setup();
      const reportEvent = vi.fn().mockResolvedValue(undefined);
      const login = vi.fn().mockResolvedValue({
        type: ExternalServiceLoginOutcomeType.Success,
      });
      mockGetExternalService.mockResolvedValue(apiKeyAppDetails);
      mockUseExternalServiceLogin.mockReturnValue({ login });
      mockUseClientChannel.mockReturnValue({
        channelId: 'channel-1',
        pendingEvents: [externalServiceEvent('evt-1', APP_ID, SERVICE_NAME)],
        reportEvent,
        ensureConnected: vi.fn(),
        waitForChannel: vi.fn().mockResolvedValue('channel-1'),
        notifyGenerationSettled: vi.fn(),
      });
      mockUseDeployments.mockReturnValue(makeDeploymentsValue([]) as never);
      mockUseToolsetLogin.mockReturnValue({
        login: vi.fn(),
        createBatchSession: vi.fn(),
      });

      render(<SigninInterruptDialog />);
      await screen.findByText('FinHub API');
      /*
       * A single atomic `change` event, rather than `user.type`'s
       * char-by-char keystrokes, avoids racing the metadata-fetch effect's
       * trailing microtask cleanup against a per-keystroke re-render.
       */
      fireEvent.change(
        screen.getByLabelText(ToolsetSigninI18nKeys.ApiKeyLabel),
        { target: { value: 'secret-key' } },
      );
      await user.click(
        screen.getByRole('button', {
          name: ToolsetSigninI18nKeys.SaveAndContinue,
        }),
      );

      await waitFor(() =>
        expect(login).toHaveBeenCalledWith(
          expect.objectContaining({
            appId: APP_ID,
            serviceId: SERVICE_NAME,
            apiKey: 'secret-key',
            forceStale: true,
          }),
        ),
      );
      await waitFor(() =>
        expect(reportEvent).toHaveBeenCalledWith(
          'evt-1',
          'success',
          'channel-1',
        ),
      );
    });

    it.each([
      [
        ExternalServiceLoginOutcomeType.AdminConsentRequired,
        ToolsetSigninI18nKeys.AdminConsentRequired,
      ],
      [
        ExternalServiceLoginOutcomeType.OfflineUnavailable,
        ToolsetSigninI18nKeys.OfflineUnavailable,
      ],
    ])(
      'shows the actionable DIAL_NATIVE error %s without reporting success',
      async (type, message) => {
        const reportEvent = vi.fn();
        mockGetExternalService.mockResolvedValue({
          displayName: 'DIAL native',
          authenticationType: 'DIAL_NATIVE',
        });
        mockUseExternalServiceLogin.mockReturnValue({
          login: vi.fn().mockResolvedValue({ type }),
        });
        mockUseClientChannel.mockReturnValue({
          channelId: 'channel-1',
          pendingEvents: [externalServiceEvent('evt-1', APP_ID, 'dial-native')],
          reportEvent,
          ensureConnected: vi.fn(),
          waitForChannel: vi.fn().mockResolvedValue('channel-1'),
          notifyGenerationSettled: vi.fn(),
        });
        mockUseDeployments.mockReturnValue(makeDeploymentsValue([]) as never);
        mockUseToolsetLogin.mockReturnValue({
          login: vi.fn(),
          createBatchSession: vi.fn(),
        });
        render(<SigninInterruptDialog />);
        await screen.findByText('DIAL native');
        expect(screen.queryByRole('checkbox')).toBeNull();
        expect(
          screen.queryByLabelText(ToolsetSigninI18nKeys.ApiKeyLabel),
        ).toBeNull();
        expect(
          screen.getByText(ToolsetSigninI18nKeys.DialNativeHint),
        ).toBeTruthy();
        fireEvent.click(
          screen.getByRole('button', { name: ToolsetSigninI18nKeys.SignIn }),
        );
        expect(await screen.findByText(message)).toBeTruthy();
        expect(screen.getByRole('alert')).toBeTruthy();
        expect(reportEvent).not.toHaveBeenCalled();
      },
    );

    it('auto-resolves a NONE-auth external service without user interaction', async () => {
      const reportEvent = vi.fn().mockResolvedValue(undefined);
      mockGetExternalService.mockResolvedValue({
        displayName: 'No-auth Service',
        authenticationType: 'NONE' as never,
      });
      mockUseClientChannel.mockReturnValue({
        channelId: 'channel-1',
        pendingEvents: [externalServiceEvent('evt-1', APP_ID, SERVICE_NAME)],
        reportEvent,
        ensureConnected: vi.fn(),
        waitForChannel: vi.fn().mockResolvedValue('channel-1'),
        notifyGenerationSettled: vi.fn(),
      });
      mockUseDeployments.mockReturnValue(makeDeploymentsValue([]) as never);
      mockUseToolsetLogin.mockReturnValue({
        login: vi.fn(),
        createBatchSession: vi.fn(),
      });

      render(<SigninInterruptDialog />);

      await waitFor(() =>
        expect(reportEvent).toHaveBeenCalledWith(
          'evt-1',
          'success',
          'channel-1',
        ),
      );
    });

    it('declines both a toolset and an external-service row via Skip the rest', async () => {
      const user = userEvent.setup();
      const reportEvent = vi.fn().mockResolvedValue(undefined);
      mockGetExternalService.mockResolvedValue(apiKeyAppDetails);
      mockUseClientChannel.mockReturnValue({
        channelId: 'channel-1',
        pendingEvents: [
          toolsetEvent('evt-1', apiKeyToolset.id),
          externalServiceEvent('evt-2', APP_ID, SERVICE_NAME),
        ],
        reportEvent,
        ensureConnected: vi.fn(),
        waitForChannel: vi.fn().mockResolvedValue('channel-1'),
        notifyGenerationSettled: vi.fn(),
      });
      mockUseDeployments.mockReturnValue(
        makeDeploymentsValue([apiKeyToolset]) as never,
      );
      mockUseToolsetLogin.mockReturnValue({
        login: vi.fn(),
        createBatchSession: vi.fn(),
      });

      render(<SigninInterruptDialog />);
      await user.click(
        screen.getByRole('button', { name: ToolsetSigninI18nKeys.SkipRest }),
      );

      await waitFor(() =>
        expect(reportEvent).toHaveBeenCalledWith(
          'evt-1',
          'denied',
          'channel-1',
        ),
      );
      await waitFor(() =>
        expect(reportEvent).toHaveBeenCalledWith(
          'evt-2',
          'denied',
          'channel-1',
        ),
      );
    });
  });

  describe('Log in all', () => {
    const oauthToolset = (id: string, name: string) => ({
      id,
      toolset: name,
      displayName: name,
      displayVersion: '1.0',
      authSettings: {
        authenticationType: ToolsetAuthTypes.OAuth,
        clientId: 'client',
        authorizationEndpoint: `https://${name.toLowerCase()}.example.com/authorize`,
      },
    });
    const JIRA = oauthToolset('toolsets/bucket/Jira__1.0', 'Jira');
    const DOCS = oauthToolset('toolsets/bucket/Docs__1.0', 'Docs');

    const createSession = () => ({
      runId: 'run-1',
      hasWindow: vi.fn().mockReturnValue(true),
      openWindow: vi.fn().mockReturnValue(true),
      showProgress: vi.fn(),
      runStep: vi.fn(),
      close: vi.fn(),
    });

    const setUp = ({
      pendingEvents = [
        toolsetEvent('jira-1', JIRA.id),
        toolsetEvent('docs-1', DOCS.id),
      ] as ReturnType<typeof toolsetEvent | typeof externalServiceEvent>[],
      login = vi
        .fn()
        .mockResolvedValue({ type: ToolsetLoginOutcomeType.Success }),
      isLoginAllEnabled = true,
    } = {}) => {
      const reportEvent = vi.fn().mockResolvedValue(undefined);
      const session = createSession();
      const createBatchSession = vi.fn().mockReturnValue(session);
      mockUseFeatureFlag.mockImplementation((key: string) =>
        key === 'toolsetLoginAll' ? isLoginAllEnabled : true,
      );
      mockUseClientChannel.mockReturnValue({
        channelId: 'channel-1',
        pendingEvents,
        reportEvent,
        ensureConnected: vi.fn(),
        waitForChannel: vi.fn().mockResolvedValue('channel-1'),
        notifyGenerationSettled: vi.fn(),
      });
      mockUseDeployments.mockReturnValue(
        makeDeploymentsValue([JIRA, DOCS, apiKeyToolset]) as never,
      );
      mockUseToolsetLogin.mockReturnValue({ login, createBatchSession });
      return { reportEvent, session, createBatchSession, login };
    };

    it('starts a run in one window from Log in all and reports every event on its channel', async () => {
      const user = userEvent.setup();
      const { reportEvent, session, createBatchSession, login } = setUp();

      render(<SigninInterruptDialog />);
      await user.click(
        screen.getByRole('button', { name: ToolsetSigninI18nKeys.LogInAll }),
      );

      expect(createBatchSession).toHaveBeenCalledOnce();
      expect(session.openWindow).toHaveBeenCalledOnce();
      await waitFor(() =>
        expect(reportEvent).toHaveBeenCalledWith(
          'docs-1',
          'success',
          'channel-1',
        ),
      );
      expect(reportEvent).toHaveBeenCalledWith(
        'jira-1',
        'success',
        'channel-1',
      );
      expect(login).toHaveBeenCalledTimes(2);
      expect(login).toHaveBeenCalledWith(
        expect.objectContaining({ toolsetId: JIRA.id, batchSession: session }),
      );
    });

    it('keeps per-row sign-in actions when the deployment has no Log in all', () => {
      setUp({ isLoginAllEnabled: false });

      render(<SigninInterruptDialog />);

      expect(
        screen.queryByRole('button', { name: ToolsetSigninI18nKeys.LogInAll }),
      ).toBeNull();
      expect(
        screen.getAllByRole('button', {
          name: ToolsetSigninI18nKeys.SignInWith,
        }),
      ).toHaveLength(2);
    });

    it('does not count an external service as a second target', () => {
      setUp({
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          externalServiceEvent(
            'svc-1',
            'applications/public/app__1.0.0',
            'svc',
          ),
        ],
      });

      render(<SigninInterruptDialog />);

      expect(
        screen.queryByRole('button', { name: ToolsetSigninI18nKeys.LogInAll }),
      ).toBeNull();
    });

    it('shows progress with Stop during a run and starts no further step once the feature turns off', async () => {
      const user = userEvent.setup();
      let finishJira: (value: unknown) => void = () => undefined;
      const login = vi.fn().mockReturnValueOnce(
        new Promise((resolve) => {
          finishJira = resolve;
        }),
      );
      mockGetExternalService.mockResolvedValue({
        displayName: 'FinHub API',
        authenticationType: 'API_KEY' as never,
      });
      const { session } = setUp({
        login,
        pendingEvents: [
          toolsetEvent('jira-1', JIRA.id),
          toolsetEvent('docs-1', DOCS.id),
          externalServiceEvent(
            'svc-1',
            'applications/public/app__1.0.0',
            'svc',
          ),
        ],
      });

      render(<SigninInterruptDialog />);
      await screen.findByText('FinHub API');
      await user.click(
        screen.getByRole('button', { name: ToolsetSigninI18nKeys.LogInAll }),
      );

      expect(
        await screen.findByRole('button', {
          name: ToolsetSigninI18nKeys.StopQueue,
        }),
      ).toBeTruthy();
      expect(
        screen
          .getAllByRole('status')
          .some(
            (region) =>
              region.textContent === ToolsetSigninI18nKeys.QueueProgress,
          ),
      ).toBe(true);

      /*
       * The flag flips. The mocked flag re-renders nothing by itself, unlike
       * the app context, so typing into the external service's key re-renders.
       */
      mockUseFeatureFlag.mockImplementation(
        (key: string) => key !== 'toolsetLoginAll',
      );
      fireEvent.change(
        screen.getByLabelText(ToolsetSigninI18nKeys.ApiKeyLabel),
        { target: { value: 'k' } },
      );

      await waitFor(() =>
        expect(
          screen.queryByRole('button', {
            name: ToolsetSigninI18nKeys.StopQueue,
          }),
        ).toBeNull(),
      );
      expect(session.close).toHaveBeenCalled();
      finishJira({ type: ToolsetLoginOutcomeType.Success });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(login).toHaveBeenCalledOnce();
    });

    it('stops a run on Stop without declining anything', async () => {
      const user = userEvent.setup();
      const login = vi.fn().mockReturnValue(new Promise(() => undefined));
      const { session, reportEvent } = setUp({ login });

      render(<SigninInterruptDialog />);
      await user.click(
        screen.getByRole('button', { name: ToolsetSigninI18nKeys.LogInAll }),
      );
      await user.click(
        await screen.findByRole('button', {
          name: ToolsetSigninI18nKeys.StopQueue,
        }),
      );

      expect(session.close).toHaveBeenCalledOnce();
      expect(
        screen.queryByRole('button', { name: ToolsetSigninI18nKeys.StopQueue }),
      ).toBeNull();
      expect(reportEvent).not.toHaveBeenCalled();
    });
  });
});
