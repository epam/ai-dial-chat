# Spec: attachment-input-lib

## Purpose

Specifies the `@epam/ai-dial-attachment-input` library extracted from `libs/conversation-input`. The library owns the attachment display components (`AttachmentCard`, `AttachmentTray`, `AttachmentGroup`, `FileDndOverlay`), the clipboard and lazy-image hooks, and the attachment/MIME utilities that previously lived in `apps/chat`. `libs/conversation-input` keeps the composer-side controls (such as `AddAttachmentButton`) that belong to the input itself rather than to attachment display, and does not re-export the moved symbols — consumers import them from `@epam/ai-dial-attachment-input` directly.

---

## Requirements

### Requirement: Library package exists at libs/attachment-input
The `@epam/ai-dial-attachment-input` package SHALL exist as a standalone library under `libs/attachment-input/` with its own `package.json` (name `@epam/ai-dial-attachment-input`), `tsconfig.json`, `tsconfig.lib.json`, `tsconfig.spec.json`, and `vite.config.mts`. Its Tailwind utilities SHALL be built from the shared workspace theme by `tools/vite-lib-tailwind-utilities.mjs`; the library SHALL NOT carry its own `tailwind.config.js` or `postcss.config.js`. The library SHALL be of type `type:ui` in the Nx workspace and MUST NOT import from `apps/*`, `server-api`, generated API clients, app contexts, auth/session, or routing.

#### Scenario: Library can be built independently
- **WHEN** `npm exec nx build attachment-input` is executed
- **THEN** the build succeeds and outputs compiled JS + type declarations under `libs/attachment-input/dist/`

#### Scenario: Library passes lint and typecheck
- **WHEN** `npm exec nx lint attachment-input` and `npm exec nx typecheck attachment-input` are executed
- **THEN** both targets complete with zero errors

### Requirement: Path alias registered
The TypeScript path alias `@epam/ai-dial-attachment-input/*` → `libs/attachment-input/*` SHALL be registered in `tsconfig.base.json`, and `apps/chat/vite.config.mts` SHALL alias the bare package specifier `@epam/ai-dial-attachment-input` to the library's `src/index.ts`.

#### Scenario: Importing via alias resolves in app
- **WHEN** `apps/chat` or `libs/conversation-input` imports from `@epam/ai-dial-attachment-input`
- **THEN** TypeScript and Vite both resolve the import without error

### Requirement: AttachmentCard exported from new lib
The `AttachmentCard` component, its `AttachmentCardProps` interface, and supporting types (`AttachmentCardColors`, `AttachmentCardTypography`, `AttachmentCardStyles`) SHALL be exported from `libs/attachment-input/src/index.ts`. The component MUST accept all data and callbacks via props with no access to app context.

#### Scenario: AttachmentCard renders in isolation
- **WHEN** `AttachmentCard` is rendered with valid `AttachmentCardProps` (name, contentType, status, onRemove callback)
- **THEN** the card displays the file name, icon, and remove button without crashing

### Requirement: AttachmentTray exported from new lib
The `AttachmentTray` component and `AttachmentTrayProps` interface SHALL be exported from `libs/attachment-input/src/index.ts`.

#### Scenario: AttachmentTray renders multiple cards
- **WHEN** `AttachmentTray` is rendered with an array of attachment data props
- **THEN** it renders one `AttachmentCard` per item without crashing

### Requirement: AttachmentGroup exported from new lib
The `AttachmentGroup` component and its `AttachmentGroupProps` interface (with the styling and label types beside them) SHALL be exported from `libs/attachment-input/src/index.ts`, alongside the `ATTACHMENT_COLLAPSE_THRESHOLD` constant that governs when the group collapses.

`AddAttachmentButton` SHALL NOT move into this library: it is a composer control that opens the host's file picker, not part of attachment display, and it stays in `libs/conversation-input`.

#### Scenario: AttachmentGroup renders a message's attachments
- **WHEN** `AttachmentGroup` is rendered with a list of `DisplayAttachment` values
- **THEN** it renders one `AttachmentCard` per attachment without crashing

