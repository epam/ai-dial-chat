import {
  validateDeploymentCreationFields,
  withStoredVersionRule,
  type DeploymentCreationFormValidationOptions,
  type DeploymentCreationFormValues,
} from '@epam/ai-dial-builder-form';
import { ToolsetAuthTypes, WithLogin } from '@epam/ai-dial-chat-hooks/oauth';
import {
  DEFAULT_TOOLSET_VERSION,
  ToolsetTransportType,
} from '../constants/toolsets';
import type {
  ToolsetAuthFormData,
  ToolsetFormData,
} from '../models/toolset-form';

const getDefaultAuthFormData = (): ToolsetAuthFormData => ({
  authenticationType: ToolsetAuthTypes.None,
  withLogin: WithLogin.WithoutLogin,
  isLoggedIn: false,
});

/** Returns the form state a brand-new toolset editor opens with: an empty name and the default version. */
export const getDefaultToolsetForm = (): ToolsetFormData => ({
  name: '',
  version: DEFAULT_TOOLSET_VERSION,
  iconUrl: '',
  description: '',
  topics: [],
  otherLocales: [],
  endpoint: '',
  protocol: ToolsetTransportType.Http,
  allowedTools: [],
  auth: getDefaultAuthFormData(),
});

/*
 * DIAL Core validates the stored endpoint's URI scheme and accepts only
 * http/https — anything else fails the save with "invalid URI scheme <x>".
 * The SSE transport is an ordinary http(s) endpoint selected through the
 * separate `transport` field, so a `sse://` URL is rejected here (as an
 * inline field error) instead of being forwarded for Core to refuse.
 */
