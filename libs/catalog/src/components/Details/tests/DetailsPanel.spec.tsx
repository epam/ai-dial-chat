import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  PublishDependency,
  PublishDependencyType,
  PublishFolderNode,
  PublishHistoryEntry,
} from '@epam/ai-dial-publish-panel';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '../../../models/catalog-item';
import type {
  CatalogContentFilePreview,
  CatalogContentTreeNode,
  ToolsLabels,
} from '../../../models/item-details-data';
import {
  CatalogContentNodeType,
  CatalogContentPreviewType,
} from '../../../types/catalog-content-type';
import {
  CredentialsLevel,
  CredentialStatus,
  ToolsetAuthenticationType,
} from '../../../types/toolset-auth';
import { DetailsPanel } from '../DetailsPanel';

/* jsdom has no layout; report every table as wider than its scroll container
 * so `MarkdownTable` exposes its labelled scroll region. */
const mockOverflowingTables = () => {
  vi.spyOn(HTMLDivElement.prototype, 'scrollWidth', 'get').mockReturnValue(400);
  vi.spyOn(HTMLDivElement.prototype, 'clientWidth', 'get').mockReturnValue(200);
  vi.spyOn(HTMLDivElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    right: 200,
  } as DOMRect);
  vi.spyOn(HTMLTableElement.prototype, 'getBoundingClientRect').mockReturnValue(
    { left: 0, right: 400 } as DOMRect,
  );
};

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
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
  }) => <div className={className}>{children}</div>,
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
}));
vi.mock('@tabler/icons-react', () => ({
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
}));
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  EntityHeader: ({ item }: { item: CatalogItem }) => <div>{item.name}</div>,
}));
vi.mock('../../StarToggleButton/StarToggleButton', () => ({
  StarToggleButton: () => <div>Star</div>,
}));
vi.mock('../Header/Header', () => ({
  Header: ({
    item,
    onOpenPublish,
    onDownload,
    isDownloadVisible,
    onDelete,
    onUnshare,
    onRevokeShare,
    isRevokeShareVisible,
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
}));
vi.mock('../Credentials/CredentialsBanner/CredentialsBanner', () => ({
  CredentialsBanner: ({ state }: { state: string }) => (
    <div>CredentialsBanner:{state}</div>
  ),
}));
vi.mock(
  '../Credentials/CredentialsManagementPanel/CredentialsManagementPanel',
  () => ({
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
          <button
            onClick={() => onRequestDeleteApiKey(CredentialsLevel.Global)}
          >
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
  }),
);
vi.mock('../TabsContent/About', () => ({
  AboutTab: ({ footer }: { footer?: React.ReactNode }) => (
    <div>
      about content
      {footer}
    </div>
  ),
}));
vi.mock('../TabsContent/Pricing', () => ({
  Pricing: () => <div>Pricing</div>,
}));
vi.mock('../TabsContent/Limits/Limits', () => ({
  LimitsTab: () => <div>Limits content</div>,
}));
vi.mock('../TabsContent/Tools/Tools', () => ({
  Tools: ({ labels }: { labels?: Partial<ToolsLabels> }) => (
    <div
      data-testid="tools-tab"
      data-search-placeholder={labels?.searchPlaceholder}
      data-tool-count={labels?.toolCount?.(1)}
    >
      Tools
    </div>
  ),
}));
vi.mock('../ApiDetails', () => ({
  ApiDetails: ({ endpointSectionLabel }: { endpointSectionLabel?: string }) => (
    <div>
      {endpointSectionLabel != null ? `Api:${endpointSectionLabel}` : 'Api'}
    </div>
  ),
}));
vi.mock('@epam/ai-dial-publish-panel', async (importOriginal) => {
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
      labels,
    }: {
      labels?: { directWriteNote?: string };
      isDirectWrite?: boolean;
      directUnavailableNote?: string;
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
        <span>panelAllowReplace:{String(allowReplace)}</span>
        <span>targetTaken:{String(isTargetTaken)}</span>
        <span>targetChecking:{String(isTargetChecking)}</span>
        <span>direct:{String(isDirectWrite)}</span>
        <span>directNote:{labels?.directWriteNote ?? 'none'}</span>
        {directUnavailableNote != null && (
          <span>note:{directUnavailableNote}</span>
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
      onSelectFolder,
    }: {
      onCancel: () => void;
      onSubmit: () => void;
      allowReplace?: boolean;
      onSelectFolder?: () => void;
    }) => (
      <div>
        <span>footerAllowReplace:{String(allowReplace)}</span>
        <button onClick={onCancel}>Cancel</button>
        <button onClick={onSelectFolder}>Confirm folder</button>
        <button onClick={onSubmit}>Submit</button>
      </div>
    ),
  };
});

const item: CatalogItem = {
  id: '1',
  type: CatalogEntityType.Model,
  name: 'GPT-4o',
  version: '1.0',
  lastUsed: 'now',
  description: '',
  folder: [],
  topics: [],
};

const folderItems: PublishFolderNode[] = [{ path: ['Shared'], name: 'Shared' }];

const makeItem = (overrides: Partial<CatalogItem> = {}): CatalogItem => ({
  id: '1',
  type: CatalogEntityType.Model,
  name: 'Claude',
  version: '1',
  lastUsed: 'now',
  description: '',
  folder: [],
  topics: [],
  ...overrides,
});

const renderPanel = (props?: Partial<ComponentProps<typeof DetailsPanel>>) =>
  render(
    <DetailsPanel
      item={item}
      isOpen
      onClose={vi.fn()}
      publishFolderItems={folderItems}
      onPublish={vi.fn().mockResolvedValue(undefined)}
      {...props}
    />,
  );

const toolsetWithCredentials = (
  credentials: CatalogItem['credentials'],
): CatalogItem => makeItem({ type: CatalogEntityType.Toolset, credentials });

/* The mocked body drills into the folder view and picks Shared; the footer's Select commits it. */
const selectSharedFolder = async () => {
  await userEvent.click(screen.getByRole('button', { name: 'Select Shared' }));
  await userEvent.click(screen.getByRole('button', { name: 'Confirm folder' }));
};

const openPublish = async () =>
  userEvent.click(screen.getByRole('button', { name: 'Publish' }));

const credentialsToggle = () =>
  screen.queryByRole('button', { name: /^Toggle credentials:/ });

describe('DetailsPanel — republishing an existing version', () => {
  it('tells the publish panel and footer that an existing version cannot be replaced', async () => {
    renderPanel({ item: makeItem({ type: CatalogEntityType.Toolset }) });
    await openPublish();

    expect(screen.getByText('panelAllowReplace:false')).toBeTruthy();
    expect(screen.getByText('footerAllowReplace:false')).toBeTruthy();
  });
});

describe('DetailsPanel — a taken published path', () => {
  const selectFolder = async () => {
    await openPublish();
    await selectSharedFolder();
  };

  it('asks the host about the selected folder and shows the answer on the publish panel', async () => {
    const onCheckTargetExists = vi.fn().mockResolvedValue(true);
    const target = makeItem({ type: CatalogEntityType.Toolset });
    renderPanel({ item: target, onCheckTargetExists });

    await selectFolder();

    expect(await screen.findByText('targetTaken:true')).toBeTruthy();
    expect(onCheckTargetExists).toHaveBeenCalledWith(target, ['Shared']);
  });

  it('shows no taken target when the host does not check', async () => {
    renderPanel({ item: makeItem({ type: CatalogEntityType.Toolset }) });

    await selectFolder();

    expect(screen.getByText('targetTaken:false')).toBeTruthy();
    expect(screen.getByText('targetChecking:false')).toBeTruthy();
  });

  it('marks the target taken instead of failing when the publish is rejected as a taken path', async () => {
    class TakenError extends Error {}
    const onPublishError = vi.fn();
    renderPanel({
      item: makeItem({ type: CatalogEntityType.Toolset }),
      onPublish: vi.fn().mockRejectedValue(new TakenError()),
      isTargetTakenError: (error) => error instanceof TakenError,
      onPublishError,
    });
    await selectFolder();

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(await screen.findByText('targetTaken:true')).toBeTruthy();
    expect(onPublishError).toHaveBeenCalledTimes(1);
  });
});

describe('DetailsPanel — direct publish', () => {
  const dependency = (name: string): PublishDependency => ({
    id: `toolsets/b/${name}`,
    name,
    type: PublishDependencyType.Toolset,
    location: '',
  });
  const selectFolder = async () => {
    await openPublish();
    await selectSharedFolder();
  };

  it('writes directly, with no request, when the host allows it for the folder', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const onPublishDirectly = vi.fn().mockResolvedValue(undefined);
    const onPublishSuccess = vi.fn();
    const canPublishDirectlyTo = vi.fn().mockReturnValue(true);
    renderPanel({
      onPublish,
      onPublishDirectly,
      onPublishSuccess,
      canPublishDirectlyTo,
    });

    await selectFolder();
    expect(screen.getByText('direct:true')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublishDirectly).toHaveBeenCalledWith(item, ['Shared']);
    expect(onPublish).not.toHaveBeenCalled();
    expect(onPublishSuccess).toHaveBeenCalledWith(item, ['Shared'], true);
    expect(canPublishDirectlyTo).toHaveBeenCalledWith(item, ['Shared'], []);
  });

  it('passes the direct-write note only for an item that would offer the credentials opt-in', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.OAuth,
        globalStatus: CredentialStatus.SignedIn,
      }),
      publishLabels: { directWriteNote: 'No credentials are shared.' },
    });

    await openPublish();

    expect(
      screen.getByText('directNote:No credentials are shared.'),
    ).toBeTruthy();
  });

  it('withholds the direct-write note from an item with no credentials to share', async () => {
    renderPanel({
      publishLabels: { directWriteNote: 'No credentials are shared.' },
    });

    await openPublish();

    expect(screen.getByText('directNote:none')).toBeTruthy();
  });

  it('files a request when the host refuses the folder', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const onPublishDirectly = vi.fn();
    renderPanel({
      onPublish,
      onPublishDirectly,
      canPublishDirectlyTo: () => false,
    });

    await selectFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(screen.queryByText('direct:true')).toBeNull();
    expect(onPublish).toHaveBeenCalledOnce();
    expect(onPublishDirectly).not.toHaveBeenCalled();
  });

  it('changes nothing when the direct props are omitted', async () => {
    renderPanel();

    await selectFolder();

    expect(screen.getByText('direct:false')).toBeTruthy();
  });

  it('waits for the dependency list before offering the direct path and hands it to the host', async () => {
    let resolveList: (list: PublishDependency[]) => void = () => undefined;
    const getPublishDependencies = vi.fn(
      () =>
        new Promise<PublishDependency[]>((resolve) => {
          resolveList = resolve;
        }),
    );
    const canPublishDirectlyTo = vi.fn().mockReturnValue(true);
    renderPanel({
      getPublishDependencies,
      canPublishDirectlyTo,
      onPublishDirectly: vi.fn(),
    });

    await selectFolder();
    expect(screen.getByText('direct:false')).toBeTruthy();
    expect(canPublishDirectlyTo).not.toHaveBeenCalled();

    await act(async () => resolveList([dependency('Tools')]));

    expect(await screen.findByText('direct:true')).toBeTruthy();
    expect(canPublishDirectlyTo).toHaveBeenCalledWith(
      item,
      ['Shared'],
      [dependency('Tools')],
    );
  });

  it('settles on the direct path when the dependency lookup fails', async () => {
    renderPanel({
      getPublishDependencies: vi.fn().mockRejectedValue(new Error('offline')),
      canPublishDirectlyTo: () => true,
      onPublishDirectly: vi.fn(),
    });

    await selectFolder();

    expect(await screen.findByText('direct:true')).toBeTruthy();
  });

  it('shows the host note when a request is filed instead, and not for a direct folder', async () => {
    const getPublishDirectUnavailableNote = vi
      .fn()
      .mockReturnValue('Toolsets are missing; a request is sent.');
    renderPanel({
      canPublishDirectlyTo: () => false,
      onPublishDirectly: vi.fn(),
      getPublishDirectUnavailableNote,
    });

    await selectFolder();

    expect(
      await screen.findByText('note:Toolsets are missing; a request is sent.'),
    ).toBeTruthy();
  });

  it('shows no note while the folder is a direct destination', async () => {
    renderPanel({
      canPublishDirectlyTo: () => true,
      onPublishDirectly: vi.fn(),
      getPublishDirectUnavailableNote: () => 'never shown',
    });

    await selectFolder();

    expect(screen.queryByText(/^note:/)).toBeNull();
  });
});

