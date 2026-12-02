import type {
  CopyItemDto,
  MoveItemDto,
  RenameItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  CopyItemDtoNodeTypeEnum,
  MoveItemDtoNodeTypeEnum,
  RenameItemDtoNodeTypeEnum,
} from '@epam/ai-dial-chat-api-client';
import { describe, expect, it } from 'vitest';
import { FileOperationKind } from '../../dial-file-manager.types';
import {
  collectTransferAffectedFolderKeys,
  getRenamedBrowsedFolderPath,
  resolveCopyOperationKind,
  summarizeMoveRenameOutcome,
} from '../transfer-outcome';

const BUCKET = 'test-bucket';

const renameDto = (
  sourcePath: string,
  destinationPath: string,
  nodeType: RenameItemDtoNodeTypeEnum = RenameItemDtoNodeTypeEnum.Item,
): RenameItemDto => ({
  bucket: BUCKET,
  sourcePath,
  destinationPath,
  nodeType,
  name: destinationPath,
});

const moveDto = (sourcePath: string, destinationPath: string): MoveItemDto => ({
  bucket: BUCKET,
  sourcePath,
  destinationPath,
  nodeType: MoveItemDtoNodeTypeEnum.Item,
  name: destinationPath,
});

const copyDto = (sourcePath: string, destinationPath: string): CopyItemDto => ({
  bucket: BUCKET,
  sourcePath,
  destinationPath,
  nodeType: CopyItemDtoNodeTypeEnum.Item,
  name: destinationPath,
});

const result = (sourcePath: string, success: boolean) => ({
  sourcePath,
  destinationPath: `${sourcePath}-new`,
  success,
});

const noRename = { results: [], threw: false };
const noMove = { results: [], threw: false, aborted: false };

