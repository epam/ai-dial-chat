# @epam/ai-dial-conversation-input

Message input component for conversations, supporting model selection, chat settings, file attachments, voice input, and message editing.

## Overview

`@epam/ai-dial-conversation-input` delivers the complete message-composition experience for AI DIAL Chat conversations. It bundles together every concern that belongs at the bottom of a chat view: a multi-line auto-resizing text area, a model/deployment selector that opens as a bottom sheet on mobile, a chat settings modal for adjusting temperature and system prompts, a voice input bar, and a separate edit-mode input for revising previously sent messages. Keeping all of these in one library means that any application integrating AI DIAL Chat gets a consistent, fully-featured input without assembling the pieces from scratch. Use it whenever a view requires a production-quality chat input. Attachment rendering is a separate concern: import `AttachmentCard`, `AttachmentTray`, `AttachmentGroup`, `FileDndOverlay`, and `getAttachmentIcon` from `@epam/ai-dial-attachment-input` directly — this package does not re-export them.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-conversation-input": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-conversation-input/styles.css';
```

## Peer Dependencies

- `react`
- `@epam/ai-dial-chat-shared`
- `@epam/ai-dial-ui-kit`

## Components

### ConversationInput

`ConversationInput` and `Input` accept `focusRequestId?: number`. Providing a new
token focuses the textarea without replacing the current draft or caret. Omit it
to retain the normal focus behavior. Hosts can pair it with `pendingDropFiles` to
attach a generated `File` through the same validation/upload flow as dropped files.
Each pending file is consumed once per handoff, including React effect replay;
clear the delivered batch from `onDropFilesConsumed` before supplying it again.

The primary input component. Renders the text area, attachment tray, action buttons, and model selector. Every prop is optional — the component manages its own local attachment list and textarea state, and reports outward through callbacks. `onSend` receives the message text plus the current local attachments; the model selector is only rendered when `deployments` is supplied.

```tsx
import { ConversationInput } from '@epam/ai-dial-conversation-input';

<ConversationInput
  message={draft}
  placeholder="Type a message"
  welcomeText={welcomeText}
  descriptionText={descriptionText}
  belowWelcomeSlot={starters}
  onSend={handleSend}
  onUploadAttachment={uploadAttachment}
  onAttachmentsChange={setDraftAttachments}
  isStreaming={isStreaming}
  onStop={handleStop}
  deployments={availableDeployments}
  selectedDeploymentId={currentDeploymentId}
  onDeploymentChange={handleDeploymentChange}
/>;
```

`pasteTextThreshold` (default `4000`) and `maxMessageLength` (default `50000`)
are two separate rules. `pasteTextThreshold` is the character count above which
pasted plain text becomes an attachment instead of inline content — it applies
only when a text attachment would be accepted, i.e. when both
`isAttachmentsEnabled` (default `true`) and `isTextAttachmentsAllowed`
(default `true`) hold. The host resolves `isTextAttachmentsAllowed` from the
selected model's allowed attachment MIME types — `true` when they accept
`text/plain` (`text/plain` itself, `text/*`, or `*/*`), `false` for models that
accept only other kinds of attachments (e.g. images only), so a long paste
there inserts inline instead of becoming an attachment the model would reject.
`maxMessageLength` caps the message text: sending at or above it is blocked on
**every** model regardless of attachment support,
`onMessageTooLong(length, maxMessageLength)` fires instead, and the textarea
keeps its content. A paste at or above the cap also reports through
`onMessageTooLong` when the paste-to-attachment conversion is disabled (either
flag `false`), since there the pasted text lands inline rather than becoming an
attachment.

`styles.attachmentTray` themes the tray of pending attachments and, through its
`card` slot, every tile in it — the same `AttachmentTrayStyles` /
`AttachmentCardStyles` the tray takes on its own, so sizing a tile needs no
descendant selector on `ATTACHMENT_INPUT_CLASS`. Both types come from
[`@epam/ai-dial-attachment-input`](../attachment-input/README.md), which owns
the components:

```tsx
import type { AttachmentTrayStyles } from '@epam/ai-dial-attachment-input';

<ConversationInput
  onSend={handleSend}
  styles={{
    attachmentTray: {
      className: 'gap-3',
      card: {
        className: 'size-[120px]',
        typography: { metaClassName: 'dial-tiny-text' },
      },
    },
  }}
