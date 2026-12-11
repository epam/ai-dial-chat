import { ToolsetAuthenticationType } from '@epam/ai-dial-catalog';
import type {
  DialToolsetDto,
  ToolsetBodyDto,
  ToolsetLoginBodyDto,
} from '@epam/ai-dial-chat-api-client';
import { ResponseError } from '@epam/ai-dial-chat-api-client';
import { ExternalServiceAuthType } from '@epam/ai-dial-chat-hooks/external-services';
import {
  getToolsetRedirectUri as resolveOAuthRedirectUri,
  resolveToolsetCredentialsLevel,
  selectToolsetAuthStatus,
  ToolsetAuthStatus,
  ToolsetAuthTypes,
  type ToolsetCredentialsLevel,
  type ToolsetOAuthBatchWindowState,
  ToolsetOAuthBatchWindowPhase,
  ToolsetOAuthFailureReason,
  WithLogin,
} from '@epam/ai-dial-chat-hooks/oauth';
import {
  composeLocalePayload,
  decomposeLocalizedFields,
} from '@epam/ai-dial-chat-hooks/utils';
import {
  DEFAULT_TOOLSET_VERSION,
  normalizeReturnedEndpointUrl,
  ToolsetTransportType,
} from '@epam/ai-dial-toolset-editor';
import type {
  ToolsetAuthFormData,
  ToolsetFormData,
} from '@epam/ai-dial-toolset-editor';
import { ToolsetSigninI18nKeys } from '../constants/translation-keys';
import { getToolset } from '../server-api/toolsets';
import { ROUTES } from '../types/routes';
import { PRIMARY_LOCALE, resolveLocalizedText } from './locale';

/** App-level wrapper binding the lib's callback-path parameter to this app's own route. */
export const getToolsetRedirectUri = (): string =>
  resolveOAuthRedirectUri(ROUTES.ToolsetSignIn);

const isSignedIn = (status?: string): boolean =>
  status === ToolsetAuthStatus.SignedIn;

/**
 * Maps a loaded toolset DTO's `authSettings` (snake_case) into auth form state.
 * @param authSettings - the toolset's stored auth settings
 * @param credentialsLevel - the level the editor logs in and out at for this toolset
 */
const authSettingsDtoToForm = (
  authSettings: DialToolsetDto['authSettings'],
  credentialsLevel: ToolsetCredentialsLevel,
): ToolsetAuthFormData => {
  const authenticationType =
    (authSettings?.authenticationType as ToolsetAuthTypes) ??
    ToolsetAuthTypes.None;
  /*
   * `isLoggedIn` reads the level the editor logs in at: `User` for a public
   * toolset, `Global` for a private one (`resolveToolsetCredentialsLevel`).
   * Reading either level would make a public toolset look logged in, and hide
   * the Log In button, for a user who never logged in themselves just because
   * an admin configured global auth.
   */
  const isLoggedIn = isSignedIn(
    selectToolsetAuthStatus(authSettings, credentialsLevel),
  );

  let withLogin = WithLogin.WithLogin;
  if (authenticationType === ToolsetAuthTypes.None) {
    withLogin = WithLogin.WithoutLogin;
  } else if (
    authenticationType === ToolsetAuthTypes.OAuth &&
    authSettings?.dynamicallyRegistered === false
  ) {
    /*
     * A public client id exists for both dynamically registered and manually
     * configured OAuth clients. Core's explicit registration flag is the
     * reliable way to restore the editor mode.
     */
    withLogin = WithLogin.WithConfig;
  }

  return {
    authenticationType,
    withLogin,
    isLoggedIn,
    keyHeader: authSettings?.apiKeyHeader ?? '',
    clientId: authSettings?.clientId ?? '',
    clientSecretHint: authSettings?.clientSecretHint,
    authorizationEndpoint: normalizeReturnedEndpointUrl(
      authSettings?.authorizationEndpoint,
    ),
    tokenEndpoint: normalizeReturnedEndpointUrl(authSettings?.tokenEndpoint),
    scopes: authSettings?.scopesSupported ?? [],
    codeChallenge: authSettings?.codeChallenge,
    codeChallengeMethod: authSettings?.codeChallengeMethod,
    resource: authSettings?.resource ?? '',
  };
};