#### Scenario: AddAttachmentButton is not part of this library
- **WHEN** `libs/attachment-input/src/index.ts` is inspected
- **THEN** it exports no `AddAttachmentButton`, which remains exported from `@epam/ai-dial-conversation-input`

### Requirement: FileDndOverlay exported from new lib
The `FileDndOverlay` component and `FileDndOverlayProps` interface SHALL be exported from `libs/attachment-input/src/index.ts`.

#### Scenario: FileDndOverlay renders when active
- **WHEN** `FileDndOverlay` is rendered with `isActive={true}`
- **THEN** it renders the drag-and-drop overlay UI

### Requirement: useClipboardPaste exported from new lib
The `useClipboardPaste` hook SHALL be exported from `libs/attachment-input/src/index.ts`. It MUST accept an `onPaste` callback prop and MUST NOT reference app context.

#### Scenario: useClipboardPaste attaches clipboard listener
- **WHEN** a component mounts with `useClipboardPaste` and a paste event fires on the document
- **THEN** the `onPaste` callback is invoked with the pasted file(s)

### Requirement: Attachment utility functions exported from new lib
The following utility functions SHALL be exported from `libs/attachment-input/src/index.ts`, all from `libs/attachment-input/src/utils/attachment.ts`:
- `generateAttachmentId`
- `getAttachmentCardState`
- `getAttachmentIcon`
- `getExtFromContentType`
- `getNameWithoutExtension`
- `mimeTypesToExtensionLabels`
- `isMimeTypeAllowed`

The `useClipboardPaste` and `useLazyImageLoad` hooks (with `LazyImageLoadStatus`) SHALL be exported alongside them.

`mimeTypesToExtensionLabels(types, wildcardLabels?)` SHALL return one comma-separated string. For each concrete MIME value, it SHALL normalize case and ignore MIME parameters, use the uppercased extension from `MIME_TYPE_EXT_MAP` when the normalized value is known, preserve the established `image/jpeg` → `JPEG` label, and otherwise fall back to the uppercased subtype. Wildcards SHALL retain their human-readable group-label behavior.

`MIME_TYPE_EXT_MAP` SHALL cover the 78 unique MIME values in MDN's [Common media types](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/MIME_types/Common_types) table as retrieved on 2026-09-02, choosing one canonical extension when multiple extensions share one MIME value. Existing project-specific aliases MAY remain in addition to that baseline.

#### Scenario: isMimeTypeAllowed returns correct result
- **WHEN** `isMimeTypeAllowed` is called with a MIME type and an allowlist array
- **THEN** it returns `true` if the MIME type matches an allowed entry, `false` otherwise

#### Scenario: getAttachmentCardState handles an attachment missing name
- **WHEN** `getAttachmentCardState` is called with an attachment whose `name` is `undefined` or `null` (a non-conformant runtime payload) and no usable `contentType`
- **THEN** it returns without throwing, with `typeLabel` falling back to an empty string

#### Scenario: mimeTypesToExtensionLabels converts MIME types
- **WHEN** `mimeTypesToExtensionLabels` is called with an array of MIME type strings
- **THEN** it returns one comma-separated string of human-readable extension labels

#### Scenario: Structured MIME types use canonical extension labels
- **WHEN** `mimeTypesToExtensionLabels` is called with `['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.amazon.ebook', 'application/epub+zip', 'font/woff2']`
- **THEN** it returns `"DOCX, AZW, EPUB, WOFF2"`

### Requirement: Upload constants exported from new lib
The upload constraint constants (e.g. `MAX_UPLOADS_PER_MINUTE`) SHALL live in `libs/attachment-input/src/constants/upload.ts` and be exported from the package root `libs/attachment-input/src/index.ts`. `libs/conversation-input` has no `upload.ts` of its own.

#### Scenario: Constants accessible from the package root
- **WHEN** a consumer imports `MAX_UPLOADS_PER_MINUTE` from `@epam/ai-dial-attachment-input`
- **THEN** the constant values are accessible and correctly typed

