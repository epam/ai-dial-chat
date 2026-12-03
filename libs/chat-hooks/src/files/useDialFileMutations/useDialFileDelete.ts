import type { DeleteItemDto } from '@epam/ai-dial-chat-api-client';
import { DeleteItemDtoNodeTypeEnum } from '@epam/ai-dial-chat-api-client';
import { getParentFolderPath } from '@epam/ai-dial-chat-shared';
import type { DialDeletedItem } from '@epam/ai-dial-react-file-manager';
import {
  DialFileManagerTabs,
  DialFileNodeType,
} from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { useCallback, useState } from 'react';
import {
  getVirtualPathName,
  resolveOwnerCoords,
} from '../dial-file-manager-path.util';
import { FileManagerNotificationReason } from '../dial-file-manager.types';
import { virtualPathToApiPath } from '../resolve-dial-file-api-path';
import type {
  UseDialFileMutationsOptions,
  UseDialFileMutationsResult,
} from './dial-file-mutations.types';

type UseDialFileDeleteParams = Pick<
  UseDialFileMutationsOptions,
  | 'filesApi'
  | 'bucket'
  | 'rootLabel'
  | 'activeTab'
  | 'folderPath'
  | 'sharedRootMetaRef'
  | 'invalidateFolders'
  | 'bumpRetry'
  | 'setFolderPath'
  | 'onNotification'
>;

type UseDialFileDeleteResult = Pick<
  UseDialFileMutationsResult,
  'isDeleting' | 'onDeleteFiles'
>;

/**
 * Delete for `useDialFileMutations`: deletes in owner coordinates on the
 * Shared tab, reports success and partial failure, invalidates the affected
 * folders and leaves a browsed folder that was deleted.
 */
export const useDialFileDelete = ({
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
}: UseDialFileDeleteParams): UseDialFileDeleteResult => {
  const [isDeleting, setIsDeleting] = useState(false);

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

  return { isDeleting, onDeleteFiles };
};
