import type {
  UseDialFileMutationsOptions,
  UseDialFileMutationsResult,
} from './dial-file-mutations.types';
import { useDialFileDelete } from './useDialFileDelete';
import { useDialFileDownloads } from './useDialFileDownloads';
import { useDialFileTransfer } from './useDialFileTransfer';
import { useDialFolderCreation } from './useDialFolderCreation';

export type {
  UseDialFileMutationsOptions,
  UseDialFileMutationsResult,
} from './dial-file-mutations.types';

/**
 * Manages create-folder, download, delete, rename, copy, and move mutations.
 * Every mutation invalidates the shared listing cache for its affected
 * folders through `invalidateFolders`/`bumpRetry` rather than holding its own
 * cache copy; create-folder additionally uses `mergeCreatedFolder` so a newly
 * created folder appears immediately even when created from a
 * destination-folder popup browsing a different folder than the outer grid.
 */
export const useDialFileMutations = ({
  filesApi,
  bucket,
  rootLabel,
  activeTab,
  folderPath,
  currentFolder,
  sharedRootMetaRef,
  listingPermissionsCache,
  invalidateFolders,
  bumpRetry,
  mergeCreatedFolder,
  setFolderPath,
  onNotification,
  onOperationSuccess,
  downloadDestination,
  forbiddenSymbolsRegExp,
}: UseDialFileMutationsOptions): UseDialFileMutationsResult => {
  const { isCreatingFolder, onCreateFolder, onCreateFolderValidate } =
    useDialFolderCreation({
      filesApi,
      bucket,
      rootLabel,
      activeTab,
      folderPath,
      currentFolder,
      sharedRootMetaRef,
      listingPermissionsCache,
      bumpRetry,
      mergeCreatedFolder,
      onNotification,
      onOperationSuccess,
      forbiddenSymbolsRegExp,
    });

  const {
    isDownloading,
    onDownloadFiles,
    downloadBatchState,
    cancelDownloadFile,
    cancelAllDownloads,
    clearDownloadBatch,
  } = useDialFileDownloads({
    filesApi,
    bucket,
    rootLabel,
    onNotification,
    onOperationSuccess,
    downloadDestination,
  });

  const { isDeleting, onDeleteFiles } = useDialFileDelete({
    filesApi,
    bucket,
    rootLabel,
    activeTab,
    folderPath,
    sharedRootMetaRef,
    invalidateFolders,
    bumpRetry,
    setFolderPath,
    onNotification,
  });

  const {
    isRenaming,
    isCopying,
    isMoving,
    onRenameValidate,
    onMoveToFiles,
    onCopyFiles,
    cancelCopyMove,
  } = useDialFileTransfer({
    filesApi,
    bucket,
    rootLabel,
    folderPath,
    currentFolder,
    invalidateFolders,
    bumpRetry,
    setFolderPath,
    onNotification,
    onOperationSuccess,
    forbiddenSymbolsRegExp,
  });

  return {
    isCreatingFolder,
    isDownloading,
    isDeleting,
    isRenaming,
    isCopying,
    isMoving,
    onCreateFolder,
    onCreateFolderValidate,
    onDownloadFiles,
    downloadBatchState,
    cancelDownloadFile,
    cancelAllDownloads,
    clearDownloadBatch,
    onDeleteFiles,
    onRenameValidate,
    onMoveToFiles,
    onCopyFiles,
    cancelCopyMove,
  };
};