### Requirement: Attachment symbols are imported from their owning package
Every consumer SHALL import `AttachmentCard`, `AttachmentTray`, `AttachmentGroup`,
`FileDndOverlay`, `getAttachmentIcon`, and `AttachmentGroupProps` from
`@epam/ai-dial-attachment-input`, the package that owns them.
`libs/conversation-input/src/index.ts` SHALL NOT re-export them.

A library that renders any of those components SHALL declare
`@epam/ai-dial-attachment-input` in its own `dependencies` (so a host installs one package, per the
`libs-manifest.md` install rule) and mark it external in its bundler config, rather than reaching it
transitively through `@epam/ai-dial-conversation-input`. A library that no longer imports anything
from `@epam/ai-dial-conversation-input` SHALL not declare it.

#### Scenario: Attachment components resolve from the owning package
- **WHEN** `conversation-messages`, `source-panel`, or `apps/chat` renders an attachment component
- **THEN** it imports the component from `@epam/ai-dial-attachment-input`, and the import from
  `@epam/ai-dial-conversation-input` does not resolve that name

#### Scenario: The dependency the re-export hid is declared
- **WHEN** `@epam/ai-dial-conversation-messages` or `@epam/ai-dial-source-panel` is built
- **THEN** each declares `@epam/ai-dial-attachment-input` under `dependencies` and marks it
  external, its TypeScript project references include `attachment-input`, and neither declares
  `@epam/ai-dial-conversation-input`, which it no longer imports

### Requirement: apps/chat attachment MIME helpers moved into the library
All `apps/chat` files that previously imported from `apps/chat/src/utils/attachment-mime` SHALL import the same helpers from `@epam/ai-dial-attachment-input`, where they live in `libs/attachment-input/src/utils/attachment.ts` together with the rest of the attachment utilities rather than in a separate MIME module. The original `attachment-mime.ts` file SHALL NOT exist under `apps/chat/src/utils/`.

#### Scenario: apps/chat typechecks after the move
- **WHEN** `npm exec nx typecheck chat` is executed after the migration
- **THEN** typecheck completes with zero errors related to those imports

#### Scenario: The app no longer owns the module
- **WHEN** `apps/chat/src/utils/` is inspected
- **THEN** it contains no `attachment-mime.ts`

### Requirement: AttachmentCard renders audio attachments as a standard file tile

`AttachmentCard` SHALL NOT render an inline `<audio>` player. An attachment with `attachment.type === AttachmentType.Audio` SHALL render through `FileAttachment`, using the same standard square tile, glyph, type label, and action buttons as any other non-previewable attachment. Playback is the host's responsibility, reached through the card's `onClick` (for example by opening the attachment canvas).

#### Scenario: Audio attachment renders as a file tile

- **WHEN** `AttachmentCard` is rendered with `attachment.type === AttachmentType.Audio`
- **THEN** no `<audio>` element is present in the DOM
- **AND** the attachment renders as a standard square file tile

---

### Requirement: Attachment tile action buttons are hidden until the tile is hovered or keyboard-focused

Both attachment tile variants — `FileAttachment` and `ImageAttachment`, the only two the library renders — SHALL apply the Tailwind named group `group/attachment-tile` to their root element. The shared `ActionButton` in `libs/attachment-input/src/components/AttachmentCard/Attachments/Actions.tsx` (used by `DownloadAction`, `RemoveAction`, `ReloadAction`, `OpenLinkAction`) SHALL render with `opacity-0` by default, becoming fully opaque via `group-hover/attachment-tile:opacity-100`, `group-focus-visible/attachment-tile:opacity-100`, and `group-has-[:focus-visible]/attachment-tile:opacity-100` — the last so a keyboard user tabbing directly to the button also reveals it, per the keyboard-parity rule for hover-only affordances. A mouse click alone does not reveal them. `RemoveAction` is additionally visible below the desktop breakpoint (`mobile:opacity-100`), and while the attachment uploads (`isAlwaysVisible`).

The buttons sit over the tile name rather than in a reserved gutter, so each is painted opaque in the tile's current background (default, hover, selected layered over the base, or error). Every such rule is scoped under the tile class, because a single-class rule ties with the kit's transparent `StaticIconButton` background and loses on stylesheet order.