/>;
```

`Input` takes the same object as a top-level `attachmentTray` prop.

`styles.typography.input` (`InputTypography`) sets the composer's type:
`fontClassName` on the textarea (default `'dial-body-paragraph-text'`), and
`modelSelectorNameClassName` / `modelSelectorVersionClassName` on the selected
model's name and version on the selector trigger (default `'dial-tiny-text'` /
`'dial-tiny-text'`).

`styles.modelMenu` themes the model menu in both presentations — the desktop
dropdown and the mobile bottom sheet — with one `ModelMenuStyles` object.
`className` lands on the menu panel (also when `modelPickerOverlay` supplies
its content), `searchHeaderClassName` on the search row, `itemClassName` on
every deployment row and `selectedItemClassName` on the selected one, additive
to `itemClassName`. Each is merged after the component's own classes, so a
conflicting utility replaces the default instead of landing beside it.
`colors` takes runtime values, in both presentations:

| Field                    | Colours                                                          | Default                                                        |
| ------------------------ | ---------------------------------------------------------------- | -------------------------------------------------------------- |
| `searchHeaderBackground` | The search row                                                   | `--bg-layer-raised` on desktop, transparent in the sheet       |
| `itemText`               | Every row's label and icon                                       | `--text-primary`                                               |
| `itemHoverBackground`    | A hovered row                                                    | `--bg-control-accent-alpha-hover` / `--bg-layer-raised`        |
| `selectedItemBackground` | The selected row at rest                                         | None                                                           |
| `selectedItemText`       | The selected row's label                                         | `itemText`                                                     |
| `checkIcon`              | The selected row's check mark                                    | The row's text colour on desktop, `--text-accent` in the sheet |
| `overlayBackground`      | The desktop panel when `modelPickerOverlay` supplies the content | `--bg-layer-raised`                                            |

A row colour that is not set leaves that part of the row exactly as the kit
draws it. The desktop panel renders in a portal outside the composer, so these
reach it as custom properties on the panel (`Dropdown.listStyle`) — CSS
variables set on your own wrapper do not.

```tsx
<ConversationInput
  onSend={handleSend}
  styles={{
    modelMenu: {
      className: 'rounded-xl',
      itemClassName: 'rounded-lg',
      colors: {
        searchHeaderBackground: 'var(--bg-layer-sunken)',
        selectedItemBackground: 'var(--bg-control-accent-alpha)',
        selectedItemText: 'var(--text-accent)',
        checkIcon: 'var(--text-accent)',
      },
    },
  }}
/>
```

On desktop the kit's check mark inherits the row's text colour, so a `text-*`
utility in `selectedItemClassName` recolours the label and the check together;
`colors.checkIcon` recolours the check alone. The row colours do not reach a
host-supplied `modelPickerOverlay`, whose content is the host's own.
The host-supplied overlay's panel keeps its own `!w-[368px] !bg-layer-raised`,
so overriding those needs an `!`-prefixed utility too. `Input` takes the same
object as a top-level `modelMenu` prop.

`message` and `textInsertion` are two different ways to write into the textarea,
and they are not interchangeable. `message` sets the value: the textarea resyncs
to it whenever the string changes, or whenever `messageRevision` changes if the
string is the same — so anything the user had typed is gone. `textInsertion` puts
its `text` in at the caret each time its `revision` changes and leaves the rest of
the draft alone, and `Ctrl`/`Cmd`+`Z` undoes it. Use `message` to seed or reset the composer, and
`textInsertion` for anything the user triggers while a draft may already exist —
a prompt picked from a library, a snippet, a slash-command expansion.

When `Input` mounts already holding a `message` and is autofocused, it places the
caret at the end of that text. A `textInsertion` into a composer the user has never
focused, whose caret is still at the browser's default start position, lands at the
end of the text rather than in front of it; once the user has focused the composer,
or a host has placed the caret through `caretPositionOverride`, the insertion goes
at that caret.

```tsx
import type { TextInsertion } from '@epam/ai-dial-conversation-input';

const [insertion, setInsertion] = useState<TextInsertion>({
  text: '',
  revision: 0,
});

const handlePromptPicked = (text: string) =>
  setInsertion((prev) => ({ text, revision: prev.revision + 1 }));

