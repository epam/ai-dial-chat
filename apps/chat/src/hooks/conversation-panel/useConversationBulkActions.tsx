import type { ConversationListItemDto } from '@epam/ai-dial-chat-api-client';
import {
  isConversationReadonly,
  isTotalDeletionFailure,
  useAsyncConfirmDialog,
} from '@epam/ai-dial-chat-hooks/conversation';
import {
  ConversationSelectionActionVariant,
  type ConversationItem,
  type ConversationSelectionAction,
} from '@epam/ai-dial-conversation-panel';
import { DIAL_ICON_SIZE, DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconFileArrowRight, IconTrashX } from '@tabler/icons-react';
import { useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  ButtonsI18nKeys,
  ConversationExportI18nKeys,
  ConversationPanelI18nKeys,
} from '../../constants/translation-keys';
import { useConversations } from '../../context/ConversationsContext';
import { useNotification } from '../../context/NotificationContext';
import { ROUTES } from '../../types/routes';
import { matchesPanelConversationId } from '../../utils/conversation-id-match';
import { useDeleteConfirmationLabels } from '../useDeleteConfirmationLabels';

/** What the bulk delete dialog was opened for. */
interface PendingBulkDelete {
  /** Context ids of the conversations to delete. */
  ids: string[];
  /** Titles of those conversations, listed in the dialog. */
  titles: string[];
  /** How many selected conversations the action does not apply to and leaves alone. */
  skippedCount: number;
}

interface Params {
  /** Panel id of the open conversation, to leave it when it is deleted. */
  panelActiveConversationId: string | undefined;
  /** Maps a panel id to the context id the API uses. */
  toContextId: (panelId: string) => string | undefined;
  /** Maps a panel id to the list item it was built from. */
  getRawItem: (panelId: string) => ConversationListItemDto | undefined;
  /** Whether the host hides conversation export, which drops the Export action. */
  isConversationExportHidden: boolean;
  /** Starts one export job for the given conversations. */
  exportSelected: (
    conversations: Array<{ id: string; title: string }>,
  ) => Promise<void>;
}

/**
 * Select mode of the conversation panel: whether it is on, the memoized list
 * of bulk actions it offers (Export and Delete) and the bulk delete
 * dialog behind Delete. It lives in the app because everything an action does
 * (the API, the confirmation, toasts, navigation) is host knowledge the panel
 * library must not have; the library only receives the resulting descriptors.
 */
