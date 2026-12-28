import type {
  AttachmentTrayLabels,
  AttachmentTrayStyles,
  UseClipboardPasteLabels,
} from '@epam/ai-dial-attachment-input';
import type {
  Attachment,
  AttachmentErrorReason,
  DeploymentFeatures,
  DeploymentItem,
  DisplayAttachment,
  ResponseFormat,
  ToolMenuItem,
  UploadedAttachmentResult,
} from '@epam/ai-dial-chat-shared';
import type { ReactNode } from 'react';
import type { TranscribeAudio } from './Voice';

/** Controls which key combination submits the message in the `Input` component. */
export enum SendOnEnter {
  /** Enter submits; Shift+Enter inserts a newline. */
  Enter = 'enter',
  /** ⌘+Enter (macOS) / Ctrl+Enter (Windows/Linux) submits; bare Enter inserts a newline. */
  MetaEnter = 'meta-enter',
}

/** Controls how the `Input` component arranges the textarea and the controls around it. */
export enum ActionRowLayout {
  /** Textarea occupies its own line; the add button, tool chips, and footer actions wrap below it. */
  Stacked = 'stacked',
  /** Add button, textarea, and footer actions share one line; tool chips move to their own row above. Applies below the desktop breakpoint only when the host opts in. */
  Inline = 'inline',
}

/**
 * Texts of the composer's attachment tray and of the files a paste creates,
 * without the six the tray takes from their own `Input` props
 * (`removeLabel`, `retryLabel`, `clickLabel`, `expandLabel`,
 * `uploadingLabel`, and `imageLoadingLabel` for `loadingLabel`).
 */
export type InputAttachmentLabels = Omit<
  AttachmentTrayLabels,
  | 'removeLabel'
  | 'retryLabel'
  | 'clickLabel'
  | 'expandLabel'
  | 'uploadingLabel'
  | 'loadingLabel'
> &
  UseClipboardPasteLabels;

/** CSS custom-property overrides for the `Input` component. */
export interface InputColors {
  /** Input area background color. */
  background?: string;
  /** Typed text color. */
  text?: string;
  /** Border color in the default (unfocused) state. */
  border?: string;
  /** Border color when the input is focused. */
  borderFocus?: string;
  /** Placeholder text color. */
  placeholder?: string;
  /** text disabled color. */
  textDisabled?: string;
  /** Model-selector chip caret icon color. Defaults to `--text-primary`. */
  modelSelectorCaret?: string;
  /** Model-selector chip hover/active background color. Defaults to `--bg-control-accent-alpha-hover`/`--bg-control-accent-alpha-active`. */
  modelSelectorHoverBg?: string;
  /** Model-selector chip caret color when disabled. Defaults to `--text-control-disable-primary`. */
  modelSelectorDisabled?: string;
  /** Model-selector chip name text color (desktop only). Defaults to `--text-primary`. */
  modelSelectorName?: string;
  /** Model-selector chip version text color (desktop only). Defaults to `--text-secondary`. */
  modelSelectorVersion?: string;
  /** Voice bar waveform color. Defaults to `--text-primary`. */
  voiceWaveform?: string;
  /** Voice bar recording-dot color. Defaults to `--text-error`. */
  voiceAccent?: string;
  /** Background color of a tracked skill mention's highlighted run. Defaults to `--bg-control-accent-alpha`. */
  mentionHighlightBg?: string;
  /** Text color of a tracked skill mention's highlighted run. Defaults to `--text-accent`. */
  mentionHighlightText?: string;
  /** Background color of a tracked skill mention's highlighted run while unsupported. Defaults to `--bg-error`. */
  mentionHighlightUnsupportedBg?: string;
  /** Text color of a tracked skill mention's highlighted run while unsupported. Defaults to `--text-error`. */
  mentionHighlightUnsupportedText?: string;
  /** Background of the text-selection rectangles drawn over the highlight mirror while mentions are tracked. Defaults to `--bg-control-accent-alpha-active`. */
  selectionHighlightBg?: string;
}

