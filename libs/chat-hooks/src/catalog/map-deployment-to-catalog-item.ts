import {
  CredentialStatus,
  ToolsetAuthenticationType,
  type CatalogItem,
  type CatalogItemCredentials,
} from '@epam/ai-dial-catalog';
import type {
  DeploymentItemDto,
  DialToolsetAuthSettingsDto,
  DialToolsetDto,
} from '@epam/ai-dial-chat-api-client';
import {
  CatalogEntityType,
  formatLastUsed,
  PUBLIC_BUCKET,
  type OrchestratorModelOption,
} from '@epam/ai-dial-chat-shared';
import { isPublicToolsetId } from '../oauth/toolset-id';
import { resolveLocalizedText } from '../shared/locale';
import { safeDecodeURIComponent } from '../shared/string-utils';
import { canRepairToolset } from './catalog-derivations';
import type { EntitySpecificDetails } from './entity-details';
import {
  type EntityDetailsLabels,
  mapEntityDetailsToCatalogDetails,
} from './map-entity-details-to-catalog';
import { isPublicCatalogEntityId } from './publish';

const AUTHENTICATION_TYPE_MAP: Record<
  DialToolsetAuthSettingsDto['authenticationType'],
  ToolsetAuthenticationType
> = {
  NONE: ToolsetAuthenticationType.None,
  API_KEY: ToolsetAuthenticationType.ApiKey,
  OAUTH: ToolsetAuthenticationType.OAuth,
};

const AUTH_STATUS_MAP: Record<string, CredentialStatus> = {
  SIGNED_IN: CredentialStatus.SignedIn,
  SIGNED_OUT: CredentialStatus.SignedOut,
  FAILED: CredentialStatus.Failed,
};

/**
 * Maps a toolset's auth settings (from a deployment listing row) into the
 * lib's credential-status shape, including both `USER` and `GLOBAL` sign-in
 * status, whether the toolset is public, and whether the current user (if an
 * admin) may manage both levels. Named apart from
 * `map-entity-details-to-catalog.ts`'s `mapToolsetCredentials` (a different
 * input shape, `ToolsetEntityDetails`) to avoid an ambiguous `export *`
 * collision between the two modules.
 *
 * For a non-admin on a public toolset that already has `GLOBAL` credentials
 * signed in, the lib's own `LoginWithMyCreds` CTA fires unconditionally off
 * `isPublic` alone, regardless of whether org-wide credentials already cover
 * everyone (`node_modules/@epam/ai-dial-catalog/dist/index.js`, the `ct`
 * helper). Global auth is sufficient to use the toolset — a personal login
 * is optional, not required — so this suppresses that CTA by reporting
 * `authenticationType: None`, which is the lib's own documented signal to
 * hide the credentials control entirely.
 */
export const mapDeploymentToolsetCredentials = (
  toolsetId: string,
  authSettings: DialToolsetAuthSettingsDto | undefined,
  isAdmin: boolean,
): CatalogItemCredentials | undefined => {
  if (authSettings == null) return undefined;

  const isPublic = isPublicToolsetId(toolsetId);
  const userStatus = authSettings.userLevelAuthStatus
    ? AUTH_STATUS_MAP[authSettings.userLevelAuthStatus]
    : undefined;
  const globalStatus = authSettings.globalAuthStatus
    ? AUTH_STATUS_MAP[authSettings.globalAuthStatus]
    : undefined;

  const isCoveredByGlobalAuth =
    !isAdmin &&
    isPublic &&
    userStatus !== CredentialStatus.SignedIn &&
    globalStatus === CredentialStatus.SignedIn;
  const authenticationType = isCoveredByGlobalAuth
    ? ToolsetAuthenticationType.None
    : AUTHENTICATION_TYPE_MAP[authSettings.authenticationType];

  return {
    authenticationType,
    userStatus,
    globalStatus,
    isPublic,
    isManageableByAdmin: isAdmin && isPublic,
    apiKeyHeader: authSettings.apiKeyHeader,
  };
};

const TYPE_MAP: Record<string, CatalogEntityType> = {
  model: CatalogEntityType.Model,
  toolset: CatalogEntityType.Toolset,
  application: CatalogEntityType.Agent,
};

const APPLICATIONS_PREFIX = 'applications/';
const TOOLSETS_PREFIX = 'toolsets/';

