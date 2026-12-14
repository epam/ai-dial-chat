import { readFileSync } from 'fs';
import { join } from 'path';
import type {
  UseDialFileManagerResult,
  UseDialFileManagerSectionsResult,
} from '@epam/ai-dial-chat-hooks/file-manager';
import {
  DialFileManagerActionProfile,
  DialFileManagerVariant,
  FileDownloadStatus,
  FileUploadStatus,
} from '@epam/ai-dial-chat-shared';
import type { DialFileManagerShellLabels } from '@epam/ai-dial-chat-shared';
import {
  DialFileManagerActions,
  DestinationFolderMode,
  DialFileManagerTabs,
  DialFileNodeType,
  type FileManagerGridRow,
} from '@epam/ai-dial-react-file-manager';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import DialFileManagerShell from '../DialFileManagerShell';

interface CapturedActionLabels {
  actionLabels?: Partial<Record<DialFileManagerActions, string>>;
}

interface CapturedTreeOptions extends CapturedActionLabels {
  activeTab?: DialFileManagerTabs;
  header?: string | null;
  tabsAriaLabel?: string;
  containerClassName?: string;
  loadedPaths?: Set<string>;
  loadingPaths?: Set<string>;
  loadingLabel?: string;
}

const capturedDialFileManagerProps: {
  current: {
    className?: string;
    contentClassName?: string;
    emptyStateTitle?: string;
    searchEmptyStateTitle?: string;
    filesLoadingLabel?: string;
    onCreateFolder?: unknown;
    onFolderPopupPathChange?: unknown;
    autoSelectUploadedItems?: boolean;
    onGetInfo?: unknown;
    onPreview?: unknown;
    onTableFileClick?: unknown;
    previewExtensions?: string[];
    gridOptions?: CapturedActionLabels;
    treeOptions?: CapturedTreeOptions;
    navigationPanelOptions?: { placeholder?: string };
    bulkActionsToolbarOptions?: CapturedActionLabels;
    toolbarOptions?: {
      newActions?: { uploadArchive?: { label?: string } };
    };
    sortOptions?: unknown;
    fileMetadataPopupOptions?: {
      fileMetadata?: unknown;
      loading?: boolean;
      clearMetadata?: unknown;
      header?: string;
      nameLabel?: string;
      pathLabel?: string;
      modifiedDateLabel?: string;
      sizeLabel?: string;
      authorLabel?: string;
      loadingLabel?: string;
    };
    onDestinationRequest?: (request: unknown) => void;
    destinationPanelOptions?: unknown;
    destinationFolderPopupOptions?: unknown;
  } | null;
} = { current: null };

vi.mock('@epam/ai-dial-react-file-manager', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-react-file-manager')>();
  return {
    ...actual,
    FolderDestinationPanel: (props: {
      labels?: { title?: string };
      panelLabels?: { searchPlaceholder?: string };
      item: { title: string; summary?: ReactNode };
      action: { label: string; isDisabled?: boolean; onClick: () => void };
      onClose: () => void;
      destination?: { path: string[] };
      onDestinationChange?: (destination: {
        rootKey: string;
        path: string[];
      }) => void;
    }) => (
      <div role="dialog" aria-label={props.labels?.title}>
        <div>{props.item.summary ?? props.item.title}</div>
        <p aria-label="Destination">{props.destination?.path.join('/')}</p>
        <p aria-label="Search placeholder">
          {props.panelLabels?.searchPlaceholder}
        </p>
        <button
          type="button"
          onClick={() =>
            props.onDestinationChange?.({ rootKey: 'files', path: ['reports'] })
          }
        >
          Pick reports
        </button>
        <button
          type="button"
          onClick={() =>
            props.onDestinationChange?.({ rootKey: 'files', path: [] })
          }
        >
          Pick root
        </button>
        <button type="button" onClick={props.onClose}>
          Close panel
        </button>
        <button
          type="button"
          disabled={props.action.isDisabled}
          onClick={props.action.onClick}
        >
          {props.action.label}
        </button>
      </div>
    ),
    DialFileManager: (props: {
      emptyStateTitle?: string;
      searchEmptyStateTitle?: string;
      filesLoadingLabel?: string;
      onDestinationRequest?: (request: unknown) => void;
      destinationPanelOptions?: unknown;
      destinationFolderPopupOptions?: unknown;
      onCreateFolder?: unknown;
      onFolderPopupPathChange?: unknown;
      onGetInfo?: unknown;
      onPreview?: unknown;
      onTableFileClick?: unknown;
      previewExtensions?: string[];
      autoSelectUploadedItems?: boolean;
      gridOptions?: CapturedActionLabels;
      treeOptions?: CapturedTreeOptions;
      navigationPanelOptions?: { placeholder?: string };
      bulkActionsToolbarOptions?: CapturedActionLabels;
      toolbarOptions?: {
        newActions?: { uploadArchive?: { label?: string } };
      };
      sortOptions?: unknown;
      fileMetadataPopupOptions?: {
        fileMetadata?: unknown;
        loading?: boolean;
        clearMetadata?: unknown;
        header?: string;
        nameLabel?: string;
        pathLabel?: string;
        modifiedDateLabel?: string;
        sizeLabel?: string;
        authorLabel?: string;
      };
    }) => {
      capturedDialFileManagerProps.current = props;
      return (
        <div role="region" aria-label="file manager">
          {props.emptyStateTitle}
        </div>
      );
    },
  };
});