The tile draws a 1px focus ring (`outline-1 outline-offset-1 focus-visible:outline`, from `ATTACHMENT_TILE_FOCUS_RING_CLASS`) on its own keyboard focus. A non-interactive tile with exactly one action also draws it while that action has keyboard focus and drops the kit's ring around the button, so one ring marks one focus target; any other tile leaves each action its own ring. Only an interactive tile (one with `onClick` or an applicable `onExpand`) shifts its background on hover. While an image attachment uploads, `ImageAttachment` renders the same indeterminate `role="progressbar"` overlay as `FileAttachment` and suppresses its download action.

`ImageAttachment`'s `DownloadAction`/`RemoveAction` additionally receive `styles.imageActionButton`, which renders a persistent light background/icon-color chip (backed by `--ai-tile-hover-icon-bg`/`--ai-tile-hover-icon-color`), including on a selected tile, so the button stays legible against arbitrary image content once revealed. On `FileAttachment`, `--ai-tile-hover-icon-bg` overrides the tile-matching background in every state except error.

#### Scenario: Action buttons are invisible on an unhovered, unfocused tile

- **WHEN** an attachment tile is rendered with `onDownload`/`onRemove` and is neither hovered nor focused
- **THEN** the action button(s) have `opacity-0`

#### Scenario: Hovering or focusing the tile reveals its action buttons

- **WHEN** the user hovers the tile, or moves keyboard focus to any focusable descendant of the tile (including the action button itself)
- **THEN** the action button(s) become fully opaque

#### Scenario: Image tile action buttons render with a persistent background chip

- **WHEN** `ImageAttachment`'s `DownloadAction`/`RemoveAction` are revealed via hover or focus
- **THEN** they render with the `imageActionButton` background/color chip, independent of whether the cursor is directly over the button

---

### Requirement: AttachmentCard, AttachmentGroup, and MessageBubble support a selected-tile visual state

`AttachmentCardProps`, `FileAttachmentProps`, and the inline `ImageAttachmentProps` interface in `libs/attachment-input` SHALL each accept an optional `isSelected?: boolean`. When `true`, the tile SHALL apply the standalone `.selected` CSS module class (`libs/attachment-input/src/components/AttachmentCard/Attachments/Attachment.module.scss`), which sets `background`/`border-color` via `--ai-tile-bg-selected`/`--ai-tile-border-selected` (each falling back through a themed token to a hex default). `.selected` is kept independent of `.tile` so it composes with either tile variant rather than being coupled to the shared tile shape.

`AttachmentGroupProps` SHALL accept an optional `selectedAttachmentId?: string`. `AttachmentGroup` SHALL compute `isSelected={attachment.id === selectedAttachmentId}` for each rendered `AttachmentCard`. This comparison is `DisplayAttachment.id`-based, so it is only correct when the caller guarantees `selectedAttachmentId` is scoped to the same attachment list `AttachmentGroup` is rendering (see the message-scoped key below) — `DisplayAttachment.id` is derived from content (`dto.url ?? dto.data ?? dto.title`, see `messageAttachmentToDisplayAttachment`), not a globally unique generated ID, so the same value can legitimately recur across different messages (e.g. the same file attached twice in a conversation).

`BaseMessageBubbleProps` (`libs/conversation-messages/src/models/message-bubble.ts`) SHALL accept the same optional `selectedAttachmentId?: string`, forwarded by `UserMessageBubble` and `AssistantMessageBubble` to their `AttachmentGroup`. This prop is always a raw `DisplayAttachment.id` scoped to the single message's own attachment list — never the app-level composite key described below — so lib code never needs to know about message indices.

At the app layer, `AttachmentCanvasContextValue` (`libs/attachment-canvas`) SHALL track `attachmentId: string | undefined` — an opaque caller-supplied key identifying whatever is currently displayed in the canvas — set by `openCanvas`/`openCanvasLoading`'s optional third/second `attachmentId` parameter and cleared by `closeCanvas`. The lib itself SHALL NOT assume any structure for this key; it is purely stored and returned.