/** Typography overrides for the `Input` component. */
export interface InputTypography {
  /** Typography utility class applied to the textarea (e.g. `'dial-body-paragraph-text'`). */
  fontClassName?: string;
  /** Typography class of the selected model name on the model selector trigger. Defaults to `'dial-tiny-text'`. */
  modelSelectorNameClassName?: string;
  /** Typography class of the selected model version on the model selector trigger. Defaults to `'dial-tiny-text'`. */
  modelSelectorVersionClassName?: string;
}

/** Status labels displayed inside the model selector dropdown and mobile bottom-sheet. */
export interface ModelSelectorLabels {
  /** Accessible label for the selector trigger button (e.g. `"Select model"`). */
  ariaLabel?: string;
  /** Shown as a disabled item while deployments are loading. */
  loading?: string;
  /** Shown as a disabled item when the deployments fetch failed. */
  error?: string;
  /** Shown as a disabled item when the deployments list is empty. */
  empty?: string;
  /** Placeholder for the search input. Defaults to `'Search'`. */
  searchPlaceholder?: string;
  /** Accessible label for the close button in the mobile bottom-sheet. Defaults to `'Close'`. */
  closeLabel?: string;
  /** Accessible label for the back control in the mobile "Use with" stacked view. Defaults to `'Back'`. */
  backLabel?: string;
  /** Tooltip shown when the selected deployment is no longer available (e.g. removed from the catalog). Defaults to `'This deployment is no longer available'`. */
  unavailableTooltip?: string;
  /**
   * Display name of the model currently picked for the selected agent's
   * multiple orchestrator models. Rendered as a second line under the
   * agent's name/version in the `modelPickerOverlay` chip. Absent when the
   * agent has no such pick (a single-model agent, or none made yet).
   */
  pickedModelLabel?: string;
  /**
   * Already-translated tooltip shown on the `modelPickerOverlay` chip
   * instead of the default `name · version` summary while `pickedModelLabel`
   * is set (e.g. `'Agent: Agent47 / Model: GPT-4o'`). The lib performs no
   * translation, so the host must supply the complete string.
   */
  agentModelTooltip?: string;
  /**
   * Heading of the "Use with" submenu listing a multi-model deployment's
   * orchestrator models, and the submenu's accessible name. Defaults to
   * `'Use with'`.
   */
  useWithLabel?: string;
}

/** Color overrides for the model menu, applied as CSS custom properties. */
export interface ModelMenuColors {
  /**
   * Background of the search row above the deployment list. Defaults to
   * `--bg-layer-raised` in the desktop dropdown, where the row is sticky over
   * scrolling items, and to transparent in the mobile sheet.
   */
  searchHeaderBackground?: string;
  /** Label and icon color of every deployment row. Defaults to `--text-primary`. */
  itemText?: string;
  /** Background of a hovered deployment row. Defaults to `--bg-control-accent-alpha-hover` on desktop and `--bg-layer-raised` in the sheet. */
  itemHoverBackground?: string;
  /** Background of the selected deployment row at rest. Defaults to none. */
  selectedItemBackground?: string;
  /** Label color of the selected deployment row. Defaults to `itemText`. */
  selectedItemText?: string;
  /** Color of the check mark on the selected row. Defaults to the row's text color on desktop and `--text-accent` in the sheet. */
  checkIcon?: string;
  /** Background of the desktop dropdown panel when `modelPickerOverlay` supplies the content. Defaults to `--bg-layer-raised`. */
  overlayBackground?: string;
  /** Color of the inline divider between a multi-model row's label and its "Use with" chevron. Defaults to `--stroke-tertiary`. */
  submenuDivider?: string;
  /** Color of the chevron that opens a multi-model row's "Use with" submenu. Defaults to `--text-primary`. */
  submenuChevron?: string;
}

/**
 * Styling hooks for the model menu, applied in both presentations: the desktop
 * dropdown and the mobile bottom sheet. Every class is merged after the
 * component's own, so a conflicting utility replaces the default rather than
 * landing beside it.
 */
export interface ModelMenuStyles {
  /** Class on the menu panel: the dropdown overlay on desktop, the sheet on mobile. Also applied when `modelPickerOverlay` supplies the content. */
  className?: string;
  /** Class on the search row above the deployment list. */
  searchHeaderClassName?: string;
  /** Class on every deployment row. */
  itemClassName?: string;
  /** Class on the currently selected deployment row, additive to `itemClassName`. */
  selectedItemClassName?: string;
  /** Color overrides applied as CSS custom properties. */
  colors?: ModelMenuColors;
}

