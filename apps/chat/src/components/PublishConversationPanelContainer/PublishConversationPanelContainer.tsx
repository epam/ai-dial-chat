import {
  mapResourceDependencyDto,
  usePublishDependencies,
} from '@epam/ai-dial-chat-hooks/catalog';
import {
  OrgUnitFolderGuardPurpose,
  toPublishDisabledReason,
} from '@epam/ai-dial-chat-hooks/utils';
import { OrgUnitNamespace } from '@epam/ai-dial-chat-shared';
import {
  PublishHistoryEntry,
  PublishResourceSummary,
  StandalonePublishPanel,
  usePublishFlow,
} from '@epam/ai-dial-publish-panel';
import type { FC, RefObject } from 'react';
import { memo, useCallback, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  ConversationPublishI18nKeys,
  PublishI18nKeys,
  ResourceSavePanelI18nKeys,
} from '../../constants/translation-keys';
import {
  useAppConfig,
  usePublishAccessRulesEnabled,
} from '../../context/AppConfigContext';
import { useOrgUnitFolderGuards } from '../../hooks/publish/useOrgUnitFolderGuards';
import { usePublishDependencyIconResolver } from '../../hooks/publish/usePublishDependencyIconResolver';
import { usePublishErrorNotification } from '../../hooks/publish/usePublishErrorNotification';
import { usePublishFolders } from '../../hooks/publish/usePublishFolders';
import { useOperationNotification } from '../../hooks/useOperationNotification';
import { useUserProfile } from '../../hooks/user-profile/useUserProfile';
import {
  getConversationPublishDependencies,
  publishConversation,
} from '../../server-api/conversation-publish.api';
import { getPublishRules } from '../../server-api/publish-rules.api';
import {
  EntityOperation,
  NotifiableEntity,
} from '../../types/entity-notification';
import {
  getAccessRulesLabels,
  getPublishAuthorLabels,
  getPublishApprovalLabels,
  getPublishDependenciesLabels,
  getPublishFooterProgressLabels,
  getPublishPanelCommonLabels,
  getPublishFolderLabel,
} from '../../utils/publish';

const EMPTY_HISTORY: PublishHistoryEntry[] = [];

/** Props for `PublishConversationPanelContainer`. */
interface Props {
  /** Whether the panel is open (controls the slide-in animation and backdrop). */
  isOpen: boolean;
  /** The conversation's DIAL Core resource path, used as the publish `path`. */
  conversationPath: string;
  /** The conversation's current title, shown in the summary row. */
  conversationTitle: string;
  /** Called when the panel should be dismissed. */
  onClose: () => void;
  /** Conversation-row action trigger that receives focus after dismissal. */
  returnFocusRef?: RefObject<HTMLElement | null>;
  /**
   * Folders this conversation is already published to, fetched once per
   * conversation by the conversation panel and handed down rather than
   * fetched again here, so opening the row menu and then this panel issues
   * one request. Defaults to an empty list.
   */
  history?: PublishHistoryEntry[];
}

/**
 * Wires the shared catalog publish building blocks (`usePublishFlow`,
 * `StandalonePublishPanel`, `usePublishFolders`) to the conversation publish
 * backend endpoints for a single conversation. Unlike catalog publish, there
 * is no version — republishing to a folder that already has this
 * conversation is blocked (see `openspec/changes/archive/2026-07-15-add-conversation-publish/design.md` D2) rather than offered as an
 * update.
 */
