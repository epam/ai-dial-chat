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

/** The message keys used instead of the request copy when the unpublish is approved in the same call. */
interface UnpublishDirectKeys {
  /** Single-folder message; interpolates `name` and `folder`. */
  confirmMessage: TranslationKey;
  /** Pick-a-folder message; interpolates `name`. */
  selectFolderMessage: TranslationKey;
}

/** Keys of one unpublish surface plus the optional direct copy and which copy applies. */
interface Options extends UnpublishConfirmationKeys {
  /** Message keys for an unpublish approved in the same call; used only while `isDirect` is `true`. */
  directKeys?: UnpublishDirectKeys;
  /** Whether the caller may approve in every listed folder. Defaults to `false`. */
  isDirect?: boolean;
}

/** Translated `UnpublishConfirmationDialog` labels: the surface's own copy plus the shared buttons and root folder name. */
export const useUnpublishConfirmationLabels = ({
  title,
  confirmMessage,
  selectFolderMessage,
  folderGroupAriaLabel,
  requestingStatus,
  directKeys,
  isDirect = false,
}: Options): UnpublishConfirmationDialogLabels => {
  const { t } = useTranslation();
  const isShowingDirect = isDirect && directKeys != null;
  const activeConfirmMessage = isShowingDirect
    ? directKeys.confirmMessage
    : confirmMessage;
  const activeSelectFolderMessage = isShowingDirect
    ? directKeys.selectFolderMessage
    : selectFolderMessage;

  return useMemo(
    () => ({
      title: t(title),
      confirmLabel: t(ButtonsI18nKeys.Unpublish),
      cancelLabel: t(ButtonsI18nKeys.Cancel),
      rootFolderLabel: t(BasicI18nKeys.Organization),
      folderGroupAriaLabel: t(folderGroupAriaLabel),
      loadingStatusLabel: t(
        isShowingDirect ? PublishI18nKeys.UnpublishingStatus : requestingStatus,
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
      isShowingDirect,
      requestingStatus,
      t,
      title,
    ],
  );
};