The `openAttachmentCanvas(attachment, canvasAttachmentId?, shouldCommit?)` function returned by `useOpenAttachmentCanvas` (in `libs/attachment-canvas`, constructed with content resolvers and options) SHALL accept an optional second parameter used as the tracked key instead of `attachment.id`, defaulting to `attachment.id` when omitted (non-message callers — the edit-message tray, `ConversationSourcesPanel` — rely on this default). The optional third `shouldCommit` guard (`ShouldCommitCanvas`) is checked before each canvas write, so a stale in-flight open neither replaces newer content nor closes a canvas it no longer owns. `ConversationView.tsx`'s `handleMessageAttachmentClick(attachment, messageIndex)` SHALL call `openAttachmentCanvas` with the composite key `` `${messageIndex}:${attachment.id}` ``, so that two different messages containing content-identical attachments (same derived `id`) never collide.

`ConversationView.tsx` SHALL read this composite key back from `useAttachmentCanvas().attachmentId` and pass it to each `ConversationMessageItem` as `selectedAttachmentKey`. `ConversationMessageItem` SHALL derive a message-scoped `selectedAttachmentId` by checking whether `selectedAttachmentKey` starts with `` `${index}:` `` (its own message index) and, if so, stripping that prefix; otherwise it passes `undefined`. Only the matching message's `MessageBubble` receives a defined `selectedAttachmentId` — every other message's `ConversationMessageItem` computes `undefined` for the same global key, so no other message's tile can render as selected even if one of its attachments shares the same content-derived `id`.

#### Scenario: Attachment tile shows selected styling when its ID matches within its own message

- **WHEN** `AttachmentGroup` is rendered with `selectedAttachmentId` equal to one of its attachments' `id`
- **THEN** that attachment's tile carries the `.selected` class and no other tile in the same group does

#### Scenario: Opening an attachment in the canvas marks its tile selected

- **WHEN** the user clicks a message attachment and the canvas panel opens with that attachment's content
- **THEN** the same attachment's tile in the same message renders with the selected visual state

#### Scenario: Duplicate content-derived IDs across different messages do not cross-select

- **WHEN** two different messages each contain a `DisplayAttachment` with the same derived `id` (e.g. the identical file attached in both), and the user opens the canvas from the first message's tile
- **THEN** only the first message's tile renders as selected; the second message's tile with the matching `id` does NOT render as selected

#### Scenario: Closing the canvas clears the selected state

- **WHEN** the canvas panel is closed (`closeCanvas`)
- **THEN** `attachmentId` becomes `undefined`, `selectedAttachmentKey` becomes `undefined` for every message, and no attachment tile renders as selected

---

### Requirement: All existing tests pass
All existing tests in `libs/conversation-input` and `apps/chat` that cover the moved code SHALL continue to pass without modification (other than updating import paths as needed).

#### Scenario: attachment-input tests pass
- **WHEN** `npm exec nx test attachment-input` is executed
- **THEN** all tests pass

#### Scenario: conversation-input tests still pass
- **WHEN** `npm exec nx test conversation-input` is executed after the migration
- **THEN** all tests that previously passed continue to pass

### Requirement: A selected clickable attachment tile exposes its state as aria-pressed

When `AttachmentCard` (and so `FileAttachment` and `ImageAttachment`) receives both an `onClick` and a defined `isSelected`, the tile's interactive element SHALL expose `aria-pressed` equal to `isSelected`. The selected styling is not enough on its own: a state carried only by a CSS class is invisible to assistive technology. A tile with no `onClick`, or with `isSelected` left `undefined`, SHALL render no `aria-pressed` attribute, so tiles that are not toggles are unchanged. A pasted-text tile that expands instead of calling `onClick` is not a toggle either, and renders none.

#### Scenario: Selected tile is pressed

- **WHEN** a clickable `AttachmentCard` renders with `isSelected={true}`
- **THEN** its interactive element has `aria-pressed="true"`

#### Scenario: Unselected clickable tile is not pressed