<ConversationInput textInsertion={insertion} onSend={handleSend} />;
```

The `revision` is what performs the insert, so bumping it re-inserts the same
string. The value present on mount is never inserted — only a later change to
`revision` is.

The insert itself lands one microtask after the render that requests it, and
leaves the caret after the inserted text. That deferral is what keeps it
undoable and keeps the caret in the composer: performed during the render
instead, the edit is rewritten by React's controlled-value handling — which
clears the browser's undo history — and the menu the text was picked in
reclaims focus as it closes. A test driving this channel has to let the
microtask queue drain before asserting.

`removeLabel` and `retryLabel` are the accessible names of the remove and
retry buttons on each attachment card in the tray. They default to English
(`'Remove attachment'` / `'Retry upload'`); pass translated strings so the two
adjacent buttons stay distinguishable to assistive technology. `uploadingLabel`
(default `'Uploading'`) names the indeterminate progress bar a card shows while
its upload is still in flight. `imageLoadingLabel` (default `'Loading image'`)
is announced once an image card's preview skeleton is drawn. `expandLabel`
(default `'Expand pasted text'`) names each pasted-text card, which expands its
text back into the composer when activated. `clickLabel` names every other card when `onAttachmentClick`
makes it interactive — name it after what your handler does (for example
`'Open in canvas'`); when omitted the card default applies (`'Open attachment'`
on image tiles, `'Download attachment'` on file and link tiles). `Input`,
`ConversationInput` and `EditMessageInput` all accept these five labels and
forward them to the attachment tray.

`attachmentLabels` (`InputAttachmentLabels`) carries every other text of the
tray and of pasted content, so the composer shows no English default: the tray
region name (`ariaLabel`), the type names (`promptLabel`, `pastedLabel`,
`imageLabel`), `openInNewTabLabel`, the error titles a failed card announces
(`genericErrorLabel`, `errorReasonLabels`) and the file names a pasted
screenshot or long text gets (`screenshotName`, `pastedTextName`). The six
texts that have their own prop (`removeLabel`, `retryLabel`, `clickLabel`,
`expandLabel`, `uploadingLabel`, `imageLoadingLabel`) are not part of it, so
each text has one owner. All three components accept it.

```tsx
<ConversationInput
  attachmentLabels={{
    promptLabel: t(AttachmentsI18nKeys.TypePrompt),
    genericErrorLabel: t(AttachmentsI18nKeys.UploadFailed),
    pastedTextName: t(AttachmentsI18nKeys.PastedTextName),
  }}
/>
```

`sendLabel` (default `'Send message'`) is the send button's accessible name.
`sendTooltip` is an optional hover tooltip. `emptyMessageTooltip` optionally
replaces it when the composer has no non-whitespace text, attachments, or
inline-start slot (such as a selected skill). Other reasons for disabling send,
such as a missing model or blocked attachment, do not select the empty hint.

When `emptyMessageTooltip` is omitted, `sendTooltip` is used in every state,
preserving existing callers. An explicit empty string suppresses the tooltip for
an empty composer. If both props are omitted, no tooltip renders. The accessible
label and send behavior are unaffected.

```tsx
<ConversationInput
  sendTooltip="Send message"
  emptyMessageTooltip="Type a message first"
/>
```

Hosts supply localized strings through these props. The parent chat keeps its
existing `sendTooltip` prop without opting into `emptyMessageTooltip`.

`aboveInputSlot` renders a host-supplied node directly above the input, inside
the same width-constrained container (`700px` on the welcome screen, `748px`
otherwise). The slot owns its block-axis spacing; the library adds no wrapper
or gap, so an empty always-mounted live region takes no space. Omitting it, or
passing `null`, leaves the layout unchanged. The lib does not inspect the node
— the host decides what to render and when.
`belowWelcomeSlot` sits higher, between the welcome heading and the composer.
For a usage-limit notice, pass a [`UsageLimitBannerView`](#usagelimitbannerview).

```tsx
<ConversationInput
  onSend={handleSend}
  aboveInputSlot={<p className="mb-2">Daily token limit 80% used.</p>}
/>
```

### UsageLimitBannerView

A presentational usage-limit notice built for `aboveInputSlot`: a section
message rendered with the kit `Notification` (warning / error variant, kept on
the neutral `--bg-layer-sunken` surface, recoloured by `colors.background`), with a limit sentence in semibold and an optional
reset sentence after it. `UsageLimitBannerSeverity.Warning` renders the kit's
filled warning icon and `UsageLimitBannerSeverity.Reached` its filled error icon.
Both announce politely through `role="status"`, because the banner reports
state rather than replying to an action. A banner mounted together with its
text is not announced reliably, so a host that shows it conditionally should
keep a kit `LiveRegion` mounted around it and pass `isLiveRegion={false}` —
the root then takes `role="none"` and the host's region is the only one.

The component holds no state and knows nothing about usage data. The host
decides when to render it and passes every string already translated and
formatted: `limitText` verbatim, and `reset` as the visible `label`, the
`isoValue` for the `<time dateTime>`, and an optional `ariaLabel` spoken instead
of `label` (the `<time>` is then hidden and an `sr-only` sibling carries it).
The close button renders only when `onClose` is supplied; dismissal state is the
host's. Its accessible name is `closeAriaLabel` (default
`'Close notification'`).

```tsx
import {
  ConversationInput,
  UsageLimitBannerSeverity,
  UsageLimitBannerView,
} from '@epam/ai-dial-conversation-input';

