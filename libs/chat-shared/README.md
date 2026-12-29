# @epam/ai-dial-chat-shared

## Skill capability predicate

`isSkillSelectionUnsupported(skillUrl, isSkillsSupported)` returns true when a
nonblank reference exists and support is not explicitly `true`. It accepts an
optional/null reference and optional boolean, with no deployment, metadata,
feature-flag, or UI dependency. Chat selection and scheduled-task validation
use this same predicate.

```ts
import { isSkillSelectionUnsupported } from '@epam/ai-dial-chat-shared';

isSkillSelectionUnsupported('skills/public/report', false); // true
isSkillSelectionUnsupported(undefined, false); // false
```

Shared domain models, utilities, and UI components used across all AI DIAL Chat libraries.

## Overview

`@epam/ai-dial-chat-shared` is the foundational layer of the AI DIAL Chat workspace. It solves the problem of sharing domain knowledge — data shapes, business logic, and common UI — across every feature library without duplicating code or forcing each lib to declare its own conflicting versions. The package covers three areas: (1) **domain models** — TypeScript interfaces and enums for conversations, messages, stages, annotations, deployments, themes, and user profiles that form the lingua franca between libs and apps; (2) **shared utilities** — string helpers, CSS variable builders, clipboard access, avatar colour generation, MIME type constants, and mobile-breakpoint hooks that every lib needs but should not re-implement; and (3) **shared UI components** — `MarkdownRenderer`, `MarkdownCodeBlock`, `InitialsAvatar`, `DeploymentIcon`, `EntityHeader`, `PanelEmptyState`, which appear in multiple panels and must have a single, consistent implementation. All other workspace libraries list this package as a peer dependency, so changes to the shared models propagate across the entire workspace in a single update.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-chat-shared": "*"
  }
}
```

## Peer Dependencies

The public root declarations include File Manager contracts and the narrow AG Grid
event-binding hook. Their types must resolve even when a consumer never renders
a grid, so the peers below are required and AG Grid is a dependency. npm installs
this closure automatically. Grid rendering remains behind `./file-manager`; installing a
peer does not load its runtime into a utility-only bundle. The markdown stack
is installed as dependencies.

Peers:

- `react` ^19.2.8
- `react-dom` ^19.2.8 (`NotificationStack` portals into `document.body`)
- `@epam/ai-dial-ui-kit` ^0.17.10
- `@epam/ai-dial-react-file-manager` ^0.5.6

Installed for you as dependencies: `ag-grid-community`, `@tabler/icons-react`, `react-markdown`,
`react-syntax-highlighter`, `remark-breaks`, `remark-gfm`, `remark-math`, `rehype-katex`,
`rehype-raw`, `rehype-sanitize`, `katex`, plus the `unified` pipeline (`remark-parse`,
`remark-rehype`, `rehype-stringify`), `classnames`, `dompurify` and `tailwind-merge`.

`vitest` is used only by this package's own test files; it is not a runtime dependency of the
published package and is intentionally absent from `peerDependencies` (excluded from
`@nx/dependency-checks` via `ignoredDependencies` in `eslint.config.mjs`, since every consumer
of this package already has its own test tooling, not this library's).

### Entry-point-to-peer matrix

All entries share the package's required peer set: `@epam/ai-dial-ui-kit` and
`@epam/ai-dial-react-file-manager`, in addition to React and React DOM.

The build preserves source-module boundaries so consumers can remove unused features.
The FilterTab and CodeBlockTheme packed probes verify small root-import bundles without
markdown or file-manager implementation.

A root re-export still has to **resolve** before tree-shaking can drop it, which is why
the markdown stack is a dependency rather than an optional peer: the root entry imports
it unconditionally, and an optional peer there would let `npm install` succeed and the
consumer's bundler fail. The two grid-rendering components stay behind `./file-manager` to preserve
runtime loading boundaries. The root still exposes their reusable types and
event-binding hook for compatibility; this is why the grid peers are required
for declaration checking as well as the file-manager entry.

## Text refinement lifecycle

`useTextRefinement({ value, onChange, onRefine?, disabled?, resetKey?, onGenerate?, canGenerate? })` owns one field's request, feedback, and session-local Undo baseline. `onRefine` is a host-supplied `(value: string, signal: AbortSignal) => Promise<string>` callback; transport and purpose selection stay in the host. `disabled` defaults to false. Change `resetKey` on draft identity changes even if text is equal. `onGenerate` is an optional `TextGenerationCallback` (`(signal: AbortSignal) => Promise<string>`) that writes text for an empty field: while it is set, an empty or whitespace-only field is in generate mode, the action calls `onGenerate` instead of `onRefine`, and a non-blank result replaces the empty field. `canGenerate` (default true) disables the action in generate mode only, for example while the Name the text is generated from is blank. Without `onGenerate` an empty field is never sent. `bindDescriptionGeneration(callback, { name, topics })` returns both options for a Description generated from an editor's current metadata: `onGenerate` sends those inputs to a `DescriptionGenerationCallback`, and `canGenerate` is false while `name` is blank.

The result exposes `state` (`TextRefinementState`), `isPending`, `canRefine`, `hasAction`, `isGenerateMode`, `isGenerateRequest`, `canUndo`, `refine()`, `undo()`, and `reset()`. `isGenerateMode` and `isGenerateRequest` are optional on `TextRefinementResult` (the hook always returns them); an absent value means false, that is refine mode, so a host that builds its own result object keeps compiling and renders the refine copy. `hasAction` is false when the current mode has no callback (`onGenerate` without `onRefine` on a nonblank field), and `TextRefinementField` then hides its main action; an absent value means true. `isGenerateMode` is true when `onGenerate` is set and the field, or the Undo baseline once a result exists, is empty. `isGenerateRequest` is true when the latest request started in generate mode and selects the generate copy for that request's feedback. Public types are `TextRefinementCallback`, `TextGenerationCallback`, `UseTextRefinementOptions`, and `TextRefinementResult`. The host must acknowledge changes through its controlled `value`, and coordinate multiple fields so only one request runs per form and submission is blocked while pending.

Successful changes retain the original baseline across repeated refinements, and `refine()` while a baseline exists (Regenerate) sends that baseline to `onRefine`, so each result is a fresh variant of the author's draft. Undo restores it exactly; manual/external value changes, reset, callback removal, disabling, and unmount invalidate the session state. Identical output does not write a value. With an empty baseline, Undo restores the empty value and Regenerate calls `onGenerate` again. Errors and blank output preserve text and any existing baseline; cancellation is silent. Late results cannot overwrite a replaced draft, even if the callback ignores cancellation. No baseline persists after leaving the editing session.

```tsx
import { useState } from 'react';
import {
  useTextRefinement,
  type TextRefinementCallback,
} from '@epam/ai-dial-chat-shared';

function RefinableDraft({ onRefine }: { onRefine: TextRefinementCallback }) {
  const [value, setValue] = useState('Original draft');
  const refinement = useTextRefinement({ value, onChange: setValue, onRefine });
  return (
    <div>
      <textarea
        aria-label="Draft"
        value={value}
        onChange={(event) => {
          refinement.reset();
          setValue(event.target.value);
        }}
      />
      <button
        type="button"
        disabled={!refinement.canRefine}
        onClick={refinement.refine}
      >
        Refine
      </button>
      <button
        type="button"
        disabled={!refinement.canUndo || refinement.isPending}
        onClick={refinement.undo}
      >
        Undo
      </button>
    </div>
  );
}
```

## Optional file-manager entry

`DialFileManagerShell` and `FileManagerAttachModal` are imported from
`@epam/ai-dial-chat-shared/file-manager`, ideally inside a lazy feature. This subpath is the
only place they are exported: it is what keeps the _install_ requirement for
`@epam/ai-dial-react-file-manager` and `ag-grid-community` on hosts that actually render the
grid. Their headless contracts — `FileManagerController`, both label interfaces,
`DialFileManagerVariant`, `DialFileManagerActionProfile`, `AttachResult`, the path helpers and
`useGridEditingScroll` — still come from the root, so a host can type its props without
reaching this entry.
The package declares only CSS/SCSS side effects so unused UI can be tree-shaken.
Continue importing `@epam/ai-dial-chat-shared/styles.css` once in the host.

`DialFileManagerShellLabels.sort` (`DialFileManagerShellSortLabels`) is optional: it carries the
sort button's name and the menu's field (`name`, `updatedAt`, `size`) and direction (`asc`,
`desc`) labels, which the shell forwards as the file manager's `sortOptions`. Omitted, the
shell passes no `sortOptions` and the file manager shows its English defaults.

```tsx
import {
  DialFileManagerShell,
  FileManagerAttachModal,
} from '@epam/ai-dial-chat-shared/file-manager';
import type { FileManagerController } from '@epam/ai-dial-chat-shared';
```

## Optional markdown entry

Import `MarkdownRenderer` and its supporting exports from
`@epam/ai-dial-chat-shared/markdown` when you want the narrowest surface for a
markdown-only host. There is nothing left to avoid by doing so: the markdown stack ships
as dependencies of this package, and the root entry no longer reaches the grid either, so
a root import of the same names installs and bundles the same thing. The root entry
continues to re-export these names, so existing root imports do not need to change.
`MarkdownImagePolicyProvider`, `useMarkdownImagePolicy` and the policy types are
exported from both entries and share one context, so a provider imported from either
reaches every `MarkdownRenderer`.

```tsx
import {
  MarkdownRenderer,
  MarkdownCodeBlock,
  restrainedSyntaxTheme,
} from '@epam/ai-dial-chat-shared/markdown';
```

## Domain Models

```tsx
import type {
  Conversation,
  Message,
  Stage,
  Annotation,
  BackgroundGeneration,
  ForegroundGeneration,
} from '@epam/ai-dial-chat-shared';
import type {
  DeploymentItem,
  DeploymentFeatures,
} from '@epam/ai-dial-chat-shared';
import type { Theme, UserProfile, DialModel } from '@epam/ai-dial-chat-shared';
import type { EntityHeaderItem } from '@epam/ai-dial-chat-shared';
import type { OrchestratorModelOption } from '@epam/ai-dial-chat-shared';
import {
  BackgroundGenerationStatus,
  CatalogEntityType,
  MessageRole,
  MessageRating,
  StageStatus,
} from '@epam/ai-dial-chat-shared';
```

### Background generation marker

`Message.backgroundGeneration?: BackgroundGeneration` is present only on an assistant message produced by a DIAL Core background Responses job. It carries `generationId` (the message's identity across saves), `status` (`BackgroundGenerationStatus`: `Pending`, `Completed`, `Stopped`, `Failed`) and `startedAt` (epoch ms). The backend owns it; a message whose status is `Pending` is still being generated.

### Foreground generation marker

`Message.foregroundGeneration?: ForegroundGeneration` is present only while a Chat Completions or stateless Responses generation produces an assistant message. It carries `generationId`, `startedAt`, `expiresAt` and the optional `stopRequestedAt` (all times in epoch ms). The backend owns it and removes it with the generation's terminal write. While `expiresAt` is in the future, the message is being generated elsewhere — in another tab, on another device, or by another participant of a shared project — and the backend refuses every other generation in the conversation.

### Stage parent references

`Stage.parent_stage_index?: number` names the `index` of the stage that
produced this one, in the same message's stage array. Omitted means a
top-level stage; `0` is a valid parent. The model stays a flat array — there is
no `children` field — and renderers derive the hierarchy.

```tsx
import { StageStatus } from '@epam/ai-dial-chat-shared';
import type { Stage } from '@epam/ai-dial-chat-shared';

const stages: Stage[] = [
  { index: 0, name: 'Plan', status: StageStatus.Completed },
  {
    index: 1,
    name: 'Search',
    status: StageStatus.Completed,
    parent_stage_index: 0,
  },
];
```

In a streaming delta the field refers to the parent's streaming `index` and is
sent only on the chunk that opens the child; in a complete non-streaming array
without indexes it refers to the parent's array position (see `mapStages` in
`@epam/ai-dial-chat-hooks`).

### Conversation custom view state

`Conversation.customViewState?: Record<string, unknown>` is an open, feature-keyed container for conversation-level view state that rides the existing save/read of the conversation. It is absent on every conversation that has none. A host reads and writes individual keys of this record at the application edge; the model itself imposes no schema on the keys.

### Orchestrator model options

`OrchestratorModelOption` (`const`/`title`) is one entry in a deployment configuration schema's `orchestrator_model` property `oneOf` array — the same `DeploymentConfigurationSchemaProperty.oneOf` shape `StarterOption` (`@epam/ai-dial-chat-shared`, documented in `libs/starter-buttons/README.md`) already uses for the `starter`/`button` property. `@epam/ai-dial-chat-hooks`'s `getOrchestratorModelOptions`/`getOrchestratorModelDefault` extract it.

### Annotation selectors

`Annotation.body.selector` is an `AnnotationSelector | AnnotationSelector[]`, a discriminated union with an open forward-compatible branch. `TextCharacterRangeSelector`, `PdfBBoxSelector`, and `HtmlTagSelector` target text ranges, PDF regions, and inline `<cit>` markers respectively. `DocxRangeSelector`, `PptxRangeSelector`, and `ExcelRcRangeSelector` target Office document citations.

```tsx
import type {
  AnnotationSelector,
  DocxRangeSelector,
  ExcelRcRangeSelector,
  PptxRangeSelector,
  TextCharacterRangeSelector,
} from '@epam/ai-dial-chat-shared';

