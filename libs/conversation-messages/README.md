# @epam/ai-dial-conversation-messages

Message display components for rendering conversation history — user, assistant, and status bubbles with an actions bar and attachments.

## Overview

`@epam/ai-dial-conversation-messages` provides the visual building blocks for rendering a chat transcript. It solves the problem of consistently displaying messages from different roles — users, assistant, and system — without duplicating bubble layout, markdown rendering, or action toolbar logic across every view that needs a conversation thread. Each role has a dedicated bubble component: `UserMessageBubble` renders markdown (with raw HTML kept literal) with collapse-on-overflow and optional attachments, `AssistantMessageBubble` renders streaming markdown with code blocks, quick-reply starters, a deployment icon, and a slot for extra content such as a stages panel, and `StatusMessageBubble` renders a full-width info banner for in-timeline notices like a model switch. The `MessageActions` toolbar provides role-appropriate actions in a consistent position relative to any bubble — copy, edit, and delete for user messages, regenerate, copy, and like/dislike for assistant messages. All components accept `styles` overrides so host applications can theme the transcript area without forking the components.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-conversation-messages": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-conversation-messages/styles.css';
```

## Peer Dependencies

- `react`
- `react-dom`
- `@epam/ai-dial-chat-shared`
- `@epam/ai-dial-ui-kit`

## Components

`MessageBubble`, `UserMessageBubble` and `AssistantMessageBubble` accept an optional
`contentRef?: React.Ref<HTMLDivElement>`. It points to the rendered text wrapper,
excluding attachment trays, actions and host `beforeContent`/`afterContent` slots.
Hosts can use it to scope native text-selection interactions; selection policy and
file upload remain host responsibilities. Embedded Markdown controls can still be
descendants, so hosts must exclude interactive controls from eligible selections.

### MessageSelectionReply

Renders a viewport-clamped Reply action beside a native text selection. The host owns
selection eligibility, file creation, upload and localization; pass translated labels
through `labels` and unmount the action by omitting `rect`.

Pass `portalContainer` when the chat lives in a modal dialog or a container with
its own theme. The destination must belong to the same document as the message
bodies and retain viewport coordinates for fixed-position children (avoid a
transformed ancestor). It defaults to `document.body`; `null` defers rendering
until the host container is mounted. Both the action and its live status region
are portaled into this destination.

`styles` accepts `colors` (`background`, `hoverBackground`, `text`),
`typography.fontClassName` (defaults to `dial-small-text`), `className` for the
floating root and `buttonClassName` for the button. Colors use the host's
`--bg-layer-raised`, `--bg-layer-base` and `--text-primary` tokens when omitted,
with opaque light-theme fallbacks. The exported types are
`MessageSelectionReplyProps`, `MessageSelectionReplyLabels`,
`MessageSelectionReplyStyles`, `MessageSelectionReplyColors` and
`MessageSelectionReplyTypography`.

```tsx
import { MessageSelectionReply } from '@epam/ai-dial-conversation-messages';

<MessageSelectionReply
  rect={selection?.rect}
  actionRef={actionRef}
  onReply={onReply}
  addedRevision={addedRevision}
  labels={{
    reply: t('chat.reply'),
    selectionAvailable: t('chat.replySelectionAvailable'),
    attachmentAdded: t('chat.replyAttachmentAdded'),
  }}
/>;
```

For a complete hook, message body, action and upload composition, see
[useMessageSelectionReply](../chat-hooks/README.md#usemessageselectionreply).

### UserMessageBubble

Renders a user message with optional attachments. The text renders as markdown through the same pipeline as `AssistantMessageBubble` (code blocks, lists, tables, links, `$$` math), except that raw HTML in the text is shown as literal characters rather than parsed. Long messages collapse to `collapsedLineCount` lines (default `10`) behind a toggle; the measured height includes code blocks and tables.

The markdown presentation props are shared with the assistant bubble: `markdownClassNames`, `markdownUrlTransform`, `codeBlockTheme`, `tableOnOpenInCanvas`, and the code-block, table and formula labels on `labels` (`UserMessageBubbleLabels`, which extends `MarkdownContentLabels`). The bubble takes no `markdownComponents` and no `responseFormat`: user text always renders as markdown.

Pass `textSegments` (a `TextSegment[]` from `@epam/ai-dial-chat-shared`) to render inline elements such as skill-mention chips at their text position. String entries are markdown source; each `{ text, node }` entry renders `node` at its position in the markdown output, or its literal `text` inside code and link text. `text` is still required alongside `textSegments`: it stays the identity input for the collapse state. With no `textSegments`, `text` renders as markdown directly.

```tsx
import type { TextSegment } from '@epam/ai-dial-chat-shared';
import {
  UserMessageBubble,
  BubblePosition,
} from '@epam/ai-dial-conversation-messages';

