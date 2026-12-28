import type { AttachmentTrayStyles } from '@epam/ai-dial-attachment-input';
import type {
  Attachment,
  AttachmentErrorReason,
  DeploymentItem,
  DisplayAttachment,
  ToolMenuItem,
  UploadedAttachmentResult,
} from '@epam/ai-dial-chat-shared';
import type { ReactNode } from 'react';
import type {
  ActionRowLayout,
  ChatSettingsConfig,
  CommandMenuConfig,
  HighlightedTextRange,
  InputAttachmentLabels,
  InputColors,
  InputTypography,
  MenuOverlayConfig,
  ModelMenuStyles,
  ModelSelectorLabels,
  SendOnEnter,
  TextInsertion,
  ToolsChipLabels,
} from './Input';
import type { TranscribeAudio } from './Voice';

/** CSS custom-property overrides for the `ConversationInput` component. */
export interface ConversationInputColors {
  /** Welcome heading text color. */
  welcomeText?: string;
  /** Description text color, shown below the welcome heading. */
  descriptionText?: string;
  /** Color overrides forwarded to the inner `Input` component. */
  input?: InputColors;
}

/** Typography overrides for the `ConversationInput` component. */
export interface ConversationInputTypography {
  /** Tailwind (or custom) class applied to the welcome heading. Defaults to `'dial-display2-text'`. */
  welcomeClassName?: string;
  /** Tailwind (or custom) class applied to the description text. Defaults to `'dial-body-paragraph-text'`. */
  descriptionClassName?: string;
  /** Typography overrides forwarded to the inner `Input` component. */
  input?: InputTypography;
}

/** Combined color and typography overrides for the `ConversationInput` component. */
export interface ConversationInputStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: ConversationInputColors;
  /** Typography overrides for the welcome heading and input. */
  typography?: ConversationInputTypography;
  /**
   * Style overrides for the composer's attachment tray. Its `card` slot
   * carries `AttachmentCardStyles` through to every tile, which is how a host
   * sizes a tile or restyles its meta line without a descendant selector on
   * `ATTACHMENT_INPUT_CLASS`.
   */
  attachmentTray?: AttachmentTrayStyles;
  /**
   * Styling hooks for the model menu in both presentations — the desktop
   * dropdown and the mobile sheet — so a host restyles its panel, search row
   * and selected row without a descendant selector on
   * `CONVERSATION_INPUT_CLASS.modelMenu*`.
   */
  modelMenu?: ModelMenuStyles;
}

