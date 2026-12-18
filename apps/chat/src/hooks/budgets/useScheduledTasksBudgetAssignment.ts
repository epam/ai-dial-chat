import type { ScheduledTaskBudgetSummaryDto } from '@epam/ai-dial-chat-api-client';
import {
  getScheduledTasksLoginRetryState,
  isSchedulerConsentMissing,
  OfflineCredentialsGateStatus,
  OfflineCredentialsLoginOutcomeType,
  resolveScheduledTasksLoginBannerState,
  type ScheduledTasksLoginBannerState,
} from '@epam/ai-dial-chat-hooks/offline-credentials';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { saveScheduledTaskBudgets } from '../../server-api/scheduled-tasks.api';
import { ScheduledTasksRowAccess } from '../../types/budget-assignments';
import { OFFLINE_CREDENTIALS_LOGIN_ANNOUNCEMENT_KEYS } from '../../utils/offline-credentials-announcements';
import { useOfflineCredentialsAuth } from '../offlineCredentials/useOfflineCredentialsAuth';
import { useOfflineCredentialsGate } from '../offlineCredentials/useOfflineCredentialsGate';
import { useScheduledTaskBudgetSummary } from './useScheduledTaskBudgetSummary';

/** Inputs of `useScheduledTasksBudgetAssignment`. */
export interface ScheduledTasksBudgetAssignmentOptions {
  /** Whether the Scheduled tasks row exists for this user: the feature is on and two or more budgets are held. Nothing is requested while `false`. */
  isEnabled: boolean;
}

/** What the Settings dialog needs to show and save the Scheduled tasks row. */
export interface ScheduledTasksBudgetAssignment {
  /** What the row can do right now. */
  access: ScheduledTasksRowAccess;
  /** The summary last read; `undefined` until one succeeds. */
  summary: ScheduledTaskBudgetSummaryDto | undefined;
  /** Number of live scheduled tasks; `0` while unknown. */
  taskCount: number;
  /** Whether the administrator's consent for the scheduler is missing. */
  isLimitedAccess: boolean;
  /** What the sign-in banner shows, or `undefined` when no sign-in is required. */
  loginBannerState: ScheduledTasksLoginBannerState | undefined;
  /** Transient status the sign-in banner announces. */
  liveAnnouncement: string;
  /** Starts the sign-in; `undefined` when no offline OAuth client is available. */
  onLogIn: (() => void) | undefined;
  /** Saves the tasks default and the per-task choices; an empty body only repairs Default tasks. */
  saveBudgets: typeof saveScheduledTaskBudgets;
  /** Reads the offline-credentials status and the summary again. */
  reload: () => void;
}

/**
 * Reads the Scheduled tasks summary and the scheduler access for the Settings dialog, derives
 * what the row can do, and repairs Default tasks left pending once the row is editable.
 * @param options - whether the row exists for this user
 */
export const useScheduledTasksBudgetAssignment = ({
  isEnabled,
}: ScheduledTasksBudgetAssignmentOptions): ScheduledTasksBudgetAssignment => {
  const { t } = useTranslation();
  const gate = useOfflineCredentialsGate({ isEnabled });
  const { isLoggingIn, loginOutcome, logIn } = useOfflineCredentialsAuth({
    connect: gate.connect,
    refetch: gate.refetch,
  });
  const {
    summary,
    isLoading: isSummaryLoading,
    error: summaryError,
    reload: reloadSummary,
  } = useScheduledTaskBudgetSummary({ includeTaskCount: true, isEnabled });
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const repairedSummaryRef = useRef<ScheduledTaskBudgetSummaryDto | undefined>(
    undefined,
  );

  useEffect(() => {
    setLiveAnnouncement(
      loginOutcome != null
        ? t(OFFLINE_CREDENTIALS_LOGIN_ANNOUNCEMENT_KEYS[loginOutcome])
        : '',
    );
  }, [loginOutcome, t]);

  useEffect(() => {
    if (loginOutcome === OfflineCredentialsLoginOutcomeType.Success) {
      reloadSummary();
    }
  }, [loginOutcome, reloadSummary]);

  const loginBannerState = resolveScheduledTasksLoginBannerState({
    isLoggingIn,
    retryState:
      loginOutcome != null
        ? getScheduledTasksLoginRetryState(loginOutcome)
        : undefined,
    status: gate.status,
  });
  const isLimitedAccess = isSchedulerConsentMissing(
    gate.schedulerServiceConsent,
  );
  const taskCount = summary?.taskCount ?? 0;
  const isLoading =
    isEnabled &&
    (isSummaryLoading || gate.status === OfflineCredentialsGateStatus.Checking);

  const access = useMemo((): ScheduledTasksRowAccess => {
    if (isLoading) return ScheduledTasksRowAccess.Loading;
    if (summaryError != null) return ScheduledTasksRowAccess.ReadOnlyLoadError;
    const hasTasks = taskCount > 0;
    if (isLimitedAccess) {
      return hasTasks
        ? ScheduledTasksRowAccess.ReadOnlyLimitedAccess
        : ScheduledTasksRowAccess.Hidden;
    }
    if (loginBannerState != null && hasTasks) {
      return ScheduledTasksRowAccess.ReadOnlyLogin;
    }
    return ScheduledTasksRowAccess.Editable;
  }, [isLoading, summaryError, taskCount, isLimitedAccess, loginBannerState]);

  useEffect(() => {
    if (
      access !== ScheduledTasksRowAccess.Editable ||
      !summary?.syncPending ||
      repairedSummaryRef.current === summary
    ) {
      return;
    }
    repairedSummaryRef.current = summary;
    void saveScheduledTaskBudgets({}).catch(() => undefined);
  }, [access, summary]);

  const onLogIn = gate.connect ? logIn : undefined;
  const { refetch: refetchStatus } = gate;
  const reload = useCallback(() => {
    void refetchStatus();
    reloadSummary();
  }, [refetchStatus, reloadSummary]);

  return useMemo(
    () => ({
      access,
      summary,
      taskCount,
      isLimitedAccess,
      loginBannerState,
      liveAnnouncement,
      onLogIn,
      saveBudgets: saveScheduledTaskBudgets,
      reload,
    }),
    [
      access,
      summary,
      taskCount,
      isLimitedAccess,
      loginBannerState,
      liveAnnouncement,
      onLogIn,
      reload,
    ],
  );
};
