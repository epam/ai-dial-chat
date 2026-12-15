import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileManagerNotificationReason } from '../../dial-file-manager.types';
import { BUCKET, renderMutations } from './dial-file-mutations-harness';

describe('useDialFileMutations', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('onCopyFiles', () => {
    describe('a folder that would take its new parent folder name', () => {
      const folderCopy = (sourceUrl: string, destinationUrl: string) => ({
        sourceUrl,
        destinationUrl,
        nodeType: DialFileNodeType.FOLDER,
      });

      it('refuses copying other/Reports into reports with one error notification and no request', async () => {
        const {
          result,
          filesApi,
          onNotification,
          invalidateFolders,
          bumpRetry,
          onOperationSuccess,
        } = renderMutations();

        await act(async () => {
          result.current.onCopyFiles(
            [
              folderCopy(
                '/My files/other/Reports',
                '/My files/reports/Reports',
              ),
            ],
            '/My files/reports',
          );
        });

        expect(filesApi.copyFiles).not.toHaveBeenCalled();
        expect(onNotification).toHaveBeenCalledOnce();
        expect(onNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          reason: FileManagerNotificationReason.TransferSameAsParentFolder,
        });
        expect(result.current.isCopying).toBe(false);
        expect(invalidateFolders).not.toHaveBeenCalled();
        expect(bumpRetry).not.toHaveBeenCalled();
        expect(onOperationSuccess).not.toHaveBeenCalled();
      });

      it('refuses the whole batch when only one folder conflicts', async () => {
        const { result, filesApi, onNotification } = renderMutations();

        await act(async () => {
          result.current.onCopyFiles(
            [
              folderCopy('/My files/a', '/My files/reports/a'),
              folderCopy(
                '/My files/other/Reports',
                '/My files/reports/Reports',
              ),
            ],
            '/My files/reports',
          );
        });

        expect(filesApi.copyFiles).not.toHaveBeenCalled();
        expect(onNotification).toHaveBeenCalledOnce();
      });

      it('still copies a folder into a differently named folder', async () => {
        const { result, filesApi, onNotification } = renderMutations();
        vi.mocked(filesApi.copyFiles).mockResolvedValue({
          results: [
            {
              sourcePath: 'other/Reports/',
              destinationPath: 'archive/Reports/',
              success: true,
            },
          ],
        });

        await act(async () => {
          result.current.onCopyFiles(
            [
              folderCopy(
                '/My files/other/Reports',
                '/My files/archive/Reports',
              ),
            ],
            '/My files/archive',
          );
        });

        await waitFor(() => expect(filesApi.copyFiles).toHaveBeenCalledOnce());
        expect(onNotification).not.toHaveBeenCalled();
      });

      it('still duplicates a folder inside its own parent under another name', async () => {
        const { result, filesApi, onNotification } = renderMutations();
        vi.mocked(filesApi.copyFiles).mockResolvedValue({
          results: [
            {
              sourcePath: 'reports/x/',
              destinationPath: 'reports/x copy/',
              success: true,
            },
          ],
        });

        await act(async () => {
          result.current.onCopyFiles(
            [folderCopy('/My files/reports/x', '/My files/reports/x copy')],
            '/My files/reports',
          );
        });

        await waitFor(() => expect(filesApi.copyFiles).toHaveBeenCalledOnce());
        expect(onNotification).not.toHaveBeenCalled();
      });

      it('refuses a copy into its own parent that is named like the parent', async () => {
        const { result, filesApi, onNotification } = renderMutations();

        await act(async () => {
          result.current.onCopyFiles(
            [folderCopy('/My files/reports/x', '/My files/reports/reports')],
            '/My files/reports',
          );
        });

        expect(filesApi.copyFiles).not.toHaveBeenCalled();
        expect(onNotification).toHaveBeenCalledOnce();
        expect(onNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          reason: FileManagerNotificationReason.TransferSameAsParentFolder,
        });
      });
      it('refuses a keep-both copy whose renamed folder matches the destination parent', async () => {
        const { result, filesApi, onNotification } = renderMutations();

        await act(async () => {
          result.current.onCopyFiles(
            [
              folderCopy(
                '/My files/reports',
                '/My files/reports (1)/reports (1)',
              ),
            ],
            '/My files/reports (1)',
          );
        });

        expect(filesApi.copyFiles).not.toHaveBeenCalled();
        expect(onNotification).toHaveBeenCalledOnce();
        expect(onNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          reason: FileManagerNotificationReason.TransferSameAsParentFolder,
        });
      });
    });
    it('invalidates cache and reports a success event on full copy success', async () => {
      const {
        result,
        invalidateFolders,
        bumpRetry,
        onOperationSuccess,
        filesApi,
      } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'reports/q1.pdf',
            destinationPath: 'archive/q1.pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/reports/q1.pdf',
              destinationUrl: '/My files/archive/q1.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/archive',
        );
      });

      await waitFor(() => expect(filesApi.copyFiles).toHaveBeenCalledOnce());
      await waitFor(() => expect(bumpRetry).toHaveBeenCalled());
      expect(invalidateFolders).toHaveBeenCalledWith(['reports/', 'archive/']);
      expect(onOperationSuccess).toHaveBeenCalledWith({
        kind: 'fileCopied',
        name: 'q1.pdf',
        count: 1,
        isFolder: false,
        destinationFolderName: 'My files/archive',
      });
    });

    it('reports a count for a multi-file copy success', async () => {
      const { result, onOperationSuccess, filesApi } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'a.pdf',
            destinationPath: 'archive/a.pdf',
            success: true,
          },
          {
            sourcePath: 'b.pdf',
            destinationPath: 'archive/b.pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/a.pdf',
              destinationUrl: '/My files/archive/a.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
            {
              sourceUrl: '/My files/b.pdf',
              destinationUrl: '/My files/archive/b.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/archive',
        );
      });

      await waitFor(() =>
        expect(onOperationSuccess).toHaveBeenCalledWith(
          expect.objectContaining({ kind: 'filesCopied', count: 2 }),
        ),
      );
    });

    it('collapses a double-slash destinationUrl (folder prefix + leading slash) before sending', async () => {
      const { result, filesApi } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'Folder_for_test_copy/img.png',
            destinationPath: 'folder_for_test_copy_1/img.png',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/Folder_for_test_copy/img.png',
              destinationUrl: '/My files/folder_for_test_copy_1//img.png',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/folder_for_test_copy_1',
        );
      });

      await waitFor(() => expect(filesApi.copyFiles).toHaveBeenCalledOnce());
      expect(filesApi.copyFiles).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            destinationPath: 'folder_for_test_copy_1/img.png',
          }),
        ],
        expect.anything(),
      );
    });

    it('passes overwrite=true from conflict resolution to copyFiles', async () => {
      const { result, filesApi } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'requirements.txt',
            destinationPath: 'Folder1/requirements.txt',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/requirements.txt',
              destinationUrl: '/My files/Folder1/requirements.txt',
              overwrite: true,
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/Folder1',
        );
      });

      await waitFor(() => expect(filesApi.copyFiles).toHaveBeenCalledOnce());
      expect(filesApi.copyFiles).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            destinationPath: 'Folder1/requirements.txt',
            overwrite: true,
          }),
        ],
        expect.anything(),
      );
    });

    it('shows a partial-failure notification with the failed count', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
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
        result.current.onCopyFiles(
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
        );
      });

      await waitFor(() =>
        expect(onNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: NotificationVariant.Error,
            reason: FileManagerNotificationReason.CopyPartiallyFailed,
            count: 1,
          }),
        ),
      );
    });

    it('shows a full-failure notification when every item fails', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'reports/q1.pdf',
            destinationPath: 'archive/q1.pdf',
            success: false,
            error: 'Forbidden',
          },
        ],
      });

      await act(async () => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/reports/q1.pdf',
              destinationUrl: '/My files/archive/q1.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/archive',
        );
      });

      await waitFor(() =>
        expect(onNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: NotificationVariant.Error,
            reason: FileManagerNotificationReason.CopyFailed,
          }),
        ),
      );
    });

    it('handles a same-folder destination (duplicate) correctly on success', async () => {
      const { result, invalidateFolders, onOperationSuccess, filesApi } =
        renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'reports/q1.pdf',
            destinationPath: 'reports/q1 (1).pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/reports/q1.pdf',
              destinationUrl: '/My files/reports/q1 (1).pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/reports',
        );
      });

      await waitFor(() => expect(filesApi.copyFiles).toHaveBeenCalledOnce());
      expect(filesApi.copyFiles).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            bucket: BUCKET,
            sourcePath: 'reports/q1.pdf',
            destinationPath: 'reports/q1 (1).pdf',
          }),
        ],
        expect.anything(),
      );
      // Source and destination share the same parent folder — invalidated once.
      expect(invalidateFolders).toHaveBeenCalledWith(['reports/']);
      expect(onOperationSuccess).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'fileDuplicated', isFolder: false }),
      );
    });

    it('reports a multi-item same-folder copy as filesDuplicated with the first item node type', async () => {
      const { result, onOperationSuccess, filesApi } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'reports/',
            destinationPath: 'reports (1)/',
            success: true,
          },
          {
            sourcePath: 'a.pdf',
            destinationPath: 'a (1).pdf',
            success: true,
          },
        ],
      });

      await act(async () => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/reports/',
              destinationUrl: '/My files/reports (1)/',
              nodeType: DialFileNodeType.FOLDER,
            },
            {
              sourceUrl: '/My files/a.pdf',
              destinationUrl: '/My files/a (1).pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files',
        );
      });

      await waitFor(() =>
        expect(onOperationSuccess).toHaveBeenCalledWith({
          kind: 'filesDuplicated',
          name: 'reports (1)',
          count: 2,
          isFolder: true,
          destinationFolderName: 'My files',
        }),
      );
    });

    it('shows the existing partial-failure notification for a same-folder destination (duplicate)', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockResolvedValue({
        results: [
          {
            sourcePath: 'a.pdf',
            destinationPath: 'a (1).pdf',
            success: true,
          },
          {
            sourcePath: 'b.pdf',
            destinationPath: 'b (1).pdf',
            success: false,
            error: 'Forbidden',
          },
        ],
      });

      await act(async () => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/a.pdf',
              destinationUrl: '/My files/a (1).pdf',
              nodeType: DialFileNodeType.ITEM,
            },
            {
              sourceUrl: '/My files/b.pdf',
              destinationUrl: '/My files/b (1).pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files',
        );
      });

      await waitFor(() =>
        expect(onNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: NotificationVariant.Error,
            reason: FileManagerNotificationReason.CopyPartiallyFailed,
          }),
        ),
      );
    });

    it('clears isCopying with no notification when cancelled', async () => {
      const { result, onNotification, filesApi } = renderMutations();
      vi.mocked(filesApi.copyFiles).mockImplementation(
        (_items, signal) =>
          new Promise((_resolve, reject) => {
            signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
          }),
      );

      act(() => {
        result.current.onCopyFiles(
          [
            {
              sourceUrl: '/My files/reports/q1.pdf',
              destinationUrl: '/My files/archive/q1.pdf',
              nodeType: DialFileNodeType.ITEM,
            },
          ],
          '/My files/archive',
        );
      });

      await waitFor(() => expect(result.current.isCopying).toBe(true));

      await act(async () => {
        result.current.cancelCopyMove();
      });

      await waitFor(() => expect(result.current.isCopying).toBe(false));
      expect(onNotification).not.toHaveBeenCalled();
    });
  });
});
