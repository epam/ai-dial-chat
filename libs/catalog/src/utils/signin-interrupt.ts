import type {
  SigninInterruptDialogLabels,
  SigninInterruptDialogRow,
} from '../models/signin-interrupt-dialog';
import { ToolsetAuthenticationType } from '../types/toolset-auth';

/** Labels of `SigninInterruptDialog` with every English default applied. */
export type ResolvedSigninInterruptLabels =
  Required<SigninInterruptDialogLabels>;

const WHY_PREFIX =
  'The agent needs tools from this server to answer your request.';

/** Fills every label `SigninInterruptDialog` renders with its English default. */
export const resolveSigninInterruptLabels = (
  labels: SigninInterruptDialogLabels = {},
): ResolvedSigninInterruptLabels => ({
  consentTitle: (name) => `${name} wants access to your data`,
  multipleRequestsTitle: (count) => `${count} requests need your answer`,
  accessAll: 'Access to all your data in DIAL with your rights',
  accessReadOnly: 'Read only',
  accessAdminRights: 'Including administrator rights',
  originOwn: 'Your application',
  originPublished: 'Published application',
  originAdmin: 'From administrators',
  originShared: 'Shared application',
  allow: 'Allow',
  refuse: 'Decline',
  loadingLabel: (name) => `Loading access details for ${name}`,
  loadFailed: 'Could not load access details. Try again.',
  grantFailed: (name) =>
    `Could not allow access for ${name}. The request was refused.`,
  reportFailed: 'Could not confirm your answer. Try again.',
  statusAllowed: (name) => `Access allowed for ${name}.`,
  statusRefused: (name) => `Access refused for ${name}.`,
  statusExpired: (name) => `The request from ${name} expired.`,
  connectTitle: (name) => `Connect ${name}`,
  signInTitle: (name) => `Sign in to ${name}`,
  multipleTitle: (count) => `Connect ${count} toolsets`,
  apiKeyDescription: `${WHY_PREFIX} Enter your API key to continue.`,
  oauthDescription: (provider) =>
    provider
      ? `${WHY_PREFIX} Sign in with your ${provider} account to continue.`
      : `${WHY_PREFIX} Sign in to continue.`,
  multipleDescription: 'The agent needs these tools to answer your request.',
  progress: (done, total) => `${done} of ${total} done`,
  apiKeyBadge: 'API key',
  oauthBadge: (provider) => (provider ? `OAuth · ${provider}` : 'OAuth'),
  apiKeyLabel: 'API key',
  apiKeyPlaceholder: 'Enter API key',
  showApiKey: 'Show API key',
  hideApiKey: 'Hide API key',
  whatHappensNext: 'What happens next',
  oauthStepOpen: (provider) =>
    provider
      ? `A ${provider} sign-in window opens.`
      : 'A sign-in window opens.',
  oauthStepAllow: (name) => `You allow ${name} to use:`,
  oauthStepAllowAccount: (name) => `You allow ${name} to access your account.`,
  oauthStepReturn: 'The window closes and the agent continues.',
  waitingTitle: (provider) =>
    provider
      ? `Finish signing in in the ${provider} window`
      : 'Finish signing in in the opened window',
  waitingHint: 'This dialog updates by itself once you are signed in.',
  popupBlockedTitle: 'Your browser blocked the sign-in window',
  popupBlockedHint:
    'Allow pop-ups for this site in the address bar, then try again.',
  apiKeyPrivacy:
    "Saved encrypted for your account only — the agent's author never sees it. You can remove it later in toolset settings.",
  oauthPrivacy:
    "Your sign-in is kept for your account only — the agent's author never sees it. You can sign out later in toolset settings.",
  saveAndContinue: 'Save and continue',
  connect: 'Connect',
  signIn: 'Sign in',
  signInWith: (provider) => `Sign in with ${provider}`,
  processing: 'Signing in…',
  skip: 'Skip toolset',
  skipRow: 'Skip this toolset',
  skipRest: 'Skip the rest',
  retry: 'Retry',
  connected: 'Connected',
  skipped: 'Skipped',
  dialNativeHint:
    "Connect your account for offline access. An administrator must separately approve this application's access.",
  noCredentialsRequired: 'No credentials required',
  offlineUsageConsent: 'Allow offline use',
  offlineUsageConsentHint: 'Required for scheduled and background runs.',
  logInAll: 'Log in all',
  queueProgress: (name, position, total) =>
    `Signing in to ${name} (${position} of ${total})`,
  continueWith: (name) => `Continue with ${name}`,
  stopQueue: 'Stop',
  retryReport: 'Retry confirmation',
  ...labels,
});