describe('DetailsPanel — private dependencies', () => {
  const dependency = (name: string): PublishDependency => ({
    id: `prompts/b/${name}`,
    name,
    type: PublishDependencyType.Prompt,
    location: '',
  });

  it('passes the resolved dependencies to the publish panel when Publish opens', async () => {
    const getPublishDependencies = vi
      .fn()
      .mockResolvedValue([dependency('Greeting')]);
    renderPanel({ getPublishDependencies });

    await openPublish();

    expect(await screen.findByText('dependencies:Greeting')).toBeTruthy();
    expect(getPublishDependencies).toHaveBeenCalledWith(item);
  });

  it('does not look dependencies up before Publish opens', () => {
    const getPublishDependencies = vi.fn().mockResolvedValue([]);
    renderPanel({ getPublishDependencies });

    expect(getPublishDependencies).not.toHaveBeenCalled();
  });

  it('shows an empty list and no error when the lookup rejects', async () => {
    const getPublishDependencies = vi
      .fn()
      .mockRejectedValue(new Error('offline'));
    renderPanel({ getPublishDependencies });

    await openPublish();

    await waitFor(() => expect(getPublishDependencies).toHaveBeenCalledOnce());
    expect(screen.getByText('dependencies:')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('hands the panel no list when the host supplies no lookup', async () => {
    renderPanel();

    await openPublish();

    expect(screen.getByText('dependencies:none')).toBeTruthy();
  });

  it("never shows one item's list for another item", async () => {
    let resolveFirst: (list: PublishDependency[]) => void = () => {
      /* replaced synchronously by the promise executor below */
    };
    const getPublishDependencies = vi.fn(
      (requested: CatalogItem): Promise<PublishDependency[]> =>
        requested.id === item.id
          ? new Promise<PublishDependency[]>((resolve) => {
              resolveFirst = resolve;
            })
          : Promise.resolve([dependency('Other')]),
    );
    const { rerender } = renderPanel({ getPublishDependencies });
    await openPublish();

    rerender(
      <DetailsPanel
        item={makeItem({ id: '2', name: 'Second' })}
        isOpen
        onClose={vi.fn()}
        publishFolderItems={folderItems}
        onPublish={vi.fn().mockResolvedValue(undefined)}
        getPublishDependencies={getPublishDependencies}
      />,
    );
    await openPublish();
    expect(await screen.findByText('dependencies:Other')).toBeTruthy();
    await act(async () => resolveFirst([dependency('Stale')]));

    expect(screen.getByText('dependencies:Other')).toBeTruthy();
    expect(screen.queryByText('dependencies:Stale')).toBeNull();
  });
});

describe('DetailsPanel — publish credentials opt-in', () => {
  it('offers the option for an OAuth toolset whose publisher is signed in globally', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.OAuth,
        globalStatus: CredentialStatus.SignedIn,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeTruthy();
  });

  /* A shared team API key is the common internal case. */
  it('offers the option for an API-key toolset signed in at the global level', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.ApiKey,
        globalStatus: CredentialStatus.SignedIn,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeTruthy();
  });

  /* Core copies only the global credential, so a personal one has nothing to pass on. */
  it('offers no option for a toolset signed in at the user level only', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.ApiKey,
        userStatus: CredentialStatus.SignedIn,
        globalStatus: CredentialStatus.SignedOut,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  it('offers no option for a toolset that needs no login', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.None,
        globalStatus: CredentialStatus.SignedIn,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  /* Access the publisher does not hold cannot be passed on. */
  it('offers no option for a toolset the publisher is signed out of', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.OAuth,
        userStatus: CredentialStatus.SignedOut,
        globalStatus: CredentialStatus.SignedOut,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  it('offers no option for a toolset with no credentials at all', async () => {
    renderPanel({ item: makeItem({ type: CatalogEntityType.Toolset }) });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  it('offers no option for a non-toolset entity', async () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Agent,
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          globalStatus: CredentialStatus.SignedIn,
        },
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeNull();
  });

  /* No role gate: the person holding a shared team account is rarely an admin. */
  it('offers the option to a non-administrator', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.ApiKey,
        globalStatus: CredentialStatus.SignedIn,
        isManageableByAdmin: false,
      }),
    });
    await openPublish();

    expect(credentialsToggle()).toBeTruthy();
  });

  it('sends the selected value to onPublish', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const eligibleItem = toolsetWithCredentials({
      authenticationType: ToolsetAuthenticationType.OAuth,
      globalStatus: CredentialStatus.SignedIn,
    });
    renderPanel({ item: eligibleItem, onPublish });
    await openPublish();

    await selectSharedFolder();
    await userEvent.click(credentialsToggle() as HTMLElement);
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublish).toHaveBeenCalledWith(eligibleItem, ['Shared'], '', true);
  });

  /* [#5074](https://github.com/epam/ai-dial-chat/issues/5074): the option survived a publish and the next open started ticked. */
  it('clears the option when the panel is reopened after a publish', async () => {
    const eligibleItem = toolsetWithCredentials({
      authenticationType: ToolsetAuthenticationType.OAuth,
      globalStatus: CredentialStatus.SignedIn,
    });
    renderPanel({
      item: eligibleItem,
      onPublish: vi.fn().mockResolvedValue(undefined),
    });
    await openPublish();

    await selectSharedFolder();
    await userEvent.click(credentialsToggle() as HTMLElement);
    expect(
      screen.getByRole('button', { name: 'Toggle credentials:true' }),
    ).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await openPublish();

    expect(
      screen.getByRole('button', { name: 'Toggle credentials:false' }),
    ).toBeTruthy();
  });

  it('clears the option when the panel is reopened after cancelling', async () => {
    renderPanel({
      item: toolsetWithCredentials({
        authenticationType: ToolsetAuthenticationType.OAuth,
        globalStatus: CredentialStatus.SignedIn,
      }),
    });
    await openPublish();

    await userEvent.click(credentialsToggle() as HTMLElement);
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openPublish();

    expect(
      screen.getByRole('button', { name: 'Toggle credentials:false' }),
    ).toBeTruthy();
  });
});

describe('DetailsPanel — header favorite star', () => {
  it('renders the star toggle in the header by default', () => {
    renderPanel();
    expect(screen.getByText('Star')).toBeTruthy();
  });

  it('hides the star toggle when isFavoriteVisible returns false for the item', () => {
    renderPanel({ isFavoriteVisible: () => false });
    expect(screen.queryByText('Star')).toBeNull();
  });

  it('renders the star toggle when isFavoriteVisible returns true', () => {
    renderPanel({ isFavoriteVisible: () => true });
    expect(screen.getByText('Star')).toBeTruthy();
  });
});

describe('DetailsPanel — Content tab', () => {
  const promptOverview = {
    sections: [
      { title: 'Prompt', specs: [{ label: 'Folder', value: 'Work' }] },
    ],
  };

  it('gives a prompt exactly two tabs — Details then Overview, never About', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: 'Summarize:' },
          overview: promptOverview,
        },
      }),
    });

    const tabLabels = within(screen.getByRole('tablist'))
      .getAllByRole('button')
      .map((tab) => tab.textContent);
    expect(tabLabels).toEqual(['Details', 'Overview']);
  });

  /* Without this the stylesheet reads a variable nothing ever sets, so the host override is silently inert. */
  it('sets the placeholder colour variable on the panel root from styles.colors.variableText', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: { promptContent: { content: 'Hi {{name}}' } },
      }),
      styles: { colors: { variableText: '#3730b7' } },
    });

    const panel = screen.getByRole('dialog');
    expect(panel.style.getPropertyValue('--cat-details-variable-text')).toBe(
      '#3730b7',
    );
  });

  it.each([
    CatalogEntityType.Model,
    CatalogEntityType.Agent,
    CatalogEntityType.Toolset,
  ])('keeps the About tab first for %s', (type) => {
    renderPanel({
      item: makeItem({ type, description: 'A description' }),
    });

    expect(
      within(screen.getByRole('tablist')).getAllByRole('button')[0].textContent,
    ).toBe('About');
  });

  it('gives a skill exactly two tabs — Details then Overview, never About', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: '',
        details: {
          promptContent: { content: '# Revenue skill' },
          overview: promptOverview,
        },
      }),
    });

    const tabLabels = within(screen.getByRole('tablist'))
      .getAllByRole('button')
      .map((tab) => tab.textContent);
    expect(tabLabels).toEqual(['Details', 'Overview']);
  });

  it('keeps the Details tab first and active for a skill whose manifest has not arrived', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: '',
        details: { overview: promptOverview },
      }),
    });

    expect(
      within(screen.getByRole('tablist')).getAllByRole('button')[0].textContent,
    ).toBe('Details');
    /* The real Overview's values stay hidden while Details is the active tab. */
    expect(screen.getAllByText('Overview')).toHaveLength(1);
    expect(screen.queryByText('Work')).toBeNull();
  });

  it('renders the skill manifest in the Content tab by default', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: '',
        details: {
          promptContent: { content: '# Revenue skill' },
          overview: promptOverview,
        },
      }),
    });

    expect(screen.getByRole('heading', { name: 'Revenue skill' })).toBeTruthy();
  });

  it('opens on the Details tab, not Overview', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: 'Summarize:' },
          overview: promptOverview,
        },
      }),
    });

    /* The Content body renders and the real Overview's values stay hidden. */
    expect(screen.getByText('Summarize:')).toBeTruthy();
    expect(screen.getAllByText('Overview')).toHaveLength(1);
    expect(screen.queryByText('Work')).toBeNull();
    expect(
      within(screen.getByRole('tablist')).getAllByRole('button')[0].textContent,
    ).toBe('Details');
  });

  it('renders the prompt body in the Content tab by default', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: 'Summarize:' },
          overview: promptOverview,
        },
      }),
    });

    expect(screen.getByText('Summarize:')).toBeTruthy();
  });

  it('keeps the Details tab first and active for a prompt whose body has not arrived', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: { overview: promptOverview },
      }),
    });

    expect(
      within(screen.getByRole('tablist')).getAllByRole('button')[0].textContent,
    ).toBe('Details');
    /* The real Overview's values stay hidden while Details is the active tab. */
    expect(screen.getAllByText('Overview')).toHaveLength(1);
    expect(screen.queryByText('Work')).toBeNull();
  });

  it('prefers the fetched promptContent description over the item description', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: 'stale list description',
        details: {
          promptContent: {
            content: '# Body',
            description: 'Finds and cites sources',
          },
        },
      }),
    });

    expect(screen.getByText('Finds and cites sources')).toBeTruthy();
    expect(screen.queryByText('stale list description')).toBeNull();
  });

  it('falls back to the item description when promptContent carries none', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        description: 'A prompt summary',
        details: { promptContent: { content: 'Summarize:' } },
      }),
    });

    expect(screen.getByText('A prompt summary')).toBeTruthy();
  });
});

