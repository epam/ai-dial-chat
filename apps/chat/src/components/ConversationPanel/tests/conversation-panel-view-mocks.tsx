import {
  cloneElement,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { vi } from 'vitest';

/*
 * Shared `vi.mock` factories and mock state for the
 * `ConversationPanelView.*.spec.tsx` files. Each spec keeps its own `vi.mock`
 * line per path and delegates the factory body here:
 *
 *   vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
 *     (await import('./conversation-panel-view-mocks')).mockUiKit(importOriginal),
 *   );
 *
 * The state the factories close over (render counters, props logs, the
 * recipients-count spy, the deployments value, `useIsMobile` and `navigate`)
 * is a module-level singleton, so the specs import and read or write the same
 * objects the mocked modules see. This module imports only `react`, `vitest`
 * and types: it never statically imports a module the specs mock, nor
 * `ConversationPanelView`.
 */

type ImportOriginal = <T>() => Promise<T>;

/*
 * Explicit return type for factories that spread `importOriginal()`: the
 * inferred type is the whole mocked module, which declaration emit
 * (`tsc --build`, `emitDeclarationOnly`) cannot name.
 */
type ModuleMock = Promise<Record<string, unknown>>;

/* Counts renders of the mocked lib panel, which stays `memo`-wrapped like the real one. */
export const panelRenderCount = { current: 0 };
/* Props of every render of the mocked lib panel, to compare identities across renders. */
/* The visible-ID callback each mounted mock panel received, in mount order. */
export const visibleIdsCallbacks: Array<(ids: string[]) => void> = [];
export const panelPropsLog: Array<{
  conversations?: unknown;
  getActions?: unknown;
  isLoading?: boolean;
  loadingLabel?: string;
  pinnedProjectsLoadingLabel?: string;
  pinnedProjects?: { isLoading?: boolean };
}> = [];
export const getShareRecipientsCount = vi.fn();
/* A stable value, like the provider's state-backed `items`. */
export const deploymentsValue = {
  items: [] as { id: string; isHidden?: boolean }[],
  selectedItemId: null as string | null,
};
export const mockUseIsMobile = vi.fn(() => false);
export const mockNavigate = vi.fn();

/* Components here render without AppConfigProvider; resolve icons without a themes base URL. */
export const mockUseResolveCatalogIconUrl = async () => {
  const { resolveCatalogIconUrl } = await import('../../../utils/icon-path');
  return { useResolveCatalogIconUrl: () => resolveCatalogIconUrl };
};

export const mockConversationPanel = async (
  importOriginal: ImportOriginal,
): ModuleMock => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-conversation-panel')>();
  const { memo } = await import('react');
  return {
    ...actual,
    ConversationListSection: memo(
      ({
        conversations: panelConversations,
        getActions,
        onActionMenuOpen,
        listClassName: className,
        headerActions,
        onVisibleConversationIdsChange,
        isLoading,
        labels,
        pinnedProjects,
      }: {
        isLoading?: boolean;
        labels?: { loadingLabel?: string; pinnedProjectsLoadingLabel?: string };
        pinnedProjects?: { isLoading?: boolean };
        onVisibleConversationIdsChange?: (ids: string[]) => void;
        headerActions?: ReactNode;
        listClassName?: string;
        conversations?: Array<{
          id: string;
          isUnread?: boolean;
          leadingIcon?: ReactNode;
        }>;
        getActions?: (item: { id: string }) => Array<{
          key: string;
          label: ReactNode;
          onClick?: () => void;
          children?: Array<{
            key: string;
            label: ReactNode;
            onClick?: () => void;
          }>;
        }>;
        onActionMenuOpen?: (
          item: { id: string },
          trigger: HTMLButtonElement,
        ) => void;
      }) => {
        panelRenderCount.current += 1;
        panelPropsLog.push({
          conversations: panelConversations,
          getActions,
          isLoading,
          loadingLabel: labels?.loadingLabel,
          pinnedProjectsLoadingLabel: labels?.pinnedProjectsLoadingLabel,
          pinnedProjects,
        });
        if (
          onVisibleConversationIdsChange &&
          !visibleIdsCallbacks.includes(onVisibleConversationIdsChange)
        ) {
          visibleIdsCallbacks.push(onVisibleConversationIdsChange);
        }
        return (
          <div
            role="region"
            aria-label="conversation panel"
            className={className}
          >
            {headerActions}
            {panelConversations?.map((item) => {
              /* Captures the trigger button via a ref callback instead of looking
             it up through the DOM, so the mock stays within React APIs. */
              let triggerRef: HTMLButtonElement | null = null;

              return (
                <div key={item.id}>
                  <button
                    ref={(node) => {
                      triggerRef = node;
                    }}
                    id={`action-trigger-${item.id}`}
                    aria-label={`action trigger ${item.id}`}
                    onClick={(event) =>
                      onActionMenuOpen?.(item, event.currentTarget)
                    }
                  />
                  {item.isUnread && (
                    <span aria-label={`unread indicator ${item.id}`} />
                  )}
                  {item.leadingIcon && (
                    <span data-testid={`leading icon ${item.id}`}>
                      {item.leadingIcon}
                    </span>
                  )}
                  {(getActions?.(item) ?? []).map((action) =>
                    action.children ? (
                      // Simulates the hover-revealed submenu: children render as sibling buttons.
                      <div key={action.key}>
                        <span>{action.label}</span>
                        {action.children.map((child) => (
                          <button key={child.key} onClick={child.onClick}>
                            {child.label}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <button
                        key={action.key}
                        onClick={() => {
                          if (triggerRef) onActionMenuOpen?.(item, triggerRef);
                          action.onClick?.();
                        }}
                      >
                        {action.label}
                      </button>
                    ),
                  )}
                </div>
              );
            })}
          </div>
        );
      },
    ),
  };
};

export const mockUiKit = async (importOriginal: ImportOriginal): ModuleMock => {
  const actual = await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return {
    ...actual,
    ConfirmationPopup: ({
      open,
      header,
      confirmLabel,
      cancelLabel,
      description,
      onConfirm,
      onCancel,
      onClose,
      isLoading,
      disableConfirmButton,
    }: {
      open: boolean;
      header: string;
      confirmLabel: string;
      cancelLabel: string;
      description?: ReactNode;
      onConfirm: () => void;
      onCancel?: () => void;
      onClose?: () => void;
      isLoading?: boolean;
      disableConfirmButton?: boolean;
    }) => {
      if (!open) return null;
      return (
        <div role="dialog">
          <h2>{header}</h2>
          <div>{description}</div>
          <button
            disabled={!!disableConfirmButton || !!isLoading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
          <button onClick={onCancel ?? onClose}>{cancelLabel}</button>
        </div>
      );
    },
    Dropdown: ({
      children,
      items,
    }: {
      children: ReactElement<{ onClick?: () => void }>;
      items: Array<{
        key: string;
        label: ReactNode;
        disabled?: boolean;
        onClick: () => void;
      }>;
    }) => {
      const [isOpen, setIsOpen] = useState(false);
      return (
        <div>
          {cloneElement(children, {
            onClick: () => setIsOpen((value) => !value),
          })}
          {isOpen &&
            items.map((item) => (
              <button
                key={item.key}
                disabled={item.disabled}
                onClick={item.onClick}
              >
                {item.label}
              </button>
            ))}
        </div>
      );
    },
    ErrorMessageNotification: ({
      message,
      onClose,
      closable,
    }: {
      message: string;
      onClose?: () => void;
      closable?: boolean;
    }) => (
      <div role="alert">
        {message}
        {closable && <button onClick={onClose}>Close notification</button>}
      </div>
    ),
    Popup: ({
      open,
      header,
      children,
      onClose,
      footer,
      mainButtons,
    }: {
      open: boolean;
      header?: ReactNode;
      children?: ReactNode;
      onClose?: () => void;
      footer?: ReactNode;
      mainButtons?: Array<{
        label: ReactNode;
        disabled?: boolean;
        onClick?: () => void;
      }>;
    }) => {
      if (!open) return null;
      return (
        <div
          role="dialog"
          aria-label={typeof header === 'string' ? header : undefined}
        >
          {header && <h2>{header}</h2>}
          <button aria-label="Close popup" onClick={onClose} />
          {children}
          {footer}
          {mainButtons?.map((button, index) => (
            <button
              key={index}
              disabled={button.disabled}
              onClick={button.onClick}
            >
              {button.label}
            </button>
          ))}
        </div>
      );
    },
  };
};

export const mockTablerIcons = () => ({
  createReactComponent: () => () => null,
  IconClockHour3: () => null,
  IconCopy: () => null,
  IconDotsVertical: () => null,
  IconDownload: () => null,
  IconFileArrowLeft: () => null,
  IconFileArrowRight: () => null,
  IconListCheck: () => null,
  IconMessageCircle: () => null,
  IconPencilMinus: () => null,
  IconPin: () => null,
  IconPinnedFilled: () => null,
  IconShare: () => null,
  IconTrashX: () => null,
  IconUserOff: () => null,
  IconWorldShare: () => null,
  IconWorldOff: () => null,
  IconAlertCircleFilled: () => null,
  IconAlertTriangleFilled: () => null,
  IconCheck: () => null,
  IconFile: () => null,
  IconFileZip: () => null,
  IconJson: () => null,
  IconChevronDown: () => null,
  IconChevronRight: () => null,
  IconChevronUp: () => null,
  IconCircleCheckFilled: () => null,
  IconRefresh: () => null,
  IconSparkles: () => null,
  IconX: () => null,
});

export const mockReactI18next = async () => {
  const { default: en } = await import('../../../i18n/locales/en.json');
  const { createInstance } = await import('i18next');
  const warningI18n = createInstance();
  await warningI18n.init({
    lng: 'en',
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  const translatedKeys = new Set([
    'conversationPanel.draftLabel',
    'conversationPanel.rename.renameTitle',
    'conversationPanel.rename.renameInputPlaceholder',
    'conversationPanel.rename.renameWithAiLabel',
    'conversationPanel.rename.renameWithAiError',
    'conversationPanel.rename.renameTitleTooLong',
    'conversationExport.queueTitle',
    'conversationExport.cancelJobAriaLabel',
    'conversationExport.jobProgressAriaLabel',
    'conversationExport.canceledLabel',
    'conversationExport.errorFileTooLarge',
    'conversationExport.errorUnknown',
    'conversationExport.collapseQueueAriaLabel',
    'conversationExport.expandQueueAriaLabel',
    'conversationExport.closeQueueAriaLabel',
    'conversationImport.queueTitle',
    'conversationImport.cancelJobAriaLabel',
    'conversationImport.jobProgressAriaLabel',
    'conversationImport.errorUnknown',
  ]);

  const resolveTranslation = (key: string): string | undefined => {
    const value = key.split('.').reduce<unknown>((current, segment) => {
      if (typeof current !== 'object' || current === null) return undefined;
      return (current as Record<string, unknown>)[segment];
    }, en);

    return typeof value === 'string' ? value : undefined;
  };

  /* One stable `t`, like react-i18next's own, so memos keyed on it hold. */
  const t = (
    key: string,
    params?: {
      title?: string;
      fileName?: string;
      count?: number;
      names?: string;
    },
  ) => {
    if (
      key === 'conversationImport.warningAttachmentSkipped' ||
      key === 'conversationImport.jobWarningAttachmentSkipped' ||
      key === 'conversationImport.nameListWithRest'
    ) {
      return warningI18n.t(key, params);
    }
    if (!translatedKeys.has(key)) return key;

    const { count } = params ?? {};
    const plural =
      count === undefined
        ? undefined
        : resolveTranslation(`${key}_${count === 1 ? 'one' : 'other'}`);

    return (plural ?? resolveTranslation(key) ?? key)
      .replace('{{title}}', params?.title ?? '')
      .replace('{{fileName}}', params?.fileName ?? '')
      .replace('{{count}}', String(count ?? ''));
  };
  const translation = { t, i18n: { language: 'en' } };

  return {
    useTranslation: () => translation,
    /* Mirrors the suite-wide mock: the key itself, no markup. */
    Trans: ({ i18nKey }: { i18nKey?: string }) => i18nKey ?? null,
  };
};

export const mockReactRouter = () => ({
  useNavigate: () => mockNavigate,
});

export const mockConversationPublishApi = () => ({
  getConversationPublishHistory: vi.fn().mockResolvedValue([]),
  unpublishConversation: vi.fn().mockResolvedValue({
    path: 'conversations/bucket-123/conv1',
    folderPath: 'Organization/Shared chats',
    requestedAt: '2026-08-13T10:00:00.000Z',
    requestedBy: 'Test User',
  }),
});

/* Whether the mocked pinned-project adapter reports its first load as pending. */
export const pinnedProjectsPanelState = { isLoading: false };

/* The pinned-project tree has its own adapter spec; here it stays empty, or holds its first load. */
export const mockUsePinnedProjectsPanel = () => ({
  usePinnedProjectsPanel: () => ({
    pinnedProjects: pinnedProjectsPanelState.isLoading
      ? {
          projects: [],
          onSelectProject: () => undefined,
          onSelectConversation: () => undefined,
          onSeeAll: () => undefined,
          isLoading: true,
          loadingCount: 1,
        }
      : undefined,
    activeConversationId: undefined,
    actionOverlay: {},
  }),
});

export const mockPinnedProjectActionOverlays = () => ({ default: () => null });

export const mockApiClient = () => ({
  shareApi: { getShareRecipientsCount },
  conversationsApi: {},
  filesApi: {},
});

export const mockDeploymentsContext = () => ({
  useDeployments: () => deploymentsValue,
});

export const mockChatShared = async (
  importOriginal: ImportOriginal,
): ModuleMock => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsMobile: mockUseIsMobile,
});

export const mockRoutes = () => ({
  getConversationRoute: (id: string) => `/conversations/${id}`,
  normalizeConversationId: (id: string) => id,
});

export const mockIconPath = () => ({
  resolveCatalogIconUrl: (url: string) => url,
});

export const mockLoadPublishConversationPanel = async (
  importOriginal: ImportOriginal,
): ModuleMock => ({
  ...(await importOriginal<
    typeof import('../../PublishConversationPanelContainer/load-publish-conversation-panel')
  >()),
  preloadPublishConversationPanel: vi.fn(),
});

export const mockPublishConversationPanelContainer = () => ({
  default: ({
    conversationPath,
    conversationTitle,
    onClose,
    returnFocusRef,
  }: {
    conversationPath: string;
    conversationTitle: string;
    onClose: () => void;
    returnFocusRef?: { current: HTMLElement | null };
  }) => (
    <div role="dialog" aria-label="publish conversation">
      <span>{conversationPath}</span>
      <span>{conversationTitle}</span>
      <span>{returnFocusRef?.current?.getAttribute('aria-label')}</span>
      <button onClick={onClose}>Close</button>
    </div>
  ),
});

export const mockConversationTransfer = async (
  importOriginal: ImportOriginal,
): ModuleMock => {
  const actual =
    await importOriginal<
      typeof import('@epam/ai-dial-chat-hooks/conversation-transfer')
    >();
  return {
    ...actual,
    useConversationExport: vi.fn(),
    useConversationImport: vi.fn(),
  };
};

/** Mutable session state of the mocked `useUser`; a spec sets `isAdmin` and resets it after. */
export const mockSessionUser = { isAdmin: false };

export const mockUserContext = () => ({
  useUser: () => ({
    user: { bucket: 'bucket', isAdmin: mockSessionUser.isAdmin },
  }),
});

/** Org-unit rights the mocked `useOrgUnitsContext` returns; a spec replaces the fields it needs. */
export const mockOrgUnitsState = {
  status: 'idle',
  hasAdminAccess: false,
  ensureUnits: vi.fn(),
  refreshUnits: vi.fn(),
  canApprovePublicationsAt: vi.fn((_path: string) => false),
  isInsideOrgUnit: vi.fn((_path: string) => false),
};

export const mockOrgUnitsContext = () => ({
  useOrgUnitsContext: () => mockOrgUnitsState,
});

export const mockGetConversationSource = () => ({
  getConversationSource: () => undefined,
});

export const mockShareConversationPopoverContainer = () => ({
  default: ({
    conversationPath,
    onClose,
  }: {
    conversationPath: string;
    onClose: () => void;
  }) => (
    <div aria-label="share conversation">
      <span>{conversationPath}</span>
      <button onClick={onClose}>Close share</button>
    </div>
  ),
});