<ConversationInput
  onSend={handleSend}
  aboveInputSlot={
    isBannerVisible ? (
      <UsageLimitBannerView
        className="mb-2"
        severity={UsageLimitBannerSeverity.Warning}
        limitText="Daily token limit 80% used."
        reset={{
          isoValue: '2026-10-14T00:00:00Z',
          label: 'Resets at 3:00 AM GMT+3.',
          ariaLabel:
            'Usage resets Oct 14, 2026, 3:00 AM Eastern European Summer Time',
        }}
        onClose={handleDismiss}
        closeAriaLabel="Close usage notice"
      />
    ) : undefined
  }
/>;
```

`limitTextClassName` (default `'dial-small-paragraph-semi-text'`) and
`resetTextClassName` (default `'dial-small-paragraph-text'`) take classes from
the kit type scale; `className` lands on the banner root next to
`dial-ci-usage-banner`. `colors` (`UsageLimitBannerColors`) sets `background`
(default `--bg-layer-sunken`).

### EditMessageInput

Renders the input in edit mode for revising an existing message. `onCancel` and `onSave` are required; `onSave` receives the new text, the attachments the user kept, and any newly added ones.

```tsx
import { EditMessageInput } from '@epam/ai-dial-conversation-input';

<EditMessageInput
  message={message.content}
  initialAttachments={message.attachments}
  onSave={handleSave}
  onCancel={handleCancel}
  onUploadAttachment={uploadAttachment}
