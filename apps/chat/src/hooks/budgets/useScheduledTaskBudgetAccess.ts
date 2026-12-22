import {
  getScheduledTasksLoginRetryState,
  isSchedulerConsentMissing,
  OfflineCredentialsGateStatus,
  resolveScheduledTasksLoginBannerState,
  type ScheduledTasksLoginBannerState,
} from '@epam/ai-dial-chat-hooks/offline-credentials';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { OFFLINE_CREDENTIALS_LOGIN_ANNOUNCEMENT_KEYS } from '../../utils/offline-credentials-announcements';
import { useOfflineCredentialsAuth } from '../offlineCredentials/useOfflineCredentialsAuth';
import { useOfflineCredentialsGate } from '../offlineCredentials/useOfflineCredentialsGate';

/** Inputs of `useScheduledTaskBudgetAccess`. */
export interface ScheduledTaskBudgetAccessOptions {
  /** Whether to check the scheduler access; nothing is requested while `false`. */
  isEnabled: boolean;
}

/** What the per-task budget view needs to know about the user's access to DIAL Scheduler. */
export interface ScheduledTaskBudgetAccess {
  /** Whether the offline-credentials status is still being read. */
  isLoading: boolean;
  /** Whether saving per-task budgets is impossible for now: consent is missing or the user must sign in. */
  isReadOnly: boolean;
  /** Whether the administrator's consent for the scheduler is missing. */
  isLimitedAccess: boolean;
  /** What the sign-in banner shows, or `undefined` when no sign-in is required. */
  loginBannerState: ScheduledTasksLoginBannerState | undefined;
  /** Transient status the sign-in banner announces. */
  liveAnnouncement: string;
  /** Starts the sign-in; `undefined` when no offline OAuth client is available. */
  onLogIn: (() => void) | undefined;
  /** Reads the offline-credentials status again. */
  reload: () => void;
}

/**
 * Reads the scheduler access (consent and sign-in) for the per-task budget view of the Settings
 * dialog, interpreted as the Scheduled tasks list page does. Only the status is read; a status that
 * is unavailable or unknown leaves the view editable. The result keeps its identity while its values
 * hold, so a memoised view receiving it does not re-render.
 * @param options - whether the check runs
 */
export const useScheduledTaskBudgetAccess = ({
  isEnabled,
}: ScheduledTaskBudgetAccessOptions): ScheduledTaskBudgetAccess => {
  const { t } = useTranslation();
  const gate = useOfflineCredentialsGate({ isEnabled });
  const { isLoggingIn, loginOutcome, logIn } = useOfflineCredentialsAuth({
    connect: gate.connect,
    refetch: gate.refetch,
  });
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  useEffect(() => {
    setLiveAnnouncement(
      loginOutcome != null
        ? t(OFFLINE_CREDENTIALS_LOGIN_ANNOUNCEMENT_KEYS[loginOutcome])
        : '',
    );
  }, [loginOutcome, t]);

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
  const isLoading =
    isEnabled && gate.status === OfflineCredentialsGateStatus.Checking;
  const { refetch: refetchStatus } = gate;
  const reload = useCallback(() => void refetchStatus(), [refetchStatus]);

  const onLogIn = gate.connect ? logIn : undefined;
  const isReadOnly = isLimitedAccess || loginBannerState != null;

  return useMemo(
    () => ({
      isLoading,
      isReadOnly,
      isLimitedAccess,
      loginBannerState,
      liveAnnouncement,
      onLogIn,
      reload,
    }),
    [
      isLoading,
      isReadOnly,
      isLimitedAccess,
      loginBannerState,
      liveAnnouncement,
      onLogIn,
      reload,
    ],
  );
};