const docx: DocxRangeSelector = {
  type: 'docx_text_range',
  story: 'body',
  path: [3, 1],
  start: 0,
  end: 5,
  text: 'Hello',
};
```

#### Wire-format normalization

Annotations arrive in two shapes, and this package owns the conversion to the model above, so a host that only streams a conversation needs nothing from `@epam/ai-dial-quotations` for it.

```tsx
import {
  isAnnotationSelector,
  normalizePersistedHtmlTagAttachmentType,
  normalizeRawAnnotations,
} from '@epam/ai-dial-chat-shared';

const annotations = normalizeRawAnnotations(
  rawWireAnnotations,
  message.custom_content?.attachments ?? [],
);
```

- `normalizeRawAnnotations(raw, attachments)` — converts `message.custom_fields.annotations` entries to `Annotation[]`. Recognizes the legacy `attachment_index` + `pdf_region` shape (resolved against `attachments`, converted to a `pdf_bbox` selector) and the `html_tag` + flat `body.source.url` shape, inferring DOCX/XLSX/PPTX MIME types from the URL. Entries matching neither shape are dropped.
- `normalizePersistedHtmlTagAttachmentType(annotation)` — repairs a stored `html_tag` annotation whose source was labelled PDF by an older normalizer when the URL's extension says otherwise. Returns a new annotation; the input is not mutated.
- `isAnnotationSelector(value)` — the type guard `AnnotationSelector`'s open catch-all branch makes necessary before narrowing by `type`.

**`end` convention differs by selector kind.** `TextCharacterRangeSelector.end` is inclusive. `DocxRangeSelector.end` and `PptxRangeSelector.end` are already **exclusive** on the wire — confirmed against captured DIAL Core responses, not assumed — so consumers must not add 1 before slicing. `ExcelRcRangeSelector.end` is a distinct concept: a 1-based `{ row, col }` address naming the range's last (inclusive) cell, `null`-or-omitted meaning a single cell. `DocxRangeSelector.story` is typed as an opaque `string` — only `'body'` is confirmed upstream, no closed enum exists.

### Visualizer registries

Two operator-configured registries describe third-party visualizer iframes. Both are resolved by the host application and passed into `@epam/ai-dial-attachment-canvas` as data; this package owns only their types.

```tsx
import type {
  ApplicationVisualizer,
  ApplicationVisualizerRegistry,
  CustomVisualizer,
  GroupedAttachmentItem,
  GroupedAttachmentsData,
} from '@epam/ai-dial-chat-shared';
```

- `CustomVisualizer` — one MIME → visualizer mapping. `contentType` is **required** and accepts a comma-separated MIME list. One attachment per iframe.
- `ApplicationVisualizer` — one application → grouped visualizer mapping, keyed in `ApplicationVisualizerRegistry` by application id. `contentType` is **optional**: when omitted, the entry claims every attachment that carries a URL. Every claimed attachment goes to one iframe together. Optional `borderless` and `withoutTitle` tell the host to render the inline frame without its border chrome, or without its header title text.
- `GroupedAttachmentsData` / `GroupedAttachmentItem` — the grouped payload the host builds from the claimed attachments. Each item's `url` is absolute, resolved by the host before sending.
- `CustomVisualizerDataLayout` — the presentation layout sent with both payloads: suggested `width`, `height`, `mobileHeight`, the host's `themeId`, and an optional `colorScheme` (`VisualizerColorScheme.Light` or `.Dark`), the resolved scheme of that theme, so a visualizer that does not know a custom `themeId` can still pick its light or dark look.

In both types, `title` is the postMessage protocol namespace rather than a display label: the iframe-side application must be constructed with the identical string as its `appName`, so it must never be localised. `passAuthInfo` and `passExplicitToken` are accepted for configuration parity and are inert — auth is server-side and the browser holds no access token.

### ConversationTransfer

Types for the queued export/import job model. The host maps these jobs onto the UI kit's `TransferQueue` items to render the export/import queue.

```tsx
import {
  ConversationTransferJobStatus,
  ConversationTransferSubjectKind,
  ConversationTransferUnitKind,
} from '@epam/ai-dial-chat-shared';
import type {
  ConversationTransferJob,
  ConversationTransferProgress,
  ConversationTransferProgressUnits,
  ConversationTransferSubject,
} from '@epam/ai-dial-chat-shared';

const job: ConversationTransferJob = {
  id: 'job-1',
  subject: { kind: ConversationTransferSubjectKind.Single, title: 'My chat' },
  status: ConversationTransferJobStatus.InProgress,
  fileName: '2026-09-01_ai_dial_chat_with_attachments.dial',
  progress: {
    percent: 43,
    units: {
      completed: 4,
      total: 10,
      kind: ConversationTransferUnitKind.Attachment,
    },
  },
};
```

`ConversationTransferJobStatus` values: `InProgress`, `Success`, `Warning`, `Failed`, `Canceled`.
`ConversationTransferSubjectKind` values: `Single` (one named conversation), `All` (entire history).
`ConversationTransferSubject` is a discriminated union on `kind`; the `Single` variant carries `title` and optional `sourceBreadcrumb`.
`ConversationTransferProgress.percent` is an integer 0–100 that never decreases for a given job id; `units` is optional and describes only the phase currently advancing.
`ConversationTransferUnitKind` values: `Attachment`, `Conversation`.

A failed job additionally carries `errorCode: ConversationTransferErrorCode` — values `Unauthorized`, `NotFound`, `UnsupportedFormat`, `MissingBucket`, `FileTooLarge`, `Unknown`. The enum is translation-free; hosts map each member to their own copy.

A `Warning` job delivered its file, but not everything the user asked for made it in. It carries `warningCode: ConversationTransferWarningCode` — currently the single value `AttachmentSkipped` — set only alongside `ConversationTransferJobStatus.Warning`, and translation-free in the same way.

Warning jobs may also carry `warningNames?: string[]`: untranslated names of skipped attachments. Import jobs retain the same unique names emitted in their warning event so hosts can identify the skipped files after the notification disappears. Names are optional for compatibility with export jobs and older producers.

### ConversationKind

What a conversation is: `ConversationKind.Chat` (`'chat'`) or `ConversationKind.Task` (`'task'`, the run of a scheduled task). The headless items hook sets it on each panel item and the conversation panel's type filter reads it.

```tsx
import { ConversationKind } from '@epam/ai-dial-chat-shared';
```

### FilterTab

Canonical conversation ownership/grouping identifiers shared by the headless mapping hooks and the conversation panel. `@epam/ai-dial-conversation-panel` re-exports the same enum for compatibility.

```tsx
import { FilterTab } from '@epam/ai-dial-chat-shared';

FilterTab.All; // 'all'
FilterTab.Pinned; // 'pinned'
FilterTab.MyChats; // 'my-chats'
FilterTab.Shared; // 'shared'
FilterTab.Organization; // 'organization'
```

`CatalogEntityType` is the entity taxonomy (`MODEL`, `AGENT`, `TOOLSET`,
`SKILL`, `PROMPT`) shared by the catalog UI. `ENTITY_TYPE_COLOR` and
`ENTITY_TYPE_BG_COLOR` map each type to its text and surface color.

## Components

### MarkdownRenderer

Renders markdown content with GFM support (tables, task lists, strikethrough)
and LaTeX math through KaTeX. Tables and block formulas each get their own
scroll container, so content wider or taller than the available space stays
reachable instead of being clipped; each container becomes a labelled,
focusable `role="region"` only while it actually overflows. Pass
`tableScrollRegionAriaLabel` and `mathScrollRegionAriaLabel` to translate those
labels — they default to `'Scrollable table'` and `'Scrollable formula'`.
`colors.mathScrollbar` and `colors.mathFocus` recolor a scrollable formula's
scrollbar and focus outline (`--cm-math-scrollbar` / `--cm-math-focus`, default
`--stroke-primary` / `--stroke-focus`). The exported `MarkdownTable` takes
`colors.actionsBorder` and `colors.actionsBackground` for its copy/download
toolbar (`--cm-table-actions-border` / `--cm-table-actions-bg`, default
`--stroke-tertiary` / `--bg-layer-raised`).
Code blocks take `codeBlockCopyLabel`, `codeBlockCopiedLabel` and
`codeBlockDownloadLabel` for their copy button, copied announcement and
download button — they default to `'Copy code'`, `'Copied!'` and
`'Download code'`.
Supplying `tableActionLabels` opts a table into copy/download actions,
rendered through the built-in `TableHeader`. Each icon-only action has a
UI-kit tooltip using its localized label and a stable accessible name;
actions are hidden while `isStreaming` is true. Pass `tableOnOpenInCanvas` to
add a fifth "Open in Canvas" action (shown only when
`tableActionLabels.openInCanvasLabel` is also set) — it receives the table
serialized as Markdown when activated.

Plain text and unformatted messages render immediately. The KaTeX math engine
and its stylesheet load asynchronously, and only the first time `content`
actually contains a math block (`$$...$$`, or `\(...\)`/`\[...\]`) — a
conversation with no math never pulls KaTeX into the bundle, and a formula
appears once that load resolves. Fenced code blocks render through
`MarkdownCodeBlock` (below), which defers its own syntax-highlighting engine
the same way. The sanitizer allows the citation-specific `cit` element, but
the default component renders its markup literally; a citation-aware consumer
must explicitly override `components.cit` to turn it into interactive UI.
Pass `urlTransform` to rewrite `href`/`src` values (for example mapping DIAL
`files/{bucket}/{path}` ids to host download URLs) before they are rendered;
the result still goes through react-markdown's protocol allowlist.
An image is then fetched only when the nearest `MarkdownImagePolicyProvider`
allows its final URL, or, with no provider, when that URL is same-origin with
the page (see
[Markdown image policy](#markdownimagepolicyprovider-and-usemarkdownimagepolicy));
any other `http(s)` image, from markdown or raw HTML, renders as an inline
placeholder with its alt text and makes no request. An image whose `src` is
empty or could never be fetched (`![x]()`, a stripped `data:` URL) is not
reported as blocked: it renders as an `img` without `src`. `srcset` is always
stripped.
`colors.blockedImageText` recolors the placeholder (`--cm-blocked-image-text`,
default `--text-primary`) and `classNames.blockedImage` sets its typography
(default `'dial-tiny-text'`).
Raw HTML in `content` is parsed into elements (then sanitized) by default; set
`isRawHtmlEnabled={false}` to show it as the literal characters instead, for
text a person typed, such as a question about `<div>`. `rehypePlugins` adds
plugins that run after sanitization.

```tsx
import { MarkdownRenderer } from '@epam/ai-dial-chat-shared';

<MarkdownRenderer
  content={markdownText}
  mathScrollRegionAriaLabel={t('Scrollable formula')}
  urlTransform={resolveMarkdownUrl}
/>;
```

### MDMessageViewer

Renders a chat message body as markdown. `classNames` selects the type scale and
defaults to `DEFAULT_MARKDOWN_CLASS_NAMES`; pass `COMPACT_MARKDOWN_CLASS_NAMES`
to drop the body copy (`p`, `strong`) one step while leaving headings, code, and
tables untouched. The component is memoised, so pass a stable reference rather
than an inline object. It forwards the code-block labels (`codeBlockCopyLabel`,
`codeBlockCopiedLabel`, `codeBlockDownloadLabel`), the table action labels and
the `tableScrollRegionAriaLabel`/`mathScrollRegionAriaLabel` region labels to
`MarkdownRenderer`. Pass `urlTransform` to rewrite markdown `href`/`src` values
the same way as `MarkdownRenderer`; `rehypePlugins` and `isRawHtmlEnabled` are
forwarded to it too. Pass `isPlainText` to render the body
through `PlainTextRenderer` instead — the conversation's `plain_text` response
format — in which case the markdown-only props are ignored.

```tsx
import {
  COMPACT_MARKDOWN_CLASS_NAMES,
  MDMessageViewer,
} from '@epam/ai-dial-chat-shared';

<MDMessageViewer
  content={message.content}
  isStreaming={isStreaming}
  classNames={isMobile ? COMPACT_MARKDOWN_CLASS_NAMES : undefined}
  urlTransform={resolveMarkdownUrl}
/>;
```

### Inline segments in markdown

Render React elements (for example skill-mention chips) at their position
inside markdown text. Describe the text as a `TextSegment[]`: string entries
are markdown source, and each `InlineTextSegment` (`{ text, node }`) is an
element plus the literal source text it stands for.
`buildInlineSegmentSource` swaps every inline segment for an opaque token the
markdown parser leaves alone; `createRehypeInlineSegments` turns each token
back into an element, or into the segment's literal `text` inside code, link
text and `href`/`src` values; `createInlineSegmentComponents` renders those
elements as each segment's `node`. If a string entry already contains a token
character, the source falls back to plain text with no inline segments.

```tsx
import {
  buildInlineSegmentSource,
  createInlineSegmentComponents,
  createRehypeInlineSegments,
  MDMessageViewer,
  type TextSegment,
} from '@epam/ai-dial-chat-shared';

