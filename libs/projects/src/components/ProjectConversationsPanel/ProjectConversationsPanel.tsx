import { DeleteConfirmationDialog } from '@epam/ai-dial-chat-shared';
import {
  ButtonAppearance,
  ButtonVariant,
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  GhostIconButton,
  Input,
  Popup,
  PopupSize,
  Spinner,
} from '@epam/ai-dial-ui-kit';
import { IconSparkles } from '@tabler/icons-react';
import {
  type FC,
  type KeyboardEvent,
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ProjectConversationListItem } from '../../models/project-conversation-list-props';
import type { ProjectConversationsPanelProps } from '../../models/project-conversations-panel-props';
import { ProjectConversationList } from '../ProjectConversationList/ProjectConversationList';

const ProjectConversationsPanelComponent: FC<
  ProjectConversationsPanelProps
> = ({
  composer,
  outputs,
  hasOutputs = false,
  isEmptyHeadingShown,
  items,
  isLoading = false,
  hasError = false,
  onRetry,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onOpen,
  onRename,
  onGenerateTitle,
  onDelete,
  labels,
  listTypography,
  listColors,
}) => {
  const renameInputId = useId();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [renameRow, setRenameRow] =
    useState<ProjectConversationListItem | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState<string | undefined>();
  const [isRenaming, setIsRenaming] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  /* Bumped when the dialog closes or reopens, so a late answer never fills another dialog. */
  const generationIdRef = useRef(0);
  const [deleteRow, setDeleteRow] =
    useState<ProjectConversationListItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  /* The ⋮ trigger that opened a dialog gets focus back when it closes. */
  const triggerRef = useRef<HTMLElement | null>(null);
  const rememberTrigger = useCallback(() => {
    triggerRef.current = document.activeElement as HTMLElement | null;
  }, []);
  const restoreTriggerFocus = useCallback(() => {
    const trigger = triggerRef.current;
    triggerRef.current = null;
    if (trigger?.isConnected) window.setTimeout(() => trigger.focus(), 0);
  }, []);
  /* A deleted row takes its trigger with it: focus moves to the row now at its place, the one before, or the list. */
  const focusRowAfterDelete = useCallback((index: number) => {
    triggerRef.current = null;
    window.setTimeout(() => {
      const list = listRef.current;
      if (!list) return;
      const rows = list.querySelectorAll<HTMLElement>('li > button');
      const target =
        rows[Math.min(index, rows.length - 1)] ??
        list.querySelector<HTMLElement>('h2, section');
      if (target && !target.matches('button')) target.tabIndex = -1;
      target?.focus();
    }, 0);
  }, []);

  const findItem = useCallback(
    (id: string) => items.find((item) => item.id === id) ?? null,
    [items],
  );

  /* A live refresh can remove the row a dialog was opened for; the dialog closes and focus moves to the list. */
  useEffect(() => {
    const hasRow = (row: ProjectConversationListItem | null) =>
      row != null && items.some((item) => item.id === row.id);
    if (renameRow && !isRenaming && !hasRow(renameRow)) {
      setRenameRow(null);
      focusRowAfterDelete(0);
    }
    if (deleteRow && !isDeleting && !hasRow(deleteRow)) {
      setDeleteRow(null);
      focusRowAfterDelete(0);
    }
  }, [
    deleteRow,
    focusRowAfterDelete,
    isDeleting,
    isRenaming,
    items,
    renameRow,
  ]);

  const handleRenameRequest = useCallback(
    (id: string) => {
      rememberTrigger();
      const item = findItem(id);
      generationIdRef.current += 1;
      setIsGenerating(false);
      setRenameRow(item);
      setRenameValue(item?.title ?? '');
      setRenameError(undefined);
    },
    [findItem, rememberTrigger],
  );
  const handleDeleteRequest = useCallback(
    (id: string) => {
      rememberTrigger();
      setDeleteRow(findItem(id));
    },
    [findItem, rememberTrigger],
  );
  const handleRenameClose = useCallback(() => {
    if (isRenaming) return;
    generationIdRef.current += 1;
    setIsGenerating(false);
    setRenameRow(null);
    restoreTriggerFocus();
  }, [isRenaming, restoreTriggerFocus]);
  const handleDeleteClose = useCallback(() => {
    if (isDeleting) return;
    setDeleteRow(null);
    restoreTriggerFocus();
  }, [isDeleting, restoreTriggerFocus]);

  /* Like the regular chat rename, Save stays off until the name is actually changed. */
  const isRenameUnchanged =
    renameRow != null && renameValue.trim() === renameRow.title.trim();

  const handleRenameSave = useCallback(async () => {
    if (!renameRow || !onRename || isRenaming || isRenameUnchanged) return;
    const newTitle = renameValue.trim();
    if (!newTitle) {
      setRenameError(labels.renameEmptyError);
      return;
    }
    setIsRenaming(true);
    try {
      await onRename(renameRow.id, newTitle);
      setRenameRow(null);
      restoreTriggerFocus();
    } catch {
      /* The host reports the failure; the dialog stays open for another try. */
    } finally {
      setIsRenaming(false);
    }
  }, [
    isRenaming,
    isRenameUnchanged,
    labels.renameEmptyError,
    onRename,
    renameRow,
    renameValue,
    restoreTriggerFocus,
  ]);
  const handleGenerateTitle = useCallback(async () => {
    if (!renameRow || !onGenerateTitle || isGenerating) return;
    const generationId = ++generationIdRef.current;
    setIsGenerating(true);
    setRenameError(undefined);
    try {
      const generated = await onGenerateTitle(renameRow.id);
      if (generationId !== generationIdRef.current) return;
      setRenameValue(generated);
    } catch {
      if (generationId !== generationIdRef.current) return;
      setRenameError(
        labels.renameWithAiError ?? 'Could not generate a name. Try again.',
      );
    } finally {
      if (generationId === generationIdRef.current) setIsGenerating(false);
    }
  }, [isGenerating, labels.renameWithAiError, onGenerateTitle, renameRow]);
  const handleRenameKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
      event.preventDefault();
      void handleRenameSave();
    },
    [handleRenameSave],
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!deleteRow || !onDelete) return;
    const index = items.findIndex((item) => item.id === deleteRow.id);
    setIsDeleting(true);
    try {
      await onDelete(deleteRow.id);
      setDeleteRow(null);
      focusRowAfterDelete(Math.max(index, 0));
    } catch {
      /* The host reports the failure; the dialog stays open for another try. */
    } finally {
      setIsDeleting(false);
    }
  }, [deleteRow, focusRowAfterDelete, items, onDelete]);

  const renameButtons = useMemo(
    () => [
      {
        label: labels.renameCancelLabel ?? 'Cancel',
        variant: ButtonVariant.Primary,
        appearance: ButtonAppearance.Ghost,
        disabled: isRenaming,
        onClick: handleRenameClose,
      },
      {
        label: labels.renameSaveLabel,
        variant: ButtonVariant.Primary,
        disabled: isRenaming || isRenameUnchanged || renameValue.trim() === '',
        onClick: () => {
          void handleRenameSave();
        },
      },
    ],
    [
      handleRenameClose,
      handleRenameSave,
      isRenameUnchanged,
      isRenaming,
      renameValue,
      labels.renameCancelLabel,
      labels.renameSaveLabel,
    ],
  );

  return (
    <>
      {composer}
      {outputs}
      <div ref={listRef} className="contents">
        <ProjectConversationList
          items={items}
          isLoading={isLoading}
          hasError={hasError}
          onRetry={onRetry}
          hasMore={hasMore}
          isLoadingMore={isLoadingMore}
          onLoadMore={onLoadMore}
          isEmptyStateShown={!hasOutputs}
          isEmptyHeadingShown={isEmptyHeadingShown}
          onOpen={onOpen}
          onRename={onRename ? handleRenameRequest : undefined}
          onDelete={onDelete ? handleDeleteRequest : undefined}
          labels={labels.list}
          typography={listTypography}
          colors={listColors}
        />
      </div>
      {renameRow && (
        <Popup
          open
          header={labels.renameTitle}
          size={PopupSize.Sm}
          mainButtons={renameButtons}
          onClose={handleRenameClose}
        >
          <div className="flex items-end gap-2 px-6 py-4">
            <div className="min-w-0 flex-1">
              <Input
                id={renameInputId}
                value={renameValue}
                labelProps={{ label: labels.renameInputLabel }}
                error={renameError}
                disabled={isRenaming}
                onKeyDown={handleRenameKeyDown}
                onChange={(value) => {
                  setRenameValue(value ?? '');
                  setRenameError(undefined);
                }}
              />
            </div>
            {onGenerateTitle && (
              <GhostIconButton
                aria-label={labels.renameWithAiLabel ?? 'Rename with AI'}
                tooltipProps={{
                  tooltip: labels.renameWithAiLabel ?? 'Rename with AI',
                }}
                disabled={isGenerating || isRenaming}
                aria-busy={isGenerating}
                onClick={() => {
                  void handleGenerateTitle();
                }}
                icon={
                  isGenerating ? (
                    <span className="flex" aria-hidden>
                      <Spinner size={DIAL_ICON_SIZE.MD} />
                    </span>
                  ) : (
                    <IconSparkles
                      size={DIAL_ICON_SIZE.MD}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  )
                }
              />
            )}
          </div>
        </Popup>
      )}
      {deleteRow && (
        <DeleteConfirmationDialog
          open
          title={labels.deleteTitle(deleteRow.title)}
          names={[deleteRow.title]}
          message={labels.deleteDescription}
          labels={labels.deleteDialog}
          isLoading={isDeleting}
          onConfirm={() => {
            void handleDeleteConfirm();
          }}
          onClose={handleDeleteClose}
        />
      )}
    </>
  );
};

/** A project's chat column: the host's chat input, the Chats list, and its rename and delete dialogs. */
export const ProjectConversationsPanel = memo(
  ProjectConversationsPanelComponent,
);