describe('DetailsPanel — Content file selector', () => {
  const files: CatalogContentTreeNode[] = [
    { type: CatalogContentNodeType.File, id: 'SKILL.md', name: 'SKILL.md' },
    {
      type: CatalogContentNodeType.File,
      id: 'analyzer.md',
      name: 'analyzer.md',
    },
  ];
  const nestedFiles: CatalogContentTreeNode[] = [
    { type: CatalogContentNodeType.File, id: 'SKILL.md', name: 'SKILL.md' },
    {
      type: CatalogContentNodeType.Folder,
      id: 'scripts',
      name: 'scripts',
      items: [
        {
          type: CatalogContentNodeType.File,
          id: 'scripts/run.py',
          name: 'run.py',
        },
      ],
    },
  ];

  const skillWithFiles = (
    treeFiles: CatalogContentTreeNode[] = files,
  ): CatalogItem =>
    makeItem({
      type: CatalogEntityType.Skill,
      details: {
        promptContent: {
          content: '# Manifest body',
          files: treeFiles,
          selectedFileId: 'SKILL.md',
        },
      },
    });

  const openSelector = async (label = 'SKILL.md') =>
    userEvent.click(screen.getByRole('button', { name: label }));

  it('loads a picked file and shows it as the body', async () => {
    const onLoadContentFile = vi.fn().mockResolvedValue('# Analyzer body');
    renderPanel({ item: skillWithFiles(), onLoadContentFile });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));

    expect(
      await screen.findByRole('heading', { name: 'Analyzer body' }),
    ).toBeTruthy();
    expect(onLoadContentFile).toHaveBeenCalledWith('analyzer.md');
    expect(screen.getByRole('button', { name: 'analyzer.md' })).toBeTruthy();
  });

  /* The base body is already in hand — reselecting it must not re-request. */
  it('restores the base body without a request when the base file is reselected', async () => {
    const onLoadContentFile = vi.fn().mockResolvedValue('# Analyzer body');
    renderPanel({ item: skillWithFiles(), onLoadContentFile });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));
    await waitFor(() => expect(onLoadContentFile).toHaveBeenCalledOnce());

    await openSelector('analyzer.md');
    await userEvent.click(screen.getByText('SKILL.md'));

    expect(
      await screen.findByRole('heading', { name: 'Manifest body' }),
    ).toBeTruthy();
    expect(onLoadContentFile).toHaveBeenCalledOnce();
  });

  it('shows the error text when a picked file cannot be read', async () => {
    const onLoadContentFile = vi.fn().mockRejectedValue(new Error('404'));
    renderPanel({
      item: skillWithFiles(),
      onLoadContentFile,
      texts: { contentFileErrorLabel: 'Failed to load this file.' },
    });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));

    expect(await screen.findByText('Failed to load this file.')).toBeTruthy();
  });

  it('shows the error text when a picked file resolves undefined', async () => {
    const onLoadContentFile = vi.fn().mockResolvedValue(undefined);
    renderPanel({
      item: skillWithFiles(),
      onLoadContentFile,
      texts: { contentFileErrorLabel: 'Failed to load this file.' },
    });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));

    expect(await screen.findByText('Failed to load this file.')).toBeTruthy();
  });

  it('drops a picked file when the panel switches to another item', async () => {
    const onLoadContentFile = vi.fn().mockResolvedValue('# Analyzer body');
    const { rerender } = renderPanel({
      item: skillWithFiles(),
      onLoadContentFile,
    });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));
    expect(
      await screen.findByRole('button', { name: 'analyzer.md' }),
    ).toBeTruthy();

    rerender(
      <DetailsPanel
        item={{ ...skillWithFiles(), id: 'other-skill' }}
        isOpen
        onClose={vi.fn()}
        publishFolderItems={folderItems}
        onPublish={vi.fn().mockResolvedValue(undefined)}
        onLoadContentFile={onLoadContentFile}
      />,
    );

    expect(
      await screen.findByRole('button', { name: 'SKILL.md' }),
    ).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Manifest body' })).toBeTruthy();
  });

  it('opens the selector with every folder expanded by default', async () => {
    renderPanel({ item: skillWithFiles(nestedFiles) });

    await openSelector();

    expect(screen.getByText('run.py')).toBeTruthy();
  });

  it('resets the expanded folders and closes the selector when the item switches', async () => {
    const { rerender } = renderPanel({ item: skillWithFiles(nestedFiles) });

    await openSelector();
    await userEvent.click(screen.getByText('scripts'));
    expect(screen.queryByText('run.py')).toBeNull();

    rerender(
      <DetailsPanel
        item={{ ...skillWithFiles(nestedFiles), id: 'other-skill' }}
        isOpen
        onClose={vi.fn()}
        publishFolderItems={folderItems}
        onPublish={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.queryByText('run.py')).toBeNull();
    await openSelector();
    expect(screen.getByText('run.py')).toBeTruthy();
  });
});

/* The panel is the kit `SideDrawer`, portalled into <body>, so preview text is read from there. */
describe('DetailsPanel — file preview', () => {
  const files: CatalogContentTreeNode[] = [
    { type: CatalogContentNodeType.File, id: 'SKILL.md', name: 'SKILL.md' },
    {
      type: CatalogContentNodeType.File,
      id: 'analyzer.md',
      name: 'analyzer.md',
    },
    { type: CatalogContentNodeType.File, id: 'run.py', name: 'run.py' },
  ];

  const skillWithFiles = (): CatalogItem =>
    makeItem({
      type: CatalogEntityType.Skill,
      details: {
        promptContent: {
          content: '# Manifest body',
          files,
          selectedFileId: 'SKILL.md',
        },
      },
    });

  const openSelector = async (label = 'SKILL.md') =>
    userEvent.click(screen.getByRole('button', { name: label }));

  /** Creates a promise whose resolution the test controls explicitly. */
  const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  };

  it('prefers a host-owned renderer and passes it the opaque id and basename', async () => {
    const onLoadContentFile = vi.fn().mockResolvedValue('ignored');
    const onLoadContentFilePreview = vi.fn().mockResolvedValue({
      type: CatalogContentPreviewType.Text,
      text: 'ignored',
    } satisfies CatalogContentFilePreview);
    const renderContentFilePreview = vi.fn(
      (fileId: string, fileName: string) => (
        <div>{`Attachment canvas: ${fileId}:${fileName}`}</div>
      ),
    );
    renderPanel({
      item: skillWithFiles(),
      onLoadContentFile,
      onLoadContentFilePreview,
      renderContentFilePreview,
    });

    await openSelector();
    await userEvent.click(screen.getByText('run.py'));

    expect(screen.getByText('Attachment canvas: run.py:run.py')).toBeTruthy();
    expect(renderContentFilePreview).toHaveBeenCalledWith('run.py', 'run.py');
    expect(onLoadContentFilePreview).not.toHaveBeenCalled();
    expect(onLoadContentFile).not.toHaveBeenCalled();
  });

  it('does not invoke the host-owned renderer for the base manifest', () => {
    const renderContentFilePreview = vi.fn(() => <div>Supporting file</div>);
    renderPanel({ item: skillWithFiles(), renderContentFilePreview });

    expect(screen.getByRole('heading', { name: 'Manifest body' })).toBeTruthy();
    expect(renderContentFilePreview).not.toHaveBeenCalled();
  });

  it('prefers onLoadContentFilePreview over onLoadContentFile when both are supplied', async () => {
    const onLoadContentFile = vi.fn().mockResolvedValue('ignored');
    const onLoadContentFilePreview = vi.fn().mockResolvedValue({
      type: CatalogContentPreviewType.Text,
      text: 'print(1)',
      language: 'python',
    } satisfies CatalogContentFilePreview);
    renderPanel({
      item: skillWithFiles(),
      onLoadContentFile,
      onLoadContentFilePreview,
    });

    await openSelector();
    await userEvent.click(screen.getByText('run.py'));

    await waitFor(() =>
      expect(document.body.textContent).toContain('print(1)'),
    );
    expect(onLoadContentFilePreview).toHaveBeenCalledWith('run.py');
    expect(onLoadContentFile).not.toHaveBeenCalled();
  });

  it('an older request resolving after a newer one does not override it', async () => {
    const analyzerDeferred = deferred<CatalogContentFilePreview>();
    const onLoadContentFilePreview = vi
      .fn()
      .mockImplementation((fileId: string) =>
        fileId === 'analyzer.md'
          ? analyzerDeferred.promise
          : Promise.resolve({
              type: CatalogContentPreviewType.Text,
              text: 'run.py body',
            } satisfies CatalogContentFilePreview),
      );
    renderPanel({
      item: skillWithFiles(),
      onLoadContentFilePreview,
    });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));
    await openSelector('analyzer.md');
    await userEvent.click(screen.getByText('run.py'));

    await waitFor(() =>
      expect(document.body.textContent).toContain('run.py body'),
    );

    analyzerDeferred.resolve({
      type: CatalogContentPreviewType.Text,
      text: 'stale analyzer body',
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(document.body.textContent).toContain('run.py body');

    expect(document.body.textContent).not.toContain('stale analyzer body');
  });

  it('discards a pending preview request when the panel switches to a different item', async () => {
    const pending = deferred<CatalogContentFilePreview>();
    const onLoadContentFilePreview = vi.fn().mockReturnValue(pending.promise);
    const { rerender } = renderPanel({
      item: skillWithFiles(),
      onLoadContentFilePreview,
    });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));

    rerender(
      <DetailsPanel
        item={{ ...skillWithFiles(), id: 'other-skill' }}
        isOpen
        onClose={vi.fn()}
        publishFolderItems={folderItems}
        onPublish={vi.fn().mockResolvedValue(undefined)}
        onLoadContentFilePreview={onLoadContentFilePreview}
      />,
    );

    pending.resolve({
      type: CatalogContentPreviewType.Text,
      text: 'stale content',
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole('heading', { name: 'Manifest body' })).toBeTruthy();
  });

  it('revokes a blob: image preview url when a different file is picked', async () => {
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL');
    const onLoadContentFilePreview = vi
      .fn()
      .mockResolvedValueOnce({
        type: CatalogContentPreviewType.Image,
        url: 'blob:image-url',
      } satisfies CatalogContentFilePreview)
      .mockResolvedValueOnce({
        type: CatalogContentPreviewType.Text,
        text: 'next file',
      } satisfies CatalogContentFilePreview);
    renderPanel({ item: skillWithFiles(), onLoadContentFilePreview });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));
    await screen.findByRole('img');

    await openSelector('analyzer.md');
    await userEvent.click(screen.getByText('run.py'));

    await waitFor(() =>
      expect(revokeObjectURL).toHaveBeenCalledWith('blob:image-url'),
    );
    revokeObjectURL.mockRestore();
  });

  it('never revokes a non-blob image preview url', async () => {
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL');
    const onLoadContentFilePreview = vi
      .fn()
      .mockResolvedValueOnce({
        type: CatalogContentPreviewType.Image,
        url: 'https://example.com/image.png',
      } satisfies CatalogContentFilePreview)
      .mockResolvedValueOnce({
        type: CatalogContentPreviewType.Text,
        text: 'next file',
      } satisfies CatalogContentFilePreview);
    renderPanel({ item: skillWithFiles(), onLoadContentFilePreview });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));
    await screen.findByRole('img');

    await openSelector('analyzer.md');
    await userEvent.click(screen.getByText('run.py'));

    expect(await screen.findByText('next file')).toBeTruthy();
    expect(revokeObjectURL).not.toHaveBeenCalledWith(
      'https://example.com/image.png',
    );
    revokeObjectURL.mockRestore();
  });

  it('revokes a stale image preview url that resolves after a newer pick, even though it was never displayed', async () => {
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL');
    const staleDeferred = deferred<CatalogContentFilePreview>();
    const onLoadContentFilePreview = vi
      .fn()
      .mockImplementation((fileId: string) =>
        fileId === 'analyzer.md'
          ? staleDeferred.promise
          : Promise.resolve({
              type: CatalogContentPreviewType.Text,
              text: 'run.py body',
            } satisfies CatalogContentFilePreview),
      );
    renderPanel({
      item: skillWithFiles(),
      onLoadContentFilePreview,
    });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));
    await openSelector('analyzer.md');
    await userEvent.click(screen.getByText('run.py'));

    await waitFor(() =>
      expect(document.body.textContent).toContain('run.py body'),
    );

    staleDeferred.resolve({
      type: CatalogContentPreviewType.Image,
      url: 'blob:discarded-url',
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:discarded-url');
    revokeObjectURL.mockRestore();
  });

  it('discards a stale item-switch preview resolution, revoking its blob: image url', async () => {
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL');
    const pending = deferred<CatalogContentFilePreview>();
    const onLoadContentFilePreview = vi.fn().mockReturnValue(pending.promise);
    const { rerender } = renderPanel({
      item: skillWithFiles(),
      onLoadContentFilePreview,
    });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));

    rerender(
      <DetailsPanel
        item={{ ...skillWithFiles(), id: 'other-skill' }}
        isOpen
        onClose={vi.fn()}
        publishFolderItems={folderItems}
        onPublish={vi.fn().mockResolvedValue(undefined)}
        onLoadContentFilePreview={onLoadContentFilePreview}
      />,
    );

    pending.resolve({
      type: CatalogContentPreviewType.Image,
      url: 'blob:switched-away-url',
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:switched-away-url');
    revokeObjectURL.mockRestore();
  });

  it('revokes a still-displayed blob: image preview url on unmount', async () => {
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL');
    const onLoadContentFilePreview = vi.fn().mockResolvedValue({
      type: CatalogContentPreviewType.Image,
      url: 'blob:unmount-url',
    } satisfies CatalogContentFilePreview);
    const { unmount } = renderPanel({
      item: skillWithFiles(),
      onLoadContentFilePreview,
    });

    await openSelector();
    await userEvent.click(screen.getByText('analyzer.md'));
    await screen.findByRole('img');

    unmount();

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:unmount-url');
    revokeObjectURL.mockRestore();
  });
});

