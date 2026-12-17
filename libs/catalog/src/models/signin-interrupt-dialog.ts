import type { SigninInterruptResolution } from '../types/signin-interrupt';
import type { ToolsetAuthenticationType } from '../types/toolset-auth';

/** Source of an application requesting resource consent. */
export enum ResourceConsentOrigin {
  /** An application in the current user's bucket. */
  Own = 'own',
  /** An application published in the public bucket. */
  Published = 'published',
  /** An application configured by administrators. */
  Administrators = 'administrators',
  /** An application in another user's bucket. */
  Shared = 'shared',
}

/** Host-resolved presentation and action state of an application's consent question. */
export interface SigninConsentRow {
  /** Stable row key. */
  id: string;
  /** Application's display name. */
  displayName: string;
  /** Resolved application icon URL. */
  iconUrl?: string;
  /** Full application id. */
  applicationId: string;
  /** Source resolved by the host. */
  origin: ResourceConsentOrigin;
  /** Whether the requested access is read-only. */
  isReadOnly: boolean;
  /** Whether the user's rights include administrator rights. */
  hasAdminRights: boolean;
  /** Whether access details are loading. */
  isLoading: boolean;
  /** Translated, recoverable access-detail error. */
  loadErrorMessage?: string;
  /** Whether a grant or report is running. */
  isProcessing: boolean;
  /** Whether only the decision report can be retried. */
  isReportRetry: boolean;
  /** Translated, recoverable report error. */
  errorMessage?: string;
}

/** Host-resolved presentation of one pending sign-in request. */
export interface SigninInterruptDialogRow {
  /** Pending event id passed back to every row callback. */
  id: string;
  /** Resource display name. */
  displayName: string;
  /** Resource version rendered in secondary text after the name, when present. */
  displayVersion?: string;
  /** Resource icon URL; initials are drawn without it. */
  iconUrl?: string;
  /** Authentication mechanism; drives the heading, badge, body and primary action. Unknown while metadata loads. */
  authenticationType?: ToolsetAuthenticationType;
  /** Identity provider of an OAuth request, e.g. `'Microsoft'`. */
  oauthProviderName?: string;
  /** OAuth scopes the request asks for, listed under What happens next. */
  oauthScopes?: string[];
  /** Whether the last login failed because the browser blocked the OAuth window; shown as a warning instead of `errorMessage`. */
  isPopupBlocked?: boolean;
  /** Current value of the row's API key field. */
  apiKey: string;
  /** Whether a login or decline is in flight; disables the row's controls, except Skip while `canStopLogin` is set, and shows a spinner on its login action. */
  isProcessing: boolean;
  /** Whether the in-flight action is a login, so an OAuth request shows the waiting panel. Defaults to `false`. */
  isLoggingIn?: boolean;
  /** Whether the in-flight login can still be stopped, so Skip stays enabled while `isProcessing` is set. Defaults to `false`. */
  canStopLogin?: boolean;
  /** Whether `Log in` is enabled while the row is idle. */
  canSubmitLogin: boolean;
  /** Whether to render the password-type API key field. */
  requiresApiKey: boolean;
  /** Whether the resource needs no credentials; replaces the actions with the no-credentials label. */
  requiresNoCredentials: boolean;
  /** Whether to render the DIAL-native offline-access hint. */
  showDialNativeHint: boolean;
  /** Translated recoverable error, rendered under the name while the row's login action reads Retry; omitted when the row has none. */
  errorMessage?: string;
  /** Whether the row's login action is disabled because a Log in all run is active. Defaults to `false`. */
  isLoginDisabled?: boolean;
  /** Whether the row's login succeeded and only its report is outstanding; its action then reads the report retry and calls `onRetryReport`. Defaults to `false`. */
  isReportRetry?: boolean;
}

