import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileManagerNotificationReason } from '../../dial-file-manager.types';
import type { useDialFileMutations } from '../useDialFileMutations';
import { renderMutations } from './dial-file-mutations-harness';

describe('useDialFileMutations', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('onDeleteFiles', () => {
    it('reports a FilesDeleted notification and invalidates the affected parent folder on success', async () => {
      const { result, invalidateFolders, bumpRetry, onNotification, filesApi } =
        renderMutations();
      vi.mocked(filesApi.deleteFiles).mockResolvedValue({
        results: [{ path: 'report.pdf', success: true }],
      });

      await act(async () => {
        result.current.onDeleteFiles(
          [
            {
              sourceUrl: '/My files/report.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files',
        );
      });

      expect(invalidateFolders).toHaveBeenCalledWith(['']);
      expect(bumpRetry).toHaveBeenCalled();
      expect(onNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: NotificationVariant.Success,
          reason: FileManagerNotificationReason.FilesDeleted,
          count: 1,
        }),
      );
    });

    it('reports a partial-failure notification with the failed names', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.deleteFiles).mockResolvedValue({
        results: [
          { path: 'a.pdf', success: true },
          { path: 'b.pdf', success: false, error: 'Forbidden' },
        ],
      });

      await act(async () => {
        result.current.onDeleteFiles(
          [
            { sourceUrl: '/My files/a.pdf', nodeType: DialFileNodeType.ITEM },
            { sourceUrl: '/My files/b.pdf', nodeType: DialFileNodeType.ITEM },
          ],
          '/My files',
        );
      });

      expect(onNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          variant: NotificationVariant.Error,
          reason: FileManagerNotificationReason.FilesDeletePartiallyFailed,
          names: ['b.pdf'],
          restCount: 0,
        }),
      );
    });

    it('reports a DeleteFailed notification when the request itself rejects', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.deleteFiles).mockRejectedValue(new Error('network'));

      await act(async () => {
        result.current.onDeleteFiles(
          [
            {
              sourceUrl: '/My files/report.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files',
        );
      });

      expect(onNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        reason: FileManagerNotificationReason.DeleteFailed,
      });
    });

    describe('current-folder navigation', () => {
      const deleteAndGetFolderPath = async (
        folderPath: string,
        deletedItems: Parameters<
          ReturnType<typeof useDialFileMutations>['onDeleteFiles']
        >[0],
      ): Promise<string> => {
        const { result, filesApi } = renderMutations({ folderPath });
        vi.mocked(filesApi.deleteFiles).mockResolvedValue({
          results: deletedItems.map((item) => ({
            path: item.sourceUrl,
            success: true,
          })),
        });

        await act(async () => {
          result.current.onDeleteFiles(deletedItems, '/My files');
        });

        return result.current.folderPath;
      };

      it.each([
        [
          'navigates to root when an ancestor of the browsed folder is deleted',
          { folderPath: 'a/b/', deletedUrl: '/My files/a/', expected: '' },
        ],
        [
          'navigates to the parent of the deleted ancestor when it is nested',
          {
            folderPath: 'x/a/b/c/',
            deletedUrl: '/My files/x/a/',
            expected: 'x/',
          },
        ],
        [
          'navigates to the parent when the browsed folder itself is deleted',
          { folderPath: 'a/b/', deletedUrl: '/My files/a/b/', expected: 'a/' },
        ],
      ])('%s', async (_name, { folderPath, deletedUrl, expected }) => {
        await expect(
          deleteAndGetFolderPath(folderPath, [
            { sourceUrl: deletedUrl, nodeType: DialFileNodeType.FOLDER },
          ]),
        ).resolves.toBe(expected);
      });

      it('navigates above the outermost deleted folder when several contain the browsed folder', async () => {
        await expect(
          deleteAndGetFolderPath('a/b/c/', [
            { sourceUrl: '/My files/a/b/', nodeType: DialFileNodeType.FOLDER },
            { sourceUrl: '/My files/a/', nodeType: DialFileNodeType.FOLDER },
          ]),
        ).resolves.toBe('');
      });

      it('keeps the browsed folder when an unrelated folder is deleted', async () => {
        await expect(
          deleteAndGetFolderPath('a/b/', [
            { sourceUrl: '/My files/a/bc/', nodeType: DialFileNodeType.FOLDER },
            { sourceUrl: '/My files/z/', nodeType: DialFileNodeType.FOLDER },
          ]),
        ).resolves.toBe('a/b/');
      });

      it('keeps the browsed folder when a file inside it is deleted', async () => {
        await expect(
          deleteAndGetFolderPath('a/b/', [
            {
              sourceUrl: '/My files/a/b/report.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ]),
        ).resolves.toBe('a/b/');
      });
    });
  });
});
