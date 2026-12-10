import type {
  PublicationRule,
  PublishDependency,
} from '@epam/ai-dial-publish-panel';
import type { CatalogItem } from '../../../models/catalog-item';
import type { ToolsLabels } from '../../../models/item-details-data';
import { CredentialsLevel } from '../../../types/toolset-auth';

/*
 * Mock factories shared by the `DetailsPanel.*.spec.tsx` files. `vi.mock` is
 * hoisted only within the file that calls it, so every spec keeps its own
 * `vi.mock` lines and takes the factory body from here. This module never
 * imports `DetailsPanel` or a module it mocks (types aside): a factory that
 * loaded the panel would load the mocked `Header` while it is being built.
 */

/*
 * Explicit return type for factories that spread `importOriginal()`: the
 * inferred type is the whole mocked module, which declaration emit
 * (`tsc --build`, `emitDeclarationOnly`) cannot name.
 */
type ModuleMock = Promise<Record<string, unknown>>;

export const mockUiKit = async (
  importOriginal: <T>() => Promise<T>,
): ModuleMock => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  Tabs: ({
    tabs,
    onTabChange,
  }: {
    tabs: { id: string; label: string }[];
    onTabChange?: (id: string) => void;
  }) => (
    <div role="tablist">
      {tabs.map((tab) => (
        <button key={tab.id} onClick={() => onTabChange?.(tab.id)}>
          {tab.label}
        </button>
      ))}
    </div>
  ),
  GhostIconButton: ({
    'aria-label': ariaLabel,
    disabled,
    onClick,
  }: {
    'aria-label': string;
    disabled?: boolean;
    onClick?: () => void;
  }) => (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
    />
  ),
  CloseButton: ({
    onClose,
    ariaLabel,
  }: {
    onClose: () => void;
    ariaLabel: string;
  }) => <button onClick={onClose}>{ariaLabel}</button>,
  Skeleton: () => <div>skeleton</div>,
  SkeletonShimmer: ({
    children,
    className,
  }: {
    children?: React.ReactNode;
    className?: string;
  }) => (
    /* Busy like the kit's shimmer, so a test can find the loading region. */
    <div aria-busy="true" className={className}>
      {children}
    </div>
  ),
  SkeletonTone: { Sunken: 'sunken', Base: 'base' },
  SkeletonVariant: { Text: 'text' },
  SKELETON_BAR_CLASS_NAME: 'bar',
  SKELETON_BAR_HEIGHT: 20,
  SKELETON_BAR_WIDTHS: ['70%', '45%', '60%', '85%', '50%'],
  SKELETON_SHORT_BAR_WIDTH: 120,
  InlineSelectTrigger: ({
    label,
    onClick,
  }: {
    label: string;
    onClick?: () => void;
  }) => <button onClick={onClick}>{label}</button>,
  Dropdown: ({
    children,
    open,
    renderOverlay,
  }: {
    children: React.ReactNode;
    open?: boolean;
    renderOverlay?: () => React.ReactNode;
  }) => (
    <div>
      {children}
      {open && renderOverlay?.()}
    </div>
  ),
  DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
  ElementSize: { Small: 'small', Standard: 'standard' },
  Spinner: () => <svg />,
  DangerButton: ({
    label,
    disabled,
    onClick,
  }: {
    label: string;
    disabled?: boolean;
    onClick?: () => void;
  }) => (
    <button className="danger" disabled={disabled} onClick={onClick}>
      {label}
    </button>
  ),
  NeutralButton: ({
    label,
    disabled,
    onClick,
  }: {
    label: string;
    disabled?: boolean;
    onClick?: () => void;
  }) => (
    <button className="neutral" disabled={disabled} onClick={onClick}>
      {label}
    </button>
  ),
  GhostButton: ({
    label,
    disabled,
    onClick,
  }: {
    label: string;
    disabled?: boolean;
    onClick?: () => void;
  }) => (
    <button className="ghost" disabled={disabled} onClick={onClick}>
      {label}
    </button>
  ),
  Accordion: ({
    title,
    children,
  }: {
    title: string;
    children?: React.ReactNode;
  }) => (
    <section>
      <span>{title}</span>
      {children}
    </section>
  ),
});

export const mockTablerIcons = () => ({
  IconCheck: () => <svg />,
  IconChevronLeft: () => <svg />,
  IconChevronDown: () => <svg />,
  IconCopy: () => <svg />,
  IconDownload: () => <svg />,
  IconFolder: () => <svg />,
  IconKey: () => <svg />,
  IconLogin: () => <svg />,
  IconLogout: () => <svg />,
  IconPencil: () => <svg />,
  IconPlayerPlayFilled: () => <svg />,
  IconShare: () => <svg />,
  IconTrashX: () => <svg />,
});

export const mockChatShared = async (
  importOriginal: <T>() => Promise<T>,
): ModuleMock => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  EntityHeader: ({ item }: { item: CatalogItem }) => <div>{item.name}</div>,
});

