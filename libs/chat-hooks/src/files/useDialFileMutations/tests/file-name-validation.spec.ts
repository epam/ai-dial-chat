import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { describe, expect, it } from 'vitest';
import { RESERVED_MARKER_NAME } from '../../dial-file-manager.model';
import { FileNameValidationErrorReason } from '../../dial-file-manager.types';
import {
  getNewFolderNameError,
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
  });
});