const segments: TextSegment[] = [
  { text: '/review', node: <SkillChip key="review" name="review" /> },
  ' this **diff**',
];
const { source, inlineSegments } = buildInlineSegmentSource(segments);

<MDMessageViewer
  content={source}
  rehypePlugins={[createRehypeInlineSegments(inlineSegments)]}
  components={createInlineSegmentComponents(inlineSegments)}
/>;
```

Memoise the three values on `segments`: `MDMessageViewer` is memoised, so new
plugin and component references re-parse the markdown.

### PlainTextRenderer

Renders a chat message body verbatim, for a conversation whose response format
is `plain_text`: no Markdown pipeline, no raw HTML, no syntax highlighting, so
a table, a heading, or `**bold**` reaches the reader exactly as the model wrote
it and can be pasted into an e-mail or a ticket unchanged. Newlines and runs of
whitespace are preserved. `classNames` takes the same object a Markdown message
is styled with — only its `p` entry is read — so both formats stay on one type
scale. `isStreaming` reveals appended content gradually and shows
`thinkingLabel` until the first token arrives, matching `MarkdownRenderer`.

Reach for `MDMessageViewer` with `isPlainText` rather than this component
directly when the format is a per-conversation setting: the viewer picks the
renderer and keeps one call site.

```tsx
import {
  DEFAULT_MARKDOWN_CLASS_NAMES,
  PlainTextRenderer,
} from '@epam/ai-dial-chat-shared';

<PlainTextRenderer
  content={message.content}
  isStreaming={isStreaming}
  classNames={DEFAULT_MARKDOWN_CLASS_NAMES}
  thinkingLabel={t('Thinking')}
/>;
```

### MarkdownCodeBlock

Syntax-highlighted code block with copy and download buttons. `language` and
`value` are required; pass `isStreaming` to hide the copy button while content is
still arriving. The copy button keeps `copyLabel` as its accessible name at all
times; `copiedLabel` is announced through the block's own
`role="status" aria-live="polite"` region once the copy succeeds. When
`language` is set, the `react-syntax-highlighter` engine loads asynchronously
behind a `Suspense` boundary — `value` is shown immediately as plain,
unhighlighted text via the fallback, then swapped for the highlighted output
once the engine resolves. A language-less block never loads the engine at all.
Blocks exceeding 50,000 UTF-16 code units overall or 2,000 on any line also
bypass the engine and display complete plain text. Copy and download retain
the original content, and the language label is preserved. This size guard
reduces expensive highlighting; it is not an execution timeout.
`hasContentTopPadding={false}` drops the code's own top padding so it starts
right under the header, for compact blocks such as an endpoint URL.

```tsx
import { MarkdownCodeBlock } from '@epam/ai-dial-chat-shared';

<MarkdownCodeBlock
  language="typescript"
  value={snippet}
  isStreaming={isStreaming}
  copyLabel="Copy code"
  copiedLabel="Copied!"
/>;
```

### isSyntaxHighlightingAllowed

`isSyntaxHighlightingAllowed(text: string): boolean` is the shared size guard
for synchronous syntax highlighting. It permits up to 50,000 UTF-16 code units
overall and 2,000 per line, inclusively, recognizing LF, CRLF, and CR endings.
Callers render complete plain text when it returns `false`.

```ts
import { isSyntaxHighlightingAllowed } from '@epam/ai-dial-chat-shared';

const canHighlight = isSyntaxHighlightingAllowed('const answer = 42;');
```

### MarkdownTable

Standalone table renderer for structured markdown tables. The table scrolls
horizontally when it overflows its container; it is never height-bounded and
grows to its natural height instead of scrolling vertically.
Supplying `actionLabels` enables a hover-only floating overlay in the top-right
corner that exposes a Copy action and a Download as CSV action. Copy places the
table on the clipboard as Markdown-sourced rich text (HTML for rich targets such
as Word, Google Docs, or Slack; raw Markdown for plain-text targets). CSV
download includes a UTF-8 byte-order mark. Each action shows a UI-kit tooltip
with its localized label, and actions are hidden while `isStreaming` is true.
The overlay is sticky — it follows the viewport when the page is scrolled.
When `actionLabels.openInCanvasLabel` and `onOpenInCanvas` are both supplied,
an "Open in Canvas" action appears; activating it serializes the table as
Markdown and passes that string to `onOpenInCanvas`. Omitting either one hides
the action — the host decides whether expanding a table into a canvas is
meaningful for it.

```tsx
import {
  MarkdownTable,
  type MarkdownTableActionLabels,
} from '@epam/ai-dial-chat-shared';

const tableActionLabels: MarkdownTableActionLabels = {
  copyLabel: 'Copy',
  copiedLabel: 'Copied!',
  downloadCsvLabel: 'Download as CSV',
};

<MarkdownTable
  classNames={{}}
  actionLabels={tableActionLabels}
  downloadFilename="table.csv"
  isStreaming={false}
  scrollRegionAriaLabel="Scrollable table"
>
  <thead>
    <tr>
      <th>Name</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>Alpha</td>
    </tr>
  </tbody>
</MarkdownTable>;
```

### TableHeader

Reusable table header with optional leading content and caller-supplied
`{ label, icon, onClick }` action descriptors. `TableHeader` renders each
descriptor as an accessible UI-kit tooltip button; actions align to the inline
end, so the header follows RTL direction automatically.

```tsx
import { TableHeader } from '@epam/ai-dial-chat-shared';

<TableHeader
  actions={[
    {
      label: 'Export',
      icon: <IconDownload />,
      onClick: handleExport,
    },
  ]}
>
  Results
</TableHeader>;
```

### DeploymentIcon

Renders a deployment's icon inside a rounded badge, falling back to the initials of `initialsName` (or a custom `fallback`) when `src` is absent or fails to load. The badge background resolves `styles.colors.background`, then the `--bg-entity-icon` theme token, then `--bg-layer-sunken` — a dark theme sets `--bg-entity-icon` to a light value so a dark, transparent vendor logo stays visible.

```tsx
import { DeploymentIcon } from '@epam/ai-dial-chat-shared';

<DeploymentIcon src={iconUrl} size={24} initialsName="GPT-4o" />;
```

### InitialsAvatar

A square initials badge for an entity without an icon, drawn by the UI kit's `Avatar`: the initials come from `name`, and the same name always gets the same colour from the theme's visual tokens. `color` pins an `AVATAR_PALETTE` entry (`@epam/ai-dial-ui-kit`) instead of the name-derived colour, so every avatar of a kind shares one colour. `textClassName` replaces the default semibold initials sized at 40% of `size`.

```tsx
import { AVATAR_PALETTE, AvatarColor } from '@epam/ai-dial-ui-kit';
import { InitialsAvatar } from '@epam/ai-dial-chat-shared';

<InitialsAvatar name="Jane Doe" size={32} />;

<InitialsAvatar
  name="Dial native"
  size={40}
  color={AVATAR_PALETTE[AvatarColor.Violet1]}
/>;
```

### BudgetOptionLabel

One budget as a line of a selector or a detail row: an optional package icon, the title and the cost object in secondary text. `icon` is `BudgetOptionIcon.Tinted` (a package on a tile coloured by `iconTint`, a `pickAvatarColor` pair), `Neutral` (an outline package, for the Default option) or `None` (default, for a budget the user no longer holds, which shows its raw id as `title` and no `costObject`). `prefix` and `suffix` wrap the title in primary text, so a host that translated "Default ({{name}})" renders `prefix="Default ("` and `suffix=")"` with the icon staying first. It has no strings of its own: the host passes every word. `colors` (`title`, `costObject`, `neutralIcon`) set `--bol-*` custom properties; typography is inherited unless `titleClassName` or `costObjectClassName` is passed. The line is cut with an ellipsis when it is wider than its container (the root is capped at the container width) and the kit `EllipsisTooltip` shows the full text, prefix and suffix included, only while it is clipped. The icons are decorative and not mirrored in RTL.

```tsx
import { BudgetOptionIcon, BudgetOptionLabel } from '@epam/ai-dial-chat-shared';

<BudgetOptionLabel
  title="Team A"
  costObject="PRJ"
  icon={BudgetOptionIcon.Tinted}
  iconTint={{ background: '#d6edf9', foreground: '#1d4ed8' }}
/>;

<BudgetOptionLabel
  title="Team A"
  costObject="PRJ"
  icon={BudgetOptionIcon.Neutral}
  prefix="Default ("
  suffix=")"
/>;
```

#### Budget option builder

One builder shared by every budget selector and read-only budget value, so the Default entry, the tinted held budgets and the raw id of a budget the user no longer holds look the same everywhere. `buildBudgetSelectOptions({ options, defaultOption?, colors?, titleClassName?, costObjectClassName? })` returns the kit `Select` options: the Default option first (value `BUDGET_DEFAULT_OPTION_VALUE`, the one Default sentinel), then one tinted option per held budget. `getBudgetSelectValue(value, options, hasDefaultOption)` gives the `value` and `customSelectedValue` for the `Select` (an unheld id is shown raw), and `toBudgetId(selected)` maps the reported value back to a budget id (`null` for Default). `getBudgetLabelProps` and the `BudgetValueLabel` component render one value as read-only text: a held budget with its tinted icon, an unheld id as its raw id with no icon, `null` as the Default wording (nothing when there is no `defaultOption`). The inputs are `BudgetChoice` (`id`, `title`, `costObject`, `iconTint`) and `BudgetDefaultOption` (`prefix`, `suffix`, `noneLabel`, optional `budget`); every word comes from the host.

```tsx
import {
  BudgetValueLabel,
  buildBudgetSelectOptions,
} from '@epam/ai-dial-chat-shared';

const selectOptions = buildBudgetSelectOptions({ options, defaultOption });

<BudgetValueLabel
  value={value}
  options={options}
  defaultOption={defaultOption}
/>;
```

### ActionMenu

Action menu around a trigger: the kit `Dropdown` on tablet and desktop, a titled
bottom sheet on a phone (`useIsPhone`). The trigger must accept `onClick`; on a
phone it receives the click handler plus `aria-haspopup="dialog"` and
`aria-expanded`. The sheet lists plain actions only — dividers, plain-text rows
and nested items appear in the dropdown but are skipped in the sheet.

```tsx
import { ActionMenu } from '@epam/ai-dial-chat-shared';

<ActionMenu
  title="More actions"
  closeLabel="Close"
  items={[{ key: 'delete', label: 'Delete', danger: true, onClick: onDelete }]}
>
  <GhostIconButton aria-label="More actions" icon={<IconDotsVertical />} />
</ActionMenu>;
```

### DeploymentListSkeleton

Placeholder icon, name and version rows for a model or agent picker list, built
from the kit's `SkeletonListRow` under one shimmer. Use it where a
picker waits for its data or its code, so the popup keeps its height instead of
opening empty. `loadingLabel` has no default: pass it only once the skeleton is
visible (`showSkeleton` from `useSkeletonTiming`), and leave it unset when an
always-mounted live region of your own announces loading. `className` merges
over the wrapper's defaults.

```tsx
import { DeploymentListSkeleton } from '@epam/ai-dial-chat-shared';
import { useSkeletonTiming } from '@epam/ai-dial-ui-kit';

const { showPlaceholder, showSkeleton, placeholderClassName } =
  useSkeletonTiming(isLoading);

{
  showPlaceholder && (
    <DeploymentListSkeleton
      loadingLabel={showSkeleton ? 'Loading…' : undefined}
      className={placeholderClassName}
    />
  );
}
```

### InlinePreviewFrame

Chrome shared by the inline previews of a message: a rounded, bordered card with a header (an optional title and a toolbar of caller-supplied actions) and a body that shows the caller's content, an "opened in canvas" placeholder, or an error message. It knows nothing about visualizers, MCP Apps or HTML: the caller supplies the `actions` and the body `children`, and sets `isOpenedInCanvas` / `isError` from its own state. `InlineGroupedVisualizer` and `HtmlInlinePreview` (`@epam/ai-dial-attachment-canvas`) and `McpAppInlinePreview` (`@epam/ai-dial-mcp-apps`) are drawn through it. Import the package stylesheet (`@epam/ai-dial-chat-shared/styles.css`) so the `--ipf-*` rules apply.

A polite status region is always mounted in the body; it carries `labels.openedInCanvasLabel` while `isOpenedInCanvas` is `true`, otherwise `labels.errorLabel` while `isError` is `true`, otherwise `labels.loadingLabel` while `isLoading` is `true`, and is empty the rest of the time. `isLoading` only announces: the caller draws its own loading placeholder as `children`. The opened-in-canvas placeholder takes precedence over the error, and while it shows, `children` are not rendered. The header shows no title when `title` is omitted or blank. `isBorderless` drops the border, rounded corners, background and header divider.

| Prop                                                                  | Default                  | Meaning                                                                                                                                                                 |
| --------------------------------------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`                                                               | none                     | Header title; blank draws none                                                                                                                                          |
| `actions`                                                             | none                     | Controls inside the header toolbar                                                                                                                                      |
| `children`                                                            | none                     | Body content                                                                                                                                                            |
| `isOpenedInCanvas`                                                    | `false`                  | Shows the placeholder instead of `children`                                                                                                                             |
| `isError`                                                             | `false`                  | Shows the error message                                                                                                                                                 |
| `isLoading`                                                           | `false`                  | Announces `labels.loadingLabel` through the live region                                                                                                                 |
| `isBorderless`                                                        | `false`                  | Drops border, radius, background and header divider                                                                                                                     |
| `labels`                                                              | English defaults         | `InlinePreviewFrameLabels`: `actionsLabel` (`'Actions'`), `openedInCanvasLabel` (`'Opened in canvas'`), `errorLabel` (`'Failed to load'`), `loadingLabel` (`'Loading'`) |
| `colors`                                                              | token fallbacks          | `InlinePreviewFrameColors`, see below                                                                                                                                   |
| `titleClassName`                                                      | `'dial-small-semi-text'` | Typography of the title                                                                                                                                                 |
| `messageClassName`                                                    | `'dial-body-text'`       | Typography of the placeholder and error messages                                                                                                                        |
| `className`, `headerClassName`, `bodyClassName`, `style`, `bodyStyle` | none                     | Passthrough on the root, header and body, for a consumer that styles them or sets its own CSS variables                                                                 |

