/*
 * Pure outcome arithmetic of `onCopyFiles` and `onMoveToFiles`: failure and
 * success counts, the reported operation kind, the browsed-folder rewrite
 * after a rename and the parent folders whose listing goes stale.
 */
import type {
  CopyItemDto,
  MoveItemDto,
  MoveItemResultDto,
  RenameItemDto,
  RenameItemResultDto,
} from '@epam/ai-dial-chat-api-client';
import { RenameItemDtoNodeTypeEnum } from '@epam/ai-dial-chat-api-client';
import { getParentFolderPath } from '@epam/ai-dial-chat-shared';
import { FileOperationKind } from '../dial-file-manager.types';

/** Result of the rename request of a move batch. */
export interface RenameOutcome {
  /** Per-item results; empty when nothing was renamed or the request threw. */
  results: RenameItemResultDto[];
  /** Whether the rename request threw. */
  threw: boolean;
}

/** Result of the move request of a move batch. */
export interface MoveOutcome {
  /** Per-item results; empty when nothing was moved or the request threw. */
  results: MoveItemResultDto[];
  /** Whether the move request threw. */
  threw: boolean;
  /** Whether the move request threw because it was aborted. */
  aborted: boolean;
}

interface TransferPaths {
  /** Bucket-relative path of the item before the transfer. */
  sourcePath: string;
  /** Bucket-relative path of the item after the transfer. */
  destinationPath: string;
}

/** Counts of a combined rename and move batch, as `onMoveToFiles` reports them. */
interface MoveRenameOutcomeSummary {
  /** Renames that failed; every rename when the request threw. */
  renameFailedCount: number;
  /** Moves that succeeded. */
  moveSuccessCount: number;
  /** Renames plus moves, leaving out an aborted move. */
  totalCount: number;
  /** Failed renames plus failed moves. */
  totalFailed: number;
  /** Whether a failure is reported as a move failure rather than a rename failure. */
  useMoveCopy: boolean;
}

/** Returns the failure and success counts of a rename and move batch; an aborted move counts as neither. */
export const summarizeMoveRenameOutcome = (
  renameDtos: RenameItemDto[],
  moveDtos: MoveItemDto[],
  renameOutcome: RenameOutcome,
  moveOutcome: MoveOutcome,
): MoveRenameOutcomeSummary => {
  const renameFailedCount = renameOutcome.threw
    ? renameDtos.length
    : renameOutcome.results.filter((r) => !r.success).length;
  const moveWasAborted = moveOutcome.threw && moveOutcome.aborted;
  const moveTotal = moveWasAborted ? 0 : moveDtos.length;
  let moveFailedCount: number;
  if (moveWasAborted) {
    moveFailedCount = 0;
  } else if (moveOutcome.threw) {
    moveFailedCount = moveDtos.length;
  } else {
    moveFailedCount = moveOutcome.results.filter((r) => !r.success).length;
  }
  const moveSuccessCount = moveOutcome.threw
    ? 0
    : moveOutcome.results.filter((r) => r.success).length;

  const totalCount = renameDtos.length + moveTotal;
  const totalFailed = renameFailedCount + moveFailedCount;
  const useMoveCopy = moveFailedCount > 0;

  return {
    renameFailedCount,
    moveSuccessCount,
    totalCount,
    totalFailed,
    useMoveCopy,
  };
};

/** Returns the success kind of a copy batch: duplicate when every item stays in its own folder, singular for one success. */
export const resolveCopyOperationKind = (
  dtos: CopyItemDto[],
  successCount: number,
): FileOperationKind => {
  /* The Duplicate action is a copy into each item's own folder. */
  const isDuplicate = dtos.every(
    (dto) =>
      getParentFolderPath(dto.sourcePath) ===
      getParentFolderPath(dto.destinationPath),
  );
  let kind: FileOperationKind;
  if (isDuplicate) {
    kind =
      successCount === 1
        ? FileOperationKind.FileDuplicated
        : FileOperationKind.FilesDuplicated;
  } else {
    kind =
      successCount === 1
        ? FileOperationKind.FileCopied
        : FileOperationKind.FilesCopied;
  }
  return kind;
};

/** Returns `folderPath` rewritten under the new name when it is, or sits inside, a successfully renamed folder; otherwise `undefined`. */
export const getRenamedBrowsedFolderPath = (
  renameDtos: RenameItemDto[],
  renameResults: RenameItemResultDto[],
  folderPath: string,
): string | undefined => {
  const renamedFolderDto = renameDtos.find(
    (dto) =>
      dto.nodeType === RenameItemDtoNodeTypeEnum.Folder &&
      renameResults.some(
        (result) => result.success && result.sourcePath === dto.sourcePath,
      ),
  );
  if (renamedFolderDto != null) {
    const srcPrefix = renamedFolderDto.sourcePath.endsWith('/')
      ? renamedFolderDto.sourcePath
      : `${renamedFolderDto.sourcePath}/`;
    if (folderPath.startsWith(srcPrefix)) {
      const destPrefix = renamedFolderDto.destinationPath.endsWith('/')
        ? renamedFolderDto.destinationPath
        : `${renamedFolderDto.destinationPath}/`;
      /* Concatenate, never `replace`: the new name may contain `$'` or `$$`. */
      return destPrefix + folderPath.slice(srcPrefix.length);
    }
  }
  return undefined;
};

/** Returns the parent folders of every source and destination path, which a transfer leaves stale. */
export const collectTransferAffectedFolderKeys = (
  dtos: readonly TransferPaths[],
): Set<string> =>
  new Set(
    dtos.flatMap((dto) => [
      getParentFolderPath(dto.sourcePath),
      getParentFolderPath(dto.destinationPath),
    ]),
  );