export const mockStarToggleButton = () => ({
  StarToggleButton: () => <div>Star</div>,
});

export const mockHeader = () => ({
  Header: ({
    item,
    onOpenPublish,
    onDownload,
    isDownloadVisible,
    onDelete,
    onUnshare,
    onRevokeShare,
    isRevokeShareVisible,
    onRepair,
    onRequestLogout,
    onOpenCredentialsManagement,
    onOpenUnpublish,
    isUnpublishVisible,
    hasPublishedFolders,
    isPublishHistoryResolved,
    onRequestPublishHistory,
    renderDetailsIdentity,
  }: {
    item: CatalogItem;
    renderDetailsIdentity?: (props: { item: CatalogItem }) => React.ReactNode;
    onOpenPublish?: () => void;
    onDownload?: (item: CatalogItem) => void;
    isDownloadVisible?: (item: CatalogItem) => boolean;
    onDelete?: () => void;
    onUnshare?: () => void;
    onRevokeShare?: () => void;
    isRevokeShareVisible?: (item: CatalogItem) => boolean;
    onRepair?: (item: CatalogItem) => void;
    onRequestLogout?: () => void;
    onOpenCredentialsManagement?: () => void;
    onOpenUnpublish?: () => void;
    isUnpublishVisible?: (item: CatalogItem) => boolean;
    hasPublishedFolders?: boolean;
    isPublishHistoryResolved?: boolean;
    onRequestPublishHistory?: () => void;
  }) => (
    <>
      {renderDetailsIdentity?.({ item })}
      {isPublishHistoryResolved && <span>PublishHistorySettled</span>}
      <button onClick={onOpenPublish}>Publish</button>
      {/* Stands in for hovering/opening the real Manage menu, which is what
       * starts the panel's publish-history lookup. */}
      <button onClick={onRequestPublishHistory}>ManageMenuIntent</button>
      {onOpenUnpublish &&
        hasPublishedFolders &&
        (isUnpublishVisible?.(item) ?? true) && (
          <button onClick={onOpenUnpublish}>UnpublishTrigger</button>
        )}
      {onDownload && (isDownloadVisible?.(item) ?? true) && (
        <button onClick={() => onDownload(item)}>DownloadTrigger</button>
      )}
      {onDelete && <button onClick={onDelete}>DeleteTrigger</button>}
      {onUnshare && <button onClick={onUnshare}>UnshareTrigger</button>}
      {onRevokeShare && (isRevokeShareVisible?.(item) ?? true) && (
        <button onClick={onRevokeShare}>RevokeShareTrigger</button>
      )}
      {onRepair && (
        <button onClick={() => onRepair(item)}>RepairTrigger</button>
      )}
      {onRequestLogout && (
        <button onClick={onRequestLogout}>LogoutTrigger</button>
      )}
      {onOpenCredentialsManagement && (
        <button onClick={onOpenCredentialsManagement}>
          ManageCredentialsTrigger
        </button>
      )}
    </>
  ),
});

export const mockCredentialsBanner = () => ({
  CredentialsBanner: ({ state }: { state: string }) => (
    <div>CredentialsBanner:{state}</div>
  ),
});

export const mockCredentialsManagementPanel = () => ({
  CredentialsManagementPanel: ({
    onRequestDeleteApiKey,
    onRequestLogout,
  }: {
    onRequestDeleteApiKey?: (level: CredentialsLevel) => void;
    onRequestLogout?: (level: CredentialsLevel) => void;
  }) => (
    <div>
      CredentialsManagementPanel
      {onRequestDeleteApiKey && (
        <button onClick={() => onRequestDeleteApiKey(CredentialsLevel.Global)}>
          DeleteApiKeyTrigger
        </button>
      )}
      {onRequestLogout && (
        <button onClick={() => onRequestLogout(CredentialsLevel.Global)}>
          ManagementLogoutTrigger
        </button>
      )}
    </div>
  ),
});

export const mockAboutTab = () => ({
  AboutTab: ({ footer }: { footer?: React.ReactNode }) => (
    <div>
      about content
      {footer}
    </div>
  ),
});

export const mockPricing = () => ({
  Pricing: () => <div>Pricing</div>,
});

export const mockLimitsTab = () => ({
  LimitsTab: () => <div>Limits content</div>,
});

export const mockTools = () => ({
  Tools: ({ labels }: { labels?: Partial<ToolsLabels> }) => (
    <div
      data-testid="tools-tab"
      data-search-placeholder={labels?.searchPlaceholder}
      data-tool-count={labels?.toolCount?.(1)}
    >
      Tools
    </div>
  ),
});

export const mockApiDetails = () => ({
  ApiDetails: ({ endpointSectionLabel }: { endpointSectionLabel?: string }) => (
    <div>
      {endpointSectionLabel != null ? `Api:${endpointSectionLabel}` : 'Api'}
    </div>
  ),
});