`colors` sets `--ipf-*` custom properties; each is read in the frame's stylesheet as `var(--ipf-x, var(--token, #literal))`.

| Field             | Variable                 | Falls back to                  |
| ----------------- | ------------------------ | ------------------------------ |
| `background`      | `--ipf-bg`               | `--bg-layer-raised`, `#fcfcfc` |
| `border`          | `--ipf-border`           | `--stroke-tertiary`, `#e0e6f0` |
| `headerBorder`    | `--ipf-header-border`    | `--stroke-tertiary`, `#e0e6f0` |
| `titleText`       | `--ipf-title-text`       | `--text-primary`, `#161b2d`    |
| `placeholderText` | `--ipf-placeholder-text` | `--text-secondary`, `#57647a`  |
| `errorIcon`       | `--ipf-error-icon`       | `--text-error`, `#ae2f2f`      |
| `errorText`       | `--ipf-error-text`       | `--text-primary`, `#161b2d`    |

The frame declares no public `dial-*` class.

```tsx
import { InlinePreviewFrame } from '@epam/ai-dial-chat-shared';
import { DIAL_KIT_ICON_STROKE, GhostIconButton } from '@epam/ai-dial-ui-kit';
import { IconArrowsMaximize } from '@tabler/icons-react';

<InlinePreviewFrame
  title="Report"
  labels={{
    actionsLabel: 'Report actions',
    openedInCanvasLabel: 'Opened in canvas',
  }}
  isOpenedInCanvas={isOpenInCanvas}
  actions={
    <GhostIconButton
      icon={<IconArrowsMaximize stroke={DIAL_KIT_ICON_STROKE} aria-hidden />}
      aria-label="Open in canvas"
      onClick={onOpen}
    />
  }
>
  <ReportBody />
</InlinePreviewFrame>;
```

### PanelEmptyState

Generic empty-state placeholder used inside panels, built on the kit's
`NoDataContent`: an illustration, a title (`label`), an optional `description`
and an optional `action`. Without `icon` it shows the kit's default empty-state
illustration, which every panel shares. Follow the Patterns 2.0 wording:
"No [entities] yet" / "[Entities] will appear here once [condition]." for an
empty list, and "No [entities] found" / "Try a different search term or check
your filters." after a search or filter.

```tsx
import { PanelEmptyState } from '@epam/ai-dial-chat-shared';

<PanelEmptyState
  label="No chats yet"
  description="Chats will appear here once you start one."
/>;

<PanelEmptyState
  label="No chats found"
  description="Try a different search term or check your filters."
  live
/>;
```

### Org-unit rights

`OrgUnit` (`id`, `name`, `displayName`, `path`, `folder`, `permissions`) is a
DIAL Core org unit; `permissions` maps a Core namespace to the caller's actions
in that unit (`{ applications: ['read', 'write'] }`, `{}` when the unit is
reached only through its parent). `OrgUnitNamespace` and `OrgUnitAction` are the
string enums for Core's namespaces and for `read` / `write`; `OrgUnitAccess`
(`hasAdminAccess`, `units`) is the resolved data every check takes. The helpers
are pure and know no endpoint, flag or context.

A unit's Core `folder` is url-encoded and rooted at `public/`;
`normalizeOrgUnitFolder` decodes it and drops that root. The path passed to the
other helpers is the decoded, public-relative path the file manager and the
publish tree show (`Acme/US Risk`), so it is not decoded again. `findOwningOrgUnit`
returns the unit whose folder is the longest prefix of the path at a segment
boundary (a unit owns its own folder; `Risk/` never owns `Risk2/`; the public root
and a path under no listed unit have no owner). `canWriteAt`, `canReadAt` and
`canAccessAt` are `true` for a DIAL admin; otherwise only the owner's
`permissions[namespace]` decides, so a path under no unit is `false`, role names
are never consulted and `write` does not imply `read`. `canSaveToFolderAt` is the Save panel's rule: `true` for an admin and outside every unit (plain public folders keep today's flow), otherwise `canWriteAt` on the owner; use the strict `canWriteAt` where an owner must be proven. `canWriteIntoOrgUnitAt` is the strict direct-write rule: the path must lie inside a listed unit and that unit (or admin access) must grant `write`, so a DIAL admin outside every unit is not a direct write. `canRequestPublicationAt`
is `true` for an admin and outside units (Core's folder rules decide there) and
needs `read` on the owner inside a unit. A unit listed without its parents still
owns its own folders; missing parents are not guessed.

`isOrgUnitTreeFolder(units, publicPath)` tells whether a public folder belongs
to the org-unit tree, i.e. stays listed while org units are on: the public root,
a unit's own folder, a folder inside a unit, or an ancestor of a unit folder at a
segment boundary (`Acme` when only `Acme/Risk/` is a unit; `Ac` is not). Any
other public folder, and so its subtree, is a plain folder no unit owns. It
describes the folder kind, not a right, so admin access is not consulted.

```ts
import {
  canWriteAt,
  findOwningOrgUnit,
  isOrgUnitTreeFolder,
  OrgUnitNamespace,
  type OrgUnitAccess,
} from '@epam/ai-dial-chat-shared';

const access: OrgUnitAccess = { hasAdminAccess: false, units };
findOwningOrgUnit(access.units, 'Acme/US Risk/Reports'); // the `Acme/US Risk/` unit
canWriteAt(access, 'Acme/US Risk/Reports', OrgUnitNamespace.Applications);
isOrgUnitTreeFolder(access.units, 'Acme'); // true: an ancestor of `Acme/US Risk/`
isOrgUnitTreeFolder(access.units, 'Drafts'); // false: no unit owns or lies under it
```

### NewVersionAlert

Kit `StateScreen` preset shown instead of the app once a newer build has been
deployed: a refresh icon, the heading as the screen's `h1` (naming the
`section`), a message and a `PrimaryButton` that takes focus on mount. It has
no live-region role: the screen is page state, and the focused action is what
gets announced. Takes `NewVersionAlertLabels` (`heading`, `message`,
`reloadLabel`, each with an English default) and `onReload`. The host decides
what reloading means, normally `window.location.reload()`.
`NewVersionAlertColors.icon` sets the icon color (default `--text-accent`).

```tsx
import { NewVersionAlert } from '@epam/ai-dial-chat-shared';

<NewVersionAlert
  onReload={() => window.location.reload()}
  labels={{ heading: t('appUpdate.heading') }}
/>;
```

For a crash screen, use the kit's `ErrorBoundary` from `@epam/ai-dial-ui-kit`:
it catches the error, draws the same `StateScreen` layout and announces the
crash.

### NotificationStack

Portalled stack of kit `Notification` toasts. Plain toasts dismiss themselves
after `dismissDelayMs` (default `5000`); a toast with an `action` or a
`requestId` stays until closed. A `requestId` renders as a copyable "Request ID"
row under the message, with the copy result announced through a `LiveRegion`.
Long messages scroll inside the toast, and the stack scrolls to each new toast.
Strings, including the close button's accessible name (`close`), come from
`NotificationStackLabels` (English defaults); `className`
replaces the default bottom-edge / bottom-end-corner placement; the request-id
row takes `requestIdClassName` (default `'dial-tiny-text'`). The host owns the
list and passes `items` in arrival order.

```tsx
import { NotificationStack } from '@epam/ai-dial-chat-shared';

<NotificationStack
  items={notifications}
  onDismiss={dismissNotification}
  labels={{ requestId: t('notification.requestId.label') }}
/>;
```

### ItemHeader

Item title row with an optional postfix (version, count) and a trailing slot.
The title is highlighted when a search `query` is supplied and truncates with a
tooltip on overflow. Pass `shouldTruncateTitle={false}` for static section
headings that must always render in full. A numeric `postfix` (a count) always
renders in full; a string `postfix` (a version) is capped at 30% of the row and
truncates with a tooltip.

```tsx
import { ItemHeader } from '@epam/ai-dial-chat-shared';

<ItemHeader
  title={item.name}
  postfix={item.version}
  query={searchQuery}
  titleClassName="dial-small-semi-text"
  postfixClassName="dial-tiny-text"
  colors={{ title: 'var(--text-primary)', count: 'var(--text-secondary)' }}
/>;
```

### SortMenuButton

Icon-only sort trigger (`IconArrowsSort` with a tooltip) that opens a menu of
orders and marks the applied one with a trailing check. The trigger is named by
`label` (default `'Sort'`) whichever order is applied, and it renders nothing
when `options` is empty. It holds no sort state of its own: it shows `value` and
reports picks through `onChange`. `colors.icon` sets the glyph color (default
`--text-secondary`); `open` / `onOpenChange` control the menu when the host
needs to close it.

```tsx
import { SortMenuButton } from '@epam/ai-dial-chat-shared';

<SortMenuButton
  label="Sort"
  options={[
    { value: 'newest', label: 'Newest' },
    { value: 'oldest', label: 'Oldest' },
  ]}
  value={sortKey}
  onChange={setSortKey}
/>;
```

### EntityTypeLabel

Entity type rendered as plain uppercase text, colored per type. It shows the raw
type value (`MODEL`, `TOOLSET`, …) unless `label` supplies the visible text, e.g. a
translated type name; the color still follows `type`.

```tsx
import { CatalogEntityType, EntityTypeLabel } from '@epam/ai-dial-chat-shared';

<EntityTypeLabel type={CatalogEntityType.Model} />;
<EntityTypeLabel type={CatalogEntityType.Toolset} label="Toolset" />;
```

### FeaturedChip

Featured badge, drawn as the UI kit's filled `Badge`, whose text and
background colors follow the entity type by default. Pass `style` to override any of the chip's own style properties
(e.g. `backgroundColor`, `color`, `border`) — it is merged on top of the
per-entity-type default, so it always wins.

```tsx
import { CatalogEntityType, FeaturedChip } from '@epam/ai-dial-chat-shared';

<FeaturedChip type={CatalogEntityType.Agent} label="Featured" />;

<FeaturedChip
  type={CatalogEntityType.Agent}
  label="Featured"
  style={{
    backgroundColor: 'var(--bg-control-accent)',
    color: 'var(--text-control-permanent)',
  }}
/>;
```

### EntityHeader

Entity identity block: deployment icon, type label, name, version, and an
optional featured chip. `item` needs only the `EntityHeaderItem` fields, so any
richer catalog model can be passed directly. `statusBadge` renders an
arbitrary badge in the same corner, ahead of the featured chip. `featuredChipStyle`
forwards to the featured chip's own `style` override (see `FeaturedChip` above). `typeLabel`
forwards to `EntityTypeLabel`'s `label`.

```tsx
import { EntityHeader } from '@epam/ai-dial-chat-shared';

<EntityHeader
  item={item}
  iconSize={48}
  query={searchQuery}
  featuredLabel="Featured"
  typeLabel="Model"
  footer={<span>{item.lastUsed}</span>}
/>;
```

### ResourceSummary

Bordered row pairing an entity's identity block with its current-version tag.
Used as the summary row of the Publish flow.

```tsx
import { ResourceSummary } from '@epam/ai-dial-chat-shared';

<ResourceSummary
  item={item}
  versionLabel="Version {version} · current"
  styles={{
    colors: { versionTagText: 'var(--text-accent)' },
    typography: { versionTagClassName: 'dial-tiny-text' },
  }}
/>;
```

Pass `hasVersionTag={false}` to drop the trailing tag and show the version
inline after the name instead, or pass `children` to render arbitrary content
in the row instead of the entity header. The legacy top-level `colors` prop is
still accepted; new consumers should use `styles.colors`.

### ConfirmationIdentityCard

Tinted card echoing the resource a confirmation is about, so the user sees
exactly what the action will affect. Defaults to the `Info` surface; pass
`ConfirmationPopupVariant.Danger` for destructive messaging. Pass `children`
instead of `item` for a resource that is not an `EntityHeaderItem`.

```tsx
import { ConfirmationIdentityCard } from '@epam/ai-dial-chat-shared';
import { ConfirmationPopupVariant } from '@epam/ai-dial-ui-kit';

<ConfirmationIdentityCard
  item={item}
  variant={ConfirmationPopupVariant.Danger}
/>;
```

### ConfirmationView