const messageTextSegments: TextSegment[] = [
  { text: '/review', node: <SkillChip key="review" name="review" /> },
  ' this `diff`, please',
];

<UserMessageBubble
  text="/review this `diff`, please"
  position={BubblePosition.Bottom}
  attachments={message.attachments}
  textSegments={messageTextSegments}
  markdownUrlTransform={resolveMarkdownUrl}
  codeBlockTheme={codeBlockTheme}
  onAttachmentClick={handleAttachmentClick}
  onDownloadAll={handleDownloadAll}
  labels={{
    attachmentClickLabel: 'Open in canvas',
    attachmentDownloadLabel: 'Download file',
    codeBlockCopyLabel: 'Copy code',
  }}
  actions={{ onEdit: handleEdit, onDelete: handleDelete }}
/>;
```

Both bubbles forward their attachment labels to `AttachmentGroup`: `labels.attachmentClickLabel` names an interactive tile (rendered when `onAttachmentClick` is given) and `labels.attachmentDownloadLabel` names each file tile's own download button (rendered when `onDownloadAll` is given; default `'Download attachment'`). Pass two distinct, translated strings when the tile does something other than download, so the two buttons stay distinguishable to assistive technology. `labels.attachmentImageLoadingLabel` (default `'Loading image'`) reaches the group as its `loadingLabel`: an image tile announces it while its preview skeleton is drawn. `isAttachmentDownloadable` is forwarded too: an attachment it rejects (e.g. a folder) gets no download button and is left out of "download all".

`labels.attachmentLabels` (`AttachmentGroupLabels`) carries the group's remaining texts so a message shows no English default: the region name (`ariaLabel`, default `'Attachments'`), `downloadAllLabel` (`'Download all'`), the count header `getHeaderLabel(count)` (English `'N attachment(s)'`; pass a plural-aware formatter), the type names (`promptLabel`, `pastedLabel`, `imageLabel`) and the error titles of a failed tile (`genericErrorLabel`, `errorReasonLabels`). Its type, `MessageAttachmentGroupLabels`, leaves out the five texts the `attachment*` labels own, so each text has one owner.

### AssistantMessageBubble

Renders an assistant message as markdown. Set `isStreaming` while the response is still arriving so newly appended text reveals smoothly. Use `markdownComponents` to inject custom renderers (for example citation markers from `@epam/ai-dial-quotations`), `markdownClassNames` to pick the markdown type scale (`COMPACT_MARKDOWN_CLASS_NAMES` from `@epam/ai-dial-chat-shared` drops the body copy one step for narrow viewports), `markdownUrlTransform` to rewrite markdown `href`/`src` values (for example mapping DIAL `files/{bucket}/{path}` ids to host download URLs), `afterContent` to place a stages panel between the text and the actions bar, and `beforeContent` to render host-supplied content overlaid at the inline-start of the first markdown block's first line, which indents past the measured slot width so the text word-flows after it (e.g. one or more used-skill chips — `beforeContent` may itself be an array of elements); while there is no text — the streaming placeholder case — the slot renders in flow above it, and an assistant message with no text at all renders the slot on its own line.

Pass `responseFormat` to follow the conversation's response-format setting.
`ResponseFormat.PlainText` (from `@epam/ai-dial-chat-shared`) renders the body
verbatim — no Markdown pipeline, so a table, a heading, or `**bold**` reaches
the reader as the model wrote it and can be pasted into an e-mail or a ticket
unchanged. The markdown-only props (`markdownComponents`,
`markdownUrlTransform`, the table action labels) stop applying in that mode;
only `markdownClassNames`' `p` entry is still read, so both formats stay on
one type scale. It defaults to `ResponseFormat.Markdown`.

Assistant tables receive copy/download controls when their table action labels
(`tableCopyLabel`, `tableCopiedLabel`, and `tableDownloadCsvLabel`) are
supplied; each control has a UI-kit tooltip with its localized label. The bubble forwards
`labels.tableDownloadFilename`, `labels.tableScrollRegionAriaLabel` and
`labels.mathScrollRegionAriaLabel` to the markdown viewer, along with the
code-block labels (`codeBlockCopyLabel`, `codeBlockCopiedLabel`,
`codeBlockDownloadLabel`), and hides the table actions while `isStreaming` is true.
Set `tableOnOpenInCanvas` together with `labels.tableOpenInCanvasLabel` to add
an "Open in Canvas" action that receives the table serialized as Markdown
when activated — omitting either one hides the action.

```tsx
import { COMPACT_MARKDOWN_CLASS_NAMES } from '@epam/ai-dial-chat-shared';
import { AssistantMessageBubble } from '@epam/ai-dial-conversation-messages';

