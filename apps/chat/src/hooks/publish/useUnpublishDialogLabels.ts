import type { UnpublishConfirmationDialogLabels } from '@epam/ai-dial-publish-panel';
import { PublishI18nKeys } from '../../constants/translation-keys';
import {
  useUnpublishConfirmationLabels,
  type UnpublishConfirmationKeys,
} from './useUnpublishConfirmationLabels';
import { useUnpublishDirectCheck } from './useUnpublishDirectCheck';

/** The shared direct copy: the same wording on every surface that confirms through `UnpublishConfirmationDialog`. */
const UNPUBLISH_DIRECT_KEYS = {
  confirmMessage: PublishI18nKeys.UnpublishConfirmMessageDirect,
  selectFolderMessage: PublishI18nKeys.UnpublishSelectFolderMessageDirect,
} as const;

/** The part of an unpublish confirmation's state that decides its copy. */
interface UnpublishDialogState {
  /** Whether the dialog is open; the org-unit rights load only while it is. */
  isOpen: boolean;
  /** The folders listed in the dialog, as `/`-joined paths. */
  folders: string[];
}

/**
 * Labels of an unpublish confirmation dialog that switch to the shared direct
 * copy when the caller may approve in every listed folder. Loads and re-reads
 * the org-unit rights each time the dialog opens, because it exists only for
 * an unpublish.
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
  return useUnpublishConfirmationLabels({
    ...keys,
    directKeys: UNPUBLISH_DIRECT_KEYS,
    isDirect: isDirectFor(dialog.folders),
  });
};