/>;
```

`initialAttachments` is read on every render: removed ids are tracked separately, so a host that passes refreshed display attachments (for example previews a policy now refuses, with `isPreviewBlocked`) updates the kept tiles without resetting the draft, the user's removals or new uploads.

`sendOnEnter` (a `SendOnEnter` member, default `SendOnEnter.Enter`) picks the key combination that saves the edit, with the same rules as on `Input` and `ConversationInput`. Pass the host's send-key preference so editing behaves like the main composer.

### Input

`Input` and `ConversationInput` accept `onTranscribeAudio?: TranscribeAudio`, where the exported type is `(file: File, signal: AbortSignal) => Promise<string>`. The microphone button (label and tooltip `Dictate`, overridden with `micLabel`) uses this callback with the complete recording after Stop. The library carries no HTTP or provider details; the host owns upload, provider selection, and size validation of the complete file.

One recorder collects all audio until Stop, including pauses. No upload or recognition starts during capture. All recorder blobs, including the final event, form one file with the actual browser MIME type. Sampled silent recordings and recordings shorter than 100 ms are skipped in dictation mode.

New recording filenames use the shared MIME extension mapping: WebM audio uses `.weba`, Ogg audio uses `.oga`, and MP4 audio uses `.m4a`. Codec parameters are ignored only when choosing the extension; the file keeps the browser's MIME type and captured bytes. This applies to both attachment and dictation delivery. Existing stored recordings keep their original names.

Stop finalizes the file and releases the microphone before awaiting recognition. A nonempty result is appended once to the existing draft through `onChange`, with a separating space when needed. The waveform and voice controls replace the textarea while recording or processing, and send/model controls are hidden. The draft remains in memory; no keyboard text entry is available in either voice mode. A polite status region announces the recognized text; the editable draft receives focus once a dictation session ends, including a silent or too-short capture that produced no text. Discard aborts pending work and ignores late results. Cancellation and errors preserve the original draft. On failure, the voice panel closes, the editable draft receives focus, and an inline alert displays the error. A new recording can start without first dismissing the failed session and clears the previous error. No audio is added to the message attachment tray.

`Record voice` appears in the add menu immediately before Chat settings and always creates one audio attachment, even when a transcription callback is supplied. `recordVoiceLabel` overrides its label. The host enables this item with `isVoiceRecordingSupported` (defaults to `isAudioMessageSupported`); attachments must also be enabled and the assistant must not be streaming. Attachment validation, upload and count limits follow the existing attachment pipeline. `isAudioMessageSupported` controls the Dictate button independently. Without a transcription callback, the microphone retains its legacy audio attachment fallback.

Set `isAudioMessageSupported` to show the microphone. Pass translated `transcribingLabel` (default `Transcribing audio…`) and `voiceErrorLabel` (default `Voice input failed`) for processing status and fallback failures, plus the existing microphone/stop/discard labels.

Base text input with auto-resize and keyboard shortcut handling. Use directly when a stripped-down input is needed — `ConversationInput` wraps it with the app-facing props it needs. The layout is always two rows: the textarea on its own full-width row, and the action bar (`+` button, tools chips, model selector, send/stop, mic) below it. Pass `hideActionBar` to render only the textarea and the attachment tray.

For a deployment row with at least two `orchestratorModelOptions`, the built-in
model menu offers a nested “Use with” menu. `onOrchestratorModelChange`
receives the deployment id and selected model id; after selection, both menus
close. The active option is exposed as `menuitemradio` with `aria-checked`.
The phone sheet uses a stacked submenu: focus moves to Back on open and returns
to the originating chevron on return. `ModelSelectorLabels` includes
`pickedModelLabel` and `agentModelTooltip` for the optional second chip line and
its tooltip; the picked model is also appended to the trigger's accessible name.
`useWithLabel` and `backLabel` name the submenu controls. `ModelMenuColors` adds
`submenuDivider` (default `--stroke-tertiary`) and `submenuChevron` (default
`--text-primary`).

Below 768px the input replaces the tools chip row with one chip that shows `toolsMenuTitle` and the number of switched-on tools (accent-styled while any is on). Tapping it opens the Tools bottom sheet, where each tool is toggled; its accessible name comes from `toolsChipLabels.summaryLabel(selectedCount, totalCount)` (default `Tools: {selected} of {total} on`). The `+` menu still offers Tools on a phone, even when `canRemoveTools` is `false`.

`onChange` (on `Input`, `ConversationInput`, and `EditMessageInput`) fires with the textarea's current value on every change — typing, deleting, pasting, undo/redo — not only on send/save. Omit it to ignore keystrokes between sends, as before this prop existed on `ConversationInput`/`EditMessageInput`; a host tracking live state derived from the draft (e.g. skill-mention anchors that must reconcile as the user edits around them) wires this alongside `activeMentions`/`onBackspaceAtCaret`.

`commandMenu` (on `Input`, `ConversationInput`, and `EditMessageInput`) mounts a host-injected slash-command menu. The trigger is evaluated against the whitespace-delimited word around the caret, not the whole textarea value, so it opens whenever the configured `triggerPrefix` starts that word — typed as its first character anywhere in the text (start, middle, or after other words/mentions), or arriving in a paste that produces such a word. The menu stays open while the caret's word keeps matching the prefix followed by a query with no whitespace or second prefix character, and closes the moment it stops (including when the caret moves to a different, non-matching word); selection typically goes through `ctx.close({ consumeQuery: true })`, which removes that `/query` text from wherever it sits in the textarea. `ctx.caretPosition` gives the triggering word's start offset, for splicing a selection's result in at that same spot. A dismissed menu also reopens the moment its word returns to exactly the bare `triggerPrefix` — whether reached by typing it fresh, or by backspacing down to it after typing more and dismissing (e.g. `/sdf` → dismiss → Backspace ×3 → `/` reopens) — even though dismissing at any other query value keeps that same word's menu closed until the word stops matching and starts again. `onTextPaste(text)` receives the plain text of every paste that lands inline in the textarea (not one converted into an attachment), with line endings normalized to `\n`, just before the `onChange` that carries it — e.g. so a host can recognize trigger-prefixed words in pasted text.

`menuOverlays` (on `ConversationInput` and `EditMessageInput`) adds host-injected entries to the `+` menu, alongside the built-in attach-file/tools/chat-settings items. On `EditMessageInput`, these render from its own external add-button (the edit surface hides `Input`'s built-in action bar), so they remain available even when `hideAttachFile` hides the attach-file entry. Each entry's `renderOverlay(onClose, caretPosition)` also receives the textarea's caret offset at the moment the overlay opened, so a selection made in it can splice text into `message` at that exact position (via `messageRevision`/`caretPositionOverride`) instead of always appending at the end.

`activeMentions` (on `Input`, `ConversationInput`, and `EditMessageInput`) highlights ranges of the current `message` as styled runs — e.g. a host-tracked skill mention's `/{name}` text — without altering the text itself: the textarea's own text renders transparent (the caret stays visible and normally colored) and a non-interactive mirror underneath renders the identical text with each range styled, so a highlighted run stays pixel-aligned with the real characters underneath it. A range's `isUnsupported: true` renders it in an error style instead of the default highlight — e.g. a mention selected on a deployment that doesn't support it. `onBackspaceAtCaret(caretPosition)` lets the host ask, on every Backspace, whether a tracked range ends exactly at the caret; returning `{ start, length }` makes `Input` delete that whole range as one native edit (so undo still reverts it) instead of the default single-character deletion. `caretPositionOverride` places the caret once, the next time `messageRevision` bumps and the resulting `message` value takes effect — useful right after the host pushes a new `message` that spliced text in at a known position (e.g. inserting a mention) and wants the caret to land after it rather than wherever the browser defaults to.

While the menu is open the textarea drives it as a list autocomplete, with focus staying in the textarea. ArrowDown/ArrowUp move an active option through the menu's `role="option"` elements, wrapping at both ends, instead of navigating message history; the textarea exposes it through `aria-activedescendant` and points `aria-controls` at `ctx.listboxId`. Enter clicks the active option, so an option's `onClick` is its one selection path for mouse and keyboard, and with no option active Enter does nothing — the `/query` is never sent while the menu is open. Shift+Enter still inserts a newline, which closes the menu. The textarea keeps its `textbox` role and carries `aria-autocomplete="list"` whenever `commandMenu` is set. To take part, the menu renders a `role="listbox"` element with `id={ctx.listboxId}`, gives each option a unique `id`, and marks the one equal to `ctx.activeOptionId` with `aria-selected="true"` and a visible highlight; `ctx.activeOptionId` resets whenever the query changes.

```tsx
import {
  Input,
  type CommandMenuConfig,
} from '@epam/ai-dial-conversation-input';