/** A request resolved since the dialog opened; listed with its outcome while other requests remain. */
export interface SigninInterruptDialogResolvedRow {
  /** Stable key within the dialog session. */
  id: string;
  /** Resource display name. */
  displayName: string;
  /** Whether it was connected or skipped. */
  resolution: SigninInterruptResolution;
}

/** An API key field of `SigninInterruptDialog` that lost its node while focused, and where its caret was. */
export interface SigninFocusedApiKeyField {
  /** Id of the row the field belongs to. */
  rowId: string;
  /** The node that left, so a ref re-attaching the same node is not taken for a replacement. */
  element: HTMLInputElement;
  /** Caret start when the node left. */
  selectionStart: number | null;
  /** Caret end when the node left. */
  selectionEnd: number | null;
}

/** Progress of a Log in all run, as the dialog shows it. */
export interface SigninInterruptDialogRun {
  /** Whether the run waits for Continue because its window was lost. */
  isPaused: boolean;
  /** Display name of the current target. */
  name: string;
  /** One-based position of the current target. */
  position: number;
  /** Number of targets in the run. */
  total: number;
}

/** Request to move focus to a row's API key field; a new `requestId` repeats the request. */
export interface SigninInterruptDialogFocusRequest {
  /** Id of the row whose key field takes focus. */
  rowId: string;
  /** Increases with every request. */
  requestId: number;
}

