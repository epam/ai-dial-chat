import { generateUUID } from '@epam/ai-dial-chat-shared';
import {
  buildToolsetAuthorizeUrl,
  getToolsetRedirectUri,
} from './authorize-url';
import type {
  ToolsetOAuthBatchCorrelation,
  ToolsetOAuthBatchStep,
  ToolsetOAuthInitiationResult,
  ToolsetOAuthSettings,
  ToolsetRedirectState,
} from './models';
import { writeToolsetRedirectState } from './redirect-state';
import {
  OAuthResourceKind,
  ToolsetCredentialsLevel,
  ToolsetOAuthCallbackQuery,
  ToolsetOAuthInitiationResultType,
} from './types';

/**
 * Writes the redirect state into the given popup's own `sessionStorage`
 * (while it is still same-origin `about:blank`) and navigates it to the
 * provider's authorization page. Writing into the popup's own storage
 * (rather than the opener's) is what makes the redirect state reliably
 * readable by the callback route once the provider redirects back into that
 * same popup — the two browsing contexts do not share a `sessionStorage`
 * partition.
 */
const writeRedirectStateAndNavigate = (
  popup: Window,
  url: string,
  state: string,
  toolsetId: string,
  credentialsLevel: ToolsetCredentialsLevel,
  redirectUri: string,
  resourceKind: OAuthResourceKind = OAuthResourceKind.Toolset,
  offlineUsageConsent?: boolean,
): ToolsetOAuthInitiationResult => {
  const redirectState: ToolsetRedirectState = {
    toolsetId,
    credentialsLevel,
    redirectUri,
    state,
    resourceKind,
    offlineUsageConsent,
  };
  writeToolsetRedirectState(popup.sessionStorage, redirectState);

  /*
   * The provider URL is external input. Sever the relationship while the
   * placeholder is still same-origin so the provider cannot navigate the
   * initiating tab through `window.opener` after the cross-origin navigation.
   */
  popup.opener = null;
  popup.location.href = url;

  return {
    type: ToolsetOAuthInitiationResultType.Started,
    popup,
    flowId: state,
  };
};

/**
 * Opens a same-origin, blank popup synchronously — call this as the very
 * first thing in a click (or click-derived) handler so the browser still
 * treats it as user-triggered, before doing any `await`. A caller that needs
 * to fetch the OAuth config first (it isn't known synchronously) opens the
 * popup with this, then calls `navigateToolsetOAuthPopup` once the config has
 * been fetched.
 */
export const openToolsetOAuthPopup = (): Window | null =>
  window.open('', '_blank');

/**
 * Builds the OAuth authorize URL for an already-open popup and navigates it,
 * closing the popup and returning `InvalidConfig` if the auth config can't
 * produce a valid authorize URL. `callbackPath` is the host's own callback
 * route — this module owns no application route.
 */
export const navigateToolsetOAuthPopup = (
  popup: Window,
  auth: ToolsetOAuthSettings,
  toolsetId: string,
  callbackPath: string,
  credentialsLevel: ToolsetCredentialsLevel = ToolsetCredentialsLevel.User,
  resourceKind: OAuthResourceKind = OAuthResourceKind.Toolset,
  offlineUsageConsent?: boolean,
): ToolsetOAuthInitiationResult => {
  const redirectUri = getToolsetRedirectUri(callbackPath);
  const state = generateUUID();
  const url = buildToolsetAuthorizeUrl(auth, redirectUri, state);
  if (!url) {
    popup.close();
    return { type: ToolsetOAuthInitiationResultType.InvalidConfig };
  }
  return writeRedirectStateAndNavigate(
    popup,
    url,
    state,
    toolsetId,
    credentialsLevel,
    redirectUri,
    resourceKind,
    offlineUsageConsent,
  );
};

/**
 * Builds the OAuth authorize URL, opens a same-origin popup synchronously (so
 * a blocked popup can be reliably detected), writes the redirect state into
 * *that popup's own* `sessionStorage` while it is still same-origin
 * `about:blank`, then navigates it to the provider's authorization page.
 * `auth` must already be known synchronously here, so the config is validated
 * *before* opening the popup — unlike `navigateToolsetOAuthPopup`, used when
 * the auth config can only be fetched asynchronously after the popup is
 * already open.
 */