/** Whether a request signs in through an OAuth window rather than a typed key. */
export const isOAuthSigninRow = (row: SigninInterruptDialogRow): boolean =>
  !row.requiresApiKey &&
  row.authenticationType === ToolsetAuthenticationType.OAuth;

/** Returns the heading of a dialog showing one request. */
export const getSigninRowTitle = (
  row: SigninInterruptDialogRow,
  labels: ResolvedSigninInterruptLabels,
): string =>
  isOAuthSigninRow(row)
    ? labels.signInTitle(row.displayName)
    : labels.connectTitle(row.displayName);

/** Returns the why-line of a dialog showing one request; `undefined` for a request that needs no credentials. */
export const getSigninRowDescription = (
  row: SigninInterruptDialogRow,
  labels: ResolvedSigninInterruptLabels,
): string | undefined => {
  if (row.requiresNoCredentials) return undefined;
  if (row.requiresApiKey) return labels.apiKeyDescription;
  return labels.oauthDescription(row.oauthProviderName);
};

/** Returns the auth-type badge of a request; `undefined` while its type is unknown or it needs no credentials. */
export const getSigninRowBadge = (
  row: SigninInterruptDialogRow,
  labels: ResolvedSigninInterruptLabels,
): string | undefined => {
  if (row.requiresApiKey) return labels.apiKeyBadge;
  if (isOAuthSigninRow(row)) return labels.oauthBadge(row.oauthProviderName);
  return undefined;
};

/**
 * Returns the label of a request's primary action: report retry, Retry after
 * an error, then the auth-specific action. `isCompact` picks the short
 * `Connect` used by listed API-key requests.
 */
export const getSigninPrimaryLabel = (
  row: SigninInterruptDialogRow,
  labels: ResolvedSigninInterruptLabels,
  isCompact: boolean,
  canRetryReport: boolean,
): string => {
  if (row.isReportRetry && canRetryReport) return labels.retryReport;
  if (row.errorMessage || row.isPopupBlocked) return labels.retry;
  if (row.requiresApiKey) {
    return isCompact ? labels.connect : labels.saveAndContinue;
  }
  return row.oauthProviderName
    ? labels.signInWith(row.oauthProviderName)
    : labels.signIn;
};

/** Whether a request's primary action is disabled. */
export const isSigninPrimaryDisabled = (
  row: SigninInterruptDialogRow,
  canRetryReport: boolean,
): boolean =>
  row.isProcessing ||
  row.isLoginDisabled === true ||
  (!(row.isReportRetry && canRetryReport) && !row.canSubmitLogin);

/** Whether a request's Skip action is disabled: something is in flight that cannot be stopped. */
export const isSigninSkipDisabled = (row: SigninInterruptDialogRow): boolean =>
  row.isProcessing && row.canStopLogin !== true;

/** Whether a request shows the OAuth waiting panel: its OAuth login, not a decline or a report retry, is in flight. */
export const isSigninWaitingForWindow = (
  row: SigninInterruptDialogRow,
): boolean =>
  row.isLoggingIn === true &&
  row.isProcessing &&
  isOAuthSigninRow(row) &&
  row.isReportRetry !== true;