<AssistantMessageBubble
  text={message.content}
  isStreaming={isStreaming}
  markdownComponents={citationComponents}
  markdownClassNames={COMPACT_MARKDOWN_CLASS_NAMES}
  markdownUrlTransform={resolveMarkdownUrl}
  afterContent={<StagesPanel stages={stages} isStreaming={isStreaming} />}
  // The stages already show progress, so skip the "Thinking" line above them.
  hasThinkingPlaceholder={stages.length === 0}
  starters={starters}
  onSelectStarter={handleSelectStarter}
  // Read-only transcripts keep the buttons visible but inert.
  isStarterSelectionDisabled={isReadOnly}
  deploymentIconUrl={deployment.iconUrl}
  deploymentDisplayName={deployment.displayName}
  labels={{
    codeBlockCopyLabel: 'Copy code',
    codeBlockCopiedLabel: 'Copied!',
    codeBlockDownloadLabel: 'Download code',
    tableCopyLabel: 'Copy',
    tableCopiedLabel: 'Copied!',
    tableDownloadCsvLabel: 'Download as CSV',
    tableOpenInCanvasLabel: 'Open in canvas',
    tableDownloadFilename: 'table.csv',
    tableScrollRegionAriaLabel: 'Scrollable table',
    mathScrollRegionAriaLabel: 'Scrollable formula',
  }}
  tableOnOpenInCanvas={handleTableOpenInCanvas}
  actions={{
    role: MessageRole.Assistant,
    onRegenerate: handleRegenerate,
    onCopy: handleCopy,
    onLike: handleLike,
    onDislike: handleDislike,
    activeRating: message.rating,
  }}
/>;
```

### StatusMessageBubble

Full-width info banner shown in the timeline when the active deployment changes. `labels.bodyText` is required; `labels.titleText` defaults to `'Model switched.'`.

```tsx
import { StatusMessageBubble } from '@epam/ai-dial-conversation-messages';

<StatusMessageBubble
  labels={{ bodyText: 'The model has been switched from GPT to Imagen.' }}
/>;
```

### MessageBubble

Role-dispatching wrapper — `AssistantMessageBubbleProps` plus the user-only fields (`position`, `collapsedLineCount`, `textSegments`) and a required `role`. Use it when the caller iterates a mixed transcript and does not want to branch itself; reach for the specialised bubbles when the role is already known. `beforeContent`, `markdownComponents` and `responseFormat` are forwarded only to the assistant bubble; `textSegments` is forwarded only to the user bubble (status messages ignore all of them). The shared markdown props (`markdownClassNames`, `markdownUrlTransform`, `codeBlockTheme`, `tableOnOpenInCanvas`) reach both bubbles.

```tsx
import { MessageBubble } from '@epam/ai-dial-conversation-messages';

<MessageBubble role={message.role} text={message.content} />;
```

Pass `timestamp` (the message's ISO send time) to show a relative time (`3 hours ago`) with the full date and time in a tooltip. The time:

- sits on the outer edge of the actions row: before the buttons of a user message, after those of an assistant response;
- appears while the bubble is hovered or holds keyboard focus, and is always shown on devices without hover;
- refreshes every minute.

`locale` sets the BCP 47 locale for the wording and the date; it defaults to the runtime default. `styles.timestampClassName` replaces the default `'dial-small-text'` typography; `styles.colors.timestampText` sets its color (defaults to `--text-secondary`). Formatting uses `Intl`, so no labels are needed.

```tsx
import { MessageBubble } from '@epam/ai-dial-conversation-messages';

<MessageBubble
  role={message.role}
  text={message.content}
  timestamp={message.timestamp}
  locale={language}
