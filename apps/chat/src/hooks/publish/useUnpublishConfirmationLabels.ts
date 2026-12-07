import type { UnpublishConfirmationDialogLabels } from '@epam/ai-dial-publish-panel';
import type { ParseKeys } from 'i18next';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  PublishI18nKeys,
} from '../../constants/translation-keys';

/** A key of the app's `translation` namespace, so `t()` stays type-checked. */
type TranslationKey = ParseKeys<'translation'>;

/** The feature-specific translation keys of one unpublish surface. */
export interface UnpublishConfirmationKeys {
  /** Dialog title. */
  title: TranslationKey;
  /** Single-folder message; interpolates `name` and `folder`. */
  confirmMessage: TranslationKey;
  /** Pick-a-folder message; interpolates `name`. */
  selectFolderMessage: TranslationKey;
  /** Accessible name of the folder radio group. */
  folderGroupAriaLabel: TranslationKey;
  /** Status announced while the request runs. */
  requestingStatus: TranslationKey;
}

/** Which message an unpublish confirmation shows, by how many listed folders the caller may approve in. */
export enum UnpublishMessageCopy {
  /** The caller approves in none of the listed folders: every removal is a request. */
  Request = 'request',
  /** The caller approves in every listed folder: every removal is immediate. */
  Direct = 'direct',
  /** The caller approves in some, but not all, of several listed folders. */
  Mixed = 'mixed',
}

/** The message keys used instead of the request copy when some or all removals are approved in the same call. */
interface UnpublishDirectKeys {
  /** Single-folder message; interpolates `name` and `folder`. */
  confirmMessage: TranslationKey;
  /** Pick-a-folder message when every folder is direct; interpolates `name`. */
  selectFolderMessage: TranslationKey;
  /** Pick-a-folder message when only some folders are direct; interpolates `name`. */
  selectFolderMessageMixed: TranslationKey;
}

/** Keys of one unpublish surface plus the optional direct copy and which copy applies. */
interface Options extends UnpublishConfirmationKeys {
  /** Message keys for removals approved in the same call; ignored without them. */
  directKeys?: UnpublishDirectKeys;
  /** Which message applies. Defaults to `UnpublishMessageCopy.Request`. */
  messageCopy?: UnpublishMessageCopy;
  /** Whether the removal from the chosen (or only) folder is approved in the same call; picks the in-flight status. Defaults to `false`. */
  isChosenDirect?: boolean;
}

/**
 * Picks the pick-a-folder message key for the given copy.
 * @param copy - which message applies
 * @param requestKey - the surface's own request-copy key
 * @param directKeys - the direct and mixed keys
 */
const pickSelectFolderMessage = (
  copy: UnpublishMessageCopy,
  requestKey: TranslationKey,
  directKeys: UnpublishDirectKeys,
): TranslationKey => {
  switch (copy) {
    case UnpublishMessageCopy.Direct:
      return directKeys.selectFolderMessage;
    case UnpublishMessageCopy.Mixed:
      return directKeys.selectFolderMessageMixed;
    default:
      return requestKey;
  }
};

/** Translated `UnpublishConfirmationDialog` labels: the surface's own copy plus the shared buttons and root folder name. */
export const useUnpublishConfirmationLabels = ({
  title,
  confirmMessage,
  selectFolderMessage,
  folderGroupAriaLabel,
  requestingStatus,
  directKeys,
  messageCopy = UnpublishMessageCopy.Request,
  isChosenDirect = false,
}: Options): UnpublishConfirmationDialogLabels => {
  const { t } = useTranslation();
  const isStatusDirect = isChosenDirect && directKeys != null;
  const activeConfirmMessage =
    messageCopy === UnpublishMessageCopy.Direct && directKeys != null
      ? directKeys.confirmMessage
      : confirmMessage;
  const activeSelectFolderMessage =
    directKeys != null
      ? pickSelectFolderMessage(messageCopy, selectFolderMessage, directKeys)
      : selectFolderMessage;

  return useMemo(
    () => ({
      title: t(title),
      confirmLabel: t(ButtonsI18nKeys.Unpublish),
      cancelLabel: t(ButtonsI18nKeys.Cancel),
      rootFolderLabel: t(BasicI18nKeys.Organization),
      folderGroupAriaLabel: t(folderGroupAriaLabel),
      loadingStatusLabel: t(
        isStatusDirect ? PublishI18nKeys.UnpublishingStatus : requestingStatus,
      ),
      confirmMessage: (name: string, folder: string) =>
        t(activeConfirmMessage, { name, folder }),
      selectFolderMessage: (name: string) =>
        t(activeSelectFolderMessage, { name }),
    }),
    [
      activeConfirmMessage,
      activeSelectFolderMessage,
      folderGroupAriaLabel,
      isStatusDirect,
      requestingStatus,
      t,
      title,
    ],
  );
};