/** Localizable copy of `SigninInterruptDialog`; omitted values use English defaults. */
export interface SigninInterruptDialogLabels {
  /** Single consent heading. Defaults to `(name) => `${name} wants access to your data``. */
  consentTitle?: (name: string) => string;
  /** Mixed request heading. Defaults to `(count) => `${count} requests need your answer``. */
  multipleRequestsTitle?: (count: number) => string;
  /** Requested access. Defaults to 'Access to all your data in DIAL with your rights'. */
  accessAll?: string;
  /** Read-only qualifier. Defaults to 'Read only'. */
  accessReadOnly?: string;
  /** Administrator qualifier. Defaults to 'Including administrator rights'. */
  accessAdminRights?: string;
  /** Own application origin. Defaults to 'Your application'. */
  originOwn?: string;
  /** Public application origin. Defaults to 'Published application'. */
  originPublished?: string;
  /** Configured application origin. Defaults to 'From administrators'. */
  originAdmin?: string;
  /** Shared application origin. Defaults to 'Shared application'. */
  originShared?: string;
  /** Grant action. Defaults to 'Allow'. */
  allow?: string;
  /** Deny action. Defaults to 'Decline'. */
  refuse?: string;
  /** Loading announcement. Defaults to `(name) => `Loading access details for ${name}``. */
  loadingLabel?: (name: string) => string;
  /** Access-detail failure. Defaults to 'Could not load access details. Try again.'. */
  loadFailed?: string;
  /** Grant failure announcement. Defaults to `(name) => `Could not allow access for ${name}. The request was refused.``. */
  grantFailed?: (name: string) => string;
  /** Report failure. Defaults to 'Could not confirm your answer. Try again.'. */
  reportFailed?: string;
  /** Grant outcome. Defaults to `(name) => `Access allowed for ${name}.``. */
  statusAllowed?: (name: string) => string;
  /** Refusal outcome. Defaults to `(name) => `Access refused for ${name}.``. */
  statusRefused?: (name: string) => string;
  /** Expiry outcome. Defaults to `(name) => `The request from ${name} expired.``. */
  statusExpired?: (name: string) => string;
  /** Heading of a single API-key or no-credential request. Defaults to `` (name) => `Connect ${name}` ``. */
  connectTitle?: (name: string) => string;
  /** Heading of a single OAuth request. Defaults to `` (name) => `Sign in to ${name}` ``. */
  signInTitle?: (name: string) => string;
  /** Heading while several requests are listed, given their total. Defaults to `` (count) => `Connect ${count} toolsets` ``. */
  multipleTitle?: (count: number) => string;
  /** Why-line of a single API-key request. Defaults to `'The agent needs tools from this server to answer your request. Enter your API key to continue.'`. */
  apiKeyDescription?: string;
  /** Why-line of a single OAuth request, given the provider when known. Defaults to `` (provider) => `The agent needs tools from this server to answer your request. Sign in with your ${provider} account to continue.` ``, or `'… Sign in to continue.'` without a provider. */
  oauthDescription?: (provider?: string) => string;
  /** Why-line while several requests are listed. Defaults to `'The agent needs these tools to answer your request.'`. */
  multipleDescription?: string;
  /** Progress while several requests are listed. Defaults to `` (done, total) => `${done} of ${total} done` ``. */
  progress?: (done: number, total: number) => string;
  /** Badge of an API-key request. Defaults to `'API key'`. */
  apiKeyBadge?: string;
  /** Badge of an OAuth request, given the provider when known. Defaults to `` (provider) => `OAuth · ${provider}` ``, or `'OAuth'`. */
  oauthBadge?: (provider?: string) => string;
  /** API key field label. Defaults to `'API key'`. */
  apiKeyLabel?: string;
  /** API key field placeholder. Defaults to `'Enter API key'`. */
  apiKeyPlaceholder?: string;
  /** Accessible name of the reveal toggle while the key is masked. Defaults to `'Show API key'`. */
  showApiKey?: string;
  /** Accessible name of the reveal toggle while the key is visible. Defaults to `'Hide API key'`. */
  hideApiKey?: string;
  /** Heading of the OAuth steps. Defaults to `'What happens next'`. */
  whatHappensNext?: string;
  /** First OAuth step, given the provider when known. Defaults to `` (provider) => `A ${provider} sign-in window opens.` ``, or `'A sign-in window opens.'`. */
  oauthStepOpen?: (provider?: string) => string;
  /** Second OAuth step introducing the scopes, given the resource name. Defaults to `` (name) => `You allow ${name} to use:` ``. */
  oauthStepAllow?: (name: string) => string;
  /** Second OAuth step when no scopes are known, given the resource name. Defaults to `` (name) => `You allow ${name} to access your account.` ``. */
  oauthStepAllowAccount?: (name: string) => string;
  /** Last OAuth step. Defaults to `'The window closes and the agent continues.'`. */
  oauthStepReturn?: string;
  /** Waiting panel heading while an OAuth login runs, given the provider when known. Defaults to `` (provider) => `Finish signing in in the ${provider} window` ``, or `'Finish signing in in the opened window'`. */
  waitingTitle?: (provider?: string) => string;
  /** Waiting panel text. Defaults to `'This dialog updates by itself once you are signed in.'`. */
  waitingHint?: string;
  /** Warning title after the browser blocked the OAuth window. Defaults to `'Your browser blocked the sign-in window'`. */
  popupBlockedTitle?: string;
  /** Warning text after the browser blocked the OAuth window. Defaults to `'Allow pop-ups for this site in the address bar, then try again.'`. */
  popupBlockedHint?: string;
  /** Privacy note of an API-key request. Defaults to `"Saved encrypted for your account only — the agent's author never sees it. You can remove it later in toolset settings."`. */
  apiKeyPrivacy?: string;
  /** Privacy note of an OAuth request. Defaults to `"Your sign-in is kept for your account only — the agent's author never sees it. You can sign out later in toolset settings."`. */
  oauthPrivacy?: string;
  /** Primary action of a single API-key request. Defaults to `'Save and continue'`. */
  saveAndContinue?: string;
  /** Primary action of an API-key row in the list. Defaults to `'Connect'`. */
  connect?: string;
  /** Primary action of an OAuth request without a known provider. Defaults to `'Sign in'`. */
  signIn?: string;
  /** Primary action of an OAuth request, given the provider. Defaults to `` (provider) => `Sign in with ${provider}` ``. */
  signInWith?: (provider: string) => string;
  /** Accessible name of a primary action's spinner while its request is processed. Defaults to `'Signing in…'`. */
  processing?: string;
  /** Footer action declining a single request. Defaults to `'Skip toolset'`. */
  skip?: string;
  /** Row action declining one listed request. Defaults to `'Skip this toolset'`. */
  skipRow?: string;
  /** Footer action declining every listed request. Defaults to `'Skip the rest'`. */
  skipRest?: string;
  /** Action retrying a login after an error. Defaults to `'Retry'`. */
  retry?: string;
  /** Outcome of a resolved request that signed in. Defaults to `'Connected'`. */
  connected?: string;
  /** Outcome of a resolved request that was declined. Defaults to `'Skipped'`. */
  skipped?: string;
  /** DIAL-native request hint. Defaults to `'Connect your account for offline access. An administrator must separately approve this application's access.'`. */
  dialNativeHint?: string;
  /** Label of a request that needs no credentials. Defaults to `'No credentials required'`. */
  noCredentialsRequired?: string;
  /** Offline-use consent checkbox label. Defaults to `'Allow offline use'`. */
  offlineUsageConsent?: string;
  /** Offline-use consent checkbox caption. Defaults to `'Required for scheduled and background runs.'`. */
  offlineUsageConsentHint?: string;
  /** Footer action starting Log in all. Defaults to `'Log in all'`. */
  logInAll?: string;
  /** Run progress, given the current target's name, position and the total. Defaults to `` (name, position, total) => `Signing in to ${name} (${position} of ${total})` ``. */
  queueProgress?: (name: string, position: number, total: number) => string;
  /** Action resuming a paused run, given the current target's name. Defaults to `` (name) => `Continue with ${name}` ``. */
  continueWith?: (name: string) => string;
  /** Action stopping a run. Defaults to `'Stop'`. */
  stopQueue?: string;
  /** Row action resending only an outstanding success report. Defaults to `'Retry confirmation'`. */
  retryReport?: string;
}