/** Labels for the tool chips rendered in the conversation input. */
export interface ToolsChipLabels {
  /** Returns the accessible label for a chip's × button, which drops the tool from the input. Receives the tool label. Defaults to `"Remove {toolLabel}"`. */
  removeLabel?: (toolLabel: string) => string;
  /** Visible state text shown after the tool label while the tool is on, e.g. `"ON"`. Renders only when `stateOffLabel` is also set. */
  stateOnLabel?: string;
  /** Visible state text shown after the tool label while the tool is off, e.g. `"OFF"`. Renders only when `stateOnLabel` is also set. */
  stateOffLabel?: string;
  /** Returns the accessible name of the single tools chip a phone shows in place of the chip row. Receives the switched-on and total tool counts. Defaults to `"Tools: {selected} of {total} on"`. */
  summaryLabel?: (selectedCount: number, totalCount: number) => string;
}

/** A host-injected overlay entry for the `+` menu: a menu item whose submenu renders host-owned content. */
export interface MenuOverlayConfig {
  /** Unique key identifying the entry; also keys the mobile sheet's open state. */
  key: string;
  /** Menu-item label and mobile sheet title. */
  title: string;
  /** Icon node rendered to the left of the menu-item label. */
  icon: ReactNode;
  /**
   * Renders the overlay panel content. Receives a callback the panel calls to
   * close the whole menu once selection is complete, and the textarea's
   * caret offset at the moment the overlay opened (0 when it cannot be
   * determined) — e.g. so a selection made here can splice text in at that
   * exact position via `message`/`messageRevision`/`caretPositionOverride`.
   * The content is mounted inside a `role="menu"` container — the desktop
   * submenu panel or the mobile sheet's wrapper — so selectable rows should
   * be `role="menuitem"`: those are the rows the desktop submenu's
   * ArrowUp/ArrowDown/Home/End navigation moves between.
   */
  renderOverlay: (onClose: () => void, caretPosition: number) => ReactNode;
  /** Accessible label for the back arrow in the mobile stacked bottom sheet. Defaults to `'Back'`. */
  backLabel?: string;
}

/** Context handed to a `CommandMenuConfig`'s `renderMenu` while the menu is open. */
export interface CommandMenuContext {
  /** Current query: the value typed after the trigger prefix, with no whitespace or second prefix character. */
  query: string;
  /** Character offset where the triggering word (prefix + query) starts in the textarea's current value. */
  caretPosition: number;
  /**
   * Closes the menu. `{ consumeQuery: true }` also removes the trigger
   * prefix and query from the textarea; `{ returnFocus: false }` skips
   * refocusing the textarea (see the host's own doc for when to use it).
   */
  close: (options?: { consumeQuery?: boolean; returnFocus?: boolean }) => void;
  /**
   * Id the menu puts on its `role="listbox"` element. The textarea references
   * it through `aria-controls` while the menu is open.
   */
  listboxId: string;
  /**
   * Id of the option the keyboard currently has active, or `null` when none
   * is. The textarea moves it through the menu's `role="option"` elements
   * with ArrowDown/ArrowUp (wrapping at the ends) and exposes it through
   * `aria-activedescendant`; the menu marks the matching option with
   * `aria-selected="true"` and a visible highlight. Enter clicks the active
   * option, so an option's `onClick` is its selection path for mouse and
   * keyboard alike. Options must carry unique `id`s; one with
   * `aria-disabled="true"` is skipped. Reset whenever the query changes.
   */
  activeOptionId: string | null;
}

/**
 * Host-injected slash-command menu: an overlay opened by entering a trigger
 * prefix as its own word anywhere in the textarea. While it is open the
 * textarea drives it as a list autocomplete: ArrowDown/ArrowUp move the
 * active option (instead of navigating message history), Enter takes the
 * active option and never sends the message, and Escape closes the menu
 * keeping the text.
 */
