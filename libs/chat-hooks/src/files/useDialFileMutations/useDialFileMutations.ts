import type { DeleteItemDto } from '@epam/ai-dial-chat-api-client';
import { DeleteItemDtoNodeTypeEnum } from '@epam/ai-dial-chat-api-client';
import { getParentFolderPath } from '@epam/ai-dial-chat-shared';
import type {
  DialDeletedItem,
  DialFile,
  DialUploadFileItem,
} from '@epam/ai-dial-react-file-manager';
import {
  DialFileManagerTabs,
  DialFileNodeType,
} from '@epam/ai-dial-react-file-manager';
import { NOT_ALLOWED_SYMBOLS, NotificationVariant } from '@epam/ai-dial-ui-kit';
import { useCallback, useRef, useState } from 'react';
import {
  getVirtualPathName,
  hasForbiddenNameSymbols,
  parseNewFolderVirtualPath,
  resolveOwnerCoords,
} from '../dial-file-manager-path.util';
import { RESERVED_MARKER_NAME } from '../dial-file-manager.model';
import type { FileNameValidationError } from '../dial-file-manager.types';
import {
  FileManagerNotificationReason,
  FileNameValidationErrorReason,
  FileOperationKind,
} from '../dial-file-manager.types';
import { virtualPathToApiPath } from '../resolve-dial-file-api-path';
import type {
  UseDialFileMutationsOptions,
  UseDialFileMutationsResult,
} from './dial-file-mutations.types';
import { useDialFileDownloads } from './useDialFileDownloads';
import { useDialFileTransfer } from './useDialFileTransfer';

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
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  /*
   * The host `DialFileManager` grid shows this validation result inline
   * while the user types but does not reliably gate its own `onCreateFolder`
   * confirm callback on it — and the name it eventually passes to
   * `onCreateFolder` is derived by splitting a constructed virtual path on
   * '/', which silently swallows an embedded '/' the user typed as if it
   * were a path separator (see [#7968](https://github.com/epam/ai-dial-chat/issues/7968)). Track the last live-typed validation
   * result here so `onCreateFolder` can refuse even when the value it
   * receives no longer reflects that error.
   */
  const lastLiveValidationErrorRef = useRef<FileNameValidationError | null>(
    null,
  );

  const onCreateFolderValidate = useCallback(
    (name: string, parentFolder: DialFile): FileNameValidationError | null => {
      let error: FileNameValidationError | null = null;
      if (!name || name.trim() === '') {
        error = { reason: FileNameValidationErrorReason.Empty };
      } else if (hasForbiddenNameSymbols(name, forbiddenSymbolsRegExp)) {
        error = {
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
          symbols: NOT_ALLOWED_SYMBOLS,
        };
      } else if (name === RESERVED_MARKER_NAME) {
        error = { reason: FileNameValidationErrorReason.ReservedName };
      } else if (name.length > 255) {
        error = {
          reason: FileNameValidationErrorReason.TooLong,
          maxLength: 255,
        };
      } else {
        const siblings = parentFolder.items ?? [];
        const lowerName = name.toLowerCase();
        const matched = siblings.find(
          (s) => s.name.toLowerCase() === lowerName,
        );
        if (matched) {
          error = {
            reason: FileNameValidationErrorReason.DuplicateName,
            existingName: matched.name,
          };
        }
      }
      lastLiveValidationErrorRef.current = error;
      return error;
    },
    [forbiddenSymbolsRegExp],
  );

  const onCreateFolder = useCallback(
    async (
      _file: DialUploadFileItem,
      newFolderPath: string,
      _fileId: string,
    ): Promise<boolean> => {
      const { parentVirtualPath, name } = parseNewFolderVirtualPath(
        newFolderPath,
        rootLabel,
      );
      const parentApiPath = virtualPathToApiPath(parentVirtualPath, rootLabel);

      const parentFolder: DialFile =
        currentFolder && folderPath === parentApiPath
          ? currentFolder
          : {
              id: parentApiPath,
              path: parentApiPath,
              name: parentVirtualPath.split('/').filter(Boolean).pop() ?? '',
              folderId: parentApiPath,
              nodeType: DialFileNodeType.FOLDER,
              items: [],
            };

      // Captured before re-validating below, which overwrites the ref.
      const priorLiveError = lastLiveValidationErrorRef.current;
      lastLiveValidationErrorRef.current = null;

      if (onCreateFolderValidate(name, parentFolder) || priorLiveError)
        return false;

      setIsCreatingFolder(true);
      const { bucket: targetBucket, path: targetParentPath } =
        activeTab === DialFileManagerTabs.Shared
          ? resolveOwnerCoords(parentApiPath, sharedRootMetaRef.current, bucket)
          : { bucket, path: parentApiPath };
      try {
        const created = await filesApi.createFolder({
          /*
           * At the bucket root `targetParentPath` is the empty string, and it
           * is sent as such rather than being dropped: the API contract states
           * the key as "empty for root", so an omitted key and an empty one are
           * the same folder but not the same request.
           */
          bucket: targetBucket,
          parentPath: targetParentPath,
          name,
        });
        mergeCreatedFolder(
          parentApiPath,
          created,
          listingPermissionsCache.get(parentApiPath),
        );
        bumpRetry();
        onOperationSuccess?.({ kind: FileOperationKind.FolderCreated, name });
        return true;
      } catch {
        onNotification?.({
          variant: NotificationVariant.Error,
          reason: FileManagerNotificationReason.FolderCreateFailed,
        });
        return false;
      } finally {
        setIsCreatingFolder(false);
      }
    },
    [
      activeTab,
      bucket,
      currentFolder,
      filesApi,
      folderPath,
      onCreateFolderValidate,
      rootLabel,
      listingPermissionsCache,
      mergeCreatedFolder,
      bumpRetry,
      onOperationSuccess,
      sharedRootMetaRef,
      onNotification,
    ],
  );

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

  const onDeleteFiles = useCallback(
    (deletedItems: DialDeletedItem[], sourceFolder: string) => {
      if (deletedItems.length === 0) return;

      const run = async () => {
        setIsDeleting(true);

        /*
         * Deleted folders in the listing's own path space (the space `folderPath`
         * lives in); on the Shared tab `dto.path` is in owner coordinates instead.
         */
        const deletedListingFolderPaths: string[] = [];
        const dtos: DeleteItemDto[] = deletedItems.map((item) => {
          const isFolder = item.nodeType === DialFileNodeType.FOLDER;
          const apiPath = virtualPathToApiPath(item.sourceUrl, rootLabel);
          const relPath = isFolder ? apiPath : apiPath.replace(/\/$/, '');
          if (isFolder && relPath !== '') {
            deletedListingFolderPaths.push(
              relPath.endsWith('/') ? relPath : `${relPath}/`,
            );
          }
          const name = getVirtualPathName(item.sourceUrl, relPath);
          const { bucket: itemBucket, path: itemPath } =
            activeTab === DialFileManagerTabs.Shared
              ? resolveOwnerCoords(relPath, sharedRootMetaRef.current, bucket)
              : { bucket, path: relPath };
          return {
            bucket: itemBucket,
            path: itemPath,
            name,
            nodeType: isFolder
              ? DeleteItemDtoNodeTypeEnum.Folder
              : DeleteItemDtoNodeTypeEnum.Item,
          };
        });

        try {
          const { results } = await filesApi.deleteFiles(dtos);
          const failedResults = results.filter((r) => !r.success);
          const failedCount = failedResults.length;
          const successCount = results.length - failedCount;
          const firstSuccessfulResult = results.find(
            (result) => result.success,
          );
          const firstSuccessfulDto =
            dtos.find((item) => item.path === firstSuccessfulResult?.path) ??
            dtos[0];

          if (successCount > 0) {
            onNotification?.({
              variant: NotificationVariant.Success,
              reason: FileManagerNotificationReason.FilesDeleted,
              count: successCount,
              name: firstSuccessfulDto?.name,
              folder: sourceFolder || rootLabel,
            });
          }

          if (failedCount > 0) {
            const failedNames = failedResults.slice(0, 3).map((result) => {
              const failedDto = dtos.find((item) => item.path === result.path);
              return failedDto?.name ?? result.path;
            });
            const restCount = failedCount - failedNames.length;

            onNotification?.({
              variant: NotificationVariant.Error,
              reason: FileManagerNotificationReason.FilesDeletePartiallyFailed,
              names: failedNames,
              restCount,
            });
          }
        } catch {
          onNotification?.({
            variant: NotificationVariant.Error,
            reason: FileManagerNotificationReason.DeleteFailed,
          });
        }

        const affectedFolderKeys = new Set<string>(
          dtos.map((d) => {
            if (d.nodeType === DeleteItemDtoNodeTypeEnum.Folder) {
              return d.path.endsWith('/') ? d.path : `${d.path}/`;
            }
            const lastSlash = d.path.lastIndexOf('/');
            return lastSlash > 0 ? d.path.slice(0, lastSlash + 1) : '';
          }),
        );

        invalidateFolders([...affectedFolderKeys]);

        /*
         * When the browsed folder is, or sits inside, a deleted folder, land on the
         * parent of the outermost such folder; every deeper match went with it.
         */
        const outermostDeletedAncestor = deletedListingFolderPaths
          .filter((deletedPath) => folderPath.startsWith(deletedPath))
          .reduce<string | undefined>(
            (outermost, deletedPath) =>
              outermost == null || deletedPath.length < outermost.length
                ? deletedPath
                : outermost,
            undefined,
          );
        if (outermostDeletedAncestor != null) {
          setFolderPath(getParentFolderPath(outermostDeletedAncestor));
        }

        bumpRetry();
        setIsDeleting(false);
      };
      void run();
    },
    [
      activeTab,
      bucket,
      rootLabel,
      folderPath,
      onNotification,
      filesApi,
      sharedRootMetaRef,
      invalidateFolders,
      bumpRetry,
      setFolderPath,
    ],
  );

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
