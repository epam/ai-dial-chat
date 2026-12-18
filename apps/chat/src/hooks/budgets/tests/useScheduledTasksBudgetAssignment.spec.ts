import type { ScheduledTaskBudgetSummaryDto } from '@epam/ai-dial-chat-api-client';
import {
  OfflineCredentialsGateStatus,
  OfflineCredentialsLoginOutcomeType,
  ScheduledTasksLoginBannerState,
  SchedulerServiceConsentStatus,
} from '@epam/ai-dial-chat-hooks/offline-credentials';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ScheduledTasksRowAccess } from '../../../types/budget-assignments';
import { useScheduledTasksBudgetAssignment } from '../useScheduledTasksBudgetAssignment';

const mocks = vi.hoisted(() => ({
  gate: {} as Record<string, unknown>,
  gateOptions: vi.fn(),
  auth: {} as Record<string, unknown>,
  summary: {} as Record<string, unknown>,
  summaryOptions: vi.fn(),
  reloadSummary: vi.fn(),
  save: vi.fn(),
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
vi.mock('../useScheduledTaskBudgetSummary', () => ({
  useScheduledTaskBudgetSummary: (options: unknown) => {
    mocks.summaryOptions(options);
    return mocks.summary;
  },
}));
vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  saveScheduledTaskBudgets: mocks.save,
}));

const summaryOf = (
  overrides: Partial<ScheduledTaskBudgetSummaryDto> = {},
): ScheduledTaskBudgetSummaryDto =>
  ({
    defaultBudget: null,
    effectiveDefaultBudget: null,
    syncPending: false,
    taskCount: 0,
    ...overrides,
  }) as ScheduledTaskBudgetSummaryDto;