- **WHEN** a clickable `AttachmentCard` renders with `isSelected={false}`
- **THEN** its interactive element has `aria-pressed="false"`

#### Scenario: Tile without a selected state

- **WHEN** an `AttachmentCard` renders with an `onClick` and no `isSelected`
- **THEN** its interactive element has no `aria-pressed` attribute

#### Scenario: Tile without a click handler

- **WHEN** an `AttachmentCard` renders with `isSelected={true}` and no `onClick`
- **THEN** it has no `aria-pressed` attribute

#### Scenario: Expandable pasted tile

- **WHEN** a pasted-text `AttachmentCard` renders with `onExpand`, `onClick` and `isSelected={true}`
- **THEN** its interactive element is the expand button and has no `aria-pressed` attribute

### Requirement: An image tile shows a kit skeleton while its preview loads

`ImageAttachment` (`libs/attachment-input/src/components/AttachmentCard/Attachments/Image.tsx`) SHALL follow the `loading-skeletons` capability for its preview. Each tile is its own load: the tile, which is the image's slot, SHALL hold one kit `SkeletonShimmer` around a `SkeletonTone.Sunken` block that fills it, timed by `useSkeletonTiming(isPreviewLoading, { crossfade: true })`, where the preview is loading until `useLazyImageLoad` reports `LazyImageLoadStatus.Loaded` or `LazyImageLoadStatus.Error`. A preview that settles within `SKELETON_DELAY_MS`, as a cached one does, SHALL draw no skeleton. The `<img>` SHALL stay mounted for the whole load (the browser loads only an image in the DOM), transparent until the preview is shown and then faded in with `contentClassName` while the leaving skeleton fades out over it; the tile SHALL add no transition of its own. While the file uploads, the upload spinner is the primary indicator and the shimmer SHALL be static (`active={false}`). A preview that fails to load SHALL settle on a crossed-out photo icon (`IconPhotoOff`, coloured by `AttachmentCardColors.placeholderIcon`), not on the skeleton. `AttachmentCardLabels.loadingLabel` (default `'Loading image'`, forwarded by `AttachmentTray` labels and by `conversation-input`'s `imageLoadingLabel` in the composers, which the app fills with `t(AttachmentsI18nKeys.ImageLoadingLabel)`) SHALL be the shimmer's announcement, set only while the skeleton is drawn. A list of many tiles SHALL announce once instead: when `AttachmentCardProps.onPreviewSkeletonChange` is given, the tile reports whether its skeleton is drawn and announces nothing itself, and the list announces its label from one always-mounted status region while `usePreviewSkeletonAnnouncement` (`libs/attachment-input/src/hooks/usePreviewSkeletonAnnouncement.ts`) reports a drawn skeleton. `AttachmentGroup` does so with `AttachmentGroupLabels.loadingLabel` (filled in message history from `conversation-messages`' `MessageBubbleLabels.attachmentImageLoadingLabel`), a stage's attachment row with `StagesPanelLabels.attachmentImageLoadingLabel`, and each files section of the sources panel with `ConversationSourcesPanelLabels.attachmentImageLoadingLabel`; the app fills all of them with `t(AttachmentsI18nKeys.ImageLoadingLabel)`, so opening a conversation with many images queues one announcement per message, stage or section, not one per tile.

#### Scenario: A cached preview does not flash a skeleton

- **WHEN** an image tile's preview loads within `SKELETON_DELAY_MS`
- **THEN** no skeleton is drawn and nothing is announced

#### Scenario: A slow preview crossfades in

- **GIVEN** an image tile's skeleton has been drawn
- **WHEN** the preview loads
- **THEN** the skeleton stays for `SKELETON_MIN_DURATION_MS`, then fades out over the preview as it fades in

#### Scenario: A broken preview is not a skeleton

- **WHEN** an image tile's preview fails to load
- **THEN** the tile shows the broken-image icon and no busy skeleton

#### Scenario: One moving indicator during upload

- **WHEN** an image is uploading and its preview has not loaded
- **THEN** the upload spinner moves and the skeleton under it is static
