import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  navigateToolsetOAuthPopup,
  openToolsetOAuthPopup,
  ToolsetOAuthInitiationResultType,
  ToolsetOAuthResultType,
  waitForToolsetOAuthResult,
} from '../../entry-points/oauth';
import {
  ExternalServiceAuthType,
  ExternalServiceCredentialsLevel,
  ExternalServiceLoginOutcomeType,
  useExternalServiceLogin as useSharedExternalServiceLogin,
} from '../useExternalServiceLogin';

const getExternalService = vi.fn();
const signInExternalService = vi.fn();
const signOutExternalService = vi.fn();
const getOfflineCredentials = vi.fn();
const ROUTES = { ToolsetSignIn: '/callback' };

const APP_ID = 'applications/public/finhub-via-openapi__1.0.0';
const SERVICE_ID = 'finhub-api2';
const SCOPE_ID = `${APP_ID}/external_services/${SERVICE_ID}`;

vi.mock('../../oauth/popup', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  navigateToolsetOAuthPopup: vi.fn(),
  openToolsetOAuthPopup: vi.fn(),
}));
vi.mock('../../oauth/handshake', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  waitForToolsetOAuthResult: vi.fn(),
}));

/*
 * The app login wiring is the test seam for the DIAL-native path: the shared
 * offline-credentials login is covered by the lib's own spec, so this spec
 * drives its terminal outcomes directly.
 */
const loginOfflineCredentialsMock = vi.fn();
const useExternalServiceLogin = () =>
  useSharedExternalServiceLogin({
    callbackPath: ROUTES.ToolsetSignIn,
    getExternalService,
    signInExternalService,
    signOutExternalService,
    getOfflineCredentials,
    loginOfflineCredentials: loginOfflineCredentialsMock,
  });