const baseHookResult: UseDialFileManagerResult = {
  items: [],
  isLoading: false,
  error: null,
  path: '/My files',
  onPathChange: vi.fn(),
  retry: vi.fn(),
  onSearchFiles: vi.fn(),
  isSearching: false,
  searchResults: null,
  clearSearchResults: vi.fn(),
  expandedPaths: new Set(),
  loadedPaths: new Set(),
  onExpandedPathsChange: vi.fn(),
  onFolderPopupPathChange: vi.fn(),
  folderPopupLoadingPaths: new Set(),
  onUploadFiles: vi.fn(),
  onUploadArchive: vi.fn(),
  onValidateUpload: vi.fn(),
  uploadBatchState: null,
  cancelUpload: vi.fn(),
  cancelUploadFile: vi.fn(),
  clearUploadBatch: vi.fn(),
  onCreateFolder: vi.fn(),
  onCreateFolderValidate: vi.fn(),
  isCreatingFolder: false,
  onDownloadFiles: vi.fn(),
  isDownloading: false,
  downloadBatchState: null,
  cancelDownloadFile: vi.fn(),
  cancelAllDownloads: vi.fn(),
  clearDownloadBatch: vi.fn(),
  onDeleteFiles: vi.fn(),
  isDeleting: false,
  onRenameValidate: vi.fn(),
  onMoveToFiles: vi.fn(),
  isRenaming: false,
  onCopyFiles: vi.fn(),
  isCopying: false,
  isMoving: false,
  cancelCopyMove: vi.fn(),
  uploadEnabled: true,
  isNewButtonDisabled: false,
  disabledNewButtonTooltip: '',
  visibleColumns: [],
  dateLocale: 'en',
  dateOptions: {},
  actionLabels: { [DialFileManagerActions.Download]: 'Download' },
  sharedWithMeIds: undefined,
  sharedByMePaths: new Set(),
  onUnshareFiles: vi.fn(),
  isUnsharing: false,
  onRemoveFilesAccess: vi.fn(),
  isRemovingAccess: false,
  fileMetadata: undefined,
  isFileMetadataLoading: false,
  onGetInfo: vi.fn(),
  clearMetadata: vi.fn(),
  isAnyOperationInProgress: false,
};

const emptyStateCopy = { title: 'No files', description: 'Nothing here yet' };

const baseLabels: DialFileManagerShellLabels = {
  errorMessage: 'Something went wrong',
  retryLabel: 'Retry',
  hiddenFilesLabel: 'Hidden files',
  showHiddenFilesLabel: 'Show hidden',
  hideHiddenFilesLabel: 'Hide hidden',
  getSelectionLabel: (count) => `${count} selected`,
  uploadFilesLabel: 'Upload files',
  uploadArchiveAction: 'Upload archive',
  newFolderLabel: 'New folder',
  downloadLabel: 'Download',
  deleteLabel: 'Delete',
  deletingLabel: 'Deleting…',
  renameLabel: 'Rename',
  renamingLabel: 'Renaming…',
  copyLabel: 'Copy to',
  moveLabel: 'Move to',
  duplicateLabel: 'Duplicate',
  addFolderLabel: 'Add folder',
  getCopyDestinationTitle: (count) => `Copy ${count}`,
  getMoveDestinationTitle: (count) => `Move ${count}`,
  copyDestinationHeading: 'Copy to folder',
  moveDestinationHeading: 'Move to folder',
  copyDestinationButton: 'Copy',
  moveDestinationButton: 'Move',
  moveSourceDisabledTooltip: 'Unavailable for the original location',
  movedIntoItselfTooltip: 'Not into itself',
  copyingLabel: 'Copying…',
  movingLabel: 'Moving…',
  operationLoaderCopyTitle: 'Copying files',
  operationLoaderMoveTitle: 'Moving files',
  operationLoaderCancelLabel: 'Cancel',
  deleteConfirmTitle: (names) => `Delete ${names.join(', ')}?`,
  deleteConfirmBody: () => 'This cannot be undone.',
  deleteConfirmLabel: 'Delete',
  deleteCancelLabel: 'Cancel',
  getUploadQueueTitle: (count) => `Uploading ${count} files`,
  searchEmptyStateTitle: 'No results',
  folderEmptyStateTitle: 'This folder is empty',
  forbiddenSymbolsTooltip: 'Forbidden symbols',
  emptyStateByTab: {
    [DialFileManagerTabs.All]: emptyStateCopy,
    [DialFileManagerTabs.MyFiles]: emptyStateCopy,
    [DialFileManagerTabs.Shared]: emptyStateCopy,
    [DialFileManagerTabs.Organization]: emptyStateCopy,
    [DialFileManagerTabs.Review]: emptyStateCopy,
  },
  treeHeaderByTab: {
    [DialFileManagerTabs.All]: 'File storage',
    [DialFileManagerTabs.MyFiles]: 'My Files',
    [DialFileManagerTabs.Shared]: 'Shared',
    [DialFileManagerTabs.Organization]: 'Organization',
    [DialFileManagerTabs.Review]: '',
  },
  renameValidationMessages: { emptyName: 'Required', duplicateName: 'Taken' },
  conflictResolutionPopupOptions: {
    singleFileTitle: 'Conflict',
    multipleFilesTitle: 'Conflicts',
    actionLabels: {
      replace: 'Replace',
      duplicate: 'Duplicate',
      cancel: 'Cancel',
    },
    strategyLabels: {
      replaceAll: 'Replace all',
      duplicateAll: 'Duplicate all',
      decideForEach: 'Decide for each',
    },
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
  },
  unshareLabel: 'Unshare',
  unsharingLabel: 'Unsharing…',
  removeAccessLabel: 'Remove access',
  removingAccessLabel: 'Removing access…',
  infoLabel: 'Info',
  metadataHeader: 'Information',
  metadataNameLabel: 'Name:',
  metadataPathLabel: 'Path:',
  metadataModifiedDateLabel: 'Modified Date:',
  metadataSizeLabel: 'Size:',
  metadataAuthorLabel: 'Author:',
};