describe('DetailsPanel — favourite visibility', () => {
  it('renders the star control for every entity type, prompts included', () => {
    renderPanel({ item: makeItem({ type: CatalogEntityType.Prompt }) });

    expect(screen.getByText('Star')).toBeTruthy();
  });
});

describe('DetailsPanel', () => {
  it('renders the details content by default', () => {
    renderPanel();
    expect(screen.getByRole('tablist')).toBeTruthy();
    expect(screen.queryByText('Publish panel')).toBeNull();
  });

  it('shows the org-credentials banner for a non-admin using org fallback credentials', () => {
    renderPanel({
      item: makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isPublic: true,
          globalStatus: CredentialStatus.SignedIn,
        },
      }),
    });
    expect(
      screen.getByText('CredentialsBanner:USING_ORG_CREDENTIALS'),
    ).toBeTruthy();
  });

  it('shows the org-credentials-active banner for an admin once org credentials are set', () => {
    renderPanel({
      item: makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isManageableByAdmin: true,
          globalStatus: CredentialStatus.SignedIn,
        },
      }),
    });
    expect(
      screen.getByText('CredentialsBanner:ORG_CREDENTIALS_ACTIVE'),
    ).toBeTruthy();
  });

  it('shows the personal-credentials-active banner for an admin once personal credentials are set', () => {
    renderPanel({
      item: makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isManageableByAdmin: true,
          userStatus: CredentialStatus.SignedIn,
        },
      }),
    });
    expect(
      screen.getByText('CredentialsBanner:PERSONAL_CREDENTIALS_ACTIVE'),
    ).toBeTruthy();
  });

  it('omits the banner when no organization credentials are active', () => {
    renderPanel({
      item: makeItem({
        credentials: { authenticationType: ToolsetAuthenticationType.OAuth },
      }),
    });
    expect(screen.queryByText(/^CredentialsBanner:/)).toBeNull();
  });

  it('shows the Star toggle and hides the back button by default', () => {
    renderPanel();
    expect(screen.getByText('Star')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('shows the Limits tab when limits data is available', async () => {
    renderPanel({
      item: makeItem({
        details: {
          limits: {
            groups: [
              {
                label: 'Token limits',
                rows: [{ label: 'Tokens per day', used: 12, total: 20 }],
              },
            ],
          },
        },
      }),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Limits' }));

    expect(screen.getByText('Limits content')).toBeTruthy();
  });

  it('labels the resource/endpoint tab "Connect" when API details are available', async () => {
    renderPanel({
      item: makeItem({
        details: {
          api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
        },
      }),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(screen.getByText('Api')).toBeTruthy();
  });

  it('forwards apiEndpointSectionLabel to the Connect tab content', async () => {
    renderPanel({
      item: makeItem({
        details: {
          api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
        },
      }),
      texts: { apiEndpointSectionLabel: 'Endpoints' },
    });

    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(screen.getByText('Api:Endpoints')).toBeTruthy();
  });

  it('uses tabConnectLabel to override the Connect tab label', () => {
    renderPanel({
      item: makeItem({
        details: {
          api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
        },
      }),
      texts: { tabConnectLabel: 'Endpoint' },
    });

    expect(screen.getByRole('button', { name: 'Endpoint' })).toBeTruthy();
  });

  it('hides the Connect tab when the item has no API details', () => {
    renderPanel();
    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('hides the Connect tab when the api data is only a resource identifier, as for a model with no endpoints', () => {
    renderPanel({
      item: makeItem({
        details: {
          api: { resource: { modelId: 'gpt-4o' } },
        },
      }),
    });

    expect(screen.queryByRole('button', { name: 'Connect' })).toBeNull();
  });

  it('shows the Connect tab when the api data carries a multi-endpoint list, as for a model', async () => {
    renderPanel({
      item: makeItem({
        details: {
          api: {
            resource: { modelId: 'gpt-4o' },
            endpoints: [
              { label: 'Azure OpenAI Endpoint', url: 'https://azure.example' },
            ],
          },
        },
      }),
    });

    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));

    expect(screen.getByText('Api')).toBeTruthy();
  });

  it('keeps Connect available when Anthropic Messages is the only model endpoint', async () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Model,
        details: {
          api: {
            resource: { modelId: 'messages-only' },
            endpoints: [
              {
                label: 'Anthropic Messages',
                url: 'https://core/anthropic/v1/messages',
              },
            ],
          },
        },
      }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Connect' }));
    expect(screen.getByText('Api')).toBeTruthy();
  });

  it('replaces the details content with the publish panel when Publish is clicked', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(screen.getByText('Publish panel')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('shows the back button and hides Star while publishing', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.queryByText('Star')).toBeNull();
  });

  it('shows the Close button by default', () => {
    renderPanel();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('hides the Close button while publishing', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });

  it('returns to the details content when the back button is clicked', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('tablist')).toBeTruthy();
    expect(screen.queryByText('Publish panel')).toBeNull();
  });

  it('returns to the details content when Cancel is clicked in the publish panel', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('tablist')).toBeTruthy();
  });

  it('forwards getPublishDisabledReason to the publish panel', async () => {
    renderPanel({
      getPublishDisabledReason: ({ path }) =>
        path[1] === 'Secret' ? 'No access' : undefined,
    });

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('disabledReason:No access')).toBeTruthy();
  });

  it('forwards canCreatePublishFolderIn to the publish panel as canCreateFolderIn', async () => {
    renderPanel({
      canCreatePublishFolderIn: ({ path }) => path[0] !== 'Shared',
    });

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('canCreateIn:false')).toBeTruthy();
  });

  it('disables no publish folder without getPublishDisabledReason', async () => {
    renderPanel();

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('disabledReason:none')).toBeTruthy();
  });

  it('creates publish folders through the shared publish flow', async () => {
    const onCreatePublishFolder = vi.fn().mockResolvedValue(undefined);
    renderPanel({ onCreatePublishFolder });

    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Create folder' }),
    );

    expect(onCreatePublishFolder).toHaveBeenCalledWith(['Shared'], 'New');
  });

  it('calls onPublish and onPublishSuccess for the selected folder when the publish panel submits', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const onPublishSuccess = vi.fn();
    renderPanel({ onPublish, onPublishSuccess });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(onPublish).toHaveBeenCalledWith(item, ['Shared'], '', false);
    expect(onPublishSuccess).toHaveBeenCalledWith(item, ['Shared'], false);
  });

  it('seeds the publish panel author from publishDefaultAuthor', async () => {
    renderPanel({ publishDefaultAuthor: 'Daniil Pavlov' });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('author:Daniil Pavlov')).toBeTruthy();
  });

  it('hides the author field when hidePublishAuthor is set', async () => {
    renderPanel({
      publishDefaultAuthor: 'Daniil Pavlov',
      hidePublishAuthor: true,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    expect(screen.getByText('Publish panel')).toBeTruthy();
    expect(screen.queryByText(/^author:/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Set author' })).toBeNull();
  });

  it('publishes with an empty author when the author section is hidden', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({
      onPublish,
      hidePublishAuthor: true,
    });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublish).toHaveBeenCalledWith(item, ['Shared'], '', false);
  });

  it('forwards an edited author to onPublish', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({ onPublish, publishDefaultAuthor: 'Daniil Pavlov' });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Set author' }));
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublish).toHaveBeenCalledWith(
      item,
      ['Shared'],
      'DIAL Team',
      false,
    );
  });

  it('forwards the untouched prefill to onPublish', async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({ onPublish, publishDefaultAuthor: 'Daniil Pavlov' });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublish).toHaveBeenCalledWith(
      item,
      ['Shared'],
      'Daniil Pavlov',
      false,
    );
  });

  it('returns to the details content after a successful publish submit', async () => {
    renderPanel();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByRole('tablist')).toBeTruthy();
    expect(screen.queryByText('Publish panel')).toBeNull();
  });

  it('stays on the publish panel when the publish submit fails', async () => {
    const onPublish = vi.fn().mockRejectedValue(new Error('network error'));
    const onPublishSuccess = vi.fn();
    renderPanel({ onPublish, onPublishSuccess });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(screen.getByText('Publish panel')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(onPublishSuccess).not.toHaveBeenCalled();
  });

  it('forwards the rejection reason to onPublishError when the publish submit fails', async () => {
    const rejection = new Error('Failed to fetch');
    const onPublish = vi.fn().mockRejectedValue(rejection);
    const onPublishError = vi.fn();
    renderPanel({ onPublish, onPublishError });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));

    expect(onPublishError).toHaveBeenCalledWith(item, ['Shared'], rejection);
  });

  it('disables the Back button while a publish request is in flight', async () => {
    let resolvePublish: () => void = () => undefined;
    const onPublish = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvePublish = resolve;
        }),
    );
    renderPanel({ onPublish });
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));
    await selectSharedFolder();
    await userEvent.click(screen.getByRole('button', { name: 'Submit' }));
    expect(
      screen.getByRole('button', { name: 'Back' }).hasAttribute('disabled'),
    ).toBe(true);
    await act(async () => {
      resolvePublish();
      await Promise.resolve();
    });
  });

  it('announces a fetched body only after its loading delay', async () => {
    vi.useFakeTimers();
    try {
      renderPanel({
        item: makeItem({ details: { overview: { sections: [] } } }),
        isDetailsLoading: true,
      });
      const regions = screen.getAllByRole('status');
      expect(screen.queryByText('Loading details')).toBeNull();
      const user = userEvent.setup({ delay: null });
      await user.click(
        within(screen.getByRole('tablist')).getByText('Overview'),
      );
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

      expect(regions).toContain(screen.getByText('Loading details'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not show a loading placeholder when isDetailsLoading is false', () => {
    render(
      <DetailsPanel
        item={makeItem()}
        isOpen
        isDetailsLoading={false}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('uses a custom detailsLoadingAriaLabel after the body skeleton delay', async () => {
    vi.useFakeTimers();
    try {
      renderPanel({
        item: makeItem({ details: { overview: { sections: [] } } }),
        isDetailsLoading: true,
        texts: { detailsLoadingAriaLabel: 'Fetching details' },
      });
      const user = userEvent.setup({ delay: null });
      await user.click(
        within(screen.getByRole('tablist')).getByText('Overview'),
      );
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

      expect(screen.getByText('Fetching details')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('renders the description on the About tab, not in the summary section', () => {
    render(
      <DetailsPanel
        item={makeItem({
          description: 'A capable model',
          details: { overview: { sections: [] } },
        })}
        isOpen
        onClose={vi.fn()}
      />,
    );

    expect(screen.getAllByText('about content')).toHaveLength(1);
  });

  it('includes About as the first tab, ahead of the other available tabs', () => {
    render(
      <DetailsPanel
        item={makeItem({
          details: { overview: { sections: [] } },
        })}
        isOpen
        onClose={vi.fn()}
      />,
    );

    const tablist = screen.getByRole('tablist');
    expect(tablist.textContent).toBe('AboutOverview');
  });

  it('always includes the About tab even when no other tabs are available', () => {
    render(<DetailsPanel item={makeItem()} isOpen onClose={vi.fn()} />);

    const tablist = screen.getByRole('tablist');
    expect(tablist.textContent).toBe('About');
  });

  it('places Connect last even when a Tools tab is also available', () => {
    render(
      <DetailsPanel
        item={makeItem({
          details: {
            tools: { tools: [] },
            api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
          },
        })}
        isOpen
        onClose={vi.fn()}
      />,
    );

    const tablist = screen.getByRole('tablist');
    expect(tablist.textContent).toBe('AboutToolsConnect');
  });

  it('passes the host-supplied Tools search and count texts to the Tools tab', async () => {
    render(
      <DetailsPanel
        item={makeItem({
          details: { tools: { tools: [{ name: 'notion-fetch' }] } },
        })}
        texts={{
          toolsSearchPlaceholder: 'Rechercher',
          toolsCountLabel: (count) => `${count} outil`,
        }}
        isOpen
        onClose={vi.fn()}
      />,
    );

    await userEvent.click(
      within(screen.getByRole('tablist')).getByRole('button', {
        name: 'Tools',
      }),
    );

    const toolsTab = screen.getByTestId('tools-tab');
    expect(toolsTab.dataset.searchPlaceholder).toBe('Rechercher');
    expect(toolsTab.dataset.toolCount).toBe('1 outil');
  });

  it('places Connect last among every other available tab', () => {
    render(
      <DetailsPanel
        item={makeItem({
          details: {
            overview: { sections: [] },
            pricing: {},
            limits: { groups: [] },
            api: { resource: { endpointUrl: 'https://dial.example.com/mcp' } },
          },
        })}
        isOpen
        onClose={vi.fn()}
      />,
    );

    const tablist = screen.getByRole('tablist');
    expect(tablist.textContent).toBe('AboutOverviewPricingLimitsConnect');
  });

  describe('Download action', () => {
    const DOWNLOAD_TRIGGER = 'DownloadTrigger';

    it('forwards onDownload to the header', async () => {
      const onDownload = vi.fn();
      renderPanel({ onDownload });

      await userEvent.click(
        screen.getByRole('button', { name: DOWNLOAD_TRIGGER }),
      );

      expect(onDownload).toHaveBeenCalledWith(item);
    });

    it('exposes no download action when onDownload is absent', () => {
      renderPanel();
      expect(
        screen.queryByRole('button', { name: DOWNLOAD_TRIGGER }),
      ).toBeNull();
    });

    it('forwards isDownloadVisible so the header can hide the action', () => {
      renderPanel({ onDownload: vi.fn(), isDownloadVisible: () => false });
      expect(
        screen.queryByRole('button', { name: DOWNLOAD_TRIGGER }),
      ).toBeNull();
    });

    it('keeps the details content in place after a download, with no confirmation step', async () => {
      renderPanel({ onDownload: vi.fn() });

      await userEvent.click(
        screen.getByRole('button', { name: DOWNLOAD_TRIGGER }),
      );

      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    });
  });

  describe('Confirmation sub-view', () => {
    const UNSHARE_TRIGGER = 'UnshareTrigger';
    const DELETE_TRIGGER = 'DeleteTrigger';
    const LOGOUT_TRIGGER = 'LogoutTrigger';
    const REVOKE_TRIGGER = 'RevokeShareTrigger';
    const UNSHARE_CONFIRM = 'Remove from My List';
    const DELETE_CONFIRM = 'Delete';
    const LOGOUT_CONFIRM = 'Log out';
    const REVOKE_CONFIRM = 'Revoke access';

    const openUnshare = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: UNSHARE_TRIGGER }),
      );
    };

    const openRevokeShare = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: REVOKE_TRIGGER }),
      );
    };

    it('does not expose the removal action when onUnshare is absent', () => {
      renderPanel();
      expect(
        screen.queryByRole('button', { name: UNSHARE_TRIGGER }),
      ).toBeNull();
    });

    it('does not expose the delete action when onDelete is absent', () => {
      renderPanel();
      expect(screen.queryByRole('button', { name: DELETE_TRIGGER })).toBeNull();
    });

    it('forwards isRevokeShareVisible so the header can hide the revoke action', () => {
      renderPanel({
        onRevokeShare: vi.fn(),
        isRevokeShareVisible: () => false,
      });
      expect(screen.queryByRole('button', { name: REVOKE_TRIGGER })).toBeNull();
    });

    it('replaces the details content with the confirmation instead of overlaying a popup', async () => {
      renderPanel({ onUnshare: vi.fn() });
      expect(screen.getByRole('tablist')).toBeTruthy();

      await openUnshare();

      expect(screen.queryByRole('tablist')).toBeNull();
      expect(
        screen.queryByRole('button', { name: UNSHARE_TRIGGER }),
      ).toBeNull();
      expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    });

    it('names the dialog after the open confirmation', async () => {
      renderPanel({ onUnshare: vi.fn() });
      await openUnshare();
      expect(
        screen.getByRole('dialog', { name: UNSHARE_CONFIRM }),
      ).toBeTruthy();
    });

    it('confirms a removal with the info palette, not the danger one', async () => {
      renderPanel({ onUnshare: vi.fn() });
      await openUnshare();
      expect(
        screen.getByRole('button', { name: UNSHARE_CONFIRM }).className,
      ).toContain('neutral');
    });

    it('confirms a delete with the danger palette', async () => {
      renderPanel({ onDelete: vi.fn() });
      await userEvent.click(
        screen.getByRole('button', { name: DELETE_TRIGGER }),
      );
      expect(
        screen.getByRole('button', { name: DELETE_CONFIRM }).className,
      ).toContain('danger');
    });

    it('lists the confirmation consequences', async () => {
      renderPanel({
        onUnshare: vi.fn(),
        texts: { unshareConfirmConsequences: ['First', 'Second'] },
      });
      await openUnshare();
      expect(screen.getByText('First')).toBeTruthy();
      expect(screen.getByText('Second')).toBeTruthy();
    });

    it('opens the confirmation without calling onUnshare', async () => {
      const onUnshare = vi.fn();
      renderPanel({ onUnshare });
      await openUnshare();
      expect(onUnshare).not.toHaveBeenCalled();
    });

    it('calls onUnshare exactly once when confirmed', async () => {
      const onUnshare = vi.fn().mockResolvedValue(undefined);
      renderPanel({ onUnshare });
      await openUnshare();
      await userEvent.click(
        screen.getByRole('button', { name: UNSHARE_CONFIRM }),
      );
      expect(onUnshare).toHaveBeenCalledOnce();
      expect(onUnshare).toHaveBeenCalledWith(item);
    });

    it('calls onDelete exactly once when the delete confirmation is confirmed', async () => {
      const onDelete = vi.fn().mockResolvedValue(undefined);
      renderPanel({ onDelete });
      await userEvent.click(
        screen.getByRole('button', { name: DELETE_TRIGGER }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: DELETE_CONFIRM }),
      );
      expect(onDelete).toHaveBeenCalledOnce();
      expect(onDelete).toHaveBeenCalledWith(item);
    });

    it('closes the whole details panel after a successful removal', async () => {
      const onUnshare = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({ onUnshare, onClose });
      await openUnshare();
      await userEvent.click(
        screen.getByRole('button', { name: UNSHARE_CONFIRM }),
      );
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('keeps the details panel open when the removal fails', async () => {
      const onUnshare = vi.fn().mockRejectedValue(new Error('network error'));
      const onClose = vi.fn();
      renderPanel({ onUnshare, onClose });
      await openUnshare();
      await userEvent.click(
        screen.getByRole('button', { name: UNSHARE_CONFIRM }),
      );
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('tablist')).toBeTruthy();
    });

    it('prevents a second confirm call while the first is still pending', async () => {
      let resolveUnshare: () => void = () => undefined;
      const onUnshare = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveUnshare = resolve;
          }),
      );
      renderPanel({ onUnshare });
      await openUnshare();
      const confirmButton = screen.getByRole('button', {
        name: UNSHARE_CONFIRM,
      });
      await userEvent.click(confirmButton);
      expect(confirmButton.hasAttribute('disabled')).toBe(true);

      await act(async () => {
        resolveUnshare();
        await Promise.resolve();
      });
      expect(onUnshare).toHaveBeenCalledOnce();
    });

    it('returns to the details content without calling onUnshare when Cancel is clicked', async () => {
      const onUnshare = vi.fn();
      renderPanel({ onUnshare });
      await openUnshare();
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(onUnshare).not.toHaveBeenCalled();
    });

    it('returns to the details content when the back button is clicked', async () => {
      const onUnshare = vi.fn();
      const onClose = vi.fn();
      renderPanel({ onUnshare, onClose });
      await openUnshare();
      await userEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(onClose).not.toHaveBeenCalled();
    });

    it('keeps the panel open and calls onLogout when the logout confirmation is confirmed', async () => {
      const onLogout = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.ApiKey,
            userStatus: CredentialStatus.SignedIn,
          },
        }),
        onLogout,
        onClose,
      });
      await userEvent.click(
        screen.getByRole('button', { name: LOGOUT_TRIGGER }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: LOGOUT_CONFIRM }),
      );
      expect(onLogout).toHaveBeenCalledOnce();
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('tablist')).toBeTruthy();
    });

    it('does not expose the revoke action when onRevokeShare is absent', () => {
      renderPanel();
      expect(screen.queryByRole('button', { name: REVOKE_TRIGGER })).toBeNull();
    });

    it('opens the revoke confirmation without calling onRevokeShare', async () => {
      const onRevokeShare = vi.fn();
      renderPanel({ onRevokeShare });
      await openRevokeShare();
      expect(onRevokeShare).not.toHaveBeenCalled();
      expect(screen.queryByRole('tablist')).toBeNull();
    });

    it('names the dialog after the revoke confirmation and lists its consequences', async () => {
      renderPanel({
        onRevokeShare: vi.fn(),
        texts: {
          revokeShareConfirmConsequences: ['Others lose access', 'Links die'],
        },
      });
      await openRevokeShare();
      expect(screen.getByRole('dialog', { name: REVOKE_CONFIRM })).toBeTruthy();
      expect(screen.getByText('Others lose access')).toBeTruthy();
      expect(screen.getByText('Links die')).toBeTruthy();
    });

    it('confirms a revoke with the danger palette', async () => {
      renderPanel({ onRevokeShare: vi.fn() });
      await openRevokeShare();
      expect(
        screen.getByRole('button', { name: REVOKE_CONFIRM }).className,
      ).toContain('danger');
    });

    it('calls onRevokeShare exactly once and keeps the panel open on success', async () => {
      const onRevokeShare = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({ onRevokeShare, onClose });
      await openRevokeShare();
      await userEvent.click(
        screen.getByRole('button', { name: REVOKE_CONFIRM }),
      );
      expect(onRevokeShare).toHaveBeenCalledOnce();
      expect(onRevokeShare).toHaveBeenCalledWith(item);
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('tablist')).toBeTruthy();
    });

    it('returns to the details content and keeps the panel open when the revoke fails', async () => {
      const onRevokeShare = vi
        .fn()
        .mockRejectedValue(new Error('network error'));
      const onClose = vi.fn();
      renderPanel({ onRevokeShare, onClose });
      await openRevokeShare();
      await userEvent.click(
        screen.getByRole('button', { name: REVOKE_CONFIRM }),
      );
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByRole('tablist')).toBeTruthy();
    });

    it('prevents a second revoke confirm call while the first is still pending', async () => {
      let resolveRevoke: () => void = () => undefined;
      const onRevokeShare = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveRevoke = resolve;
          }),
      );
      renderPanel({ onRevokeShare });
      await openRevokeShare();
      const confirmButton = screen.getByRole('button', {
        name: REVOKE_CONFIRM,
      });
      await userEvent.click(confirmButton);
      expect(confirmButton.hasAttribute('disabled')).toBe(true);

      await act(async () => {
        resolveRevoke();
        await Promise.resolve();
      });
      expect(onRevokeShare).toHaveBeenCalledOnce();
    });

    it('uses the supplied text overrides for the confirmation', async () => {
      renderPanel({
        onUnshare: vi.fn(),
        texts: {
          unshareLabel: 'Stop sharing',
          unshareConfirmTitle: 'Stop sharing?',
          unshareConfirmMessage: (name) => `Drop ${name}?`,
        },
      });
      await openUnshare();
      expect(screen.getByText('Stop sharing?')).toBeTruthy();
      expect(screen.getByText('Drop GPT-4o?')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Stop sharing' })).toBeTruthy();
    });

    it('returns to the details content when the item changes', async () => {
      const onUnshare = vi.fn();
      const { rerender } = renderPanel({ onUnshare });
      await openUnshare();
      expect(screen.queryByRole('tablist')).toBeNull();

      rerender(
        <DetailsPanel
          item={{ ...item, id: '2' }}
          isOpen
          onClose={vi.fn()}
          onUnshare={onUnshare}
        />,
      );
      expect(screen.getByRole('tablist')).toBeTruthy();
    });
  });

  describe('Credentials management sub-view', () => {
    const MANAGE_TRIGGER = 'ManageCredentialsTrigger';

    const openCredentialsManagement = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: MANAGE_TRIGGER }),
      );
    };

    it('replaces the details content with the credentials management panel', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            isManageableByAdmin: true,
          },
        }),
      });
      await openCredentialsManagement();
      expect(screen.queryByRole('tablist')).toBeNull();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('titles the sub-view "Toolset credentials" for OAuth authentication', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            isManageableByAdmin: true,
          },
        }),
      });
      await openCredentialsManagement();
      expect(
        screen.getByRole('dialog', { name: 'Toolset credentials' }),
      ).toBeTruthy();
    });

    it('titles the sub-view "Toolset API keys" for API-key authentication', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.ApiKey,
            isManageableByAdmin: true,
          },
        }),
      });
      await openCredentialsManagement();
      expect(
        screen.getByRole('dialog', { name: 'Toolset API keys' }),
      ).toBeTruthy();
    });

    it('returns to the details content when the back button is clicked', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            isManageableByAdmin: true,
          },
        }),
      });
      await openCredentialsManagement();
      await userEvent.click(screen.getByRole('button', { name: 'Back' }));
      expect(screen.getByRole('tablist')).toBeTruthy();
      expect(screen.queryByText('CredentialsManagementPanel')).toBeNull();
    });

    it('uses texts.credentialsManagementTitle when provided', async () => {
      renderPanel({
        item: makeItem({
          credentials: {
            authenticationType: ToolsetAuthenticationType.OAuth,
            isManageableByAdmin: true,
          },
        }),
        texts: { credentialsManagementTitle: () => 'Custom title' },
      });
      await openCredentialsManagement();
      expect(screen.getByRole('dialog', { name: 'Custom title' })).toBeTruthy();
    });
  });

  describe('Delete API key sub-view', () => {
    const MANAGE_TRIGGER = 'ManageCredentialsTrigger';
    const DELETE_API_KEY_TRIGGER = 'DeleteApiKeyTrigger';
    const DELETE_CONFIRM = 'Delete';

    const apiKeyItem = () =>
      makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.ApiKey,
          isManageableByAdmin: true,
          globalStatus: CredentialStatus.SignedIn,
        },
      });

    const openDeleteApiKeyConfirmation = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: MANAGE_TRIGGER }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: DELETE_API_KEY_TRIGGER }),
      );
    };

    it('replaces the credentials management panel with a full-page confirmation', async () => {
      renderPanel({ item: apiKeyItem() });
      await openDeleteApiKeyConfirmation();
      expect(screen.queryByText('CredentialsManagementPanel')).toBeNull();
      expect(screen.getByRole('dialog', { name: DELETE_CONFIRM })).toBeTruthy();
    });

    it('keeps the toolset card in the default palette even though Delete stays danger', async () => {
      const item = apiKeyItem();
      renderPanel({ item });
      await openDeleteApiKeyConfirmation();

      /* The info card root carries no role, so its palette class is only
       * reachable by traversal — a CSS-level assertion with no semantic query. */
      // eslint-disable-next-line testing-library/no-node-access
      const card = screen.getByText(item.name).parentElement;
      expect(card?.className).not.toContain('danger');
      expect(
        screen.getByRole('button', { name: DELETE_CONFIRM }).className,
      ).toContain('danger');
    });

    it('calls onLogout with the requested level and returns to the management panel on confirm', async () => {
      const onLogout = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({ item: apiKeyItem(), onLogout, onClose });
      await openDeleteApiKeyConfirmation();

      await userEvent.click(
        screen.getByRole('button', { name: DELETE_CONFIRM }),
      );

      expect(onLogout).toHaveBeenCalledWith(apiKeyItem(), {
        level: CredentialsLevel.Global,
      });
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('returns to the management panel without calling onLogout when Cancel is clicked', async () => {
      const onLogout = vi.fn();
      renderPanel({ item: apiKeyItem(), onLogout });
      await openDeleteApiKeyConfirmation();

      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(onLogout).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('returns to the management panel without calling onLogout when the back button is clicked', async () => {
      const onLogout = vi.fn();
      renderPanel({ item: apiKeyItem(), onLogout });
      await openDeleteApiKeyConfirmation();

      await userEvent.click(screen.getByRole('button', { name: 'Back' }));

      expect(onLogout).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('names the organization key in the confirmation message, since the trigger requests the Global level', async () => {
      renderPanel({ item: apiKeyItem() });
      await openDeleteApiKeyConfirmation();

      expect(
        screen.getByText(
          'Are you sure you want to delete the organization API key?',
        ),
      ).toBeTruthy();
    });
  });

  describe('Logout sub-view (admin)', () => {
    const MANAGE_TRIGGER = 'ManageCredentialsTrigger';
    const MANAGEMENT_LOGOUT_TRIGGER = 'ManagementLogoutTrigger';
    const LOGOUT_CONFIRM = 'Log out';

    const oauthItem = () =>
      makeItem({
        credentials: {
          authenticationType: ToolsetAuthenticationType.OAuth,
          isManageableByAdmin: true,
          userStatus: CredentialStatus.SignedIn,
          globalStatus: CredentialStatus.SignedIn,
        },
      });

    const openManagementLogoutConfirmation = async () => {
      await userEvent.click(
        screen.getByRole('button', { name: MANAGE_TRIGGER }),
      );
      await userEvent.click(
        screen.getByRole('button', { name: MANAGEMENT_LOGOUT_TRIGGER }),
      );
    };

    it('replaces the credentials management panel with a full-page confirmation', async () => {
      renderPanel({ item: oauthItem() });
      await openManagementLogoutConfirmation();
      expect(screen.queryByText('CredentialsManagementPanel')).toBeNull();
      expect(screen.getByRole('dialog', { name: LOGOUT_CONFIRM })).toBeTruthy();
    });

    it('calls onLogout with the requested level (not getSignedInLevel) and returns to the management panel', async () => {
      const onLogout = vi.fn().mockResolvedValue(undefined);
      const onClose = vi.fn();
      renderPanel({ item: oauthItem(), onLogout, onClose });
      await openManagementLogoutConfirmation();

      await userEvent.click(
        screen.getByRole('button', { name: LOGOUT_CONFIRM }),
      );

      /*
       * The mock trigger requests Global specifically. getSignedInLevel would
       * have picked User (it is checked first), so this proves the panel's
       * own request — not the top-level fallback — decided the level.
       */
      expect(onLogout).toHaveBeenCalledWith(oauthItem(), {
        level: CredentialsLevel.Global,
      });
      expect(onClose).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });

    it('returns to the management panel without calling onLogout when Cancel is clicked', async () => {
      const onLogout = vi.fn();
      renderPanel({ item: oauthItem(), onLogout });
      await openManagementLogoutConfirmation();

      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

      expect(onLogout).not.toHaveBeenCalled();
      expect(screen.getByText('CredentialsManagementPanel')).toBeTruthy();
    });
  });
});

describe('DetailsPanel — Unpublish', () => {
  const historyEntry = (folderPath: string[]) => ({
    folderPath,
    publishedAt: 1_700_000_000_000,
    version: '1',
  });

  const openManageMenu = () =>
    userEvent.click(screen.getByRole('button', { name: 'ManageMenuIntent' }));

  const openUnpublishConfirmation = async () => {
    await openManageMenu();
    await userEvent.click(
      await screen.findByRole('button', { name: 'UnpublishTrigger' }),
    );
  };

  const isConfirmDisabled = () =>
    screen.getByRole('button', { name: 'Unpublish' }).hasAttribute('disabled');

  const hasCheckedRadio = () =>
    screen
      .getAllByRole('radio')
      .some((radio) => (radio as HTMLInputElement).checked);

  it('withholds the entry until the history lookup resolves', async () => {
    let resolveHistory: (entries: PublishHistoryEntry[]) => void = () => {
      /* replaced synchronously by the promise executor below */
    };
    const getPublishHistory = vi.fn(
      () =>
        new Promise<PublishHistoryEntry[]>((resolve) => {
          resolveHistory = resolve;
        }),
    );
    renderPanel({ getPublishHistory, onUnpublish: vi.fn() });

    await openManageMenu();
    expect(
      screen.queryByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeNull();

    await act(async () => {
      resolveHistory([historyEntry(['Shared'])]);
    });

    expect(
      screen.getByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
  });

  it('hides the entry for a never-published item', async () => {
    renderPanel({
      getPublishHistory: vi.fn().mockResolvedValue([]),
      onUnpublish: vi.fn(),
    });

    await openManageMenu();

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'UnpublishTrigger' }),
      ).toBeNull(),
    );
  });

  it('hides the entry when the history lookup fails and retries on the next open', async () => {
    const getPublishHistory = vi
      .fn()
      .mockRejectedValueOnce(new Error('503'))
      .mockResolvedValueOnce([historyEntry(['Shared'])]);
    renderPanel({ getPublishHistory, onUnpublish: vi.fn() });

    await openManageMenu();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'UnpublishTrigger' }),
      ).toBeNull(),
    );

    await openManageMenu();

    expect(
      await screen.findByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
    expect(getPublishHistory).toHaveBeenCalledTimes(2);
  });

  /*
   * [#9500](https://github.com/epam/ai-dial-chat/issues/9500): the header
   * holds its Manage slot back until the up-front lookup settles, so a failed
   * lookup must settle too or every other entry stays hidden with Unpublish.
   */
  it('settles the up-front lookup with no folder when it fails', async () => {
    renderPanel({
      getPublishHistory: vi.fn().mockRejectedValue(new Error('503')),
      onUnpublish: vi.fn(),
      isUnpublishVisible: () => true,
    });

    expect(await screen.findByText('PublishHistorySettled')).toBeTruthy();
    expect(
      screen.queryByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeNull();
  });

  it('requests the history up front for an item the host calls unpublishable', async () => {
    const getPublishHistory = vi
      .fn()
      .mockResolvedValue([historyEntry(['Shared'])]);
    renderPanel({
      getPublishHistory,
      onUnpublish: vi.fn(),
      isUnpublishVisible: () => true,
    });

    expect(
      await screen.findByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
    expect(getPublishHistory).toHaveBeenCalledOnce();
  });

  it('requests the history up front again for the next unpublishable item', async () => {
    const getPublishHistory = vi.fn().mockResolvedValue([]);
    const props = {
      getPublishHistory,
      onUnpublish: vi.fn(),
      isUnpublishVisible: () => true,
    };
    const { rerender } = renderPanel(props);
    await waitFor(() => expect(getPublishHistory).toHaveBeenCalledOnce());

    const nextItem = { ...item, id: `${item.id}-next` };
    rerender(
      <DetailsPanel
        item={nextItem}
        isOpen
        onClose={vi.fn()}
        publishFolderItems={folderItems}
        onPublish={vi.fn().mockResolvedValue(undefined)}
        {...props}
      />,
    );

    await waitFor(() =>
      expect(getPublishHistory).toHaveBeenLastCalledWith(nextItem),
    );
  });

  it('leaves the history unrequested until reached for when the host has no unpublish rule', () => {
    const getPublishHistory = vi.fn().mockResolvedValue([]);
    renderPanel({ getPublishHistory, onUnpublish: vi.fn() });

    expect(getPublishHistory).not.toHaveBeenCalled();
  });

  it('issues the history lookup once per item across the menu and the publish view', async () => {
    const getPublishHistory = vi
      .fn()
      .mockResolvedValue([historyEntry(['Shared'])]);
    renderPanel({ getPublishHistory, onUnpublish: vi.fn() });

    await openManageMenu();
    await openManageMenu();
    await userEvent.click(screen.getByRole('button', { name: 'Publish' }));

    await waitFor(() => expect(getPublishHistory).toHaveBeenCalledOnce());
  });

  it('hides the entry when the host rule says no, even with resolved history', async () => {
    renderPanel({
      getPublishHistory: vi.fn().mockResolvedValue([historyEntry(['Shared'])]),
      onUnpublish: vi.fn(),
      isUnpublishVisible: () => false,
    });

    await openManageMenu();

    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: 'UnpublishTrigger' }),
      ).toBeNull(),
    );
  });

  it('names the single published folder and enables confirm immediately', async () => {
    renderPanel({
      getPublishHistory: vi
        .fn()
        .mockResolvedValue([historyEntry(['Organization', 'Data Science'])]),
      onUnpublish: vi.fn(),
    });

    await openUnpublishConfirmation();

    expect(screen.getByText(/Organization\/Data Science/)).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(isConfirmDisabled()).toBe(false);
  });

  it('requires a choice when the item is published to several folders', async () => {
    renderPanel({
      getPublishHistory: vi
        .fn()
        .mockResolvedValue([
          historyEntry(['Organization', 'Data Science']),
          historyEntry(['Shared']),
        ]),
      onUnpublish: vi.fn(),
    });

    await openUnpublishConfirmation();

    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(hasCheckedRadio()).toBe(false);
    expect(isConfirmDisabled()).toBe(true);

    await userEvent.click(screen.getByRole('radio', { name: 'Shared' }));

    expect(isConfirmDisabled()).toBe(false);
  });

  it('reports the chosen folder as path segments', async () => {
    const onUnpublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({
      getPublishHistory: vi
        .fn()
        .mockResolvedValue([
          historyEntry(['Organization', 'Data Science']),
          historyEntry(['Shared']),
        ]),
      onUnpublish,
    });

    await openUnpublishConfirmation();
    await userEvent.click(
      screen.getByRole('radio', { name: 'Organization/Data Science' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

    expect(onUnpublish).toHaveBeenCalledWith(item, [
      'Organization',
      'Data Science',
    ]);
  });

  it('discards the folder choice when the confirmation is cancelled', async () => {
    renderPanel({
      getPublishHistory: vi
        .fn()
        .mockResolvedValue([
          historyEntry(['Organization', 'Data Science']),
          historyEntry(['Shared']),
        ]),
      onUnpublish: vi.fn(),
    });

    await openUnpublishConfirmation();
    await userEvent.click(screen.getByRole('radio', { name: 'Shared' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openUnpublishConfirmation();

    expect(hasCheckedRadio()).toBe(false);
    expect(isConfirmDisabled()).toBe(true);
  });

  it('keeps the panel open and the folder published after a successful request', async () => {
    const onClose = vi.fn();
    const onUnpublish = vi.fn().mockResolvedValue(undefined);
    renderPanel({
      onClose,
      getPublishHistory: vi.fn().mockResolvedValue([historyEntry(['Shared'])]),
      onUnpublish,
    });

    await openUnpublishConfirmation();
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

    await waitFor(() => expect(onUnpublish).toHaveBeenCalledOnce());
    expect(onClose).not.toHaveBeenCalled();
    /* The removal is pending approval, so the folder still reads as published. */
    expect(
      screen.getByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
  });

  it('renders no error text of its own when the request rejects', async () => {
    const onUnpublish = vi.fn().mockRejectedValue(new Error('403'));
    renderPanel({
      getPublishHistory: vi.fn().mockResolvedValue([historyEntry(['Shared'])]),
      onUnpublish,
    });

    await openUnpublishConfirmation();
    await userEvent.click(screen.getByRole('button', { name: 'Unpublish' }));

    await waitFor(() => expect(onUnpublish).toHaveBeenCalledOnce());
    expect(screen.queryByRole('alert')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'UnpublishTrigger' }),
    ).toBeTruthy();
  });
});

describe('DetailsPanel host credential slot', () => {
  it('renders host forms for an open editable item and hides them in readonly mode', () => {
    const renderCredentials = vi.fn(() => (
      <div>Application credential forms</div>
    ));
    const { rerender } = render(
      <DetailsPanel
        item={item}
        isOpen
        onClose={vi.fn()}
        renderCredentials={renderCredentials}
      />,
    );
    expect(screen.getByText('Application credential forms')).toBeTruthy();
    expect(renderCredentials).toHaveBeenCalledWith(item);
    rerender(
      <DetailsPanel
        item={item}
        isOpen
        isReadonly
        onClose={vi.fn()}
        renderCredentials={renderCredentials}
      />,
    );
    expect(screen.queryByText('Application credential forms')).toBeNull();
  });
  it('does not mount credential forms while the details panel is closed', () => {
    const renderCredentials = vi.fn(() => (
      <div>Application credential forms</div>
    ));
    render(
      <DetailsPanel
        item={item}
        isOpen={false}
        onClose={vi.fn()}
        renderCredentials={renderCredentials}
      />,
    );
    expect(renderCredentials).not.toHaveBeenCalled();
  });
});

describe('DetailsPanel — markdown code-block labels', () => {
  it('names the Details tab code-block buttons with the texts code labels', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: '```ts\nconst a = 1;\n```' },
        },
      }),
      texts: {
        copyCodeAriaLabel: 'Kopieren',
        downloadCodeAriaLabel: 'Herunterladen',
      },
    });

    expect(screen.getByRole('button', { name: 'Kopieren' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Herunterladen' })).toBeTruthy();
  });
});