const isValidEndpointUrlCandidate = (trimmed: string): boolean => {
  if (!/^https?:\/\//.test(trimmed)) return false;
  if (trimmed.endsWith('.') || trimmed.endsWith('//')) return false;
  try {
    return Boolean(new URL(trimmed));
  } catch {
    return false;
  }
};

/** Validates a toolset endpoint URL (http(s), parseable, no trailing `.`/`//`). */
export const isValidEndpointUrl = (value: string): boolean =>
  isValidEndpointUrlCandidate(value.trim());

/*
 * RFC 8707: an absolute URI without a fragment. Any scheme is allowed — DIAL
 * Core applies the same rule and sends the value on the token exchange as is.
 * The pattern and length cap match what the backend accepts, so a value the
 * editor lets through is never rejected on save.
 */
const OAUTH_RESOURCE_PATTERN = /^[A-Za-z][A-Za-z0-9+.-]*:[^\s#]+$/;
const OAUTH_RESOURCE_MAX_LENGTH = 2048;

/** Returns whether an OAuth resource indicator is blank or an absolute URI without whitespace or a fragment. */
export const isValidOAuthResource = (value?: string): boolean => {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return true;
  if (
    trimmed.length > OAUTH_RESOURCE_MAX_LENGTH ||
    !OAUTH_RESOURCE_PATTERN.test(trimmed)
  ) {
    return false;
  }
  try {
    return Boolean(new URL(trimmed));
  } catch {
    return false;
  }
};

const repairSingleSlashUrlScheme = (value: string): string =>
  value.replace(/^(https?):\/([^/])/, '$1://$2');

/**
 * Normalizes an endpoint URL as returned by the backend: repairs a
 * single-slash scheme (`https:/\/…`) and decodes percent-encoding when either
 * produces a valid URL; otherwise returns the trimmed value unchanged.
 */
export const normalizeReturnedEndpointUrl = (value?: string): string => {
  const trimmed = value?.trim() ?? '';
  if (!trimmed || isValidEndpointUrlCandidate(trimmed)) return trimmed;

  const candidates = [trimmed];
  try {
    const decoded = decodeURIComponent(trimmed);
    if (decoded !== trimmed) candidates.push(decoded);
  } catch {
    // Leave malformed percent-encoded values unchanged.
  }

  for (const candidate of candidates) {
    const repaired = repairSingleSlashUrlScheme(candidate);
    if (isValidEndpointUrlCandidate(repaired)) return repaired;
  }

  return trimmed;
};

/**
 * Returns whether the auth form state can be saved without surfacing
 * validation errors. `isEditMode` relaxes the OAuth `clientSecret`
 * requirement: the server never returns a previously saved secret (it's
 * redacted on every GET), and on update it preserves the stored secret when
 * the form submits none, so an existing OAuth-with-config toolset must stay
 * saveable without forcing the user to retype a secret they can't see.
 */
export const isToolsetAuthValid = (
  auth: ToolsetAuthFormData,
  isEditMode = false,
): boolean => {
  if (auth.isLoggedIn) return true;
  if (auth.authenticationType === ToolsetAuthTypes.ApiKey) {
    if (!auth.keyHeader?.trim()) return false;
    if (auth.withLogin === WithLogin.WithoutLogin) return true;
    return Boolean(auth.keyHeader?.trim() && auth.apiKey?.trim());
  }
  if (
    auth.authenticationType === ToolsetAuthTypes.OAuth &&
    auth.withLogin === WithLogin.WithConfig
  ) {
    return (
      Boolean(auth.clientId?.trim()) &&
      (isEditMode || Boolean(auth.clientSecret?.trim())) &&
      isValidEndpointUrl(auth.authorizationEndpoint ?? '') &&
      isValidEndpointUrl(auth.tokenEndpoint ?? '') &&
      isValidOAuthResource(auth.resource)
    );
  }
  return true;
};

/**
 * Returns whether the auth is API key with login enabled.
 * @param auth - auth state to inspect
 */
export const isApiKeyWithLogin = (auth: ToolsetAuthFormData): boolean =>
  auth.authenticationType === ToolsetAuthTypes.ApiKey &&
  auth.withLogin === WithLogin.WithLogin;

/**
 * Returns whether a save may go without an API key: an existing toolset last
 * saved as API key with login that is still API key with login. Log In and the
 * tool list keep requiring a key, so this is not part of `isToolsetAuthValid`.
 * @param auth - auth state of the form being saved
 * @param isEditMode - whether an existing toolset is being edited
 * @param savedAuth - auth the toolset was last saved with
 */
export const isApiKeyOptionalOnSave = (
  auth: ToolsetAuthFormData,
  isEditMode: boolean,
  savedAuth?: ToolsetAuthFormData,
): boolean =>
  isEditMode &&
  savedAuth != null &&
  isApiKeyWithLogin(savedAuth) &&
  isApiKeyWithLogin(auth);

/**
 * Same as `isToolsetAuthValid`, except that a save that does not need the API
 * key (see `isApiKeyOptionalOnSave`) is valid without one.
 * @param auth - auth state of the form being saved
 * @param isEditMode - whether an existing toolset is being edited
 * @param savedAuth - auth the toolset was last saved with
 */
const isToolsetAuthSaveValid = (
  auth: ToolsetAuthFormData,
  isEditMode: boolean,
  savedAuth?: ToolsetAuthFormData,
): boolean =>
  isToolsetAuthValid(auth, isEditMode) ||
  (isApiKeyOptionalOnSave(auth, isEditMode, savedAuth) &&
    Boolean(auth.keyHeader?.trim()));

/** Returns the metadata validation options of the editor for the given mode. */
export const getToolsetMetadataValidationOptions = (
  isEditMode: boolean,
): DeploymentCreationFormValidationOptions =>
  withStoredVersionRule({ validateVersionPattern: true }, isEditMode);

/**
 * Returns whether the editor form can be saved without surfacing validation errors.
 * @param form - editor form state
 * @param isEditMode - whether an existing toolset is being edited
 * @param savedAuth - auth the toolset was last saved with; when given, an API key is not required to save an unchanged API-key-with-login toolset
 */
export const isToolsetFormValid = (
  form: ToolsetFormData,
  isEditMode = false,
  savedAuth?: ToolsetAuthFormData,
): boolean =>
  Object.keys(
    validateDeploymentCreationFields(
      form,
      getToolsetMetadataValidationOptions(isEditMode),
    ),
  ).length === 0 &&
  isValidEndpointUrl(form.endpoint) &&
  isToolsetAuthSaveValid(form.auth, isEditMode, savedAuth);

const METADATA_KEYS = new Set<string>([
  'name',
  'description',
  'iconUrl',
  'version',
  'topics',
  'otherLocales',
]);

/** Returns the Metadata-section slice of a toolset form. */
export const pickToolsetMetadata = (
  form: ToolsetFormData,
): DeploymentCreationFormValues => ({
  name: form.name,
  description: form.description,
  iconUrl: form.iconUrl,
  version: form.version,
  topics: form.topics,
  otherLocales: form.otherLocales,
});

/** Splits a toolset form patch into its Metadata part and its Setup part. */
export const splitToolsetFormPatch = (
  patch: Partial<ToolsetFormData>,
): {
  metadata: Partial<DeploymentCreationFormValues>;
  setup: Partial<ToolsetFormData>;
} => {
  const metadata: Record<string, unknown> = {};
  const setup: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    (METADATA_KEYS.has(key) ? metadata : setup)[key] = value;
  }
  return {
    metadata: metadata as Partial<DeploymentCreationFormValues>,
    setup: setup as Partial<ToolsetFormData>,
  };
};