const stripPrefixSegments = (raw: string, prefix: string): string[] =>
  (raw.startsWith(prefix) ? raw.slice(prefix.length) : raw)
    .split('/')
    .filter(Boolean)
    .map(safeDecodeURIComponent);

/** Translated folder-path labels for the Personal/Shared/Public deployment groupings. */
export interface DeploymentFolderLabels {
  personal: string;
  shared: string;
  public: string;
}

/** Resolves a deployment's display folder, including organization applications without a folder path. */
export const resolveDeploymentFolder = (
  deployment: Pick<
    DeploymentItemDto,
    'isMy' | 'sharedWithMe' | 'applicationFolder'
  > &
    Partial<Pick<DeploymentItemDto, 'type'>>,
  labels: DeploymentFolderLabels,
): string[] => {
  const segments = stripPrefixSegments(
    deployment.applicationFolder ?? '',
    APPLICATIONS_PREFIX,
  );

  /* The first segment is the bucket; the rest are the user's own folders. */
  if (deployment.isMy) {
    return [labels.personal, ...segments.slice(1)];
  }

  if (deployment.sharedWithMe) {
    return [labels.shared, ...segments.slice(1)];
  }

  /* Configured applications with plain IDs have no applicationFolder. */
  if (
    segments.length === 0 &&
    deployment.type?.toLowerCase() === 'application'
  ) {
    return [labels.public];
  }

  if (segments[0]?.toLowerCase() === PUBLIC_BUCKET) {
    return [labels.public, ...segments.slice(1)];
  }

  return segments;
};

const resolveToolsetFolder = (
  toolset: DialToolsetDto,
  labels?: DeploymentFolderLabels,
): string[] => {
  const raw = toolset.toolset || toolset.id;
  if (toolset.isMy && labels != null) {
    const ownFolders = raw.startsWith(TOOLSETS_PREFIX)
      ? stripPrefixSegments(raw, TOOLSETS_PREFIX).slice(1, -1)
      : [];
    return [labels.personal, ...ownFolders];
  }

  if (!raw.startsWith(TOOLSETS_PREFIX)) {
    if (labels == null) return [];
    if (toolset.sharedWithMe) return [labels.shared];

    /* Configured toolsets use plain IDs rather than resource paths. */
    return raw.length > 0 && !raw.includes('/') ? [labels.public] : [];
  }

  const segments = stripPrefixSegments(raw, TOOLSETS_PREFIX).slice(0, -1);

  if (toolset.sharedWithMe && labels != null) {
    return [labels.shared, ...segments.slice(1)];
  }

  if (segments[0]?.toLowerCase() === PUBLIC_BUCKET && labels != null) {
    return [labels.public, ...segments.slice(1)];
  }

  return segments.slice(1);
};

/** Parameters for {@link mapDeploymentToCatalogItem}. */
export interface MapDeploymentToCatalogItemOptions {
  favoriteIds?: ReadonlySet<string>;
  entityDetails?: EntitySpecificDetails;
  /** Translated Overview labels for `entityDetails`. Unset fields fall back to the English defaults. */
  entityDetailsLabels?: Partial<EntityDetailsLabels>;
  folderLabels: DeploymentFolderLabels;
  editableSchemaIds?: string[];
  isCustomAppsEditable?: boolean;
  /** The viewer's active display locale, used to resolve `displayName`/`description`. */
  activeLocale: string;
  /** The fixed content language `displayName`/`description` fall back to when `activeLocale` has no entry. */
  primaryLocale: string;
  /** Resolves a deployment's raw `iconUrl` to a displayable URL. Host-owned. */
  resolveIconUrl: (iconUrl: string | undefined) => string | undefined;
  /** Whether MCP applications may be listed under the Toolsets tab. Defaults to `true`. */
  isToolsetTabEnabled?: boolean;
  /** The host's answer for an application stored in the `public` bucket: `true` makes it editable, on top of the owner and schema rules. The lib reads no flag, unit or URL, so the host resolves the right. Omitted, a public application is editable only as those rules say. */
  canEditPublicApplication?: (deployment: DeploymentItemDto) => boolean;
  /** This deployment's orchestrator model choices, extracted from its `/configuration` schema. Omitted or fewer than two entries means no "Use with" submenu. */
  orchestratorModelOptions?: OrchestratorModelOption[];
  /** The orchestrator model id currently picked for this deployment, when `orchestratorModelOptions` is non-empty. */
  selectedOrchestratorModelId?: string;
}

