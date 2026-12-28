import { SchedulerServiceConsentStatus } from '@epam/ai-dial-chat-api-client';
import { ExtensionServiceActionKind } from '@epam/ai-dial-settings-panel';
import { OfflineCredentialsGateStatus } from './useOfflineCredentialsGate/useOfflineCredentialsGate';

/** Gate and auth state the Extensions service row is resolved from. */
export interface ExtensionServiceRowInput {
  /** Status reported by `useOfflineCredentialsGate`. */
  status: OfflineCredentialsGateStatus;
  /** Whether a stored offline-credentials grant exists. */
  connected: boolean;
  /** Whether the check carried usable `connect` settings, so a login can start. */
  canConnect: boolean;
  /** Scheduler service consent reported by the check; omitted while unresolved. */
  schedulerServiceConsent?: SchedulerServiceConsentStatus;
}

/** How the Extensions service row renders. */
export interface ExtensionServiceRowState {
  /** Whether the service row renders at all. */
  isRowVisible: boolean;
  /** Whether the scheduler consent is missing and the limited-access badge replaces the action. */
  isLimitedAccess: boolean;
  /** Whether the avatar's warning glyph renders. */
  isWarningVisible: boolean;
  /** The row's trailing action. */
  action: ExtensionServiceActionKind;
}

/** Returns whether the scheduler service's administrator consent is missing; an omitted or `Unknown` consent fails open. */
export const isSchedulerConsentMissing = (
  schedulerServiceConsent: SchedulerServiceConsentStatus | undefined,
): boolean =>
  schedulerServiceConsent === SchedulerServiceConsentStatus.SignedOut;

const VISIBLE_ROW_STATUSES = new Set([
  OfflineCredentialsGateStatus.Hidden,
  OfflineCredentialsGateStatus.Available,
]);

const resolveAction = (
  { connected, canConnect }: ExtensionServiceRowInput,
  isRowVisible: boolean,
  isLimitedAccess: boolean,
): ExtensionServiceActionKind => {
  /*
   * Consent is evaluated before the login state: neither logging in nor
   * logging out can restore a missing administrator consent.
   */
  if (!isRowVisible || isLimitedAccess) return ExtensionServiceActionKind.None;
  if (connected) return ExtensionServiceActionKind.LogOut;
  if (canConnect) return ExtensionServiceActionKind.LogIn;
  return ExtensionServiceActionKind.None;
};

/** Returns the visibility, warning, limited-access state and action of the Extensions service row. */
export const resolveExtensionServiceRow = (
  input: ExtensionServiceRowInput,
): ExtensionServiceRowState => {
  const isRowVisible = VISIBLE_ROW_STATUSES.has(input.status);
  const isLimitedAccess = isSchedulerConsentMissing(
    input.schedulerServiceConsent,
  );

  return {
    isRowVisible,
    isLimitedAccess,
    isWarningVisible:
      isLimitedAccess ||
      input.status === OfflineCredentialsGateStatus.Available,
    action: resolveAction(input, isRowVisible, isLimitedAccess),
  };
};
