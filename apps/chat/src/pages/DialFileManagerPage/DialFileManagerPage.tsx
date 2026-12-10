import {
  DIAL_FILE_MANAGER_SECTION_TABS,
  useDialFileManagerSections,
  useDialFileManagerTabConfig,
  type DialFileManagerSection,
} from '@epam/ai-dial-chat-hooks/file-manager';
import {
  DialFileManagerActionProfile,
  DialFileManagerVariant,
  formatFileSize,
  type DialFileManagerShellLabels,
} from '@epam/ai-dial-chat-shared';
import {
  DialFileManagerTabs,
  useDialFileManagerTabs,
} from '@epam/ai-dial-react-file-manager';
import {
  NOT_ALLOWED_SYMBOLS,
  NOT_ALLOWED_SYMBOLS_REGEXP,
  NotificationVariant,
} from '@epam/ai-dial-ui-kit';
import { memo, useCallback, useMemo, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import DialFileManagerShell from '../../components/DialFileManagerShell/DialFileManagerShell';
import { useDialFileManagerHostOptions } from '../../components/DialFileManagerShell/useDialFileManagerHostOptions';
import { getFileDeleteConfirmTitle } from '../../components/FileDeleteConfirmContent/file-delete-confirm-title';
import FileDeleteConfirmContent from '../../components/FileDeleteConfirmContent/FileDeleteConfirmContent';
import { useFileUnshareConfirmation } from '../../components/FileUnshareConfirmation/useFileUnshareConfirmation';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  DialFileManagerI18nKeys,
} from '../../constants/translation-keys';
import { useAppConfig } from '../../context/AppConfigContext';
import { useUser } from '../../context/auth/UserContext';
import { useDialFilePreview } from '../../hooks/files/useDialFilePreview';
import { useSearchPlaceholderByTab } from '../../hooks/files/useSearchPlaceholderByTab';
import { useUploadQueueLabels } from '../../hooks/files/useUploadQueueLabels';
import {
  getDestinationPanelTexts,
  getDestinationPanelTitles,
} from '../../utils/dial-file';

/*
 * The folders panel sits in the page's card, so it is divided from the grid by
 * a line on its end edge instead of the file manager's default shadow. Width
 * and height repeat that default.
 */
const TREE_PANEL_CLASS_NAME =
  'h-full min-h-0 w-[360px] shrink-0 border-e border-tertiary bg-layer-raised';