describe('transfer-outcome', () => {
  describe('summarizeMoveRenameOutcome', () => {
    it('counts a rename-only batch with one failure as a rename failure', () => {
      const renames = [
        renameDto('a.txt', 'b.txt'),
        renameDto('c.txt', 'd.txt'),
      ];

      expect(
        summarizeMoveRenameOutcome(
          renames,
          [],
          {
            results: [result('a.txt', true), result('c.txt', false)],
            threw: false,
          },
          noMove,
        ),
      ).toEqual({
        renameFailedCount: 1,
        moveSuccessCount: 0,
        totalCount: 2,
        totalFailed: 1,
        useMoveCopy: false,
      });
    });

    it('counts a move-only batch by its successes and failures', () => {
      const moves = [moveDto('a.txt', 'x/a.txt'), moveDto('b.txt', 'x/b.txt')];

      expect(
        summarizeMoveRenameOutcome([], moves, noRename, {
          results: [result('a.txt', true), result('b.txt', false)],
          threw: false,
          aborted: false,
        }),
      ).toEqual({
        renameFailedCount: 0,
        moveSuccessCount: 1,
        totalCount: 2,
        totalFailed: 1,
        useMoveCopy: true,
      });
    });

    it('adds rename and move failures of a mixed batch and reports them as a move failure', () => {
      expect(
        summarizeMoveRenameOutcome(
          [renameDto('a.txt', 'b.txt')],
          [moveDto('c.txt', 'x/c.txt')],
          { results: [result('a.txt', false)], threw: false },
          { results: [result('c.txt', false)], threw: false, aborted: false },
        ),
      ).toEqual({
        renameFailedCount: 1,
        moveSuccessCount: 0,
        totalCount: 2,
        totalFailed: 2,
        useMoveCopy: true,
      });
    });

    it('counts every item as failed when both requests throw', () => {
      expect(
        summarizeMoveRenameOutcome(
          [renameDto('a.txt', 'b.txt')],
          [moveDto('c.txt', 'x/c.txt'), moveDto('d.txt', 'x/d.txt')],
          { results: [], threw: true },
          { results: [], threw: true, aborted: false },
        ),
      ).toEqual({
        renameFailedCount: 1,
        moveSuccessCount: 0,
        totalCount: 3,
        totalFailed: 3,
        useMoveCopy: true,
      });
    });

    it('counts an aborted move as neither a success nor a failure', () => {
      expect(
        summarizeMoveRenameOutcome(
          [renameDto('a.txt', 'b.txt')],
          [moveDto('c.txt', 'x/c.txt')],
          { results: [result('a.txt', true)], threw: false },
          { results: [], threw: true, aborted: true },
        ),
      ).toEqual({
        renameFailedCount: 0,
        moveSuccessCount: 0,
        totalCount: 1,
        totalFailed: 0,
        useMoveCopy: false,
      });
    });
  });

  describe('resolveCopyOperationKind', () => {
    it('returns fileDuplicated for one success into the same folder', () => {
      expect(
        resolveCopyOperationKind([copyDto('docs/a.txt', 'docs/a 1.txt')], 1),
      ).toBe(FileOperationKind.FileDuplicated);
    });

    it('returns filesDuplicated for several successes into the same folders', () => {
      expect(
        resolveCopyOperationKind(
          [copyDto('docs/a.txt', 'docs/a 1.txt'), copyDto('b.txt', 'b 1.txt')],
          2,
        ),
      ).toBe(FileOperationKind.FilesDuplicated);
    });

    it('returns fileCopied for one success into another folder', () => {
      expect(
        resolveCopyOperationKind([copyDto('docs/a.txt', 'other/a.txt')], 1),
      ).toBe(FileOperationKind.FileCopied);
    });

    it('returns filesCopied when any item leaves its folder', () => {
      expect(
        resolveCopyOperationKind(
          [copyDto('docs/a.txt', 'docs/a 1.txt'), copyDto('b.txt', 'x/b.txt')],
          2,
        ),
      ).toBe(FileOperationKind.FilesCopied);
    });
  });

  describe('getRenamedBrowsedFolderPath', () => {
    const folderRename = renameDto(
      'docs/old',
      'docs/new',
      RenameItemDtoNodeTypeEnum.Folder,
    );

    it('rewrites the browsed folder when it is the renamed folder', () => {
      expect(
        getRenamedBrowsedFolderPath(
          [folderRename],
          [result('docs/old', true)],
          'docs/old/',
        ),
      ).toBe('docs/new/');
    });

    it('rewrites the browsed folder when it sits inside the renamed folder', () => {
      expect(
        getRenamedBrowsedFolderPath(
          [folderRename],
          [result('docs/old', true)],
          'docs/old/deep/',
        ),
      ).toBe('docs/new/deep/');
    });

    it.each(["a$'b", 'a$$b', 'a$`b'])(
      'keeps the new name %s literally when rewriting a nested browsed folder',
      (newName) => {
        expect(
          getRenamedBrowsedFolderPath(
            [
              renameDto(
                'docs/old',
                `docs/${newName}`,
                RenameItemDtoNodeTypeEnum.Folder,
              ),
            ],
            [result('docs/old', true)],
            'docs/old/sub/',
          ),
        ).toBe(`docs/${newName}/sub/`);
      },
    );

    it('returns undefined when the folder rename failed', () => {
      expect(
        getRenamedBrowsedFolderPath(
          [folderRename],
          [result('docs/old', false)],
          'docs/old/',
        ),
      ).toBeUndefined();
    });

    it('returns undefined when the browsed folder is outside the renamed folder', () => {
      expect(
        getRenamedBrowsedFolderPath(
          [folderRename],
          [result('docs/old', true)],
          'docs/older/',
        ),
      ).toBeUndefined();
    });
  });

  describe('collectTransferAffectedFolderKeys', () => {
    it('returns the distinct parent folders of every source and destination', () => {
      expect(
        collectTransferAffectedFolderKeys([
          moveDto('docs/a.txt', 'x/a.txt'),
          moveDto('docs/b.txt', 'b.txt'),
        ]),
      ).toEqual(new Set(['docs/', 'x/', '']));
    });
  });
});
