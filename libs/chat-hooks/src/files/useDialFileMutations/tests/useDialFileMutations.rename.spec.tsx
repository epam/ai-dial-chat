import { HIDDEN_FILE } from '@epam/ai-dial-chat-shared';
import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FileNameValidationErrorReason } from '../../dial-file-manager.types';
import { BUCKET, renderMutations } from './dial-file-mutations-harness';

describe('useDialFileMutations', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('onRenameValidate', () => {
    const dummyItem: DialFile = {
      id: 'file.pdf',
      name: 'file.pdf',
      path: '/My files/file.pdf',
      parentPath: '/My files',
      nodeType: DialFileNodeType.ITEM,
      folderId: BUCKET,
      bucket: BUCKET,
      items: [],
    };

    it('returns null for a valid name', () => {
      const { result } = renderMutations();
      expect(
        result.current.onRenameValidate('report.pdf', dummyItem),
      ).toBeNull();
    });

    it('returns an empty error for an empty name', () => {
      const { result } = renderMutations();
      expect(result.current.onRenameValidate('', dummyItem)).toEqual({
        reason: FileNameValidationErrorReason.Empty,
      });
    });

    it('returns a reservedName error for ".dial_folder"', () => {
      const { result } = renderMutations();
      const error = result.current.onRenameValidate(HIDDEN_FILE, dummyItem);
      expect(error).toEqual({
        reason: FileNameValidationErrorReason.ReservedName,
      });
    });

    it('returns a reservedName error when the file manager appended the original extension', () => {
      const { result } = renderMutations();
      const error = result.current.onRenameValidate(
        `${HIDDEN_FILE}.pdf`,
        dummyItem,
      );
      expect(error).toEqual({
        reason: FileNameValidationErrorReason.ReservedName,
      });
    });

    it('does not treat a folder named ".dial_folder.pdf" as reserved', () => {
      const { result } = renderMutations();
      const error = result.current.onRenameValidate(`${HIDDEN_FILE}.pdf`, {
        ...dummyItem,
        nodeType: DialFileNodeType.FOLDER,
      });
      expect(error).toBeNull();
    });

    it('returns a forbiddenSymbols error for a name containing forward slash', () => {
      const { result } = renderMutations();
      const error = result.current.onRenameValidate('a/b', dummyItem);
      expect(error).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });

    it('returns a forbiddenSymbols error for a name containing backslash', () => {
      const { result } = renderMutations();
      const error = result.current.onRenameValidate('a\\b', dummyItem);
      expect(error).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });

    it('returns a forbiddenSymbols error for a name containing colon', () => {
      const { result } = renderMutations({
        forbiddenSymbolsRegExp: /[:]/,
      });
      const error = result.current.onRenameValidate('file:name.pdf', dummyItem);
      expect(error).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });

    it('returns a tooLong error for a name longer than 255 chars', () => {
      const { result } = renderMutations();
      const error = result.current.onRenameValidate('a'.repeat(256), dummyItem);
      expect(error).toEqual({
        reason: FileNameValidationErrorReason.TooLong,
        maxLength: 255,
      });
    });

    it('returns a forbiddenSymbols error when name matches forbiddenSymbolsRegExp', () => {
      const { result } = renderMutations({
        forbiddenSymbolsRegExp: /[<>]/,
      });
      const error = result.current.onRenameValidate('file<name>', dummyItem);
      expect(error).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });

    it('returns a forbiddenSymbols error when renaming a folder with a forbidden symbol', () => {
      const { result } = renderMutations({
        forbiddenSymbolsRegExp: /[:]/,
      });
      const folderItem: DialFile = {
        ...dummyItem,
        name: 'reports',
        path: '/My files/reports',
        nodeType: DialFileNodeType.FOLDER,
      };
      const error = result.current.onRenameValidate('reports:2026', folderItem);
      expect(error).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });

    it('returns a sameAsParent error when a folder is renamed like its parent folder', () => {
      const { result } = renderMutations();
      const folderItem: DialFile = {
        ...dummyItem,
        name: 'draft',
        path: '/My files/reports/draft',
        parentPath: '/My files/reports',
        nodeType: DialFileNodeType.FOLDER,
      };
      expect(result.current.onRenameValidate('reports', folderItem)).toEqual({
        reason: FileNameValidationErrorReason.SameAsParent,
      });
    });

    it('allows a folder in the listing root to be renamed like the root', () => {
      const { result } = renderMutations();
      const folderItem: DialFile = {
        ...dummyItem,
        name: 'draft',
        path: '/My files/draft',
        nodeType: DialFileNodeType.FOLDER,
      };
      expect(
        result.current.onRenameValidate('My files', folderItem),
      ).toBeNull();
    });

    it('returns null when name does not match forbiddenSymbolsRegExp', () => {
      const { result } = renderMutations({
        forbiddenSymbolsRegExp: /[<>]/,
      });
      expect(
        result.current.onRenameValidate('valid.pdf', dummyItem),
      ).toBeNull();
    });

    it('returns a duplicateName error for a sibling with the same name', () => {
      const currentFolder: DialFile = {
        id: 'root',
        name: 'My files',
        path: '/My files',
        parentPath: '',
        nodeType: DialFileNodeType.FOLDER,
        folderId: BUCKET,
        bucket: BUCKET,
        items: [
          {
            id: 'report.pdf',
            name: 'report.pdf',
            path: '/My files/report.pdf',
            parentPath: '/My files',
            nodeType: DialFileNodeType.ITEM,
            folderId: BUCKET,
            bucket: BUCKET,
          },
        ],
      };

      const { result } = renderMutations({ currentFolder });

      expect(result.current.onRenameValidate('REPORT.PDF', dummyItem)).toEqual({
        reason: FileNameValidationErrorReason.DuplicateName,
        existingName: 'report.pdf',
      });
    });
  });
});
