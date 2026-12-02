import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderMutations } from './dial-file-mutations-harness';

describe('useDialFileMutations', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('onMoveToFiles', () => {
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