Body of an in-place confirmation step: the identity card, the confirmation
copy, and an optional consequence list. Presentational only — the caller owns
the state and the action itself. Pair it with
[`ConfirmationFooter`](#confirmationfooter). `@epam/ai-dial-catalog`'s details
panel renders the two as an in-panel sub-view, which is why they are two
components rather than one; a caller with no panel to host the step wants
[`ConfirmationDialog`](#confirmationdialog), which composes them into a
centered dialog.

```tsx
import { ConfirmationView } from '@epam/ai-dial-chat-shared';
import { ConfirmationPopupVariant } from '@epam/ai-dial-ui-kit';

<ConfirmationView
  item={item}
  variant={ConfirmationPopupVariant.Danger}
  message={
    <>
      Are you sure you want to delete <strong>{item.name}</strong>? This action
      is permanent and cannot be undone.
    </>
  }
  consequences={['Users who rely on it will lose access', 'Cannot be undone']}
/>;
```

Pass `identity` to replace the default card for a resource that has no
`EntityHeaderItem`, `details` for content between the message and the bullets
(such as the names a bulk action affects), and `children` for a step that needs an input before it can
be confirmed — the caller owns that input's state and disables confirming
until it is satisfied. With neither `item` nor `identity` the card is omitted,
which suits a confirmation that is not about a particular resource. `className`
is merged onto the view root, e.g. `pt-0` to drop its default top padding.

### ConfirmationFooter

Action row for a confirmation step: a text Cancel and a confirm button colored
by `variant`, which for `Danger` also carries a leading trash icon. `isLoading`
swaps that icon for a spinner, disables both actions, and announces
`loadingStatusLabel` politely; `isConfirmDisabled` blocks only confirming, so a
step whose input is unsatisfied can still be cancelled.

```tsx
import { ConfirmationFooter } from '@epam/ai-dial-chat-shared';
import { ConfirmationPopupVariant } from '@epam/ai-dial-ui-kit';

<ConfirmationFooter
  confirmLabel="Delete"
  cancelLabel="Cancel"
  variant={ConfirmationPopupVariant.Danger}
  loadingStatusLabel="Deleting"
  onConfirm={handleDelete}
  onCancel={handleCancel}
/>;
```

### ConfirmationIdentityRow

Identity of a resource that has no `EntityHeaderItem` — a conversation or a
scheduled task, say — laid out as icon, type and name for
[`ConfirmationIdentityCard`](#confirmationidentitycard)'s `children`, so those
resources get the same card as a catalog entity. The icon comes from the host,
which owns the glyph set; pass `typeLabel` in sentence case, since the default
class uppercases it.

```tsx
import {
  ConfirmationIdentityCard,
  ConfirmationIdentityRow,
} from '@epam/ai-dial-chat-shared';
import { ConfirmationPopupVariant } from '@epam/ai-dial-ui-kit';

<ConfirmationIdentityCard variant={ConfirmationPopupVariant.Danger}>
  <ConfirmationIdentityRow
    icon={<IconMessage aria-hidden />}
    typeLabel="Chat"
    name={conversation.title}
  />
</ConfirmationIdentityCard>;
```

### ConfirmationDialog

[`ConfirmationView`](#confirmationview) and
[`ConfirmationFooter`](#confirmationfooter) inside the kit's `Popup` — the same
content block the catalog's details panel shows in place, for a surface with no
panel to host it. It takes every `ConfirmationView` prop plus the dialog's own,
and while `isLoading` is set it blocks every route out, not only the two
buttons the footer disables: the header close control, Escape and an outside
click all stop working, because dismissing mid-request would leave the surface
behind contradicting an action that is still running.

`title` is a string rather than a node so the kit names the dialog with it; a
node header would open the dialog unnamed. `viewClassName` is merged onto the
content view root and `footerStyles` is forwarded to the action row — e.g.
`viewClassName="pt-0"` with `footerStyles={{ colors: { border: 'transparent' } }}`
drops the content view's top padding and the action row's top border, as the
scheduled-task delete modal does.

```tsx
import { ConfirmationDialog } from '@epam/ai-dial-chat-shared';
import { ConfirmationPopupVariant } from '@epam/ai-dial-ui-kit';

<ConfirmationDialog
  open={isDeleteOpen}
  title="Delete chat"
  variant={ConfirmationPopupVariant.Danger}
  item={item}
  message={
    <>
      Are you sure you want to delete <strong>{item.name}</strong>? This action
      is permanent and cannot be undone.
    </>
  }
  consequences={['Cannot be undone']}
  confirmLabel="Delete"
  cancelLabel="Cancel"
  loadingStatusLabel="Deleting…"
  isLoading={isDeleting}
  onConfirm={handleDelete}
  onClose={closeDelete}
/>;
```

### DeleteConfirmationView

The delete confirmation body every delete surface shows, built on
[`ConfirmationView`](#confirmationview). Pass `names`: one name goes in a
neutral `ResourceSummary` card (red with `identityVariant={ConfirmationPopupVariant.Danger}`), with the optional `icon` and `typeLabel`;
several are counted in the card (`labels.itemCount`) and listed under the
message, up to `maxListedNames` (10), with the rest summed up by
`labels.moreItems`. `consequences` are listed before the final
`labels.cannotBeUndone` bullet. Use it bare where a host owns the dialog frame,
such as the file manager's `deleteConfirmBody`.

```tsx
import { DeleteConfirmationView } from '@epam/ai-dial-chat-shared';

<DeleteConfirmationView
  names={['report.pdf', 'notes.txt']}
  message={
    <>
      Are you sure you want to delete <strong>2 items</strong>? This action is
      permanent and cannot be undone.
    </>
  }
/>;
```

### DeleteConfirmationDialog

[`DeleteConfirmationView`](#deleteconfirmationview) in the kit's `Popup` with a
danger [`ConfirmationFooter`](#confirmationfooter), for one resource or a
selection. Like [`ConfirmationDialog`](#confirmationdialog), it blocks every
dismissal route while `isLoading` is set. All strings have English defaults and
can be overridden through `labels` (`confirm`, `cancel`, `deleting`,
`cannotBeUndone`, `itemCount`, `moreItems`). `children` render after the
consequences, for an inline error.

```tsx
import { DeleteConfirmationDialog } from '@epam/ai-dial-chat-shared';

<DeleteConfirmationDialog
  open={isDeleteOpen}
  title="Delete chat"
  names={[conversation.title]}
  icon={<IconMessageCircle aria-hidden />}
  message={
    <>
      Are you sure you want to delete <strong>{conversation.title}</strong>?
      This action is permanent and cannot be undone.
    </>
  }
  isLoading={isDeleting}
  onConfirm={handleDelete}
  onClose={closeDelete}
>
  {error && <ErrorMessageNotification message={error} />}
</DeleteConfirmationDialog>;
```

### DeleteConfirmationDrawer

[`DeleteConfirmationView`](#deleteconfirmationview) in the kit's `SideDrawer` — the side panel the catalog shows for an item — with a danger [`ConfirmationFooter`](#confirmationfooter) pinned under the scrolling body. It takes the same props as the view plus `open`, `title`, `isLoading`, `onConfirm` and `onClose`. While `isLoading` is set, Cancel, the close control, Escape and a backdrop press are all blocked. `labels` adds `confirm`, `cancel`, `deleting` and `close` (all English by default) to the view's labels.

```tsx
import { DeleteConfirmationDrawer } from '@epam/ai-dial-chat-shared';

<DeleteConfirmationDrawer
  open={isDeleteOpen}
  title="Delete project"
  names={[project.name]}
  message={
    <>
      Are you sure you want to delete <strong>{project.name}</strong>? This
      action is permanent and cannot be undone.
    </>
  }
  consequences={[
    'All shared configurations will be lost',
    'Users who rely on it will lose access',
  ]}
  isLoading={isDeleting}
  onConfirm={handleDelete}
  onClose={closeDelete}
/>;
```

### TextRefinementField

Label row with kit `GhostButton` actions, plus a polite status region and an
error alert, around one field driven by
[`useTextRefinement`](#text-refinement-lifecycle). The main action reads
"Refine with AI", then "Refining" with a spinner (disabled) while a request
runs, then "Regenerate" once a result has replaced the text; "Restore original"
appears before it while there is a draft to restore. While a request runs, the
`input`/`textarea` whose `id` equals `fieldId` is read-only and keeps showing
the text that was sent. The success and restore messages are announced but not
shown (the actions already show those states); "No changes were needed." and
errors are visible. The group is named by the label and described by the error
while one is shown; Restore original returns focus to the main action. With
`isEnabled={false}` it renders `children` alone, so the
host keeps its own label. An optional `caption` (e.g. a `12/500` character
counter) sits at the end of the row below the control, beside the status, so
neither shifts the layout when the other appears; it is rendered in both modes.
Copy comes from `labels` (`TextRefinementLabels`), each key with an English
default. In generate mode (`refinement.isGenerateMode`) the main action reads
`generateWithAiLabel` ("Generate with AI"), then `generateGeneratingLabel`
("Generating") while pending; the pending and success announcements use
`generatePendingAriaLabel` ("Generating text") and `generateSuccessAriaLabel`
("Text generated"), and a failure shows `generateErrorLabel` ("Could not
generate this text. Please try again."). The generate wording follows the mode
the request started in, so a generation error keeps its copy even after
Restore original returns the field to refine mode. Regenerate, Restore original
and the unchanged-result message reuse the refine labels.

```tsx
import { useState } from 'react';
import {
  TextRefinementField,
  useTextRefinement,
  type TextGenerationCallback,
  type TextRefinementCallback,
} from '@epam/ai-dial-chat-shared';

function DescriptionField({
  name,
  onRefine,
  onGenerate,
}: {
  name: string;
  onRefine?: TextRefinementCallback;
  onGenerate?: TextGenerationCallback;
}) {
  const [value, setValue] = useState('');
  const refinement = useTextRefinement({
    value,
    onChange: setValue,
    onRefine,
    onGenerate,
    canGenerate: Boolean(name.trim()),
  });
  return (
    <TextRefinementField
      isEnabled={Boolean(onRefine)}
      fieldId="description"
      label="Description"
      required
      refinement={refinement}
      disabled={false}
      labels={{
        refineWithAiLabel: 'Refine with AI',
        generateWithAiLabel: 'Generate with AI',
      }}
    >
      <textarea
        id="description"
        value={value}
        onChange={(event) => {
          refinement.reset();
          setValue(event.target.value);
        }}
      />
    </TextRefinementField>
  );
}
```

## Hooks

### useAvailableHeightCap

Measures the height still available below an element inside its nearest
scrollable ancestor and writes it to a CSS custom property, so a user-resizable
control can be capped at the room its form actually has instead of a fixed
fraction of the viewport. Returns a callback ref (`RefCallback`) to pass as the
element's `ref`; the property inherits, so the class that reads it may target a
descendant. React attaches and detaches it on the element's own lifecycle, so
an element that renders after the calling component has mounted (behind a
loading state), is replaced, or is removed is followed whichever component
re-renders it.

```tsx
import {
  MARKDOWN_EDITOR_MAX_HEIGHT_CLASS_NAME,
  useAvailableHeightCap,
} from '@epam/ai-dial-chat-shared';

const editorCapRef = useAvailableHeightCap<HTMLDivElement>();

<div ref={editorCapRef} className={MARKDOWN_EDITOR_MAX_HEIGHT_CLASS_NAME}>
  <MarkdownEditor value={value} onChange={setValue} />
</div>;
```

Options: `bottomGap` (pixels kept below the element, default `16`),
`minHeight` (smallest cap written, default `200`, so a field below the
fold stays usable) and `cssVariable` (default
`RESIZABLE_FIELD_MAX_HEIGHT_CSS_VARIABLE`).

### useControlErrorAssociation

`useControlErrorAssociation(getControl, errorId, hasError)` links a field
error to a control that takes no `aria-describedby` / `aria-invalid` prop —
the kit `MarkdownEditor`, or a host-composed selector (the kit `Calendar`
takes `ariaDescribedBy` and `invalid` since kit 0.16, so pass those instead). While
`hasError` is `true` it adds `errorId` to the control's `aria-describedby`
(keeping any other ids) and sets `aria-invalid`; otherwise it removes both.
It runs after every render, so a lazily mounted control is picked up once it
appears. Render the error with the same id — the kit `ErrorText` has no
live-region role, so the link is what tells a screen reader about it.

```tsx
import { useControlErrorAssociation } from '@epam/ai-dial-chat-shared';
import { ErrorText } from '@epam/ai-dial-ui-kit';
import { useId } from 'react';

const errorId = useId();
useControlErrorAssociation(
  () => document.getElementById(editorId),
  errorId,
  Boolean(error),
);

<ErrorText id={errorId} text={error} />;
```

### useHasBeenTrue

Returns `true` from the first render in which its argument is `true`, and keeps
returning `true` afterwards. Use it to mount a lazily loaded overlay the first
time it opens: a mounted `React.lazy` component requests its chunk even while it
renders nothing. The overlay then stays mounted after it closes, so its close
transition and focus return behave as before.

```tsx
import { useHasBeenTrue } from '@epam/ai-dial-chat-shared';

const hasOpened = useHasBeenTrue(isOpen);

return hasOpened ? (
  <Suspense fallback={null}>
    <LazyPanel isOpen={isOpen} />
  </Suspense>
) : null;
```

### useIsMobile

Returns `true` when the viewport matches the mobile breakpoint.

```tsx
import { useIsMobile } from '@epam/ai-dial-chat-shared';

const isMobile = useIsMobile();
```

`useIsMobile`, `useIsTablet` and `useIsPhone` read their media query during
render, so when one component calls several of them they agree in every render
of a breakpoint crossing.

### useIsTextClipped

`useIsTextClipped(isMeasuring, contentKey)` reports whether an element's text
overflows horizontally, so a caller can offer an expand control only when
something is actually hidden. It measures while `isMeasuring` is `true` (the
element is in its truncated state) and keeps the last result once the caller
lets the text wrap; a change of `contentKey` forces a re-measure.

```tsx
import { useIsTextClipped } from '@epam/ai-dial-chat-shared';

const { ref, isClipped } = useIsTextClipped<HTMLSpanElement>(
  !isExpanded,
  title,
);

<span ref={ref} className={isExpanded ? undefined : 'truncate'}>
  {title}
</span>;
```

### useIsVerticallyClamped

`useIsVerticallyClamped(content)` reports whether a `line-clamp-*` (or any
`overflow: hidden`) element, or one of its direct children such as the kit
`Highlight` span, hides part of its text vertically, so a caller can show the
full text in a tooltip only when something is cut off. It re-measures when the
element resizes and when `content` changes.

```tsx
import { useIsVerticallyClamped } from '@epam/ai-dial-chat-shared';
import { Tooltip } from '@epam/ai-dial-ui-kit';

const { ref, isClamped } = useIsVerticallyClamped<HTMLSpanElement>(name);

<Tooltip asChild tooltip={name} hideTooltip={!isClamped}>
  <span ref={ref} className="line-clamp-2">
    {name}
  </span>
</Tooltip>;
```

### useUnsavedChangesGuard

`useUnsavedChangesGuard(isDirty)` defers a "leave the form" action until the user confirms discarding. `guard(action)` runs `action` at once when `isDirty` is `false`; otherwise it stores the action and sets `isConfirmOpen`. `confirm()` closes the confirmation and runs the stored action, `dismiss()` closes it and drops the action. While `isDirty` is `true` the hook also registers a `beforeunload` listener so the browser warns before the page unloads. The hook renders nothing — pair it with a confirmation such as `ConfirmationDialog`, and compute `isDirty` yourself.

```tsx
import {
  ConfirmationDialog,
  useUnsavedChangesGuard,
} from '@epam/ai-dial-chat-shared';

const { guard, isConfirmOpen, confirm, dismiss } =
  useUnsavedChangesGuard(isDirty);

<button type="button" onClick={() => guard(goBack)}>
  Cancel
</button>;
<ConfirmationDialog
  open={isConfirmOpen}
  title="Discard unsaved changes?"
  message="You have unsaved changes. Leaving now will discard them."
  confirmLabel="Discard changes"
  cancelLabel="Keep editing"
  onConfirm={confirm}
  onClose={dismiss}
/>;
```

### UnsavedChangesProvider, useUnsavedChanges and the leave-guard hooks

A page-wide unsaved-changes guard: one "Discard unsaved changes?" dialog shared by every form page below the provider, the dirty state of the one form mounted at a time, and a confirm/discard flow for exits that are not router transitions (such as Log out). It knows no router — the host builds its blocker on the two leave-guard hooks. All of it is in the root entry, with no peer beyond the package's own.

- `UnsavedChangesProvider` renders `ConfirmationDialog` with `ConfirmationPopupVariant.Danger`. `labels` (`UnsavedChangesLabels`) takes `title` (default `'Discard unsaved changes?'`), `message` (default `'You have unsaved changes. Leaving now will discard them.'`), `confirmLabel` (default `'Discard changes'`) and `cancelLabel` (default `'Keep editing'`); each omitted field keeps its default. Escape, the close control and an outside click act as Keep editing.
- `useUnsavedChanges()` returns `{ hasUnsavedChanges, requestDiscard }` (`UnsavedChangesContextValue`) and throws outside the provider. `requestDiscard(onDiscard)` opens the dialog; Discard changes lets the next page unload pass without the native prompt, closes the dialog and runs `onDiscard`; Keep editing runs nothing.
- `useUnsavedChangesLeaveGuard({ isDirty })` registers the form's dirty state with the provider (cleared on unmount), adds a `beforeunload` listener while `isDirty` is `true` unless a confirmed `requestDiscard` already allowed the unload, and returns `{ shouldBlockLeave, allowNextNavigation }` (`UnsavedChangesLeaveGuardResult`). `shouldBlockLeave(isLeaving)` is stable and reads the latest `isDirty`: it returns `isDirty && isLeaving`, except that the first call after `allowNextNavigation()` returns `false` and consumes that one-shot bypass. Pass your own "does this transition leave the form" decision as `isLeaving`.
- `useUnsavedChangesLeaveConfirmation({ isBlocked, onDiscard, onKeep })` opens the dialog while `isBlocked` is `true` — Discard changes runs `onDiscard`, Keep editing or a dismissal runs `onKeep` — and closes it without running either once `isBlocked` turns `false` or the caller unmounts. A dialog opened by `requestDiscard` is left open.

Call both leave-guard hooks from one page at a time, inside the provider. With react-router's `useBlocker`:

```tsx
import {
  UnsavedChangesProvider,
  useUnsavedChangesLeaveConfirmation,
  useUnsavedChangesLeaveGuard,
} from '@epam/ai-dial-chat-shared';
import { useCallback } from 'react';
import { useBlocker, type BlockerFunction } from 'react-router';

const useLeaveGuard = (isDirty: boolean) => {
  const { shouldBlockLeave, allowNextNavigation } = useUnsavedChangesLeaveGuard(
    { isDirty },
  );
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      shouldBlockLeave(currentLocation.pathname !== nextLocation.pathname),
    [shouldBlockLeave],
  );
  const blocker = useBlocker(shouldBlock);
  useUnsavedChangesLeaveConfirmation({
    isBlocked: blocker.state === 'blocked',
    onDiscard: () => blocker.proceed?.(),
    onKeep: () => blocker.reset?.(),
  });
  return allowNextNavigation;
};

<UnsavedChangesProvider labels={{ title: t('unsavedChanges.title') }}>
  <App />
</UnsavedChangesProvider>;
```

### MarkdownImagePolicyProvider and useMarkdownImagePolicy

Decides which images `MarkdownRenderer` may fetch. Every parsed `http(s)`
image URL reaches the policy, same-origin ones included. Without a provider
same-origin images render and every cross-origin image is blocked.

- `MarkdownImagePolicyProvider` takes `policy` (`MarkdownImagePolicy`):
  `isImageAllowed(url: URL, context: MarkdownImageUrlContext) => boolean`,
  where `context.isSameOrigin` says whether `url` has the page's origin, and
  optional `labels` (`MarkdownImagePolicyLabels`) with `blockedImage`
  (default `'External image blocked'`). Memoize `policy` in the host.
- `useMarkdownImagePolicy()` returns the nearest policy, or the same-origin-only
  default outside a provider; it does not throw.

Same-origin is not the same as first-party. If your origin serves routes that
forward their path or query to someone else (a proxy to an application route or
an MCP server, say), mount a provider that allows only your own image endpoints
for same-origin URLs; the lib knows none of your routes. Likewise, only allow
cross-origin origins you control: one that echoes its URL to a third party,
such as an open image resizer, lets the image URL carry conversation text there
again.

```tsx
import {
  MarkdownImagePolicyProvider,
  type MarkdownImagePolicy,
} from '@epam/ai-dial-chat-shared';
import { useMemo } from 'react';

const policy = useMemo<MarkdownImagePolicy>(
  () => ({
    isImageAllowed: (url, { isSameOrigin }) =>
      isSameOrigin
        ? url.pathname.startsWith('/files/')
        : url.origin === 'https://img.example.com',
    labels: { blockedImage: t('chat.blockedExternalImage') },
  }),
  [t],
);

<MarkdownImagePolicyProvider policy={policy}>
  <App />
</MarkdownImagePolicyProvider>;
```

Attachment previews use the same decision. `classifyMarkdownImageUrl(url, isImageAllowed)` resolves a URL against the page and returns a `MarkdownImageUrlVerdict` (`Allowed`, `Blocked` or `Unfetchable`), so a host can check a final image URL with the policy it already mounted. When a supplied `resolvePreviewUrl` returns `null`, `undefined` or an empty string, `messageAttachmentToDisplayAttachment` sets `isPreviewBlocked: true` and omits all source fields. The identifier stays stable for editing and deduplication. Only omitting the resolver entirely retains the raw image URL. A separate reference is a link and never supplies a thumbnail.

For a file that cites another resource, `DisplayAttachment.contentType` describes the primary file. For a reference-only item, the mapper uses the explicit reference MIME type, then the path extension, then the attachment MIME type.

## Utilities

```tsx
import {
  mergeClasses,
  buildCssVars,
  copyToClipboard,
  makeOutsideInert,
  copyMarkdownAsRichText,
  markdownToRichTextHtml,
  formatLastUsed,
  formatFileSize,
  formatCost,
  formatPrice,
  formatUnitPrice,
  extractInitials,
  pickAvatarColor,
  isAudioTranscriptionSupported,
  getBaseMimeType,
  normalizeMimeType,
  parseMimeType,
  isInlineHtmlWidgetMime,
  INLINE_HTML_WIDGET_MIME_TYPE,
  ensureDownloadFilename,
  downloadTextFile,
  triggerBlobDownload,
  encodeJsonToBase64,
  decodeJsonFromBase64,
  serializeMarkdownTableRows,
  MarkdownTableCopyFormat,
  DEFAULT_MARKDOWN_TABLE_DOWNLOAD_FILENAME,
  MARKDOWN_TABLE_CSV_MIME_TYPE,
  getUtf8ByteLength,
  truncateToUtf8Bytes,
  ENTITY_NAME_MAX_LENGTH,
  ENTITY_DESCRIPTION_MAX_LENGTH,
  ENTITY_INSTRUCTIONS_MAX_LENGTH,
  RESOURCE_VERSION_PATTERN,
  STORED_RESOURCE_VERSION_PATTERN,
  exceedsMaxLength,
  hasControlCharacters,
  sanitizeConversationName,
  stripTrailingDots,
  PROHIBITED_CONVERSATION_NAME_CHARS_RE,
  extractPromptParams,
  resolvePromptParams,
  buildPromptParamDefaults,
} from '@epam/ai-dial-chat-shared';

// Length limits shared by every entity editor (prompts, skills, toolsets,
// applications, scheduled tasks): name 256, description 2000, instructions 50000.
const isNameTooLong = exceedsMaxLength(name.trim(), ENTITY_NAME_MAX_LENGTH);
const isNameMultiline = hasControlCharacters(name); // line breaks, tabs, NUL, …

// Version rule shared with the chat API: 1-64 of letters, digits, `_`, `.`, `+`, `-`; no trailing dot, no `__`, no leading `_` (`__` separates the name from the version in the stored path).
const isVersionValid = RESOURCE_VERSION_PATTERN.test(version);

// Rule for a version that already exists or does not create a path (an update, a publish): the same characters with no length limit and without the three exclusions, so a version stored under the earlier rules still saves.
const isStoredVersionValid = STORED_RESOURCE_VERSION_PATTERN.test(version);

// Merge conditional class names — the only supported way to compose classes.
// Conflicting utilities collapse to the last one, including the workspace
// theme's own `shadow-chat-button` against the stock shadow scale.
const className = mergeClasses('base-class', isActive && 'active');

// Map a *Colors object to CSS custom property declarations; undefined values are dropped
const cssVars = buildCssVars({ '--cs-text': colors?.text });

// Serialize a rendered <table>'s rows to CSV or Markdown, the formats MarkdownTable's own copy actions use.
// A KaTeX-rendered cell comes back as the LaTeX it was built from, so the math survives a round trip.
// In Markdown a pipe inside a formula is written as `\vert` / `\Vert`, which renders the same glyphs and
// cannot split the row; CSV columns keep the bare source.
const csv = serializeMarkdownTableRows(
  Array.from(tableElement.rows),
  MarkdownTableCopyFormat.Csv,
);
downloadTextFile(
  csv,
  DEFAULT_MARKDOWN_TABLE_DOWNLOAD_FILENAME,
  MARKDOWN_TABLE_CSV_MIME_TYPE,
);

// Copy markdown as both flavours: rich text for Word/Gmail/Slack, raw markdown for plain-text targets.
// Styling travels inline, so a pasted table keeps its border, header band, dividers, and zebra rows.
copyMarkdownAsRichText(message.content);

// While an overlay portalled to <body> is open, take every other child of <body>
// out of the tab order and the accessibility tree; the returned function restores them.
// A child that was already inert stays inert.
const restoreOutside = makeOutsideInert(overlayElement);

// Store JSON in web storage as Unicode-safe base64 — the wrap satisfies
// clear-text-storage security scanning and is an encoding, not encryption;
// `btoa` alone would throw on characters above U+00FF (e.g. Cyrillic ids).
// decodeJsonFromBase64 throws on malformed input; the caller handles failures.
sessionStorage.setItem('flow-state', encodeJsonToBase64({ toolsetId, state }));
const restored = decodeJsonFromBase64<{ toolsetId: string }>(
  sessionStorage.getItem('flow-state') ?? '',
);

// The same HTML on its own, for a caller that writes the clipboard itself or renders an export
const html = markdownToRichTextHtml(message.content);

// Format a USD amount, keeping significant digits for sub-dollar values
formatPrice(0.3); // '$0.3'
formatPrice(0.00000015); // '$0.00000015'

// Format accumulated USD usage to cents
formatCost(0.788438); // '$0.79'

// Re-quote a DIAL Core per-unit price per 1M tokens or characters for display
formatUnitPrice('0.000003', 'token'); // '$3/M tokens'
formatUnitPrice('0.00000015', 'char_without_whitespace'); // '$0.15/M chars without whitespace'

// Derive an avatar's initials and its deterministic color from a name
const initials = extractInitials(user.displayName);
const { background, foreground } = pickAvatarColor(user.displayName);

// Canonicalize a MIME type before comparing it — case and parameters dropped, aliases resolved
getBaseMimeType('Application/JSON; charset=utf-8'); // 'application/json'
normalizeMimeType('text/json'); // 'application/json'

// Split a MIME type into a lower-cased base type and parameters (whitespace- and quote-tolerant)
parseMimeType('Text/HTML; charset=utf-8; Profile="dial-inline"');
// { baseType: 'text/html', params: { charset: 'utf-8', profile: 'dial-inline' } }

// Detect the `text/html;profile=dial-inline` marker of an inline HTML widget (`MimeProfile.DialInline` names the profile value)
isInlineHtmlWidgetMime(INLINE_HTML_WIDGET_MIME_TYPE); // true
isInlineHtmlWidgetMime('text/html'); // false

// Ensure a download filename carries a file extension; derives one from the url path or MIME type when absent
ensureDownloadFilename(
  'Q3 Summary',
  'files/bucket/Q3_2026.xlsx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
); // 'Q3 Summary.xlsx'
ensureDownloadFilename('report.pdf', undefined, undefined); // 'report.pdf' — unchanged

// Strip characters DIAL Core rejects in a conversation name (tab, ": ; / \ , = { } % &)
sanitizeConversationName('bad:name/here'); // 'badnamehere'

// Strip trailing dots from a conversation name
stripTrailingDots('My Chat...'); // 'My Chat'

// Regex of the prohibited characters (useful for testing a value before mutating it)
PROHIBITED_CONVERSATION_NAME_CHARS_RE.test('clean name'); // false

// Read the {{name}} / {{name|defaultValue}} parameters out of a prompt body,
// distinct and in first-occurrence order
extractPromptParams('Reply in {{language|Spanish}}, {{tone}} tone.');
// [{ name: 'language', defaultValue: 'Spanish' }, { name: 'tone' }]

// Seed a form with the defaults, keyed by parameter name
buildPromptParamDefaults(extractPromptParams(content)); // { language: 'Spanish' }

// Substitute the collected values, falling back to each token's own default
resolvePromptParams('Reply in {{language|Spanish}}.', {}); // 'Reply in Spanish.'
```

## Constants

```tsx
import {
  MIME_TYPE_ALIASES,
  MIME_TYPE_EXT_MAP,
  MIME_TYPE_WILDCARD,
  MIME_TYPE_AUDIO_PREFIX,
  HIDDEN_FILE,
  BASE_MD_ICON_PROPS,
  BASE_LG_ICON_PROPS,
  ENTITY_TYPE_COLOR,
  ENTITY_TYPE_BG_COLOR,
  TAG_INPUT_TAG_CLASS_NAME,
  RESIZABLE_TEXTAREA_CLASS_NAME,
  RESIZABLE_FIELD_MAX_HEIGHT_CSS_VARIABLE,
  MARKDOWN_EDITOR_MAX_HEIGHT_CLASS_NAME,
  MARKDOWN_EDITOR_FILL_HEIGHT_CLASS_NAME,
  MARKDOWN_EDITOR_PREVIEW_LIST_CLASS_NAME,
  SELECT_LIST_MAX_HEIGHT_PX,
  SELECT_LIST_MAX_HEIGHT_CLASS_NAME,
} from '@epam/ai-dial-chat-shared';
```

| Constant                                     | Purpose                                                                              |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| `MIME_TYPE_ALIASES`                          | Non-canonical MIME spelling → canonical type, read by `normalizeMimeType`            |
| `MIME_TYPE_EXT_MAP`                          | MIME type → file extension, for labels and download file names                       |
| `MIME_TYPE_WILDCARD`                         | `*/*`, the "any type accepted" sentinel in attachment allowlists                     |
| `MIME_TYPE_AUDIO_PREFIX`                     | `audio/`, used to detect transcription-capable attachment types                      |
| `HIDDEN_FILE`                                | `.dial_folder`, the marker file DIAL Core writes into folders                        |
| `PUBLIC_BUCKET`                              | `public`, the DIAL Core bucket holding organization-wide resources                   |
| `BASE_MD_ICON_PROPS` / `BASE_LG_ICON_PROPS`  | Default `size`/`stroke` pairs for Tabler icons at each scale step                    |
| `ENTITY_TYPE_COLOR` / `ENTITY_TYPE_BG_COLOR` | `CatalogEntityType` → text and surface color tokens                                  |
| `TAG_INPUT_TAG_CLASS_NAME`                   | `tagClassName` for `TagInput`, so its tags stay visible in the field                 |
| `RESIZABLE_TEXTAREA_CLASS_NAME`              | `className` for a resizable `Textarea`, capping drag height at `50vh`                |
| `RESIZABLE_FIELD_MAX_HEIGHT_CSS_VARIABLE`    | Custom property `useAvailableHeightCap` writes the measured cap to                   |
| `MARKDOWN_EDITOR_MAX_HEIGHT_CLASS_NAME`      | `className` capping `MarkdownEditor`'s drag bar at that measured cap                 |
| `MARKDOWN_EDITOR_FILL_HEIGHT_CLASS_NAME`     | `className` stretching `MarkdownEditor` to that cap; pair with `showDragbar={false}` |
| `MARKDOWN_EDITOR_PREVIEW_LIST_CLASS_NAME`    | `className` restoring list markers in the `MarkdownEditor` preview                   |
| `SELECT_LIST_MAX_HEIGHT_PX`                  | `344`, the design's maximum select-list length, for a measured cap                   |
| `SELECT_LIST_MAX_HEIGHT_CLASS_NAME`          | `max-h-[344px]`, the same cap for an options scroll box                              |

## Stylesheet

The package ships Tailwind-generated CSS for its components (`DialFileManagerShell`, `OperationLoaderModal`, etc.). Import it once in the host application's entry point:

```ts
import '@epam/ai-dial-chat-shared/styles.css';
```

## File Manager

Shared file-manager surface: the `DialFileManagerShell` component, its supporting modals, a headless scroll hook, and the contracts consumed by `@epam/ai-dial-chat-hooks`'s `useDialFileManager`. All i18n strings are resolved by the host and passed as props — the components never call `useTranslation`.

The two components that render the grid — `DialFileManagerShell` and `FileManagerAttachModal` — are exported from the **`./file-manager` entry only**, because they are what makes `@epam/ai-dial-react-file-manager` (and its `ag-grid-community` peer) something your bundler has to resolve. Everything else here — the controller and label contracts, the variant enums, `AttachResult`, the path helpers, `useGridEditingScroll`, and the two grid-free modals — comes from the root entry and touches the grid in type position only.

### DialFileManagerShell

Full-featured file-manager grid (backed by `@epam/ai-dial-react-file-manager`) that binds a `FileManagerController` to the complete set of file-management actions. The shell owns the grid rendering, search, upload progress modal, operation loader modal, and bulk-action toolbar. Tabs, active tab, selection, and the browser-download callback are explicit host props. Copy and Move open the shell's own end-edge destination panel (`FolderDestinationPanel` from the file manager, rendered by `FileManagerDestinationPanel`) over the section the items come from, so the host supplies no destination picker; the panel's text comes from `DialFileManagerShellLabels`.

```tsx
import {
  type FileManagerController,
  type DialFileManagerShellLabels,
  DialFileManagerVariant,
  DialFileManagerActionProfile,
} from '@epam/ai-dial-chat-shared';
import { DialFileManagerShell } from '@epam/ai-dial-chat-shared/file-manager';

<DialFileManagerShell
  controller={controller} // FileManagerController
  variant={DialFileManagerVariant.Standalone}
  actionProfile={DialFileManagerActionProfile.Browse}
  activeTab={activeTab}
  tabs={tabs}
  onTabChange={setActiveTab}
  selectedPaths={selectedPaths}
  onSelectedPathsChange={setSelectedPaths}
  labels={labels} // DialFileManagerShellLabels
/>;
```

### FileManagerController

Structural interface consumed by `DialFileManagerShell`. Contains exactly the fields of `UseDialFileManagerResult` that the shell reads. A `UseDialFileManagerResult` (or `UseDialFileManagerSectionsResult`) value is structurally assignable to this interface without a cast. Tabs, active tab, selection, and host callbacks are outside this contract.

The optional `sectionTab` is the source tab of the browsed folder when the host shows the combined All tab. The shell gates its per-tab behaviour — the upload-archive toolbar entry, the root empty state — on `sectionTab ?? activeTab`, while `activeTab` stays the tab-strip value and the `treeHeaderByTab` key.

```ts
import type { FileManagerController } from '@epam/ai-dial-chat-shared';
```

### DialFileManagerShellLabels

Pre-translated strings the shell renders as-is. The Copy/Move panel reads the required `getCopyDestinationTitle`, `getMoveDestinationTitle`, `copyDestinationHeading`, `moveDestinationHeading`, `copyDestinationButton`, `moveDestinationButton`, `addFolderLabel`, `moveSourceDisabledTooltip` and `movedIntoItselfTooltip`, plus the optional `destinationPanelTexts` (`FileManagerDestinationPanelTexts`): Cancel and close, folder search and its empty state, the add sibling/child and cancel-creation actions, the four folder-name errors, `sameAsParentTooltip` (the reason a Copy or Move destination is disabled when its name equals the name of a copied or moved folder; English default `A folder cannot have the same name as its parent folder.`), the hidden-name notice, Retry, and `createFolderFailedMessage`, announced when creating a folder fails. A field left unset keeps the file manager package's English default. The shell never calls `useTranslation` — every host passes these via its own i18n. `treeHeaderByTab` and `emptyStateByTab` are keyed by every `DialFileManagerTabs` member, `all` included. The optional `searchPlaceholderByTab` sets the search field placeholder for the browsed folder's source tab (`sectionTab ?? activeTab`); a tab without an entry keeps the file manager's default. The optional `filesLoadingLabel`, `foldersLoadingLabel` and `metadataLoadingLabel` are what assistive technology hears while the file grid, the folder tree and the Info popup show their loading skeletons; the shell passes them to the file manager's `filesLoadingLabel`, `treeOptions.loadingLabel` and `fileMetadataPopupOptions.loadingLabel`, and unset ones keep its English defaults (`'Loading files'`, `'Loading folders'`, `'Loading file information'`).

```ts
import type { DialFileManagerShellLabels } from '@epam/ai-dial-chat-shared';
```

### DialFileManagerShellStyles

Color overrides for the shell, passed as `styles`. `colors.surface` sets the background of the shell's surface and of the grid area (`--dfms-surface`, default `--bg-layer-base`). A host can instead set `--dfms-surface` on any ancestor, which is how a responsive value is applied. In the attach variant, `colors.treeBackground`, `colors.treeBorder` and `colors.treeShadow` color the folder tree, its divider and the shadow on its end edge (`--dfms-tree-bg` / `--dfms-tree-border` / `--dfms-tree-shadow`, default `--bg-layer-raised` / `--stroke-tertiary` / 10% blue), and `colors.overlayBackdrop` colors the scrim behind the operation spinner (`--dfms-overlay-backdrop`, default `--bg-backdrop`). `operationLoader` (`OperationLoaderModalColors`) is forwarded to the copy/move `OperationLoaderModal`, and `operationLoaderTextClassName` sets its progress-line type (default `'dial-small-text'`).

```ts
import type { DialFileManagerShellStyles } from '@epam/ai-dial-chat-shared';

const styles: DialFileManagerShellStyles = {
  colors: { surface: 'transparent' },
  operationLoader: { text: 'var(--text-secondary)' },
};
```

### AttachResult

Result returned by the file-manager attach modal when the user confirms a selection.

```ts
import type { AttachResult } from '@epam/ai-dial-chat-shared';

// { files: DialFile[]; folderPaths: string[] }
```

### FileManagerAttachModal

Controlled attach modal that composes `DialFileManagerShell` with selection state, deduplication, and MIME/size/count validation. The host drives open/close, tab and selection state, resolves folder paths through `resolveFolderPath`, and receives the confirmed `AttachResult` via `onAttach`. When `isRowSelectable` is provided, every selection change is re-checked against it before reaching `onSelectedPathsChange` — items the file manager selects programmatically (e.g. a newly created folder) cannot enter selection unless they would be manually selectable, and paths resolving to no listed node are dropped.

```tsx
import {
  type FileManagerAttachModalLabels,
  type AttachResult,
} from '@epam/ai-dial-chat-shared';
import {
  FileManagerAttachModal,
  type FileManagerAttachModalProps,
} from '@epam/ai-dial-chat-shared/file-manager';

<FileManagerAttachModal
  isOpen={isOpen}
  onClose={handleClose}
  onAttach={(result: AttachResult) => {
    /* result.files, result.folderPaths */
  }}
  controller={controller} // FileManagerController
  isAnyOperationInProgress={isUploading}
  activeTab={activeTab}
  tabs={tabs}
  onTabChange={setActiveTab}
  variant={DialFileManagerVariant.Attach}
  actionProfile={DialFileManagerActionProfile.Attach}
  selectedPaths={selectedPaths}
  onSelectedPathsChange={setSelectedPaths}
  resolveFolderPath={resolveFolderPath}
  labels={labels} // FileManagerAttachModalLabels
/>;
```

`FileManagerAttachModalLabels` extends `DialFileManagerShellLabels` with three additional fields:

```ts
import type { FileManagerAttachModalLabels } from '@epam/ai-dial-chat-shared';

// { title: string; attachLabel: string; headerDescription?: string | null }
// … plus every DialFileManagerShellLabels field
```

`colors` (`FileManagerAttachModalColors`) sets the dialog background — also used as the file-manager surface inside it —, the title color shown with a header description and the dialog's drop-shadow color (`background` / `title` / `shadow`, default `--bg-layer-raised` / `--text-primary` / 16% black). The header and footer are separated from the body by a divider unless `showHeaderDivider={false}` / `showFooterDivider={false}`. `dialogClassName` is merged last onto the dialog, so a `!`-modified class overrides its size defaults (e.g. `max-w-[1330px]!`), and `treeContainerClassName` is forwarded to the shell to restyle the folders-tree panel (include `shrink-0` and a width). `titleClassName` and `descriptionClassName` set the type of that title and description (default `'dial-h1-text'` / `'dial-small-text'`).

### FileManagerSelectableNode

Minimal node shape that `isRowSelectable` predicates are evaluated against. Satisfied by both grid rows and `DialFile` controller items, so one predicate gates manual grid clicks and programmatic selection changes.

```ts
import type { FileManagerSelectableNode } from '@epam/ai-dial-chat-shared';

// { path: string; nodeType: DialFileNodeType; contentType?: string; contentLength?: number }
```

### DialFileManagerVariant / DialFileManagerActionProfile

Enums that identify the hosting context and the set of grid actions to expose.

```ts
import {
  DialFileManagerVariant,
  DialFileManagerActionProfile,
} from '@epam/ai-dial-chat-shared';

DialFileManagerVariant.Attach; // file-picker attach modal
DialFileManagerVariant.Standalone; // standalone management page

DialFileManagerActionProfile.Attach; // excludes Copy/Move/Duplicate
DialFileManagerActionProfile.Browse; // full action set
```

### Upload batch types

```ts
import {
  FileUploadFailureReason,
  FileUploadStatus,
  type FileUploadEntry,
  type FileUploadBatchState,
  type FileUploadValidationResult,
} from '@epam/ai-dial-chat-shared';

// FileUploadStatus values: Queued | Uploading | Completed | Failed | Cancelled
// FileUploadEntry.failureReason (set when Failed): FileUploadFailureReason —
// Conflict | TooLarge | Forbidden | Unavailable | Network | Unknown
```

### getParentFolderPath

Returns the parent folder of a path (virtual or API), always trailing-slashed.

```ts
import { getParentFolderPath } from '@epam/ai-dial-chat-shared';

getParentFolderPath('reports/file.txt'); // 'reports/'
getParentFolderPath('/My files/reports/'); // '/My files/'
getParentFolderPath('report.pdf'); // ''
```

### isSameAsParentFolderName

Returns `true` when `parentName` is set and equals `name` after trimming `name` and ignoring case, so a folder would repeat its parent's name. Without a `parentName` (the listing root has none) it returns `false`. The create-folder and rename checks, the Copy/Move destination panel and the copy/move guard in `@epam/ai-dial-chat-hooks` all use it.

```ts
import { isSameAsParentFolderName } from '@epam/ai-dial-chat-shared';

isSameAsParentFolderName('Reports', 'reports'); // true
isSameAsParentFolderName(' reports ', 'reports'); // true
isSameAsParentFolderName('reports'); // false
```

### useGridEditingScroll

Hook that keeps a cell's inline editor visible when the cell becomes partially obscured during an inline rename. Intended for hosts that embed `DialFileManagerShell` and need editing-scroll behaviour. Also re-exported from `@epam/ai-dial-chat-hooks` for backward compatibility.

```ts
import { useGridEditingScroll } from '@epam/ai-dial-chat-shared';

const { handleGridApiChange, reset } = useGridEditingScroll();
// Pass handleGridApiChange to DialFileManager's onGridApiChange prop.
// Call reset() when the data source changes (e.g. on a tab switch).
```

### OperationLoaderModal

Internal modal already rendered by `DialFileManagerShell`. Exported for hosts that need to compose it independently outside the shell. `colors.text` (`OperationLoaderModalColors`) sets the progress-line color (`--olm-text`, default `--text-secondary`), and `textClassName` its type (default `'dial-small-text'`). The title and progress line sit in one always-mounted kit `LiveRegion`, so an updated `text` is announced; the spinner is decorative (`aria-hidden`).

```tsx
import { OperationLoaderModal } from '@epam/ai-dial-chat-shared';
```

### Transfer queue (uploads and downloads)

`DialFileManagerShell` shows uploads and downloads in one UI kit `TransferQueue`, fixed to the bottom-end corner. Upload rows come first, then download rows. A download never blocks the page: there is no loader overlay for it, and several can run at once.

- **Title.** From `labels.getTransferQueueTitle({ uploads, downloads })`, falling back to `labels.getUploadQueueTitle(total)`.
- **Strings.** From `labels.uploadQueueLabels`. Download rows are worded through `labels.downloadQueueLabels` (cancel and progress names), and the aggregate bar is named by `labels.transferQueueProgressAriaLabel` while both kinds run.
- **Failed rows.** A failed row's tooltip and accessible name come from `labels.uploadFailureMessages[entry.failureReason]`, for both kinds. A reason without a message, or none at all, shows `uploadQueueLabels.failedMessage`.
- **Cancel and close.** Canceling a row calls `cancelUploadFile` or `cancelDownloadFile` with its entry id. Closing the queue cancels and clears both batches.

Download entries are `FileDownloadEntry` (`{ id, name, status: FileDownloadStatus, percent?, failureReason? }`), where `FileDownloadStatus` is `Downloading | Completed | Failed | Cancelled`, kept in a `FileDownloadBatchState`.

Helpers for hosts that render the queue themselves:

- from the root entry: `isUploadInProgress` and `isDownloadInProgress`;
- from `./file-manager`, since they import the kit: `toUploadQueueItems`, `toTransferQueueItems` (kind-prefixed row ids, read back with `parseTransferQueueRowId`), and `buildTransferQueueLabels`.

```ts
import {
  isDownloadInProgress,
  isUploadInProgress,
} from '@epam/ai-dial-chat-shared';
import { toTransferQueueItems } from '@epam/ai-dial-chat-shared/file-manager';

const items = toTransferQueueItems(
  uploadBatchState,
  downloadBatchState,
  labels.uploadFailureMessages,
);
const isBusy =
  isUploadInProgress(uploadBatchState) ||
  isDownloadInProgress(downloadBatchState);
```

## Building

```sh
npm exec nx build chat-shared
```

## Testing

```sh
npm exec nx test chat-shared
```

## Rollback

`chat-shared` is published by `tools/publish-lib.mjs`, which reads the version straight from
this package's `package.json` and writes it into `dist/package.json` before `npm publish`. To
roll a consuming host back to a previous `@epam/ai-dial-chat-shared` release:

1. Pin the host's dependency back to the previous version (e.g.
   `"@epam/ai-dial-chat-shared": "1.1.0-dev.410"` instead of `"1.1.0-dev.412"`).
2. Because `catalog`, `publish-panel`, and `chat-hooks` all declare `@epam/ai-dial-chat-shared`
   as a peer and are published from the same repository revision, revert those packages to
   their own matching previous versions in the same host update — do not leave a newer sibling
   package installed against an older `chat-shared`, since a mismatched pair can resolve to a
   peer range one of them no longer satisfies (e.g. the pre-`./markdown`-split `chat-shared`
   mandated all 15 peers, while the current one only mandates `react`).
3. Reinstall (`npm install`) so the host's lockfile records every reverted package's previous
   resolved version and integrity hash, rather than a partial mix of pre- and post-change
   versions.

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key               | Class                                | Element                                                       |
| ----------------- | ------------------------------------ | ------------------------------------------------------------- |
| `codeBlock`       | `dial-chat-shared-code-block`        | The bordered container of a fenced code block                 |
| `codeBlockHeader` | `dial-chat-shared-code-block-header` | Its sticky header, holding the language label and the actions |
| `table`           | `dial-chat-shared-table`             | The bordered container of a Markdown table                    |
| `tableScroll`     | `dial-chat-shared-table-scroll`      | The scrolling box around a table, which owns its overflow     |
| `mathBlock`       | `dial-chat-shared-math-block`        | The scrolling box around a display-math block                 |
| `blockedImage`    | `dial-chat-shared-blocked-image`     | The inline placeholder shown instead of a blocked image       |

```tsx
import { CHAT_SHARED_CLASS } from '@epam/ai-dial-chat-shared';

CHAT_SHARED_CLASS.codeBlock; // 'dial-chat-shared-code-block'
```

The record is exported from the root entry and from `./markdown`, so a host that
only pulls the Markdown entry point can still name the classes it renders.

```css
.dial-chat-shared-code-block {
  border-radius: 8px;
}
```

### Why not `dial-cm-code-block`

[Issue #8707](https://github.com/epam/ai-dial-chat/issues/8707) asked for the
code block under the `dial-cm-` prefix. That prefix belongs to
[`@epam/ai-dial-conversation-messages`](../conversation-messages/README.md),
while `MarkdownCodeBlock` is rendered from this package — and one prefix owned
by two libs is the collision the directory-name grammar exists to prevent. A
host that used to descend from `dial-cm-assistant-content pre` can now target
`dial-chat-shared-code-block` directly.

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.

## Remaining controller extraction contracts

The following adoption matrix tracks extract-remaining-chat-reuse-controllers.
B1?B8 and compatibility options A2/D are implemented; Packed-artifact verification and downstream adoption are tracked separately. Existing app exports and defaults are preserved.

| Audit | Contract                                                                | Public entry                     | Host responsibility                                           |
| ----- | ----------------------------------------------------------------------- | -------------------------------- | ------------------------------------------------------------- |
| B1    | createGenerationRegistry (implemented)                                  | chat-hooks root and conversation | Provider lifetime and opaque paths                            |
| B2    | resolveActiveScheduledTask, useActiveScheduledTaskDetails (implemented) | chat-hooks/scheduled-tasks       | Routes, matcher, flags, loading callback                      |
| B3    | useConversationTitleEnrichmentController (implemented)                  | chat-hooks/conversation          | Identity, JSON/stream adapters, bounds, protection duration   |
| B4    | useSkillFilePreviewSyncController (implemented)                         | chat-hooks/skill-editor          | Selection, resource key, canvas operations and request guards |
| B5    | useExternalServiceLogin (implemented)                                   | chat-hooks/external-services     | Auth callbacks, callback path and reserved popup              |
| B6    | useDeploymentChangeTracking (implemented)                               | chat-hooks/conversation          | Conversation identity, selected deployment and change sink    |
| B7    | useHtmlTagAnnotationGroups (implemented)                                | quotations root                  | Extract persisted annotations                                 |
| B8    | toConversationTransferQueueItems (implemented)                          | chat-shared root                 | Translated error/warning resolvers                            |
| A2    | uploadMimeTypePolicy (implemented)                                      | Existing transcription API       | Preserve default; normalize opt-in                            |
| D     | offsetPolicy (implemented)                                              | Existing reset-time formatter    | Current-offset default; reset-instant opt-in                  |

Only B5 adds a subpath. B8 uses the existing shared root and leaves the
file-manager mapper unchanged. A1 is already complete and outside this work.
Downstream ExternalService callback dispatch must be adopted in the downstream
repository; parent implementation does not prove downstream adoption or publish
packages.

### Conversation transfer queue

toConversationTransferQueueItems accepts readonly ConversationTransferJob entries and
TransferQueueMessageResolvers. Only failed rows resolve errors; only warning rows resolve
warnings with warningNames. IDs, file names and progress are preserved without mutation.
This root export is separate from the file-manager toTransferQueueItems helper.

## Surface-specific responsive queries

The layout hook `useIsMobile` and `mobile`/`desktop` variants retain their 1279/1280px boundary. Use `useIsPhone` for menus (width below 768px) and `useIsTablet` for bounded right overlays (768px inclusive to 1280px exclusive). Both hooks subscribe to media-query changes and safely return false without a browser. `TABLET_BREAKPOINT_PX`, `PHONE_MEDIA_QUERY` and `TABLET_MEDIA_QUERY` are public exports. The matching Tailwind variants are `phone`, `tablet` and `tablet-up`; they do not change layout variants.