export interface CommandMenuConfig {
  /** Prefix that opens the menu when it starts a whitespace-delimited word (e.g. `'/'`) — typed as the word's first character, or arriving in a paste that produces such a word. */
  triggerPrefix: string;
  /** Renders the menu content for the current query. */
  renderMenu: (ctx: CommandMenuContext) => ReactNode;
  /**
   * Hint rendered inside the text area immediately after the trigger prefix
   * while the menu is open with an empty query (e.g. `'Type to filter'`), in
   * the placeholder style. Absent renders no hint.
   */
  emptyQueryHint?: string;
  /** Accessible name for the menu region. When absent, the content is rendered without a labeled wrapper. */
  menuLabel?: string;
  /**
   * Called with the plain text of a paste that lands inline in the textarea
   * (not converted into an attachment), line endings normalized to `\n`, just
   * before the `onChange` that carries it — e.g. to recognize trigger-prefixed
   * words in the pasted text.
   */
  onTextPaste?: (text: string) => void;
}

/**
 * A range within `Input`'s current `message` text, rendered as a highlighted
 * run (e.g. a skill mention's `/{name}` text). Positional only — beyond
 * placement, `Input` attaches no meaning to what a range represents.
 */
export interface HighlightedTextRange {
  /** Character offset where the highlighted run starts. */
  start: number;
  /** Length of the highlighted run. */
  length: number;
  /**
   * Renders the run in its error styling instead of the default highlight
   * (e.g. a skill mention selected on a deployment that doesn't support
   * skills). Ignored when `render` is provided — the renderer owns its own
   * error styling. Defaults to `false`.
   */
  isUnsupported?: boolean;
  /**
   * Renders this range as host-owned content (e.g. `ChatSkill`, the same
   * interactive chip a sent message renders it as) instead of the default
   * highlight span. Unlike the rest of the mirror — which duplicates the
   * textarea's own text purely for visual highlighting and stays inert
   * (`pointer-events: none`, `aria-hidden`) — the returned node is rendered
   * with real pointer events and outside `aria-hidden`, so hover/focus/click
   * (a tooltip, a "View details" action) work exactly as they do once the
   * mention is part of sent history.
   */
  render?: () => ReactNode;
}

/** One-shot text hand-off that the `Input` inserts at the caret. */
export interface TextInsertion {
  /** Text inserted at the caret, replacing whatever is selected. */
  text: string;
  /** Token that performs the insertion; bump it to insert the same text again. */
  revision: number;
}

/**
 * Imperative handle exposed by `Input` via `ref`. Lets a host that renders
 * its own UI outside `Input` (e.g. `EditMessageInput`'s external add-menu
 * button, which sits alongside `Input` rather than inside it) read the live
 * caret position without owning the textarea itself.
 */
export interface InputHandle {
  /** The textarea's current caret offset (its `selectionStart`), or the message's length when it cannot be read. */
  getCaretPosition: () => number;
}