const CONVERSATION_INTERFACES = ['chat', 'custom_ui'];
const MCP_INTERFACE = 'mcp';

/*
 * An application is listed by what DIAL Core says it exposes: chat or custom-UI
 * under Agents, MCP under Toolsets, both under both. Models, deployments
 * without `interfaces` and applications matching none of these keep the
 * type-based tab (no membership).
 */
const resolveDeploymentCatalogTabs = (
  interfaces: string[] | undefined,
  normalizedType: string,
  isToolsetTabEnabled: boolean,
): CatalogEntityType[] | undefined => {
  if (normalizedType !== 'application' || interfaces == null) return undefined;

  const hasMcp = interfaces.includes(MCP_INTERFACE);
  const tabs: CatalogEntityType[] = [];
  if (interfaces.some((iface) => CONVERSATION_INTERFACES.includes(iface))) {
    tabs.push(CatalogEntityType.Agent);
  }
  if (hasMcp && isToolsetTabEnabled) {
    tabs.push(CatalogEntityType.Toolset);
  }
  if (tabs.length > 0) return tabs;
  // MCP-only with the Toolsets tab unavailable stays under Agents, as before.
  return hasMcp ? [CatalogEntityType.Agent] : undefined;
};

/**
 * Whether a deployment can be chatted with: it offers the `chat` interface or
 * declares no interfaces at all. Backs `CatalogItem.supportsChat`.
 * @param deployment - deployment to check
 */
export const supportsChatInterface = (
  deployment: Pick<DeploymentItemDto, 'interfaces'>,
): boolean =>
  deployment.interfaces == null || deployment.interfaces.includes('chat');

/** Maps a deployment listing row into the catalog UI's `CatalogItem` shape. */
export const mapDeploymentToCatalogItem = (
  deployment: DeploymentItemDto,
  {
    favoriteIds = new Set(),
    entityDetails,
    entityDetailsLabels,
    folderLabels,
    editableSchemaIds = [],
    isCustomAppsEditable = false,
    activeLocale,
    primaryLocale,
    resolveIconUrl,
    isToolsetTabEnabled = true,
    canEditPublicApplication,
    orchestratorModelOptions,
    selectedOrchestratorModelId,
  }: MapDeploymentToCatalogItemOptions,
): CatalogItem => {
  const name =
    resolveLocalizedText(deployment.displayName, activeLocale, primaryLocale) ||
    deployment.id;
  const normalizedType = (deployment.type ?? '').toLowerCase();
  const catalogTabs = resolveDeploymentCatalogTabs(
    deployment.interfaces,
    normalizedType,
    isToolsetTabEnabled,
  );

  const hasEditableSchema =
    (editableSchemaIds.length > 0 &&
      editableSchemaIds.includes(deployment.applicationTypeSchemaId ?? '')) ||
    (isCustomAppsEditable &&
      !deployment.applicationTypeSchemaId &&
      normalizedType === 'application');
  const hasOwnerRight = !!deployment.isMy || !!deployment.canEdit;
  const hasPublicRight =
    normalizedType === 'application' &&
    isPublicCatalogEntityId(deployment.id) &&
    canEditPublicApplication?.(deployment) === true;

  return {
    id: deployment.id,
    type: TYPE_MAP[normalizedType] ?? CatalogEntityType.Model,
    ...(catalogTabs != null && { catalogTabs }),
    name,
    description: resolveLocalizedText(
      deployment.description,
      activeLocale,
      primaryLocale,
    ),
    iconUrl: resolveIconUrl(deployment.iconUrl),
    version: deployment.displayVersion ?? '',
    lastUsed: formatLastUsed(deployment.updatedAt),
    updatedAt: deployment.updatedAt,
    createdAt: deployment.createdAt,
    isFeatured: deployment.isFeatured ?? false,
    isHidden: deployment.isHidden ?? false,
    topics: deployment.topics ?? [],
    provider: deployment.provider,
    isUserFavorite: favoriteIds.has(deployment.id),
    isStarred: favoriteIds.has(deployment.id),
    isMyApp: deployment.isMy ?? false,
    sharedWithMe: deployment.sharedWithMe ?? false,
    isEditable: hasEditableSchema && (hasOwnerRight || hasPublicRight),
    folder: resolveDeploymentFolder(deployment, folderLabels),
    details:
      entityDetails != null
        ? mapEntityDetailsToCatalogDetails(entityDetails, entityDetailsLabels)
        : undefined,
    supportsMcp: deployment.features?.mcp === true,
    supportsChat: supportsChatInterface(deployment),
    ...(orchestratorModelOptions != null && { orchestratorModelOptions }),
    ...(selectedOrchestratorModelId != null && { selectedOrchestratorModelId }),
  };
};