/** Props accepted by the `EditMessageInput` component. */
export interface EditMessageInputProps {
  /** Initial message text pre-populated in the textarea. */
  message?: string;
  /**
   * Optional token that forces the textarea to resync from `message`, even
   * when `message` itself is the same string as before (e.g. the host
   * spliced a mention into its own copy of the draft at a known position and
   * needs the textarea to adopt it). Forwarded to the inner `Input`.
   */
  messageRevision?: number;
  /**
   * Called with the textarea's current value on every change (typing,
   * deleting, pasting, undo/redo) — not only on save. A host tracking live
   * state derived from the draft (e.g. skill-mention anchors that must
   * reconcile as the user edits around them) wires this; omit it to ignore
   * keystrokes between saves.
   */
  onChange?: (message: string) => void;
  /**
   * Ranges of `message` rendered as highlighted runs (e.g. a restored skill
   * mention). Forwarded to the inner `Input`.
   */
  activeMentions?: HighlightedTextRange[];
  /**
   * Called on Backspace with the caret collapsed at some position, to ask
   * whether a tracked range ends exactly there — see `Input`'s prop of the
   * same name. Forwarded to the inner `Input`.
   */
  onBackspaceAtCaret?: (
    caretPosition: number,
  ) => HighlightedTextRange | undefined;
  /**
   * One-shot caret placement applied whenever the internal message resyncs
   * from a new `message` value (e.g. right after inserting a mention).
   * Forwarded to the inner `Input`.
   */
  caretPositionOverride?: number;
  /**
   * Host-injected slash-command menu, forwarded to the inner `Input` — see
   * `Input`'s prop of the same name. Absent disables the mechanism during
   * edit.
   */
  commandMenu?: CommandMenuConfig;
  /**
   * Host-injected overlay entries for the `+` menu. `EditMessageInput` hides
   * the inner `Input`'s own footer (`hideActionBar`) and renders its own
   * external `AddAttachmentButton` instead, so these entries are forwarded to
   * that button, not to `Input`. Absent renders no add-menu overlay entries
   * during edit.
   */
  menuOverlays?: MenuOverlayConfig[];
  /**
   * Controls which key combination submits the edited message. Forwarded to
   * the inner `Input`.
   * - `SendOnEnter.Enter` (default): Enter submits; Shift+Enter inserts a newline.
   * - `SendOnEnter.MetaEnter`: ⌘+Enter (macOS) / Ctrl+Enter (Windows/Linux) submits; bare Enter inserts a newline.
   */
  sendOnEnter?: SendOnEnter;
  /** Pre-existing attachments from the original message, shown in the attachment tray. */
  initialAttachments?: DisplayAttachment[];
  /** Called when the user clicks the Cancel button. */
  onCancel: () => void;
  /** Called when the user clicks Save & Submit. */
  onSave: (
    message: string,
    keptAttachments: DisplayAttachment[],
    newAttachments: Attachment[],
  ) => void;
  /** Called immediately after a new attachment is added. Returns the uploaded attachment URL and stored name. */
  onUploadAttachment?: (
    attachment: Attachment,
  ) => Promise<UploadedAttachmentResult>;
  /** Label for the Cancel button. Defaults to `'Cancel'`. */
  cancelLabel?: string;
  /** Label for the Save & Submit button. Defaults to `'Save & Submit'`. */
  saveLabel?: string;
  /** `aria-label` applied to the textarea. */
  ariaLabel?: string;
  /** Accessible label for each attachment card's remove button. */
  removeLabel?: string;
  /** Accessible label for each attachment card's retry button (error state only). */
  retryLabel?: string;
  /** Accessible label for each attachment card's in-progress upload progress bar. Defaults to `'Uploading'`. */
  uploadingLabel?: string;
  /** Announced once an image attachment card's preview skeleton is drawn. Defaults to `'Loading image'`. */
  imageLoadingLabel?: string;
  /** Accessible name of each pasted-text attachment card, which expands its text back into the composer when activated. Defaults to `'Expand pasted text'`. */
  expandLabel?: string;
  /** Accessible name of each non-pasted attachment card when `onAttachmentClick` makes it interactive. Name it after what the host handler does (e.g. opening the attachment in a canvas). When omitted, the card default applies (`'Open attachment'` on image tiles, `'Download attachment'` on file and link tiles). Pasted-text cards keep `expandLabel`. */
  clickLabel?: string;
  /**
   * Every other text of the attachment tray and of pasted content: the tray
   * region name, the type names (`promptLabel`, `pastedLabel`, `imageLabel`),
   * `openInNewTabLabel`, the error titles a failed card announces
   * (`genericErrorLabel`, `errorReasonLabels`) and the file names given to a
   * pasted screenshot or long text (`screenshotName`, `pastedTextName`). The six
   * texts that have their own prop above are not part of it, so each text has
   * one owner.
   */
  attachmentLabels?: InputAttachmentLabels;
  /** Accessible label for the add-menu trigger button. */
  addMenuTitle?: string;
  /** Label for the attach-file menu item. */
  attachLabel?: string;
  /** Heading text shown in the mobile bottom-sheet add-menu. Defaults to `'Menu'`. */
  menuTitle?: string;
  /** Accessible label for the bottom-sheet close button. Defaults to `'Close'`. */
  menuCloseLabel?: string;
  /** Extra class name(s) merged onto the root wrapper element. */
  className?: string;
  /** Files supplied by a page-level drag-and-drop handler to be added as attachments. */
  pendingDropFiles?: File[];
  /** Called after the files have been consumed, signalling the parent to clear its state. */
  onDropFilesConsumed?: () => void;
  /**
   * Called synchronously for each attachment after it is added, before upload begins.
   * Return an `AttachmentErrorReason` to reject the attachment (it enters error state
   * and `onUploadAttachment` is NOT called). Return `undefined` to allow normal upload.
   */
  validateAttachment?: (
    attachment: Attachment,
  ) => AttachmentErrorReason | undefined;
  /**
   * When `false`, long pasted plain text is inserted inline instead of being
   * converted to a text attachment. Set to `false` when the selected model
   * does not support attachments. Forwarded to the inner `Input`.
   */
  isAttachmentsEnabled?: boolean;
  /**
   * When `false`, long pasted plain text is inserted inline instead of being
   * converted to a text attachment even while `isAttachmentsEnabled` is `true`.
   * The host resolves it from the selected model's allowed attachment MIME
   * types: `true` when they accept `text/plain` (a `text/plain` entry, the
   * `text/*` wildcard, or an all-types wildcard), `false` for models that
   * accept only other kinds of attachments (e.g. images only). Forwarded to
   * the inner `Input`. Defaults to `true`.
   */
  isTextAttachmentsAllowed?: boolean;
  /** Maximum total kept-plus-new attachments; unlimited when `undefined`, `0`, or non-finite. */
  maximumAttachmentsAmount?: number;
  /** Called when adding a batch would exceed `maximumAttachmentsAmount`. */
  onAttachmentsLimitExceeded?: (count: number, limit: number) => void;
  /** When `true`, the "Attach file" button is hidden. */
  hideAttachFile?: boolean;
  /**
   * Value applied verbatim as the `accept` attribute on the native device
   * file picker (`<input type="file">`), hinting the OS dialog to grey out or
   * hide unsupported file types. Resolved by the host from the selected
   * model's supported attachment types. When absent, every file type is
   * selectable.
   */
  fileAccept?: string;
  /** Called when user selects "DIAL file system" from the attach menu. When absent, the menu item is not rendered. */
  onDialFileSystemClick?: () => void;
  /** Label for the "DIAL file system" menu item. Defaults to `'DIAL file system'`. */
  dialFileSystemLabel?: string;
  /** Already-uploaded attachments supplied by the host and awaiting insertion into the local tray. */
  pendingAttachments?: Attachment[];
  /** Called after `pendingAttachments` have been inserted into the local tray. */
  onPendingAttachmentsConsumed?: () => void;
  /**
   * Called when the user clicks or keyboard-activates an attachment card in the tray.
   * Covers both newly-added and pre-existing (kept) attachments.
   * When absent the cards are not rendered as interactive.
   */
  onAttachmentClick?: (attachment: DisplayAttachment) => void;
  /** Character count above which pasted plain-text is converted to a text attachment. Defaults to `4000`. */
  pasteTextThreshold?: number;
  /**
   * Maximum character count for the message text. Sending text at or above this
   * length triggers `onMessageTooLong` instead of being accepted, on every model.
   * Pasting text that long additionally triggers it when the paste-to-attachment
   * conversion is disabled (`isAttachmentsEnabled` or `isTextAttachmentsAllowed`
   * is `false`). Separate from `pasteTextThreshold`, which only decides when a
   * paste becomes an attachment. Defaults to `50000`.
   */
  maxMessageLength?: number;
  /**
   * Called when the user sends text whose length is ≥ `maxMessageLength`, and when
   * they paste text that long while the paste-to-attachment conversion is disabled
   * (`isAttachmentsEnabled` or `isTextAttachmentsAllowed` is `false`). A blocked
   * send leaves the textarea's content in place; a paste is still inserted inline.
   * The host is responsible for surfacing the error to the user.
   */
  onMessageTooLong?: (length: number, max: number) => void;
}