/** Props accepted by the `Input` component. */
export interface InputProps {
  /** Changing this token requests textarea focus without altering its value or caret. */
  focusRequestId?: number;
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
   * Text inserted at the caret each time its `revision` changes, leaving the
   * surrounding draft intact. Unlike `message`, this never replaces what the
   * user has written, and `Ctrl`/`Cmd`+`Z` undoes it. The insert lands one
   * microtask after the render that requests it, and leaves the caret after
   * the inserted text.
   */
  textInsertion?: TextInsertion;
  /** Called on every keystroke with the current textarea value. */
  onChange?: (message: string) => void;
  /** Called when the user submits a message. */
  onSend?: (message: string, attachments: Attachment[]) => Promise<void> | void;
  /** Called immediately after an attachment is added. Returns the uploaded attachment URL and stored name. */
  onUploadAttachment?: (
    attachment: Attachment,
  ) => Promise<UploadedAttachmentResult>;
  /** Called when the user clicks the stop button during streaming. */
  onStop?: () => void;
  /** When `true`, shows a stop button instead of the send button. */
  isStreaming?: boolean;
  /** Called whenever the attachment list changes. */
  onAttachmentsChange?: (attachments: Attachment[]) => void;
  /** Placeholder text shown when the textarea is empty. */
  placeholder?: string;
  /** `aria-label` applied to the textarea for screen readers. */
  ariaLabel?: string;
  /** Color overrides applied as CSS custom properties. */
  colors?: InputColors;
  /** Typography overrides applied as CSS custom properties. */
  typography?: InputTypography;
  /**
   * Style overrides for the attachment tray inside the composer and, through
   * its `card` slot, for every tile in it.
   */
  attachmentTray?: AttachmentTrayStyles;
  /** Styling hooks for the model menu: its panel, search row and deployment rows. */
  modelMenu?: ModelMenuStyles;
  /** Label for the attach-file menu item. */
  attachLabel?: string;
  /**
   * Value applied verbatim as the `accept` attribute on the native device
   * file picker (`<input type="file">`), hinting the OS dialog to grey out or
   * hide unsupported file types. The host resolves it from the selected
   * model's supported attachment types; the lib treats it as an opaque string.
   * When absent, no `accept` attribute is set and every file type is selectable.
   */
  fileAccept?: string;
  /** Tooltip title for the add-menu trigger button. */
  addMenuTitle?: string;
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
  /** Accessible label for the send button. */
  sendLabel?: string;
  /** Tooltip shown on hover over the send button. */
  sendTooltip?: string;
  /** Tooltip for an empty composer (no text, attachments, or inline-start slot). Defaults to sendTooltip. */
  emptyMessageTooltip?: string;
  /** Accessible label for the stop button. */
  stopLabel?: string;
  /** Extra class name(s) merged onto the root wrapper element. */
  className?: string;
  /** Files dropped onto the parent that should be processed as attachments. Reset to `[]` after processing. */
  pendingDropFiles?: File[];
  /** Called after `pendingDropFiles` have been consumed so the parent can reset its state. */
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
   * When `false`, long pasted plain text is inserted inline instead of being
   * converted to a text attachment. Set to `false` when the selected model
   * does not support attachments so that pasting a long prompt does not
   * trigger an "Attachments not supported" error. Defaults to `true`.
   */
  isAttachmentsEnabled?: boolean;
  /**
   * When `false`, long pasted plain text is inserted inline instead of being
   * converted to a text attachment even while `isAttachmentsEnabled` is `true`.
   * The host resolves it from the selected model's allowed attachment MIME
   * types: `true` when they accept `text/plain` (a `text/plain` entry, the
   * `text/*` wildcard, or an all-types wildcard), `false` for models that
   * accept only other kinds of attachments (e.g. images only), whose
   * validation would reject a converted paste. Defaults to `true`.
   */
  isTextAttachmentsAllowed?: boolean;
  /**
   * List of deployment items to populate the model selector menu. When `undefined`, the selector is not rendered.
   * `iconUrl` on each item must already be a fully resolved URL usable in `<img src>` — the host app
   * resolves DIAL file IDs, theme-relative names, etc. before passing the list.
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
  /** Heading text shown in the mobile bottom-sheet add-menu. Defaults to `'Menu'`. */
  menuTitle?: string;
  /** Accessible label for the bottom-sheet close button. Defaults to `'Close'`. */
  menuCloseLabel?: string;
  /** Attachments pre-populated in the tray on mount (e.g. when editing an existing message). */
  initialAttachments?: Attachment[];
  /**
   * When `true`, the attach (+) button and its associated hidden file input are
   * not rendered. Use this when the caller manages file picking outside the
   * component (e.g. `EditMessageInput` renders the `+` button outside the
   * bordered box and feeds files back via `pendingDropFiles`).
   */
  hideAddButton?: boolean;
  /**
   * When `true`, the "Attach file" item is removed from the attach menu.
   * Other menu items (e.g. DIAL file system) remain visible. When no items
   * remain in the menu the entire attach (+) button is hidden automatically.
   */
  hideAttachFile?: boolean;
  /**
   * When `true`, the entire action bar row (attach button, send/stop button,
   * model selector, and any `renderFooterActions` content) is not rendered.
   * The bordered box contains only the attachment tray and textarea. Use in
   * `EditMessageInput` where the action row lives outside the bordered box.
   */
  hideActionBar?: boolean;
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
   * When provided, replaces the default send/stop/model-selector area with custom content.
   * Receives `canSend` (textarea has non-empty trimmed content) and `onSend` (triggers the
   * same internal send flow as the default send button).
   */
  renderFooterActions?: (helpers: {
    canSend: boolean;
    onSend: () => void;
  }) => ReactNode;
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
   * send button itself. Independent of `isInputDisabled`/`isStreaming`.
   * Defaults to `false`.
   */
  isSendDisabled?: boolean;
  /**
   * When `true`, the mic button is rendered and voice recording is enabled.
   * Derived by the host app from its recording/recognition capabilities.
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
  /** Attachments managed externally (e.g. pre-existing kept attachments in edit mode) prepended to the tray alongside locally-added ones. */
  prefixAttachments?: DisplayAttachment[];
  /** Called when the user removes an attachment from `prefixAttachments`. */
  onRemovePrefixAttachment?: (id: string) => void;
  /**
   * When provided, a "Chat settings" item is added to the `+` menu.
   * Clicking it opens a modal with fields gated by `features`.
   * Modal state is managed internally by the component.
   */
  chatSettings?: ChatSettingsConfig;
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
   * Ranges of `message` rendered as highlighted runs — e.g. a host-tracked
   * skill mention's `/{name}` text. The textarea's own text is rendered
   * transparent (its caret stays visible and normally colored) and a
   * non-interactive mirror underneath renders the same text with each range
   * wrapped in a highlight span, so the highlighted text stays pixel-aligned
   * with the real, editable characters underneath it. Carries no semantic
   * meaning to `Input` beyond where to draw a highlight. Absent (or empty)
   * renders the text area unchanged, with normal (non-transparent) text.
   */
  activeMentions?: HighlightedTextRange[];
  /**
   * Called on Backspace with the caret collapsed at some position, to ask the
   * host whether a tracked range ends exactly there. Returning a range makes
   * `Input` delete that whole range in one native edit (preserving undo)
   * instead of the browser's default single-character deletion; returning
   * `undefined` leaves Backspace unhandled. Absent disables the mechanism
   * entirely (ordinary Backspace behavior).
   */
  onBackspaceAtCaret?: (
    caretPosition: number,
  ) => HighlightedTextRange | undefined;
  /**
   * One-shot caret placement applied whenever `messageRevision` changes (e.g.
   * right after the host pushes a new `message` that inserted a mention at a
   * known position) — moves the caret there once, after the value updates.
   * Absent leaves the caret wherever the browser puts it after the value
   * change.
   */
  caretPositionOverride?: number;
  /**
   * Host-injected slash-command menu. When provided, an overlay opens above
   * the input whenever the whitespace-delimited word at the caret becomes
   * `triggerPrefix` alone or followed by a whitespace-free, prefix-free
   * query — anywhere in the textarea, whether it was empty or already held
   * text, and whether the word was typed or pasted. It stays open while that
   * word keeps matching, and closes on unmatch, Escape, or an outside click.
   * Escape is the one dismissal that latches: the menu stays closed over that
   * same word until it stops matching and the trigger is typed or pasted
   * again. An outside click only
   * closes it for the moment — typing/deleting within the same still-matching
   * word, or moving the caret back into it (a click, or refocusing the
   * textarea), reopens it with no need to retype the trigger. A message can
   * hold more than one command-shaped word at once; the menu always tracks
   * whichever one the caret is actually in, re-evaluated on every such caret
   * move rather than assumed from whichever word was active before. A paste
   * that leaves any other word at the caret (e.g. `/s sdf`) inserts as a
   * regular paste and opens nothing. Selection typically goes through
   * `ctx.close({ consumeQuery: true })`, which removes the `/query` text from
   * the textarea. Absent disables the mechanism.
   */
  commandMenu?: CommandMenuConfig;
  /** When `true`, focuses the textarea on mount. Defaults to `false`. */
  autoFocus?: boolean;
  /**
   * Ordered list of previously sent message strings (oldest first, most-recent
   * last). When provided, Up/Down arrow keys navigate through the history.
   * Omit or pass an empty array to disable keyboard history navigation.
   */
  messageHistory?: readonly string[];
  /** Called when user selects "DIAL file system" from the attach menu. When absent, the menu item is not rendered. */
  onDialFileSystemClick?: () => void;
  /** Label for the "DIAL file system" menu item. Defaults to `'DIAL file system'`. */
  dialFileSystemLabel?: string;
  /**
   * Called synchronously for each attachment after it is added, before upload begins.
   * Return an `AttachmentErrorReason` to reject the attachment (it enters error state
   * and `onUploadAttachment` is NOT called). Return `undefined` to allow normal upload.
   */
  validateAttachment?: (
    attachment: Attachment,
  ) => AttachmentErrorReason | undefined;
  /**
   * Maximum number of attachments allowed in the tray. Undefined, `0`, or
   * non-finite values mean there is no count limit.
   */
  maximumAttachmentsAmount?: number;
  /**
   * Called when adding a file/drop/pending attachment batch would exceed
   * `maximumAttachmentsAmount`.
   */
  onAttachmentsLimitExceeded?: (count: number, limit: number) => void;
  /**
   * Called when the user clicks or keyboard-activates an attachment card.
   * Receives a `DisplayAttachment` — covers both newly-added attachments
   * (which carry a local `File`) and pre-existing ones (which only have a URL).
   * When absent the card is not rendered as interactive.
   */
  onAttachmentClick?: (attachment: DisplayAttachment) => void;
  /**
   * When provided, the desktop model-selector chip opens this panel instead of
   * the flat deployment list. Receives `onClose` so the panel can close the
   * popover after a selection or an explicit dismiss.
   */
  modelPickerOverlay?: (onClose: () => void) => ReactNode;
  /** Reports open/dismiss events so host-owned picker search can reset on dismissal. Breakpoint changes keep it open. */
  onModelPickerOpenChange?: (open: boolean) => void;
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

/** Values emitted by the chat-settings modal when the user clicks Save. */
export interface ChatSettingsValues {
  /** Updated response format, present when the response-format field was shown. */
  responseFormat?: ResponseFormat;
  /** Updated system prompt, present when the system-prompt field was shown. */
  systemPrompt?: string;
  /** Updated temperature, present when the temperature field was shown. */
  temperature?: number;
}

/** Color overrides for `ChatSettingsModal`, applied as CSS custom properties. */
export interface ChatSettingsModalColors {
  /** Background of the modal surface. Defaults to `--bg-layer-raised`. */
  background?: string;
}

/** Configuration for the built-in chat-settings menu entry and modal. */
export interface ChatSettingsConfig {
  /** Feature flags controlling which fields appear in the modal. */
  features: DeploymentFeatures;
  /** Current response format pre-selected in the modal. Defaults to `ResponseFormat.Markdown`. */
  responseFormat?: ResponseFormat;
  /** Current system prompt pre-populated in the modal textarea. */
  systemPrompt: string;
  /** Current temperature pre-populated in the modal numeric input. */
  temperature: number;
  /** Called with updated values when the user clicks Save. */
  onSave: (values: ChatSettingsValues) => void;
  /** Label for the "Chat settings" dropdown item. Defaults to `'Chat settings'`. */
  menuItemLabel?: string;
  /** Modal title. Defaults to `'Chat settings'`. */
  title?: string;
  /** Label for the response format field. Defaults to `'Response format'`. */
  responseFormatLabel?: string;
  /** Helper text shown below the response format field. Defaults to `'Applies to new and existing messages'`. */
  responseFormatHint?: string;
  /** Label for the Markdown radio option. Defaults to `'Markdown'`. */
  responseFormatMarkdownLabel?: string;
  /** Label for the Plain text radio option. Defaults to `'Plain text'`. */
  responseFormatPlainTextLabel?: string;
  /** Label for the system prompt field. Defaults to `'System prompt'`. */
  systemPromptLabel?: string;
  /** Tooltip shown on the system prompt input. Defaults to `'Enter a prompt'`. */
  systemPromptTooltip?: string;
  /** Label for the temperature field. Defaults to `'Temperature'`. */
  temperatureLabel?: string;
  /** Labels rendered below the temperature slider: [start, middle, end]. Defaults to `['Precise', 'Neutral', 'Creative']`. */
  temperatureLabels?: [string, string, string];
  /** Helper text shown below the temperature field. */
  temperatureHint?: string;
  /** Label for the save button. Defaults to `'Apply changes'`. */
  saveLabel?: string;
  /** Tooltip shown on the save button when it is disabled (e.g. no response format selected). */
  saveDisabledTooltip?: string;
  /** Accessible label for the back arrow in the mobile bottom-sheet stack. Defaults to `'Back'`. */
  backLabel?: string;
  /** Color overrides for the desktop modal. */
  modalColors?: ChatSettingsModalColors;
}