/**
 * Maps a loaded toolset DTO (snake_case) into editor form state.
 * @param dto - the loaded toolset
 * @param toolsetId - the toolset's id, which decides the credentials level its login status is read at
 */
export const toolsetDtoToForm = (
  dto: DialToolsetDto,
  toolsetId: string,
): ToolsetFormData => ({
  name: resolveLocalizedText(dto.displayName, PRIMARY_LOCALE),
  version: dto.displayVersion ?? DEFAULT_TOOLSET_VERSION,
  iconUrl: dto.iconUrl ?? '',
  description: resolveLocalizedText(dto.description, PRIMARY_LOCALE),
  topics: dto.descriptionKeywords ?? [],
  otherLocales: decomposeLocalizedFields(
    dto.displayName,
    dto.description,
    PRIMARY_LOCALE,
  ),
  endpoint: normalizeReturnedEndpointUrl(dto.endpoint),
  protocol:
    (dto.transport as ToolsetTransportType) ?? ToolsetTransportType.Http,
  allowedTools: dto.allowedTools ?? [],
  reference: dto.reference,
  auth: authSettingsDtoToForm(
    dto.authSettings,
    resolveToolsetCredentialsLevel(toolsetId),
  ),
});

/**
 * Fetches a toolset by id and maps its stored `authSettings` into an auth
 * form-state patch, reusing `authSettingsDtoToForm`'s mapping directly rather
 * than building and discarding a full `ToolsetFormData`. Shared by the OAuth
 * `Cancelled`-result reconciliation and the dynamic-client-registration login
 * path, both of which need the server's current auth config rather than
 * stale pre-save form state.
 */
export const fetchToolsetAuthSettings = async (
  toolsetId: string,
): Promise<ToolsetAuthFormData> => {
  const dto = await getToolset(toolsetId);
  return authSettingsDtoToForm(
    dto.authSettings,
    resolveToolsetCredentialsLevel(toolsetId),
  );
};

/**
 * Builds the API-key login request sent after a save, at the level the toolset's id resolves to.
 * @param toolsetId - the saved toolset's id
 * @param auth - the form's auth state, carrying the typed key
 */
export const buildPostSaveLoginBody = (
  toolsetId: string,
  auth: ToolsetAuthFormData,
): ToolsetLoginBodyDto => ({
  url: toolsetId,
  credentialsLevel: resolveToolsetCredentialsLevel(
    toolsetId,
  ) as ToolsetLoginBodyDto['credentialsLevel'],
  authenticationType:
    ToolsetAuthTypes.ApiKey as ToolsetLoginBodyDto['authenticationType'],
  apiKey: auth.apiKey?.trim(),
});

/**
 * Maps editor form state into the create/update request body. `isUpdate`
 * decides how a blank OAuth resource is sent: as `''` on update, so DIAL Core
 * clears the stored value, and not at all on create, so Core may resolve one.
 */
export const formToToolsetBody = (
  form: ToolsetFormData,
  redirectUri?: string,
  isUpdate = false,
): ToolsetBodyDto => {
  const auth = form.auth;
  const authSettings: ToolsetBodyDto['authSettings'] = {
    authenticationType: auth.authenticationType,
  };
  if (auth.authenticationType === ToolsetAuthTypes.ApiKey) {
    authSettings.apiKeyHeader = auth.keyHeader?.trim() || undefined;
  } else if (auth.authenticationType === ToolsetAuthTypes.OAuth) {
    authSettings.clientId = auth.clientId?.trim() || undefined;
    authSettings.clientSecret = auth.clientSecret?.trim() || undefined;
    authSettings.authorizationEndpoint =
      normalizeReturnedEndpointUrl(auth.authorizationEndpoint) || undefined;
    authSettings.tokenEndpoint =
      normalizeReturnedEndpointUrl(auth.tokenEndpoint) || undefined;
    authSettings.redirectUri = redirectUri?.trim() || undefined;
    authSettings.scopesSupported =
      auth.scopes && auth.scopes.length > 0 ? auth.scopes : undefined;
    /*
     * DIAL Core accepts a resource only for a static client; a dynamically
     * registered one gets it from the server's metadata.
     */
    if (auth.withLogin === WithLogin.WithConfig) {
      const resource = auth.resource?.trim() ?? '';
      if (resource || isUpdate) authSettings.resource = resource;
    }
  }

  const locales = composeLocalePayload(form.otherLocales, PRIMARY_LOCALE);

  return {
    name: form.name.trim(),
    version: form.version.trim() || DEFAULT_TOOLSET_VERSION,
    description: form.description.trim() || undefined,
    iconUrl: form.iconUrl.trim() || undefined,
    topics: form.topics.length > 0 ? form.topics : undefined,
    endpoint: normalizeReturnedEndpointUrl(form.endpoint),
    transport: form.protocol,
    allowedTools: form.allowedTools.length > 0 ? form.allowedTools : undefined,
    reference: form.reference,
    authSettings,
    locales,
    primaryLocale: locales ? PRIMARY_LOCALE : undefined,
  };
};