describe('DetailsPanel — markdown table label', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('names an overflowing Details tab table scroll region with the texts label', () => {
    mockOverflowingTables();
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Prompt,
        details: {
          promptContent: { content: '| a | b |\n| - | - |\n| 1 | 2 |' },
        },
      }),
      texts: { tableScrollRegionAriaLabel: 'Scrollbare Tabelle' },
    });

    expect(
      screen.getByRole('region', { name: 'Scrollbare Tabelle' }),
    ).toBeTruthy();
  });
});

describe('DetailsPanel — tab list', () => {
  it('renders the tabs getCatalogDetailsTabs lists for the item, in order', () => {
    const modelWithDetails = makeItem({
      details: {
        overview: { sections: [] },
        pricing: { prices: [] },
        limits: { groups: [] },
      },
    });

    renderPanel({ item: modelWithDetails });

    const tabNames = within(screen.getByRole('tablist'))
      .getAllByRole('button')
      .map((tab) => tab.textContent);
    expect(tabNames).toEqual(['About', 'Overview', 'Pricing', 'Limits']);
  });
});

describe('DetailsPanel — empty tabs', () => {
  it('shows the empty state on an About tab with no description or topics', () => {
    renderPanel({ item: makeItem({ description: '', topics: [] }) });

    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('uses the host emptyTabLabel', () => {
    renderPanel({
      item: makeItem({ description: '', topics: [] }),
      texts: { emptyTabLabel: 'Nothing here' },
    });

    expect(screen.getByText('Nothing here')).toBeTruthy();
  });

  it('renders the description instead of the empty state when there is one', () => {
    renderPanel({ item: makeItem({ description: 'A capable model' }) });

    // AboutTab is mocked in this file as 'about content'.
    expect(screen.getByText('about content')).toBeTruthy();
    expect(screen.queryByText('No data')).toBeNull();
  });
});

describe('DetailsPanel — host slots', () => {
  it('passes renderDetailsIdentity on to the header', () => {
    renderPanel({
      renderDetailsIdentity: ({ item: shown }) => (
        <span>Identity of {shown.name}</span>
      ),
    });

    expect(screen.getByText('Identity of GPT-4o')).toBeTruthy();
  });

  it('renders the About footer slot inside the About tab', () => {
    renderPanel({
      item: makeItem({ description: 'A capable model' }),
      renderAboutFooter: ({ item: shown }) => (
        <span>Footer of {shown.name}</span>
      ),
    });

    expect(screen.getByText('Footer of Claude')).toBeTruthy();
  });

  it('does not show the empty state for a bare item whose About footer renders something', () => {
    renderPanel({
      item: makeItem({ description: '', topics: [] }),
      renderAboutFooter: () => <span>Capabilities</span>,
    });

    expect(screen.getByText('Capabilities')).toBeTruthy();
    expect(screen.queryByText('No data')).toBeNull();
  });

  it('shows the empty state for a bare item whose About footer renders nothing', () => {
    renderPanel({
      item: makeItem({ description: '', topics: [] }),
      renderAboutFooter: () => null,
    });

    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('does not call the About footer slot for another tab', async () => {
    const renderAboutFooter = vi.fn(() => <span>Capabilities</span>);
    renderPanel({
      item: makeItem({
        description: 'A capable model',
        details: { overview: { sections: [] } },
      }),
      renderAboutFooter,
    });
    renderAboutFooter.mockClear();

    await userEvent.click(screen.getByRole('button', { name: 'Overview' }));

    expect(renderAboutFooter).not.toHaveBeenCalled();
  });
});

describe('DetailsPanel — versions history', () => {
  const versionHistory = {
    rows: [
      { id: 'a', version: '1.0.0' },
      { id: 'b', version: 'beta-2' },
    ],
  };

  it('passes the host-resolved history to the publish panel unchanged', async () => {
    renderPanel({ publishVersionHistory: versionHistory });

    await openPublish();

    expect(screen.getByText('versionHistory:1.0.0,beta-2')).toBeTruthy();
  });

  it('hands the publish panel no history when the host supplies none', async () => {
    renderPanel();

    await openPublish();

    expect(screen.getByText('versionHistory:none')).toBeTruthy();
  });

  it('tells the host when the publish sub-view opens and closes', async () => {
    const onPublishOpenChange = vi.fn();
    renderPanel({ onPublishOpenChange });

    expect(onPublishOpenChange).toHaveBeenLastCalledWith(false, item);

    await openPublish();

    expect(onPublishOpenChange).toHaveBeenLastCalledWith(true, item);
  });

  it('reports the sub-view closed when the panel unmounts', async () => {
    const onPublishOpenChange = vi.fn();
    const { unmount } = renderPanel({ onPublishOpenChange });
    await openPublish();

    unmount();

    expect(onPublishOpenChange).toHaveBeenLastCalledWith(false, item);
  });
});

describe('DetailsPanel — details loading skeleton', () => {
  const modelWithOverview = makeItem({
    description: 'A capable model',
    details: {
      overview: {
        sections: [
          { title: 'Prompt', specs: [{ label: 'Folder', value: 'Work' }] },
        ],
      },
    },
  });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  const openTab = async (name: string) => {
    const user = userEvent.setup({ delay: null });
    await user.click(within(screen.getByRole('tablist')).getByText(name));
  };

  it('hides fetched values during the delay and announces only when the skeleton is visible', async () => {
    renderPanel({ item: modelWithOverview, isDetailsLoading: true });
    const regions = screen.getAllByRole('status');
    await openTab('Overview');

    expect(screen.queryByText('Work')).toBeNull();
    expect(screen.queryByText('Loading details')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(regions).toContain(screen.getByText('Loading details'));
    expect(screen.queryByText('Work')).toBeNull();
  });

  it('does not show an empty state during loading or the minimum skeleton duration', async () => {
    const emptyModel = makeItem({
      description: 'A capable model',
      details: { overview: { sections: [] } },
    });
    const { rerender } = renderPanel({
      item: emptyModel,
      isDetailsLoading: true,
    });
    await openTab('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<DetailsPanel item={emptyModel} isOpen onClose={vi.fn()} />);

    expect(screen.queryByText('No data')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.getByText('No data')).toBeTruthy();
  });

  it('leaves About readable without a skeleton or loading announcement', () => {
    renderPanel({ item: modelWithOverview, isDetailsLoading: true });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('about content')).toBeTruthy();
    expect(screen.queryAllByText('skeleton')).toHaveLength(0);
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('reveals a fast details response without announcing a skeleton', async () => {
    const { rerender } = renderPanel({
      item: modelWithOverview,
      isDetailsLoading: true,
    });
    await openTab('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
    rerender(
      <DetailsPanel item={modelWithOverview} isOpen onClose={vi.fn()} />,
    );

    expect(screen.getByText('Work')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('holds a shown skeleton for its minimum duration before revealing fetched values', async () => {
    const { rerender } = renderPanel({
      item: modelWithOverview,
      isDetailsLoading: true,
    });
    await openTab('Overview');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(
      <DetailsPanel item={modelWithOverview} isOpen onClose={vi.fn()} />,
    );

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByText('Work')).toBeNull();
    expect(screen.getByText('Loading details')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText('Work')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });
});

describe('DetailsPanel — Content tab loading skeleton', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('announces a skill loading only after the instructions skeleton becomes visible', () => {
    renderPanel({
      item: makeItem({ type: CatalogEntityType.Skill, description: '' }),
      isDetailsLoading: true,
    });

    expect(screen.queryByText('Loading details')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByText('Loading details')).toBeTruthy();
  });

  it('does not mask instructions that were available before the details refresh', () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        description: '',
        details: { promptContent: { content: 'Cached instructions' } },
      }),
      isDetailsLoading: true,
    });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('Cached instructions')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('holds new instructions back until the visible skeleton minimum duration ends', () => {
    const skill = makeItem({
      id: 'skill-1',
      type: CatalogEntityType.Skill,
      description: '',
    });
    const { rerender } = renderPanel({ item: skill, isDetailsLoading: true });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(
      <DetailsPanel
        item={{
          ...skill,
          details: { promptContent: { content: 'Loaded instructions' } },
        }}
        isOpen
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByText('Loaded instructions')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.getByText('Loaded instructions')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('does not carry a previous item minimum duration onto an already-loaded prompt', () => {
    const { rerender } = renderPanel({
      item: makeItem({
        id: 'skill-1',
        type: CatalogEntityType.Skill,
        description: '',
      }),
      isDetailsLoading: true,
    });
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(
      <DetailsPanel
        item={makeItem({
          id: 'prompt-2',
          type: CatalogEntityType.Prompt,
          details: { promptContent: { content: 'Cached prompt' } },
        })}
        isOpen
        isDetailsLoading
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('Cached prompt')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });

  it('shows cached Content immediately when switching away from a loading Overview', async () => {
    renderPanel({
      item: makeItem({
        type: CatalogEntityType.Skill,
        details: {
          promptContent: { content: 'Cached instructions' },
          overview: { sections: [] },
        },
      }),
      isDetailsLoading: true,
    });
    const user = userEvent.setup({ delay: null });
    await user.click(within(screen.getByRole('tablist')).getByText('Overview'));
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByText('Loading details')).toBeTruthy();
    await user.click(within(screen.getByRole('tablist')).getByText('Details'));

    expect(screen.getByText('Cached instructions')).toBeTruthy();
    expect(screen.queryByText('Loading details')).toBeNull();
  });
});
