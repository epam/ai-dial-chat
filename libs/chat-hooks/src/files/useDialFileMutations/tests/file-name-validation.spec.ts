import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { describe, expect, it } from 'vitest';
import { RESERVED_MARKER_NAME } from '../../dial-file-manager.model';
import { FileNameValidationErrorReason } from '../../dial-file-manager.types';
import {
  getItemParentFolderName,
  getNewFolderNameError,
  getParentFolderName,
  getRenameNameError,
} from '../file-name-validation';

const makeFile = (overrides: Partial<DialFile> = {}): DialFile => ({
  id: 'docs/report.pdf',
  name: 'report.pdf',
  path: 'docs/report.pdf',
  folderId: 'docs',
  nodeType: DialFileNodeType.ITEM,
  ...overrides,
});

describe('file-name-validation', () => {
  describe('getNewFolderNameError', () => {
    it('returns null for a valid name', () => {
      expect(getNewFolderNameError('reports', [], undefined)).toBeNull();
    });

    it('reports an empty error for a whitespace-only name before any other rule', () => {
      expect(getNewFolderNameError('  ', [], /s/)).toEqual({
        reason: FileNameValidationErrorReason.Empty,
      });
    });

    it('reports forbidden symbols before the reserved marker name', () => {
      expect(getNewFolderNameError(RESERVED_MARKER_NAME, [], /_/)).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });

    it('reports the reserved marker name', () => {
      expect(
        getNewFolderNameError(RESERVED_MARKER_NAME, [], undefined),
      ).toEqual({ reason: FileNameValidationErrorReason.ReservedName });
    });

    it('reports a name longer than 255 characters before a duplicate', () => {
      const longName = 'b'.repeat(256);

      expect(
        getNewFolderNameError(
          longName,
          [makeFile({ name: longName })],
          undefined,
        ),
      ).toEqual({
        reason: FileNameValidationErrorReason.TooLong,
        maxLength: 255,
      });
    });

    it('reports a case-insensitive sibling duplicate with its existing name', () => {
      expect(
        getNewFolderNameError(
          'reports',
          [makeFile({ name: 'Reports' })],
          undefined,
        ),
      ).toEqual({
        reason: FileNameValidationErrorReason.DuplicateName,
        existingName: 'Reports',
      });
    });

    it('reports a name equal to its parent folder, ignoring case and surrounding spaces', () => {
      expect(getNewFolderNameError('  DOCS ', [], undefined, 'docs')).toEqual({
        reason: FileNameValidationErrorReason.SameAsParent,
      });
    });

    it('reports a sibling duplicate before the parent name', () => {
      expect(
        getNewFolderNameError(
          'docs',
          [makeFile({ name: 'docs' })],
          undefined,
          'docs',
        ),
      ).toEqual({
        reason: FileNameValidationErrorReason.DuplicateName,
        existingName: 'docs',
      });
    });

    it('accepts a name that differs from its parent folder', () => {
      expect(
        getNewFolderNameError('reports', [], undefined, 'docs'),
      ).toBeNull();
    });
  });

  describe('getParentFolderName', () => {
    const folder = (overrides: Partial<DialFile>): DialFile =>
      makeFile({ nodeType: DialFileNodeType.FOLDER, ...overrides });

    it('returns the name of a folder below the root', () => {
      expect(
        getParentFolderName(
          folder({ name: 'docs', path: '/My files/docs' }),
          'My files',
        ),
      ).toBe('docs');
    });

    it('returns undefined for the listing root in virtual form, with or without a trailing slash', () => {
      expect(
        getParentFolderName(
          folder({ name: 'My files', path: '/My files' }),
          'My files',
        ),
      ).toBeUndefined();
      expect(
        getParentFolderName(
          folder({ name: 'My files', path: '/My files/' }),
          'My files',
        ),
      ).toBeUndefined();
    });

    it('returns undefined for the root in API form and for a missing path', () => {
      expect(
        getParentFolderName(folder({ name: 'My files', path: '' }), 'My files'),
      ).toBeUndefined();
      expect(
        getParentFolderName(
          folder({ name: '', path: undefined as unknown as string }),
          'My files',
        ),
      ).toBeUndefined();
    });

    it('returns the name of a real folder that is called like the root', () => {
      expect(
        getParentFolderName(
          folder({ name: 'My files', path: 'My files/' }),
          'My files',
        ),
      ).toBe('My files');
      expect(
        getParentFolderName(
          folder({ name: 'My files', path: '/My files/My files' }),
          'My files',
        ),
      ).toBe('My files');
    });
  });

  describe('getItemParentFolderName', () => {
    const itemAt = (path: string): DialFile => makeFile({ path });

    it('returns the name of the folder holding a nested item', () => {
      expect(
        getItemParentFolderName(itemAt('/My files/reports/draft'), 'My files'),
      ).toBe('reports');
    });

    it('ignores a trailing slash on a folder item', () => {
      expect(
        getItemParentFolderName(itemAt('/My files/reports/draft/'), 'My files'),
      ).toBe('reports');
    });

    it('returns undefined for an item directly in the listing root', () => {
      expect(
        getItemParentFolderName(itemAt('/My files/reports'), 'My files'),
      ).toBeUndefined();
      expect(
        getItemParentFolderName(itemAt('reports'), 'My files'),
      ).toBeUndefined();
    });

    it('returns the name of a real folder that is called like the root', () => {
      expect(
        getItemParentFolderName(itemAt('/My files/My files/draft'), 'My files'),
      ).toBe('My files');
    });
  });

  describe('getRenameNameError', () => {
    const item = makeFile();

    it('returns null for a valid name', () => {
      expect(getRenameNameError('notes.pdf', item, [], undefined)).toBeNull();
    });

    it('reports an empty error for a whitespace-only name before any other rule', () => {
      expect(getRenameNameError('   ', item, [], /\s/)).toEqual({
        reason: FileNameValidationErrorReason.Empty,
      });
    });

    it('reports the reserved marker name before forbidden symbols', () => {
      expect(getRenameNameError(RESERVED_MARKER_NAME, item, [], /_/)).toEqual({
        reason: FileNameValidationErrorReason.ReservedName,
      });
    });

    it('reports the reserved marker name with the original extension appended', () => {
      expect(
        getRenameNameError(`${RESERVED_MARKER_NAME}.pdf`, item, [], undefined),
      ).toEqual({ reason: FileNameValidationErrorReason.ReservedName });
    });

    it('accepts the marker name with an extension for a folder', () => {
      const folder = makeFile({
        name: 'archive.pdf',
        nodeType: DialFileNodeType.FOLDER,
      });

      expect(
        getRenameNameError(
          `${RESERVED_MARKER_NAME}.pdf`,
          folder,
          [],
          undefined,
        ),
      ).toBeNull();
    });

    it('reports forbidden symbols before the length limit', () => {
      expect(
        getRenameNameError(`a/${'b'.repeat(300)}`, item, [], undefined),
      ).toEqual(
        expect.objectContaining({
          reason: FileNameValidationErrorReason.ForbiddenSymbols,
        }),
      );
    });

    it('reports a name longer than 255 characters before a duplicate', () => {
      const longName = 'b'.repeat(256);
      const sibling = makeFile({ name: longName, path: `docs/${longName}` });

      expect(getRenameNameError(longName, item, [sibling], undefined)).toEqual({
        reason: FileNameValidationErrorReason.TooLong,
        maxLength: 255,
      });
    });

    it('reports a case-insensitive sibling duplicate with its existing name', () => {
      const sibling = makeFile({ name: 'Notes.pdf', path: 'docs/Notes.pdf' });

      expect(
        getRenameNameError('notes.pdf', item, [sibling], undefined),
      ).toEqual({
        reason: FileNameValidationErrorReason.DuplicateName,
        existingName: 'Notes.pdf',
      });
    });

    it('ignores the renamed item itself among the siblings', () => {
      expect(
        getRenameNameError('REPORT.pdf', item, [item], undefined),
      ).toBeNull();
    });

    describe('folder named like its parent', () => {
      const folder = makeFile({
        name: 'draft',
        path: '/My files/reports/draft',
        nodeType: DialFileNodeType.FOLDER,
      });

      it('reports a new name equal to the parent folder, ignoring case and surrounding spaces', () => {
        expect(
          getRenameNameError('  REPORTS ', folder, [], undefined, 'reports'),
        ).toEqual({ reason: FileNameValidationErrorReason.SameAsParent });
      });

      it('reports a sibling duplicate before the parent name', () => {
        const sibling = makeFile({
          name: 'reports',
          path: '/My files/reports/reports',
        });

        expect(
          getRenameNameError(
            'reports',
            folder,
            [sibling],
            undefined,
            'reports',
          ),
        ).toEqual({
          reason: FileNameValidationErrorReason.DuplicateName,
          existingName: 'reports',
        });
      });

      it('accepts a name that differs from the parent folder', () => {
        expect(
          getRenameNameError('final', folder, [], undefined, 'reports'),
        ).toBeNull();
      });

      it('accepts any name in the listing root, which has no parent folder', () => {
        expect(getRenameNameError('reports', folder, [], undefined)).toBeNull();
      });

      it('keeps the unchanged name of a folder that already shares its parent name', () => {
        const nested = { ...folder, name: 'reports' };

        expect(
          getRenameNameError('reports', nested, [], undefined, 'reports'),
        ).toBeNull();
      });

      it('does not apply to a file', () => {
        const file = makeFile({
          name: 'draft',
          path: '/My files/reports/draft',
        });

        expect(
          getRenameNameError('reports', file, [], undefined, 'reports'),
        ).toBeNull();
      });
    });
  });
});