/** Props accepted by the `ConversationInput` component. */
export interface ConversationInputProps {
  /** Changing this token requests textarea focus without altering its value or caret. */
  focusRequestId?: number;
  /** Placeholder text shown inside the textarea when empty. */
  placeholder?: string;
  /**
   * How the action row arranges the textarea and the controls around it.
   * Defaults to `ActionRowLayout.Stacked`. `ActionRowLayout.Inline` applies
   * from the desktop breakpoint (1280px) up, unless
   * `isInlineActionRowAllowedBelowDesktop` opts the narrower widths in.
   */
  actionRowLayout?: ActionRowLayout;
  /**
   * When `true`, `ActionRowLayout.Inline` also applies below the desktop
   * breakpoint (1280px). Set it when the embedded composer is wide enough
   * there — a phone-width one is not. Affects the action row alone: the add
   * menu and model picker keep their bottom-sheet presentation. Defaults to
   * `false`.
   */
  isInlineActionRowAllowedBelowDesktop?: boolean;
  /**
   * Lets a phone-width composer show the full row of per-tool chips instead of
   * the single "Tools: N" summary chip, and leaves the `+` menu without its Tools entry. For an embed that is narrow but not a
   * phone, such as a chat overlay in a desktop page. Defaults to `false`.
   */
  isToolChipRowAllowedOnPhone?: boolean;
  /**
   * Message value. Sets the initial textarea content on mount and syncs the
   * textarea whenever the value changes.
   */
  message?: string;
  /**
   * Optional token that forces the textarea to resync from `message`, even
   * when `message` itself is the same string as before.
   */
  messageRevision?: number;
  /**
   * Called with the textarea's current value on every change (typing,
   * deleting, pasting, undo/redo) — not only on send. A host tracking live
   * state derived from the draft (e.g. skill-mention anchors that must
   * reconcile as the user edits around them) wires this; omit it to ignore
   * keystrokes between sends, as before this prop existed.
   */
  onChange?: (message: string) => void;
  /**
   * Text inserted at the caret each time its `revision` changes, leaving the
   * surrounding draft intact. Unlike `message`, this never replaces what the
   * user has written, and it is made through the browser's editing pipeline so
   * the native undo shortcut reverts it.
   */
  textInsertion?: TextInsertion;
  /** Optional welcome heading rendered above the input. */
  welcomeText?: string;
  /** Optional description text rendered below the welcome heading. Ignored when `welcomeText` is absent. */
  descriptionText?: string;
  /** Slot rendered between the welcome heading and the input, e.g. conversation starters. */
  belowWelcomeSlot?: ReactNode;
  /** Slot rendered directly above the input within the composer's width, e.g. a host notice. The host owns its spacing. Omitted or `null` leaves the layout unchanged. */
  aboveInputSlot?: ReactNode;
  /** Called when the user submits a message (Enter or send button). Receives the current local attachments as the second argument. */
  onSend?: (message: string, attachments: Attachment[]) => void;
  /** Called immediately after an attachment is added. Returns the uploaded attachment URL and stored name. */
  onUploadAttachment?: (
    attachment: Attachment,
  ) => Promise<UploadedAttachmentResult>;
  /** Called when the user clicks the stop button during streaming. */
  onStop?: () => void;
  /** When `true`, shows a stop button instead of the send button and blocks Enter. */
  isStreaming?: boolean;
  /** Called whenever the attachment list changes. */
  onAttachmentsChange?: (attachments: Attachment[]) => void;
  /** Color and typography overrides applied as CSS custom properties. */
  styles?: ConversationInputStyles;
  /** Extra class name(s) merged onto the root wrapper element. */
  className?: string;
  /** Files supplied by a page-level drag-and-drop handler to be added as attachments. */
  pendingDropFiles?: File[];
  /** Called after the inner `Input` has consumed `pendingDropFiles`, signalling the parent to clear its state. */
  onDropFilesConsumed?: () => void;
  /** Already-uploaded attachments supplied by the host and awaiting insertion into the local tray. */
  pendingAttachments?: Attachment[];
  /** Called after `pendingAttachments` have been inserted into the local tray. */
  onPendingAttachmentsConsumed?: () => void;
  /** Character count above which a pasted plain-text string is converted to an attachment rather than inserted inline. Defaults to `4000`. Pass `Infinity` to disable. */
  pasteTextThreshold?: number;
  /**
   * Maximum character count for the message text. Sending text at or above this
   * length triggers `onMessageTooLong` instead of being accepted, on every model.
   * Pasting text that long additionally triggers it when the paste-to-attachment
   * conversion is disabled (`isAttachmentsEnabled` or `isTextAttachmentsAllowed`
   * is `false`). Separate from `pasteTextThreshold`, which only decides when a
   * paste becomes an attachment. Defaults to `50000`.
   */
  maxMessageLength?: number;
  /**
   * List of deployment items to populate the model selector menu. When `undefined`, the selector is not rendered.
   * `iconUrl` on each item must already be a fully resolved URL usable in `<img src>`.
   */
  deployments?: DeploymentItem[];
  /** ID of the currently selected deployment. When `null` or `undefined` and `deployments` is defined, the send button is disabled. */
  selectedDeploymentId?: string | null;
  /** Called when the user selects a different deployment from the dropdown. Receives the selected item's `id`. */
  onDeploymentChange?: (id: string) => void;
  /** Called with a deployment id and a picked model id when the user chooses one from a multi-model deployment row's "Use with" submenu, in the built-in dropdown (no `modelPickerOverlay`). */
  onOrchestratorModelChange?: (deploymentId: string, modelId: string) => void;
  /** Labels shown inside the model selector dropdown for the trigger and various loading states. */
  modelSelectorLabels?: ModelSelectorLabels;
  /** Accessible label for the send button. */
  sendLabel?: string;
  /** Tooltip shown on hover over the send button. */
  sendTooltip?: string;
  /** Tooltip for an empty composer (no text, attachments, or inline-start slot). Defaults to sendTooltip. */
  emptyMessageTooltip?: string;
  /** Accessible label for the stop button. */
  stopLabel?: string;
  /** Accessible label for each attachment card's remove button. Defaults to `'Remove attachment'`. */
  removeLabel?: string;
  /** Accessible label for each attachment card's retry button (error state only). Defaults to `'Retry upload'`. */
  retryLabel?: string;
  /** Accessible label for each attachment card's in-progress upload progress bar. Defaults to `'Uploading'`. */
  uploadingLabel?: string;
  /** Announced once an image attachment card's preview skeleton is drawn. Defaults to `'Loading image'`. */
  imageLoadingLabel?: string;
  /** Accessible name of each pasted-text attachment card, which expands its text back into the composer when activated. Defaults to `'Expand pasted text'`. */
  expandLabel?: string;
  /** Accessible name of each non-pasted attachment card when `onAttachmentClick` makes it interactive. Name it after what the host handler does (e.g. opening the attachment in a canvas). When omitted, the card default applies (`'Open attachment'` on image tiles, `'Download attachment'` on file and link tiles). Pasted-text cards keep `expandLabel`. */
  clickLabel?: string;
  /**
   * Every other text of the attachment tray and of pasted content: the tray
   * region name, the type names (`promptLabel`, `pastedLabel`, `imageLabel`),
   * `openInNewTabLabel`, the error titles a failed card announces
   * (`genericErrorLabel`, `errorReasonLabels`) and the file names given to a
   * pasted screenshot or long text (`screenshotName`, `pastedTextName`). The six
   * texts that have their own prop above are not part of it, so each text has
   * one owner.
   */
  attachmentLabels?: InputAttachmentLabels;
  /**
   * When `true`, blocks typing, the attach menu, dictation, Enter-to-send,
   * and dropped files (`pendingDropFiles` are consumed and discarded, never
   * added to the tray). The send button still submits a message that is
   * already populated (e.g. by a starter). Starter/action buttons and the
   * model selector remain usable. Defaults to `false`.
   */
  isInputDisabled?: boolean;
  /**
   * When `true`, the model selector renders in a disabled, non-interactive
   * state (dimmed, does not open) while still showing the current model.
   * Independent of `isInputDisabled`, which disables the rest of the
   * composer — typing and sending remain usable.
   */
  isModelSelectorDisabled?: boolean;
  /**
   * When `true`, disables the send action without removing or dimming the
   * send button itself. Independent of `isInputDisabled`. Defaults to `false`.
   */
  isSendDisabled?: boolean;
  /**
   * Extra class name(s) merged onto the inner `Input` wrapper element (the
   * bordered container around the textarea/model-selector/send-button row),
   * distinct from `className` which styles this component's own outer root.
   */
  inputClassName?: string;
  /**
   * When `true`, the mic button is rendered and voice recording is enabled.
   * The host app derives this from its recording/recognition capabilities.
   * When `false` or absent, the dictation button is hidden.
   */
  isAudioMessageSupported?: boolean;
  /** Enables Record voice in the add menu when attachments are enabled. Defaults to isAudioMessageSupported. */
  isVoiceRecordingSupported?: boolean;
  /** Label for the audio attachment recording menu item. Defaults to 'Record voice'. */
  recordVoiceLabel?: string;
  /** Host-owned recognition. When supplied, the microphone button inserts draft text; Record voice always attaches audio. */
  onTranscribeAudio?: TranscribeAudio;
  /** Status announced while recognizing speech. Defaults to 'Transcribing audio…'. */
  transcribingLabel?: string;
  /** Fallback recording/recognition error. Defaults to 'Voice input failed'. */
  voiceErrorLabel?: string;
  /** Accessible label for the mic button. Defaults to `'Dictate'`. */
  micLabel?: string;
  /** Accessible label for the stop-recording button inside the voice bar. Defaults to `'Stop recording'`. */
  stopRecordingLabel?: string;
  /** Accessible label for the discard / X button inside the voice bar. Defaults to `'Discard recording'`. */
  discardRecordingLabel?: string;
  /**
   * Controls which key combination submits the message.
   * - `SendOnEnter.Enter` (default): Enter submits; Shift+Enter inserts a newline.
   * - `SendOnEnter.MetaEnter`: ⌘+Enter (macOS) / Ctrl+Enter (Windows/Linux) submits; bare Enter inserts a newline.
   */
  sendOnEnter?: SendOnEnter;
  /**
   * When provided, a "Chat settings" item is added to the `+` menu.
   * Clicking it opens a modal with fields gated by `features`.
   */
  chatSettings?: ChatSettingsConfig;
  /** When `true`, focuses the textarea on mount. Defaults to `false`. */
  autoFocus?: boolean;
  /**
   * Ordered list of previously sent message strings for the current
   * conversation (oldest first, most-recent last). When provided, pressing
   * Up in the textarea recalls the previous entry; pressing Down returns
   * toward the current draft. Omit or pass an empty array to disable
   * keyboard history navigation.
   */
  messageHistory?: readonly string[];
  /** Called when user selects "DIAL file system" from the attach menu. When absent, the menu item is not rendered. */
  onDialFileSystemClick?: () => void;
  /** Label for the "DIAL file system" menu item. Defaults to `'DIAL file system'`. */
  dialFileSystemLabel?: string;
  /** Accessible label for the `+` trigger button. Defaults to `'Add'`. */
  addMenuTitle?: string;
  /**
   * Value applied verbatim as the `accept` attribute on the native device
   * file picker (`<input type="file">`), hinting the OS dialog to grey out or
   * hide unsupported file types. Resolved by the host from the selected
   * model's supported attachment types. When absent, every file type is
   * selectable. Forwarded to the inner `Input`.
   */
  fileAccept?: string;
  /**
   * Called synchronously for each attachment after it is added, before upload begins.
   * Return an `AttachmentErrorReason` to reject the attachment (it enters error state
   * and `onUploadAttachment` is NOT called). Return `undefined` to allow normal upload.
   */
  validateAttachment?: (
    attachment: Attachment,
  ) => AttachmentErrorReason | undefined;
  /**
   * When `false`, long pasted plain text is inserted inline instead of being
   * converted to a text attachment. Set to `false` when the selected model
   * does not support attachments. Forwarded to the inner `Input`.
   */
  isAttachmentsEnabled?: boolean;
  /**
   * When `false`, long pasted plain text is inserted inline instead of being
   * converted to a text attachment even while `isAttachmentsEnabled` is `true`.
   * The host resolves it from the selected model's allowed attachment MIME
   * types: `true` when they accept `text/plain` (a `text/plain` entry, the
   * `text/*` wildcard, or an all-types wildcard), `false` for models that
   * accept only other kinds of attachments (e.g. images only). Forwarded to
   * the inner `Input`. Defaults to `true`.
   */
  isTextAttachmentsAllowed?: boolean;
  /**
   * Maximum number of attachments allowed in the input tray. Undefined, `0`,
   * or non-finite values mean there is no count limit.
   */
  maximumAttachmentsAmount?: number;
  /**
   * Called when adding a file/drop/pending attachment batch would exceed
   * `maximumAttachmentsAmount`.
   */
  onAttachmentsLimitExceeded?: (count: number, limit: number) => void;
  /**
   * When `true`, the "Attach file" item is removed from the attach menu.
   * Other menu items (e.g. DIAL file system) remain visible. When no items
   * remain in the menu the entire attach (+) button is hidden automatically.
   */
  hideAttachFile?: boolean;
  /**
   * Called when the user clicks or keyboard-activates an attachment card.
   * Receives a `DisplayAttachment` (covers both new and pre-existing attachments).
   * When absent the card is not rendered as interactive.
   */
  onAttachmentClick?: (attachment: DisplayAttachment) => void;
  /**
   * When provided, the desktop model-selector chip opens this panel instead of
   * the flat deployment list. Receives `onClose` so the panel can close the
   * popover after a selection or an explicit dismiss.
   */
  modelPickerOverlay?: (onClose: () => void) => ReactNode;
  /** Reports picker open/dismiss events so host-owned search can reset on dismissal; breakpoint changes keep it open. */
  onModelPickerOpenChange?: (open: boolean) => void;
  /** Resolved tool toggle items rendered in a "Tools" submenu. When empty or absent, no Tools item is shown. */
  toolsMenuItems?: ToolMenuItem[];
  /** Called when a tool row is toggled. Receives the tool id. */
  onToolToggle?: (toolId: string) => void;
  /**
   * When `false`, every tool chip is a persistent on/off toggle: chips render
   * without a ×, and the `+` menu carries no "Tools" item, since there is
   * nothing to bring back. Defaults to `true`.
   */
  canRemoveTools?: boolean;
  /** Label for the "Tools" menu item and mobile sheet title. Defaults to `'Tools'`. */
  toolsMenuTitle?: string;
  /** Accessible label for the back arrow in the mobile tools bottom sheet. Defaults to `'Back'`. */
  toolsBackLabel?: string;
  /** Labels for the tool chips rendered in the input. */
  toolsChipLabels?: ToolsChipLabels;
  /**
   * Host-injected overlay entries, rendered as `+`-menu items between the
   * "Tools" item and "Chat settings", in array order. Each item's submenu
   * (desktop flyout / mobile stacked bottom sheet) renders the entry's
   * host-owned overlay, mirroring `modelPickerOverlay`.
   */
  menuOverlays?: MenuOverlayConfig[];
  /**
   * Ranges of `message` rendered as highlighted runs (e.g. a tracked skill
   * mention). Forwarded to the inner `Input`.
   */
  activeMentions?: HighlightedTextRange[];
  /**
   * Called on Backspace with the caret collapsed at some position, to ask
   * whether a tracked range ends exactly there — see `Input`'s prop of the
   * same name. Forwarded to the inner `Input`.
   */
  onBackspaceAtCaret?: (
    caretPosition: number,
  ) => HighlightedTextRange | undefined;
  /**
   * One-shot caret placement applied whenever the internal message resyncs
   * from a new `message` value (e.g. right after inserting a mention).
   * Forwarded to the inner `Input`.
   */
  caretPositionOverride?: number;
  /**
   * Host-injected slash-command menu: typing `triggerPrefix` as the first
   * character of an empty textarea — or pasting into an empty textarea a
   * value that is exactly the prefix, or the prefix plus a whitespace-free
   * query — opens an overlay above the input with host-rendered,
   * query-filtered content. Forwarded to the inner `Input`.
   */
  commandMenu?: CommandMenuConfig;
  /** Arbitrary slot rendered in the action row before the model selector. Use to inject app-level controls (e.g. a token-usage indicator). */
  usageLimitsSlot?: ReactNode;
  /**
   * Called when the user sends text whose length is ≥ `maxMessageLength`, and when
   * they paste text that long while the paste-to-attachment conversion is disabled
   * (`isAttachmentsEnabled` or `isTextAttachmentsAllowed` is `false`). A blocked
   * send leaves the textarea's content in place; a paste is still inserted inline.
   * The host is responsible for surfacing the error to the user.
   */
  onMessageTooLong?: (length: number, max: number) => void;
}