/** Color overrides of `SigninInterruptDialog`, applied as `--cat-signin-*` custom properties. */
export interface SigninInterruptDialogColors {
  /** Consent access text. Defaults to `--text-primary`. */
  consentAccessText?: string;
  /** Row background on hover and while a row control has focus. Defaults to `--bg-control-neutral-hover-muted`. */
  rowHoverBackground?: string;
  /** Row name text. Defaults to `--text-primary`. */
  nameText?: string;
  /** Row error text and icon. Defaults to `--text-error`. */
  errorText?: string;
  /** Row version, DIAL-native hint and no-credentials label. Defaults to `--text-secondary`. */
  hintText?: string;
  /** Text under the heading. Defaults to `--text-secondary`. */
  descriptionText?: string;
  /** Border of the resource card and of listed and resolved requests. Defaults to `--stroke-tertiary`. */
  cardBorder?: string;
  /** Background of the resource card and of listed and resolved requests. Defaults to `--bg-layer-base`. */
  cardBackground?: string;
  /** Connected outcome text and icon of a resolved request. Defaults to `--text-success`. */
  successText?: string;
  /** Background of the waiting panel of a single OAuth request. Defaults to `--bg-layer-sunken`. */
  waitingBackground?: string;
  /** Track of the progress bar while several requests are listed. Defaults to `--stroke-tertiary`. */
  progressTrackBackground?: string;
  /** Filled part of the progress bar while several requests are listed. Defaults to `--text-success`. */
  progressBarBackground?: string;
}