const renderShell = (
  hookResultOverrides?: Partial<UseDialFileManagerSectionsResult>,
  selectedPaths: Set<string> = new Set(),
  options: {
    activeTab?: DialFileManagerTabs;
    variant?: DialFileManagerVariant;
    actionProfile?: DialFileManagerActionProfile;
    labels?: DialFileManagerShellLabels;
    treeContainerClassName?: string;
    onPreview?: (path?: string) => void;
    onTableFileClick?: (row: FileManagerGridRow) => void;
    previewExtensions?: string[];
  } = {},
) =>
  render(
    <DialFileManagerShell
      hookResult={{ ...baseHookResult, ...hookResultOverrides }}
      labels={options.labels ?? baseLabels}
      activeTab={options.activeTab ?? DialFileManagerTabs.MyFiles}
      tabs={[{ value: DialFileManagerTabs.MyFiles, label: 'My Files' }]}
      onTabChange={vi.fn()}
      selectedPaths={selectedPaths}
      onSelectedPathsChange={vi.fn()}
      variant={options.variant ?? DialFileManagerVariant.Standalone}
      actionProfile={options.actionProfile ?? DialFileManagerActionProfile.Full}
      treeContainerClassName={options.treeContainerClassName}
      onPreview={options.onPreview}
      onTableFileClick={options.onTableFileClick}
      previewExtensions={options.previewExtensions}
    />,
  );

