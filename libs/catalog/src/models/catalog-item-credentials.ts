import type {
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../types/toolset-auth';

/** Credential status and management context for a catalog item's authentication. */
export interface CatalogItemCredentials {
  /** Authentication mechanism required by the item. */
  authenticationType: ToolsetAuthenticationType;
  /** Sign-in status of the current user's personal (`USER`-level) credentials. */
  userStatus?: CredentialStatus;
  /** Sign-in status of the organization-wide (`GLOBAL`-level) credentials. */
  globalStatus?: CredentialStatus;
  /** Whether the item is shared publicly (affects badge/action wording). Resolved by the app. */
  isPublic?: boolean;
  /** Whether the current user may manage both `USER` and `GLOBAL` credentials (admin on a public item). Resolved by the app. */
  isManageableByAdmin?: boolean;
  /** Whether the current user may re-register the item's dynamically registered OAuth client through "Repair". Resolved by the app. */
  isRepairable?: boolean;
  /** Name of the API key header, shown as a hint in the login form. Only set for `API_KEY` authentication. */
  apiKeyHeader?: string;
  /** Already-formatted relative time (e.g. `'3 weeks ago'`) since the personal API key was added. Only set for `API_KEY` authentication when `userStatus` is `SIGNED_IN`. Omit to hide the "Added …" caption. */
  userApiKeyAddedWhen?: string;
  /** Already-formatted relative time since the organization-wide API key was added. Only set for `API_KEY` authentication when `globalStatus` is `SIGNED_IN`. Omit to hide the "Added …" caption. */
  globalApiKeyAddedWhen?: string;
}
