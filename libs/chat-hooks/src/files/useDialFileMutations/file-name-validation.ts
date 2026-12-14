/*
 * Pure name checks behind the create-folder and rename validators of
 * `useDialFileMutations`; the hooks wrap them in `useCallback`.
 */
import {
  getParentFolderPath,
  isSameAsParentFolderName,
} from '@epam/ai-dial-chat-shared';
import type {
  DialCopiedItem,
  DialFile,
} from '@epam/ai-dial-react-file-manager';
import { DialFileNodeType } from '@epam/ai-dial-react-file-manager';
import { NOT_ALLOWED_SYMBOLS } from '@epam/ai-dial-ui-kit';
import { hasForbiddenNameSymbols } from '../dial-file-manager-path.util';
import { RESERVED_MARKER_NAME } from '../dial-file-manager.model';
import type { FileNameValidationError } from '../dial-file-manager.types';
import { FileNameValidationErrorReason } from '../dial-file-manager.types';
import { splitFileNameExtension } from '../file-name';

/** Returns `name` for a folder at `path`, or `undefined` when that folder is the listing root, whose name is only a display label and not a folder. */
const getFolderNameBelowRoot = (
  path: string | undefined,
  name: string,
  rootLabel: string,
): string | undefined => {
  /* The grid's synthetic parent for a sibling folder carries the listing's `parentPath`, which can be absent. */
  const trimmedPath = (path ?? '').replace(/\/+$/, '');
  if (trimmedPath === '' || trimmedPath === `/${rootLabel}`) return undefined;
  return name;
};

/** Returns the name of `parentFolder`, or `undefined` when it is the listing root. */
export const getParentFolderName = (
  parentFolder: DialFile,
  rootLabel: string,
): string | undefined =>
  getFolderNameBelowRoot(parentFolder.path, parentFolder.name, rootLabel);

/** Returns the name of the folder that holds the node at `path`, or `undefined` when that node sits in the listing root. */
export const getPathParentFolderName = (
  path: string | undefined,
  rootLabel: string,
): string | undefined => {
  const segments = (path ?? '').split('/').filter(Boolean);
  segments.pop();
  const parentName = segments[segments.length - 1];
  if (parentName === undefined) return undefined;
  return getFolderNameBelowRoot(
    `/${segments.join('/')}`,
    parentName,
    rootLabel,
  );
};

/** Returns the name of the folder that holds `item`, read from `item.path`, or `undefined` when `item` sits in the listing root. */
export const getItemParentFolderName = (
  item: DialFile,
  rootLabel: string,
): string | undefined => getPathParentFolderName(item.path, rootLabel);

/** Returns true when a folder in `items` that moves to another parent folder would sit directly inside a folder with its own name; the section root has no name and never matches. */
export const hasSameAsParentTransferItem = (
  items: DialCopiedItem[],
  rootLabel: string,
): boolean =>
  items.some((item) => {
    if (item.nodeType !== DialFileNodeType.FOLDER) return false;
    /* Duplicate and rename keep the parent; the kit names the copy and `onRenameValidate` checks the rename. */
    if (
      getParentFolderPath(item.sourceUrl) ===
      getParentFolderPath(item.destinationUrl)
    ) {
      return false;
    }
    const folderName =
      item.destinationUrl.split('/').filter(Boolean).pop() ?? '';
    return isSameAsParentFolderName(
      folderName,
      getPathParentFolderName(item.destinationUrl, rootLabel),
    );
  });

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
    } else if (isSameAsParentFolderName(name, parentName)) {
      error = { reason: FileNameValidationErrorReason.SameAsParent };
    }
  }
  return error;
};

/** Returns the first rule a new name for `item` breaks among `siblings`, or `null` when it is valid; `parentName` is the name of the folder holding `item` and is omitted in the listing root. */
export const getRenameNameError = (
  value: string,
  item: DialFile,
  siblings: DialFile[],
  forbiddenSymbolsRegExp: RegExp | undefined,
  parentName?: string,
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
  /*
   * Only a folder is checked, and only when its name changes: a folder that
   * already shares its parent's name stays renamable to itself, as a name
   * that is not new cannot add to the confusion.
   */
  if (
    item.nodeType === DialFileNodeType.FOLDER &&
    value !== item.name &&
    isSameAsParentFolderName(value, parentName)
  ) {
    return { reason: FileNameValidationErrorReason.SameAsParent };
  }
  return null;
};
