import {
  prepareDownloadDestination,
  type UseDialFileManagerOptions,
} from '@epam/ai-dial-chat-hooks/file-manager';
import { triggerBrowserDownload } from '@epam/ai-dial-chat-hooks/utils';
import { DialFileManagerActions } from '@epam/ai-dial-react-file-manager';
import { useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildFileManagerNotificationOptions,
  buildValidationErrorMessage,
  handleFileOperationSuccess,
} from '../../components/DialFileManagerShell/file-manager-notification-adapter';
import {
  ButtonsI18nKeys,
  DialFileManagerI18nKeys,
} from '../../constants/translation-keys';
import { useNotification } from '../../context/NotificationContext';
import { useOrgUnitsContext } from '../../context/OrgUnitsContext';
import { dialFilesApiAdapter } from '../../server-api/dial-files-api.adapter';
import { useOperationNotification } from '../useOperationNotification';
import { useMaxUploadFileSizeLabel } from './useMaxUploadFileSizeLabel';

/** Options `useDialFileManager` needs beyond the per-call-site `bucket`/`activeTab`/`rootLabel`/`variant`/`actionProfile`/`forbiddenSymbolsRegExp` values. */
type DialFileManagerHostOptions = Pick<
  UseDialFileManagerOptions,
  | 'filesApi'
  | 'labels'
  | 'locale'
  | 'disabledNewButtonTooltip'
  | 'downloadDestination'
  | 'buildValidationErrorMessage'
  | 'onNotification'
  | 'onOperationSuccess'
  | 'isPublicFolderVisible'
>;

/**
 * Builds the host-owned portion of `useDialFileManager`'s options —
 * translated action labels, the `DialFilesApi` adapter, the browser
 * download seam, the structured-event-to-toast adapters, and the org-unit
 * rule that hides public folders outside org units (it starts the org-unit
 * read; nothing is hidden until the units are `Ready`) — shared by
 * `DialFileManagerModal` and `DialFileManagerPage` so the wiring lives once.
 */
export const useDialFileManagerHostOptions = (): DialFileManagerHostOptions => {
  const { t, i18n } = useTranslation();
  const { showNotification, showSuccessNotification } = useNotification();
  const { notifyOperationSuccess } = useOperationNotification();
  const maxUploadSize = useMaxUploadFileSizeLabel();
  const { ensureUnits, isPublicFolderVisible } = useOrgUnitsContext();

  useEffect(() => {
    ensureUnits();
  }, [ensureUnits]);

  const labels = useMemo(
    (): Partial<Record<DialFileManagerActions, string>> => ({
      [DialFileManagerActions.Download]: t(ButtonsI18nKeys.Download),
      [DialFileManagerActions.Delete]: t(ButtonsI18nKeys.Delete),
      [DialFileManagerActions.Rename]: t(ButtonsI18nKeys.Rename),
      [DialFileManagerActions.Copy]: t(ButtonsI18nKeys.Copy),
      [DialFileManagerActions.Move]: t(DialFileManagerI18nKeys.MoveAction),
      [DialFileManagerActions.Duplicate]: t(ButtonsI18nKeys.Duplicate),
      [DialFileManagerActions.RemoveAccess]: t(
        DialFileManagerI18nKeys.RemoveAccessAction,
      ),
      [DialFileManagerActions.Unshare]: t(ButtonsI18nKeys.RemoveFromMyList),
      [DialFileManagerActions.Info]: t(DialFileManagerI18nKeys.InfoAction),
    }),
    [t],
  );

  const downloadDestination = useMemo(
    () => ({
      resolveDestination: prepareDownloadDestination,
      triggerDownload: triggerBrowserDownload,
    }),
    [],
  );

  const onNotification = useCallback<
    NonNullable<DialFileManagerHostOptions['onNotification']>
  >(
    (notification) =>
      showNotification(
        buildFileManagerNotificationOptions(t, notification, { maxUploadSize }),
      ),
    [t, showNotification, maxUploadSize],
  );

  const onOperationSuccess = useCallback<
    NonNullable<DialFileManagerHostOptions['onOperationSuccess']>
  >(
    (event) =>
      handleFileOperationSuccess(
        t,
        notifyOperationSuccess,
        showSuccessNotification,
        event,
      ),
    [t, notifyOperationSuccess, showSuccessNotification],
  );

  const buildValidationErrorMessageOption = useCallback<
    DialFileManagerHostOptions['buildValidationErrorMessage']
  >((error, item) => buildValidationErrorMessage(t, error, item), [t]);

  return {
    filesApi: dialFilesApiAdapter,
    labels,
    locale: i18n.language,
    disabledNewButtonTooltip: t(DialFileManagerI18nKeys.NoPermissionToCreate),
    downloadDestination,
    buildValidationErrorMessage: buildValidationErrorMessageOption,
    onNotification,
    onOperationSuccess,
    isPublicFolderVisible,
  };
};
