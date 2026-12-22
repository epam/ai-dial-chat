import {
  OfflineCredentialsGateStatus,
  OfflineCredentialsLoginOutcomeType,
  ScheduledTasksLoginBannerState,
  SchedulerServiceConsentStatus,
} from '@epam/ai-dial-chat-hooks/offline-credentials';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useScheduledTaskBudgetAccess } from '../useScheduledTaskBudgetAccess';

const mocks = vi.hoisted(() => ({
  gate: {} as Record<string, unknown>,
  gateOptions: vi.fn(),
  auth: {} as Record<string, unknown>,
  logIn: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock('../../offlineCredentials/useOfflineCredentialsGate', () => ({
  useOfflineCredentialsGate: (options: unknown) => {
    mocks.gateOptions(options);
    return mocks.gate;
  },
}));
vi.mock('../../offlineCredentials/useOfflineCredentialsAuth', () => ({
  useOfflineCredentialsAuth: () => mocks.auth,
}));

const setState = ({
  status = OfflineCredentialsGateStatus.Hidden,
  consent = SchedulerServiceConsentStatus.SignedIn,
  loginOutcome,
  isLoggingIn = false,
}: {
  status?: OfflineCredentialsGateStatus;
  consent?: SchedulerServiceConsentStatus;
  loginOutcome?: OfflineCredentialsLoginOutcomeType;
  isLoggingIn?: boolean;
} = {}) => {
  mocks.gate = {
    status,
    connect: { clientId: 'client' },
    schedulerServiceConsent: consent,
    refetch: vi.fn(),
  };
  mocks.auth = { isLoggingIn, loginOutcome, logIn: mocks.logIn };
};

const render = (isEnabled = true) =>
  renderHook(
    ({ isEnabled: enabled }) =>
      useScheduledTaskBudgetAccess({ isEnabled: enabled }),
    { initialProps: { isEnabled } },
  );

describe('useScheduledTaskBudgetAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setState();
  });

  it('checks the status only while enabled', () => {
    render(true);
    expect(mocks.gateOptions).toHaveBeenLastCalledWith({ isEnabled: true });

    render(false);
    expect(mocks.gateOptions).toHaveBeenLastCalledWith({ isEnabled: false });
  });

  it('is loading while the status is checked, and not while disabled', () => {
    setState({ status: OfflineCredentialsGateStatus.Checking });

    expect(render(true).result.current.isLoading).toBe(true);
    expect(render(false).result.current.isLoading).toBe(false);
  });

  it.each([
    [
      'connected with consent',
      SchedulerServiceConsentStatus.SignedIn,
      OfflineCredentialsGateStatus.Hidden,
      false,
    ],
    [
      'consent missing',
      SchedulerServiceConsentStatus.SignedOut,
      OfflineCredentialsGateStatus.Hidden,
      true,
    ],
    [
      'consent missing and a sign-in also due',
      SchedulerServiceConsentStatus.SignedOut,
      OfflineCredentialsGateStatus.Available,
      true,
    ],
    [
      'not connected',
      SchedulerServiceConsentStatus.SignedIn,
      OfflineCredentialsGateStatus.Available,
      true,
    ],
    [
      'not connected and no offline client',
      SchedulerServiceConsentStatus.SignedIn,
      OfflineCredentialsGateStatus.Unavailable,
      true,
    ],
    [
      'a failed status check',
      SchedulerServiceConsentStatus.Unknown,
      OfflineCredentialsGateStatus.Error,
      false,
    ],
  ])(
    'is read-only as the state table says: %s',
    (_name, consent, status, readOnly) => {
      setState({ consent, status });

      expect(render().result.current.isReadOnly).toBe(readOnly);
    },
  );

  it('exposes the consent state and the login banner inputs', () => {
    setState({ status: OfflineCredentialsGateStatus.Available });

    const { result } = render();

    expect(result.current.isLimitedAccess).toBe(false);
    expect(result.current.loginBannerState).toBe(
      ScheduledTasksLoginBannerState.Shown,
    );
    expect(result.current.onLogIn).toBe(mocks.logIn);
  });

  it('flags the missing consent', () => {
    setState({ consent: SchedulerServiceConsentStatus.SignedOut });

    expect(render().result.current.isLimitedAccess).toBe(true);
  });

  it('offers no sign-in action when no offline OAuth client is available', () => {
    mocks.gate = { ...mocks.gate, connect: undefined };

    expect(render().result.current.onLogIn).toBeUndefined();
  });

  it('announces the sign-in outcome', () => {
    setState({ loginOutcome: OfflineCredentialsLoginOutcomeType.Success });

    expect(render().result.current.liveAnnouncement).toBe(
      'scheduledTasks.offlineCredentialsBanner.successAnnouncement',
    );
  });

  it('reads the status again on reload', () => {
    const { result } = render();

    result.current.reload();

    expect(mocks.gate.refetch).toHaveBeenCalledOnce();
  });
});
