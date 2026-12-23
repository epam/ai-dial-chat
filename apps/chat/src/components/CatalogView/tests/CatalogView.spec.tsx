import type { CatalogItem } from '@epam/ai-dial-catalog';
import {
  CatalogSortKey,
  CredentialsBadgeState,
  getCredentialsBadgeState,
  getCredentialsUiState,
  CatalogFolderRootKind,
} from '@epam/ai-dial-catalog';
import {
  CatalogCreationType,
  type CatalogCreationPermissionsDto,
  CelebrationDeliveryMode,
} from '@epam/ai-dial-chat-api-client';
import { FavoriteEntityType } from '@epam/ai-dial-chat-hooks/catalog';
import { SpendingLimitsMode } from '@epam/ai-dial-chat-hooks/usage-limits';
import { OrgUnitFolderGuardPurpose } from '@epam/ai-dial-chat-hooks/utils';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { DropdownItem } from '@epam/ai-dial-ui-kit';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogI18nKeys } from '../../../constants/translation-keys';
import { DEFAULT_ENABLED_UI_FEATURES } from '../../../constants/ui-features';
import {
  useAppConfig,
  usePublishAccessRulesEnabled,
} from '../../../context/AppConfigContext';
import { useUser } from '../../../context/auth/UserContext';
import { useDeployments } from '../../../context/DeploymentsContext';
import { useFavoriteApplications } from '../../../context/FavoriteApplicationsContext';
import { useNotification } from '../../../context/NotificationContext';
import { usePrompts } from '../../../context/PromptsContext';
import { useSkills } from '../../../context/SkillsContext';
import { createNotificationContextValue } from '../../../context/tests/notification-context-mock';
import { useOrgUnitFolderGuards } from '../../../hooks/publish/useOrgUnitFolderGuards';
import { usePublishFolders } from '../../../hooks/publish/usePublishFolders';
import { useCatalogActiveTabPreference } from '../../../hooks/useCatalogActiveTabPreference/useCatalogActiveTabPreference';
import { useCatalogSortFilterPreference } from '../../../hooks/useCatalogSortFilterPreference/useCatalogSortFilterPreference';
import { useUiFeature } from '../../../hooks/useUiFeature';
import { getDeploymentLimits } from '../../../server-api/deployment-limits';
import { deletePrompt } from '../../../server-api/prompts.api';
import { getCatalogUnpublishAccess } from '../../../server-api/publish.api';
import { deleteSkill } from '../../../server-api/skills.api';
import { AuthStatus } from '../../../types/auth-status';
import { UserConfigStatus } from '../../../types/user-config-status';
import { isProjectDeployment } from '../../../utils/deployments';
import CatalogView from '../CatalogView';

const mockNavigate = vi.fn();
const mockSetSearchParams = vi.fn();
let mockSearchParams = new URLSearchParams();

const capturedPublishProps: {
  current: {
    onPublish?: (
      item: CatalogItem,
      folderPath: string[],
      author: string,
    ) => Promise<void>;
    onPublishSuccess?: (item: CatalogItem, folderPath: string[]) => void;
    getPublishHistory?: (item: CatalogItem) => Promise<unknown[]>;
    isPublishVisible?: (item: CatalogItem) => boolean;
    resolvePublishDependenciesLabels?: (item: CatalogItem) => {
      title?: string;
      appearance?: string;
    };
    onUnpublish?: (item: CatalogItem, folderPath: string[]) => Promise<void>;
    isUnpublishVisible?: (item: CatalogItem) => boolean;
    publishVersionHistory?: unknown;
    onPublishOpenChange?: (isOpen: boolean, item: CatalogItem) => void;
    ruleSourceOptions?: string[];
    onFetchExistingRules?: (folderPath: string[]) => Promise<unknown[]>;
    publishExpandedPaths?: Set<string>;
    onPublishExpandedPathsChange?: (paths: Set<string>) => void;
    publishLoadingPaths?: Set<string>;
    getPublishDisabledReason?: (destination: {
      rootKey: string;
      path: string[];
    }) => string | undefined;
    isShareVisible?: (item: CatalogItem) => boolean;
    sortKey?: string;
    onSortChange?: (key: string) => void;
    filterTopics?: Set<string>;
    onFilterTopicsChange?: (topics: Set<string>) => void;
    folderRoots?: { kind: string; label: string }[];
    folderSelection?: { root?: string; path: string[] };
    onFolderSelectionChange?: (selection: {
      root?: string;
      path: string[];
    }) => void;
    titles?: { browseTitle?: string; folders?: Record<string, string> };
    activeTab?: string;
    onActiveTabChange?: (tabId: string) => void;
  } | null;
} = { current: null };

const capturedContentFileProps: {
  current: {
    onLoadContentFile?: (fileId: string) => Promise<string | undefined>;
    renderContentFilePreview?: (fileId: string, fileName: string) => ReactNode;
  } | null;
} = { current: null };

vi.mock('react-router', () => ({
  Link: ({ to, children }: { to: string; children?: ReactNode }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => mockNavigate,
  useSearchParams: () => [mockSearchParams, mockSetSearchParams],
}));

vi.mock('../../../server-api/publish.api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  publishCatalogEntity: vi.fn(),
  unpublishCatalogEntity: vi.fn(),
  getCatalogPublishHistory: vi.fn().mockResolvedValue([]),
  getCatalogUnpublishAccess: vi.fn(),
}));

