import { HIDDEN_FILE } from '@epam/ai-dial-chat-shared';
import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FileManagerNotificationReason,
  FileNameValidationErrorReason,
} from '../../dial-file-manager.types';
import { BUCKET, renderMutations } from './dial-file-mutations-harness';

describe('useDialFileMutations', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('onCreateFolderValidate', () => {
    const parentFolder: DialFile = {
      id: 'root',
      name: 'My files',
      path: '/My files',
      parentPath: '',
      nodeType: DialFileNodeType.FOLDER,
      folderId: BUCKET,
      bucket: BUCKET,
      items: [],
    };

    it('returns null for a valid folder name', () => {
      const { result } = renderMutations();
      expect(
        result.current.onCreateFolderValidate('reports', parentFolder),
      ).toBeNull();
    });

    it('returns a sameAsParent error for a name equal to a non-root parent folder', () => {
      const { result } = renderMutations();
      const docsFolder: DialFile = {
        ...parentFolder,
        id: 'docs',
        name: 'docs',
        path: '/My files/docs',
        parentPath: '/My files',
      };

      expect(result.current.onCreateFolderValidate('Docs', docsFolder)).toEqual(
        { reason: FileNameValidationErrorReason.SameAsParent },
      );
    });

    it('accepts a root-level folder named like the root label', () => {
      const { result } = renderMutations();

      expect(
        result.current.onCreateFolderValidate('My files', parentFolder),
      ).toBeNull();
    });

    it('returns a forbiddenSymbols error for a folder name containing colon', () => {
      const { result } = renderMutations({
        forbiddenSymbolsRegExp: /[:]/,
      });
      const error = result.current.onCreateFolderValidate(
        'reports:2026',
        parentFolder,
      );
      expect(error).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });

    it('returns a forbiddenSymbols error for a folder name containing a path separator', () => {
      const { result } = renderMutations();
      const error = result.current.onCreateFolderValidate(
        'reports/2026',
        parentFolder,
      );
      expect(error).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });
  });

  describe('onCreateFolder', () => {
    const uploadItem = (name: string) => ({
      name,
      fileContent: new File([], name),
    });

    it('does not call createFolder when the last live-validated name was invalid, even if the path-derived name is clean', async () => {
      const { result, filesApi } = renderMutations({ folderPath: '' });
      const parentFolder: DialFile = {
        id: 'root',
        name: 'My files',
        path: '/My files',
        parentPath: '',
        nodeType: DialFileNodeType.FOLDER,
        folderId: BUCKET,
        bucket: BUCKET,
        items: [],
      };

      /*
       * Simulates the host grid showing an inline error while the user
       * types "/New folder", then confirming with a path where the leading
       * "/" got absorbed as a path separator, leaving a clean derived name
       * — see [#7968](https://github.com/epam/ai-dial-chat/issues/7968).
       */
      act(() => {
        result.current.onCreateFolderValidate('/New folder', parentFolder);
      });

      await act(async () => {
        await result.current.onCreateFolder(
          uploadItem('New folder'),
          '/My files/New folder',
          'file-slash',
        );
      });

      expect(filesApi.createFolder).not.toHaveBeenCalled();
    });

    it('does not call createFolder for a name containing a forbidden symbol', async () => {
      const { result, filesApi } = renderMutations({
        folderPath: '',
        forbiddenSymbolsRegExp: /[:]/,
      });

      let isCreated: boolean | undefined;
      await act(async () => {
        isCreated = await result.current.onCreateFolder(
          uploadItem('reports:2026'),
          '/My files/reports:2026',
          'file-1',
        );
      });

      expect(filesApi.createFolder).not.toHaveBeenCalled();
      expect(isCreated).toBe(false);
    });

    it('does not call createFolder for an empty name', async () => {
      const { result, filesApi } = renderMutations({ folderPath: '' });

      await act(async () => {
        // Trailing double slash parses to an empty final name segment.
        await result.current.onCreateFolder(
          uploadItem(''),
          '/My files//',
          'file-2',
        );
      });

      expect(filesApi.createFolder).not.toHaveBeenCalled();
    });

    it('calls createFolder for a hidden name starting with a dot', async () => {
      const { result, filesApi } = renderMutations({ folderPath: '' });

      await act(async () => {
        await result.current.onCreateFolder(
          uploadItem('.hidden'),
          '/My files/.hidden',
          'file-hidden',
        );
      });

      expect(filesApi.createFolder).toHaveBeenCalledWith({
        bucket: BUCKET,
        parentPath: '',
        name: '.hidden',
      });
    });

    it('does not call createFolder for the reserved marker name', async () => {
      const { result, filesApi } = renderMutations({ folderPath: '' });

      await act(async () => {
        await result.current.onCreateFolder(
          uploadItem(HIDDEN_FILE),
          `/My files/${HIDDEN_FILE}`,
          'file-3',
        );
      });

      expect(filesApi.createFolder).not.toHaveBeenCalled();
    });

    it('calls createFolder for a valid name at the current folder', async () => {
      const rootFolder: DialFile = {
        id: 'root',
        name: 'My files',
        path: '/My files',
        parentPath: '',
        nodeType: DialFileNodeType.FOLDER,
        folderId: BUCKET,
        bucket: BUCKET,
        items: [],
      };

      const {
        result,
        mergeCreatedFolder,
        bumpRetry,
        onOperationSuccess,
        filesApi,
      } = renderMutations({
        folderPath: '',
        currentFolder: rootFolder,
      });

      vi.mocked(filesApi.createFolder).mockResolvedValue({
        name: 'reports',
        path: `files/${BUCKET}/reports/`,
        parentPath: '',
        bucket: BUCKET,
        nodeType: 'folder',
        folderId: `${BUCKET}:files/${BUCKET}/reports/`,
      });

      let isCreated: boolean | undefined;
      await act(async () => {
        isCreated = await result.current.onCreateFolder(
          uploadItem('reports'),
          '/My files/reports',
          'file-4',
        );
      });

      expect(isCreated).toBe(true);

      expect(filesApi.createFolder).toHaveBeenCalledWith({
        bucket: BUCKET,
        parentPath: '',
        name: 'reports',
      });
      expect(mergeCreatedFolder).toHaveBeenCalled();
      expect(bumpRetry).toHaveBeenCalled();
      expect(onOperationSuccess).toHaveBeenCalledWith({
        kind: 'folderCreated',
        name: 'reports',
      });
    });

    it('does not call createFolder for a name matching an existing sibling in the current folder', async () => {
      const rootFolder: DialFile = {
        id: 'root',
        name: 'My files',
        path: '/My files',
        parentPath: '',
        nodeType: DialFileNodeType.FOLDER,
        folderId: BUCKET,
        bucket: BUCKET,
        items: [
          {
            id: 'reports',
            name: 'reports',
            path: '/My files/reports',
            parentPath: '/My files',
            nodeType: DialFileNodeType.FOLDER,
            folderId: BUCKET,
            bucket: BUCKET,
          },
        ],
      };

      const { result, filesApi } = renderMutations({
        folderPath: '',
        currentFolder: rootFolder,
      });

      await act(async () => {
        await result.current.onCreateFolder(
          uploadItem('REPORTS'),
          '/My files/REPORTS',
          'file-6',
        );
      });

      expect(filesApi.createFolder).not.toHaveBeenCalled();
    });

    it('rejects an invalid name without erroring when creating outside the currently browsed folder', async () => {
      /*
       * currentFolder/folderPath reflect "reports/", but the new folder is
       * being created under a different parent (e.g. a destination-folder
       * popup) — parentFolder falls back to the minimal shim with no items.
       */
      const { result, filesApi } = renderMutations({ folderPath: 'reports/' });

      await act(async () => {
        /*
         * Trailing double slash parses to an empty final name segment,
         * under a parent ("archive/") different from folderPath ("reports/").
         */
        await result.current.onCreateFolder(
          uploadItem(''),
          '/My files/archive//',
          'file-5',
        );
      });

      expect(filesApi.createFolder).not.toHaveBeenCalled();
    });

    it('reports a structured failure notification when createFolder rejects', async () => {
      const rootFolder: DialFile = {
        id: 'root',
        name: 'My files',
        path: '/My files',
        parentPath: '',
        nodeType: DialFileNodeType.FOLDER,
        folderId: BUCKET,
        bucket: BUCKET,
        items: [],
      };
      const { result, onNotification, filesApi } = renderMutations({
        folderPath: '',
        currentFolder: rootFolder,
      });
      vi.mocked(filesApi.createFolder).mockRejectedValue(new Error('failed'));

      let isCreated: boolean | undefined;
      await act(async () => {
        isCreated = await result.current.onCreateFolder(
          uploadItem('reports'),
          '/My files/reports',
          'file-7',
        );
      });

      expect(isCreated).toBe(false);
      expect(onNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        reason: FileManagerNotificationReason.FolderCreateFailed,
      });
    });
  });
});