export const useConversationBulkActions = ({
  panelActiveConversationId,
  toContextId,
  getRawItem,
  isConversationExportHidden,
  exportSelected,
}: Params) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { deleteConversations } = useConversations();
  const { showSuccessNotification, showErrorNotification } = useNotification();
  const deleteConfirmationLabels = useDeleteConfirmationLabels();
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  /* Panel ids the section picks when the mode turns on; cleared when it turns off. */
  const [initialSelectedIds, setInitialSelectedIds] = useState<string[]>();
  const {
    pending,
    isPending: isDeletePending,
    isRunning: isDeleting,
    error: deleteError,
    open: openDeleteDialog,
    close: closeDeleteDialog,
    confirm: confirmDeleteDialog,
  } = useAsyncConfirmDialog<PendingBulkDelete>();

  /*
   * Also used as a menu item's click handler, which passes the event: only a
   * string counts as a conversation id.
   */
  const enterSelectionMode = useCallback((id?: string) => {
    setInitialSelectedIds(typeof id === 'string' ? [id] : undefined);
    setIsSelectionMode(true);
  }, []);

  const leaveSelectionMode = useCallback(() => {
    setInitialSelectedIds(undefined);
    setIsSelectionMode(false);
  }, []);

  const handleExport = useCallback(
    (items: ConversationItem[]) => {
      const conversations = items.flatMap(({ id, title }) => {
        const contextId = toContextId(id);
        return contextId == null ? [] : [{ id: contextId, title }];
      });
      void exportSelected(conversations);
      /* The queue is the progress record; staying in the mode would invite a second export. */
      leaveSelectionMode();
    },
    [exportSelected, toContextId, leaveSelectionMode],
  );

  /* The same rule that decides whether a row's own menu offers Delete. */
  const canDelete = useCallback(
    (item: ConversationItem) => {
      const raw = getRawItem(item.id);
      return raw != null && !isConversationReadonly(raw);
    },
    [getRawItem],
  );

  const handleDelete = useCallback(
    (applicable: ConversationItem[], selected: ConversationItem[]) => {
      const ids = applicable.flatMap(({ id }) => toContextId(id) ?? []);
      openDeleteDialog({
        ids,
        titles: applicable.map(({ title }) => title),
        skippedCount: selected.length - applicable.length,
      });
    },
    [openDeleteDialog, toContextId],
  );

  const selectionActions = useMemo<ConversationSelectionAction[]>(() => {
    const iconProps = {
      size: DIAL_ICON_SIZE.MD,
      stroke: DIAL_KIT_ICON_STROKE,
      'aria-hidden': true,
    } as const;
    const exportAction: ConversationSelectionAction = {
      key: 'export',
      label: t(ConversationExportI18nKeys.ExportLabel),
      icon: <IconFileArrowRight {...iconProps} />,
      onAction: handleExport,
    };
    const deleteAction: ConversationSelectionAction = {
      key: 'delete',
      label: t(ButtonsI18nKeys.Delete),
      icon: <IconTrashX {...iconProps} />,
      variant: ConversationSelectionActionVariant.Danger,
      isApplicable: canDelete,
      onAction: handleDelete,
    };
    return [
      ...(isConversationExportHidden ? [] : [exportAction]),
      deleteAction,
    ];
  }, [isConversationExportHidden, handleExport, canDelete, handleDelete, t]);

  const handleSelectionModeChange = useCallback(
    (isOn: boolean, ids?: string[]) => {
      if (!isOn) {
        leaveSelectionMode();
        return;
      }
      setInitialSelectedIds(ids);
      setIsSelectionMode(true);
    },
    [leaveSelectionMode],
  );

  const handleConfirmDelete = useCallback(async () => {
    await confirmDeleteDialog(
      async ({ ids }) => {
        const result = await deleteConversations(ids);
        if (isTotalDeletionFailure(result)) {
          throw new Error();
        }

        const failedIds = new Set(result.failed.map(({ id }) => id));
        const isOpenConversationGone =
          panelActiveConversationId != null &&
          ids.some(
            (id) =>
              !failedIds.has(id) &&
              matchesPanelConversationId(id, panelActiveConversationId),
          );
        if (isOpenConversationGone) {
          navigate(ROUTES.Root);
        }

        /* A partial failure reports only the error; the failed rows stay selected for another try. */
        if (result.failed.length > 0) {
          showErrorNotification({
            message: t(ConversationPanelI18nKeys.SelectionDeletePartialError, {
              count: result.failed.length,
            }),
          });
          return;
        }

        showSuccessNotification({
          title: t(ConversationPanelI18nKeys.SelectionDeleteSuccessTitle),
          message: t(ConversationPanelI18nKeys.SelectionDeleteSuccess, {
            count: result.deleted + result.alreadyAbsent,
          }),
        });
        leaveSelectionMode();
      },
      () => t(ConversationPanelI18nKeys.SelectionDeleteError),
    );
  }, [
    confirmDeleteDialog,
    deleteConversations,
    panelActiveConversationId,
    navigate,
    showErrorNotification,
    showSuccessNotification,
    leaveSelectionMode,
    t,
  ]);

  const handleCloseDelete = useCallback(() => {
    if (isDeleting) return;
    closeDeleteDialog();
  }, [isDeleting, closeDeleteDialog]);

  const deleteCount = pending?.ids.length ?? 0;
  const skippedCount = pending?.skippedCount ?? 0;

  return {
    isSelectionMode,
    initialSelectedIds,
    enterSelectionMode,
    handleSelectionModeChange,
    selectionActions,
    bulkDelete: {
      isOpen: isDeletePending,
      isRunning: isDeleting,
      error: deleteError,
      title: t(ConversationPanelI18nKeys.SelectionDeleteConfirmTitle, {
        count: deleteCount,
      }),
      message: t(ConversationPanelI18nKeys.SelectionDeleteConfirmDescription),
      names: pending?.titles ?? [],
      consequences:
        skippedCount > 0
          ? [
              t(ConversationPanelI18nKeys.SelectionDeleteSkipped, {
                count: skippedCount,
              }),
            ]
          : [],
      labels: deleteConfirmationLabels,
      onConfirm: handleConfirmDelete,
      onClose: handleCloseDelete,
    },
  };
};
