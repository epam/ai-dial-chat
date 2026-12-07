/*
 * Pure name checks behind the create-folder and rename validators of
 * `useDialFileMutations`; the hooks wrap them in `useCallback`.
 */
import type { DialFile } from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { NOT_ALLOWED_SYMBOLS } from '@epam/ai-dial-ui-kit';
import { hasForbiddenNameSymbols } from '../dial-file-manager-path.util';
import { RESERVED_MARKER_NAME } from '../dial-file-manager.model';
import type { FileNameValidationError } from '../dial-file-manager.types';
import { FileNameValidationErrorReason } from '../dial-file-manager.types';
import { splitFileNameExtension } from '../file-name';

/** Returns the name of `parentFolder`, or `undefined` when it is the listing root, whose name is only a display label and not a folder. */
export const getParentFolderName = (
  parentFolder: DialFile,
  rootLabel: string,
): string | undefined => {
  /* The grid's synthetic parent for a sibling folder carries the listing's `parentPath`, which can be absent. */
  const path = (parentFolder.path ?? '').replace(/\/+$/, '');
  if (path === '' || path === `/${rootLabel}`) return undefined;
  return parentFolder.name;
};

/** Returns the first rule a new folder name breaks among `siblings`, or `null` when it is valid; `parentName` is omitted for a root, which has no parent folder to repeat. */
export const getNewFolderNameError = (
  name: string,
  siblings: DialFile[],
  forbiddenSymbolsRegExp: RegExp | undefined,
  parentName?: string,
): FileNameValidationError | null => {
  let error: FileNameValidationError | null = null;
  if (!name || name.trim() === '') {
    error = { reason: FileNameValidationErrorReason.Empty };
  } else if (hasForbiddenNameSymbols(name, forbiddenSymbolsRegExp)) {
    error = {
      reason: FileNameValidationErrorReason.ForbiddenSymbols,
      symbols: NOT_ALLOWED_SYMBOLS,
    };
  } else if (name === RESERVED_MARKER_NAME) {
    error = { reason: FileNameValidationErrorReason.ReservedName };
  } else if (name.length > 255) {
    error = {
      reason: FileNameValidationErrorReason.TooLong,
      maxLength: 255,
    };
  } else {
    const lowerName = name.toLowerCase();
    const matched = siblings.find((s) => s.name.toLowerCase() === lowerName);
    if (matched) {
      error = {
        reason: FileNameValidationErrorReason.DuplicateName,
        existingName: matched.name,
      };
    } else if (parentName?.toLowerCase() === name.trim().toLowerCase()) {
      error = { reason: FileNameValidationErrorReason.SameAsParent };
    }
  }
  return error;
};

/** Returns the first rule a new name for `item` breaks among `siblings`, or `null` when it is valid. */
export const getRenameNameError = (
  value: string,
  item: DialFile,
  siblings: DialFile[],
  forbiddenSymbolsRegExp: RegExp | undefined,
): FileNameValidationError | null => {
  if (!value || value.trim() === '') {
    return { reason: FileNameValidationErrorReason.Empty };
  }
  /*
   * The file manager appends the original extension to a renamed file
   * before validating, so a file typed as `.dial_folder` arrives as
   * `.dial_folder<ext>`; the reserved name is checked against both forms.
   */
  const originalExtension =
    item.nodeType === DialFileNodeType.ITEM
      ? splitFileNameExtension(item.name).extension
      : '';
  if (
    value === RESERVED_MARKER_NAME ||
    (originalExtension !== '' &&
      value === `${RESERVED_MARKER_NAME}${originalExtension}`)
  ) {
    return { reason: FileNameValidationErrorReason.ReservedName };
  }
  if (hasForbiddenNameSymbols(value, forbiddenSymbolsRegExp)) {
    return {
      reason: FileNameValidationErrorReason.ForbiddenSymbols,
      symbols: NOT_ALLOWED_SYMBOLS,
    };
  }
  if (value.length > 255) {
    return {
      reason: FileNameValidationErrorReason.TooLong,
      maxLength: 255,
    };
  }
  const lowerValue = value.toLowerCase();
  const matched = siblings.find(
    (s) => s.path !== item.path && s.name.toLowerCase() === lowerValue,
  );
  if (matched) {
    return {
      reason: FileNameValidationErrorReason.DuplicateName,
      existingName: matched.name,
    };
  }
  return null;
};