describe('useExternalServiceLogin', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('API key login', () => {
    it('logs in successfully without a prior logout when forceStale is not set', async () => {
      vi.mocked(signInExternalService).mockResolvedValue({ success: true });
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.ApiKey,
        apiKey: 'secret',
      });

      expect(outcome).toEqual({
        type: ExternalServiceLoginOutcomeType.Success,
      });
      expect(signOutExternalService).not.toHaveBeenCalled();
      expect(signInExternalService).toHaveBeenCalledWith(APP_ID, SERVICE_ID, {
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.ApiKey,
        apiKey: 'secret',
      });
    });

    it('logs out first when forceStale is true', async () => {
      vi.mocked(signOutExternalService).mockResolvedValue({ success: true });
      vi.mocked(signInExternalService).mockResolvedValue({ success: true });
      const { result } = renderHook(() => useExternalServiceLogin());

      await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.ApiKey,
        apiKey: 'secret',
        forceStale: true,
      });

      expect(signOutExternalService).toHaveBeenCalledWith(APP_ID, SERVICE_ID, {
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.ApiKey,
      });
      expect(signInExternalService).toHaveBeenCalledOnce();
    });

    it('returns Failure when the sign-in call rejects', async () => {
      vi.mocked(signInExternalService).mockRejectedValue(new Error('nope'));
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.ApiKey,
        apiKey: 'secret',
      });

      expect(outcome).toEqual({
        type: ExternalServiceLoginOutcomeType.Failure,
      });
    });
  });

  describe('DIAL_NATIVE login', () => {
    const connect = {
      clientId: 'offline-client',
      authorizationEndpoint: 'https://identity.example.com/authorize',
      scopes: ['openid', 'offline_access'],
    };
    const params = {
      appId: APP_ID,
      serviceId: 'dial-native',
      credentialsLevel: ExternalServiceCredentialsLevel.User,
      authenticationType: ExternalServiceAuthType.DialNative,
      forceStale: true,
    };
    let popup: Window;

    beforeEach(() => {
      popup = { close: vi.fn() } as unknown as Window;
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(popup);
      vi.mocked(getExternalService).mockResolvedValue({
        displayName: 'DIAL',
        authenticationType: ExternalServiceAuthType.DialNative,
        appLevelAuthStatus: 'SIGNED_IN',
      });
      vi.mocked(getOfflineCredentials).mockResolvedValue({
        available: true,
        connected: false,
        connect,
        schedulerServiceConsent: 'signed_in',
      });
    });

    it('reserves the popup during the click and drives the shared offline login with the connect settings, the status check, and the reserved popup', async () => {
      loginOfflineCredentialsMock.mockResolvedValue({ type: 'success' });
      const { result } = renderHook(() => useExternalServiceLogin());

      const pending = result.current.login(params);
      expect(openToolsetOAuthPopup).toHaveBeenCalledOnce();
      expect(openToolsetOAuthPopup).toHaveBeenCalledBefore(
        vi.mocked(getExternalService),
      );
      expect(await pending).toEqual({
        type: ExternalServiceLoginOutcomeType.Success,
      });
      expect(loginOfflineCredentialsMock).toHaveBeenCalledWith(
        connect,
        getOfflineCredentials,
        popup,
      );
      expect(getOfflineCredentials).toHaveBeenCalledOnce();
      expect(getExternalService).toHaveBeenCalledTimes(2);
      expect(signInExternalService).not.toHaveBeenCalled();
      expect(signOutExternalService).not.toHaveBeenCalled();
    });

    it.each(['SIGNED_OUT', undefined])(
      'does not grant success without confirmed administrator consent (%s)',
      async (appLevelAuthStatus) => {
        vi.mocked(getExternalService).mockResolvedValue({
          displayName: 'DIAL',
          authenticationType: ExternalServiceAuthType.DialNative,
          appLevelAuthStatus,
        });
        const { result } = renderHook(() => useExternalServiceLogin());
        expect((await result.current.login(params)).type).toBe(
          appLevelAuthStatus === 'SIGNED_OUT'
            ? ExternalServiceLoginOutcomeType.AdminConsentRequired
            : ExternalServiceLoginOutcomeType.Failure,
        );
        expect(popup.close).toHaveBeenCalledOnce();
        expect(getOfflineCredentials).not.toHaveBeenCalled();
        expect(signInExternalService).not.toHaveBeenCalled();
        expect(signOutExternalService).not.toHaveBeenCalled();
      },
    );

    it('reuses an existing offline connection without revoking credentials', async () => {
      vi.mocked(getOfflineCredentials).mockResolvedValue({
        available: true,
        connected: true,
        schedulerServiceConsent: 'signed_in',
      });
      const { result } = renderHook(() => useExternalServiceLogin());
      expect((await result.current.login(params)).type).toBe(
        ExternalServiceLoginOutcomeType.Success,
      );
      expect(popup.close).toHaveBeenCalledOnce();
      expect(navigateToolsetOAuthPopup).not.toHaveBeenCalled();
      expect(signOutExternalService).not.toHaveBeenCalled();
    });

    it('reports unavailable offline access and closes the reserved popup', async () => {
      vi.mocked(getOfflineCredentials).mockResolvedValue({
        available: false,
        connected: false,
        schedulerServiceConsent: 'signed_in',
      });
      const { result } = renderHook(() => useExternalServiceLogin());
      expect((await result.current.login(params)).type).toBe(
        ExternalServiceLoginOutcomeType.OfflineUnavailable,
      );
      expect(popup.close).toHaveBeenCalledOnce();
      expect(navigateToolsetOAuthPopup).not.toHaveBeenCalled();
    });

    it('does not trust the shared login outcome when it reports failure', async () => {
      loginOfflineCredentialsMock.mockResolvedValue({ type: 'failure' });
      const { result } = renderHook(() => useExternalServiceLogin());
      expect((await result.current.login(params)).type).toBe(
        ExternalServiceLoginOutcomeType.Failure,
      );
      expect(signInExternalService).not.toHaveBeenCalled();
    });

    it('checks administrator consent again after offline login', async () => {
      loginOfflineCredentialsMock.mockResolvedValue({ type: 'success' });
      vi.mocked(getExternalService)
        .mockResolvedValueOnce({
          displayName: 'DIAL',
          authenticationType: ExternalServiceAuthType.DialNative,
          appLevelAuthStatus: 'SIGNED_IN',
        })
        .mockResolvedValueOnce({
          displayName: 'DIAL',
          authenticationType: ExternalServiceAuthType.DialNative,
          appLevelAuthStatus: 'SIGNED_OUT',
        });
      const { result } = renderHook(() => useExternalServiceLogin());
      expect((await result.current.login(params)).type).toBe(
        ExternalServiceLoginOutcomeType.AdminConsentRequired,
      );
    });

    it('handles a blocked popup without starting a request', async () => {
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(null);
      const { result } = renderHook(() => useExternalServiceLogin());
      expect((await result.current.login(params)).type).toBe(
        ExternalServiceLoginOutcomeType.PopupBlocked,
      );
      expect(getOfflineCredentials).not.toHaveBeenCalled();
    });

    it('uses a popup the caller already reserved instead of opening another', async () => {
      loginOfflineCredentialsMock.mockResolvedValue({ type: 'success' });
      const reserved = { close: vi.fn() } as unknown as Window;
      const { result } = renderHook(() => useExternalServiceLogin());

      expect(
        (await result.current.login({ ...params, popup: reserved })).type,
      ).toBe(ExternalServiceLoginOutcomeType.Success);
      expect(openToolsetOAuthPopup).not.toHaveBeenCalled();
      expect(loginOfflineCredentialsMock).toHaveBeenCalledWith(
        connect,
        getOfflineCredentials,
        reserved,
      );
    });

    it('closes a caller-reserved popup on an early failure', async () => {
      vi.mocked(getOfflineCredentials).mockResolvedValue({
        available: false,
        connected: false,
        schedulerServiceConsent: 'unknown',
      });
      const reserved = { close: vi.fn() } as unknown as Window;
      const { result } = renderHook(() => useExternalServiceLogin());

      expect(
        (await result.current.login({ ...params, popup: reserved })).type,
      ).toBe(ExternalServiceLoginOutcomeType.OfflineUnavailable);
      expect(reserved.close).toHaveBeenCalledOnce();
      expect(openToolsetOAuthPopup).not.toHaveBeenCalled();
    });

    it('closes the popup when fetching offline settings fails', async () => {
      vi.mocked(getOfflineCredentials).mockRejectedValueOnce(
        new Error('unavailable'),
      );
      const { result } = renderHook(() => useExternalServiceLogin());
      expect((await result.current.login(params)).type).toBe(
        ExternalServiceLoginOutcomeType.Failure,
      );
      expect(popup.close).toHaveBeenCalledOnce();
    });
  });

  describe('OAuth login', () => {
    it('hands the stored resource to the popup so the authorize URL carries it', async () => {
      const fakePopup = {} as Window;
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(fakePopup);
      vi.mocked(navigateToolsetOAuthPopup).mockReturnValue({
        type: ToolsetOAuthInitiationResultType.Started,
        popup: fakePopup,
        flowId: 'flow-1',
      });
      vi.mocked(waitForToolsetOAuthResult).mockResolvedValue({
        type: ToolsetOAuthResultType.Success,
        toolsetId: SCOPE_ID,
        credentialsLevel: 'USER' as never,
      });
      const { result } = renderHook(() => useExternalServiceLogin());

      await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
        oauthSettings: {
          clientId: 'dial-chat',
          authorizationEndpoint: 'https://mcp.notion.com/authorize',
          resource: 'https://mcp.notion.com/mcp',
        },
      });

      expect(navigateToolsetOAuthPopup).toHaveBeenCalledWith(
        fakePopup,
        expect.objectContaining({
          clientId: 'dial-chat',
          resource: 'https://mcp.notion.com/mcp',
        }),
        SCOPE_ID,
        ROUTES.ToolsetSignIn,
        'USER',
        'external-service',
        undefined,
      );
    });

    it('opens the popup synchronously, logs out when forceStale is set, then navigates it using the full scope id', async () => {
      const fakePopup = {} as Window;
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(fakePopup);
      vi.mocked(signOutExternalService).mockResolvedValue({ success: true });
      vi.mocked(navigateToolsetOAuthPopup).mockReturnValue({
        type: ToolsetOAuthInitiationResultType.Started,
        popup: fakePopup,
        flowId: 'flow-1',
      });
      vi.mocked(waitForToolsetOAuthResult).mockResolvedValue({
        type: ToolsetOAuthResultType.Success,
        toolsetId: SCOPE_ID,
        credentialsLevel: 'USER' as never,
      });
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
        forceStale: true,
      });

      expect(openToolsetOAuthPopup).toHaveBeenCalledOnce();
      expect(signOutExternalService).toHaveBeenCalledWith(
        APP_ID,
        SERVICE_ID,
        expect.objectContaining({ authenticationType: 'OAUTH' }),
      );
      expect(navigateToolsetOAuthPopup).toHaveBeenCalledWith(
        fakePopup,
        expect.any(Object),
        SCOPE_ID,
        ROUTES.ToolsetSignIn,
        'USER',
        'external-service',
        // Offline usage consent — undefined here because the caller did not ask for it.
        undefined,
      );
      expect(outcome).toEqual({
        type: ExternalServiceLoginOutcomeType.Success,
      });
    });

    it('navigates a popup the caller already reserved and forwards the offline-use consent', async () => {
      const reserved = {} as Window;
      vi.mocked(navigateToolsetOAuthPopup).mockReturnValue({
        type: ToolsetOAuthInitiationResultType.Started,
        popup: reserved,
        flowId: 'flow-2',
      });
      vi.mocked(waitForToolsetOAuthResult).mockResolvedValue({
        type: ToolsetOAuthResultType.Success,
        toolsetId: SCOPE_ID,
        credentialsLevel: 'USER' as never,
      });
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
        offlineUsageConsent: true,
        popup: reserved,
      });

      expect(openToolsetOAuthPopup).not.toHaveBeenCalled();
      expect(navigateToolsetOAuthPopup).toHaveBeenCalledWith(
        reserved,
        expect.any(Object),
        SCOPE_ID,
        ROUTES.ToolsetSignIn,
        'USER',
        'external-service',
        true,
      );
      expect(outcome).toEqual({
        type: ExternalServiceLoginOutcomeType.Success,
      });
    });

    it('returns PopupBlocked without logging out when the popup is blocked', async () => {
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(null);
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
        forceStale: true,
      });

      expect(outcome).toEqual({
        type: ExternalServiceLoginOutcomeType.PopupBlocked,
      });
      expect(signOutExternalService).not.toHaveBeenCalled();
    });

    it('re-verifies status on Cancelled via getExternalService and returns Success if actually signed in', async () => {
      const fakePopup = {} as Window;
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(fakePopup);
      vi.mocked(navigateToolsetOAuthPopup).mockReturnValue({
        type: ToolsetOAuthInitiationResultType.Started,
        popup: fakePopup,
        flowId: 'flow-1',
      });
      vi.mocked(waitForToolsetOAuthResult).mockResolvedValue({
        type: ToolsetOAuthResultType.Cancelled,
      });
      vi.mocked(getExternalService).mockResolvedValue({
        displayName: 'FinHub API',
        authenticationType: ExternalServiceAuthType.OAuth,
        userLevelAuthStatus: 'SIGNED_IN',
      });
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
      });

      await waitFor(() =>
        expect(outcome).toEqual({
          type: ExternalServiceLoginOutcomeType.Success,
        }),
      );
      expect(getExternalService).toHaveBeenCalledWith(APP_ID, SERVICE_ID);
    });

    it('returns Cancelled when re-verification shows the user is still signed out', async () => {
      const fakePopup = {} as Window;
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(fakePopup);
      vi.mocked(navigateToolsetOAuthPopup).mockReturnValue({
        type: ToolsetOAuthInitiationResultType.Started,
        popup: fakePopup,
        flowId: 'flow-1',
      });
      vi.mocked(waitForToolsetOAuthResult).mockResolvedValue({
        type: ToolsetOAuthResultType.Cancelled,
      });
      vi.mocked(getExternalService).mockResolvedValue({
        displayName: 'FinHub API',
        authenticationType: ExternalServiceAuthType.OAuth,
        userLevelAuthStatus: 'SIGNED_OUT',
      });
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
      });

      expect(outcome).toEqual({
        type: ExternalServiceLoginOutcomeType.Cancelled,
      });
    });

    it('passes the signal to the handshake and stays cancelled without re-reading the service once it aborts', async () => {
      const fakePopup = {} as Window;
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(fakePopup);
      vi.mocked(navigateToolsetOAuthPopup).mockReturnValue({
        type: ToolsetOAuthInitiationResultType.Started,
        popup: fakePopup,
        flowId: 'flow-1',
      });
      const controller = new AbortController();
      vi.mocked(waitForToolsetOAuthResult).mockImplementation(async () => {
        controller.abort();
        return { type: ToolsetOAuthResultType.Cancelled };
      });
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
        signal: controller.signal,
      });

      expect(outcome).toEqual({
        type: ExternalServiceLoginOutcomeType.Cancelled,
      });
      expect(waitForToolsetOAuthResult).toHaveBeenCalledWith(
        fakePopup,
        'flow-1',
        expect.objectContaining({ signal: controller.signal }),
      );
      expect(getExternalService).not.toHaveBeenCalled();
    });

    it('closes the popup without navigating it when the signal aborts during the forced logout', async () => {
      const fakePopup = { close: vi.fn() } as unknown as Window;
      vi.mocked(openToolsetOAuthPopup).mockReturnValue(fakePopup);
      const controller = new AbortController();
      vi.mocked(signOutExternalService).mockImplementation(async () => {
        controller.abort();
        return { success: true };
      });
      const { result } = renderHook(() => useExternalServiceLogin());

      const outcome = await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
        forceStale: true,
        signal: controller.signal,
      });

      expect(outcome).toEqual({
        type: ExternalServiceLoginOutcomeType.Cancelled,
      });
      expect(fakePopup.close).toHaveBeenCalledOnce();
      expect(navigateToolsetOAuthPopup).not.toHaveBeenCalled();
    });
  });

  it('does not turn an unsuccessful offline timeout into success', async () => {
    const popup = { close: vi.fn() } as unknown as Window;
    getExternalService.mockResolvedValue({ appLevelAuthStatus: 'SIGNED_IN' });
    getOfflineCredentials.mockResolvedValue({
      available: true,
      connected: false,
      connect: {
        clientId: 'client',
        authorizationEndpoint: 'https://example.com/auth',
        scopes: [],
      },
    });
    loginOfflineCredentialsMock.mockResolvedValue({ type: 'timed-out' });
    const { result } = renderHook(() => useExternalServiceLogin());
    expect(
      await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.DialNative,
        popup,
      }),
    ).toEqual({ type: ExternalServiceLoginOutcomeType.Failure });
  });

  it('closes the reserved popup when OAuth navigation throws', async () => {
    const popup = { close: vi.fn() } as unknown as Window;
    vi.mocked(navigateToolsetOAuthPopup).mockImplementationOnce(() => {
      throw new Error('navigation failed');
    });
    const { result } = renderHook(() => useExternalServiceLogin());
    expect(
      await result.current.login({
        appId: APP_ID,
        serviceId: SERVICE_ID,
        credentialsLevel: ExternalServiceCredentialsLevel.User,
        authenticationType: ExternalServiceAuthType.OAuth,
        popup,
      }),
    ).toEqual({ type: ExternalServiceLoginOutcomeType.Failure });
    expect(popup.close).toHaveBeenCalledOnce();
  });
});
