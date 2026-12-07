import type { UnpublishConfirmationDialogLabels } from '@epam/ai-dial-publish-panel';
import { PublishI18nKeys } from '../../constants/translation-keys';
import {
  UnpublishMessageCopy,
  useUnpublishConfirmationLabels,
  type UnpublishConfirmationKeys,
} from './useUnpublishConfirmationLabels';
import { useUnpublishDirectCheck } from './useUnpublishDirectCheck';

/** The shared direct copy: the same wording on every surface that confirms through `UnpublishConfirmationDialog`. */
const UNPUBLISH_DIRECT_KEYS = {
  confirmMessage: PublishI18nKeys.UnpublishConfirmMessageDirect,
  selectFolderMessage: PublishI18nKeys.UnpublishSelectFolderMessageDirect,
  selectFolderMessageMixed: PublishI18nKeys.UnpublishSelectFolderMessageMixed,
} as const;

/** The part of an unpublish confirmation's state that decides its copy. */
interface UnpublishDialogState {
  /** Whether the dialog is open; the org-unit rights load only while it is. */
  isOpen: boolean;
  /** The folders listed in the dialog, as `/`-joined paths. */
  folders: string[];
  /** The folder picked among several, or `null` before a pick. */
  selectedFolder: string | null;
}

/**
 * Chooses the message copy from how many of the listed folders are direct.
 * @param folderCount - number of listed folders
 * @param directCount - number of listed folders the caller may approve in
 */
const resolveMessageCopy = (
  folderCount: number,
  directCount: number,
): UnpublishMessageCopy => {
  if (folderCount > 0 && directCount === folderCount) {
    return UnpublishMessageCopy.Direct;
  }
  return directCount > 0
    ? UnpublishMessageCopy.Mixed
    : UnpublishMessageCopy.Request;
};

/**
 * Labels of an unpublish confirmation dialog that switch to the shared direct
 * copy when the caller may approve in every listed folder, to a neutral copy
 * when only in some, and to the direct status when the chosen folder is direct.
 * Loads and re-reads the org-unit rights each time the dialog opens, because
 * it exists only for an unpublish.
 * @param keys - the surface's own request-copy keys
 * @param dialog - open state and folders of the dialog
 */
export const useUnpublishDialogLabels = (
  keys: UnpublishConfirmationKeys,
  dialog: UnpublishDialogState,
): UnpublishConfirmationDialogLabels => {
  const isDirectFor = useUnpublishDirectCheck({
    isActive: dialog.isOpen,
    shouldRefreshOnOpen: true,
  });
  const directFolders = dialog.folders.filter((folder) =>
    isDirectFor([folder]),
  );
  const chosenFolder =
    dialog.folders.length === 1 ? dialog.folders[0] : dialog.selectedFolder;
  return useUnpublishConfirmationLabels({
    ...keys,
    directKeys: UNPUBLISH_DIRECT_KEYS,
    messageCopy: resolveMessageCopy(
      dialog.folders.length,
      directFolders.length,
    ),
    isChosenDirect:
      chosenFolder != null && directFolders.includes(chosenFolder),
  });
};