const commandMenu: CommandMenuConfig = {
  triggerPrefix: '/',
  menuLabel: 'Skills',
  renderMenu: ({ query, close, listboxId, activeOptionId }) => (
    <ul role="listbox" id={listboxId} aria-label="Skills">
      {skills
        .filter((skill) => skill.name.includes(query))
        .map((skill) => {
          const id = `${listboxId}-${skill.id}`;
          return (
            <li
              key={skill.id}
              id={id}
              role="option"
              aria-selected={id === activeOptionId}
              onClick={() => {
                close({ consumeQuery: true });
                selectSkill(skill.id);
              }}
            >
              {skill.name}
            </li>
          );
        })}
    </ul>
  ),
};

<Input commandMenu={commandMenu} onSend={handleSend} />;
```

### ChatSettingsModal

Modal dialog for conversation-level settings. `features` decides which fields render; the modal is uncontrolled — it seeds from the `initial*` props and reports the result through `onSave` when it closes. There is no `isOpen` prop: mount it when open, unmount it when closed.

```tsx
import { ChatSettingsModal } from '@epam/ai-dial-conversation-input';

{
  isSettingsOpen && (
    <ChatSettingsModal
      features={deployment.features}
      initialResponseFormat={settings.responseFormat}
      initialSystemPrompt={settings.systemPrompt}
      initialTemperature={settings.temperature}
      onSave={handleSaveSettings}
      onClose={handleCloseSettings}
    />
  );
}
```

`colors.background` (`ChatSettingsModalColors`, default `--bg-layer-raised`) recolours the surface. `Popup` portals the modal, so the value travels on the popup overlay (`overlayStyle`). Inside `Input`, pass it as `chatSettings.modalColors`.

### BottomSheetShell

Mobile bottom sheet drawn by the UI kit's `BottomSheet`: an optional header with the title, back and close buttons; Escape, backdrop and close-button dismissal; focus kept inside while open; and page scroll locked. `colors` (`BottomSheetShellColors`) themes the backdrop, panel, title and header divider, and `style` lands on the panel, so custom properties a consumer sets there reach the sheet content.

The sheet portals to the end of `<body>`, so inside a host panel that creates its own stacking context it renders under that panel. Pass `portalId` to portal it into an element of the host's instead. `overlayClassName` and `overlayStyle` reach the backdrop, applied after the `colors` overrides. For host CSS, the panel and backdrop carry the UI kit's stable `dial-kit-bottom-sheet` and `dial-kit-bottom-sheet-overlay` classes.

```tsx
import { BottomSheetShell } from '@epam/ai-dial-conversation-input';

<BottomSheetShell
  isOpen={isSheetOpen}
  title="Select a model"
  closeLabel="Close"
  onClose={handleCloseSheet}
  portalId="host-panel"
>
  {sheetContent}
</BottomSheetShell>;
```

## Hooks

### useComposerSeed / useComposerSeedSource

Holds the one `message`/`messageRevision` pair a composer component
(`Input`, `ConversationInput`) accepts, with an imperative `seedMessage` for
one-shot writes (a picked starter, route state). Pair with
`useComposerSeedSource` for each additional externally revision-tracked
source that should also seed the composer, such as a skill-mention hook's own
message push — whichever source's revision last changed wins.

```tsx
import {
  ConversationInput,
  useComposerSeed,
  useComposerSeedSource,
} from '@epam/ai-dial-conversation-input';

const { message, messageRevision, seedMessage } = useComposerSeed();

useComposerSeedSource(skillMessageRevision, () => seedMessage(skillMessage));

<ConversationInput message={message} messageRevision={messageRevision} ... />;
```

## Public class names

Every composer element a host is likely to restyle carries a stable
`dial-ci-*` class in addition to its internal classes. Target those instead of
hashed CSS-module names, DOM order, or ARIA attributes — all three change
without notice. The names are exported so you never hardcode them:

```tsx
import { CONVERSATION_INPUT_CLASS } from '@epam/ai-dial-conversation-input';