/>;
```

### ConversationStartTimestamp

Centered label for when a conversation started:

- `Today 11:51 AM` or `Yesterday 3:24 PM`, by local calendar day;
- otherwise the full date and time (`Sep 20, 2026, 10:15 AM`).

It renders nothing for a missing or unparsable `timestamp`. Time and date come from `Intl` in `locale`. The `labels.today` and `labels.yesterday` templates receive the localized time and default to English. The host decides _when_ to show the label (for example, not for a conversation the user has just created). `className` sets typography (defaults to `'dial-small-text'`); `colors.text` (`ConversationStartTimestampColors`) sets the color, defaulting to `--text-secondary`.

```tsx
import { ConversationStartTimestamp } from '@epam/ai-dial-conversation-messages';

<ConversationStartTimestamp
  timestamp={conversation.messages[0].timestamp}
  locale={language}
  labels={{
    today: (time) => t('conversation.startedToday', { time }),
    yesterday: (time) => t('conversation.startedYesterday', { time }),
  }}
/>;
```

### NegativeFeedbackModal

Popup shown before a dislike is sent. The user picks a required `NegativeFeedbackCategory` and, when `isCommentEnabled` (default `true`), types an optional comment. `onSubmit` receives the rating comment: the category value, followed by `: <comment>` when one was typed (`'Incomplete response: Too short'`). The host mounts it while a dislike is pending and sends the comment with the rating. Category values are fixed English strings; `labels.categoryLabels` only changes what is shown.

```tsx
import {
  NegativeFeedbackCategory,
  NegativeFeedbackModal,
} from '@epam/ai-dial-conversation-messages';

{
  pendingDislikeIndex != null && (
    <NegativeFeedbackModal
      onClose={() => setPendingDislikeIndex(null)}
      onSubmit={(comment) =>
        rateMessage(pendingDislikeIndex, MessageRating.Dislike, comment)
      }
      isCommentEnabled={isDislikeCommentEnabled}
      labels={{
        title: t('rate.negativeFeedbackTitle'),
        sendLabel: t('buttons.send'),
        categoryLabels: {
          [NegativeFeedbackCategory.UiBug]: t('rate.feedbackCategories.uiBug'),
        },
      }}
    />
  );
}
```

| Label                | Default                                       |
| -------------------- | --------------------------------------------- |
| `title`              | `'Send negative feedback'`                    |
| `feedbackTypeLabel`  | `'What type of feedback you want to give?'`   |
| `selectPlaceholder`  | `'Select'`                                    |
| `commentPlaceholder` | `'Type an optional comment to your feedback'` |
| `sendLabel`          | `'Send'`                                      |
| `categoryLabels`     | each category's own value                     |

### MessageActions

Toolbar with per-message actions. `role` selects the action set: `MessageRole.User` (the default) shows Copy/Edit/Delete, any other role shows Regenerate/Copy/Like/Dislike. Usually passed to a bubble through its `actions` prop rather than rendered directly.

`onCopy` applies to both roles; each button renders only when its handler is passed. The user-role Copy button takes its tooltip from `labels.tooltips.copyMessage`, its accessible name from `labels.ariaLabels.copyMessage` (both default to "Copy message"), and announces `labels.ariaLabels.copiedMessageStatus` (default "Message copied to clipboard") after a click. The library never touches the clipboard — the host performs the copy inside `onCopy`.

```tsx
import { MessageRole } from '@epam/ai-dial-chat-shared';
import { MessageActions } from '@epam/ai-dial-conversation-messages';

<MessageActions
  role={MessageRole.User}
  onCopy={() => void navigator.clipboard.writeText(message.content)}
  onEdit={handleEdit}
  onDelete={handleDelete}
  labels={{
    tooltips: { copyMessage: 'Copy message', copied: 'Copied!' },
    ariaLabels: {
      copyMessage: 'Copy message',
      copiedMessageStatus: 'Message copied to clipboard',
    },
  }}
/>;
```

`leadingContent` renders host content at the start of the toolbar row, before the buttons, and `trailingContent` at its end, after them — for example a send time with its own tooltip. The library does not format or style either; the host passes a ready element. The toolbar renders when either slot is set even if no action handler is passed.

```tsx
import { MessageActions } from '@epam/ai-dial-conversation-messages';

<MessageActions
  onCopy={handleCopy}
  leadingContent={<time dateTime={message.timestamp}>{relativeTime}</time>}
/>;
```

`isDisabled` disables every button in the toolbar — pass it while a response is generating so the actions cannot be triggered mid-stream.

```tsx
import { MessageActions } from '@epam/ai-dial-conversation-messages';

<MessageActions
  role={MessageRole.Assistant}
  onRegenerate={handleRegenerate}
  onCopy={handleCopy}
  onCopyMarkdown={handleCopyMarkdown}
  onLike={handleLike}
  onDislike={handleDislike}
  activeRating={activeRating}
  isAlwaysVisible={isMobile}
  isDisabled={isStreaming}