/** Props of `SigninInterruptDialog`. */
export interface SigninInterruptDialogProps {
  /** Pending sign-in requests in display order; no popup when both request lists are empty. */
  rows: SigninInterruptDialogRow[];
  /** Pending consent rows in display order. Defaults to `[]`. */
  consentRows?: SigninConsentRow[];
  /** Grants and reports consent for a row. */
  onAllowConsent?: (rowId: string) => void;
  /** Denies only the row's current consent questions. */
  onRefuseConsent?: (rowId: string) => void;
  /** Reloads a row's access details. */
  onRetryConsentLoad?: (rowId: string) => void;
  /** Retries only the outstanding decision report. */
  onRetryConsentReport?: (rowId: string) => void;
  /** Requests resolved since the dialog opened; listed with their outcome while other requests remain. Defaults to `[]`. */
  resolvedRows?: SigninInterruptDialogResolvedRow[];
  /** Status announced politely after a row resolves. Defaults to `''`. */
  statusMessage?: string;
  /** Whether to render the offline-use consent checkbox. Defaults to `false`. */
  isOfflineUsageConsentShown?: boolean;
  /** Checked state of the offline-use consent checkbox. */
  offlineUsageConsent: boolean;
  /** Called with the new offline-use consent. */
  onOfflineUsageConsentChange: (value: boolean) => void;
  /** Called with a row id and its new API key. */
  onApiKeyChange: (rowId: string, value: string) => void;
  /** Called with a row id on its primary action (`Save and continue`, `Connect`, `Sign in…`, `Retry`); must open any OAuth popup synchronously. */
  onLogin: (rowId: string) => void;
  /** Called with a row id on `Skip toolset` (single request) or `Skip this toolset` (listed request). */
  onDecline: (rowId: string) => void;
  /** Called on the footer's `Skip the rest`, shown while more than one request is pending. */
  onDeclineAll: () => void;
  /** Called with a row id on its report retry; required for rows with `isReportRetry`. */
  onRetryReport?: (rowId: string) => void;
  /** Starts Log in all; when given, the footer offers Log in all while `canLogInAll` holds and no run is active. Must open the run's window synchronously. */
  onLogInAll?: () => void;
  /** Whether Log in all can start now. Defaults to `false`. */
  canLogInAll?: boolean;
  /** Active Log in all run; while present the dialog shows its progress with Stop, and Continue while it is paused. */
  run?: SigninInterruptDialogRun;
  /** Resumes a paused run; must open a replacement window synchronously. */
  onContinueRun?: () => void;
  /** Stops the run without declining any request. */
  onStopRun?: () => void;
  /** Latest request to focus a row's API key field. */
  apiKeyFocusRequest?: SigninInterruptDialogFocusRequest;
  /** Copy overrides. */
  labels?: SigninInterruptDialogLabels;
  /** Color overrides. */
  colors?: SigninInterruptDialogColors;
  /** Typography class of the text under the heading. Defaults to `'dial-small-text'`. */
  descriptionClassName?: string;
  /** Typography class of each row name. Defaults to `'dial-body-semi-text'`. */
  nameClassName?: string;
  /** Typography class of each row error. Defaults to `'dial-small-text'`. */
  errorClassName?: string;
  /** Typography class of the row version, the DIAL-native hint and the no-credentials label. Defaults to `'dial-small-text'`. */
  hintClassName?: string;
  /** Typography class of the What happens next heading of a single OAuth request. Defaults to `'dial-small-semi-text'`. */
  stepsHeadingClassName?: string;
  /** Typography class of the waiting panel heading of a single OAuth request. Defaults to `'dial-body-semi-text'`. */
  waitingTitleClassName?: string;
  /** Typography class of the privacy note of a single request. Defaults to `'dial-tiny-text'`. */
  privacyClassName?: string;
  /** Typography class of the done count while several requests are listed. Defaults to `'dial-tiny-text'`. */
  progressClassName?: string;
  /** Consent access typography. Defaults to 'dial-small-text'. */
  consentAccessClassName?: string;
  /** Consent avatar initials typography. Defaults to 'dial-small-semi-text'. */
  consentAvatarClassName?: string;
  /** Consent button typography. Defaults to 'dial-small-semi-text'. */
  consentActionClassName?: string;
}