/** Parameters for {@link mapToolsetToCatalogItem}. */
export interface MapToolsetToCatalogItemOptions {
  favoriteIds?: ReadonlySet<string>;
  isAdmin?: boolean;
  folderLabels?: DeploymentFolderLabels;
  /** The viewer's active display locale, used to resolve `displayName`/`description`. */
  activeLocale: string;
  /** The fixed content language `displayName`/`description` fall back to when `activeLocale` has no entry. */
  primaryLocale: string;
  /** Resolves a toolset's raw `iconUrl` to a displayable URL. Host-owned. */
  resolveIconUrl: (iconUrl: string | undefined) => string | undefined;
  /** The host's answer for a toolset stored in the `public` bucket: `true` makes it editable, on top of `isMy` and `canEdit`. The lib reads no flag, unit or URL, so the host resolves the right. Omitted, a public toolset is editable only as `isMy` or `canEdit` say. */
  canEditPublicToolset?: (toolset: DialToolsetDto) => boolean;
}

/** Maps a toolset listing row into the catalog UI's `CatalogItem` shape. */
export const mapToolsetToCatalogItem = (
  toolset: DialToolsetDto,
  {
    favoriteIds = new Set(),
    isAdmin = false,
    folderLabels,
    activeLocale,
    primaryLocale,
    resolveIconUrl,
    canEditPublicToolset,
  }: MapToolsetToCatalogItemOptions,
): CatalogItem => {
  const name =
    resolveLocalizedText(toolset.displayName, activeLocale, primaryLocale) ||
    toolset.toolset ||
    toolset.reference ||
    toolset.id;
  const allowedTools = toolset.allowedTools ?? [];
  const credentials = mapDeploymentToolsetCredentials(
    toolset.id,
    toolset.authSettings,
    isAdmin,
  );
  const authSettings = toolset.authSettings;
  /*
   * Read off the raw auth type: `credentials` reports `None` for a public
   * toolset that org-wide credentials already cover for a non-admin.
   */
  const isRepairable =
    credentials != null &&
    authSettings != null &&
    canRepairToolset({
      authenticationType:
        AUTHENTICATION_TYPE_MAP[authSettings.authenticationType],
      isDynamicallyRegistered: authSettings.dynamicallyRegistered,
      isAdmin,
      isPublic: credentials.isPublic === true,
      canEditPublic: canEditPublicToolset?.(toolset) === true,
      isMy: toolset.isMy === true,
      hasSharedWriteAccess:
        toolset.sharedWithMe === true && toolset.canEdit === true,
      isSignedIn:
        credentials.userStatus === CredentialStatus.SignedIn ||
        credentials.globalStatus === CredentialStatus.SignedIn,
      isGlobalSignedIn: credentials.globalStatus === CredentialStatus.SignedIn,
    });

  return {
    id: toolset.id,
    type: CatalogEntityType.Toolset,
    name,
    description: resolveLocalizedText(
      toolset.description,
      activeLocale,
      primaryLocale,
    ),
    iconUrl: resolveIconUrl(toolset.iconUrl),
    version: toolset.displayVersion ?? '',
    lastUsed: formatLastUsed(toolset.updatedAt),
    updatedAt: toolset.updatedAt,
    createdAt: toolset.createdAt,
    isFeatured: false,
    isHidden: toolset.isHidden ?? false,
    topics: toolset.descriptionKeywords ?? [],
    isUserFavorite: favoriteIds.has(toolset.id),
    isStarred: favoriteIds.has(toolset.id),
    isMyApp: toolset.isMy ?? false,
    sharedWithMe: toolset.sharedWithMe ?? false,
    isEditable:
      !!(toolset.isMy || toolset.canEdit) ||
      (isPublicToolsetId(toolset.id) &&
        canEditPublicToolset?.(toolset) === true),
    folder: resolveToolsetFolder(toolset, folderLabels),
    credentials: isRepairable ? { ...credentials, isRepairable } : credentials,
    details:
      allowedTools.length > 0
        ? {
            tools: {
              tools: allowedTools.map((tool) => ({ name: tool })),
            },
          }
        : undefined,
  };
};