const setState = ({
  status = OfflineCredentialsGateStatus.Hidden,
  consent = SchedulerServiceConsentStatus.SignedIn,
  summary = summaryOf(),
  isSummaryLoading = false,
  error,
  loginOutcome,
  isLoggingIn = false,
}: {
  status?: OfflineCredentialsGateStatus;
  consent?: SchedulerServiceConsentStatus;
  summary?: ScheduledTaskBudgetSummaryDto | undefined;
  isSummaryLoading?: boolean;
  error?: Error;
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
  mocks.summary = {
    summary,
    isLoading: isSummaryLoading,
    error,
    reload: mocks.reloadSummary,
  };
};

const render = (isEnabled = true) =>
  renderHook(
    ({ isEnabled: enabled }) =>
      useScheduledTasksBudgetAssignment({ isEnabled: enabled }),
    { initialProps: { isEnabled } },
  );

describe('useScheduledTasksBudgetAssignment', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.save.mockResolvedValue({});
    setState();
  });

  it('reads the summary with the task count and the gate, both only while enabled', () => {
    render(true);
    expect(mocks.summaryOptions).toHaveBeenLastCalledWith({
      includeTaskCount: true,
      isEnabled: true,
    });
    expect(mocks.gateOptions).toHaveBeenLastCalledWith({ isEnabled: true });

    render(false);
    expect(mocks.summaryOptions).toHaveBeenLastCalledWith({
      includeTaskCount: true,
      isEnabled: false,
    });
    expect(mocks.gateOptions).toHaveBeenLastCalledWith({ isEnabled: false });
  });

  describe('access', () => {
    it('is loading while the summary loads', () => {
      setState({ isSummaryLoading: true, summary: undefined });

      expect(render().result.current.access).toBe(
        ScheduledTasksRowAccess.Loading,
      );
    });

    it('is loading while the offline-credentials status is checked', () => {
      setState({ status: OfflineCredentialsGateStatus.Checking });

      expect(render().result.current.access).toBe(
        ScheduledTasksRowAccess.Loading,
      );
    });

    it('is not loading while disabled, whatever the gate says', () => {
      setState({ status: OfflineCredentialsGateStatus.Checking });

      expect(render(false).result.current.access).not.toBe(
        ScheduledTasksRowAccess.Loading,
      );
    });

    it('is read-only with a load error when the summary failed', () => {
      setState({ summary: undefined, error: new Error('500') });

      expect(render().result.current.access).toBe(
        ScheduledTasksRowAccess.ReadOnlyLoadError,
      );
    });

    it.each([
      [
        'no admin consent and no tasks',
        SchedulerServiceConsentStatus.SignedOut,
        0,
        OfflineCredentialsGateStatus.Hidden,
        ScheduledTasksRowAccess.Hidden,
      ],
      [
        'no admin consent with tasks',
        SchedulerServiceConsentStatus.SignedOut,
        3,
        OfflineCredentialsGateStatus.Hidden,
        ScheduledTasksRowAccess.ReadOnlyLimitedAccess,
      ],
      [
        'no admin consent even when a sign-in is also due',
        SchedulerServiceConsentStatus.SignedOut,
        3,
        OfflineCredentialsGateStatus.Available,
        ScheduledTasksRowAccess.ReadOnlyLimitedAccess,
      ],
      [
        'not connected with tasks',
        SchedulerServiceConsentStatus.SignedIn,
        3,
        OfflineCredentialsGateStatus.Available,
        ScheduledTasksRowAccess.ReadOnlyLogin,
      ],
      [
        'not connected and no offline client, with tasks',
        SchedulerServiceConsentStatus.SignedIn,
        3,
        OfflineCredentialsGateStatus.Unavailable,
        ScheduledTasksRowAccess.ReadOnlyLogin,
      ],
      [
        'not connected and no tasks',
        SchedulerServiceConsentStatus.SignedIn,
        0,
        OfflineCredentialsGateStatus.Available,
        ScheduledTasksRowAccess.Editable,
      ],
      [
        'connected with consent and tasks',
        SchedulerServiceConsentStatus.SignedIn,
        3,
        OfflineCredentialsGateStatus.Hidden,
        ScheduledTasksRowAccess.Editable,
      ],
      [
        'a failed status check',
        SchedulerServiceConsentStatus.Unknown,
        3,
        OfflineCredentialsGateStatus.Error,
        ScheduledTasksRowAccess.Editable,
      ],
    ])(
      'is as the state table says for %s',
      (_name, consent, taskCount, status, expected) => {
        setState({ consent, status, summary: summaryOf({ taskCount }) });

        expect(render().result.current.access).toBe(expected);
      },
    );

    it('exposes the banner inputs and the task count', () => {
      setState({
        status: OfflineCredentialsGateStatus.Available,
        summary: summaryOf({ taskCount: 2 }),
      });

      const { result } = render();

      expect(result.current.taskCount).toBe(2);
      expect(result.current.isLimitedAccess).toBe(false);
      expect(result.current.loginBannerState).toBe(
        ScheduledTasksLoginBannerState.Shown,
      );
      expect(result.current.onLogIn).toBe(mocks.logIn);
    });

    it('offers no sign-in action when no offline OAuth client is available', () => {
      mocks.gate = { ...mocks.gate, connect: undefined };

      expect(render().result.current.onLogIn).toBeUndefined();
    });
  });

  describe('reload', () => {
    it('reads the offline-credentials status and the summary again', () => {
      const { result } = render();

      result.current.reload();

      expect(mocks.gate.refetch).toHaveBeenCalledOnce();
      expect(mocks.reloadSummary).toHaveBeenCalledOnce();
    });

    it('exposes the save call the dialog uses', () => {
      expect(render().result.current.saveBudgets).toBe(mocks.save);
    });
  });

  describe('sign-in', () => {
    it('reads the summary again after a successful sign-in and announces it', () => {
      setState({ loginOutcome: OfflineCredentialsLoginOutcomeType.Success });

      const { result } = render();

      expect(mocks.reloadSummary).toHaveBeenCalledOnce();
      expect(result.current.liveAnnouncement).toBe(
        'scheduledTasks.offlineCredentialsBanner.successAnnouncement',
      );
    });

    it('does not read the summary again after a failed sign-in', () => {
      setState({ loginOutcome: OfflineCredentialsLoginOutcomeType.Failure });

      render();

      expect(mocks.reloadSummary).not.toHaveBeenCalled();
    });
  });

  describe('automatic repair', () => {
    it('sends an empty save once, in the background, when the summary reports a pending sync and the row is editable', () => {
      setState({ summary: summaryOf({ syncPending: true, taskCount: 2 }) });

      const { rerender } = render();
      rerender({ isEnabled: true });

      expect(mocks.save).toHaveBeenCalledExactlyOnceWith({});
    });

    it('sends nothing when no sync is pending', () => {
      render();

      expect(mocks.save).not.toHaveBeenCalled();
    });

    it('sends nothing while the row is read-only', () => {
      setState({
        status: OfflineCredentialsGateStatus.Available,
        summary: summaryOf({ syncPending: true, taskCount: 2 }),
      });

      render();

      expect(mocks.save).not.toHaveBeenCalled();
    });

    it('sends nothing while disabled', () => {
      setState({ summary: undefined });

      render(false);

      expect(mocks.save).not.toHaveBeenCalled();
    });

    it('ignores a failed repair', async () => {
      mocks.save.mockRejectedValue(new Error('502'));
      setState({ summary: summaryOf({ syncPending: true }) });

      expect(() => render()).not.toThrow();
      await Promise.resolve();
      expect(mocks.save).toHaveBeenCalledOnce();
    });

    it('runs again for a fresh summary that still reports a pending sync', () => {
      setState({ summary: summaryOf({ syncPending: true }) });
      const { rerender } = render();

      setState({ summary: summaryOf({ syncPending: true }) });
      rerender({ isEnabled: true });

      expect(mocks.save).toHaveBeenCalledTimes(2);
    });
  });
});