export const initiateOAuthLogin = (
  auth: ToolsetOAuthSettings,
  toolsetId: string,
  callbackPath: string,
  credentialsLevel: ToolsetCredentialsLevel = ToolsetCredentialsLevel.User,
  offlineUsageConsent?: boolean,
): ToolsetOAuthInitiationResult => {
  const redirectUri = getToolsetRedirectUri(callbackPath);
  const state = generateUUID();
  const url = buildToolsetAuthorizeUrl(auth, redirectUri, state);
  if (!url) return { type: ToolsetOAuthInitiationResultType.InvalidConfig };

  const popup = openToolsetOAuthPopup();
  if (!popup) return { type: ToolsetOAuthInitiationResultType.Blocked };

  return writeRedirectStateAndNavigate(
    popup,
    url,
    state,
    toolsetId,
    credentialsLevel,
    redirectUri,
    OAuthResourceKind.Toolset,
    offlineUsageConsent,
  );
};

/** Returns the same-origin callback URL a bulk sign-in window waits on for its run's commands. */
export const getToolsetOAuthBatchWindowUrl = (
  callbackPath: string,
  runId: string,
  windowId: string,
): string => {
  const url = new URL(callbackPath, window.location.origin);
  url.searchParams.set(ToolsetOAuthCallbackQuery.BatchRun, runId);
  url.searchParams.set(ToolsetOAuthCallbackQuery.BatchWindow, windowId);
  return url.toString();
};

/**
 * Opens a bulk sign-in window synchronously — call it before any `await` in
 * the click handler — and points it at the waiting callback page. Returns
 * `null` when the browser blocks it. The window never keeps an opener: it
 * receives its commands over the run's channel, and a provider it later
 * navigates to must not reach the initiating tab.
 */
export const openToolsetOAuthBatchWindow = (
  callbackPath: string,
  runId: string,
  windowId: string,
): Window | null => {
  const popup = openToolsetOAuthPopup();
  if (!popup) return null;
  popup.opener = null;
  popup.location.href = getToolsetOAuthBatchWindowUrl(
    callbackPath,
    runId,
    windowId,
  );
  return popup;
};

/** Parameters for {@link buildToolsetOAuthBatchStep}. */
export interface BuildToolsetOAuthBatchStepParams {
  /** OAuth client settings of the target. */
  auth: ToolsetOAuthSettings;
  /** Resource id stored in the redirect state. */
  toolsetId: string;
  /** The host's OAuth callback route. */
  callbackPath: string;
  /** Credentials level the step signs in at. */
  credentialsLevel: ToolsetCredentialsLevel;
  /** Resource kind stored in the redirect state. Defaults to `Toolset`. */
  resourceKind?: OAuthResourceKind;
  /** Offline-use consent stored in the redirect state. */
  offlineUsageConsent?: boolean;
  /** Run, window and step the flow belongs to. */
  batch: ToolsetOAuthBatchCorrelation;
}

/**
 * Builds one bulk sign-in step in the initiating tab: a fresh OAuth `state`,
 * the provider authorize URL and the redirect state the window stores before
 * navigating. Returns `null` when the OAuth configuration cannot produce an
 * authorize URL.
 */
export const buildToolsetOAuthBatchStep = ({
  auth,
  toolsetId,
  callbackPath,
  credentialsLevel,
  resourceKind = OAuthResourceKind.Toolset,
  offlineUsageConsent,
  batch,
}: BuildToolsetOAuthBatchStepParams): ToolsetOAuthBatchStep | null => {
  const redirectUri = getToolsetRedirectUri(callbackPath);
  const state = generateUUID();
  const url = buildToolsetAuthorizeUrl(auth, redirectUri, state);
  if (!url) return null;
  return {
    flowId: state,
    url,
    redirectState: {
      toolsetId,
      credentialsLevel,
      redirectUri,
      state,
      resourceKind,
      offlineUsageConsent,
      batch,
    },
  };
};
