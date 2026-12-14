import {
  CopyItemDtoNodeTypeEnum,
  MoveItemDtoNodeTypeEnum,
  RenameItemDtoNodeTypeEnum,
} from '@epam/ai-dial-chat-api-client';
import type {
  DialCopiedItem,
  DialFile,
} from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { useCallback, useRef, useState } from 'react';
import {
  prepareCopyItems,
  prepareMoveRenameItems,
} from '../dial-file-manager-copy-move.util';
import { findFirstSuccessfulCopyMoveItem } from '../dial-file-manager-mapping.util';
import {
  formatOperationFolderName,
  getVirtualPathName,
} from '../dial-file-manager-path.util';
import type { FileNameValidationError } from '../dial-file-manager.types';
import {
  FileManagerNotificationReason,
  FileOperationKind,
} from '../dial-file-manager.types';
import type {
  UseDialFileMutationsOptions,
  UseDialFileMutationsResult,
} from './dial-file-mutations.types';
import {
  getPathParentFolderName,
  getRenameNameError,
  hasSameAsParentTransferItem,
} from './file-name-validation';
import {
  collectTransferAffectedFolderKeys,
  getRenamedBrowsedFolderPath,
  resolveCopyOperationKind,
  summarizeMoveRenameOutcome,
  type MoveOutcome,
  type RenameOutcome,
} from './transfer-outcome';

type UseDialFileTransferParams = Pick<
  UseDialFileMutationsOptions,
  | 'filesApi'
  | 'bucket'
  | 'rootLabel'
  | 'folderPath'
  | 'currentFolder'
  | 'invalidateFolders'
  | 'bumpRetry'
  | 'setFolderPath'
  | 'onNotification'
  | 'onOperationSuccess'
  | 'forbiddenSymbolsRegExp'
>;

type UseDialFileTransferResult = Pick<
  UseDialFileMutationsResult,
  | 'isRenaming'
  | 'isCopying'
  | 'isMoving'
  | 'onRenameValidate'
  | 'onMoveToFiles'
  | 'onCopyFiles'
  | 'cancelCopyMove'
>;

/**
 * Rename, copy and move for `useDialFileMutations`. They share one hook
 * because copy and move refuse to start while another transfer is in flight
 * (`isCopying || isMoving`, plus `isRenaming` for move) and share one abort
 * controller, which `cancelCopyMove` aborts.
 */
