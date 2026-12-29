import type { Attachment, DisplayAttachment } from '@epam/ai-dial-chat-shared';
import { RequestStatus, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  BASE_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  NeutralButton,
  PrimaryButton,
} from '@epam/ai-dial-ui-kit';
import { IconFile } from '@tabler/icons-react';
import {
  ChangeEvent,
  type FC,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { EditMessageInputProps } from '../../models/ConversationInput';
import type { InputHandle } from '../../models/Input';
import { AddAttachmentButton } from '../AddAttachmentButton/AddAttachmentButton';
import { Input } from '../Input/Input';

/* Stable default, so an omitted `initialAttachments` does not re-derive the kept list each render. */
const EMPTY_ATTACHMENTS: DisplayAttachment[] = [];

/** Inline edit-message form: pre-populated textarea, existing attachment tray, and Save/Cancel actions. */
export const EditMessageInput: FC<EditMessageInputProps> = ({
  message,
  messageRevision,
  onChange,
  activeMentions,
  onBackspaceAtCaret,
  caretPositionOverride,
  commandMenu,
  menuOverlays,
  sendOnEnter,
  initialAttachments = EMPTY_ATTACHMENTS,
  onCancel,
  onSave,
  onUploadAttachment,
  cancelLabel = 'Cancel',
  saveLabel = 'Save & Submit',
  ariaLabel,
  removeLabel,
  retryLabel,
  uploadingLabel,
  imageLoadingLabel,
  expandLabel,
  clickLabel,
  attachmentLabels,
  addMenuTitle = 'Add',
  attachLabel = 'Attach file',
  menuTitle = 'Menu',
  menuCloseLabel = 'Close',
  className,
  pendingDropFiles: externalPendingFiles,
  onDropFilesConsumed,
  validateAttachment,
  isAttachmentsEnabled,
  isTextAttachmentsAllowed,
  hideAttachFile = false,
  fileAccept,
  maximumAttachmentsAmount,
  onAttachmentsLimitExceeded,
  onDialFileSystemClick,
  dialFileSystemLabel,
  pendingAttachments,
  onPendingAttachmentsConsumed,
  onAttachmentClick,
  pasteTextThreshold,
  maxMessageLength = 50000,
  onMessageTooLong,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<InputHandle>(null);
  const [pendingDropFiles, setPendingDropFiles] = useState<File[]>([]);

  useEffect(() => {
    if (!externalPendingFiles?.length) return;
    setPendingDropFiles(externalPendingFiles);
    onDropFilesConsumed?.();
  }, [externalPendingFiles, onDropFilesConsumed]);
  const [currentText, setCurrentText] = useState(message ?? '');
  const [currentNewAttachments, setCurrentNewAttachments] = useState<
    Attachment[]
  >([]);
  /* Removals are tracked by id and the kept list is derived, so a host that refreshes `initialAttachments` (a policy change) updates the previews without resetting removals, text or uploads. */
  const [removedIds, setRemovedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const keptAttachments = useMemo(
    () => initialAttachments.filter((a) => !removedIds.has(a.id)),
    [initialAttachments, removedIds],
  );

  const hasBlockedNewAttachments = currentNewAttachments.some(
    (attachment) =>
      attachment.status === RequestStatus.Loading ||
      attachment.status === RequestStatus.Error,
  );
  const canSend =
    (currentText.trim().length > 0 ||
      currentNewAttachments.length > 0 ||
      keptAttachments.length > 0) &&
    !hasBlockedNewAttachments;

  const handleRemovePreExisting = (id: string) => {
    setRemovedIds((prev) => new Set(prev).add(id));
  };

  // Called by Input's Enter-key path and by the external Save button.
  const handleSend = useCallback(
    (text: string, newAttachments: Attachment[]) => {
      onSave(text, keptAttachments, newAttachments);
    },
    [keptAttachments, onSave],
  );

  const handleSaveClick = () => {
    if (!canSend) return;
    if (currentText.length >= maxMessageLength) {
      onMessageTooLong?.(currentText.length, maxMessageLength);
      return;
    }
    handleSend(currentText, currentNewAttachments);
  };

  const handleDropFilesConsumed = useCallback(
    () => setPendingDropFiles([]),
    [],
  );

  const handleChange = useCallback(
    (value: string) => {
      setCurrentText(value);
      onChange?.(value);
    },
    [onChange],
  );

  const handleFileChange = useCallback((e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    e.target.value = '';
    setPendingDropFiles(files);
  }, []);

  const dialFileSystemMenuItem = useMemo(
    () =>
      onDialFileSystemClick
        ? [
            {
              key: 'dial-fs',
              label: dialFileSystemLabel ?? 'DIAL file system',
              icon: (
                <IconFile
                  size={BASE_ICON_SIZE}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              ),
              onClick: onDialFileSystemClick,
            },
          ]
        : [],
    [onDialFileSystemClick, dialFileSystemLabel],
  );

  return (
    <div className={mergeClasses('flex w-full flex-col gap-2', className)}>
      {/* Bordered box — contains kept attachments, new attachments, and the textarea */}
      <Input
        ref={inputRef}
        message={message}
        messageRevision={messageRevision}
        activeMentions={activeMentions}
        onBackspaceAtCaret={onBackspaceAtCaret}
        caretPositionOverride={caretPositionOverride}
        commandMenu={commandMenu}
        ariaLabel={ariaLabel}
        hideActionBar
        sendOnEnter={sendOnEnter}
        pendingDropFiles={pendingDropFiles}
        onDropFilesConsumed={handleDropFilesConsumed}
        onSend={handleSend}
        onUploadAttachment={onUploadAttachment}
        onChange={handleChange}
        onAttachmentsChange={setCurrentNewAttachments}
        removeLabel={removeLabel}
        retryLabel={retryLabel}
        uploadingLabel={uploadingLabel}
        imageLoadingLabel={imageLoadingLabel}
        expandLabel={expandLabel}
        clickLabel={clickLabel}
        attachmentLabels={attachmentLabels}
        className="max-w-full"
        prefixAttachments={keptAttachments}
        onRemovePrefixAttachment={handleRemovePreExisting}
        validateAttachment={validateAttachment}
        isAttachmentsEnabled={isAttachmentsEnabled}
        isTextAttachmentsAllowed={isTextAttachmentsAllowed}
        maximumAttachmentsAmount={maximumAttachmentsAmount}
        onAttachmentsLimitExceeded={onAttachmentsLimitExceeded}
        pendingAttachments={pendingAttachments}
        onPendingAttachmentsConsumed={onPendingAttachmentsConsumed}
        onAttachmentClick={onAttachmentClick}
        pasteTextThreshold={pasteTextThreshold}
        maxMessageLength={maxMessageLength}
        onMessageTooLong={onMessageTooLong}
      />

      {/* Action row — outside the bordered box */}
      <div className="flex items-center justify-between">
        <div className="flex">
          {!hideAttachFile && (
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={fileAccept}
              className="sr-only"
              aria-hidden
              tabIndex={-1}
              onChange={handleFileChange}
            />
          )}
          {/*
           * Rendered whenever there's an attach action or a host-injected
           * overlay (e.g. the Skills add-menu) — `hideAttachFile` hides only
           * the attach-file entry, per `onAttachClick` being conditional
           * below, not the whole button.
           */}
          {(!hideAttachFile || (menuOverlays?.length ?? 0) > 0) && (
            <AddAttachmentButton
              onAttachClick={
                hideAttachFile ? undefined : () => fileInputRef.current?.click()
              }
              attachLabel={attachLabel}
              addMenuTitle={addMenuTitle}
              menuTitle={menuTitle}
              menuCloseLabel={menuCloseLabel}
              extraMenuItems={dialFileSystemMenuItem}
              menuOverlays={menuOverlays}
              getCaretPosition={() => inputRef.current?.getCaretPosition() ?? 0}
            />
          )}
        </div>

        <div className="flex gap-2">
          <NeutralButton label={cancelLabel} onClick={onCancel} />
          <PrimaryButton
            label={saveLabel}
            onClick={handleSaveClick}
            disabled={!canSend}
          />
        </div>
      </div>
    </div>
  );
};