CONVERSATION_INPUT_CLASS.actionRow; // 'dial-ci-action-row'
```

| Class                           | Element                                                           |
| ------------------------------- | ----------------------------------------------------------------- |
| `dial-ci-wrapper`               | The composer's outer bordered container                           |
| `dial-ci-action-row`            | The row holding the textarea, add button, tool chips, and actions |
| `dial-ci-textarea-wrap`         | The textarea cell inside the action row                           |
| `dial-ci-add-cluster`           | The add-attachment button wrapper                                 |
| `dial-ci-tools-chips`           | The tool chips cell inside the action row                         |
| `dial-ci-footer-actions`        | The trailing cluster: model selector, mic, and send/stop buttons  |
| `dial-ci-model-selector-button` | The model selector trigger button, in every presentation          |
| `dial-ci-model-selector-icon`   | The box wrapping the selected deployment's icon in the trigger    |
| `dial-ci-model-selector-caret`  | The trigger's chevron                                             |

`dial-ci-action-row` is absent when `hideActionBar` is set,
`dial-ci-add-cluster` is absent when `hideAddButton` is set, and
`dial-ci-tools-chips` is absent unless `toolsMenuItems` yields at least one
visible tool and `onToolToggle` is supplied.

The model-selector menu carries its own set:

| Class                              | Element                                         |
| ---------------------------------- | ----------------------------------------------- |
| `dial-ci-model-menu`               | The menu root, in all three presentations       |
| `dial-ci-model-menu-search`        | The search row above the deployment list        |
| `dial-ci-model-menu-item`          | Every deployment row, desktop and mobile        |
| `dial-ci-model-menu-item-selected` | The selected row, **additive** to the row class |

`UsageLimitBannerView` carries one:

| Class                  | Element                       |
| ---------------------- | ----------------------------- |
| `dial-ci-usage-banner` | The usage-limit banner's root |

`dial-ci-model-menu` lands on three different presentations, so scope your rule
if you need to distinguish them: the desktop dropdown (a Floating UI portal), a
host-supplied `modelPickerOverlay` dropdown (a `role="dialog"` named by
`modelSelectorLabels.ariaLabel`, since the host panel is more than a menu), and
the mobile bottom sheet (a `role="dialog"`). The portal renders outside the composer's DOM subtree, which
is why the menu needs a class of its own rather than a descendant selector from
`dial-ci-wrapper`.

The portal's stacking order comes from `@epam/ai-dial-ui-kit`'s `--z-overlay`
token, not from this package. When your own overlay or sticky header sits above
the menu, raise the kit's whole overlay ladder instead of overriding `z-[53]`
or `[role='menu']`:

```css
:root {
  --z-overlay: 1000; /* dropdowns sit at +1, tooltips at +2 and +3 */
}
```

The selected row's **check mark has no class from this package**: it is drawn
by `@epam/ai-dial-ui-kit` from the menu item's `mark`, so nothing here owns that
element. The kit gives it `dial-kit-menuitem-check`, exported as
`DIAL_KIT_CLASS.menuItemCheck` — target that, scoped to the row when you need to
distinguish this menu from other kit menus:

```css
.dial-ci-model-menu-item-selected .dial-kit-menuitem-check {
  color: var(--text-accent);
}
```

`dial-ci-model-menu-item` is emitted for deployment rows only — not for
loading skeletons, nor for the single disabled row shown in the empty and error
states. The mobile sheet's rows come from a separate virtualized list and carry
the same row and search classes. Their check is this package's own icon, not
the kit's, so `dial-kit-menuitem-check` does not reach it; it is coloured
`--text-accent` unless `styles.modelMenu.colors.checkIcon` sets it.

Most of this no longer needs a stylesheet — `styles.modelMenu` reaches the
same elements through props (see [ConversationInput](#conversationinput)).

These classes carry no declarations of their own, so they change nothing until
you style them, and they are additive to `className` and `inputClassName` —
those props keep working exactly as before.

### Replacing fragile selectors

| Instead of                                          | Use                                 |
| --------------------------------------------------- | ----------------------------------- |
| `> div:has(textarea)`                               | `.dial-ci-action-row`               |
| `div.ms-auto`                                       | `.dial-ci-footer-actions`           |
| `button[class*='modelSelectorButton']`              | `.dial-ci-model-selector-button`    |
| `.dial-ci-model-selector-button > span:first-child` | `.dial-ci-model-selector-icon`      |
| `.dial-ci-model-selector-button svg:last-child`     | `.dial-ci-model-selector-caret`     |
| `div[role='menu']:has([class*='searchHeader_'])`    | `.dial-ci-model-menu`               |
| `[class*='searchHeader_']`                          | `.dial-ci-model-menu-search`        |
| `[class*='selectedItem_']`                          | `.dial-ci-model-menu-item-selected` |

### Stability

A `dial-ci-*` class is public API: renaming it, removing it, or moving it to a
different element is a breaking change, announced in the release notes and
recorded here with its replacement. The element itself stays free — its Tailwind
utilities, its CSS-module class, and its position in the DOM may all change.

Your own overrides are responsible for direction: the class names are
direction-agnostic and identical under `dir="rtl"`, so use CSS logical
properties (`margin-inline-start`, `inset-inline-end`) rather than physical ones.

The full convention — naming grammar, why not BEM, and the rules these classes
follow — is in
[`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