/>;
```

## Public class names

The bubbles carry stable `dial-cm-*` classes in addition to their internal
classes. Target those instead of hashed CSS-module names or ARIA attributes.
The names are exported so you never hardcode them:

```tsx
import { CONVERSATION_MESSAGES_CLASS } from '@epam/ai-dial-conversation-messages';

CONVERSATION_MESSAGES_CLASS.userBubble; // 'dial-cm-user-bubble'
```

| Class                       | Element                                         |
| --------------------------- | ----------------------------------------------- |
| `dial-cm-user-bubble`       | The user message's bubble                       |
| `dial-cm-assistant-content` | The assistant message's streamed content region |

`dial-cm-user-bubble` is emitted only when the bubble renders — a message with
no `text` has no bubble at all (this holds even when `textSegments` is passed,
since a `textSegments`-carrying message always has non-empty `text`). It is
additive to `styles.bubbleClassName`, which keeps working exactly as before.

`styles.attachmentGroupStyles` is forwarded to the message's `AttachmentGroup` (`AttachmentGroupStyles` from `@epam/ai-dial-attachment-input`), e.g. `{ listClassName: 'grid grid-cols-3', className: 'max-w-full' }`; its `className` is merged after the user bubble's default `max-w-[640px]`.

These classes carry no declarations of their own, so they change nothing until
you style them.

### Replacing fragile selectors

| Instead of                 | Use                              |
| -------------------------- | -------------------------------- |
| `[class*='userBubble']`    | `.dial-cm-user-bubble`           |
| `[aria-live='polite']`     | `.dial-cm-assistant-content`     |
| `[aria-live='polite'] pre` | `.dial-cm-assistant-content pre` |

`aria-live` is an accessibility contract, not a styling one — using it as a
selector pressures this package to keep an ARIA attribute frozen on a
particular element. Use the class.

**Fenced code blocks have no class of their own.** They are rendered by
`MarkdownCodeBlock` from `@epam/ai-dial-chat-shared`, which is outside this
package, so style them by descending from the content region:
`.dial-cm-assistant-content pre`.

### Stability

A `dial-cm-*` class is public API: renaming it, removing it, or moving it to a
different element is a breaking change, announced in the release notes and
recorded here with its replacement. The element itself stays free — its Tailwind
utilities, its CSS-module class, and its position in the DOM may all change.

Your own overrides are responsible for direction: the class names are
direction-agnostic and identical under `dir="rtl"`, so use CSS logical
properties (`border-start-start-radius`, `margin-inline-end`) rather than
physical ones.

The full convention is in
[`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

## Enums

```tsx
import { BubblePosition } from '@epam/ai-dial-conversation-messages';

BubblePosition.Bottom; // first bubble in a group — bottom-start corner squared
BubblePosition.Top; // subsequent bubble in a group — top-start corner squared
```

```tsx
import { NegativeFeedbackCategory } from '@epam/ai-dial-conversation-messages';

NegativeFeedbackCategory.UiBug; // 'UI bug'
NegativeFeedbackCategory.OveractiveRefusal; // 'Overactive refusal'
NegativeFeedbackCategory.IncompleteResponse; // 'Incomplete response'
NegativeFeedbackCategory.ShouldHaveTriggeredThinking; // 'Should have triggered thinking'
NegativeFeedbackCategory.ShouldHaveSearchedTheWeb; // 'Should have searched the web'
```

## Types

```tsx
import type {
  MessageBubbleProps,
  NegativeFeedbackModalLabels,
  NegativeFeedbackModalProps,
  UserMessageBubbleProps,
  AssistantMessageBubbleProps,
  StatusMessageBubbleProps,
  StatusMessageBubbleLabels,
  MessageBubbleStyles,
  MessageBubbleColors,
  MessageBubbleTypography,
  MessageBubbleLabels,
  UserMessageBubbleLabels,
  AssistantMessageBubbleLabels,
  MarkdownContentLabels,
  MessageActionsProps,
  MessageActionLabels,
  MessageActionColors,
  MessageActionTooltips,
  MessageActionAriaLabels,
  ConversationStartTimestampProps,
  ConversationStartTimestampLabels,
  ConversationStartTimestampColors,
} from '@epam/ai-dial-conversation-messages';
```

All user-visible strings — including every `aria-label` — arrive through the
`labels` props with English defaults; the consuming app passes translated
values in.