vi.mock('@epam/ai-dial-catalog', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  Catalog: ({
    createOptions,
    createMenuByTab,
    hideCreateButton,
    items,
    favorites,
    isLoading,
    isFavoritesLoading,
    isSkeletonDelayed,
    onToggleFavorite,
    onUseInChat,
    onCardClick,
    isPrimaryActionVisible,
    onEdit,
    onDownload,
    isDownloadVisible,
    onDelete,
    onUnshare,
    isUnshareVisible,
    onRevokeShare,
    onFetchRecipientsCount,
    isRevokeShareVisible,
    onFetchDetails,
    onLoadContentFile,
    renderContentFilePreview,
    onLogin,
    onLogout,
    initialDetailsItemId,
    publishFolderItems,
    publishExpandedPaths,
    onPublishExpandedPathsChange,
    publishLoadingPaths,
    getPublishDisabledReason,
    onCreatePublishFolder,
    onPublish,
    onPublishSuccess,
    getPublishHistory,
    isPublishVisible,
    resolvePublishDependenciesLabels,
    onUnpublish,
    isUnpublishVisible,
    publishVersionHistory,
    onPublishOpenChange,
    ruleSourceOptions,
    onFetchExistingRules,
    publishLabels,
    detailsTexts,
    detailsLimitsFooterNote,
    isShareVisible,
    sortKey,
    onSortChange,
    filterTopics,
    onFilterTopicsChange,
    folderRoots,
    folderSelection,
    onFolderSelectionChange,
    titles,
    activeTab,
    onActiveTabChange,
    isFullWidth,
  }: {
    isFullWidth?: boolean;
    createOptions?: DropdownItem[];
    createMenuByTab?: Partial<
      Record<string, { options: DropdownItem[]; search?: unknown }>
    >;
    hideCreateButton?: boolean;
    items?: CatalogItem[];
    favorites?: CatalogItem[];
    isLoading?: boolean;
    isFavoritesLoading?: boolean;
    isSkeletonDelayed?: boolean;
    onToggleFavorite?: (id: string, isFavorite: boolean) => void;
    onUseInChat?: (item: CatalogItem) => void;
    onCardClick?: (item: CatalogItem) => void;
    isPrimaryActionVisible?: (item: CatalogItem) => boolean;
    onEdit?: (item: CatalogItem) => void;
    onDownload?: (item: CatalogItem) => Promise<void>;
    isDownloadVisible?: (item: CatalogItem) => boolean;
    onDelete?: (item: CatalogItem) => Promise<void>;
    onUnshare?: (item: CatalogItem) => Promise<void>;
    isUnshareVisible?: (item: CatalogItem) => boolean;
    onRevokeShare?: (item: CatalogItem) => Promise<void>;
    onFetchRecipientsCount?: (item: CatalogItem) => Promise<number | undefined>;
    isRevokeShareVisible?: (item: CatalogItem) => boolean;
    onFetchDetails?: (item: CatalogItem) => Promise<unknown>;
    onLoadContentFile?: (fileId: string) => Promise<string | undefined>;
    renderContentFilePreview?: (fileId: string, fileName: string) => ReactNode;
    onLogin?: (
      item: CatalogItem,
      params: { level: string; apiKey?: string },
    ) => Promise<void>;
    onLogout?: (item: CatalogItem, params: { level: string }) => Promise<void>;
    initialDetailsItemId?: string;
    publishFolderItems?: { path: string[]; name: string }[];
    publishExpandedPaths?: Set<string>;
    onPublishExpandedPathsChange?: (paths: Set<string>) => void;
    publishLoadingPaths?: Set<string>;
    getPublishDisabledReason?: (destination: {
      rootKey: string;
      path: string[];
    }) => string | undefined;
    onCreatePublishFolder?: (parentPath: string[], name: string) => void;
    onPublish?: (
      item: CatalogItem,
      folderPath: string[],
      author: string,
    ) => Promise<void>;
    onPublishSuccess?: (item: CatalogItem, folderPath: string[]) => void;
    getPublishHistory?: (item: CatalogItem) => Promise<unknown[]>;
    isPublishVisible?: (item: CatalogItem) => boolean;
    resolvePublishDependenciesLabels?: (item: CatalogItem) => {
      title?: string;
      appearance?: string;
    };
    onUnpublish?: (item: CatalogItem, folderPath: string[]) => Promise<void>;
    isUnpublishVisible?: (item: CatalogItem) => boolean;
    publishVersionHistory?: unknown;
    onPublishOpenChange?: (isOpen: boolean, item: CatalogItem) => void;
    ruleSourceOptions?: string[];
    onFetchExistingRules?: (folderPath: string[]) => Promise<unknown[]>;
    detailsTexts?: {
      apiKeyHeaderHint?: (header: string) => string;
      detailsLoadingAriaLabel?: string;
    };
    detailsLimitsFooterNote?: ReactNode;
    publishLabels?: {
      credentialsLabel?: string;
      credentialsHint?: string;
    };
    isShareVisible?: (item: CatalogItem) => boolean;
    sortKey?: string;
    onSortChange?: (key: string) => void;
    filterTopics?: Set<string>;
    onFilterTopicsChange?: (topics: Set<string>) => void;
    folderRoots?: { kind: string; label: string }[];
    folderSelection?: { root?: string; path: string[] };
    onFolderSelectionChange?: (selection: {
      root?: string;
      path: string[];
    }) => void;
    titles?: {
      browseTitle?: string;
      loadingLabel?: string;
      folders?: Record<string, string>;
    };
    activeTab?: string;
    onActiveTabChange?: (tabId: string) => void;
  }) => {
    const [fetchResult, setFetchResult] = useState<string>('');
    const [recipientsCount, setRecipientsCount] = useState<string>('');
    capturedPublishProps.current = {
      onPublish,
      onPublishSuccess,
      getPublishHistory,
      isPublishVisible,
      resolvePublishDependenciesLabels,
      onUnpublish,
      isUnpublishVisible,
      publishVersionHistory,
      onPublishOpenChange,
      ruleSourceOptions,
      onFetchExistingRules,
      publishExpandedPaths,
      onPublishExpandedPathsChange,
      publishLoadingPaths,
      getPublishDisabledReason,
      isShareVisible,
      sortKey,
      onSortChange,
      filterTopics,
      onFilterTopicsChange,
      folderRoots,
      folderSelection,
      onFolderSelectionChange,
      titles,
      activeTab,
      onActiveTabChange,
    };
    capturedContentFileProps.current = {
      onLoadContentFile,
      renderContentFilePreview,
    };

    return (
      <div>
        <output aria-label="Catalog item ids">
          {(items ?? []).map((item) => `${item.id}:${item.type}`).join(',')}
        </output>
        <output aria-label="Catalog item tabs">
          {(items ?? [])
            .map((item) => `${item.id}:${(item.catalogTabs ?? []).join('+')}`)
            .join(',')}
        </output>
        <output aria-label="Results loading">
          {String(Boolean(isLoading))}
        </output>
        <output aria-label="Favorites loading">
          {String(Boolean(isFavoritesLoading))}
        </output>
        <output aria-label="Skeleton delayed">
          {String(isSkeletonDelayed ?? true)}
        </output>
        <output aria-label="Loading announcement">
          {titles?.loadingLabel ?? ''}
        </output>
        <output aria-label="Details loading announcement">
          {detailsTexts?.detailsLoadingAriaLabel ?? ''}
        </output>
        <output aria-label="Is full width">
          {String(Boolean(isFullWidth))}
        </output>
        <output aria-label="Active tab">{activeTab ?? ''}</output>
        <output aria-label="Create button hidden">
          {String(Boolean(hideCreateButton))}
        </output>
        <output aria-label="Create menu by tab">
          {Object.entries(createMenuByTab ?? {})
            .map(
              ([tab, menu]) =>
                `${tab}=${(menu?.options ?? []).map((option) => option.key).join('+')}`,
            )
            .join(',')}
        </output>
        <output aria-label="API key header hint">
          {detailsTexts?.apiKeyHeaderHint?.('X-Api-Key') ?? ''}
        </output>
        <output aria-label="Limits footer note">
          {detailsLimitsFooterNote}
        </output>
        <output aria-label="Publish credentials label">
          {publishLabels?.credentialsLabel ?? ''}
        </output>
        <output aria-label="Publish credentials hint">
          {publishLabels?.credentialsHint ?? ''}
        </output>
        <button type="button" onClick={() => onActiveTabChange?.('PROMPT')}>
          switch to Prompts tab
        </button>
        {(items ?? []).map((item) => (
          <output
            key={`credentials-badge-${item.id}`}
            aria-label={`credentials badge ${item.id}`}
          >
            {item.credentials != null &&
            getCredentialsBadgeState(item.credentials) ===
              CredentialsBadgeState.LoggedOut
              ? 'LOGGED OUT'
              : ''}
          </output>
        ))}
        {(items ?? []).map((item) => (
          <output
            key={`credentials-action-${item.id}`}
            aria-label={`credentials action ${item.id}`}
          >
            {item.credentials != null
              ? getCredentialsUiState(item.credentials)
              : ''}
          </output>
        ))}
        <output aria-label="Initial details item id">
          {initialDetailsItemId ?? ''}
        </output>
        <output aria-label="Favorite item ids">
          {(favorites ?? []).map((item) => item.id).join(',')}
        </output>
        {(items ?? []).map((item) => (
          <button
            key={`favorite-${item.id}`}
            type="button"
            onClick={() => onToggleFavorite?.(item.id, true)}
          >
            favorite {item.id}
          </button>
        ))}
        {(items ?? [])
          .filter((item) => isPrimaryActionVisible?.(item) ?? true)
          .map((item) => (
            <button
              key={`use-in-chat-${item.id}`}
              type="button"
              onClick={() => onUseInChat?.(item)}
            >
              use in chat {item.id}
            </button>
          ))}
        {(items ?? []).map((item) => (
          <button
            key={`card-select-${item.id}`}
            type="button"
            onClick={() => onCardClick?.(item)}
          >
            card select {item.id}
          </button>
        ))}
        {(items ?? [])
          .filter((item) => item.isEditable)
          .map((item) => (
            <button
              key={`edit-${item.id}`}
              type="button"
              onClick={() => onEdit?.(item)}
            >
              edit {item.id}
            </button>
          ))}
        {(items ?? [])
          .filter((item) => isDownloadVisible?.(item) ?? true)
          .map((item) => (
            <button
              key={`download-${item.id}`}
              type="button"
              onClick={() => onDownload?.(item)}
            >
              download {item.id}
            </button>
          ))}
        {(items ?? []).map((item) => (
          <button
            key={`delete-${item.id}`}
            type="button"
            onClick={async () => {
              try {
                await onDelete?.(item);
              } catch {
                /*
                 * Swallowed here the same way the real details panel's
                 * confirmation step catches a rejected onDelete.
                 */
              }
            }}
          >
            delete {item.id}
          </button>
        ))}
        {(items ?? [])
          .filter((item) => isUnshareVisible?.(item) ?? true)
          .map((item) => (
            <button
              key={`unshare-${item.id}`}
              type="button"
              onClick={async () => {
                try {
                  await onUnshare?.(item);
                } catch {
                  /*
                   * Swallowed here the same way the real DetailsPanel's
                   * confirmation popup catches a rejected onUnshare.
                   */
                }
              }}
            >
              unshare {item.id}
            </button>
          ))}
        {(items ?? [])
          .filter((item) => isRevokeShareVisible?.(item) ?? true)
          .map((item) => (
            <button
              key={`revoke-share-${item.id}`}
              type="button"
              onClick={async () => {
                try {
                  await onRevokeShare?.(item);
                } catch {
                  /*
                   * Swallowed here the same way the real DetailsPanel's
                   * confirmation step catches a rejected onRevokeShare.
                   */
                }
              }}
            >
              revoke {item.id}
            </button>
          ))}
        {/* Stands in for the real Header's Manage-menu open, which is what
         * triggers the recipient-count lookup. */}
        {(items ?? []).map((item) => (
          <button
            key={`recipients-count-${item.id}`}
            type="button"
            onClick={async () => {
              try {
                const count = await onFetchRecipientsCount?.(item);
                setRecipientsCount(String(count));
              } catch {
                /* The real Header treats a rejection as "count unknown". */
                setRecipientsCount('unknown');
              }
            }}
          >
            recipients count {item.id}
          </button>
        ))}
        <output aria-label="Recipients count result">{recipientsCount}</output>
        {(items ?? []).map((item) => (
          <button
            key={`fetch-details-${item.id}`}
            type="button"
            onClick={async () => {
              const result = await onFetchDetails?.(item);
              setFetchResult(JSON.stringify(result ?? null));
            }}
          >
            fetch details {item.id}
          </button>
        ))}
        <output aria-label="Fetch details result">{fetchResult}</output>
        {(items ?? []).map((item) => (
          <button
            key={`login-user-${item.id}`}
            type="button"
            onClick={() => onLogin?.(item, { level: 'USER', apiKey: 'k' })}
          >
            login user {item.id}
          </button>
        ))}
        {(items ?? []).map((item) => (
          <button
            key={`login-global-${item.id}`}
            type="button"
            onClick={() => onLogin?.(item, { level: 'GLOBAL', apiKey: 'k' })}
          >
            login global {item.id}
          </button>
        ))}
        {(items ?? []).map((item) => (
          <button
            key={`logout-user-${item.id}`}
            type="button"
            onClick={() => onLogout?.(item, { level: 'USER' })}
          >
            logout user {item.id}
          </button>
        ))}
        {(items ?? []).map((item) => (
          <button
            key={`logout-global-${item.id}`}
            type="button"
            onClick={() => onLogout?.(item, { level: 'GLOBAL' })}
          >
            logout global {item.id}
          </button>
        ))}
        {(createOptions ?? []).flatMap((option) => [
          <button
            key={option.key}
            type="button"
            onClick={(domEvent) =>
              option.onClick?.({ key: option.key, domEvent })
            }
          >
            {option.label}
          </button>,
          // eslint-disable-next-line testing-library/no-node-access -- `option.children` is a DropdownItem field, not a DOM node
          ...(option.children ?? []).map((child) => (
            <button
              key={child.key}
              type="button"
              onClick={(domEvent) =>
                child.onClick?.({ key: child.key, domEvent })
              }
            >
              {child.label}
            </button>
          )),
        ])}
        <output aria-label="Publish folder names">
          {(publishFolderItems ?? []).map((folder) => folder.name).join(',')}
        </output>
        <button
          type="button"
          onClick={() => onCreatePublishFolder?.(['Organization'], 'New')}
        >
          create publish folder
        </button>
      </div>
    );
  },
}));

vi.mock('../../../context/auth/UserContext', () => ({
  useUser: vi.fn(),
}));

vi.mock('../../../server-api/publish-rules.api', () => ({
  getPublishRules: vi.fn().mockResolvedValue([]),
}));

vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);

vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: vi.fn(),
}));

vi.mock('../../../server-api/deployments', () => ({
  getDeploymentDetails: vi.fn(),
}));

vi.mock('../../../server-api/deployment-limits', () => ({
  getDeploymentLimits: vi.fn(),
}));

vi.mock('../../../server-api/toolsets', () => ({
  getToolset: vi.fn(),
  loginToolset: vi.fn(),
  logoutToolset: vi.fn(),
  repairToolset: vi.fn(),
  deleteToolset: vi.fn(),
}));

vi.mock('../../../server-api/applications', () => ({
  deleteApplication: vi.fn(),
}));