describe('DialFileManagerShell', () => {
  it('renders DialFileManager (ui-kit) with hook result data', () => {
    renderShell();
    expect(screen.getByRole('region', { name: 'file manager' })).toBeTruthy();
  });

  it('keeps uploaded items unselected by default', () => {
    renderShell();
    expect(capturedDialFileManagerProps.current?.autoSelectUploadedItems).toBe(
      false,
    );
  });

  it('shows the empty-state title from the current tab when items are empty', () => {
    renderShell();
    expect(screen.getByText(emptyStateCopy.title)).toBeTruthy();
  });

  it('shows folderEmptyStateTitle when navigated into a subfolder', () => {
    renderShell({ path: '/My files/reports/' });
    expect(screen.getByText(baseLabels.folderEmptyStateTitle)).toBeTruthy();
  });

  it('passes searchEmptyStateTitle to DialFileManager for a search with no matches', () => {
    renderShell({ searchResults: [], isSearching: false });
    expect(capturedDialFileManagerProps.current?.searchEmptyStateTitle).toBe(
      baseLabels.searchEmptyStateTitle,
    );
  });

  it('keeps the tab empty-state title outside search mode even when stale search results remain', () => {
    renderShell({ searchResults: [], isSearching: false });
    expect(capturedDialFileManagerProps.current?.emptyStateTitle).toBe(
      emptyStateCopy.title,
    );
  });

  it('shows the error/retry panel and calls retry on click', async () => {
    const retry = vi.fn();
    renderShell({ error: 'boom', retry });
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain(baseLabels.errorMessage);

    const retryButton = screen.getByRole('button', { name: 'Retry' });
    retryButton.click();
    expect(retry).toHaveBeenCalledOnce();
  });

  it('shows the upload queue with one row per file while a batch is listed', () => {
    renderShell({
      uploadBatchState: {
        isOpen: true,
        files: [
          { id: '1', name: 'a.pdf', status: FileUploadStatus.Uploading },
          { id: '2', name: 'b.pdf', status: FileUploadStatus.Completed },
        ],
      },
    });
    expect(screen.getByText('Uploading 2 files')).toBeTruthy();
    expect(screen.getByText('a.pdf')).toBeTruthy();
    expect(screen.getByText('b.pdf')).toBeTruthy();
  });

  it('does not render the upload queue when there is no batch', () => {
    renderShell({ uploadBatchState: null });
    expect(screen.queryByText(/^Uploading /)).toBeNull();
  });

  it('cancels one file from its queue row', async () => {
    const cancelUploadFile = vi.fn();
    renderShell({
      cancelUploadFile,
      uploadBatchState: {
        isOpen: true,
        files: [
          { id: 'f1', name: 'a.pdf', status: FileUploadStatus.Uploading },
        ],
      },
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel "a.pdf"' }),
    );

    expect(cancelUploadFile).toHaveBeenCalledWith('f1');
  });

  it('aborts what is left and clears the queue when it is closed', async () => {
    const cancelUpload = vi.fn();
    const clearUploadBatch = vi.fn();
    renderShell({
      cancelUpload,
      clearUploadBatch,
      uploadBatchState: {
        isOpen: true,
        files: [
          { id: 'f1', name: 'a.pdf', status: FileUploadStatus.Completed },
        ],
      },
    });

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(cancelUpload).toHaveBeenCalledOnce();
    expect(clearUploadBatch).toHaveBeenCalledOnce();
  });

  it('shows uploads and downloads in one queue, titled from both counts', () => {
    renderShell(
      {
        uploadBatchState: {
          isOpen: true,
          files: [
            { id: 'u1', name: 'a.pdf', status: FileUploadStatus.Uploading },
          ],
        },
        downloadBatchState: {
          isOpen: true,
          files: [
            {
              id: 'd1',
              name: 'files.zip',
              status: FileDownloadStatus.Downloading,
            },
          ],
        },
      },
      new Set(),
      {
        labels: {
          ...baseLabels,
          getTransferQueueTitle: ({ uploads, downloads }) =>
            `${uploads} up, ${downloads} down`,
        },
      },
    );

    expect(screen.getByText('1 up, 1 down')).toBeTruthy();
    expect(screen.getByText('a.pdf')).toBeTruthy();
    expect(screen.getByText('files.zip')).toBeTruthy();
  });

  it('cancels a download from its queue row', async () => {
    const cancelDownloadFile = vi.fn();
    const cancelUploadFile = vi.fn();
    renderShell({
      cancelDownloadFile,
      cancelUploadFile,
      downloadBatchState: {
        isOpen: true,
        files: [
          {
            id: 'd1',
            name: 'report.pdf',
            status: FileDownloadStatus.Downloading,
          },
        ],
      },
    });

    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel "report.pdf"' }),
    );

    expect(cancelDownloadFile).toHaveBeenCalledWith('d1');
    expect(cancelUploadFile).not.toHaveBeenCalled();
  });

  it('stops and clears uploads and downloads alike when the queue is closed', async () => {
    const cancelAllDownloads = vi.fn();
    const clearDownloadBatch = vi.fn();
    const cancelUpload = vi.fn();
    const clearUploadBatch = vi.fn();
    renderShell({
      cancelAllDownloads,
      clearDownloadBatch,
      cancelUpload,
      clearUploadBatch,
      downloadBatchState: {
        isOpen: true,
        files: [
          {
            id: 'd1',
            name: 'report.pdf',
            status: FileDownloadStatus.Completed,
          },
        ],
      },
    });

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(cancelAllDownloads).toHaveBeenCalledOnce();
    expect(clearDownloadBatch).toHaveBeenCalledOnce();
    expect(cancelUpload).toHaveBeenCalledOnce();
    expect(clearUploadBatch).toHaveBeenCalledOnce();
  });

  describe('Copy and Move destination panel', () => {
    const file = {
      id: 'a',
      name: 'a.txt',
      path: '/My files/reports/a.txt',
      parentPath: '/My files/reports',
      folderId: 'f',
      nodeType: DialFileNodeType.ITEM,
    };
    const root = {
      id: 'root',
      name: 'My files',
      path: '/My files',
      parentPath: '',
      folderId: 'root',
      nodeType: DialFileNodeType.FOLDER,
      items: [
        {
          id: 'reports',
          name: 'reports',
          /* Folder paths from the listing end with a slash. */
          path: '/My files/reports/',
          parentPath: '/My files',
          folderId: 'reports',
          nodeType: DialFileNodeType.FOLDER,
          items: [file],
        },
      ],
    };
    const loadedFolders = new Set(['/My files/', '/My files/reports/']);
    const startRequest = (mode: DestinationFolderMode) => {
      const request = {
        mode,
        items: [file],
        sourceFolder: '/My files/reports/',
        confirm: vi.fn(),
        cancel: vi.fn(),
      };
      act(() => {
        capturedDialFileManagerProps.current?.onDestinationRequest?.(request);
      });
      return request;
    };

    it('takes Copy and Move requests itself instead of using the built-in panel', () => {
      renderShell({ items: [root] });

      expect(
        capturedDialFileManagerProps.current?.onDestinationRequest,
      ).toBeTypeOf('function');
      expect(
        capturedDialFileManagerProps.current?.destinationPanelOptions,
      ).toBeUndefined();
      expect(
        capturedDialFileManagerProps.current?.destinationFolderPopupOptions,
      ).toBeUndefined();
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('opens the panel with the mode title and lists the affected item', () => {
      renderShell({ items: [root] });
      startRequest(DestinationFolderMode.Move);

      expect(screen.getByRole('dialog', { name: 'Move 1' })).toBeTruthy();
      expect(screen.getByText('a.txt')).toBeTruthy();
    });

    it('lists every affected item when several are copied or moved', () => {
      renderShell({ items: [root] });
      const second = {
        ...file,
        id: 'b',
        name: 'b.txt',
        path: '/My files/reports/b.txt',
      };
      act(() => {
        capturedDialFileManagerProps.current?.onDestinationRequest?.({
          mode: DestinationFolderMode.Copy,
          items: [file, second],
          sourceFolder: '/My files/reports/',
          confirm: vi.fn(),
          cancel: vi.fn(),
        });
      });

      expect(screen.getByRole('dialog', { name: 'Copy 2' })).toBeTruthy();
      expect(screen.getByText('a.txt')).toBeTruthy();
      expect(screen.getByText('b.txt')).toBeTruthy();
    });

    it('passes the host-translated panel text through to the panel', () => {
      renderShell({ items: [root] }, new Set(), {
        labels: {
          ...baseLabels,
          destinationPanelTexts: { searchPlaceholder: 'Ordner suchen' },
        },
      });
      startRequest(DestinationFolderMode.Copy);
      expect(screen.getByLabelText('Search placeholder').textContent).toBe(
        'Ordner suchen',
      );
    });

    it('starts Copy on the source folder', () => {
      renderShell({ items: [root] });
      startRequest(DestinationFolderMode.Copy);
      expect(screen.getByLabelText('Destination').textContent).toBe('reports');
    });

    it('loads the source folder Move opens on and keeps Move disabled', () => {
      const onFolderPopupPathChange = vi.fn();
      renderShell({ items: [root], onFolderPopupPathChange });
      startRequest(DestinationFolderMode.Move);

      expect(onFolderPopupPathChange).toHaveBeenCalledWith('/My files/reports');
      expect(
        (
          screen.getByRole('button', {
            name: baseLabels.moveDestinationButton,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });

    it('starts Move on the source folder and keeps Move disabled there', () => {
      renderShell({ items: [root], loadedPaths: loadedFolders });
      startRequest(DestinationFolderMode.Move);
      expect(screen.getByLabelText('Destination').textContent).toBe('reports');
      expect(
        (
          screen.getByRole('button', {
            name: baseLabels.moveDestinationButton,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });

    it('disables Move once the source folder is picked', async () => {
      renderShell({ items: [root] });
      startRequest(DestinationFolderMode.Move);
      await userEvent.click(
        screen.getByRole('button', { name: 'Pick reports' }),
      );
      expect(
        (
          screen.getByRole('button', {
            name: baseLabels.moveDestinationButton,
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });

    it('confirms the destination and closes the panel', async () => {
      renderShell({ items: [root], loadedPaths: loadedFolders });
      const request = startRequest(DestinationFolderMode.Copy);

      await userEvent.click(screen.getByRole('button', { name: 'Pick root' }));
      await userEvent.click(
        screen.getByRole('button', { name: baseLabels.copyDestinationButton }),
      );

      expect(request.confirm).toHaveBeenCalledWith('/My files', root.items);
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('cancels the request when the panel is closed', async () => {
      renderShell({ items: [root] });
      const request = startRequest(DestinationFolderMode.Copy);

      await userEvent.click(
        screen.getByRole('button', { name: 'Close panel' }),
      );

      expect(request.cancel).toHaveBeenCalledOnce();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('forwards DialFileManager onCreateFolder arguments unchanged, so the destination-folder popup targets its own browsed path via the same fallback', async () => {
    const onCreateFolder = vi.fn().mockResolvedValue(false);
    renderShell({ onCreateFolder });
    const forwardCreateFolder = capturedDialFileManagerProps.current
      ?.onCreateFolder as (
      file: { fileContent: File; name: string },
      folderPath: string,
      fileId: string,
    ) => Promise<void>;
    const file = {
      fileContent: new File([], '.dial_folder'),
      name: '.dial_folder',
    };

    await expect(
      forwardCreateFolder(
        file,
        '/My files/reports/archive',
        '/My files/reports/archive/.dial_folder',
      ),
    ).resolves.toBeUndefined();
    expect(onCreateFolder).toHaveBeenCalledWith(
      file,
      '/My files/reports/archive',
      '/My files/reports/archive/.dial_folder',
    );
  });

  it('passes loaded and popup-loading paths through the tree options', () => {
    const loadedPaths = new Set(['/My files/Loaded folder/']);
    const folderPopupLoadingPaths = new Set(['/My files/Loading folder/']);

    renderShell({ loadedPaths, folderPopupLoadingPaths });

    expect(capturedDialFileManagerProps.current?.treeOptions?.loadedPaths).toBe(
      loadedPaths,
    );
    expect(
      capturedDialFileManagerProps.current?.treeOptions?.loadingPaths,
    ).toBe(folderPopupLoadingPaths);
  });

  it('leaves the tree container classes to the file manager for the standalone variant', () => {
    renderShell();

    expect(
      capturedDialFileManagerProps.current?.treeOptions?.containerClassName,
    ).toBeUndefined();
  });

  it('keeps the attach tree container classes by default', () => {
    renderShell(undefined, new Set(), {
      variant: DialFileManagerVariant.Attach,
    });

    expect(
      capturedDialFileManagerProps.current?.treeOptions?.containerClassName,
    ).toContain('w-[360px]');
  });

  it('lets the host replace the tree container classes in any variant', () => {
    const treeContainerClassName = 'min-h-0 w-[300px] shrink-0 h-full';

    renderShell(undefined, new Set(), {
      variant: DialFileManagerVariant.Attach,
      treeContainerClassName,
    });

    expect(
      capturedDialFileManagerProps.current?.treeOptions?.containerClassName,
    ).toBe(treeContainerClassName);
  });

  it('passes Duplicate through to DialFileManager action labels when the hook result includes it', () => {
    renderShell({
      actionLabels: {
        [DialFileManagerActions.Download]: 'Download',
        [DialFileManagerActions.Duplicate]: 'Duplicate',
      },
    });
    expect(
      capturedDialFileManagerProps.current?.gridOptions?.actionLabels?.[
        DialFileManagerActions.Duplicate
      ],
    ).toBe(baseLabels.duplicateLabel);
  });

  it('passes File manager copy, move, and hidden-files labels to action surfaces', () => {
    renderShell({
      actionLabels: {
        [DialFileManagerActions.Download]: 'Download',
        [DialFileManagerActions.Copy]: 'Copy',
        [DialFileManagerActions.Move]: 'Move',
      },
    });

    const props = capturedDialFileManagerProps.current;
    expect(
      props?.gridOptions?.actionLabels?.[DialFileManagerActions.Copy],
    ).toBe(baseLabels.copyLabel);
    expect(
      props?.gridOptions?.actionLabels?.[DialFileManagerActions.Move],
    ).toBe(baseLabels.moveLabel);
    expect(
      props?.bulkActionsToolbarOptions?.actionLabels?.[
        DialFileManagerActions.Copy
      ],
    ).toBe(baseLabels.copyLabel);
    expect(
      props?.bulkActionsToolbarOptions?.actionLabels?.[
        DialFileManagerActions.Move
      ],
    ).toBe(baseLabels.moveLabel);
  });

  it('omits Duplicate from DialFileManager action labels when the hook result excludes it', () => {
    renderShell({
      actionLabels: { [DialFileManagerActions.Download]: 'Download' },
    });
    expect(
      capturedDialFileManagerProps.current?.gridOptions?.actionLabels?.[
        DialFileManagerActions.Duplicate
      ],
    ).toBeUndefined();
  });

  it('includes Info in gridOptions action labels when the hook result includes it', () => {
    renderShell({
      actionLabels: {
        [DialFileManagerActions.Download]: 'Download',
        [DialFileManagerActions.Info]: 'Info',
      },
    });
    expect(
      capturedDialFileManagerProps.current?.gridOptions?.actionLabels?.[
        DialFileManagerActions.Info
      ],
    ).toBe(baseLabels.infoLabel);
  });

  it('omits Info from gridOptions action labels when the hook result excludes it', () => {
    renderShell({
      actionLabels: { [DialFileManagerActions.Download]: 'Download' },
    });
    expect(
      capturedDialFileManagerProps.current?.gridOptions?.actionLabels?.[
        DialFileManagerActions.Info
      ],
    ).toBeUndefined();
  });

  it('never includes Info in treeOptions or bulkActionsToolbarOptions action labels, even when the hook result includes it', () => {
    renderShell({
      actionLabels: {
        [DialFileManagerActions.Download]: 'Download',
        [DialFileManagerActions.Info]: 'Info',
      },
    });
    expect(
      capturedDialFileManagerProps.current?.treeOptions?.actionLabels?.[
        DialFileManagerActions.Info
      ],
    ).toBeUndefined();
    expect(
      capturedDialFileManagerProps.current?.bulkActionsToolbarOptions
        ?.actionLabels?.[DialFileManagerActions.Info],
    ).toBeUndefined();
  });

  it('passes onGetInfo straight through to DialFileManager', () => {
    const onGetInfo = vi.fn();
    renderShell({ onGetInfo });
    expect(capturedDialFileManagerProps.current?.onGetInfo).toBe(onGetInfo);
  });

  describe('Preview action', () => {
    const labelsWithPreview: DialFileManagerShellLabels = {
      ...baseLabels,
      previewLabel: 'Preview',
    };

    it('adds Preview to gridOptions action labels when labels.previewLabel is given', () => {
      renderShell(undefined, new Set(), { labels: labelsWithPreview });
      expect(
        capturedDialFileManagerProps.current?.gridOptions?.actionLabels?.[
          DialFileManagerActions.Preview
        ],
      ).toBe('Preview');
    });

    it('omits Preview from gridOptions action labels without labels.previewLabel', () => {
      renderShell();
      expect(
        capturedDialFileManagerProps.current?.gridOptions?.actionLabels?.[
          DialFileManagerActions.Preview
        ],
      ).toBeUndefined();
    });

    it('keeps Info alongside Preview in gridOptions action labels', () => {
      renderShell(
        {
          actionLabels: {
            [DialFileManagerActions.Download]: 'Download',
            [DialFileManagerActions.Info]: 'Info',
          },
        },
        new Set(),
        { labels: labelsWithPreview },
      );
      const labels =
        capturedDialFileManagerProps.current?.gridOptions?.actionLabels;
      expect(labels?.[DialFileManagerActions.Preview]).toBe('Preview');
      expect(labels?.[DialFileManagerActions.Info]).toBe(baseLabels.infoLabel);
    });

    it('never includes Preview in treeOptions or bulkActionsToolbarOptions action labels', () => {
      renderShell(undefined, new Set(), { labels: labelsWithPreview });
      expect(
        capturedDialFileManagerProps.current?.treeOptions?.actionLabels?.[
          DialFileManagerActions.Preview
        ],
      ).toBeUndefined();
      expect(
        capturedDialFileManagerProps.current?.bulkActionsToolbarOptions
          ?.actionLabels?.[DialFileManagerActions.Preview],
      ).toBeUndefined();
    });

    it('passes onTableFileClick straight through to DialFileManager', () => {
      const onTableFileClick = vi.fn();
      renderShell(undefined, new Set(), { onTableFileClick });
      expect(capturedDialFileManagerProps.current?.onTableFileClick).toBe(
        onTableFileClick,
      );
    });

    it('passes onPreview and previewExtensions straight through to DialFileManager', () => {
      const onPreview = vi.fn();
      const previewExtensions = ['.md', '.txt'];
      renderShell(undefined, new Set(), { onPreview, previewExtensions });
      expect(capturedDialFileManagerProps.current?.onPreview).toBe(onPreview);
      expect(capturedDialFileManagerProps.current?.previewExtensions).toBe(
        previewExtensions,
      );
    });
  });

  it('builds fileMetadataPopupOptions from hook state and translated labels', () => {
    const fileMetadata = {
      name: 'report.pdf',
    } as UseDialFileManagerResult['fileMetadata'];
    const clearMetadata = vi.fn();
    renderShell({ fileMetadata, isFileMetadataLoading: true, clearMetadata });

    expect(
      capturedDialFileManagerProps.current?.fileMetadataPopupOptions,
    ).toEqual({
      fileMetadata,
      loading: true,
      clearMetadata,
      header: baseLabels.metadataHeader,
      nameLabel: baseLabels.metadataNameLabel,
      pathLabel: baseLabels.metadataPathLabel,
      modifiedDateLabel: baseLabels.metadataModifiedDateLabel,
      sizeLabel: baseLabels.metadataSizeLabel,
      authorLabel: baseLabels.metadataAuthorLabel,
    });
  });

  it('forwards the translated loading announcements to the grid, the tree and the metadata popup', () => {
    renderShell(undefined, new Set(), {
      labels: {
        ...baseLabels,
        filesLoadingLabel: 'Chargement des fichiers',
        foldersLoadingLabel: 'Chargement des dossiers',
        metadataLoadingLabel: 'Chargement des informations',
      },
    });

    const props = capturedDialFileManagerProps.current;
    expect(props?.filesLoadingLabel).toBe('Chargement des fichiers');
    expect(props?.treeOptions?.loadingLabel).toBe('Chargement des dossiers');
    expect(props?.fileMetadataPopupOptions?.loadingLabel).toBe(
      'Chargement des informations',
    );
  });

  it('leaves the file manager its own loading announcements when the host sets none', () => {
    renderShell();

    const props = capturedDialFileManagerProps.current;
    expect(props?.filesLoadingLabel).toBeUndefined();
    expect(props?.treeOptions?.loadingLabel).toBeUndefined();
    expect(props?.fileMetadataPopupOptions?.loadingLabel).toBeUndefined();
  });

  describe('consolidated operation overlay', () => {
    const consolidatedOverlayLabels = [
      baseLabels.deletingLabel,
      baseLabels.renamingLabel,
      baseLabels.unsharingLabel,
      baseLabels.removingAccessLabel,
    ];

    const expectNoConsolidatedOverlay = () => {
      consolidatedOverlayLabels.forEach((label) => {
        expect(screen.queryByRole('img', { name: label })).toBeNull();
      });
    };

    it('shows no overlay while a download runs, since downloads are queue rows', () => {
      renderShell({ isDownloading: true });

      expectNoConsolidatedOverlay();
      expect(screen.queryByRole('img', { name: 'Downloading…' })).toBeNull();
    });

    it('shows the deleting label while isDeleting is true', () => {
      renderShell({ isDeleting: true });
      expect(
        screen.getByRole('img', { name: baseLabels.deletingLabel }),
      ).toBeTruthy();
    });

    it('shows the renaming label while isRenaming is true and isMoving is false', () => {
      renderShell({ isRenaming: true, isMoving: false });
      expect(
        screen.getByRole('img', { name: baseLabels.renamingLabel }),
      ).toBeTruthy();
    });

    it('shows the unsharing label while isUnsharing is true', () => {
      renderShell({ isUnsharing: true });
      expect(
        screen.getByRole('img', { name: baseLabels.unsharingLabel }),
      ).toBeTruthy();
    });

    it('shows the removing-access label while isRemovingAccess is true', () => {
      renderShell({ isRemovingAccess: true });
      expect(
        screen.getByRole('img', { name: baseLabels.removingAccessLabel }),
      ).toBeTruthy();
    });

    it('renders no overlay when none of the five covered flags is true', () => {
      renderShell();
      expectNoConsolidatedOverlay();
    });

    it('does not render the overlay while isCopying is true, showing OperationLoaderModal instead', () => {
      renderShell({ isCopying: true });
      expect(
        screen.getByText(baseLabels.operationLoaderCopyTitle),
      ).toBeTruthy();
      expectNoConsolidatedOverlay();
    });

    it('does not render the overlay while isMoving is true, showing OperationLoaderModal instead', () => {
      renderShell({ isMoving: true });
      expect(
        screen.getByText(baseLabels.operationLoaderMoveTitle),
      ).toBeTruthy();
      expectNoConsolidatedOverlay();
    });

    it('does not render the overlay while an upload batch is active, showing the upload queue instead', () => {
      renderShell({
        uploadBatchState: {
          isOpen: true,
          files: [
            { id: '1', name: 'a.pdf', status: FileUploadStatus.Uploading },
          ],
        },
      });
      expect(screen.getByText('Uploading 1 files')).toBeTruthy();
      expectNoConsolidatedOverlay();
    });

    it('shows the deleting label even while a download runs, since downloads have no overlay', () => {
      renderShell({ isDownloading: true, isDeleting: true });
      expect(
        screen.getByRole('img', { name: baseLabels.deletingLabel }),
      ).toBeTruthy();
    });

    it('prioritizes the deleting label over the renaming label when both are unexpectedly true', () => {
      renderShell({ isDeleting: true, isRenaming: true, isMoving: false });
      expect(
        screen.getByRole('img', { name: baseLabels.deletingLabel }),
      ).toBeTruthy();
      expect(
        screen.queryByRole('img', { name: baseLabels.renamingLabel }),
      ).toBeNull();
    });

    it('prioritizes the renaming label over the unsharing label when both are unexpectedly true', () => {
      renderShell({
        isRenaming: true,
        isMoving: false,
        isUnsharing: true,
      });
      expect(
        screen.getByRole('img', { name: baseLabels.renamingLabel }),
      ).toBeTruthy();
      expect(
        screen.queryByRole('img', { name: baseLabels.unsharingLabel }),
      ).toBeNull();
    });

    it('prioritizes the unsharing label over the removing-access label when both are unexpectedly true', () => {
      renderShell({ isUnsharing: true, isRemovingAccess: true });
      expect(
        screen.getByRole('img', { name: baseLabels.unsharingLabel }),
      ).toBeTruthy();
      expect(
        screen.queryByRole('img', { name: baseLabels.removingAccessLabel }),
      ).toBeNull();
    });
  });

  it('never imports useTranslation from react-i18next', () => {
    const source = readFileSync(
      join(__dirname, '../DialFileManagerShell.tsx'),
      'utf-8',
    );
    expect(source).not.toContain('react-i18next');
  });

  describe('sort labels', () => {
    it('forwards host sort labels as the file manager sortOptions', () => {
      renderShell(undefined, new Set(), {
        labels: {
          ...baseLabels,
          sort: {
            label: 'Sort',
            fieldLabels: {
              name: 'Name',
              updatedAt: 'Modified date',
              size: 'Size',
            },
            directionLabels: { asc: 'Ascending', desc: 'Descending' },
          },
        },
      });

      expect(capturedDialFileManagerProps.current?.sortOptions).toEqual({
        label: 'Sort',
        fieldLabels: {
          name: 'Name',
          updatedAt: 'Modified date',
          size: 'Size',
        },
        directionLabels: { asc: 'Ascending', desc: 'Descending' },
      });
    });

    it('passes no sortOptions when the host gives no sort labels', () => {
      renderShell();

      expect(capturedDialFileManagerProps.current?.sortOptions).toBeUndefined();
    });
  });

  describe('uploadArchive toolbar entry', () => {
    it('is present for standalone my_files with WRITE and Full profile', () => {
      renderShell({ uploadEnabled: true }, new Set(), {
        activeTab: DialFileManagerTabs.MyFiles,
        variant: DialFileManagerVariant.Standalone,
        actionProfile: DialFileManagerActionProfile.Full,
      });
      expect(
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive,
      ).toEqual({ label: baseLabels.uploadArchiveAction, icon: null });
    });

    it('is absent on the shared tab', () => {
      renderShell({ uploadEnabled: true }, new Set(), {
        activeTab: DialFileManagerTabs.Shared,
        variant: DialFileManagerVariant.Standalone,
        actionProfile: DialFileManagerActionProfile.Full,
      });
      expect(
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive,
      ).toBeUndefined();
    });

    it('is absent on the organization tab', () => {
      renderShell({ uploadEnabled: true }, new Set(), {
        activeTab: DialFileManagerTabs.Organization,
        variant: DialFileManagerVariant.Standalone,
        actionProfile: DialFileManagerActionProfile.Full,
      });
      expect(
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive,
      ).toBeUndefined();
    });

    it('is absent in the attach modal (variant Attach)', () => {
      renderShell({ uploadEnabled: true }, new Set(), {
        activeTab: DialFileManagerTabs.MyFiles,
        variant: DialFileManagerVariant.Attach,
        actionProfile: DialFileManagerActionProfile.Attach,
      });
      expect(
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive,
      ).toBeUndefined();
    });

    it('is absent without WRITE permission (uploadEnabled false)', () => {
      renderShell({ uploadEnabled: false }, new Set(), {
        activeTab: DialFileManagerTabs.MyFiles,
        variant: DialFileManagerVariant.Standalone,
        actionProfile: DialFileManagerActionProfile.Full,
      });
      expect(
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive,
      ).toBeUndefined();
    });

    it('is absent when actionProfile is Browse (not Full)', () => {
      renderShell({ uploadEnabled: true }, new Set(), {
        activeTab: DialFileManagerTabs.MyFiles,
        variant: DialFileManagerVariant.Standalone,
        actionProfile: DialFileManagerActionProfile.Browse,
      });
      expect(
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive,
      ).toBeUndefined();
    });
  });

  describe('All tab gating by sectionTab', () => {
    const renderAll = (
      sectionTab: DialFileManagerTabs,
      overrides: Partial<UseDialFileManagerSectionsResult> = {},
      labels?: DialFileManagerShellLabels,
    ) =>
      renderShell(
        { uploadEnabled: true, sectionTab, ...overrides },
        new Set(),
        {
          activeTab: DialFileManagerTabs.All,
          variant: DialFileManagerVariant.Standalone,
          actionProfile: DialFileManagerActionProfile.Full,
          labels,
        },
      );

    it('offers upload-archive on the All tab inside My files', () => {
      renderAll(DialFileManagerTabs.MyFiles);
      expect(
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive,
      ).toEqual({ label: baseLabels.uploadArchiveAction, icon: null });
    });

    it('hides upload-archive on the All tab inside Organization', () => {
      renderAll(DialFileManagerTabs.Organization);
      expect(
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive,
      ).toBeUndefined();
    });

    it('shows the browsed section empty state at a section root', () => {
      renderAll(
        DialFileManagerTabs.Shared,
        { path: '/Shared' },
        {
          ...baseLabels,
          emptyStateByTab: {
            ...baseLabels.emptyStateByTab,
            [DialFileManagerTabs.Shared]: {
              title: 'Nothing shared with you yet',
              description: '',
            },
          },
        },
      );
      expect(screen.getByText('Nothing shared with you yet')).toBeTruthy();
    });

    it('keeps All as the strip value and as the tabs label key, with no visible tree header', () => {
      renderAll(DialFileManagerTabs.Shared);
      expect(capturedDialFileManagerProps.current?.treeOptions?.activeTab).toBe(
        DialFileManagerTabs.All,
      );
      expect(
        capturedDialFileManagerProps.current?.treeOptions?.header,
      ).toBeNull();
      expect(
        capturedDialFileManagerProps.current?.treeOptions?.tabsAriaLabel,
      ).toBe('File storage');
    });

    it('shows the host-provided treeHeader above the tabs', () => {
      renderAll(
        DialFileManagerTabs.Shared,
        {},
        {
          ...baseLabels,
          treeHeader: 'File storage',
        },
      );
      expect(capturedDialFileManagerProps.current?.treeOptions?.header).toBe(
        'File storage',
      );
    });

    it('leaves the file manager content padding to the manager on the standalone page', () => {
      renderAll(DialFileManagerTabs.Shared);
      const props = capturedDialFileManagerProps.current;
      expect(props?.contentClassName).toBeUndefined();
      expect(props?.className?.split(' ')).not.toContain('p-0');
    });

    it('never renders a page heading of its own, even with a treeHeader', () => {
      renderAll(
        DialFileManagerTabs.Shared,
        {},
        {
          ...baseLabels,
          treeHeader: 'File storage',
        },
      );
      expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    });

    it('keeps the attach modal content flush with its own padding', () => {
      renderShell({ uploadEnabled: true }, new Set(), {
        variant: DialFileManagerVariant.Attach,
      });
      const props = capturedDialFileManagerProps.current;
      expect(props?.contentClassName).toBe('px-0 pb-0');
      expect(props?.className?.split(' ')).toContain('p-0');
    });

    it('gates on activeTab only when the controller has no sectionTab', () => {
      const renderOnMyFiles = (sectionTab?: DialFileManagerTabs) =>
        renderShell({ uploadEnabled: true, sectionTab }, new Set(), {
          activeTab: DialFileManagerTabs.MyFiles,
          variant: DialFileManagerVariant.Standalone,
          actionProfile: DialFileManagerActionProfile.Full,
        });
      const uploadArchive = () =>
        capturedDialFileManagerProps.current?.toolbarOptions?.newActions
          ?.uploadArchive;

      const { unmount } = renderOnMyFiles();
      expect(uploadArchive()).toEqual({
        label: baseLabels.uploadArchiveAction,
        icon: null,
      });
      unmount();

      renderOnMyFiles(DialFileManagerTabs.Organization);
      expect(uploadArchive()).toBeUndefined();
    });
  });

  /*
   * The attach container replaces the package's default panel class, so it
   * must carry the fixed width itself or long folder names widen the panel.
   */
  it('keeps the attach-mode folders panel at a fixed, non-shrinking width', () => {
    renderShell({}, new Set(), {
      activeTab: DialFileManagerTabs.MyFiles,
      variant: DialFileManagerVariant.Attach,
      actionProfile: DialFileManagerActionProfile.Attach,
    });
    const classes =
      capturedDialFileManagerProps.current?.treeOptions?.containerClassName?.split(
        ' ',
      );
    expect(classes).toEqual(expect.arrayContaining(['w-[360px]', 'shrink-0']));
  });

  describe('search placeholder', () => {
    const labels: DialFileManagerShellLabels = {
      ...baseLabels,
      searchPlaceholderByTab: {
        [DialFileManagerTabs.MyFiles]: 'Search in My files...',
        [DialFileManagerTabs.Shared]: 'Search in Shared files...',
        [DialFileManagerTabs.Organization]: 'Search in Organization files...',
      },
    };
    const placeholder = (): string | undefined =>
      capturedDialFileManagerProps.current?.navigationPanelOptions?.placeholder;

    it('names the storage of the selected tab', () => {
      renderShell({}, new Set(), {
        activeTab: DialFileManagerTabs.Shared,
        labels,
      });
      expect(placeholder()).toBe('Search in Shared files...');
    });

    it('names the browsed section on the All tab', () => {
      renderShell({ sectionTab: DialFileManagerTabs.Organization }, new Set(), {
        activeTab: DialFileManagerTabs.All,
        labels,
      });
      expect(placeholder()).toBe('Search in Organization files...');
    });

    it('leaves the default placeholder when the host passes none', () => {
      renderShell();
      expect(placeholder()).toBeUndefined();
    });
  });
});
