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
export const useDialFileMutations = (
  options: UseDialFileMutationsOptions,
): UseDialFileMutationsResult => {
  /* Each sub-hook destructures only its own `Pick` of the options. */
  const { isCreatingFolder, onCreateFolder, onCreateFolderValidate } =
    useDialFolderCreation(options);

  const {
    isDownloading,
    onDownloadFiles,
    downloadBatchState,
    cancelDownloadFile,
    cancelAllDownloads,
    clearDownloadBatch,
  } = useDialFileDownloads(options);

  const { isDeleting, onDeleteFiles } = useDialFileDelete(options);

  const {
    isRenaming,
    isCopying,
    isMoving,
    onRenameValidate,
    onMoveToFiles,
    onCopyFiles,
    cancelCopyMove,
  } = useDialFileTransfer(options);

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