vi.mock('../../../server-api/share.api', () => ({
  discardSharedCatalogItem: vi.fn(),
  revokeSharedAccess: vi.fn(),
  getShareRecipientsCount: vi.fn(),
}));

vi.mock('../../../context/PromptsContext', () => ({
  usePrompts: vi.fn(),
}));

vi.mock('../../../server-api/prompts.api', () => ({
  getPrompt: vi.fn(),
  getPublicPrompt: vi.fn(),
  deletePrompt: vi.fn(),
}));

vi.mock('../../../context/SkillsContext', () => ({
  useSkills: vi.fn(),
}));

vi.mock('../../../server-api/skills.api', () => ({
  downloadSkill: vi.fn(),
  downloadSkillFile: vi.fn(),
  listSkillFiles: vi.fn(),
  getSkillMetadata: vi.fn(),
  deleteSkill: vi.fn(),
}));

/* Only the download trigger is stubbed; the mappers still need the real helpers. */
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  triggerBlobDownload: vi.fn(),
}));

vi.mock('../../../context/NotificationContext', () => ({
  useNotification: vi.fn(),
}));

vi.mock('../../../context/FavoriteApplicationsContext', () => ({
  useFavoriteApplications: vi.fn(),
}));
vi.mock('../../../hooks/useUiFeature', async () => {
  const { DEFAULT_ENABLED_UI_FEATURES } =
    await import('../../../constants/ui-features');
  return {
    useUiFeature: vi.fn(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (feature: any) => DEFAULT_ENABLED_UI_FEATURES.has(feature),
    ),
  };
});

vi.mock(
  '../../../hooks/useFavoriteApplications/useFavoriteApplications',
  () => ({
    FavoriteEntityType: {
      Deployment: 'deployment',
      Toolset: 'toolset',
    },
    default: vi.fn(),
  }),
);

/* The real hook returns nothing for the empty id the catalog passes while no publish panel is open. */
vi.mock('../../../hooks/publish/useResourceVersionHistory', () => ({
  useResourceVersionHistory: vi.fn((resourceId: string) =>
    resourceId === '' ? undefined : { rows: [], resourceId },
  ),
}));
const mockCanEditUnitEntity = vi.fn((_url: string, _type: string) => false);
vi.mock('../../../hooks/useCanEditUnitEntity', () => ({
  useCanEditUnitEntity: () => ({
    canEdit: mockCanEditUnitEntity,
    isEnabled: true,
    refresh: vi.fn(),
  }),
}));
vi.mock('../../../context/OrgUnitsContext', () => ({
  useOrgUnitsContext: vi.fn(() => ({})),
}));
vi.mock('../../../hooks/publish/useOrgUnitFolderGuards', () => ({
  useOrgUnitFolderGuards: vi.fn(),
}));

vi.mock('../../../hooks/publish/usePublishFolders', () => ({
  usePublishFolders: vi.fn(),
}));

vi.mock(
  '../../../hooks/useCatalogSortFilterPreference/useCatalogSortFilterPreference',
  () => ({
    useCatalogSortFilterPreference: vi.fn(),
  }),
);

vi.mock(
  '../../../hooks/useCatalogActiveTabPreference/useCatalogActiveTabPreference',
  () => ({
    useCatalogActiveTabPreference: vi.fn(),
  }),
);