/**
 * Extracts the reason chat-api forwarded from DIAL Core (e.g. "The specified
 * endpoint '...' is invalid or unreachable") out of a failed create/update
 * call, so the editor can show it instead of a generic "failed to save"
 * message. Returns `undefined` for anything that isn't an API error response
 * with a readable `message`, so the caller can fall back to a generic one.
 */
export const extractToolsetApiErrorMessage = async (
  error: unknown,
): Promise<string | undefined> => {
  if (!(error instanceof ResponseError)) return undefined;

  try {
    const body: unknown = await error.response.json();
    if (body == null || typeof body !== 'object') return undefined;

    const { message } = body as { message?: unknown };
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) {
      const strings = message.filter(
        (item): item is string => typeof item === 'string',
      );
      return strings.length > 0 ? strings.join(', ') : undefined;
    }
    return undefined;
  } catch {
    return undefined;
  }
};

/*
 * Message the OAuth callback popup shows for each failure reason the
 * completion hook reports. A missing redirect state and a state mismatch read
 * the same to the user: the request this popup was opened for cannot be
 * trusted any more, so sign-in has to start over from the opener.
 */
const TOOLSET_OAUTH_FAILURE_MESSAGE_KEYS: Record<
  ToolsetOAuthFailureReason,
  ToolsetSigninI18nKeys
> = {
  [ToolsetOAuthFailureReason.MissingCode]:
    ToolsetSigninI18nKeys.CallbackMissingCode,
  [ToolsetOAuthFailureReason.MissingRedirectState]:
    ToolsetSigninI18nKeys.CallbackRequestUnverified,
  [ToolsetOAuthFailureReason.StateMismatch]:
    ToolsetSigninI18nKeys.CallbackRequestUnverified,
  [ToolsetOAuthFailureReason.LoginRequestFailed]:
    ToolsetSigninI18nKeys.ErrorLoginFailed,
};

/** Translation key for the message the OAuth callback popup shows on failure. */
export const getToolsetOAuthFailureMessageKey = (
  reason: ToolsetOAuthFailureReason,
): ToolsetSigninI18nKeys => TOOLSET_OAUTH_FAILURE_MESSAGE_KEYS[reason];

/** Translation key for what a bulk sign-in window shows while it waits or after it went idle. */
export const getToolsetOAuthBatchWindowMessageKey = (
  batchWindow: ToolsetOAuthBatchWindowState,
): ToolsetSigninI18nKeys => {
  if (batchWindow.phase === ToolsetOAuthBatchWindowPhase.Idle) {
    return ToolsetSigninI18nKeys.CallbackQueueIdle;
  }
  return batchWindow.progress
    ? ToolsetSigninI18nKeys.CallbackQueueProgress
    : ToolsetSigninI18nKeys.CallbackQueueWaiting;
};

/**
 * Maps a sign-in request's authentication type to the dialog's: a DIAL-native
 * service connects through a provider window, like OAuth; `undefined` while
 * the type is unknown.
 */
export const toSigninDialogAuthType = (
  authenticationType: ExternalServiceAuthType | undefined,
): ToolsetAuthenticationType | undefined => {
  switch (authenticationType) {
    case ExternalServiceAuthType.ApiKey:
      return ToolsetAuthenticationType.ApiKey;
    case ExternalServiceAuthType.OAuth:
    case ExternalServiceAuthType.DialNative:
      return ToolsetAuthenticationType.OAuth;
    case ExternalServiceAuthType.None:
      return ToolsetAuthenticationType.None;
    default:
      return undefined;
  }
};
