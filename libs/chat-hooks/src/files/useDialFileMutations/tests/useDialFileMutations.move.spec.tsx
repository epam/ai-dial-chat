import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileManagerNotificationReason } from '../../dial-file-manager.types';
import { renderMutations } from './dial-file-mutations-harness';

describe('useDialFileMutations', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('onMoveToFiles', () => {
    describe('a folder that would take its new parent folder name', () => {
      const folderMove = (sourceUrl: string, destinationUrl: string) => ({
        sourceUrl,
        destinationUrl,
        nodeType: DialFileNodeType.FOLDER,
      });

      it('refuses moving q1 into reports/q1 with one error notification and no request', async () => {
        const {
          result,
          filesApi,
          onNotification,
          invalidateFolders,
          bumpRetry,
          onOperationSuccess,
        } = renderMutations();

        await act(async () => {
          result.current.onMoveToFiles(
            [folderMove('/My files/q1', '/My files/reports/q1/q1')],
            '/My files',
            '/My files/reports/q1',
          );
        });

        expect(filesApi.moveFiles).not.toHaveBeenCalled();
        expect(filesApi.renameFiles).not.toHaveBeenCalled();
        expect(onNotification).toHaveBeenCalledOnce();
        expect(onNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          reason: FileManagerNotificationReason.TransferSameAsParentFolder,
        });
        expect(result.current.isMoving).toBe(false);
        expect(result.current.isRenaming).toBe(false);
        expect(invalidateFolders).not.toHaveBeenCalled();
        expect(bumpRetry).not.toHaveBeenCalled();
        expect(onOperationSuccess).not.toHaveBeenCalled();
      });

      it('refuses a paste into a same-named folder that is not the source folder', async () => {
        const { result, filesApi, onNotification } = renderMutations();

        await act(async () => {
          result.current.onMoveToFiles(
            [
              folderMove(
                '/My files/other/Reports',
                '/My files/reports/Reports',
              ),
            ],
            '/My files/other',
            '/My files/reports',
          );
        });

        expect(filesApi.moveFiles).not.toHaveBeenCalled();
        expect(onNotification).toHaveBeenCalledOnce();
      });

      it('refuses a mixed batch as a whole, rename group included', async () => {
        const { result, filesApi, onNotification } = renderMutations();

        await act(async () => {
          result.current.onMoveToFiles(
            [
              {
                sourceUrl: '/My files/a.pdf',
                destinationUrl: '/My files/a2.pdf',
                nodeType: DialFileNodeType.ITEM,
              },
              folderMove('/My files/q1', '/My files/reports/q1/q1'),
            ],
            '/My files',
            '/My files/reports/q1',
          );
        });

        expect(filesApi.renameFiles).not.toHaveBeenCalled();
        expect(filesApi.moveFiles).not.toHaveBeenCalled();
        expect(onNotification).toHaveBeenCalledOnce();
      });

      it('still moves a folder into a differently named folder', async () => {
        const { result, filesApi, onNotification } = renderMutations();
        vi.mocked(filesApi.moveFiles).mockResolvedValue({
          results: [
            {
              sourcePath: 'q1/',
              destinationPath: 'reports/q1/',
              success: true,
            },
          ],
        });

        await act(async () => {
          result.current.onMoveToFiles(
            [folderMove('/My files/q1', '/My files/reports/q1')],
            '/My files',
            '/My files/reports',
          );
        });

        await waitFor(() => expect(filesApi.moveFiles).toHaveBeenCalledOnce());
        expect(onNotification).not.toHaveBeenCalled();
      });

      it('refuses a direct rename that gives a folder its parent name', async () => {
        const {
          result,
          filesApi,
          onNotification,
          invalidateFolders,
          bumpRetry,
        } = renderMutations();

        await act(async () => {
          result.current.onMoveToFiles(
            [folderMove('/My files/reports/x', '/My files/reports/reports')],
            '/My files/reports',
            '/My files/reports',
          );
        });

        expect(filesApi.renameFiles).not.toHaveBeenCalled();
        expect(filesApi.moveFiles).not.toHaveBeenCalled();
        expect(onNotification).toHaveBeenCalledOnce();
        expect(onNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          reason: FileManagerNotificationReason.TransferSameAsParentFolder,
        });
        expect(result.current.isRenaming).toBe(false);
        expect(invalidateFolders).not.toHaveBeenCalled();
        expect(bumpRetry).not.toHaveBeenCalled();
      });

      it('does not refuse an item whose source and destination are the same existing reports/reports', async () => {
        const { result, filesApi, onNotification } = renderMutations();
        vi.mocked(filesApi.renameFiles).mockResolvedValue({
          results: [
            {
              sourcePath: 'reports/reports/',
              destinationPath: 'reports/reports/',
              success: true,
            },
          ],
        });

        await act(async () => {
          result.current.onMoveToFiles(
            [
              folderMove(
                '/My files/reports/reports',
                '/My files/reports/reports/',
              ),
            ],
            '/My files/reports',
            '/My files/reports',
          );
        });

        await waitFor(() =>
          expect(filesApi.renameFiles).toHaveBeenCalledOnce(),
        );
        expect(onNotification).not.toHaveBeenCalled();
      });

      it('still renames a folder to a name that is not its parent name', async () => {
        const { result, filesApi, onNotification } = renderMutations();
        vi.mocked(filesApi.renameFiles).mockResolvedValue({
          results: [
            {
              sourcePath: 'reports/x/',
              destinationPath: 'reports/y/',
              success: true,
            },
          ],
        });

        await act(async () => {
          result.current.onMoveToFiles(
            [folderMove('/My files/reports/x', '/My files/reports/y')],
            '/My files/reports',
            '/My files/reports',
          );
        });

        await waitFor(() =>
          expect(filesApi.renameFiles).toHaveBeenCalledOnce(),
        );
        expect(onNotification).not.toHaveBeenCalled();
      });
    });

    it('calls renameFiles and triggers cache invalidation and retry on success', async () => {
      const {
        result,
        invalidateFolders,
        bumpRetry,
        onOperationSuccess,
        filesApi,
      } = renderMutations();
      vi.mocked(filesApi.renameFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'file.pdf',
            destinationPath: 'renamed.pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/file.pdf',
              destinationUrl: '/My files/renamed.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files',
          '/My files',
        );
      });

      await waitFor(() => expect(filesApi.renameFiles).toHaveBeenCalledOnce());
      await waitFor(() => expect(bumpRetry).toHaveBeenCalled());
      expect(invalidateFolders).toHaveBeenCalledWith(['']);
      expect(onOperationSuccess).toHaveBeenCalledWith({
        kind: 'fileRenamed',
        name: 'renamed.pdf',
        isFolder: false,
      });
    });

    it('reports a renamed folder with isFolder: true', async () => {
      const { result, onOperationSuccess, filesApi } = renderMutations();
      vi.mocked(filesApi.renameFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'folder',
            destinationPath: 'renamed-folder',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/folder',
              destinationUrl: '/My files/renamed-folder',
              nodeType: DialFileNodeType.FOLDER,
            },
          ],
          '/My files',
          '/My files',
        );
      });

      await waitFor(() => expect(filesApi.renameFiles).toHaveBeenCalledOnce());
      expect(onOperationSuccess).toHaveBeenCalledWith({
        kind: 'fileRenamed',
        name: 'renamed-folder',
        isFolder: true,
      });
    });

    it('shows partial error notification when some items fail', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.renameFiles).mockResolvedValue({
        results: [
          { sourcePath: 'a.pdf', destinationPath: 'a2.pdf', success: true },
          {
            sourcePath: 'b.pdf',
            destinationPath: 'b2.pdf',
            success: false,
            error: 'Forbidden',
          },
        ],
      });

      await act(async () => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/a.pdf',
              destinationUrl: '/My files/a2.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
            {
              sourceUrl: '/My files/b.pdf',
              destinationUrl: '/My files/b2.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files',
          '/My files',
        );
      });

      await waitFor(() =>
        expect(onNotification).toHaveBeenCalledWith(
          expect.objectContaining({ variant: NotificationVariant.Error }),
        ),
      );
    });

    it('shows an error notification when all items fail', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.renameFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'file.pdf',
            destinationPath: 'renamed.pdf',
            success: false,
            error: 'Forbidden',
          },
        ],
      });

      await act(async () => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/file.pdf',
              destinationUrl: '/My files/renamed.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files',
          '/My files',
        );
      });

      await waitFor(() =>
        expect(onNotification).toHaveBeenCalledWith(
          expect.objectContaining({ variant: NotificationVariant.Error }),
        ),
      );
    });

    it('navigates to the destination path after successfully renaming the current folder', async () => {
      const { result, filesApi } = renderMutations({ folderPath: 'reports/' });
      vi.mocked(filesApi.renameFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'reports/',
            destinationPath: 'archive/',
            success: true,
          },
        ],
      });
      expect(result.current.folderPath).toBe('reports/');

      act(() => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/reports/',
              destinationUrl: '/My files/archive/',
              nodeType: DialFileNodeType.FOLDER,
            },
          ],
          '/My files',
          '/My files',
        );
      });

      await waitFor(() => expect(result.current.folderPath).toBe('archive/'));
    });

    it('keeps the current path when a current-folder rename fails', async () => {
      const { result, filesApi } = renderMutations({ folderPath: 'reports/' });
      vi.mocked(filesApi.renameFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'reports/',
            destinationPath: 'archive/',
            success: false,
            error: 'Conflict',
          },
        ],
      });

      act(() => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/reports/',
              destinationUrl: '/My files/archive/',
              nodeType: DialFileNodeType.FOLDER,
            },
          ],
          '/My files',
          '/My files',
        );
      });

      await waitFor(() => expect(filesApi.renameFiles).toHaveBeenCalledOnce());
      expect(result.current.folderPath).toBe('reports/');
    });

    it('calls only moveFiles for a cross-folder batch, not renameFiles', async () => {
      const { result, onOperationSuccess, filesApi } = renderMutations();
      vi.mocked(filesApi.moveFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'inbox/draft.pdf',
            destinationPath: 'reports/draft.pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/inbox/draft.pdf',
              destinationUrl: '/My files/reports/draft.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/inbox',
          '/My files/reports',
        );
      });

      await waitFor(() => expect(filesApi.moveFiles).toHaveBeenCalledOnce());
      expect(filesApi.renameFiles).not.toHaveBeenCalled();
      expect(onOperationSuccess).toHaveBeenCalledWith({
        kind: 'fileMoved',
        name: 'draft.pdf',
        count: 1,
        isFolder: false,
        destinationFolderName: 'My files/reports',
      });
    });

    it('reports a count for a multi-file move success', async () => {
      const { result, onOperationSuccess, filesApi } = renderMutations();
      vi.mocked(filesApi.moveFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'inbox/a.pdf',
            destinationPath: 'reports/a.pdf',
            success: true,
          },
          {
            sourcePath: 'inbox/b.pdf',
            destinationPath: 'reports/b.pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/inbox/a.pdf',
              destinationUrl: '/My files/reports/a.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
            {
              sourceUrl: '/My files/inbox/b.pdf',
              destinationUrl: '/My files/reports/b.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/inbox',
          '/My files/reports',
        );
      });

      await waitFor(() =>
        expect(onOperationSuccess).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'filesMoved', count: 2 }),
        ),
      );
    });

    it('passes overwrite=true from conflict resolution to moveFiles', async () => {
      const { result, filesApi } = renderMutations();
      vi.mocked(filesApi.moveFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'inbox/draft.pdf',
            destinationPath: 'reports/draft.pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/inbox/draft.pdf',
              destinationUrl: '/My files/reports/draft.pdf',
              overwrite: true,
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/inbox',
          '/My files/reports',
        );
      });

      await waitFor(() => expect(filesApi.moveFiles).toHaveBeenCalledOnce());
      expect(filesApi.moveFiles).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            destinationPath: 'reports/draft.pdf',
            overwrite: true,
          }),
        ],
        expect.anything(),
      );
    });

    it('calls both renameFiles and moveFiles for a mixed batch and merges the failure notification', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.renameFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'a.pdf',
            destinationPath: 'a2.pdf',
            success: false,
            error: 'Forbidden',
          },
        ],
      });
      vi.mocked(filesApi.moveFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'inbox/draft.pdf',
            destinationPath: 'reports/draft.pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onMoveToFiles(
          [
            {
              sourceUrl: '/My files/a.pdf',
              destinationUrl: '/My files/a2.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
            {
              sourceUrl: '/My files/inbox/draft.pdf',
              destinationUrl: '/My files/reports/draft.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files',
          '/My files',
        );
      });

      await waitFor(() => {
        expect(filesApi.renameFiles).toHaveBeenCalledOnce();
        expect(filesApi.moveFiles).toHaveBeenCalledOnce();
      });
      expect(onNotification).toHaveBeenCalledWith(
        expect.objectContaining({ variant: NotificationVariant.Error }),
      );
    });
  });
});
