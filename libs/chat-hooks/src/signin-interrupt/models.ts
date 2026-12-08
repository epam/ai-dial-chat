import type {
  ExternalServiceAuthType,
  ExternalServiceCredentialsLevel,
  ExternalServiceOAuthSettings,
} from '../external-services/useExternalServiceLogin';
import type { ToolsetCredentialsLevel } from '../oauth/types';
import type { PendingSigninEvent } from '../shared/client-channel';
import type {
  SigninInterruptAnnouncementKind,
  SigninInterruptRowError,
  SigninInterruptRowStatus,
  SigninInterruptRunPhase,
} from './types';

/** Display and login metadata resolved for the resource behind a pending sign-in event. */
export interface SigninRowInfo {
  /** Resource display name, or a fallback derived from its id while metadata is missing. */
  displayName: string;
  /** Resource version shown next to the name, when known. */
  displayVersion?: string;
  /** Resource icon URL, when known. */
  iconUrl?: string;
  /** Identity provider shown on OAuth rows, derived from the authorization endpoint. */
  oauthProviderName?: string;
  /** Authentication mechanism, or `undefined` while metadata is missing. */
  authenticationType?: ExternalServiceAuthType;
  /** Credentials level the login targets. */
  credentialsLevel: ToolsetCredentialsLevel | ExternalServiceCredentialsLevel;
  /** OAuth client settings for the authorize URL, when the resource uses OAuth. */
  oauthSettings?: ExternalServiceOAuthSettings;
}

/** One pending sign-in event with its resolved metadata and local row state. */
export interface SigninInterruptRow {
  /** The pending client-channel event this row resolves. */
  event: PendingSigninEvent;
  /** Resolved display and login metadata. */
  info: SigninRowInfo;
  /** Whether a login or decline is in flight. */
  status: SigninInterruptRowStatus;
  /** Shorthand for `status === SigninInterruptRowStatus.Processing`. */
  isProcessing: boolean;
  /** Whether the in-flight action is a login (the row's own or a Log in all step), not a decline or a report retry. */
  isLoggingIn: boolean;
  /** Whether the row's own OAuth login is waiting for its window, so `decline` closes the window and stops it. */
  canStopLogin: boolean;
  /** Recoverable failure of the last attempt, if any. */
  error?: SigninInterruptRowError;
  /** API key typed into the row; `''` until the user types. */
  apiKey: string;
  /** Whether the resource takes an API key, so the row shows a key field. */
  requiresApiKey: boolean;
  /** Whether the resource needs no credentials, so the row offers no actions. */
  requiresNoCredentials: boolean;
  /** Whether the resource uses DIAL-native offline credentials. */
  isDialNative: boolean;
  /** Whether `Log in` can be submitted: always, except an API-key row with a blank key. */
  canSubmitLogin: boolean;
  /** Whether `Log in` is unavailable because a Log in all run owns the window. */
  isLoginDisabled: boolean;
  /** Whether the row's login succeeded and only its report is outstanding, so the row offers a report retry. */
  isReportRetry: boolean;
}

/** Progress of a running Log in all run. */
export interface SigninInterruptRunState {
  /** Whether a step runs or the run waits for Continue. */
  phase: SigninInterruptRunPhase;
  /** Display name of the current target. */
  name: string;
  /** One-based position of the current target in the run. */
  position: number;
  /** Number of targets in the run. */
  total: number;
  /** Id of the first pending event of the current target, when it still has one. */
  eventId?: string;
}

/** Request to move focus to a row's API key field; a new `requestId` repeats the request. */
export interface SigninInterruptFocusRequest {
  /** Event id of the row whose key field takes focus. */
  eventId: string;
  /** Increases with every request. */
  requestId: number;
}

/** Status a sign-in interrupt announces after resolving an event. */
export interface SigninInterruptAnnouncement {
  /** Which resolution happened. */
  kind: SigninInterruptAnnouncementKind;
  /** Display name of the resolved resource; `''` when it is no longer known. */
  name: string;
}

/** A request resolved since the sign-in dialog opened. */
export interface SigninInterruptResolvedRow extends SigninInterruptAnnouncement {
  /** Stable key within the dialog session. */
  id: string;
}