const DialFileManagerPage: FC = () => {
  const { t } = useTranslation();
  const {
    config: { fileManagerTabs, maxAttachmentFileSizeBytes },
  } = useAppConfig();
  const hostOptions = useDialFileManagerHostOptions();
  const { user } = useUser();
  // bucket is the authenticated user's DIAL Core storage bucket from their profile
  const bucket = user?.bucket ?? '';

  const tabLabels = useMemo(
    () => ({
      [DialFileManagerTabs.All]: t(DialFileManagerI18nKeys.TabAll),
      [DialFileManagerTabs.MyFiles]: t(DialFileManagerI18nKeys.TabMyFiles),
      [DialFileManagerTabs.Shared]: t(DialFileManagerI18nKeys.TabShared),
      [DialFileManagerTabs.Organization]: t(BasicI18nKeys.Organization),
      [DialFileManagerTabs.Review]: '',
    }),
    [t],
  );

  const {
    activeTab,
    handleTabChange,
    tabs: allTabs,
  } = useDialFileManagerTabs(tabLabels, DialFileManagerTabs.All);

  // Every configured source tab becomes a top-level folder of the All tab.
  const sections = useMemo((): DialFileManagerSection[] => {
    // The Shared root folder uses a shorter name than its "Shared with Me" tab.
    const rootLabels: Partial<Record<DialFileManagerTabs, string>> = {
      [DialFileManagerTabs.Shared]: t(DialFileManagerI18nKeys.SharedRootFolder),
    };
    return DIAL_FILE_MANAGER_SECTION_TABS.filter(
      (tab) => fileManagerTabs == null || fileManagerTabs.includes(tab),
    ).map((tab) => ({ tab, rootLabel: rootLabels[tab] ?? tabLabels[tab] }));
  }, [fileManagerTabs, tabLabels, t]);

  const { tabs } = useDialFileManagerTabConfig(
    activeTab,
    handleTabChange,
    allTabs,
    fileManagerTabs,
  );

  const hookResult = useDialFileManagerSections({
    ...hostOptions,
    bucket,
    activeTab,
    sections,
    variant: DialFileManagerVariant.Standalone,
    actionProfile: DialFileManagerActionProfile.Full,
    forbiddenSymbolsRegExp: NOT_ALLOWED_SYMBOLS_REGEXP,
  });

  const { controller, unshareConfirmation } =
    useFileUnshareConfirmation(hookResult);

  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(
    () => new Set(),
  );

  /* Moving between All-tab sections changes the listing under the selection, so drop it. */
  const [selectionSectionTab, setSelectionSectionTab] = useState(
    hookResult.sectionTab,
  );
  if (selectionSectionTab !== hookResult.sectionTab) {
    setSelectionSectionTab(hookResult.sectionTab);
    setSelectedPaths(new Set());
  }

  const handleTabChangeWithReset = useCallback(
    (tab: DialFileManagerTabs) => {
      setSelectedPaths(new Set());
      handleTabChange(tab);
    },
    [handleTabChange],
  );

  const emptyStateByTab = useMemo(() => {
    const myFilesEmptyState = {
      title: t(DialFileManagerI18nKeys.MyFilesEmptyStateTitle),
      description: t(DialFileManagerI18nKeys.MyFilesEmptyStateDescription),
    };
    return {
      // Never shown: the shell picks the empty state of the browsed section.
      [DialFileManagerTabs.All]: myFilesEmptyState,
      [DialFileManagerTabs.MyFiles]: myFilesEmptyState,
      [DialFileManagerTabs.Shared]: {
        title: t(DialFileManagerI18nKeys.SharedEmptyStateTitle),
        description: t(DialFileManagerI18nKeys.SharedEmptyStateDescription),
      },
      [DialFileManagerTabs.Organization]: {
        title: t(DialFileManagerI18nKeys.OrganizationEmptyStateTitle),
        description: t(
          DialFileManagerI18nKeys.OrganizationEmptyStateDescription,
        ),
      },
      [DialFileManagerTabs.Review]: { title: '', description: '' },
    };
  }, [t]);

  const treeHeaderByTab: Record<DialFileManagerTabs, string> = useMemo(
    () => ({
      [DialFileManagerTabs.All]: t(DialFileManagerI18nKeys.MyFilesTreeHeader),
      [DialFileManagerTabs.MyFiles]: t(
        DialFileManagerI18nKeys.MyFilesTreeHeader,
      ),
      [DialFileManagerTabs.Shared]: t(DialFileManagerI18nKeys.TabShared),
      [DialFileManagerTabs.Organization]: t(BasicI18nKeys.Organization),
      [DialFileManagerTabs.Review]: '',
    }),
    [t],
  );

  const oversizedUploadMessage = useMemo(() => {
    if (maxAttachmentFileSizeBytes == null || maxAttachmentFileSizeBytes <= 0) {
      return undefined;
    }
    return t(DialFileManagerI18nKeys.UploadFileTooLarge, {
      maxSize: formatFileSize(maxAttachmentFileSizeBytes),
    });
  }, [maxAttachmentFileSizeBytes, t]);

  const renameValidationMessages = useMemo(
    () => ({
      emptyName: t(DialFileManagerI18nKeys.RenameNameEmpty),
      duplicateName: t(DialFileManagerI18nKeys.RenameDuplicateName),
      /*
       * The leading-dot notice is rendered as a soft warning by the file
       * manager, which recognizes it by this prefix; the message itself
       * still has to come from the host so it is translated.
       */
      hiddenItemWarning: `${NotificationVariant.Warning}__${t(
        DialFileManagerI18nKeys.RenameHiddenItemWarning,
      )}`,
      consecutiveDotsError: t(DialFileManagerI18nKeys.NameConsecutiveDots),
    }),
    [t],
  );

  const conflictResolutionPopupOptions = useMemo(
    () => ({
      singleFileTitle: t(DialFileManagerI18nKeys.ConflictSingleTitle),
      multipleFilesTitle: t(DialFileManagerI18nKeys.ConflictMultipleTitle),
      actionLabels: {
        replace: t(ButtonsI18nKeys.Replace),
        duplicate: t(ButtonsI18nKeys.Duplicate),
        cancel: t(ButtonsI18nKeys.Cancel),
      },
      strategyLabels: {
        replaceAll: t(DialFileManagerI18nKeys.ConflictReplaceAll),
        duplicateAll: t(DialFileManagerI18nKeys.ConflictDuplicateAll),
        decideForEach: t(DialFileManagerI18nKeys.ConflictDecideForEach),
      },
      confirmLabel: t(ButtonsI18nKeys.Confirm),
      cancelLabel: t(ButtonsI18nKeys.Cancel),
    }),
    [t],
  );

  const { onPreview, onFileClick, previewExtensions } = useDialFilePreview(
    controller.items,
    bucket,
    controller.searchResults,
  );

  const uploadQueueLabels = useUploadQueueLabels();
  const searchPlaceholderByTab = useSearchPlaceholderByTab();

  const labels: DialFileManagerShellLabels = useMemo(
    () => ({
      errorMessage: t(DialFileManagerI18nKeys.Error),
      retryLabel: t(ButtonsI18nKeys.Retry),
      hiddenFilesLabel: t(DialFileManagerI18nKeys.HiddenFiles),
      showHiddenFilesLabel: t(DialFileManagerI18nKeys.ShowHiddenFiles),
      hideHiddenFilesLabel: t(DialFileManagerI18nKeys.HideHiddenFiles),
      getSelectionLabel: (count) =>
        t(DialFileManagerI18nKeys.ItemsSelected, { count }),
      uploadFilesLabel: t(DialFileManagerI18nKeys.Upload),
      uploadArchiveAction: t(DialFileManagerI18nKeys.UploadArchiveAction),
      newFolderLabel: t(DialFileManagerI18nKeys.NewFolder),
      downloadLabel: t(ButtonsI18nKeys.Download),
      deleteLabel: t(ButtonsI18nKeys.Delete),
      deletingLabel: t(BasicI18nKeys.DeletingStatus),
      renameLabel: t(ButtonsI18nKeys.Rename),
      renamingLabel: t(DialFileManagerI18nKeys.RenamingLabel),
      copyLabel: t(DialFileManagerI18nKeys.CopyAction),
      moveLabel: t(DialFileManagerI18nKeys.MoveAction),
      duplicateLabel: t(ButtonsI18nKeys.Duplicate),
      addFolderLabel: t(DialFileManagerI18nKeys.FolderPickerAddFolderLabel),
      destinationPanelTexts: getDestinationPanelTexts(t),
      ...getDestinationPanelTitles(t),
      copyDestinationHeading: t(DialFileManagerI18nKeys.CopyDestinationHeading),
      moveDestinationHeading: t(DialFileManagerI18nKeys.MoveDestinationHeading),
      copyDestinationButton: t(ButtonsI18nKeys.Copy),
      moveDestinationButton: t(ButtonsI18nKeys.Move),
      moveSourceDisabledTooltip: t(
        DialFileManagerI18nKeys.MoveSourceDisabledTooltip,
      ),
      movedIntoItselfTooltip: t(DialFileManagerI18nKeys.MovedIntoItselfTooltip),
      copyingLabel: t(DialFileManagerI18nKeys.CopyingLabel),
      movingLabel: t(DialFileManagerI18nKeys.MovingLabel),
      operationLoaderCopyTitle: t(
        DialFileManagerI18nKeys.OperationLoaderCopyTitle,
      ),
      operationLoaderMoveTitle: t(
        DialFileManagerI18nKeys.OperationLoaderMoveTitle,
      ),
      operationLoaderCancelLabel: t(ButtonsI18nKeys.Cancel),
      deleteConfirmTitle: (_names, items) =>
        getFileDeleteConfirmTitle(t, items),
      deleteConfirmBody: (names) => <FileDeleteConfirmContent names={names} />,
      deleteConfirmLabel: t(ButtonsI18nKeys.Delete),
      deleteCancelLabel: t(ButtonsI18nKeys.Cancel),
      deleteCloseLabel: t(ButtonsI18nKeys.Close),
      ...uploadQueueLabels,
      searchPlaceholderByTab,
      searchEmptyStateTitle: t(BasicI18nKeys.NoResults),
      folderEmptyStateTitle: t(DialFileManagerI18nKeys.Empty),
      forbiddenSymbolsTooltip: t(
        DialFileManagerI18nKeys.ForbiddenSymbolsTooltip,
        { notAllowedSymbols: NOT_ALLOWED_SYMBOLS },
      ),
      emptyStateByTab,
      treeHeaderByTab,
      renameValidationMessages,
      conflictResolutionPopupOptions,
      unshareLabel: t(ButtonsI18nKeys.RemoveFromMyList),
      unsharingLabel: t(DialFileManagerI18nKeys.UnsharingLabel),
      removeAccessLabel: t(DialFileManagerI18nKeys.RemoveAccessAction),
      removingAccessLabel: t(DialFileManagerI18nKeys.RemovingAccessLabel),
      infoLabel: t(DialFileManagerI18nKeys.InfoAction),
      previewLabel: t(BasicI18nKeys.Preview),
      metadataHeader: t(DialFileManagerI18nKeys.MetadataHeader),
      metadataNameLabel: t(DialFileManagerI18nKeys.MetadataNameLabel),
      metadataPathLabel: t(DialFileManagerI18nKeys.MetadataPathLabel),
      metadataModifiedDateLabel: t(
        DialFileManagerI18nKeys.MetadataModifiedDateLabel,
      ),
      metadataSizeLabel: t(DialFileManagerI18nKeys.MetadataSizeLabel),
      metadataAuthorLabel: t(DialFileManagerI18nKeys.MetadataAuthorLabel),
      metadataLoadingLabel: t(DialFileManagerI18nKeys.MetadataLoading),
      filesLoadingLabel: t(DialFileManagerI18nKeys.FilesLoading),
      foldersLoadingLabel: t(DialFileManagerI18nKeys.FoldersLoading),
      sort: {
        label: t(ButtonsI18nKeys.Sort),
        fieldLabels: {
          name: t(DialFileManagerI18nKeys.SortName),
          updatedAt: t(DialFileManagerI18nKeys.SortModifiedDate),
          size: t(DialFileManagerI18nKeys.SortSize),
        },
        directionLabels: {
          asc: t(DialFileManagerI18nKeys.SortAscending),
          desc: t(DialFileManagerI18nKeys.SortDescending),
        },
      },
    }),
    [
      t,
      emptyStateByTab,
      treeHeaderByTab,
      renameValidationMessages,
      conflictResolutionPopupOptions,
      uploadQueueLabels,
      searchPlaceholderByTab,
    ],
  );

  /* The shell paints its surface with `--dfms-surface`; the page's card is the
     surface at every width, so the shell goes transparent. */
  const shell = (
    <div className="contents [--dfms-surface:transparent]">
      <DialFileManagerShell
        hookResult={controller}
        labels={labels}
        activeTab={activeTab}
        tabs={tabs}
        onTabChange={handleTabChangeWithReset}
        selectedPaths={selectedPaths}
        onSelectedPathsChange={setSelectedPaths}
        variant={DialFileManagerVariant.Standalone}
        actionProfile={DialFileManagerActionProfile.Full}
        autoSelectUploadedItems={false}
        maxSelectableFileSize={maxAttachmentFileSizeBytes}
        oversizedUploadMessage={oversizedUploadMessage}
        onPreview={onPreview}
        onTableFileClick={onFileClick}
        previewExtensions={previewExtensions}
        treeContainerClassName={TREE_PANEL_CLASS_NAME}
      />
    </div>
  );

  /* The page is framed at every width: a title, then the manager in a raised
     card. A phone repeats the desktop frame with tighter spacing (12px margins
     and 8px card padding instead of 32px and 20px); the side padding sits inside
     the manager so the grid's shadow is not clipped. */
  return (
    <div className="flex size-full min-h-0 flex-col">
      <header className="flex min-h-12 items-center px-3 py-1 desktop:min-h-[72px] desktop:px-8 desktop:py-4">
        <h1 className="dial-h1-text m-0 text-primary">
          {t(DialFileManagerI18nKeys.PageTitle)}
        </h1>
      </header>
      <div className="flex min-h-0 flex-1 flex-col px-3 pb-3 desktop:px-8 desktop:pb-4">
        <div className="flex min-h-0 flex-1 flex-col rounded-xl bg-layer-raised py-2 shadow-sm desktop:p-5">
          {shell}
        </div>
      </div>
      {unshareConfirmation}
    </div>
  );
};

export default memo(DialFileManagerPage);