export const useDialFileTransfer = ({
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
}: UseDialFileTransferParams): UseDialFileTransferResult => {
  const [isRenaming, setIsRenaming] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const copyMoveAbortControllerRef = useRef<AbortController | null>(null);

  const onRenameValidate = useCallback(
    (value: string, item: DialFile): FileNameValidationError | null =>
      getRenameNameError(
        value,
        item,
        currentFolder?.items ?? [],
        forbiddenSymbolsRegExp,
        getPathParentFolderName(item.path, rootLabel),
      ),
    [forbiddenSymbolsRegExp, currentFolder, rootLabel],
  );

  /*
   * A folder copied or moved under a parent with its own name (`reports/reports`)
   * is refused as a whole batch before any request. The destination panel already
   * disables such a destination; this covers cut-paste and direct callers.
   */
  const refuseSameAsParentTransfer = useCallback(
    (copiedItems: DialCopiedItem[]): boolean => {
      if (!hasSameAsParentTransferItem(copiedItems, rootLabel)) return false;
      onNotification?.({
        variant: NotificationVariant.Error,
        reason: FileManagerNotificationReason.TransferSameAsParentFolder,
      });
      return true;
    },
    [rootLabel, onNotification],
  );

  const onCopyFiles = useCallback(
    (copiedItems: DialCopiedItem[], destinationFolder: string) => {
      if (copiedItems.length === 0 || isCopying || isMoving) return;
      if (refuseSameAsParentTransfer(copiedItems)) return;

      const controller = new AbortController();
      copyMoveAbortControllerRef.current = controller;

      const run = async () => {
        setIsCopying(true);

        const preparedItems = prepareCopyItems(copiedItems, bucket, rootLabel);
        const dtos = preparedItems.map(({ dto }) => dto);

        try {
          const { results } = await filesApi.copyFiles(dtos, controller.signal);
          const failedCount = results.filter((r) => !r.success).length;
          const successCount = results.length - failedCount;

          if (successCount > 0) {
            const firstSuccessfulItem = findFirstSuccessfulCopyMoveItem(
              preparedItems,
              results,
            );

            const kind = resolveCopyOperationKind(dtos, successCount);

            onOperationSuccess?.({
              kind,
              name: firstSuccessfulItem?.destinationName,
              count: successCount,
              isFolder:
                firstSuccessfulItem?.dto.nodeType ===
                CopyItemDtoNodeTypeEnum.Folder,
              destinationFolderName: formatOperationFolderName(
                destinationFolder,
                rootLabel,
              ),
            });
          }

          if (failedCount > 0 && failedCount < results.length) {
            onNotification?.({
              variant: NotificationVariant.Error,
              reason: FileManagerNotificationReason.CopyPartiallyFailed,
              count: failedCount,
            });
          } else if (failedCount === results.length) {
            onNotification?.({
              variant: NotificationVariant.Error,
              reason: FileManagerNotificationReason.CopyFailed,
            });
          }
        } catch {
          if (!controller.signal.aborted) {
            onNotification?.({
              variant: NotificationVariant.Error,
              reason: FileManagerNotificationReason.CopyFailed,
            });
          }
        } finally {
          const affectedKeys = collectTransferAffectedFolderKeys(dtos);

          invalidateFolders([...affectedKeys]);
          bumpRetry();
          setIsCopying(false);
          copyMoveAbortControllerRef.current = null;
        }
      };

      void run();
    },
    [
      bucket,
      rootLabel,
      onNotification,
      onOperationSuccess,
      filesApi,
      isCopying,
      isMoving,
      invalidateFolders,
      bumpRetry,
      refuseSameAsParentTransfer,
    ],
  );

  const cancelCopyMove = useCallback(() => {
    copyMoveAbortControllerRef.current?.abort();
  }, []);

  const onMoveToFiles = useCallback(
    (
      copiedItems: DialCopiedItem[],
      _sourceFolder: string,
      destinationFolder: string,
    ) => {
      if (copiedItems.length === 0 || isCopying || isMoving || isRenaming) {
        return;
      }
      if (refuseSameAsParentTransfer(copiedItems)) return;

      const { renameDtos, preparedMoveItems } = prepareMoveRenameItems(
        copiedItems,
        bucket,
        rootLabel,
      );
      const moveDtos = preparedMoveItems.map(({ dto }) => dto);

      const controller = new AbortController();
      if (moveDtos.length > 0) {
        copyMoveAbortControllerRef.current = controller;
      }

      const run = async () => {
        if (renameDtos.length > 0) setIsRenaming(true);
        if (moveDtos.length > 0) setIsMoving(true);

        const runRename = async (): Promise<RenameOutcome> => {
          if (renameDtos.length === 0) return { results: [], threw: false };
          try {
            const { results } = await filesApi.renameFiles(renameDtos);
            return { results, threw: false };
          } catch {
            return { results: [], threw: true };
          }
        };

        const runMove = async (): Promise<MoveOutcome> => {
          if (moveDtos.length === 0) {
            return { results: [], threw: false, aborted: false };
          }
          try {
            const { results } = await filesApi.moveFiles(
              moveDtos,
              controller.signal,
            );
            return { results, threw: false, aborted: false };
          } catch {
            return {
              results: [],
              threw: true,
              aborted: controller.signal.aborted,
            };
          }
        };

        const [renameOutcome, moveOutcome] = await Promise.all([
          runRename(),
          runMove(),
        ]);

        const {
          renameFailedCount,
          moveSuccessCount,
          totalCount,
          totalFailed,
          useMoveCopy,
        } = summarizeMoveRenameOutcome(
          renameDtos,
          moveDtos,
          renameOutcome,
          moveOutcome,
        );

        if (moveSuccessCount > 0) {
          const firstSuccessfulItem = findFirstSuccessfulCopyMoveItem(
            preparedMoveItems,
            moveOutcome.results,
          );

          onOperationSuccess?.({
            kind:
              moveSuccessCount === 1
                ? FileOperationKind.FileMoved
                : FileOperationKind.FilesMoved,
            name: firstSuccessfulItem?.destinationName,
            count: moveSuccessCount,
            isFolder:
              firstSuccessfulItem?.dto.nodeType ===
              MoveItemDtoNodeTypeEnum.Folder,
            destinationFolderName: formatOperationFolderName(
              destinationFolder,
              rootLabel,
            ),
          });
        }

        /*
         * Renaming from the grid is always a single item, so a fully successful
         * single rename is confirmed by name. A multi-item rename batch — which
         * the UI cannot produce today — stays silent rather than claiming a name
         * that only covers part of the batch.
         */
        if (renameDtos.length === 1 && renameFailedCount === 0) {
          const [renamedDto] = renameDtos;
          onOperationSuccess?.({
            kind: FileOperationKind.FileRenamed,
            name: getVirtualPathName(
              renamedDto.destinationPath,
              renamedDto.destinationPath,
            ),
            isFolder: renamedDto.nodeType === RenameItemDtoNodeTypeEnum.Folder,
          });
        }

        if (totalFailed > 0) {
          if (totalFailed === totalCount) {
            onNotification?.({
              variant: NotificationVariant.Error,
              reason: useMoveCopy
                ? FileManagerNotificationReason.MoveFailed
                : FileManagerNotificationReason.RenameFailed,
            });
          } else {
            onNotification?.({
              variant: NotificationVariant.Error,
              reason: useMoveCopy
                ? FileManagerNotificationReason.MovePartiallyFailed
                : FileManagerNotificationReason.RenamePartiallyFailed,
              count: totalFailed,
            });
          }
        }

        // Navigate away if the current folder was renamed successfully.
        const renamedFolderPath = getRenamedBrowsedFolderPath(
          renameDtos,
          renameOutcome.results,
          folderPath,
        );
        if (renamedFolderPath != null) {
          setFolderPath(renamedFolderPath);
        }

        const affectedKeys = collectTransferAffectedFolderKeys([
          ...renameDtos,
          ...moveDtos,
        ]);

        invalidateFolders([...affectedKeys]);
        bumpRetry();
        setIsRenaming(false);
        setIsMoving(false);
        if (moveDtos.length > 0) {
          copyMoveAbortControllerRef.current = null;
        }
      };

      void run();
    },
    [
      bucket,
      rootLabel,
      folderPath,
      onOperationSuccess,
      onNotification,
      filesApi,
      isCopying,
      isMoving,
      isRenaming,
      invalidateFolders,
      bumpRetry,
      setFolderPath,
      refuseSameAsParentTransfer,
    ],
  );

  return {
    isRenaming,
    isCopying,
    isMoving,
    onRenameValidate,
    onMoveToFiles,
    onCopyFiles,
    cancelCopyMove,
  };
};
