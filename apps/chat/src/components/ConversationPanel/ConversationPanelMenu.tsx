import {
  isTotalDeletionFailure,
  useAsyncConfirmDialog,
} from '@epam/ai-dial-chat-hooks/conversation';
import { ConfirmationDialog, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  ConfirmationPopupVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  Dropdown,
  ElementSize,
  ErrorMessageNotification,
  GhostIconButton,
  type DropdownItem,
} from '@epam/ai-dial-ui-kit';
import {
  IconDotsVertical,
  IconFileArrowLeft,
  IconFileArrowRight,
  IconListCheck,
  IconTrashX,
} from '@tabler/icons-react';
import { memo, useCallback, useMemo, useState, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import {
  BasicI18nKeys,
  ButtonsI18nKeys,
  ConversationExportI18nKeys,
  ConversationImportI18nKeys,
  ConversationPanelI18nKeys,
} from '../../constants/translation-keys';
import { useConversations } from '../../context/ConversationsContext';
import { useNotification } from '../../context/NotificationContext';
import { ROUTES } from '../../types/routes';

interface PanelMenuTriggerProps {
  items: DropdownItem[];
  label: string;
}

const PanelMenuTrigger: FC<PanelMenuTriggerProps> = ({ items, label }) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Dropdown items={items} placement="bottom-end" onOpenChange={setIsOpen}>
      <GhostIconButton
        aria-label={label}
        size={ElementSize.Small}
        icon={
          <IconDotsVertical
            size={DIAL_ICON_SIZE.SM}
            className={isOpen ? 'text-accent' : 'text-secondary'}
            stroke={DIAL_KIT_ICON_STROKE}
          />
        }
        className={mergeClasses(
          'size-6! min-h-0! min-w-0! p-1!',
          isOpen && 'bg-control-accent-alpha-hover',
        )}
      />
    </Dropdown>
  );
};

interface Props {
  activeConversationId?: string;
  /** Omit to hide the "Select" entry that turns on select mode. */
  onSelect?: () => void;
  /** Disables the "Select" entry, e.g. while the list loads or has nothing to pick. */
  isSelectDisabled?: boolean;
  /** Omit to hide the "Export all" entry. */
  onExportAll?: () => void;
  /** Omit to hide the "Import" entry. */
  onImport?: () => void;
}

const ConversationPanelMenu: FC<Props> = ({
  activeConversationId,
  onSelect,
  isSelectDisabled = false,
  onExportAll,
  onImport,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { deleteAllConversations } = useConversations();
  const { showSuccessNotification, showErrorNotification } = useNotification();
  const {
    isPending: isDeletePending,
    isRunning: isDeleting,
    error: deleteError,
    open: openDeleteDialog,
    close: closeDeleteDialog,
    confirm: confirmDeleteDialog,
  } = useAsyncConfirmDialog<true>();

  const menuItems: DropdownItem[] = useMemo(
    () => [
      ...(onSelect
        ? [
            {
              key: 'select',
              label: t(ButtonsI18nKeys.Select),
              icon: (
                <IconListCheck
                  size={DIAL_ICON_SIZE.MD}
                  className="text-secondary"
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              ),
              disabled: isSelectDisabled,
              onClick: onSelect,
            },
          ]
        : []),
      ...(onExportAll
        ? [
            {
              key: 'export-all',
              label: t(ConversationExportI18nKeys.ExportAllLabel),
              icon: (
                <IconFileArrowRight
                  size={DIAL_ICON_SIZE.MD}
                  className="text-secondary"
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              ),
              onClick: onExportAll,
            },
          ]
        : []),
      ...(onImport
        ? [
            {
              key: 'import',
              label: t(ConversationImportI18nKeys.ImportLabel),
              icon: (
                <IconFileArrowLeft
                  size={DIAL_ICON_SIZE.MD}
                  className="text-secondary"
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              ),
              onClick: onImport,
            },
          ]
        : []),
      {
        key: 'delete-all',
        label: t(ConversationPanelI18nKeys.DeleteAllChatsLabel),
        icon: (
          <IconTrashX
            size={DIAL_ICON_SIZE.MD}
            className="text-error"
            stroke={DIAL_KIT_ICON_STROKE}
          />
        ),
        onClick: () => openDeleteDialog(true),
        className: 'text-error',
      },
    ],
    [openDeleteDialog, onSelect, isSelectDisabled, onExportAll, onImport, t],
  );

  const handleConfirm = useCallback(async () => {
    await confirmDeleteDialog(
      async () => {
        const deletionResult = await deleteAllConversations();
        if (isTotalDeletionFailure(deletionResult)) {
          throw new Error();
        }

        if (activeConversationId) {
          navigate(ROUTES.Root);
        }

        /* A partial failure reports only the error; "All conversations
         * deleted" would contradict it. */
        if (deletionResult.failed.length > 0) {
          showErrorNotification({
            message: t(ConversationPanelI18nKeys.DeleteAllPartialError),
          });
          return;
        }

        showSuccessNotification({
          title: t(ConversationPanelI18nKeys.DeleteAllSuccessTitle),
          message: t(ConversationPanelI18nKeys.DeleteAllSuccess),
        });
      },
      () => t(ConversationPanelI18nKeys.DeleteAllError),
    );
  }, [
    confirmDeleteDialog,
    activeConversationId,
    deleteAllConversations,
    showErrorNotification,
    navigate,
    showSuccessNotification,
    t,
  ]);

  const handleCancel = useCallback(() => {
    if (isDeleting) return;
    closeDeleteDialog();
  }, [isDeleting, closeDeleteDialog]);

  return (
    <>
      <PanelMenuTrigger
        items={menuItems}
        label={t(ConversationPanelI18nKeys.PanelActionsLabel)}
      />
      <ConfirmationDialog
        open={isDeletePending}
        title={t(ConversationPanelI18nKeys.DeleteAllConfirmTitle)}
        variant={ConfirmationPopupVariant.Danger}
        message={t(ConversationPanelI18nKeys.DeleteAllConfirmDescription)}
        confirmLabel={t(ButtonsI18nKeys.DeleteAll)}
        cancelLabel={t(ButtonsI18nKeys.Cancel)}
        isLoading={isDeleting}
        loadingStatusLabel={t(BasicI18nKeys.DeletingStatus)}
        onConfirm={handleConfirm}
        onClose={handleCancel}
      >
        {deleteError && <ErrorMessageNotification message={deleteError} />}
      </ConfirmationDialog>
    </>
  );
};

export default memo(ConversationPanelMenu);
