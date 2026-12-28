import type { ProjectConversationListLabels } from '@epam/ai-dial-projects';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ButtonsI18nKeys,
  ConversationPanelI18nKeys,
  ProjectsI18nKeys,
} from '../../constants/translation-keys';

/**
 * Resolves every string the `ProjectConversationList` lib component renders,
 * memoised on `t` so the lib receives a stable labels object between renders.
 */
export const useProjectConversationListLabels = (
  canEdit = true,
): ProjectConversationListLabels => {
  const { t } = useTranslation();

  return useMemo<ProjectConversationListLabels>(
    () => ({
      title: t(ProjectsI18nKeys.ChatsTitle),
      openLabel: (title, authorName) =>
        authorName
          ? t(ProjectsI18nKeys.ChatsOpenLabel, { title, author: authorName })
          : t(ProjectsI18nKeys.ChatsOpenLabelNoAuthor, { title }),
      moreActionsLabel: (title) =>
        t(ProjectsI18nKeys.ChatsMoreActions, { title }),
      closeLabel: t(ButtonsI18nKeys.Close),
      renameLabel: t(ButtonsI18nKeys.Rename),
      deleteLabel: t(ButtonsI18nKeys.Delete),
      loadingLabel: t(ProjectsI18nKeys.ChatsLoading),
      errorLabel: t(ProjectsI18nKeys.ChatsError),
      retryLabel: t(ButtonsI18nKeys.Retry),
      emptyTitle: t(ProjectsI18nKeys.ChatsEmpty),
      emptyDescription: t(
        canEdit
          ? ProjectsI18nKeys.ChatsEmptyDescription
          : ProjectsI18nKeys.ChatsEmptyReadOnlyDescription,
      ),
      loadMoreLabel: t(ButtonsI18nKeys.SeeMore),
      unreadLabel: t(ConversationPanelI18nKeys.UnreadIndicatorLabel),
    }),
    [canEdit, t],
  );
};