const PublishConversationPanelContainer: FC<Props> = ({
  isOpen,
  conversationPath,
  conversationTitle,
  onClose,
  returnFocusRef,
  history = EMPTY_HISTORY,
}) => {
  const { t } = useTranslation();
  const {
    config: { publicationFilterSources },
  } = useAppConfig();
  /* Access rules and org units are mutually exclusive; rules are offered only while org units are off. */
  const arePublishAccessRulesEnabled = usePublishAccessRulesEnabled();
  const accessRulesLabels = useMemo(
    () => (arePublishAccessRulesEnabled ? getAccessRulesLabels(t) : undefined),
    [arePublishAccessRulesEnabled, t],
  );
  const { notifyOperationSuccess } = useOperationNotification();
  const showPublishError = usePublishErrorNotification();
  /* The publish panel pre-fills its author field with this; the lib cannot read the session itself. */
  const { displayName } = useUserProfile();

  const { isDestinationUsable, getDisabledReason, canCreateFolderIn } =
    useOrgUnitFolderGuards({
      purpose: OrgUnitFolderGuardPurpose.Publish,
      namespace: OrgUnitNamespace.Conversations,
      isActive: isOpen,
      shouldRefreshOnOpen: true,
    });

  const {
    folderItems,
    expandedPaths,
    onExpandedPathsChange,
    loadingPaths,
    onCreatePublishFolder,
    rememberPublishFolder,
    hasPublishWriteAccess,
  } = usePublishFolders({ canPublishTo: isDestinationUsable });

  const resource: PublishResourceSummary = { title: conversationTitle };

  const resolveDependencyIcon = usePublishDependencyIconResolver();
  const loadDependencies = useCallback(
    async (path: string) =>
      (await getConversationPublishDependencies(path)).dependencies.map(
        (dependency) =>
          mapResourceDependencyDto(dependency, resolveDependencyIcon),
      ),
    [resolveDependencyIcon],
  );
  const { dependencies, isLoading: isDependenciesLoading } =
    usePublishDependencies({
      isOpen,
      entityId: conversationPath,
      loadDependencies,
    });

  const publishFlow = usePublishFlow<PublishResourceSummary>({
    item: resource,
    history,
    folderItems,
    hasWriteAccess: hasPublishWriteAccess,
    onCreateFolder: onCreatePublishFolder,
    defaultAuthor: displayName,
    onPublish: async (
      _item,
      folderPath,
      author,
      _publishCredentials,
      rules,
    ) => {
      await publishConversation(
        conversationPath,
        folderPath.join('/'),
        author,
        rules,
      );
    },
    onFetchExistingRules: arePublishAccessRulesEnabled
      ? (folderPath) => getPublishRules(folderPath.join('/'))
      : undefined,
    onPublishSuccess: (_item, folderPath) => {
      rememberPublishFolder(folderPath);
      notifyOperationSuccess(
        NotifiableEntity.Conversation,
        EntityOperation.PublishRequested,
        {
          name: conversationTitle,
          folder: getPublishFolderLabel(folderPath, t),
        },
      );
    },
    onPublishError: (_item, _folderPath, error) => showPublishError(error),
  });

  useEffect(() => {
    if (!isOpen) {
      publishFlow.reset();
    }
    // Reset publish-flow-local state only when the panel closes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const handleSubmit = async () => {
    const isSuccess = await publishFlow.handleSubmit();
    if (isSuccess) {
      onClose();
    }
  };

  return (
    <StandalonePublishPanel
      isOpen={isOpen}
      resource={resource}
      dependencies={dependencies}
      isDependenciesLoading={isDependenciesLoading}
      folderItems={publishFlow.folderItems}
      selectedFolderPath={publishFlow.selectedFolderPath}
      onSelectedFolderPathChange={publishFlow.setSelectedFolderPath}
      onCreateFolder={publishFlow.handleCreateFolder}
      getDisabledReason={toPublishDisabledReason(getDisabledReason)}
      canCreateFolderIn={canCreateFolderIn}
      expandedPaths={expandedPaths}
      onExpandedPathsChange={onExpandedPathsChange}
      loadingPaths={loadingPaths}
      hasExistingPublicationInFolder={
        publishFlow.hasExistingPublicationInFolder
      }
      hasWriteAccess={publishFlow.hasWriteAccess}
      isSubmitting={publishFlow.isSubmitting}
      hasSubmitError={publishFlow.hasSubmitError}
      allowReplace={false}
      author={publishFlow.author}
      onAuthorChange={publishFlow.setAuthor}
      rules={publishFlow.rules}
      onRulesChange={
        arePublishAccessRulesEnabled ? publishFlow.setRules : undefined
      }
      ruleSourceOptions={publicationFilterSources}
      isRulesLoading={publishFlow.isRulesLoading}
      hasRulesLoadError={publishFlow.hasRulesLoadError}
      onClose={onClose}
      returnFocusRef={returnFocusRef}
      onSubmit={handleSubmit}
      footerLabels={{
        cancelLabel: t(ButtonsI18nKeys.Cancel),
        publishDefaultLabel: t(ButtonsI18nKeys.Publish),
        ...getPublishFooterProgressLabels(t),
      }}
      panelLabels={{
        replaceWarning: t(ConversationPublishI18nKeys.AlreadyPublishedWarning),
        cancelCreatingFolderLabel: t(ButtonsI18nKeys.Cancel),
        createFolderEmptyNameError: t(
          ConversationPublishI18nKeys.EmptyFolderNameError,
        ),
        createFolderInvalidNameError: t(
          ConversationPublishI18nKeys.InvalidFolderNameError,
        ),
        createFolderDuplicateNameError: t(
          ConversationPublishI18nKeys.DuplicateFolderNameError,
        ),
        createFolderSameAsParentNameError: t(
          ConversationPublishI18nKeys.SameAsParentFolderNameError,
        ),
        submitError: t(PublishI18nKeys.SubmitErrorCallout),
        rootFolderLabel: t(BasicI18nKeys.Organization),
        dependenciesLabels: getPublishDependenciesLabels(
          t,
          PublishI18nKeys.DependenciesEntityConversation,
        ),
        ...getPublishApprovalLabels(
          t,
          PublishI18nKeys.DependenciesEntityConversation,
        ),
        ...getPublishAuthorLabels(t),
        accessRulesLabels,
        ...getPublishPanelCommonLabels(t),
      }}
      labels={{
        title: t(ButtonsI18nKeys.Publish),
        ariaLabel: t(ConversationPublishI18nKeys.PanelAriaLabel),
        closeAriaLabel: t(ButtonsI18nKeys.Close),
        changeFolderTitle: t(ResourceSavePanelI18nKeys.ChangeFolderTitle),
        backAriaLabel: t(ButtonsI18nKeys.Back),
      }}
    />
  );
};

export default memo(PublishConversationPanelContainer);