describe('CatalogView', () => {
  const user = userEvent.setup({ delay: null });

  beforeEach(() => {
    mockCanEditUnitEntity.mockReset();
    mockCanEditUnitEntity.mockReturnValue(false);
    vi.clearAllMocks();
    vi.mocked(useUiFeature).mockImplementation((feature) =>
      DEFAULT_ENABLED_UI_FEATURES.has(feature),
    );
    mockSearchParams = new URLSearchParams();
    vi.mocked(useUser).mockReturnValue({
      status: AuthStatus.Authenticated,
      user: {
        sub: 'user-1',
        providerId: 'keycloak',
        claims: {},
        isAdmin: false,
      },
      refresh: vi.fn(),
      reset: vi.fn(),
    });
    vi.mocked(useDeployments).mockReturnValue({
      items: [],
      selectedItemId: null,
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration: null,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });
    vi.mocked(getDeploymentLimits).mockResolvedValue({});
    vi.mocked(useNotification).mockReturnValue(
      createNotificationContextValue(vi.fn()),
    );
    vi.mocked(useFavoriteApplications).mockReturnValue({
      favoriteIds: new Set(),
      isLoading: false,
      toggleFavorite: vi.fn(),
    });
    vi.mocked(usePrompts).mockReturnValue({
      prompts: [],
      folders: [],
      sharedWithMe: [],
      publicPrompts: [],
      publicFolders: [],
      isLoading: false,
      error: null,
      refetchPrompts: vi.fn().mockResolvedValue(undefined),
      refetchPublicPrompts: vi.fn().mockResolvedValue(undefined),
    });
    vi.mocked(useSkills).mockReturnValue({
      skills: [],
      publicSkills: [],
      isLoading: false,
      error: null,
      refetchSkills: vi.fn().mockResolvedValue(undefined),
      mergeSharedSkill: vi.fn(),
    });
    vi.mocked(useOrgUnitFolderGuards).mockReturnValue({
      isDestinationUsable: undefined,
      getDisabledReason: undefined,
      canSaveDirectlyTo: undefined,
      canCreateFolderIn: () => true,
    });
    vi.mocked(usePublishFolders).mockReturnValue({
      folderItems: [],
      expandedPaths: new Set(),
      loadedPaths: new Set(),
      loadingPaths: new Set(),
      onExpandedPathsChange: vi.fn(),
      onCreatePublishFolder: vi.fn(),
      rememberPublishFolder: vi.fn(),
      hasPublishWriteAccess: vi.fn().mockReturnValue(true),
    });
    vi.mocked(useCatalogActiveTabPreference).mockReturnValue({
      activeTab: 'MODEL',
      setActiveTab: vi.fn(),
    });
    vi.mocked(useCatalogSortFilterPreference).mockReturnValue({
      sortKey: CatalogSortKey.RecentlyUpdated,
      setSortKey: vi.fn(),
      filterTopics: new Set(),
      setFilterTopics: vi.fn(),
      folderSelection: { path: [] },
      setFolderSelection: vi.fn(),
    });
    vi.mocked(useAppConfig).mockReturnValue({
      status: UserConfigStatus.Ready,
      features: {},
      catalogCreationStatus: UserConfigStatus.Ready,
      catalogCreationPermissions: {
        allowedTypes: Object.values(CatalogCreationType),
        restrictedSchemaIds: [],
      },
      config: {
        activeEventId: null,
        appVersion: '0.0.1',
        asrModelId: null,
        transcribeSizeLimitBytes: 5 * 1024 * 1024,
        additionalContentLocales: [],
        publicationFilterSources: ['title', 'role', 'dial_roles'],
        defaultDeploymentId: null,
        dialCoreExternalUrl: 'https://dial.example.com',
        mcpAppSandboxUrl: null,
        mcpAppTheme: null,
        mcpAppUserAgent: null,
        mcpAppHostName: null,
        themesBaseUrl: null,
        fileManagerTabs: ['my_files', 'shared', 'organization'],
        overlayEnabled: false,
        overlayAllowedOrigins: [],
        allowedConnectOrigins: [],
        markdownImageAllowedOrigins: [],
        enabledUiFeatures: null,
        announcementHtml: null,
        announcementTitle: null,
        announcementDescription: null,
        announcements: [],
        onboardingHints: [],
        welcomeScreenDescription: null,
        footerHtmlMessage: '',
        customVisualizers: [],
        applicationVisualizers: {},
        maxAttachmentFileSizeBytes: 536_870_912,
        usageLimitsWarningThresholdPercent: 75,
        spendingLimitsMode: SpendingLimitsMode.Off,
        celebrationsEnabledByDefault: true,
        celebrationDelivery: {
          mode: CelebrationDeliveryMode.Bundled,
          revision: '0',
          externalScenes: [],
          externalEvents: [],
        },
        projectContextFileMaxBytes: 1_048_576,
        projectContextTotalMaxBytes: 10_485_760,
        projectContextAllowedExtensions: ['csv', 'pdf', 'xlsx'],
        accountMenuSections: [],
      },
    });
  });

  it('gives the org-unit publish guard to usePublishFolders and keeps the Production fallback while no guard applies', () => {
    const isDestinationUsable = vi.fn().mockReturnValue(true);
    vi.mocked(useOrgUnitFolderGuards).mockReturnValue({
      isDestinationUsable,
      getDisabledReason: undefined,
      canSaveDirectlyTo: undefined,
      canCreateFolderIn: () => true,
    });

    render(<CatalogView />);

    expect(usePublishFolders).toHaveBeenCalledWith({
      canPublishTo: isDestinationUsable,
    });
    expect(useOrgUnitFolderGuards).toHaveBeenCalledWith({
      purpose: OrgUnitFolderGuardPurpose.Publish,
      namespace: undefined,
      isActive: false,
      shouldRefreshOnOpen: true,
      isQuickApp: false,
    });
  });

  it('gives Catalog a destination-path reason callback while the guard has one', () => {
    const getDisabledReason = vi.fn().mockReturnValue('No access');
    vi.mocked(useOrgUnitFolderGuards).mockReturnValue({
      isDestinationUsable: vi.fn(),
      getDisabledReason,
      canSaveDirectlyTo: undefined,
      canCreateFolderIn: () => true,
    });

    render(<CatalogView />);

    const reason = capturedPublishProps.current?.getPublishDisabledReason;
    expect(reason?.({ rootKey: '', path: ['Acme', 'Secret'] })).toBe(
      'No access',
    );
    expect(getDisabledReason).toHaveBeenCalledWith(['Acme', 'Secret']);
  });

  it('gives an application the informational dependencies section and other kinds the warning', () => {
    render(<CatalogView />);

    const resolve =
      capturedPublishProps.current?.resolvePublishDependenciesLabels;
    const application = resolve?.({ type: CatalogEntityType.Agent } as never);
    const prompt = resolve?.({ type: CatalogEntityType.Prompt } as never);

    expect(application?.title).toBe('publish.dependenciesPublishedTitle');
    expect(application?.appearance).toBe('published');
    expect(prompt?.title).toBe('publish.dependenciesTitle');
    expect(prompt?.appearance).toBeUndefined();
  });

  it('gives Catalog no reason callback while no guard applies, so nothing is disabled', () => {
    render(<CatalogView />);

    expect(
      capturedPublishProps.current?.getPublishDisabledReason,
    ).toBeUndefined();
  });

  it('never activates the org-unit read in selector mode', () => {
    render(<CatalogView isSelectorMode />);

    expect(useOrgUnitFolderGuards).toHaveBeenCalledWith({
      purpose: OrgUnitFolderGuardPurpose.Publish,
      namespace: undefined,
      isActive: false,
      shouldRefreshOnOpen: true,
      isQuickApp: false,
    });
    expect(useOrgUnitFolderGuards).not.toHaveBeenCalledWith(
      expect.objectContaining({ isActive: true }),
    );
  });

  it('passes publish folder items from usePublishFolders through to Catalog', () => {
    vi.mocked(usePublishFolders).mockReturnValue({
      folderItems: [{ path: ['Organization'], name: 'Organization' }],
      expandedPaths: new Set(),
      loadedPaths: new Set(),
      loadingPaths: new Set(),
      onExpandedPathsChange: vi.fn(),
      onCreatePublishFolder: vi.fn(),
      rememberPublishFolder: vi.fn(),
      hasPublishWriteAccess: vi.fn().mockReturnValue(true),
    });

    render(<CatalogView />);

    expect(screen.getByLabelText('Publish folder names').textContent).toBe(
      'Organization',
    );
  });

  it('forwards onCreatePublishFolder from usePublishFolders to Catalog', async () => {
    const onCreatePublishFolder = vi.fn();
    vi.mocked(usePublishFolders).mockReturnValue({
      folderItems: [],
      expandedPaths: new Set(),
      loadedPaths: new Set(),
      loadingPaths: new Set(),
      onExpandedPathsChange: vi.fn(),
      onCreatePublishFolder,
      rememberPublishFolder: vi.fn(),
      hasPublishWriteAccess: vi.fn().mockReturnValue(true),
    });

    render(<CatalogView />);
    await user.click(
      screen.getByRole('button', { name: 'create publish folder' }),
    );

    expect(onCreatePublishFolder).toHaveBeenCalledWith(['Organization'], 'New');
  });

  it('forwards expandedPaths/onExpandedPathsChange/loadingPaths from usePublishFolders to Catalog so expanding a folder triggers a fetch', () => {
    const onExpandedPathsChange = vi.fn();
    const expandedPaths = new Set(['Organization']);
    const loadingPaths = new Set(['Organization/Data Science']);
    vi.mocked(usePublishFolders).mockReturnValue({
      folderItems: [],
      expandedPaths,
      loadedPaths: new Set(),
      loadingPaths,
      onExpandedPathsChange,
      onCreatePublishFolder: vi.fn(),
      rememberPublishFolder: vi.fn(),
      hasPublishWriteAccess: vi.fn().mockReturnValue(true),
    });

    render(<CatalogView />);

    expect(capturedPublishProps.current?.publishExpandedPaths).toBe(
      expandedPaths,
    );
    expect(capturedPublishProps.current?.publishLoadingPaths).toBe(
      loadingPaths,
    );

    capturedPublishProps.current?.onPublishExpandedPathsChange?.(
      new Set(['Organization', 'Organization/Data Science']),
    );
    expect(onExpandedPathsChange).toHaveBeenCalledWith(
      new Set(['Organization', 'Organization/Data Science']),
    );
  });

  /* `t` echoes the key here; what matters is that the app supplies the hint. */
  it('supplies a translated API key header hint to the catalog details', () => {
    render(<CatalogView />);

    expect(screen.getByLabelText('API key header hint').textContent).toBe(
      CatalogI18nKeys.CredentialsApiKeyHeaderHint,
    );
  });

  describe('MCP applications under Toolsets', () => {
    const mcpAppId = 'applications/bucket/openapi-mcp';

    const mockMcpApplication = () =>
      vi.mocked(useDeployments).mockReturnValue({
        items: [
          {
            id: mcpAppId,
            displayName: 'OpenAPI MCP',
            type: 'application',
            interfaces: ['mcp'],
          },
        ],
        selectedItemId: null,
        setSelectedItemId: vi.fn(),
        restoreSelectedItemId: vi.fn(),
        restoreDefaultSelection: vi.fn(),
        selectedDeploymentConfiguration: null,
        isLoading: false,
        error: null,
        schemas: [],
        toolsets: [],
        refetchToolsets: vi.fn(),
        refetchDeployments: vi.fn(),
        selectedDeploymentDetails: null,
        isDeploymentDetailsLoading: false,
        mergeSharedItem: vi.fn(),
      });

    it('lists an MCP-only application under Toolsets while keeping it an agent', () => {
      mockMcpApplication();

      render(<CatalogView />);

      expect(screen.getByLabelText('Catalog item ids').textContent).toBe(
        `${mcpAppId}:${CatalogEntityType.Agent}`,
      );
      expect(screen.getByLabelText('Catalog item tabs').textContent).toBe(
        `${mcpAppId}:${CatalogEntityType.Toolset}`,
      );
    });

    it('favorites an MCP application as a deployment, not a toolset', async () => {
      mockMcpApplication();
      const toggleFavorite = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useFavoriteApplications).mockReturnValue({
        favoriteIds: new Set([mcpAppId]),
        isLoading: false,
        toggleFavorite,
      });

      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', { name: `favorite ${mcpAppId}` }),
      );

      await waitFor(() =>
        expect(toggleFavorite).toHaveBeenCalledWith(
          mcpAppId,
          true,
          FavoriteEntityType.Deployment,
        ),
      );
    });
  });

  describe('publish wiring', () => {
    /* `t` echoes the key here; what matters is that the app supplies both. */
    it('supplies the credentials labels the publish panel needs', () => {
      render(<CatalogView />);

      expect(
        screen.getByLabelText('Publish credentials label').textContent,
      ).toBe(CatalogI18nKeys.PublishCredentialsLabel);
      expect(
        screen.getByLabelText('Publish credentials hint').textContent,
      ).toBe(CatalogI18nKeys.PublishCredentialsHint);
    });

    it('offers access rules from the client config while they are enabled', () => {
      vi.mocked(usePublishAccessRulesEnabled).mockReturnValue(true);
      render(<CatalogView />);

      expect(capturedPublishProps.current?.ruleSourceOptions).toEqual([
        'title',
        'role',
        'dial_roles',
      ]);
      expect(capturedPublishProps.current?.onFetchExistingRules).toEqual(
        expect.any(Function),
      );
    });

    it('offers no access rules while they are disabled', () => {
      vi.mocked(usePublishAccessRulesEnabled).mockReturnValue(false);
      render(<CatalogView />);

      expect(capturedPublishProps.current?.ruleSourceOptions).toBeUndefined();
      expect(
        capturedPublishProps.current?.onFetchExistingRules,
      ).toBeUndefined();
    });
  });

  describe('versions history wiring', () => {
    const openItem = {
      id: 'applications/b1/Design/Review__1.0.0',
      type: CatalogEntityType.Agent,
    } as CatalogItem;

    it('hands the catalog no history while no publish panel is open', () => {
      render(<CatalogView />);

      expect(
        capturedPublishProps.current?.publishVersionHistory,
      ).toBeUndefined();
    });

    it('builds the history for the item whose publish panel opened', () => {
      render(<CatalogView />);

      act(() =>
        capturedPublishProps.current?.onPublishOpenChange?.(true, openItem),
      );

      expect(capturedPublishProps.current?.publishVersionHistory).toEqual({
        rows: [],
        resourceId: openItem.id,
      });
    });

    it('drops the history when the publish panel closes', () => {
      render(<CatalogView />);
      act(() =>
        capturedPublishProps.current?.onPublishOpenChange?.(true, openItem),
      );

      act(() =>
        capturedPublishProps.current?.onPublishOpenChange?.(false, openItem),
      );

      expect(
        capturedPublishProps.current?.publishVersionHistory,
      ).toBeUndefined();
    });
  });

  /*
   * [#9180](https://github.com/epam/ai-dial-chat/issues/9180): the catalog
   * offers Unpublish when the copy's history resolves a folder, so the
   * history the app supplies is what decides who sees it.
   */
  describe('unpublish wiring', () => {
    const publicCopy = {
      id: 'applications/public/Data Science/Revenue bot',
      type: CatalogEntityType.Agent,
      name: 'Revenue bot',
      version: '1.0.0',
      lastUsed: 'now',
      description: '',
      folder: [],
      topics: [],
      isMyApp: false,
    } as CatalogItem;

    it('gives a non-admin who did not publish the copy no folder to unpublish', async () => {
      vi.mocked(getCatalogUnpublishAccess).mockResolvedValue({
        canUnpublish: false,
      });
      render(<CatalogView />);

      expect(
        capturedPublishProps.current?.isUnpublishVisible?.(publicCopy),
      ).toBe(true);
      await expect(
        capturedPublishProps.current?.getPublishHistory?.(publicCopy),
      ).resolves.toEqual([]);
    });

    it('gives the copy’s publisher its folder', async () => {
      vi.mocked(getCatalogUnpublishAccess).mockResolvedValue({
        canUnpublish: true,
      });
      render(<CatalogView />);

      await expect(
        capturedPublishProps.current?.getPublishHistory?.(publicCopy),
      ).resolves.toHaveLength(1);
    });

    it('gives an administrator the folder without asking the backend', async () => {
      vi.mocked(useUser).mockReturnValue({
        status: AuthStatus.Authenticated,
        user: {
          sub: 'admin-1',
          providerId: 'keycloak',
          claims: {},
          isAdmin: true,
        },
        refresh: vi.fn(),
        reset: vi.fn(),
      });
      render(<CatalogView />);

      await expect(
        capturedPublishProps.current?.getPublishHistory?.(publicCopy),
      ).resolves.toHaveLength(1);
      expect(getCatalogUnpublishAccess).not.toHaveBeenCalled();
    });
  });

  it('passes the itemId search param through as initialDetailsItemId', () => {
    mockSearchParams = new URLSearchParams({ itemId: 'gpt-4o' });

    render(<CatalogView />);

    expect(screen.getByLabelText('Initial details item id').textContent).toBe(
      'gpt-4o',
    );
  });

  it('clears the itemId search param once it has been read, so it acts as a one-shot signal', () => {
    mockSearchParams = new URLSearchParams({ itemId: 'gpt-4o' });

    render(<CatalogView />);

    expect(mockSetSearchParams).toHaveBeenCalledOnce();
    const [updater, options] = mockSetSearchParams.mock.calls[0];
    expect(options).toEqual({ replace: true });
    const result = updater(mockSearchParams);
    expect(result.has('itemId')).toBe(false);
  });

  it('does not touch the URL when there is no itemId search param', () => {
    mockSearchParams = new URLSearchParams();

    render(<CatalogView />);

    expect(mockSetSearchParams).not.toHaveBeenCalled();
  });

  /* A freshly created skill can reach the catalog after the param is cleared. */
  it('keeps initialDetailsItemId after the itemId param is cleared while the item is not listed yet', () => {
    mockSearchParams = new URLSearchParams({
      itemId: 'skills/bucket/new-skill',
    });
    const { rerender } = render(<CatalogView />);

    mockSearchParams = new URLSearchParams();
    rerender(<CatalogView />);

    expect(screen.getByLabelText('Initial details item id').textContent).toBe(
      'skills/bucket/new-skill',
    );
  });

  it('releases initialDetailsItemId once the item is listed', () => {
    vi.mocked(useDeployments).mockReturnValue({
      items: [{ id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' }],
      selectedItemId: null,
      setSelectedItemId: vi.fn(),
      restoreSelectedItemId: vi.fn(),
      restoreDefaultSelection: vi.fn(),
      selectedDeploymentConfiguration: null,
      isLoading: false,
      error: null,
      schemas: [],
      toolsets: [],
      refetchToolsets: vi.fn(),
      refetchDeployments: vi.fn(),
      selectedDeploymentDetails: null,
      isDeploymentDetailsLoading: false,
      mergeSharedItem: vi.fn(),
    });
    mockSearchParams = new URLSearchParams({ itemId: 'gpt-4o' });

    render(<CatalogView />);

    expect(screen.getByLabelText('Initial details item id').textContent).toBe(
      '',
    );
  });

  describe('sort/filter persistence wiring', () => {
    it('passes the persisted sortKey and folder selection through to Catalog', () => {
      vi.mocked(useDeployments).mockReturnValue({
        items: [{ id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' }],
        selectedItemId: null,
        setSelectedItemId: vi.fn(),
        restoreSelectedItemId: vi.fn(),
        restoreDefaultSelection: vi.fn(),
        selectedDeploymentConfiguration: null,
        isLoading: false,
        error: null,
        schemas: [],
        toolsets: [],
        refetchToolsets: vi.fn(),
        refetchDeployments: vi.fn(),
        selectedDeploymentDetails: null,
        isDeploymentDetailsLoading: false,
        mergeSharedItem: vi.fn(),
      });
      vi.mocked(useCatalogSortFilterPreference).mockReturnValue({
        sortKey: CatalogSortKey.Newest,
        setSortKey: vi.fn(),
        filterTopics: new Set(['nlp']),
        setFilterTopics: vi.fn(),
        folderSelection: { root: CatalogFolderRootKind.Personal, path: [] },
        setFolderSelection: vi.fn(),
      });

      render(<CatalogView />);

      expect(capturedPublishProps.current?.sortKey).toBe(CatalogSortKey.Newest);
      expect(capturedPublishProps.current?.folderSelection).toEqual({
        root: 'personal',
        path: [],
      });
    });

    it('forwards Catalog sort changes to the persistence hook setter', () => {
      const setSortKey = vi.fn();
      vi.mocked(useCatalogSortFilterPreference).mockReturnValue({
        sortKey: CatalogSortKey.RecentlyUpdated,
        setSortKey,
        filterTopics: new Set(),
        setFilterTopics: vi.fn(),
        folderSelection: { path: [] },
        setFolderSelection: vi.fn(),
      });

      render(<CatalogView />);
      capturedPublishProps.current?.onSortChange?.(CatalogSortKey.NameAZ);

      expect(setSortKey).toHaveBeenCalledWith(CatalogSortKey.NameAZ);
    });

    it('forwards Catalog folder changes to the persistence hook setter', () => {
      const setFolderSelection = vi.fn();
      vi.mocked(useCatalogSortFilterPreference).mockReturnValue({
        sortKey: CatalogSortKey.RecentlyUpdated,
        setSortKey: vi.fn(),
        filterTopics: new Set(),
        setFilterTopics: vi.fn(),
        folderSelection: { path: [] },
        setFolderSelection,
      });

      render(<CatalogView />);
      capturedPublishProps.current?.onFolderSelectionChange?.({
        root: 'shared',
        path: [],
      });

      expect(setFolderSelection).toHaveBeenCalledWith({
        root: 'shared',
        path: [],
      });
    });

    it('does not forward sort/filter/folder controlled props in selector mode', () => {
      render(<CatalogView isSelectorMode onClose={vi.fn()} />);

      expect(capturedPublishProps.current?.sortKey).toBeUndefined();
      expect(capturedPublishProps.current?.onSortChange).toBeUndefined();
      expect(capturedPublishProps.current?.filterTopics).toBeUndefined();
      expect(
        capturedPublishProps.current?.onFilterTopicsChange,
      ).toBeUndefined();
      expect(capturedPublishProps.current?.folderSelection).toBeUndefined();
      expect(
        capturedPublishProps.current?.onFolderSelectionChange,
      ).toBeUndefined();
      expect(capturedPublishProps.current?.folderRoots).toHaveLength(3);
    });

    it('passes all three folder roots and the All entities title', () => {
      render(<CatalogView />);

      expect(
        capturedPublishProps.current?.folderRoots?.map((root) => root.kind),
      ).toEqual(['personal', 'shared', 'organization']);
      expect(capturedPublishProps.current?.titles?.browseTitle).toBe(
        'catalog.allEntities',
      );
    });

    it('drops the Personal root while owned items are hidden', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) =>
          DEFAULT_ENABLED_UI_FEATURES.has(feature) ||
          feature === OverlayFeature.CatalogHideMyApps,
      );

      render(<CatalogView />);

      expect(
        capturedPublishProps.current?.folderRoots?.map((root) => root.kind),
      ).toEqual(['shared', 'organization']);
    });
  });

  describe('active tab persistence wiring', () => {
    it('passes the persisted activeTab through to Catalog', () => {
      vi.mocked(useCatalogActiveTabPreference).mockReturnValue({
        activeTab: 'PROMPT',
        setActiveTab: vi.fn(),
      });

      render(<CatalogView />);

      expect(capturedPublishProps.current?.activeTab).toBe('PROMPT');
    });

    it('forwards Catalog tab switches to the persistence hook setter', () => {
      const setActiveTab = vi.fn();
      vi.mocked(useCatalogActiveTabPreference).mockReturnValue({
        activeTab: 'MODEL',
        setActiveTab,
      });

      render(<CatalogView />);
      capturedPublishProps.current?.onActiveTabChange?.('PROMPT');

      expect(setActiveTab).toHaveBeenCalledWith('PROMPT');
    });

    it('does not forward the activeTab controlled props in selector mode', () => {
      render(<CatalogView isSelectorMode onClose={vi.fn()} />);

      expect(capturedPublishProps.current?.activeTab).toBeUndefined();
      expect(capturedPublishProps.current?.onActiveTabChange).toBeUndefined();
    });

    it('restores the origin tab after remounting with the same persisted value, as happens when an editor navigates back to Catalog', () => {
      vi.mocked(useCatalogActiveTabPreference).mockReturnValue({
        activeTab: 'PROMPT',
        setActiveTab: vi.fn(),
      });

      const { unmount } = render(<CatalogView />);
      expect(capturedPublishProps.current?.activeTab).toBe('PROMPT');

      /*
       * Simulate the editor's `navigate(returnUrl)` back to the bare
       * `ROUTES.Catalog`, which remounts `CatalogView`. The hook still
       * resolves the same persisted value from `localStorage`.
       */
      unmount();
      render(<CatalogView />);

      expect(capturedPublishProps.current?.activeTab).toBe('PROMPT');
    });
  });

  describe('Props contract equivalence', () => {
    it('forwards isFullWidth through to Catalog', () => {
      render(<CatalogView isFullWidth />);

      expect(screen.getByLabelText('Is full width').textContent).toBe('true');
    });

    it('defaults isFullWidth to false when not supplied', () => {
      render(<CatalogView />);

      expect(screen.getByLabelText('Is full width').textContent).toBe('false');
    });

    it('routes a card pick through the onSelect prop in selector mode', async () => {
      vi.mocked(useDeployments).mockReturnValue({
        ...vi.mocked(useDeployments)(),
        items: [{ id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' }],
      });
      const onSelect = vi.fn();
      const onClose = vi.fn();

      render(
        <CatalogView isSelectorMode onClose={onClose} onSelect={onSelect} />,
      );
      await user.click(
        screen.getByRole('button', { name: 'card select gpt-4o' }),
      );

      expect(onSelect).toHaveBeenCalledWith('gpt-4o');
    });

    it('keeps models available while restricting project agents and favorites to Quick Apps', () => {
      vi.mocked(useDeployments).mockReturnValue({
        ...vi.mocked(useDeployments)(),
        items: [
          {
            id: 'quick-app',
            displayName: 'Quick App',
            type: 'application',
            applicationTypeSchemaId: 'schemas/quickapps2',
          },
          { id: 'custom-app', displayName: 'Custom App', type: 'application' },
          {
            id: 'code-app',
            displayName: 'Code App',
            type: 'application',
            applicationTypeSchemaId: 'custom_app',
          },
          { id: 'model', displayName: 'Model', type: 'model' },
        ],
      });
      vi.mocked(useFavoriteApplications).mockReturnValue({
        ...vi.mocked(useFavoriteApplications)(),
        favoriteIds: new Set(['quick-app', 'custom-app', 'code-app', 'model']),
      });
      const { rerender } = render(
        <CatalogView isSelectorMode deploymentFilter={isProjectDeployment} />,
      );

      expect(
        screen.getByRole('button', { name: 'card select quick-app' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'card select model' }),
      ).toBeTruthy();
      for (const id of ['custom-app', 'code-app']) {
        expect(
          screen.queryByRole('button', { name: `card select ${id}` }),
        ).toBeNull();
      }
      expect(screen.getByLabelText('Favorite item ids').textContent).toBe(
        'quick-app,model',
      );

      rerender(<CatalogView />);

      expect(
        screen.getByRole('button', { name: 'card select custom-app' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'card select code-app' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'card select model' }),
      ).toBeTruthy();
    });

    describe('public application of an org unit', () => {
      const formAppId = 'applications/public/Delivery/form__1.0.0';
      const embeddedAppId = 'applications/public/Delivery/quick__1.0.0';
      const loopAppId = 'applications/public/Delivery/loop__1.0.0';

      const mockApplications = () =>
        vi.mocked(useDeployments).mockReturnValue({
          ...vi.mocked(useDeployments)(),
          items: [
            {
              id: formAppId,
              displayName: 'Form app',
              type: 'application',
              isMy: false,
              applicationTypeSchemaId: 'schema-form',
            },
            {
              id: embeddedAppId,
              displayName: 'Quick app',
              type: 'application',
              isMy: false,
              applicationTypeSchemaId: 'schema-embedded',
            },
            {
              id: loopAppId,
              displayName: 'Loop app',
              type: 'application',
              isMy: false,
              applicationTypeSchemaId: 'https://example.com/schemas/dial-loop',
            },
          ],
          schemas: [
            { id: 'schema-form', displayName: 'Loop' },
            {
              id: 'schema-embedded',
              displayName: 'Quick',
              editorUrl: 'https://editor.example.com',
            },
            {
              id: 'https://example.com/schemas/dial-loop',
              displayName: 'Loop',
              editorUrl: 'https://loop.example.com',
            },
          ],
        } as unknown as ReturnType<typeof useDeployments>);

      it('offers Edit for a form application and for embedded-editor applications (Quick App, Loop) when the unit right is held', () => {
        mockApplications();
        mockCanEditUnitEntity.mockReturnValue(true);

        render(<CatalogView />);

        for (const id of [formAppId, embeddedAppId, loopAppId]) {
          expect(
            screen.getByRole('button', { name: `edit ${id}` }),
          ).toBeTruthy();
          expect(mockCanEditUnitEntity).toHaveBeenCalledWith(
            id,
            CatalogEntityType.Agent,
          );
        }
      });

      it('offers no Edit on any of them without the right (the feature off)', () => {
        mockApplications();
        mockCanEditUnitEntity.mockReturnValue(false);

        render(<CatalogView />);

        for (const id of [formAppId, embeddedAppId, loopAppId]) {
          expect(
            screen.queryByRole('button', { name: `edit ${id}` }),
          ).toBeNull();
        }
      });

      it('opens the editor of an embedded-editor application under its own schema on Edit', async () => {
        mockApplications();
        mockCanEditUnitEntity.mockReturnValue(true);

        render(<CatalogView />);
        await user.click(
          screen.getByRole('button', { name: `edit ${embeddedAppId}` }),
        );

        expect(mockNavigate).toHaveBeenCalledWith(
          expect.stringContaining(encodeURIComponent(embeddedAppId)),
        );
        expect(mockNavigate).toHaveBeenCalledWith(
          expect.stringContaining(encodeURIComponent('schema-embedded')),
        );
      });

      it('opens the editor of the application itself on Edit', async () => {
        mockApplications();
        mockCanEditUnitEntity.mockReturnValue(true);

        render(<CatalogView />);
        await user.click(
          screen.getByRole('button', { name: `edit ${formAppId}` }),
        );

        expect(mockNavigate).toHaveBeenCalledWith(
          expect.stringContaining(encodeURIComponent(formAppId)),
        );
      });
    });

    it('offers Edit for a public toolset only while the unit right is held, and opens the toolset editor on it', async () => {
      const toolsetId = 'toolsets/public/Delivery/search__1.0.0';
      vi.mocked(useDeployments).mockReturnValue({
        ...vi.mocked(useDeployments)(),
        items: [],
        toolsets: [
          { id: toolsetId, toolset: toolsetId, displayName: 'search' },
        ] as unknown as ReturnType<typeof useDeployments>['toolsets'],
      });
      mockCanEditUnitEntity.mockReturnValue(false);

      const { unmount } = render(<CatalogView />);
      expect(
        screen.queryByRole('button', { name: `edit ${toolsetId}` }),
      ).toBeNull();
      unmount();

      mockCanEditUnitEntity.mockImplementation(
        (url: string, type: string) =>
          url === toolsetId && type === CatalogEntityType.Toolset,
      );
      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', { name: `edit ${toolsetId}` }),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent(toolsetId)),
      );
    });

    it('restricts visible items to the entity types listed in visibleTypes', () => {
      vi.mocked(useDeployments).mockReturnValue({
        ...vi.mocked(useDeployments)(),
        items: [{ id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' }],
        toolsets: [
          {
            id: 'search-tool',
            name: 'Search Tool',
            authenticationType: 'NONE',
          },
        ] as unknown as ReturnType<typeof useDeployments>['toolsets'],
      });

      render(
        <CatalogView
          isSelectorMode
          onClose={vi.fn()}
          visibleTypes={new Set([CatalogEntityType.Model])}
        />,
      );

      const ids = screen.getByLabelText('Catalog item ids').textContent ?? '';
      expect(ids).toContain('gpt-4o');
      expect(ids).not.toContain('search-tool');
    });
  });

  describe('UI feature gates', () => {
    it('renders nothing when catalog is disabled (non-selector mode)', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) =>
          DEFAULT_ENABLED_UI_FEATURES.has(feature) &&
          feature !== OverlayFeature.Catalog,
      );
      const { container } = render(<CatalogView />);
      expect(container.innerHTML).toBe('');
    });

    it('still renders in selector mode when catalog is disabled', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) =>
          DEFAULT_ENABLED_UI_FEATURES.has(feature) &&
          feature !== OverlayFeature.Catalog,
      );
      render(<CatalogView isSelectorMode onClose={vi.fn()} />);
      expect(screen.getByLabelText('Catalog item ids')).toBeTruthy();
    });

    it('passes a Limits footer note pointing to the Usage page', () => {
      render(<CatalogView />);
      expect(screen.getByLabelText('Limits footer note').textContent).toBe(
        CatalogI18nKeys.DetailsLimitsFooterNote,
      );
    });

    it('omits the Limits footer note when the Usage page is hidden', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) =>
          DEFAULT_ENABLED_UI_FEATURES.has(feature) ||
          feature === OverlayFeature.HideUsagePage,
      );
      render(<CatalogView />);
      expect(screen.getByLabelText('Limits footer note').textContent).toBe('');
    });
  });

  describe('prompt wiring', () => {
    const personalPrompt = {
      id: 'prompts/my-bucket/Work/AI/summarize',
      name: 'summarize',
      description: 'Summarize a document',
      content: 'Summarize the following text:',
      folderId: 'Work/AI',
      createdAt: 1,
      updatedAt: 2,
    };

    const organisationPrompt = {
      ...personalPrompt,
      id: 'prompts/public/Public/translate',
      name: 'translate',
      folderId: 'Public',
    };

    /*
     * Resets before setting the implementation: an earlier test in this file
     * uses `mockReturnValue`, which takes precedence over an implementation
     * set afterwards and would otherwise leak "every feature enabled" here.
     */
    const setFeatures = (
      extra: OverlayFeature[] = [],
      disabled: OverlayFeature[] = [],
    ) => {
      vi.mocked(useUiFeature).mockReset();
      vi.mocked(useUiFeature).mockImplementation(
        (feature) =>
          !disabled.includes(feature) &&
          (extra.includes(feature) || DEFAULT_ENABLED_UI_FEATURES.has(feature)),
      );
    };

    const enablePrompts = () => setFeatures([OverlayFeature.Prompts]);

    const mockPrompts = (
      overrides: Partial<ReturnType<typeof usePrompts>> = {},
    ) =>
      vi.mocked(usePrompts).mockReturnValue({
        prompts: [personalPrompt],
        folders: [],
        sharedWithMe: [],
        publicPrompts: [organisationPrompt],
        publicFolders: [],
        isLoading: false,
        error: null,
        refetchPrompts: vi.fn().mockResolvedValue(undefined),
        refetchPublicPrompts: vi.fn().mockResolvedValue(undefined),
        ...overrides,
      });

    it('notifies once when the prompt listing fails and still renders the catalog', async () => {
      enablePrompts();
      const showNotification = vi.fn();
      vi.mocked(useNotification).mockReturnValue(
        createNotificationContextValue(showNotification),
      );
      mockPrompts({ prompts: [], publicPrompts: [], error: new Error('down') });

      render(<CatalogView />);

      await waitFor(() =>
        expect(showNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: 'error',
            message: CatalogI18nKeys.PromptsLoadError,
          }),
        ),
      );
      expect(showNotification).toHaveBeenCalledOnce();
      expect(screen.getByLabelText('Catalog item ids')).toBeTruthy();
    });

    it('keeps the results loading until the prompt listing settles', () => {
      enablePrompts();
      mockPrompts({ prompts: [], publicPrompts: [], isLoading: true });

      /* The contexts are mocked hooks and the view is memoised, so each state is a fresh render. */
      const { unmount } = render(<CatalogView />);
      expect(screen.getByLabelText('Results loading').textContent).toBe('true');
      unmount();

      mockPrompts();
      render(<CatalogView />);
      expect(screen.getByLabelText('Results loading').textContent).toBe(
        'false',
      );
    });

    it('keeps the favourites loading while prompts load for a user with favourites', () => {
      enablePrompts();
      mockPrompts({ prompts: [], publicPrompts: [], isLoading: true });
      vi.mocked(useFavoriteApplications).mockReturnValue({
        favoriteIds: new Set([personalPrompt.id]),
        isLoading: false,
        toggleFavorite: vi.fn(),
      });

      render(<CatalogView />);

      expect(screen.getByLabelText('Favorites loading').textContent).toBe(
        'true',
      );
    });

    it('does not wait for prompts while the feature is off', () => {
      setFeatures([], [OverlayFeature.Prompts]);
      mockPrompts({ isLoading: true });

      render(<CatalogView />);

      expect(screen.getByLabelText('Results loading').textContent).toBe(
        'false',
      );
    });

    it('waits for prompts only in a picker that lists them', () => {
      enablePrompts();
      mockPrompts({ isLoading: true });

      const { rerender } = render(<CatalogView isSelectorMode />);
      expect(screen.getByLabelText('Results loading').textContent).toBe(
        'false',
      );

      rerender(
        <CatalogView
          isSelectorMode
          visibleTypes={new Set([CatalogEntityType.Prompt])}
        />,
      );
      expect(screen.getByLabelText('Results loading').textContent).toBe('true');
    });

    describe('listings a picker never shows', () => {
      const mockDeploymentsLoading = () =>
        vi.mocked(useDeployments).mockReturnValue({
          ...vi.mocked(useDeployments)(),
          isLoading: true,
        });
      const mockSkillsLoading = () =>
        vi.mocked(useSkills).mockReturnValue({
          ...vi.mocked(useSkills)(),
          isLoading: true,
        });
      const mockFavoriteIds = () =>
        vi.mocked(useFavoriteApplications).mockReturnValue({
          favoriteIds: new Set([personalPrompt.id]),
          isLoading: false,
          toggleFavorite: vi.fn(),
        });
      const getLoadingFlags = () => ({
        results: screen.getByLabelText('Results loading').textContent,
        favorites: screen.getByLabelText('Favorites loading').textContent,
      });

      it('keeps the model picker and its favourites from waiting for the skill listing', () => {
        mockSkillsLoading();
        mockFavoriteIds();

        render(<CatalogView isSelectorMode />);

        expect(getLoadingFlags()).toEqual({
          results: 'false',
          favorites: 'false',
        });
      });

      it('keeps the model picker waiting for the deployment listing it shows', () => {
        mockDeploymentsLoading();
        mockFavoriteIds();

        render(<CatalogView isSelectorMode />);

        expect(getLoadingFlags()).toEqual({
          results: 'true',
          favorites: 'true',
        });
      });

      it('keeps the prompt picker and its favourites from waiting for the deployment and skill listings', () => {
        enablePrompts();
        mockPrompts();
        mockDeploymentsLoading();
        mockSkillsLoading();
        mockFavoriteIds();

        render(
          <CatalogView
            isSelectorMode
            visibleTypes={new Set([CatalogEntityType.Prompt])}
          />,
        );

        expect(getLoadingFlags()).toEqual({
          results: 'false',
          favorites: 'false',
        });
      });

      it('keeps the full catalog waiting for the skill listing', () => {
        mockSkillsLoading();

        render(<CatalogView />);

        expect(getLoadingFlags().results).toBe('true');
      });
    });

    it('skips the show delay only to carry on a drawn dialog fallback, and keeps it otherwise', () => {
      const { unmount } = render(
        <CatalogView isSelectorMode isFallbackSkeletonDrawn />,
      );
      expect(screen.getByLabelText('Skeleton delayed').textContent).toBe(
        'false',
      );
      unmount();

      /* A picker whose chunk was cached drew no fallback, so a fast listing must not flash a skeleton. */
      const view = render(<CatalogView isSelectorMode />);
      expect(screen.getByLabelText('Skeleton delayed').textContent).toBe(
        'true',
      );
      view.unmount();

      render(<CatalogView />);
      expect(screen.getByLabelText('Skeleton delayed').textContent).toBe(
        'true',
      );
    });

    it('names the catalog in its loading announcement', () => {
      render(<CatalogView />);

      expect(screen.getByLabelText('Loading announcement').textContent).toBe(
        CatalogI18nKeys.Loading,
      );
    });

    it('names the details in their loading announcement', () => {
      render(<CatalogView />);

      expect(
        screen.getByLabelText('Details loading announcement').textContent,
      ).toBe(CatalogI18nKeys.DetailsLoading);
    });

    it('offers both a favourite and an unshare control for a prompt', () => {
      enablePrompts();
      mockPrompts();
      vi.mocked(useDeployments).mockReturnValue({
        ...vi.mocked(useDeployments)(),
        items: [
          {
            id: 'shared-model',
            displayName: 'Shared model',
            type: 'model',
            isMy: false,
            sharedWithMe: true,
          },
        ],
      } as ReturnType<typeof useDeployments>);

      render(<CatalogView />);

      expect(
        screen.getByRole('button', {
          name: 'favorite prompts/my-bucket/Work/AI/summarize',
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', {
          name: 'unshare prompts/my-bucket/Work/AI/summarize',
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'favorite shared-model' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'unshare shared-model' }),
      ).toBeTruthy();
    });

    /*
     * Cross-hook: whether the Edit button renders at all is `useCatalogItems`'
     * `isEditable` derivation, while the navigation it triggers on click is
     * `useCatalogEditNavigation`'s `handleEdit`.
     */
    it('opens the prompt editor for a writable shared prompt', async () => {
      enablePrompts();
      mockPrompts({
        prompts: [],
        sharedWithMe: [
          {
            ...personalPrompt,
            id: 'prompts/owner-bucket/Work/AI/summarize',
            isMy: false,
            canEdit: true,
            sharedWithMe: true,
          },
        ],
      });

      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', {
          name: 'edit prompts/owner-bucket/Work/AI/summarize',
        }),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        '/prompt-editor?id=prompts%2Fowner-bucket%2FWork%2FAI%2Fsummarize',
      );
    });

    it('offers Edit for a public prompt only while the unit right is held, and opens the prompt editor on it', async () => {
      enablePrompts();
      mockPrompts();
      mockCanEditUnitEntity.mockReturnValue(false);

      const { unmount } = render(<CatalogView />);
      expect(
        screen.queryByRole('button', { name: `edit ${organisationPrompt.id}` }),
      ).toBeNull();
      unmount();

      mockCanEditUnitEntity.mockImplementation(
        (url: string) => url === organisationPrompt.id,
      );
      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', { name: `edit ${organisationPrompt.id}` }),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        '/prompt-editor?id=prompts%2Fpublic%2FPublic%2Ftranslate',
      );
    });

    /* [#9143](https://github.com/epam/ai-dial-chat/issues/9143): a prompt re-created at the same path must not come back starred. */
    it('removes a deleted prompt from favourites', async () => {
      enablePrompts();
      mockPrompts();
      const toggleFavorite = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useFavoriteApplications).mockReturnValue({
        favoriteIds: new Set([personalPrompt.id]),
        isLoading: false,
        toggleFavorite,
      });
      vi.mocked(deletePrompt).mockResolvedValue(undefined);

      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', { name: `delete ${personalPrompt.id}` }),
      );

      expect(deletePrompt).toHaveBeenCalledWith(personalPrompt.id);
      await waitFor(() =>
        expect(toggleFavorite).toHaveBeenCalledWith(
          personalPrompt.id,
          false,
          FavoriteEntityType.Prompt,
        ),
      );
    });
  });

  describe('prompt download', () => {
    const personalPrompt = {
      id: 'prompts/my-bucket/Work/AI/summarize',
      name: 'summarize',
      description: 'Summarize a document',
      content: 'Summarize:\n\n{{document}}',
      folderId: 'Work/AI',
      createdAt: 1,
      updatedAt: 2,
    };

    const organisationPrompt = {
      ...personalPrompt,
      id: 'prompts/public/Public/translate',
      name: 'translate',
      folderId: 'Public',
    };

    const enablePrompts = () => {
      vi.mocked(useUiFeature).mockReset();
      vi.mocked(useUiFeature).mockImplementation(
        (feature) =>
          feature === OverlayFeature.Prompts ||
          DEFAULT_ENABLED_UI_FEATURES.has(feature),
      );
    };

    const mockPrompts = () =>
      vi.mocked(usePrompts).mockReturnValue({
        prompts: [personalPrompt],
        folders: [],
        sharedWithMe: [],
        publicPrompts: [organisationPrompt],
        publicFolders: [],
        isLoading: false,
        error: null,
        refetchPrompts: vi.fn().mockResolvedValue(undefined),
        refetchPublicPrompts: vi.fn().mockResolvedValue(undefined),
      });

    /*
     * Lives here rather than in the revoke describe because it needs the
     * prompt fixtures: `RevokeSharedAccessDto` now accepts a full
     * `prompts/{bucket}/{path}` id like any other entity type, so revoke
     * access is offered for an owned prompt exactly like an owned
     * application.
     */
    it('offers revoke access on a personal prompt', () => {
      enablePrompts();
      mockPrompts();
      vi.mocked(useDeployments).mockReturnValue({
        ...vi.mocked(useDeployments)(),
        items: [{ id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' }],
      });

      render(<CatalogView />);

      expect(
        screen.getByRole('button', {
          name: 'revoke prompts/my-bucket/Work/AI/summarize',
        }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'revoke gpt-4o' }),
      ).toBeTruthy();
    });
  });

  describe('skill wiring', () => {
    const personalSkill = {
      name: 'revenue-skill',
      path: 'analysis/revenue-skill',
      url: 'skills/my-bucket/analysis/revenue-skill',
      bucket: 'my-bucket',
      nodeType: 'item' as const,
      parentPath: 'analysis/',
      author: 'alice',
      updatedAt: 2,
    };

    const organisationSkill = {
      ...personalSkill,
      name: 'shared-skill',
      path: 'shared-skill',
      url: 'skills/public/shared-skill',
      bucket: 'public',
      parentPath: undefined,
    };

    const setFeatures = (
      extra: OverlayFeature[] = [],
      disabled: OverlayFeature[] = [],
    ) => {
      vi.mocked(useUiFeature).mockReset();
      vi.mocked(useUiFeature).mockImplementation(
        (feature) =>
          !disabled.includes(feature) &&
          (extra.includes(feature) || DEFAULT_ENABLED_UI_FEATURES.has(feature)),
      );
    };

    const enableSkills = () => setFeatures([OverlayFeature.Skills]);

    const mockSkills = (
      overrides: Partial<ReturnType<typeof useSkills>> = {},
    ) =>
      vi.mocked(useSkills).mockReturnValue({
        skills: [personalSkill],
        publicSkills: [organisationSkill],
        isLoading: false,
        error: null,
        refetchSkills: vi.fn().mockResolvedValue(undefined),
        mergeSharedSkill: vi.fn(),
        ...overrides,
      });

    /*
     * Cross-hook: whether the Edit button renders at all is `useCatalogItems`'
     * `isEditable` derivation, while the navigation it triggers on click is
     * `useCatalogEditNavigation`'s `handleEdit`.
     */
    it('opens the skill editor for a writable shared skill', async () => {
      enableSkills();
      mockSkills({
        skills: [],
        publicSkills: [],
        sharedWithMe: [
          {
            ...personalSkill,
            url: 'skills/owner-bucket/analysis/revenue-skill',
            bucket: 'owner-bucket',
            isMy: false,
            canEdit: true,
            sharedWithMe: true,
          },
        ],
      });

      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', {
          name: 'edit skills/owner-bucket/analysis/revenue-skill',
        }),
      );

      expect(mockNavigate).toHaveBeenCalledWith(
        '/skill-editor?id=skills%2Fowner-bucket%2Fanalysis%2Frevenue-skill',
      );
    });

    /* A skill is always usable in chat; download, unshare, and revoke are all backed by DTOs that accept a skills path. */
    it('offers Use in chat for a skill alongside download, unshare, and revoke', () => {
      enableSkills();
      mockSkills();

      render(<CatalogView />);

      const skillId = 'skills/my-bucket/analysis/revenue-skill';
      expect(
        screen.getByRole('button', { name: `use in chat ${skillId}` }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: `download ${skillId}` }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: `unshare ${skillId}` }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: `revoke ${skillId}` }),
      ).toBeTruthy();
    });

    /* [#9143](https://github.com/epam/ai-dial-chat/issues/9143): a skill re-created at the same path must not come back starred. */
    it('removes a deleted skill from favourites', async () => {
      enableSkills();
      mockSkills();
      const skillId = 'skills/my-bucket/analysis/revenue-skill';
      const toggleFavorite = vi.fn().mockResolvedValue(undefined);
      vi.mocked(useFavoriteApplications).mockReturnValue({
        favoriteIds: new Set([skillId]),
        isLoading: false,
        toggleFavorite,
      });
      vi.mocked(deleteSkill).mockResolvedValue({} as never);

      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', { name: `delete ${skillId}` }),
      );

      expect(deleteSkill).toHaveBeenCalledWith(
        'my-bucket',
        'analysis/revenue-skill',
      );
      await waitFor(() =>
        expect(toggleFavorite).toHaveBeenCalledWith(
          skillId,
          false,
          FavoriteEntityType.Skill,
        ),
      );
    });

    it('leaves favourites untouched when the deleted skill was not starred', async () => {
      enableSkills();
      mockSkills();
      const skillId = 'skills/my-bucket/analysis/revenue-skill';
      const toggleFavorite = vi.fn();
      vi.mocked(useFavoriteApplications).mockReturnValue({
        favoriteIds: new Set(),
        isLoading: false,
        toggleFavorite,
      });
      vi.mocked(deleteSkill).mockResolvedValue({} as never);

      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', { name: `delete ${skillId}` }),
      );

      await waitFor(() => expect(deleteSkill).toHaveBeenCalled());
      expect(toggleFavorite).not.toHaveBeenCalled();
    });

    it('keeps a starred skill in favourites when its delete fails', async () => {
      enableSkills();
      mockSkills();
      const skillId = 'skills/my-bucket/analysis/revenue-skill';
      const toggleFavorite = vi.fn();
      vi.mocked(useFavoriteApplications).mockReturnValue({
        favoriteIds: new Set([skillId]),
        isLoading: false,
        toggleFavorite,
      });
      vi.mocked(deleteSkill).mockRejectedValue(new Error('boom'));

      render(<CatalogView />);
      await user.click(
        screen.getByRole('button', { name: `delete ${skillId}` }),
      );

      await waitFor(() => expect(deleteSkill).toHaveBeenCalled());
      expect(toggleFavorite).not.toHaveBeenCalled();
    });

    it('notifies once when the skill listing fails and still renders the catalog', async () => {
      enableSkills();
      const showNotification = vi.fn();
      vi.mocked(useNotification).mockReturnValue(
        createNotificationContextValue(showNotification),
      );
      mockSkills({ skills: [], publicSkills: [], error: new Error('down') });

      render(<CatalogView />);

      await waitFor(() =>
        expect(showNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: 'error',
            message: CatalogI18nKeys.SkillsLoadError,
          }),
        ),
      );
      expect(showNotification).toHaveBeenCalledOnce();
      expect(screen.getByLabelText('Catalog item ids')).toBeTruthy();
    });
  });

  describe('catalog creation permissions', () => {
    const ALL_TYPES = Object.values(CatalogCreationType);
    const sharedEditablePrompt = {
      id: 'prompts/owner-bucket/Work/summarize',
      name: 'summarize',
      description: '',
      content: 'Summarize',
      folderId: 'Work',
      createdAt: 1,
      updatedAt: 2,
      isMy: false,
      canEdit: true,
      sharedWithMe: true,
    };

    const mockCreation = (
      catalogCreationStatus: UserConfigStatus,
      catalogCreationPermissions: CatalogCreationPermissionsDto | null,
    ) =>
      vi.mocked(useAppConfig).mockReturnValue({
        ...vi.mocked(useAppConfig)(),
        catalogCreationStatus,
        catalogCreationPermissions,
      });

    const allowOnly = (...allowedTypes: CatalogCreationType[]) =>
      mockCreation(UserConfigStatus.Ready, {
        allowedTypes,
        restrictedSchemaIds: [],
      });

    const mockSchemas = () =>
      vi.mocked(useDeployments).mockReturnValue({
        ...vi.mocked(useDeployments)(),
        schemas: [
          { id: 'schema-A', displayName: 'Runner' },
          { id: 'schema-B', displayName: 'Runner' },
        ],
      } as ReturnType<typeof useDeployments>);

    const menuByTab = () =>
      screen.getByLabelText('Create menu by tab').textContent ?? '';
    const isCreateHidden = () =>
      screen.getByLabelText('Create button hidden').textContent === 'true';

    beforeEach(() => {
      vi.mocked(useUiFeature).mockReset();
      vi.mocked(useUiFeature).mockImplementation((feature) =>
        DEFAULT_ENABLED_UI_FEATURES.has(feature),
      );
    });

    it('offers every create option when every type is allowed', () => {
      mockSchemas();
      render(<CatalogView />);

      expect(isCreateHidden()).toBe(false);
      expect(menuByTab()).toBe(
        [
          `${CatalogEntityType.Agent}=custom-app+runner:schema-A+runner:schema-B`,
          `${CatalogEntityType.Toolset}=toolset`,
          `${CatalogEntityType.Skill}=skill-write-instructions+skill-upload`,
          `${CatalogEntityType.Prompt}=prompt`,
        ].join(','),
      );
    });

    it.each([UserConfigStatus.Loading, UserConfigStatus.Error])(
      'offers no create control while permissions are %s but keeps browsing',
      (status) => {
        vi.mocked(usePrompts).mockReturnValue({
          ...vi.mocked(usePrompts)(),
          sharedWithMe: [sharedEditablePrompt],
        });
        mockSchemas();
        mockCreation(status, null);
        render(<CatalogView />);

        expect(isCreateHidden()).toBe(true);
        expect(
          screen.queryByRole('button', { name: CatalogI18nKeys.CreatePrompt }),
        ).toBeNull();
        expect(screen.getByLabelText('Catalog item ids').textContent).toContain(
          sharedEditablePrompt.id,
        );
      },
    );

    it('hides every Create control when no type is allowed', () => {
      mockSchemas();
      allowOnly();
      render(<CatalogView />);

      expect(isCreateHidden()).toBe(true);
      expect(menuByTab()).toBe(
        [
          `${CatalogEntityType.Agent}=`,
          `${CatalogEntityType.Toolset}=`,
          `${CatalogEntityType.Skill}=`,
          `${CatalogEntityType.Prompt}=`,
        ].join(','),
      );
    });

    it('removes both Skill actions, and only them, when skill creation is denied', () => {
      allowOnly(
        ...ALL_TYPES.filter((type) => type !== CatalogCreationType.Skill),
      );
      render(<CatalogView />);

      expect(isCreateHidden()).toBe(false);
      expect(
        screen.queryByRole('button', {
          name: CatalogI18nKeys.CreateSkillWriteInstructions,
        }),
      ).toBeNull();
      expect(
        screen.queryByRole('button', {
          name: CatalogI18nKeys.CreateSkillUpload,
        }),
      ).toBeNull();
      expect(menuByTab()).toContain(`${CatalogEntityType.Skill}=,`);
      expect(
        screen.getByRole('button', { name: CatalogI18nKeys.CreatePrompt }),
      ).toBeTruthy();
    });

    it('removes only the restricted schema among runners sharing a label', () => {
      mockSchemas();
      mockCreation(UserConfigStatus.Ready, {
        allowedTypes: ALL_TYPES,
        restrictedSchemaIds: ['schema-A'],
      });
      render(<CatalogView />);

      expect(menuByTab()).toContain(
        `${CatalogEntityType.Agent}=custom-app+runner:schema-B`,
      );
    });

    it('removes every runner when the schema-app type is denied', () => {
      mockSchemas();
      allowOnly(
        ...ALL_TYPES.filter((type) => type !== CatalogCreationType.SchemaApp),
      );
      render(<CatalogView />);

      expect(menuByTab()).toContain(`${CatalogEntityType.Agent}=custom-app,`);
    });

    it('keeps an existing prompt editable when prompt creation is denied', async () => {
      vi.mocked(usePrompts).mockReturnValue({
        ...vi.mocked(usePrompts)(),
        sharedWithMe: [sharedEditablePrompt],
      });
      allowOnly(
        ...ALL_TYPES.filter((type) => type !== CatalogCreationType.Prompt),
      );
      render(<CatalogView />);

      expect(
        screen.queryByRole('button', { name: CatalogI18nKeys.CreatePrompt }),
      ).toBeNull();
      await user.click(
        screen.getByRole('button', {
          name: `edit ${sharedEditablePrompt.id}`,
        }),
      );
      expect(mockNavigate).toHaveBeenCalledWith(
        '/prompt-editor?id=prompts%2Fowner-bucket%2FWork%2Fsummarize',
      );
    });

    it('does not let an allowed type re-enable a feature an override disabled', () => {
      vi.mocked(useUiFeature).mockImplementation(
        (feature) =>
          DEFAULT_ENABLED_UI_FEATURES.has(feature) &&
          feature !== OverlayFeature.CustomApps,
      );
      render(<CatalogView />);

      expect(menuByTab()).toContain(`${CatalogEntityType.Agent}=,`);
    });

    it('reads the same global features whatever the creation permissions', () => {
      render(<CatalogView />);
      const allowedCalls = vi
        .mocked(useUiFeature)
        .mock.calls.map(([feature]) => feature);
      vi.mocked(useUiFeature).mockClear();

      allowOnly();
      render(<CatalogView />);
      const deniedCalls = vi
        .mocked(useUiFeature)
        .mock.calls.map(([feature]) => feature);

      expect(new Set(deniedCalls)).toEqual(new Set(allowedCalls));
      expect(
        vi
          .mocked(useUiFeature)
          .mock.results.every(
            (result, index) =>
              result.value ===
              DEFAULT_ENABLED_UI_FEATURES.has(deniedCalls[index]),
          ),
      ).toBe(true);
    });

    it('keeps the Create control hidden in selector mode even when creation is allowed', () => {
      render(<CatalogView isSelectorMode onClose={vi.fn()} />);

      expect(isCreateHidden()).toBe(true);
    });
  });
});