export const mockPublishPanel = async (
  importOriginal: <T>() => Promise<T>,
): ModuleMock => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-publish-panel')>();
  return {
    ...actual,
    PublishPanel: ({
      onChangeFolderClick,
      onPendingFolderPathChange,
      onCreateFolder,
      author,
      onAuthorChange,
      publishCredentials,
      onPublishCredentialsChange,
      allowReplace,
      isTargetTaken,
      isTargetChecking,
      dependencies,
      versionHistory,
      getDisabledReason,
      canCreateFolderIn,
      isDirectWrite,
      directUnavailableNote,
      blockedReason,
      labels,
      rules,
      onRulesChange,
      ruleSourceOptions,
      isRulesLoading,
      hasRulesLoadError,
    }: {
      rules?: PublicationRule[];
      onRulesChange?: (rules: PublicationRule[]) => void;
      ruleSourceOptions?: string[];
      isRulesLoading?: boolean;
      hasRulesLoadError?: boolean;
      labels?: { directWriteNote?: string };
      isDirectWrite?: boolean;
      directUnavailableNote?: string;
      blockedReason?: { title: string; message: string };
      getDisabledReason?: (destination: {
        rootKey: string;
        path: string[];
      }) => string | undefined;
      canCreateFolderIn?: (destination: {
        rootKey: string;
        path: string[];
      }) => boolean;
      allowReplace?: boolean;
      isTargetTaken?: boolean;
      isTargetChecking?: boolean;
      dependencies?: PublishDependency[];
      versionHistory?: { rows: { id: string; version: string }[] };
      onChangeFolderClick: () => void;
      onPendingFolderPathChange: (path: string[]) => void;
      onCreateFolder: (parentPath: string[], name: string) => Promise<void>;
      author?: string;
      onAuthorChange?: (author: string) => void;
      publishCredentials?: boolean;
      onPublishCredentialsChange?: (value: boolean) => void;
    }) => (
      <div>
        <span>Publish panel</span>
        <span>
          disabledReason:
          {getDisabledReason?.({ rootKey: '', path: ['Acme', 'Secret'] }) ??
            'none'}
        </span>
        <span>
          canCreateIn:
          {String(
            canCreateFolderIn?.({ rootKey: '', path: ['Shared'] }) ?? 'any',
          )}
        </span>
        <span>ruleSourceOptions:{(ruleSourceOptions ?? []).join(',')}</span>
        {onRulesChange != null && (
          <span>rules:{(rules ?? []).map((r) => r.source).join(',')}</span>
        )}
        <span>rulesLoading:{String(isRulesLoading)}</span>
        <span>rulesLoadError:{String(hasRulesLoadError)}</span>
        {onRulesChange != null && (
          <button
            onClick={() =>
              onRulesChange([
                ...(rules ?? []),
                {
                  source: 'role',
                  function: actual.PublicationRuleFunction.Contain,
                  targets: ['engineering'],
                },
              ])
            }
          >
            Add mock rule
          </button>
        )}
        <span>panelAllowReplace:{String(allowReplace)}</span>
        <span>targetTaken:{String(isTargetTaken)}</span>
        <span>targetChecking:{String(isTargetChecking)}</span>
        <span>direct:{String(isDirectWrite)}</span>
        <span>directNote:{labels?.directWriteNote ?? 'none'}</span>
        {directUnavailableNote != null && (
          <span>note:{directUnavailableNote}</span>
        )}
        {blockedReason != null && (
          <span>
            blocked:{blockedReason.title}|{blockedReason.message}
          </span>
        )}
        <span>
          dependencies:
          {dependencies == null
            ? 'none'
            : dependencies.map((dependency) => dependency.name).join(',')}
        </span>
        <span>
          versionHistory:
          {versionHistory == null
            ? 'none'
            : versionHistory.rows.map((row) => row.version).join(',')}
        </span>
        {onAuthorChange != null && (
          <>
            <span>author:{author}</span>
            <button onClick={() => onAuthorChange('DIAL Team')}>
              Set author
            </button>
          </>
        )}
        {onPublishCredentialsChange != null && (
          <button
            onClick={() =>
              onPublishCredentialsChange(publishCredentials !== true)
            }
          >
            Toggle credentials:{String(publishCredentials)}
          </button>
        )}
        <button
          onClick={() => {
            onChangeFolderClick();
            onPendingFolderPathChange(['Shared']);
          }}
        >
          Select Shared
        </button>
        <button onClick={() => void onCreateFolder(['Shared'], 'New')}>
          Create folder
        </button>
      </div>
    ),
    PublishFooter: ({
      onCancel,
      onSubmit,
      allowReplace,
      isSubmitDisabled,
      onSelectFolder,
    }: {
      onCancel: () => void;
      onSubmit: () => void;
      allowReplace?: boolean;
      isSubmitDisabled?: boolean;
      onSelectFolder?: () => void;
    }) => (
      <div>
        <span>footerAllowReplace:{String(allowReplace)}</span>
        <span>submitDisabled:{String(isSubmitDisabled)}</span>
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onSelectFolder}>Confirm folder</button>
        <button onClick={onSubmit}>Submit</button>
      </div>
    ),
  };
};
