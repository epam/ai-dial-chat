import type {
  DialFile,
  DialUploadFileItem,
} from '@epam/ai-dial-react-file-manager';
import {
  DialFileManagerTabs,
  DialFileNodeType,
} from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { useCallback, useRef, useState } from 'react';
import {
  parseNewFolderVirtualPath,
  resolveOwnerCoords,
} from '../dial-file-manager-path.util';
import type { FileNameValidationError } from '../dial-file-manager.types';
import {
  FileManagerNotificationReason,
  FileOperationKind,
} from '../dial-file-manager.types';
import { virtualPathToApiPath } from '../resolve-dial-file-api-path';
import type {
  UseDialFileMutationsOptions,
  UseDialFileMutationsResult,
} from './dial-file-mutations.types';
import {
  getNewFolderNameError,
  getParentFolderName,
} from './file-name-validation';

type UseDialFolderCreationParams = Pick<
  UseDialFileMutationsOptions,
  | 'filesApi'
  | 'bucket'
  | 'rootLabel'
  | 'activeTab'
  | 'folderPath'
  | 'currentFolder'
  | 'sharedRootMetaRef'
  | 'listingPermissionsCache'
  | 'bumpRetry'
  | 'mergeCreatedFolder'
  | 'onNotification'
  | 'onOperationSuccess'
  | 'forbiddenSymbolsRegExp'
>;

type UseDialFolderCreationResult = Pick<
  UseDialFileMutationsResult,
  'isCreatingFolder' | 'onCreateFolder' | 'onCreateFolderValidate'
>;

/**
 * Folder creation for `useDialFileMutations`: live name validation, which
 * remembers its last result, and `onCreateFolder`, which refuses a name that
 * last failed live validation and merges the created folder into the listing.
 */
export const useDialFolderCreation = ({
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
}: UseDialFolderCreationParams): UseDialFolderCreationResult => {
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);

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
      const error = getNewFolderNameError(
        name,
        parentFolder.items ?? [],
        forbiddenSymbolsRegExp,
        getParentFolderName(parentFolder, rootLabel),
      );
      lastLiveValidationErrorRef.current = error;
      return error;
    },
    [forbiddenSymbolsRegExp, rootLabel],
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

  return { isCreatingFolder, onCreateFolder, onCreateFolderValidate };
};