## Enums

```tsx
import { SendOnEnter } from '@epam/ai-dial-conversation-input';

SendOnEnter.Enter; // Enter submits; Shift+Enter inserts a newline
SendOnEnter.MetaEnter; // ⌘/Ctrl+Enter submits; bare Enter inserts a newline
```

`parseSendOnEnter(value)` normalises a stored preference: it returns `SendOnEnter.MetaEnter` only for that exact value and `SendOnEnter.Enter` for anything else (`null`, a malformed or unknown value). `getSendModifierLabel(platform?)` returns the modifier glyph a host interpolates into its own translated option label: `'⌘'` when the platform matches `/mac/i`, `'Ctrl'` otherwise. Its default reads `navigator.platform || navigator.userAgent` and returns `'Ctrl'` without a `navigator`.

```ts
import {
  getSendModifierLabel,
  parseSendOnEnter,
} from '@epam/ai-dial-conversation-input';

const preference = parseSendOnEnter(localStorage.getItem('sendOnEnter'));
const modifier = getSendModifierLabel(); // '⌘' or 'Ctrl'
```

```tsx
import { ActionRowLayout } from '@epam/ai-dial-conversation-input';

ActionRowLayout.Stacked; // textarea on its own line, controls wrap below (default)
ActionRowLayout.Inline; // add button, textarea and footer actions share one line
```

```tsx
import { UsageLimitBannerSeverity } from '@epam/ai-dial-conversation-input';

UsageLimitBannerSeverity.Warning; // running low — filled warning icon
UsageLimitBannerSeverity.Reached; // limit reached — filled error icon
```

### Action row layout

`actionRowLayout` chooses how `Input` and `ConversationInput` arrange the
textarea and the controls around it. It defaults to `ActionRowLayout.Stacked`,
which is the layout the composer has always had: the textarea takes the whole
first line and the add button, tool chips, and footer actions wrap below it.

```tsx
<ConversationInput
  actionRowLayout={ActionRowLayout.Inline}
  onSend={handleSend}
/>
```

`ActionRowLayout.Inline` puts the add button, the textarea, and the footer
actions on one line. Tool chips are variable-width, so they move to a row of
their own above the action row rather than competing for the line.

The layout applies from the desktop breakpoint (1280px) up, because one line
does not fit a phone — you do not need to branch on viewport yourself. An embed
whose composer is already wide below that width opts the narrower widths in with
`isInlineActionRowAllowedBelowDesktop`:

```tsx
<ConversationInput
  actionRowLayout={ActionRowLayout.Inline}
  isInlineActionRowAllowedBelowDesktop
  onSend={handleSend}
/>
```

On a phone (< 768px) the tool chips collapse into one "Tools: N" summary chip that opens the tools sheet. An embed that is narrow but not a phone, such as a chat overlay in a desktop page, keeps the per-tool chip row with `isToolChipRowAllowedOnPhone`.

The flag affects the action row alone. The add menu and the model picker keep
their bottom-sheet presentation below 768px, independently of this flag, so it
does not turn an embed into
a desktop layout wholesale.

Neither layout uses an `order-*` utility: each renders its children in the
order they appear on screen, so the tab order always matches the visual order.
If you were previously reordering the row from the host with container queries,
drop that override — it desynchronises focus order from what the user sees.

## Building

```sh
npm exec nx build conversation-input
```

## Testing

```sh
npm exec nx test conversation-input
```

## Responsive menu policy

Attachment, tools, add-on and model menus switch from bottom sheets to anchored menus at 768px. Composer layout and Chat Settings destination presentation keep the existing 1280px layout boundary. ModelSelectorBottomSheet accepts optional `searchQuery` and `onSearchQueryChange` for a query shared across presentations; useModelSelector exposes those query controls. Omitting the new sheet inputs preserves local search state.

`onModelPickerOpenChange(open)` reports picker opening and dismissal to the host. Use it to reset host-owned search on dismissal; presentation changes keep the picker open and retain its query.
