# @epam/ai-dial-chat-hooks

## Scheduled task skills

The existing root and `./scheduled-tasks` preparation/mapping exports carry
optional `skillUrls: string[]`. Pass `{ now, isSkillsSupported }` to checked create/update
preparation; skill-bearing drafts require support strictly equal to `true`.
Create omits an empty selection; update emits `[]` for a cleared selection.
Both mappers deduplicate references in selection order.
Unchecked update mapping therefore expects a complete, hydrated draft.
`mapScheduledTaskDtoToFormValues` accepts empty instructions when a saved skill
exists. A missing prompt still fails mapping. Hydrate edits from detail GET,
since upstream list rows may omit the completion payload.

`createScheduledTasksApiClient` continues to accept an already configured
generated client and delegates normal operations without creating transport or
auth state. `getApiErrorDetails` now preserves an optional string `code` from
the response, alongside status/message/trace ID, without consuming a clonable
response. Hosts translate scheduled-task domain codes and retain their drafts.

Framework-level React hooks extracted from AI DIAL Chat, published so teams building custom chat interfaces on top of the AI DIAL backend can reuse proven chat-UI behavior without depending on the full AI DIAL Chat application.

## Overview

### Browser downloads

`triggerBrowserDownload` is available from the root and `./utils`.
`DownloadDestination` and `DownloadDestinationType` retain their existing root
and `./file-manager` exports. The host acquires
the response and opens any save picker before passing its prepared destination.

```ts
import { triggerBrowserDownload } from '@epam/ai-dial-chat-hooks/utils';

const saveResponse = (response: Response) =>
  triggerBrowserDownload(response, 'download.zip');
```

Blob downloads prefer a valid UTF-8 `filename*` header, then the plain filename,
then the supplied fallback; header names have path separators removed. Stream
destinations use the prepared fallback name and propagate stream failures. A
missing response body aborts the writable and rejects. Cancelled destinations
return the fallback without consuming the response.

### Query-string cleanup

`getCleanedLocationTarget(keys)` returns the `{ search, hash }` of the current
`window.location` with `keys` dropped from the query string; the remaining
pairs are kept byte for byte. It reads `window.location` at call time, so a
host can pass the result to its router's `replace` navigation without relying
on a router location that may lag. Available from the root and `./utils`.

```ts
import { getCleanedLocationTarget } from '@epam/ai-dial-chat-hooks/utils';

navigate(getCleanedLocationTarget(['deployment-id', 'skill-id']), {
  replace: true,
});
```

### Scheduled conversation controllers

The root and `./conversation` export `groupScheduledTaskConversations`,
`applyActiveScheduledTaskRun`, `collapseScheduledTaskConversations` and their
generic option/result types. Supply `getGroupKey`, `isCollapsible` and
`conversationIdsMatch`: the library assumes no resource prefix or owner format.
The complete input list remains host-owned. Grouping picks the newest eligible
run by creation time, update time and descending ID; applying an older active
run preserves its original relative position. Unchanged active selections
reuse the collapsed array.

For DIAL Core conversation listings, pass `getScheduledTaskRunGroupKey` as
`getGroupKey` (it keys a run by `{bucket}/{scheduleId}`, because a schedule id
is unique only per owner) and `isScheduledTaskRunCollapsible` as
`isCollapsible` (pinned runs and runs shared with or published to the user stay
visible):

```ts
import {
  collapseScheduledTaskConversations,
  getScheduledTaskRunGroupKey,
  isScheduledTaskRunCollapsible,
} from '@epam/ai-dial-chat-hooks/conversation';

const visible = collapseScheduledTaskConversations(items, {
  getGroupKey: getScheduledTaskRunGroupKey,
  isCollapsible: isScheduledTaskRunCollapsible,
  conversationIdsMatch,
  activeConversationId,
});
```

`useConversationDiscovery` accepts `UseConversationDiscoveryOptions`: `items`,
`refresh`, `sessionKey`, `normalizeId`, optional `onError`, `retryCount` and
`retryDelayMs`. Defaults are five additional retries, two seconds after each
request settles. One timer serves pending IDs; changing session or unmounting
retires old work. Initial refresh errors reject the returned promise; retry
errors go to `onError`.

### Selected skill names and file selection

`useScheduledTaskSkillDisplayNames` (root and `./scheduled-tasks`) takes selected
`skillUrls`, a `listed` name map and `getMetadata(url, signal)`. Listed names win;
unavailable metadata retains the URL. Selection/listing changes and unmount
abort obsolete requests. `UseScheduledTaskSkillDisplayNamesOptions` and
`ScheduledTaskSkillName` describe the inputs.

`useSkillFileSystemPicker<T>` (root and `./skill-editor`) accepts
`materializeFile(file, signal)` and `onError`. Its
`UseSkillFileSystemPickerResult<T>` exposes `isOpen`, `pickFromFileSystem`,
`handleAttach` and `handleClose`. Only files are materialized, in selection
order. Replacement, close and unmount cancel the old promise with `undefined`;
late completions cannot settle a new attempt. The host owns downloads, paths,
File construction and translated errors. It is not tied to skills: the New project
form's "File manager" source uses it with `T = File`. A host that imports it from
`./skill-editor` needs that entry's peers, including `@epam/ai-dial-skill-editor`.

### Pending attachment results

`useFileAttachmentModalState` (root and `./file-manager`) accepts `bucket` and
optional `resolvePreviewUrl`. It exposes modal open/close actions,
`pendingAttachments`, `handleAttach` and `clearPendingAttachments`. Attach maps
files and folders and closes the modal; clear consumes the result, and reopening
does not restore it. This lifetime is separate from `useFileAttachmentPicker`.
The exported contracts are `UseFileAttachmentModalStateOptions` and
`UseFileAttachmentModalStateResult`.

### Canvas preview and entity preselection

`useDialFilePreview` (root and `./file-manager-canvas`) accepts current `items`,
optional `searchResults`, `bucket`, `previewExtensions`, `startRequest`,
`openAttachment`, `openUnsupported` and `resolveUrl`. Its callbacks keep their
identity across listing refreshes and ignore obsolete/unmounted results. The
host calls canvas hooks and supplies their adapted callbacks; this controller
never calls a feature hook. `UseDialFilePreviewOptions` and
`UseDialFilePreviewResult` are public.

`useEntityPreselection` (root and `./conversation`) captures an
`EntityPreselectionSnapshot` once per mount and applies deployment, skill and
prompt sources through `EntityPreselectionSinks`. Supply listing/loading/error
inputs, `resolveDeployment`, `resolveSkill`, `loadPrompt`, feature booleans,
`onConsume` and `onOutcome` via `UseEntityPreselectionOptions`. The source and
failure enums are `EntityPreselectionSource` and `EntityPreselectionOutcome`.
`EntityPreselectionSkill`, `EntityPreselectionPrompt` and
`EntityPreselectionPromptResult` are structural loader results. Superseded
sources are consumed without application; disabled snapshots perform no side
effects. Remount for a new arrival. In-flight prompt loads receive an abort
signal and cannot commit after unmount. `UseEntityPreselectionResult` exposes
deployment pending/override flags; URL parsing, cleanup and notifications are
host-owned.

### Canvas widths and persisted state

`resolveCanvasWidth` (root and `./viewport-layout`) takes
`ResolveCanvasWidthParams`: `CanvasWidthMode`, viewport/mobile/available widths
and a numeric `CanvasWidthPolicy`. It returns `CanvasWidth`. Bounded-panel mode
rounds and clamps the viewport share; conversation mode rounds half the sum of
available width and the content budget. Mobile fills the viewport. Routes,
breakpoints and sidebar dimensions stay in the host.

`usePersistedState<T, TStored>` (root and `./utils`) takes
`UsePersistedStateOptions<T, TStored>` with `key`, `initialValue`, a
`PersistedStateStorage<TStored>` read/write port and
`PersistedStateCodec<T, TStored>` decode/encode callbacks. Read/decode failures
use the initial value; write/encode failures preserve in-memory updates.
Changing key or codec does not reload state: subsequent writes use the new
inputs, while remounting performs a new read. No storage medium, namespace or
cross-tab synchronization is chosen by the library.

`@epam/ai-dial-chat-hooks` is a headless hooks library: every hook here solves a piece of chat-interface UI mechanics (scrolling, streaming, anchoring, attachment upload/validation — more hooks will be added over time) using only React, standard browser APIs, and a narrow set of already-published, host-agnostic DIAL packages (the generated `@epam/ai-dial-chat-api-client` and its DTOs, `@epam/ai-dial-chat-shared`, `@epam/ai-dial-attachment-input`, and others listed under Peer Dependencies below). It never depends on AI DIAL Chat's React contexts, a _configured_ REST client instance, i18n, or routing, and never renders a UI-kit component — every hook that needs to call DIAL Core accepts an already-configured generated-client instance as a parameter instead of importing or constructing one itself. A few hooks do import non-component symbols from `@epam/ai-dial-ui-kit` (enums such as `NotificationVariant`, constants such as `NOT_ALLOWED_SYMBOLS`, types such as `FilterChipItem`) to describe values the host renders — that is a data/type dependency, not a rendering one. This means a consumer can drop a hook from this package into a completely different chat UI, wire its returned refs/callbacks and injected client instances onto their own app, and get the same tuned, edge-case-tested behavior AI DIAL Chat ships with, without adopting anything else from this repository.

## Installation

The package declares a single, audited `sideEffects` array — not `sideEffects: false` —
covering exactly four compiled files: the two leaf modules whose module-scope singletons the
packed-package audit verifies, `./dist/shared/toolset-login-events.js` (`./oauth`'s
`EventTarget` singleton) and `./dist/files/attachment-canvas.js` (`./file-manager-canvas`'s
DIAL-file blob/text LRU fetch caches), plus their own two subpath **entry facades**, `./dist/oauth.js` and
`./dist/file-manager-canvas.js`. The entry facades are listed because a bare `import
'@epam/ai-dial-chat-hooks/oauth'` (no named binding used) is otherwise eligible for whole-file
elimination once the entry file itself carries no side-effect marking — dropping the deeper
effect-owning file it re-exports regardless of that file's own marking. The **root** barrel
(`./dist/index.js`) is deliberately **not** listed: no real consumer bare-imports the root with
no named binding, and marking it forced Rollup to retain the entire root `export *` closure for
_any_ root import (a real regression this repo's own `chat-hooks-root-safedecodeuricomponent`
cold-load probe catches). Every other compiled file — including the root barrel and every other
subpath — is tree-shakeable: importing a hook or a data helper from one of them does not
initialize unrelated feature UI. No module runs an effect at import time: modules that keep
module-scope stores (the usage-limit banner dismissal, the send-on-Enter preference, project
sharing, theme colours) only allocate state, and the announcement sanitizers hook a private
DOMPurify instance created on first use, never the shared one. The build emits one file per source module
(`rollupOptions.output.preserveModules`) rather than merging unrelated modules into shared
hashed chunks, so a downstream bundler can drop exactly the files a given import doesn't reach.
`./source-content`'s classifiers (`resolveExternalSourceContentType`,
`isExternalSourcePreviewable`, `getUrlFileName`) are pure — they do not reach
`./file-manager-canvas`'s fetch/cache module at all. Hooks perform their work when called or in effects; hosts should
prefer the existing feature subpaths for narrow imports.

```json
{
  "dependencies": {
    "@epam/ai-dial-chat-hooks": "*"
  }
}
```

## Peer Dependencies

`react` (`^19.2.8`) is the only mandatory peer, required by every entry point below. Every
feature peer is **optional** (`package.json#peerDependenciesMeta` marks all of them
`optional: true`) — `npm install` succeeds with none of them present. Which ones you actually
need to install depends on which subpath(s) you import; see the matrix below. Importing a
subpath without its documented peer installed does not fail at `npm install` — it fails later,
at build time, when a bundler or `tsc` tries to resolve that subpath's own imports. See "Missing
a peer" further down for what that failure looks like and how to fix it.

Full peer set (the root `.` entry needs all of them; a subpath needs only its own row below):

- `react` ^19.2.8
- `@epam/ai-dial-attachment-canvas` \*
- `@epam/ai-dial-attachment-input` \*
- `@epam/ai-dial-catalog` \*
- `@epam/ai-dial-chat-overlay` \*
- `@epam/ai-dial-chat-shared` \*
- `@epam/ai-dial-conversation-input` \*
- `@epam/ai-dial-mcp-apps` \*
- `@epam/ai-dial-projects` \*
- `@epam/ai-dial-publish-panel` \*
- `@epam/ai-dial-quotations` \*
- `@epam/ai-dial-react-file-manager` ^0.5.6
- `@epam/ai-dial-scheduled-tasks` \*
- `@epam/ai-dial-settings-panel` \*
- `@epam/ai-dial-share` \*
- `@epam/ai-dial-skill-editor` \*
- `@epam/ai-dial-source-panel` \*
- `@epam/ai-dial-ui-kit` ^0.17.10
- `@epam/ai-dial-usage-dashboard` \*
- `@modelcontextprotocol/sdk` ^1.32.2
- `@epam/pdf-highlighter-kit` ^0.0.23

`@epam/ai-dial-chat-api-client` is **not** a peer. Every entry that calls DIAL Core
imports a runtime enum from it (`SendCompletionDtoModeEnum`,
`ShareLinkResponseDtoAccessEnum`), so declaring it optional left each host to
discover it in its own bundler; this package installs it itself
([issue #8719](https://github.com/epam/ai-dial-chat/issues/8719)). A host that
already names it gets the same copy, since a published release pins its workspace
siblings to that release's version.

`@epam/ai-dial-quotations` stays an optional peer, and the `./conversation` entry no
longer needs it at all: the annotation normalizer that entry used
(`normalizeRawAnnotations`) moved to `@epam/ai-dial-chat-shared`, which owns the
annotation model. Only the three rows that name it below still import it.

An optional peer is only genuinely optional while no _default_ entry resolves it, and
two of them used to: `./conversation` re-exported the overlay protocol mapper, and
`./file-manager` re-exported the attachment-canvas content resolvers, so a host that
imported either for basic chat or file behavior had to install
`@epam/ai-dial-chat-overlay`, `@epam/ai-dial-attachment-canvas` and
`@epam/ai-dial-quotations` regardless
([issue #8855](https://github.com/epam/ai-dial-chat/issues/8855)). Both now live behind
their own feature entries — `./conversation-overlay` and `./file-manager-canvas` — and
neither default entry names those packages any more. A host already importing
`toOverlayMessages` or a canvas resolver from `./conversation`/`./file-manager` moves that
one import statement to the matching new subpath; the root (`.`) entry still re-exports
all of it unchanged.

`ag-grid-community` is not a peer of this package — no file under `src/` imports it, and it has
never appeared in `package.json#peerDependencies`; a previous version of this section listed it
in error. `fflate` is used internally by `./conversation-transfer` and `./skill-editor` (a zip
codec for the `.dial` export/import format and skill archives) but is bundled into those entries'
compiled output rather than externalized, so it is not a peer either — nothing to install for it.

### Entry-point-to-peer matrix

Entries that use chat-shared also resolve its required File Manager peer and
its AG Grid dependency for public declarations. npm installs that transitive
closure; utility bundles still exclude grid-rendering engines. See
[chat-shared's package contract](../chat-shared/README.md#peer-dependencies).

One row per subpath, its peers, and (right column) which peers are required only to resolve a
type at build time — a name imported with `import type`, erased before the code runs. Both
kinds still need the package installed for `tsc`/the bundler to resolve the specifier while
building that entry; the distinction is about what the code does with the import, not about
whether you need to `npm install` it.

| Entry point               | Runtime peers beyond `react`                                                                                                                        | Type-only peers                                                 |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| `.` (root, unchanged)     | every runtime peer appearing in the rows below                                                                                                      | `@epam/ai-dial-source-panel`, `@epam/pdf-highlighter-kit`       |
| `./viewport-layout`       | —                                                                                                                                                   | —                                                               |
| `./scroll-anchoring`      | —                                                                                                                                                   | —                                                               |
| `./conversation`          | `@epam/ai-dial-chat-shared`                                                                                                                         | `@epam/ai-dial-publish-panel`                                   |
| `./conversation-overlay`  | `@epam/ai-dial-chat-shared`, `@epam/ai-dial-chat-overlay`                                                                                           | —                                                               |
| `./conversation-transfer` | `@epam/ai-dial-chat-shared`                                                                                                                         | —                                                               |
| `./conversation-sources`  | `@epam/ai-dial-chat-shared`, `@epam/ai-dial-quotations`                                                                                             | `@epam/ai-dial-source-panel`                                    |
| `./file-manager`          | `@epam/ai-dial-react-file-manager`, `@epam/ai-dial-ui-kit`, `@epam/ai-dial-chat-shared`                                                             | —                                                               |
| `./file-manager-canvas`   | `@epam/ai-dial-attachment-canvas`, `@epam/ai-dial-quotations`, `@epam/ai-dial-chat-shared`                                                          | `@epam/pdf-highlighter-kit`, `@epam/ai-dial-react-file-manager` |
| `./source-content`        | —                                                                                                                                                   | —                                                               |
| `./catalog`               | `@epam/ai-dial-catalog`, `@epam/ai-dial-chat-shared`, `@epam/ai-dial-attachment-input`, `@epam/ai-dial-publish-panel`, `@epam/ai-dial-skill-editor` | —                                                               |
| `./skills-state`          | —                                                                                                                                                   | —                                                               |
| `./skill-editor`          | `@epam/ai-dial-skill-editor`, `@epam/ai-dial-chat-shared`, `@epam/ai-dial-ui-kit`                                                                   | `@epam/ai-dial-react-file-manager`                              |
| `./oauth`                 | `@epam/ai-dial-chat-shared`                                                                                                                         | —                                                               |
| `./offline-credentials`   | `@epam/ai-dial-settings-panel`                                                                                                                      | —                                                               |
| `./external-services`     | `@epam/ai-dial-chat-shared`                                                                                                                         | —                                                               |
| `./scheduled-tasks`       | `@epam/ai-dial-scheduled-tasks`                                                                                                                     | —                                                               |
| `./project`               | `@epam/ai-dial-projects`, `@epam/ai-dial-ui-kit`, `@epam/ai-dial-chat-shared`                                                                       | —                                                               |
| `./sharing`               | `@epam/ai-dial-share`                                                                                                                               | `@epam/ai-dial-publish-panel`                                   |
| `./attachments`           | `@epam/ai-dial-quotations`, `@epam/ai-dial-attachment-input`, `@epam/ai-dial-attachment-canvas`, `@epam/ai-dial-chat-shared`                        | —                                                               |
| `./utils`                 | —                                                                                                                                                   | `@epam/ai-dial-chat-shared`                                     |
| `./usage`                 | `@epam/ai-dial-usage-dashboard`, `@epam/ai-dial-chat-shared`                                                                                        | —                                                               |
| `./preferences`           | `@epam/ai-dial-conversation-input`                                                                                                                  | —                                                               |
| `./usage-limits`          | `@epam/ai-dial-conversation-input`, `@epam/ai-dial-chat-shared`                                                                                     | —                                                               |
| `./mcp-apps`              | `@epam/ai-dial-mcp-apps`, `@epam/ai-dial-attachment-canvas`, `@epam/ai-dial-chat-shared`, `@modelcontextprotocol/sdk`                               | —                                                               |

Five of the peers above (`@epam/ai-dial-catalog`,
`@epam/ai-dial-chat-overlay`, `@epam/ai-dial-publish-panel`,
`@epam/ai-dial-scheduled-tasks`, `@epam/ai-dial-skill-editor`) were already declared in
`package.json#peerDependencies` but missing from this section before this table was added.

## Subpath imports

Every hook and utility documented below the root-entry examples in this README is also reachable
through a smaller, dependency-scoped subpath of the same package — `@epam/ai-dial-chat-hooks/<name>`
— so a consumer who only needs, say, viewport tracking is not required to install (or bundle) the
peers that `./catalog` or `./file-manager` need. The root (`.`) entry re-exports everything and
keeps working exactly as before (see "Legacy root compatibility" below); subpaths are an
additional, narrower way to reach the same exports, not a replacement for it.

One minimal, real-export example per subpath:

```tsx
// ./viewport-layout — no peer beyond react
import { useViewportWidth } from '@epam/ai-dial-chat-hooks/viewport-layout';

const width = useViewportWidth(); // re-renders on window resize
```

```tsx
// ./scroll-anchoring — no peer beyond react
import { useConversationScroll } from '@epam/ai-dial-chat-hooks/scroll-anchoring';

const {
  containerRef,
  contentRef,
  spacerRef,
  isScrollButtonVisible,
  scrollToBottom,
} = useConversationScroll({ messages, isAssistantTyping, conversationId });
```

```tsx
// ./conversation
import { getLastDeploymentId } from '@epam/ai-dial-chat-hooks/conversation';

/* Returns the deployment the conversation was last running on — scanning
   backwards, a `model_changed` status message's `new_deployment_id` or a
   message's own `deploymentId`, whichever comes later. Null when the
   conversation records neither. */
const newDeploymentId = getLastDeploymentId(conversation.messages);
```

`./conversation` also carries the composer-draft API — `useConversationComposerDraft`,
`useConversationDraftIds`, `applyConversationDraftMarks`,
`createWebStorageConversationDraftStore`, `createMemoryConversationDraftStore` and the
`ConversationDraft`, `ConversationDraftStore`, `WebStorageConversationDraftStoreOptions`,
`MemoryConversationDraftStoreOptions`, `UseConversationComposerDraftParams` and
`UseConversationComposerDraftResult`, `ConversationDraftMarksOptions` and
`ConversationDraftMarkedItem` types
(see [useConversationComposerDraft](#useconversationcomposerdraft)).

```tsx
// ./conversation-transfer
import { formatDateYMD } from '@epam/ai-dial-chat-hooks/conversation-transfer';

const exportFileDate = formatDateYMD(new Date());
```

```tsx
// ./conversation-overlay — the only entry that needs @epam/ai-dial-chat-overlay
import { toOverlayMessages } from '@epam/ai-dial-chat-hooks/conversation-overlay';

const overlayMessages = toOverlayMessages(conversation.messages);
```

```tsx
// ./conversation-sources
import { useConversationSources } from '@epam/ai-dial-chat-hooks/conversation-sources';

const { uploaded, generated, sources } = useConversationSources(
  conversation.messages,
);
```

```tsx
// ./file-manager
import { sanitizeFileName } from '@epam/ai-dial-chat-hooks/file-manager';

const safeName = sanitizeFileName(uploadedFile.name);
```

```tsx
// ./file-manager-canvas — the canvas-content resolvers and their fetch/LRU cache
import { resolveTextCanvasContent } from '@epam/ai-dial-chat-hooks/file-manager-canvas';

const content = await resolveTextCanvasContent(attachment, resolvers);
```

The `@epam/ai-dial-attachment-canvas`/`@epam/ai-dial-quotations` peers belong to that
second row, not to `./file-manager` itself: they come from the canvas-content resolvers
(`resolveTextCanvasContent`, `annotationToPdfCanvasContent`, …) and their fetch/LRU-cache
implementation. Browsing, upload, copy/move and file-naming helpers need neither, and
neither do `./source-content`'s classifiers below.

```tsx
// ./source-content — content-type correction, no @epam/ai-dial-attachment-canvas,
// @epam/ai-dial-chat-shared, @epam/ai-dial-react-file-manager or ag-grid-community
import { resolveExternalSourceContentType } from '@epam/ai-dial-chat-hooks/source-content';

const contentType = resolveExternalSourceContentType(rawContentType, sourceUrl);
```

The classifier normalizes image MIME types and recognizes JPG, JPEG, PNG,
GIF, WebP, BMP and SVG from the decoded filename when a source has missing
or generic metadata. Query strings and fragments do not determine the type.

`resolveExternalSourceContentType` (and `./source-content`'s other classifiers,
`isExternalSourcePreviewable` and `getUrlFileName`) remain reachable from `./file-manager` too,
exactly as before this split — `./file-manager` re-exports `./source-content` for backward
compatibility, and neither entry pulls a peer in doing so.

```tsx
// ./catalog
import { encodeDeploymentId } from '@epam/ai-dial-chat-hooks/catalog';

const path = `applications/${encodeDeploymentId(deployment.id)}`;
```

```tsx
// ./skills-state
import { useSkillsState } from '@epam/ai-dial-chat-hooks/skills-state';

const { skills, publicSkills, sharedWithMe, isLoading, refetch } =
  useSkillsState({
    listSkills, // host-configured fetch, same pattern as useUsageData
    enabled: isSkillsFeatureEnabled,
    ready: isSessionReady,
  });
```

```tsx
// ./skill-editor
import { normalizeSkillName } from '@epam/ai-dial-chat-hooks/skill-editor';

const skillId = normalizeSkillName(userTypedName);
```

```tsx
// ./oauth
import {
  encodeToolsetId,
  isPublicToolsetId,
} from '@epam/ai-dial-chat-hooks/oauth';

const encodedId = encodeToolsetId(toolset.id);
const isPublic = isPublicToolsetId(toolset.id);
```

```tsx
// ./scheduled-tasks
import { mapFormValuesToCreateBody } from '@epam/ai-dial-chat-hooks/scheduled-tasks';

const createBody = mapFormValuesToCreateBody(formValues);
```

```tsx
// ./scheduled-tasks — the 403 disambiguation check
import { checkScheduledTaskAuthSessionError } from '@epam/ai-dial-chat-hooks/scheduled-tasks';

const { isAuthSessionError, connect } =
  await checkScheduledTaskAuthSessionError(error, getOfflineCredentials);
```

```tsx
// ./project — the app passes its configured generated `ProjectsApi`
import {
  createProjectsApiClient,
  useProject,
  useProjectConversations,
  useProjects,
} from '@epam/ai-dial-chat-hooks/project';

/* Module scope: the hooks reload whenever the client object changes. */
const projectsClient = createProjectsApiClient(projectsApi);

const ProjectsPage = () => {
  const { projects, isLoading, hasError, retry } = useProjects(
    projectsClient,
    isProjectsEnabled,
  );
  const { project, isNotFound, isAccessDenied } = useProject(
    projectsClient,
    projectId,
    isProjectsEnabled,
  );
  const { items, hasMore, loadMore } = useProjectConversations(
    projectsClient,
    projectId,
  );
  // …
};
```

Project chat IDs use `projects/{bucket}/{projectPath}/.conversations/{name}`.
`PROJECT_CONVERSATIONS_SEGMENT` from `@epam/ai-dial-chat-hooks/utils` is the
shared `.conversations` segment for host route helpers and the configured
project client. The legacy root entry also exports it, preserving parity
between the root barrel and scoped entry points; new host imports use `/utils`.
`splitProjectConversationId` recognises only the terminal `.conversations`
folder, keeping earlier project-path segments intact. There is no alias or
migration for the former `conversations/` folder. Configured API operations
keep their existing names and endpoint paths; the host still supplies clients,
route builders and stream configuration.

`useProjects` keeps the list current while it is mounted when the client
offers `watchProjects` (`createProjectsApiClient` always does). After a
successful load it watches the first 1000 listed ids:

- an `UPDATE` or `CREATE` moves that project's `updatedAt` forward, never back;
- a `DELETE` removes it;
- a stream that drops is reopened after 1, 2, 4, 8 and 16 seconds, and each successful reopen is followed by a silent reload, without the loading state;
- a watch that cannot be opened is not retried for the rest of the visit.

A client without `watchProjects` gets a one-off load, as before.

`useProject` returns `{ project, isLoading, hasError, isNotFound, isAccessDenied, retry, refresh }`. A `404` sets `isNotFound`, and a `403` sets `isAccessDenied`: the caller lost access to a project in another user's bucket, because the owner stopped sharing it or deleted it (DIAL Core answers both the same way). Any other failure sets `hasError`, the only state where `retry` can help.

`useProjects` also returns `refresh()`, which re-reads the list without the loading state and keeps the current list when the request fails. Use it for a change the watch cannot report, such as the caller dropping a shared project from their list (DIAL Core emits no `DELETE` event for that).

`useProjectConversations` reads a project's whole conversation list once,
because DIAL Core cannot page it in display order, and pages it locally:
`items` holds the first 20 rows and `hasMore` tells whether more are loaded.
`loadMore` shows 20 more; when some of them were listed with
`isTitlePending`, it first reads their titles through the client's
`getProjectConversationTitles(projectId, names, signal)`, and rejects when
that read fails.

The display rows preserve `updatedAt` in epoch milliseconds so hosts can
format their last-used text. If a resolved title omits the timestamp, the
listing's known value is retained; a resolved value replaces it. Timestamp
metadata belongs to `ProjectConversationListDataItem` from this package, not
the Projects UI library's `ProjectConversationListItem`.

A page that shows one project keeps it current with `useProjectWatch`. It
opens once `etag` is known, skips an event carrying the loaded `etag`, runs
`onChange` one at a time (plus one trailing run for whatever arrived
meanwhile), calls `onDelete` once on a delete, and reconnects with the same
backoff as `useProjects`, followed by one `onChange`. `useProject().refresh()`
and `useProjectConversations().refresh()` re-read without the loading state;
`refresh` of `useProject` resolves a `ProjectRefreshOutcome` (`Updated`,
`NotFound`, `AccessLost` on a `403`, `Failed`, `Skipped`). `useProjectConversations().markViewed(id)`
clears a row's `isUnread` at once and calls the optional
`ProjectsApiClient.markProjectConversationViewed`.
`useProjectArtifacts(client, projectId)` reads the files the agents of the
project's chats saved under `artifacts/` (`ProjectsApiClient.listProjectArtifacts`,
newest first) and returns `{ items, isLoading, hasError, retry, refresh }`;
`refresh` re-reads without the loading state and keeps the items on failure.
`mapProjectArtifactsToOutputs(items)` turns them into the `ProjectOutputItem`s
that `ProjectOutputs` from `@epam/ai-dial-projects` renders, preserving order:
`id` is `path ?? name`, `name` is the basename, and content type is inferred
from the full identity. Legacy name-only responses with nested paths still work.
`createSerializedKeyedWriter(write)` returns `{ enqueue, drop, subscribe }`, a
queue that runs one write at a time and never queues a key twice, for hosts that
mark chats viewed from more than one page. `subscribe(listener)` calls
`listener` with the key of every write that succeeded (a dropped or failed write
notifies nobody, and a throwing listener stops neither the others nor the
caller) and returns the function that removes it, so a surface outside the
project pages, such as the sidebar's `usePinnedProjectChats` tree, can call its
`markViewed` for marks written elsewhere.

Project file preview helpers (root and `./project`) build the keys and
attachments a host opens in its attachment canvas, so the New, Edit and view
pages share one scheme. `toProjectPreviewKey(scope, cardId)` returns
`{scope}::{cardId}` (the scope is the project id, or a fixed value before the
project exists) and `fromProjectPreviewKey(scope, key)` reads the card id back
only for the same scope. `toProjectOutputCardId(id)` returns `artifacts/{id}`,
so an output never shares a card id with a context file, and
`fromProjectOutputCardId` reverses it. `toStoredProjectFileAttachment`,
`toProjectOutputAttachment` and `toProjectContextFileAttachment` return the
`DisplayAttachment` to open: a file added in the session is its own attachment
(it carries the `File`), a stored file or output gets `url` from the
`ProjectFileLocatorBuilder` the host passes. The locator scheme and its mapping
to the project file endpoints stay with the host. `toProjectOutputAttachment`
passes `item.id ?? item.name` to the locator builder and uses it as the attachment
id, while `item.name` remains the canvas header and download filename.
`downloadProjectFileAttachment(attachment, resolveDownloadUrl)` downloads such
an attachment: a file added in the session from the `File` it carries, with no
request, and a stored one from the URL the host's
`ProjectFileDownloadUrlResolver` returns for its locator. It returns whether a
download started.

```ts
import {
  fromProjectPreviewKey,
  toProjectContextFileAttachment,
  toProjectPreviewKey,
} from '@epam/ai-dial-chat-hooks/project';

/* The host owns the locator scheme its canvas content resolvers understand. */
const toLocator = (projectId: string, name: string) =>
  `${projectId}/files/context/${name}`;

const attachment = toProjectContextFileAttachment(file, projectId, toLocator);
const key = toProjectPreviewKey(projectId, file.id);
const openCardId = fromProjectPreviewKey(projectId, canvasAttachmentId);
```

`useProjectFilePreview` (root and `./project`) is the controller the New project,
Edit project and project view pages share, the project analogue of
`useDialFilePreview`. It calls no canvas hook: the host passes the canvas
`attachmentId`, `openAttachment(attachment, key, shouldCommit)`, `closeCanvas`,
`startRequest()` (returns the commit guard of the latest request) and
`resolveContextAttachment(cardId)`, plus `resolveOutputAttachment(id)` where
outputs are shown. It derives `selectedCardId`, `selectedContextFileId` and
`selectedOutputName` (the output identity, retained under its legacy property
name; pass it as `ProjectOutputs.selectedOutputName`) from the canvas, so there
is no second state to keep in step, and returns `onContextFileClick`, `onOutputClick`,
`onContextFileDownload(cardId)`, `onOutputDownload(name)` and
`closeIfRemoved(cards)`. `onContextFileDownload` and `onOutputDownload` pass
the card's resolved attachment (from `resolveContextAttachment` or
`resolveOutputAttachment`) to
`downloadProjectFileAttachment` with the optional `resolveDownloadUrl` option;
without it only files added in the session download. It never touches the
canvas. Activating the open card closes the canvas, a card the
host resolves to nothing is ignored, and `closeIfRemoved` closes the canvas only
when the open context card is no longer among `cards`. Callbacks keep their
identity while their inputs do; memoise `resolveContextAttachment` and
`resolveOutputAttachment` on the cards they read. `UseProjectFilePreviewOptions`
and `UseProjectFilePreviewResult` are public.

```tsx
import {
  toProjectContextFileAttachment,
  useProjectFilePreview,
} from '@epam/ai-dial-chat-hooks/project';

const { attachmentId, closeCanvas } = useAttachmentCanvas();
const { openAttachmentCanvas } = useOpenAttachmentCanvas(resolvers, options);
const startRequest = useLatestCanvasRequest();
const resolveContextAttachment = useCallback(
  (id: string) => {
    const file = files.find((item) => item.id === id);
    return file && toProjectContextFileAttachment(file, projectId, toLocator);
  },
  [files, projectId],
);
const {
  selectedContextFileId,
  onContextFileClick,
  onContextFileDownload,
  closeIfRemoved,
} = useProjectFilePreview({
  scope: projectId,
  attachmentId,
  openAttachment: openAttachmentCanvas,
  closeCanvas,
  startRequest,
  resolveContextAttachment,
  /* Host-owned: maps a locator to the endpoint that streams the file. */
  resolveDownloadUrl: (locator) => `/files/${encodeURIComponent(locator)}`,
});
```

`useProjectDraft` (root and `./project`) owns the state of the New project and
Edit project forms. Pass `{ mode: ProjectDraftMode.Create }`, or
`{ mode: ProjectDraftMode.Edit, project }` with the loaded `ProjectDetailsDto`
(or `null` while it loads). It returns `values`, `contextFiles`, `errors` and
`setErrors` (for a rejection the host maps to a field), `onFieldChange` (a name
change clears the name error), `onContextFilesChange` (clears the context
error, unless it names a newly added file that is still in the list), `isDirty`, `isSeeded`, `removedFileNames` and `newFiles`. In edit mode
the draft seeds itself from the project once per `contentVersion`, so a reload
after a conflict replaces it and a re-render never does; it is neither seeded
nor dirty until a project arrives. In create mode it is dirty once a field is
non-empty or a file is staged. Navigation, the unsaved-changes guard, toasts and
the canvas stay with the host; compose `onContextFilesChange` with
`useProjectFilePreview`'s `closeIfRemoved`.

```tsx
import {
  ProjectDraftMode,
  useProjectDraft,
} from '@epam/ai-dial-chat-hooks/project';

const {
  values,
  contextFiles,
  onFieldChange,
  isDirty,
  removedFileNames,
  newFiles,
} = useProjectDraft({ mode: ProjectDraftMode.Edit, project });
```

`useCreateProject(client)` and `useSaveProject(client)` (root and `./project`)
submit the form and resolve a failure as `{ isAborted, status, code, field,
requestId }`, where `field` is the BFF's `field`: `'name'`, or the context file
a file rejection is about. `getProjectFormError(code, { field,
allowedExtensions })` maps a failure to the form `field` and `reason` it
belongs to, or `null` for a toast. For `unsupported-file-type`,
`file-too-large`, `invalid-file-name` and `duplicate-file-name` with a named
file it also returns `file: { name, rejection }` (`ProjectFormErrorFile`;
`rejection` is a `ContextFileRejection` from `@epam/ai-dial-projects`; an
`unsupported-file-type` whose extension is in `allowedExtensions` is
`InvalidContent`, since the BFF then rejected the content). The host formats the message, sets `errors.context` and
`errors.contextFileName`, and the form marks that file's card.

```ts
import { getProjectFormError } from '@epam/ai-dial-chat-hooks/project';

const outcome = await create(fields, files);
if (!outcome.isCreated && !outcome.isAborted) {
  const formError = getProjectFormError(outcome.code, {
    field: outcome.field,
    allowedExtensions,
  });
  if (formError?.file) {
    setErrors({
      context: labels.fileRejections[formError.file.rejection]?.(
        formError.file.name,
      ),
      contextFileName: formError.file.name,
    });
  }
}
```

`createProjectChat(client, projectId, request, settings, onCreated)` (root and
`./project`) creates a project chat from its first message (`request` is a
`ConversationCreateRequest`: message, deployment, attachments, tool
configuration, form values, skills), saves `settings` (`systemPrompt`,
`temperature`, `responseFormat`) onto it, and calls `onCreated` with the saved
chat even when saving the settings fails, then rethrows that failure; the chat
exists either way, so a host that opens it avoids a duplicate on retry. A failed
create rejects without calling `onCreated`. `classifyProjectChatCreateError(error)`
resolves to `{ failure, requestId }` where `failure` is
`ProjectChatCreateFailure.StorageFull` for the BFF's `project-storage-full` code
and `ProjectChatCreateFailure.Failed` otherwise. The model selection, tool
configuration, skill mentions, toasts and navigation stay with the host.

```ts
import {
  classifyProjectChatCreateError,
  createProjectChat,
  ProjectChatCreateFailure,
} from '@epam/ai-dial-chat-hooks/project';

try {
  await createProjectChat(
    projectsClient,
    projectId,
    { firstMessage, deploymentId },
    chatSettings,
    (saved) => openChat(saved),
  );
} catch (error) {
  const { failure, requestId } = await classifyProjectChatCreateError(error);
  showError(failure === ProjectChatCreateFailure.StorageFull, requestId);
}
```

`ConversationDataSource`, `ConversationListSync` and `NO_CONVERSATION_LIST_SYNC`
(root and `./conversation`) are the contract a conversation page reads and writes
through: the stream transport, `getConversation`/`saveConversation`, the
save/delete `handlersApi`, `watchTitle`, the conversation and exit routes,
`isReadOnly`, the sidebar `listSync`, `canDuplicate` and a host-resolved
`notFoundMessageKey` string. `NO_CONVERSATION_LIST_SYNC` is the list sync of a
conversation that has no sidebar row.

`createProjectConversationDataSource(options)` (root and `./project`) returns that
contract for a chat stored inside a project. It reads, saves, deletes, streams and
attaches through the `client` you pass (`getProjectConversation`,
`saveProjectConversation`, `deleteProjectConversation`,
`attachToProjectGeneration`), passing a recovery save's
`options.settlesGenerationId` on to `saveProjectConversation`; maps a stream path to a conversation id by adding
`projects/` only when it is missing; opens read-only unless `canEdit`; offers no
Duplicate; marks the open chat viewed through your `viewedWriter` (a
`SerializedKeyedWriter` you share with the project pages) and drops a waiting mark
when a generation starts; and, because Core resource subscriptions inside a
project are unavailable, polls the watch stream every five seconds and re-reads
the conversation up to five times, two seconds apart, for the title its first
reply produces. The host supplies `stream` (`completionsBasePath`, `getCsrfToken`,
`setCsrfToken`, and optionally `getBudget` and `csrfRecovery` — see
`createChatStreamApi`), `routes` and `notFoundMessageKey`.

```ts
import { createProjectConversationDataSource } from '@epam/ai-dial-chat-hooks/project';

const source = createProjectConversationDataSource({
  projectId,
  canEdit,
  client: projectsClient,
  stream: {
    completionsBasePath: `/api/projects/${encodeURIComponent(projectId)}/conversations`,
    getCsrfToken,
    setCsrfToken,
    csrfRecovery, // replays a completion once after a stale CSRF token
  },
  routes: { getConversationRoute, getExitRoute: () => projectRoute },
  viewedWriter,
});
```

`usePublishHistory({ isOpen, entityId, loadHistory })` (root and `./catalog`) returns
the `PublishHistoryEntry[]` a publish panel uses to block a folder the entity is
already published to. It reads through your `loadHistory(entityId)` each time
`isOpen` turns true, so a publication requested since the last open shows, leaves
the history empty when a read fails (the backend still refuses a duplicate), and
ignores a read that finishes after the panel closed or `entityId` changed. The
request and its mapping to `PublishHistoryEntry` (for the catalog endpoint,
`mapPublishHistoryEntryDto`) stay with the host.

`usePublishTargetGuard({ client, getEntity })` (root and `./catalog`)
wires a publish panel's check that another author's resource does not already
hold the published path. `client` is the `publishApiClient` from your
`createPublishApiClient` and must be referentially stable, as must `getEntity`,
which maps a publish-flow item to its `{ entityType, entityId }` (or `undefined`
for an item that is not publishable, which is then never reported as taken). The
client's `checkPublishTarget(entityType, entityId, folderPath, version?)` reads the
backend's answer, which is advisory (a copy hidden from the caller, or still
pending approval, is not found). The hook returns three callbacks:
`onCheckTargetExists(item, folderPath)` for `usePublishFlow`, which joins the
folder segments with `/` and sends the item's version when it has one;
`isTargetTakenError(error)`, a synchronous predicate that is `true` for a
`PublishTargetTakenError`; and `wrapPublish(publish)`, which rejects the
publish endpoint's `409` with code `target-exists` as a `PublishTargetTakenError`
(keeping the original in `cause`) and rethrows every other failure unchanged.
Wrap the host's `onPublish` with `wrapPublish` and pass the other two to
`usePublishFlow`, so the panel shows its target-taken callout before and after a
submit. `isPublishTargetTakenResponse(error)` is the underlying async test of a
generated-client rejection. `isPublishInProgressDetails(details)` tells, from the
result of `getApiErrorDetails`, the publish endpoint's other `409` (code
`publish-in-progress`: the same application is already being published), which
`wrapPublish` leaves unchanged so the host can show its own text.

```tsx
const getEntity = useCallback(
  () => ({ entityType: 'project' as const, entityId: projectId }),
  [projectId],
);
const guard = usePublishTargetGuard({ client: publishApiClient, getEntity });

const publishFlow = usePublishFlow({
  /* ... */
  onPublish: guard.wrapPublish(publishProject),
  onCheckTargetExists: guard.onCheckTargetExists,
  isTargetTakenError: guard.isTargetTakenError,
});
```

`usePublishDependencies({ isOpen, entityId, loadDependencies })` (root and `./catalog`)
returns `{ dependencies, isLoading }`: the `PublishDependency[]` a publish panel lists as resources the item refers to
that are not in the public bucket. It follows `usePublishHistory`: it reads through your
`loadDependencies(entityId)` each time `isOpen` turns true, leaves the list empty when a
read fails (the list only informs, publishing does not depend on it), reports `isLoading` until the first read for the entity settles (pass it to the panel as `isDependenciesLoading` so it draws its skeleton), ignores a read that
finishes after the panel closed or `entityId` changed, and never returns another entity's
list. For a catalog entity the request is `createPublishApiClient(publishApi)
.getCatalogPublishDependencies(entityType, entityId)`; both it and the conversation
request map each entry with `mapResourceDependencyDto`, and stay with the host. Pass `createPublishDependencyIconResolver({ deployments, toolsets, resolveIconUrl })` as its second argument to give an application or toolset the icon of the entity the host has already loaded, with no extra request; an entry the lists do not hold has none.

```ts
import {
  createPublishApiClient,
  mapResourceDependencyDto,
  usePublishDependencies,
} from '@epam/ai-dial-chat-hooks';

const publishClient = createPublishApiClient(publishApi);

const { dependencies, isLoading } = usePublishDependencies({
  isOpen,
  entityId: 'applications/my-bucket/Support agent__1.0.0',
  loadDependencies: async (entityId) =>
    (
      await publishClient.getCatalogPublishDependencies('application', entityId)
    ).dependencies.map(mapResourceDependencyDto),
});
```

`useUnpublishableFolders(client, target, isAdmin)` (root and `./catalog`) reports
the folders the caller may request removal of one published entity from, as
`{ isResolved, folders, refresh }`, through `resolveUnpublishableFolders`: an owner
(`target.isOwner`) gets the live folders from `getCatalogPublishHistory`, de-duplicated
and newest first; on a public copy (`{type}/public/…`) an administrator gets its
folder outright and anyone else only when `getCatalogUnpublishAccess` answers
`canUnpublish: true`; anyone else gets none. `isResolved` stays `false` while the
lookup for the current `target` runs, so a host can withhold Publish and Unpublish
until it settles; a failed first lookup settles as no folders, a failed `refresh()` keeps
the folders already reported, and `refresh()` re-runs it
while keeping the folders already reported. `client` is a `PublishApiClient`
(`createPublishApiClient`) and must be referentially stable. The confirmation, the
unpublish request and its notifications stay with the host.

```ts
import {
  createPublishApiClient,
  useUnpublishableFolders,
} from '@epam/ai-dial-chat-hooks/catalog';

const publishClient = createPublishApiClient(publishApi);

const { isResolved, folders, refresh } = useUnpublishableFolders(
  publishClient,
  project
    ? {
        entityType: 'project',
        entityId: project.id,
        // false: a personal project keeps offering Publish; only its public copy offers Unpublish
        isOwner: false,
      }
    : null,
  user.isAdmin,
);
```

`useUnpublishConfirmation(runUnpublish)` (root and `./catalog`) owns the confirmation that follows. It keeps the pending entity (`{ name, folders }` plus whatever the host needs, such as an id or a path) and, when there are several folders, the user's pick. It returns `{ open, pending, dialog }`. `open(payload, returnFocusTo?)` opens it with no folder picked. `dialog` spreads straight into `UnpublishConfirmationDialog` from `@epam/ai-dial-publish-panel`.

On confirm, the hook resolves the picked folder, or the only folder when there is one, and calls `runUnpublish(payload, folderPath)`. The public root is sent as `''`. A pick that is not among the folders sends nothing. The dialog closes when `runUnpublish` resolves and stays open when it rejects. While the request runs, `onClose` does nothing. The request, its notifications and any refresh stay with the host, inside `runUnpublish`.

```tsx
import { useUnpublishConfirmation } from '@epam/ai-dial-chat-hooks/catalog';
import { UnpublishConfirmationDialog } from '@epam/ai-dial-publish-panel';

const { open, dialog } = useUnpublishConfirmation(
  async (
    { id }: { id: string; name: string; folders: string[] },
    folderPath,
  ) => {
    await unpublishProject(id, folderPath);
  },
);

open({ id: project.id, name: project.name, folders: ['Team/Reports', ''] });

<UnpublishConfirmationDialog {...dialog} labels={labels} />;
```

```tsx
import {
  ProjectRefreshOutcome,
  createProjectsApiClient,
  createSerializedKeyedWriter,
  mapProjectArtifactsToOutputs,
  useProject,
  useProjectArtifacts,
  useProjectConversations,
  useProjectWatch,
} from '@epam/ai-dial-chat-hooks/project';

/* Module scope: one queue for every page that marks chats viewed. */
const projectsRequests = createProjectsApiClient(projectsApi);
const viewedWriter = createSerializedKeyedWriter((id) =>
  projectsRequests.markProjectConversationViewed(id),
);
const projectsClient = {
  ...projectsRequests,
  markProjectConversationViewed: (id: string) => viewedWriter.enqueue(id),
};

const ProjectPage = () => {
  const { project, refresh } = useProject(projectsClient, projectId, true);
  const conversations = useProjectConversations(projectsClient, projectId);
  const artifacts = useProjectArtifacts(projectsClient, projectId);
  const outputs = mapProjectArtifactsToOutputs(artifacts.items);
  useProjectWatch(projectsClient, projectId, {
    etag: project?.etag,
    onChange: async () => {
      const [outcome] = await Promise.all([
        refresh(),
        conversations.refresh(),
        artifacts.refresh(),
      ]);
      if (
        outcome === ProjectRefreshOutcome.NotFound ||
        outcome === ProjectRefreshOutcome.AccessLost
      ) {
        leavePage();
      }
    },
    onDelete: leavePage,
  });
  // …
};
```

`usePinnedProjectChats(client, projectIds, { enabled, onProjectDeleted, titlePreviewLimit?, activeConversationId?, expandedProjectIds? })`
loads each pinned project's details and full chat snapshot in parallel.
It returns `{ projects, isLoading, markViewed, refresh }`. Each
`PinnedProjectChats` snapshot contains `project` and every listed `chats`
item (`id`, `title`, optional `isUnread`), newest first, in `projectIds` order.
The snapshot settles before pending-title reads. Initially only the first
`titlePreviewLimit` chats (default 10) and the active chat resolve their titles.
Add a project to `expandedProjectIds` when its preview expands to resolve the
rest in sequential batches of at most 100 names. Failed title reads keep
file-name fallbacks until the next snapshot. Preview limits belong to the host's
`ConversationGroupLimit`, not the data hook.

- `isLoading` covers the current pins' first reads. An unreadable project is
  absent while it retries; a failed listing keeps its project with no chats.
  Reads abort on unmount, disable or removal.
- One `watchProjects` stream follows loaded pins, coalescing silent refreshes
  per project. A deletion drops its snapshot and calls `onProjectDeleted`;
  reconnect refreshes loaded projects. A watch unavailable for an id set is
  not retried until that set changes.
- `markViewed(conversationId)` clears unread state locally until a newer
  `updatedAt` is read, without a request. `refresh(projectId)` silently
  re-reads one project through its refresh gate.
- Adding a pin loads only it; removal drops it; reorder changes display order
  without a read. A `404` reports deletion, while other first-load failures
  retry after 1, 2, 4, 8 and 16 seconds.

```tsx
import {
  mapProjectSourceToFilterTab,
  usePinnedProjectChats,
} from '@epam/ai-dial-chat-hooks/project';

const { projects, isLoading, markViewed } = usePinnedProjectChats(
  projectsClient,
  pinnedProjectIds,
  { enabled: isProjectsEnabled, onProjectDeleted: unpin },
);

const groups = projects.map(({ project, chats }) => ({
  id: project.id,
  name: project.name,
  source: mapProjectSourceToFilterTab(project.source),
  conversations: chats,
}));
```

`isProjectSharedWithMe(project)` is `true` when the project's `source` is
`shared` and the caller cannot manage it: they may drop it from their list but
not delete it. `getPinnedProjectMenuActions(project)` returns the
`PinnedProjectMenuAction` values a pinned project's menu offers the caller, in
display order: `Unpin`, then `Edit` with edit access, then `Publish`, `Share`
and `Delete` for the owner. A shared project the caller cannot manage ends
with `RemoveFromMyList`, and a project that is not loaded offers `Unpin` only.
The host maps each action to its label, icon and handler.

`useProjectRemoveFromList(project, handlers)` discards only the caller's own
access (`handlers.discardShared`), then unpins the project
(`handlers.setPinned(id, false)`). It returns `{ isRemoving, confirmRemove }`,
and a second `confirmRemove` while one is pending sends nothing. On success it
calls `onSettled`, then `onRemoved(project)`; a failed unpin calls
`onUnpinFailed(project)` and still counts as removed. When the discard rejects
it calls `onError(project, requestId)` and `onSettled`, and nothing else.
Messages, notifications and navigation stay with the host.

```tsx
import {
  PinnedProjectMenuAction,
  getPinnedProjectMenuActions,
  isProjectSharedWithMe,
  useProjectRemoveFromList,
} from '@epam/ai-dial-chat-hooks/project';

const RemoveSharedProject = ({ project, closeDialog }) => {
  const { isRemoving, confirmRemove } = useProjectRemoveFromList(project, {
    discardShared: (id) => discardSharedItem(id),
    setPinned: setPinnedProject,
    onUnpinFailed: ({ id }) => forgetPin(id),
    onRemoved: ({ name }) => showToast(`Removed ${name}`),
    onError: (_project, requestId) => showError(requestId),
    onSettled: closeDialog,
  });
  // …
};

const canRemove = isProjectSharedWithMe(project);
const offersRemove = getPinnedProjectMenuActions(project).includes(
  PinnedProjectMenuAction.RemoveFromMyList,
);
```

```tsx
// ./offline-credentials — needs @epam/ai-dial-settings-panel (the row action enum)
import { useOfflineCredentialsGate } from '@epam/ai-dial-chat-hooks/offline-credentials';

const { status, connect, connected, schedulerServiceConsent, refetch } =
  useOfflineCredentialsGate({ offlineCredentialsClient });
```

```tsx
// ./sharing
import {
  useAcceptShareInvitation,
  useShareRecipientsCount,
} from '@epam/ai-dial-chat-hooks/sharing';

const { requestRecipientsCount, getRecipientsCount } =
  useShareRecipientsCount(shareApi);

useAcceptShareInvitation({
  invitationId,
  acceptInvitation,
  onAccepted,
  onError,
});
```

```tsx
// ./attachments
import { useAttachmentValidation } from '@epam/ai-dial-chat-hooks/attachments';

const { validateAttachment, fileAccept } = useAttachmentValidation({
  allowedMimeTypes,
});
```

```tsx
// ./utils
import { getBrowserTimezone } from '@epam/ai-dial-chat-hooks/utils';

const timezone = getBrowserTimezone();
```

```tsx
// ./mcp-apps
import { createMcpAppsApiClient } from '@epam/ai-dial-chat-hooks/mcp-apps';

const mcpAppsApiClient = createMcpAppsApiClient(toolsetsApi);
```

## Missing a peer

If you import a subpath without installing the peer(s) its row names in the matrix above, `npm
install` still succeeds — every feature peer is optional, so npm never refuses to
install this package or warns about a missing one. The failure shows up later, when a bundler
(Vite/Rollup/Rolldown) or `tsc` tries to resolve that subpath's own module graph:

```
[vite]: Rollup failed to resolve import "@epam/ai-dial-react-file-manager" from
".../node_modules/@epam/ai-dial-chat-hooks/file-manager.js".
```

or, under `tsc`:

```
error TS2307: Cannot find module '@epam/ai-dial-react-file-manager' or its corresponding
type declarations.
```

This is a module-resolution error naming the exact missing specifier, scoped to the one entry
you imported — not an install-time warning, and not a sign that this package or your build setup
is broken. To recognize it: the error names the peer package that you have not installed, and
it appears only after you added an import from one specific subpath. The fix is to install the
peer(s) that subpath's row lists in the matrix above — you do not need any of the other
optional peers unless another subpath you also import needs them.

## Legacy root compatibility

The root (`.`) entry — imported as `@epam/ai-dial-chat-hooks` with no subpath, used throughout
the "Hooks" section below — is unchanged in behavior and public surface by the introduction of
subpaths. It re-exports everything it always did and requires the full current 20-peer set
(`react` plus the 19 optional feature peers listed above), including the type-only
`@epam/pdf-highlighter-kit` reference exposed by its declarations. Every existing import from
`@epam/ai-dial-chat-hooks` keeps working exactly as before. No consumer is required to migrate
to a subpath: subpaths are an additional, narrower way to reach a subset of the same exports, not
a deprecation of the root entry or a breaking change to it.

## Hooks

### Orchestrator model selection

`useOrchestratorModelPicker` is exported from the root and `./conversation`
entry points. Pass the active deployment id and its configuration schema. The
hook exposes the schema options, the selected id, and
`orchestratorModelConfigurationValue` for completion requests. A restored or
preset id remains available while the schema is loading and is discarded if a
loaded schema does not offer it. When a configuration request can settle
without a schema (for example, for a plain model), pass
`isSelectedDeploymentConfigurationSettled`; a settled `null` schema clears a
restored pick. If omitted, the hook treats a present schema as settled.
Deployment changes reset an unrelated pick.
`restoreOrchestratorModelSelection` restores the value from a conversation;
`presetOrchestratorModelSelection` binds a pick to a deployment selected in the
same action.

`getLatestOrchestratorModelSelection(messages)` and
`ORCHESTRATOR_MODEL_PROPERTY_KEY` are also exported from both entry points.
`getOrchestratorModelOptions(schema)` returns the valid multi-option choices,
and `getOrchestratorModelDefault(schema)` returns the valid schema default.
These helpers contain no host or API-client integration.

```tsx
import { useOrchestratorModelPicker } from '@epam/ai-dial-chat-hooks/conversation';

const {
  selectedOrchestratorModelId,
  orchestratorModelConfigurationValue,
  restoreOrchestratorModelSelection,
} = useOrchestratorModelPicker({
  selectedItemId,
  selectedDeploymentConfiguration,
});
```

### useUsageData

Fetches a user's calendar-period cost and token usage stats from DIAL Core — the current UTC day, week, and month. The hook accepts the fetch function as a parameter — the host supplies an already-configured API call; the hook owns only the request lifecycle (in-flight state, cancellation on unmount, `enabled` guard, and re-fetch on a caller-driven token).

```tsx
import { useUsageData } from '@epam/ai-dial-chat-hooks';
import { getUserUsage } from './server-api/user-limits'; // host-owned configured call

const [refreshToken, setRefreshToken] = useState(0);

const { usage, isLoading, usageError } = useUsageData(
  getUserUsage,
  isEnabled,
  refreshToken,
);

// Ask for fresh data — for example once a displayed reset boundary elapses:
setRefreshToken((token) => token + 1);
```

**Refresh semantics.** Changing `refreshToken` re-runs the fetch, subject to the same `enabled` gate and the same unmount cancellation. The hook owns no timer and reads no clock — the caller decides when to change the token, so a consumer that wants to refresh on a reset boundary schedules that itself. While a token-triggered re-fetch is in flight the previously resolved `usage` is retained rather than cleared, so the consumer can keep rendering the last known figures; `isLoading` still reflects the in-flight request, which lets a consumer distinguish the initial load (`isLoading && usage == null`) from a refresh and suppress a full-page spinner for the latter. If a refresh rejects, `usageError` is set and the last successful `usage` stays in place; the next read that succeeds clears `usageError`, so it always describes the latest read.

#### API

**Parameters**:

| Name           | Type                                       | Description                                                                                    |
| -------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `getUserUsage` | `() => Promise<UserLimitStatsResponseDto>` | Host-configured fetch function — the hook never constructs or imports a client itself.         |
| `enabled`      | `boolean`                                  | When `false`, the fetch is skipped and `isLoading` is immediately `false`. Defaults to `true`. |
| `refreshToken` | `number`                                   | Caller-driven re-fetch trigger: changing it re-runs the fetch. Defaults to `0`.                |

**Returns** (`UseUsageDataResult`):

| Name         | Type                                     | Description                                                                                                               |
| ------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `usage`      | `UserLimitStatsResponseDto \| undefined` | The fetched stats, or `undefined` until the first response resolves. Retained across a `refreshToken`-triggered re-fetch. |
| `isLoading`  | `boolean`                                | `true` while a fetch is in flight, including a refresh.                                                                   |
| `usageError` | `Error \| undefined`                     | Set when the latest `getUserUsage` call rejected; cleared when a later call succeeds.                                     |

### useOrgUnits

Loads the current user's DIAL Core org units once, on demand, and answers
write, save, read and publication-request rights per public-bucket path. The host
supplies `listOrgUnits` (resolving `{ enabled, hasAdminAccess, units }`, each
unit with its `permissions`), so the hook never builds a client. Nothing is read
until `ensureUnits()` is called. Later calls do nothing, except after a failed
read, when the next call reads again. `refreshUnits()` reads again while the
previous answer stays in use (a failed refresh keeps it) and does nothing once
Core reported org units off. Status is the `OrgUnitsStatus` enum: `Idle`,
`Loading`, `Ready`, `Disabled` (Core has org units off) or `Error` (the read
failed; nothing is reported). Until the status is `Ready`, and in `Disabled` and
`Error`, `canSaveAt` and `canPublishAt` return `true`
for every path, so missing data never disables a folder. `canSaveDirectlyAt` is the
exception: it is `false` until `Ready`, so a direct write always needs a proven
right. `canPublishDirectlyAt` is strict in the same way: it is `true` only when the
path lies inside a listed unit, the user may write the namespace there and may
approve publications (`read` and `write` on `publications`, or DIAL admin), which is
what lets a publish panel write directly instead of filing a request. `canApprovePublicationsAt(publicPath)` (an `OrgUnitPathCheck`) is that approval half on its own (`canApprovePublicationsAt` from `@epam/ai-dial-chat-shared`): DIAL admin, or the owning unit grants `read` and `write` on `publications`; it takes the path alone and is `false` until `Ready`. The other checks take a decoded public-relative path and an `OrgUnitNamespace` from
`@epam/ai-dial-chat-shared`. `hasAdminAccess` is a boolean, `false` until `Ready`: whether the user is a
DIAL admin, the global role. A unit's own `admin` role does not count, and DIAL Core lets only a DIAL admin
copy an application that refers to a folder of files. Two answers take the path alone and describe the
org-unit tree rather than a right: `isPublicFolderVisible(publicPath)` is
`isOrgUnitTreeFolder` from `@epam/ai-dial-chat-shared` (a unit, a folder inside
one, or an ancestor of one), and `canCreatePublicFolderIn(publicPath)` is `true`
only when the path lies inside a unit, so a folder created there stays listed
(`false` for the public root and an ancestor-only folder). Both are `true` until
the status is `Ready`, so a folder is never hidden or locked while the units are
unknown. `isInsideOrgUnit(publicPath)` is the strict form of that inside-a-unit
test: `false` until the status is `Ready`, for the public root and for an
ancestor-only folder, so it never claims a unit on missing data. Available from the root and `./utils`.

```tsx
import { OrgUnitsStatus, useOrgUnits } from '@epam/ai-dial-chat-hooks';
import { OrgUnitNamespace } from '@epam/ai-dial-chat-shared';

const { status, ensureUnits, canSaveAt } = useOrgUnits({
  listOrgUnits, // host-configured fetch
});

useEffect(() => ensureUnits(), [ensureUnits]);
const isUsableDestination =
  status !== OrgUnitsStatus.Ready ||
  canSaveAt('Acme/Reports', OrgUnitNamespace.Applications);
```

`canEditOrgUnitEntity({ entityUrl, entityType, status, canSaveDirectlyAt })` decides whether an application, toolset, prompt or skill published into an org unit may be edited in place. It is `true` only when `status` is `OrgUnitsStatus.Ready`, `entityUrl` (a full `{type}/public/{folder…}/{name}` resource URL) lies in the `public` bucket, `entityType` (a `CatalogEntityType`) maps to an org-unit namespace, and `canSaveDirectlyAt(folder, namespace)` holds for the decoded folder of the entity. A DIAL admin holds every right in `canSaveDirectlyAt`, so the same rule serves an admin and a unit editor; the BFF's `updateToolset` reads the stored toolset and sends its `forward_auth_token` back, because DIAL Core takes the body's value for a DIAL admin's write to the public bucket and would otherwise reset it. The function reads no flag, context or endpoint, so a host resolves its own feature flag and passes in the `useOrgUnits` answers.

```ts
import { canEditOrgUnitEntity } from '@epam/ai-dial-chat-hooks';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

const { status, canSaveDirectlyAt } = useOrgUnits({ listOrgUnits });

const canEdit =
  isHostFlagOn &&
  canEditOrgUnitEntity({
    entityUrl: 'prompts/public/Delivery/Teams/summarize',
    entityType: CatalogEntityType.Prompt,
    status,
    canSaveDirectlyAt,
  });
```

#### Letting another host edit a published org-unit entity

Another host built on these libraries turns on the edit of an application, toolset, prompt or skill that is already published into an org unit with the pieces below. The libraries decide nothing on their own: the host resolves its own feature flag, reads the units and passes the answers in.

1. **Read the units.** Call `useOrgUnits` and `ensureUnits()` (and `refreshUnits()` when an editor opens) only while the host's own flag is on, and pass `status` and `canSaveDirectlyAt` to `canEditOrgUnitEntity`. Its answer is `true` only while the status is `Ready`, so a host shows no Edit and no Save until the rights are known.
2. **Feed the catalog mapper.** Each mapper takes an optional predicate that makes a public-bucket entity editable and is never asked about another source: `canEditPublicPrompt(prompt)` on `mapPromptToCatalogItem`, `canEditPublicSkill(skill)` on `mapSkillToCatalogItem`, `canEditPublicToolset(toolset)` on `mapToolsetToCatalogItem` and `canEditPublicApplication(deployment)` on `mapDeploymentToCatalogItem`. Without a predicate nothing changes. A host that replaces `isEditable` after the lib mapper (its own wizard, say) gets no Edit from these predicates and must add the right to its own formula.
3. **Keep the name read-only.** An in-place save keeps the stored name and folder; renaming would write a new entity and delete the old one. A host's own editor therefore renders the Name read-only for a unit entity (the feature libs' `isNameReadOnly` props) and shows no name-conflict error on the read-only field. A form that has a Version can lock it the same way (`MetadataForm`'s `isVersionReadOnly`); an embedded editor may offer its own version field, which the host does not control.
4. **Save in place, with no panel.** A unit entity saves through the same update operation as an entity shared with the user, at its own URL: the reference BFF's `updatePrompt`, `updateToolset`, `updateApplication` and `updateSkill` already accept a full id in the `public` bucket and write it there, with no publication request and no copy into the unit. A skill's write needs the `If-Match` ETag read when the editor opened. For the other types the last writer wins.
5. **Gate Save, not only Edit.** Every entry to an editor, a direct link included, applies the same answer. `resolveUnitEditGate({ isEnabled, isEditMode, entityUrl, canEdit })` turns the host's feature switch, the edited entity and the rights answer (`canEdit` is a function, asked only while the feature applies and the entity is public) into `{ isPublic, isUnitEdit, isSaveBlocked }`: with the feature on and no right the host offers no Save (`isSaveBlocked`), with the right it saves in place and keeps the name read-only (`isUnitEdit`), and with the feature off all of it is `false`, so an editor behaves as before. Both functions are exported from the root and `./utils`.

```ts
import {
  canEditOrgUnitEntity,
  mapPromptToCatalogItem,
  PromptSource,
  useOrgUnits,
} from '@epam/ai-dial-chat-hooks';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

const { status, canSaveDirectlyAt } = useOrgUnits({ listOrgUnits });

const mayEdit = (entityUrl: string, entityType: CatalogEntityType) =>
  isHostFlagOn &&
  canEditOrgUnitEntity({
    entityUrl,
    entityType,
    status,
    canSaveDirectlyAt,
  });

const item = mapPromptToCatalogItem(promptDto, {
  folderLabels,
  overviewLabels,
  source: PromptSource.Public,
  favoriteIds: new Set(),
  canEditPublicPrompt: (prompt) => mayEdit(prompt.id, CatalogEntityType.Prompt),
});
```

`getOrgUnitNamespace(entityType)` maps a `CatalogPublishEntityType`
(`application`, `toolset`, `prompt`, `skill`, `project`) to the
`OrgUnitNamespace` a unit grants rights on (`undefined` for `model`; a
conversation has no catalog entity type, so its containers pass
`OrgUnitNamespace.Conversations`). `buildFolderGuards` turns the hook's answers
into the two props a folder panel needs: `isDestinationUsable` (a host passes it to `usePublishFolders` as `canPublishTo`)
and `getDisabledReason`, plus `canSaveDirectlyTo` when the host passes the strict
`canSaveDirectlyAt` of `useOrgUnits` (a folder inside an org unit that grants
`write`; `false` until `Ready` and outside every unit, even for a DIAL admin). It checks `canSaveAt` (a folder outside every unit stays usable) for
`OrgUnitFolderGuardPurpose.Save` and `canPublishAt` for
`OrgUnitFolderGuardPurpose.Publish`, and calls the host's optional `getReason` (a
translated sentence) only for a disabled folder; without it `getDisabledReason`
is `undefined`. Both `isDestinationUsable` and `getDisabledReason` take an optional `SaveDestinationRoot` as a second argument: only `SaveDestinationRoot.Organization` (also the meaning of an omitted root, since the publish panels have one tree) is matched against units, and a Personal folder is always usable even when it is named like a unit. With the flag off, a status
other than `Ready`, or no namespace, both guards are `undefined`, so the panel
keeps its default behaviour. `canSaveDirectlyTo` takes the same optional root and is `false` for any root but Organization, so a Personal folder named like a unit never direct-writes. `useFolderGuards({ purpose, namespace, isActive, isEnabled, orgUnits, shouldRefreshOnOpen?, getReason? })` wraps it for a panel: it calls `orgUnits.ensureUnits()` while `isActive`, re-reads loaded rights on open when `shouldRefreshOnOpen`, and returns the guards; `orgUnits` is the `useOrgUnits` result (or one shared through a host context) and `isEnabled` the host's flag. `useOrgUnitsActivation({ isActive, isEnabled, orgUnits, shouldRefreshOnOpen? })` is the activation effect `useFolderGuards` runs, for a surface that needs the rights without folder guards: it calls `orgUnits.ensureUnits()` (or `refreshUnits()` with `shouldRefreshOnOpen`) while `isActive` and `isEnabled`. `toPublishDisabledReason(getDisabledReason)` adapts a guard's `getDisabledReason(folderPath)` to a publish panel's `getDisabledReason(destination)`. `toSaveDestinationRoot(rootKey)` turns a destination's `rootKey` into a `SaveDestinationRoot`, or `undefined`. `getDependencyOrgUnitNamespaces(dependencies)` lists the namespaces a direct write needs to copy the given dependencies (a `file` needs none), and `getMissingDirectWriteNamespaces({ isEnabled, status, canSaveDirectlyAt }, folderPath, namespaces)` returns those of `namespaces` the user may not write in the folder's unit, or none while the rights are not known. `getPublishDirectAvailability(folderPath, namespace, dependencies, { canPublishDirectlyAt, canSaveDirectlyAt, hasAdminAccess })` takes the listed dependencies (`{ type, isFolder? }`, not only their types) and returns `{ isDirect, missingNamespaces, missingTypes, hasFolderReference }`: whether a publish writes directly, which dependency namespaces the user may not write there (plus `missingTypes`, the dependency kinds of those namespaces), and whether an application refers to a folder of files and the user is not a DIAL admin, which also makes `isDirect` false; the lists and the flag are empty or `false` when the entity itself may not be published directly, since a request is filed anyway. `hasBlockingFolderReference(namespace, dependencies, hasAdminAccess)` is that last rule on its own. `NO_DIRECT_AVAILABILITY` is the frozen outcome for "not direct, nothing named" (both helpers return it for an entity that may not be published directly, and a host can use it while the rule does not apply); its lists are `readonly`. `getCatalogPublishDirectAvailability(itemType, folderPath, dependencies, checks)` does the same for a catalog item type, taking the namespace from its publish entity type; a type that cannot be published is never direct. All are available from the root and `./utils`.

`canUnpublishDirectly({ isOrgUnitsEnabled, orgUnits, folderPaths })` (root and `./utils`) says whether an unpublish from every listed plain public-relative folder is approved in the same call, so a host can word its confirmation as "removed" instead of "request submitted". It is `true` only while `isOrgUnitsEnabled` is `true`, `orgUnits.status` is `OrgUnitsStatus.Ready` and every folder lies inside an org unit (`orgUnits.isInsideOrgUnit(folder)`) and passes `orgUnits.canApprovePublicationsAt(folder)`, which already counts DIAL admin access. A plain public folder is never direct, even for an administrator. An empty `folderPaths` is never direct. `orgUnits` is the `useOrgUnits` result (or one shared through a host context). The server decides the real outcome; this only chooses the copy shown before the request.

```tsx
import { canUnpublishDirectly } from '@epam/ai-dial-chat-hooks';

const isDirect = canUnpublishDirectly({
  isOrgUnitsEnabled,
  orgUnits,
  folderPaths: ['Organization/Delivery'],
});
```

```tsx
import {
  buildFolderGuards,
  getOrgUnitNamespace,
  OrgUnitFolderGuardPurpose,
} from '@epam/ai-dial-chat-hooks';

const { isDestinationUsable, getDisabledReason } = buildFolderGuards({
  purpose: OrgUnitFolderGuardPurpose.Publish,
  isEnabled, // host feature flag
  status,
  namespace: getOrgUnitNamespace('application'),
  canSaveAt,
  canPublishAt,
  getReason: () => 'You cannot publish to this folder',
});
```

### useUsageLimitBanner

Everything the composer usage-limit banner needs except its rendering: fetches the selected deployment's own usage and the caller's account usage, refreshes both once after each generation ends, picks the day/week/month token limit (from the deployment), cost limit (from the account) or package window closest to its cap, translates the limit and reset sentences (the limit sentence names which of the three it is), and tracks tab-lifetime dismissal. Spread the returned `banner` onto `UsageLimitBannerView` from `@epam/ai-dial-conversation-input`. Available from the root and from `@epam/ai-dial-chat-hooks/usage-limits`; needs the optional `@epam/ai-dial-conversation-input` peer (it supplies the `UsageLimitBannerSeverity` enum at runtime).

```tsx
import { useUsageLimitBanner } from '@epam/ai-dial-chat-hooks/usage-limits';
import { UsageLimitBannerView } from '@epam/ai-dial-conversation-input';
import { useTranslation } from 'react-i18next';
// host-owned configured calls: GET /deployments/{id}/usage and GET /user/usage
import { getDeploymentUsage } from './server-api/deployment-limits';
import { getUserUsage } from './server-api/user-limits';

const UsageBanner = ({ deploymentId, isGenerating }) => {
  const { t, i18n } = useTranslation();
  const { banner } = useUsageLimitBanner({
    deploymentId,
    isGenerationInProgress: isGenerating,
    getDeploymentUsage,
    getAccountUsage: getUserUsage,
    warningThresholdPercent: 75,
    activeLocale: i18n.language,
    t,
  });

  return banner ? <UsageLimitBannerView {...banner} /> : null;
};
```

**Options** (`UseUsageLimitBannerOptions`):

| Name                      | Type                                                             | Description                                                                                                                                     |
| ------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `deploymentId`            | `string \| undefined`                                            | Selected deployment. Nothing is fetched while it is `undefined`.                                                                                |
| `isGenerationInProgress`  | `boolean` (default `false`)                                      | A `true` → `false` edge triggers one refresh of both sources.                                                                                   |
| `getDeploymentUsage`      | `(deploymentId: string) => Promise<DeploymentLimitsResponseDto>` | Host-configured fetch of the deployment's own usage (token stats are read). The hook never constructs a client.                                 |
| `getAccountUsage`         | `() => Promise<AccountUsage>`                                    | Host-configured fetch of the caller's account usage (top-level cost stats are read). A user-usage response fits as-is.                          |
| `warningThresholdPercent` | `number`                                                         | Used percentage at or above which a not-yet-exhausted limit raises a warning.                                                                   |
| `activeLocale`            | `string`                                                         | Locale for the reset time.                                                                                                                      |
| `t`                       | `(key: string, options?: Record<string, unknown>) => string`     | i18next-compatible translate function.                                                                                                          |
| `spendingLimitsMode`      | `SpendingLimitsMode` (default `Off`)                             | The host's declared DIAL Core spending limits mode. In an effective `Enforce`, the account cost stats are not reported; token limits still are. |
| `packageBanner`           | `UsageLimitBannerPackageInput` (optional)                        | The user's packages: `{ budgets, selectedBudget, budgetMandatory }`, the values of the host's user-budgets state. See below.                    |

**Returns** (`UseUsageLimitBannerResult`): `banner` — `severity`, `limitText`, `reset`, `onClose`, `closeAriaLabel`, or `undefined` when nothing should render (no deployment, below the threshold, or dismissed).

**Packages.** With `packageBanner`, in an effective `Enforce` (resolved once with `resolveSpendingLimitsMode` from the account usage) the picked package's `day` and `month` windows join the candidate rows; for a package with `slices` only the slice whose id equals `deploymentId` counts, and an agent or a model with no slice adds nothing. An equal ratio goes to the longer period, then to the token row, then to the package row, then to the account row. A package row has kind `UsageLimitKind.Package`; package rows exist only for the `day` and `month` periods, so the `UsageBannerSource` of a package row types its `period` as `Day` or `Month`, and no package week sentence exists. Independently of the mode, when `budgetMandatory` is set, `budgets` is not empty and `selectedBudget` names none of them, the banner shows `USAGE_BANNER_I18N_KEYS.selectPackage` with the `Reached` severity and no reset sentence; it outranks every row and is dismissed under the single key `select-package`, whatever the deployment. It renders only while a deployment is selected, and DIAL Core's own error text never reaches it.

`USAGE_BANNER_I18N_KEYS` and `USAGE_RESET_I18N_KEYS` list the default key paths passed to `t` (include them in your translation bundle); the sentences receive `{ percent }`, `{ time }` and `{ date }`. The limit sentence is chosen by the kind of the winning row, its severity and its period, so there are 16 keys, `warning<Kind><Period>` and `reached<Kind><Period>` with kind `Token` or `Cost` and period `Day`, `Week` or `Month`, or kind `Package` and period `Day` or `Month` (for example `warningCostDay`, whose default text is "Daily cost limit {{percent}}% used."). Dismissals are keyed `${deploymentId}:${kind}:${period}:${severity}`, so a banner returns when usage escalates from warning to reached, and a banner dismissed for one kind returns when another kind becomes the source row (the store checks only the winning row's key, so while a closed token warning still wins, a lower cost warning stays hidden), and are held in a module-scoped, in-memory store shared by every consumer of the same package copy.

The pieces are exported separately for hosts that render their own banner or a usage dial: `useDeploymentUsageLimits(deploymentId, api)` (see below), `useRefreshUsageAfterGeneration({ isGenerationInProgress, isLoading, refresh })`, `useUsageLimitBannerDismissal()` (plus `resetUsageLimitBannerDismissals()` for test isolation), `selectUsageBannerSource(sources, thresholdPercent, packageRows?)` (its result carries the winning row's `kind`, a `UsageLimitKind`), `isCappedStat(total)`, `UsagePeriod`, `UsageLimitKind` (`Token`, `Cost`, `Package`), `formatUsageResetTime(resetsAt, locale, t)`, `formatUsageResetShort(resetsAt, period, locale, t)` and `formatUsageResetDate(date, locale, now?)`, the short date of the latter (for example `Dec 1`, with the year only when it is not the current one) that the Settings package cards reuse. The first two formatters return `undefined` on an absent, unparseable or `Intl`-less value, so a missing reset time never hides the limit itself.

### useDeploymentUsageLimits

Fetches the two usage sources the banner and the usage dial are mapped from, each with a single scope, and returns them as a `UsageLimitsSources` pair:

- `deployment`: the selected deployment's own usage (`GET /deployments/{id}/usage`). Only its token stats are read.
- `account`: the caller's account budget and spend, an `AccountUsage` (the top level of `GET /user/usage`): its day/week/month cost stats, plus the `costObject` that `resolveSpendingLimitsMode` reads.

A deployment-limits response (`GET /deployments/{id}/limits`) is deliberately not a source: for an application, its cost `used` adds the application's aggregated callee cost to the account spend that already contains it, so an agent's spend would be counted twice.

Both calls run together on mount, on a `deploymentId` change, and on `refresh()`, under one monotonic request ID, so a slower response for an earlier deployment never replaces the current one. Each source keeps its last value when its own call fails (`hasError` is then `true`), and `account` survives a deployment change. The identity of `api` is not a re-fetch trigger.

```ts
import {
  type UsageLimitsApi,
  useDeploymentUsageLimits,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { getDeploymentUsage } from './server-api/deployment-limits';
import { getUserUsage } from './server-api/user-limits';

const usageLimitsApi: UsageLimitsApi = {
  getDeploymentUsage,
  getAccountUsage: getUserUsage,
};

const { sources, isLoading, hasError, refresh } = useDeploymentUsageLimits(
  deploymentId,
  usageLimitsApi,
);
```

### useConversationScroll

Owns chat message-list autoscroll: anchors a newly sent or regenerated turn near the top of the viewport, holds scroll position steady while a response streams in (using a temporary, imperatively-sized spacer element — not user-visible content), shows a "scroll to bottom" affordance once the user scrolls away from the latest content, and returns to the bottom on request.

The hook is generic over the message type: it only ever reads `messages.length` to detect growth or a conversation switch, so it works with any array of message-like objects.

```tsx
import { useConversationScroll } from '@epam/ai-dial-chat-hooks';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

const ChatMessageList = ({
  messages,
  isAssistantTyping,
  conversationId,
}: {
  messages: Message[];
  isAssistantTyping: boolean;
  conversationId: string;
}) => {
  const {
    containerRef,
    contentRef,
    spacerRef,
    setMessageRef,
    isScrollButtonVisible,
    scrollToBottom,
    armAnchor,
  } = useConversationScroll({ messages, isAssistantTyping, conversationId });

  // Call `armAnchor(messages.length - 1)` right before sending/regenerating
  // so the resulting message anchors near the top of the viewport.

  return (
    <div ref={containerRef} className="overflow-y-auto">
      <div ref={contentRef}>
        {messages.map((message, index) => (
          <div key={index} ref={(el) => setMessageRef(index, el)}>
            {message.content}
          </div>
        ))}
      </div>
      {/* Technical scroll room, not user-visible content — must render with an
          initial height of 0; the hook sets its height imperatively. */}
      <div ref={spacerRef} style={{ height: 0 }} className="shrink-0" />
      {isScrollButtonVisible && (
        <button onClick={scrollToBottom}>Scroll to bottom</button>
      )}
    </div>
  );
};
```

#### API

**Parameters** (`UseConversationScrollParams<T>`):

| Name                | Type      | Description                                                       |
| ------------------- | --------- | ----------------------------------------------------------------- |
| `messages`          | `T[]`     | Messages currently rendered in the list (only `.length` is read). |
| `isAssistantTyping` | `boolean` | Whether an assistant response is currently streaming in.          |
| `conversationId`    | `string`  | Identifier of the conversation being displayed.                   |

**Returns** (`UseConversationScrollResult`):

| Name                    | Type                                                  | Description                                                                                      |
| ----------------------- | ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `containerRef`          | `RefObject<HTMLDivElement \| null>`                   | Attach to the scrollable message-list element.                                                   |
| `contentRef`            | `RefObject<HTMLDivElement \| null>`                   | Attach to the element wrapping all rendered messages.                                            |
| `spacerRef`             | `RefObject<HTMLDivElement \| null>`                   | Attach to a spacer sibling rendered right after `contentRef`; render with `height: 0` initially. |
| `setMessageRef`         | `(index: number, el: HTMLDivElement \| null) => void` | Callback ref to register/unregister a rendered message's DOM node by index.                      |
| `isScrollButtonVisible` | `boolean`                                             | Whether the scroll-to-bottom button should be shown.                                             |
| `scrollToBottom`        | `() => void`                                          | Smoothly scrolls to the current bottom of the message content.                                   |
| `armAnchor`             | `(index: number) => void`                             | Arms the message at `index` to scroll near the viewport top on the next render.                  |

`armAnchor` is opt-in — a consumer that never calls it gets plain bottom-follow behavior with no spacer reservation.

### usePageFileDrag

`onFilesConsumed` acknowledges the `pendingFiles` batch from the render that
provided the callback. Files dropped after that render remain queued, allowing
hosts to merge drops with other generated files without losing a newer batch.

Detects files being dragged over the whole page (using `document`-level drag events with an enter/leave counter to avoid flicker from child-element boundary crossings) and exposes the dropped files once dropped.

```tsx
import { usePageFileDrag } from '@epam/ai-dial-chat-hooks';

const ComposerWithFileDrop = ({
  isAttachmentsAllowed,
}: {
  isAttachmentsAllowed: boolean;
}) => {
  const { isDragging, pendingFiles, onFilesConsumed } =
    usePageFileDrag(isAttachmentsAllowed);

  useEffect(() => {
    if (pendingFiles.length === 0) return;
    // handle pendingFiles...
    onFilesConsumed();
  }, [pendingFiles, onFilesConsumed]);

  return isDragging ? <div>Drop files to attach</div> : null;
};
```

#### API

**Parameters**:

| Name                   | Type      | Description                                                    |
| ---------------------- | --------- | -------------------------------------------------------------- |
| `isAttachmentsAllowed` | `boolean` | Whether dropped files should be collected. Defaults to `true`. |
| `isEnabled`            | `boolean` | Whether drag detection is active at all. Defaults to `true`.   |

**Returns** (`UsePageFileDragResult`):

| Name              | Type         | Description                                                   |
| ----------------- | ------------ | ------------------------------------------------------------- |
| `isDragging`      | `boolean`    | Whether a file drag is currently over the page.               |
| `pendingFiles`    | `File[]`     | Files dropped on the page, pending consumption by the caller. |
| `onFilesConsumed` | `() => void` | Clears `pendingFiles` after the caller has processed them.    |

### useMessageSelectionReply

The hook and its types are exported from both `@epam/ai-dial-chat-hooks` and
`@epam/ai-dial-chat-hooks/conversation`.

Captures visible text selected inside a registered message body and feeds one UTF-8
`text/plain` Reply file into an existing composer attachment queue. The host supplies
the scope identifier, eligibility policy and its ordinary page-drop batch; it retains
ownership of model capability, upload, translated labels and rendering.

This composition accepts completed assistant text. For a transcript, register each
user/assistant `MessageBubble` with the same `reply.contentRef`. The host derives
`canAttachText` from read-only/edit/streaming state, composer availability and MIME
permissions; upload and validation callbacks remain application-owned.

```tsx
import { useMessageSelectionReply } from '@epam/ai-dial-chat-hooks/conversation';
import { usePageFileDrag } from '@epam/ai-dial-chat-hooks/viewport-layout';
import { MessageRole } from '@epam/ai-dial-chat-shared';
import {
  ConversationInput,
  type ConversationInputProps,
} from '@epam/ai-dial-conversation-input';
import {
  MessageBubble,
  MessageSelectionReply,
  type MessageSelectionReplyLabels,
} from '@epam/ai-dial-conversation-messages';
import '@epam/ai-dial-conversation-input/styles.css';
import '@epam/ai-dial-conversation-messages/styles.css';

interface ReplyConversationProps {
  conversationId: string;
  text: string;
  canAttachText: boolean;
  labels: MessageSelectionReplyLabels;
  portalContainer?: HTMLElement | null;
  onUploadAttachment: NonNullable<ConversationInputProps['onUploadAttachment']>;
  onSend: NonNullable<ConversationInputProps['onSend']>;
  validateAttachment?: ConversationInputProps['validateAttachment'];
  maximumAttachmentsAmount?: number;
  onAttachmentsLimitExceeded?: ConversationInputProps['onAttachmentsLimitExceeded'];
}

const ReplyConversationBody = ({
  conversationId,
  text,
  canAttachText,
  labels,
  portalContainer,
  ...attachmentCallbacks
}: ReplyConversationProps) => {
  const pageDrop = usePageFileDrag(canAttachText);
  const reply = useMessageSelectionReply({
    conversationId,
    enabled: canAttachText,
    droppedFiles: pageDrop.pendingFiles,
    onDroppedFilesConsumed: pageDrop.onFilesConsumed,
  });

  return (
    <>
      <MessageBubble
        role={MessageRole.Assistant}
        text={text}
        contentRef={reply.contentRef}
      />
      <MessageSelectionReply
        rect={reply.selection?.rect}
        actionRef={reply.actionRef}
        onReply={reply.onReply}
        addedRevision={reply.addedRevision}
        labels={labels}
        portalContainer={portalContainer}
      />
      <ConversationInput
        {...attachmentCallbacks}
        isAttachmentsEnabled={canAttachText}
        focusRequestId={reply.focusRequestId}
        pendingDropFiles={reply.pendingFiles}
        onDropFilesConsumed={reply.onFilesConsumed}
        onAttachmentsChange={reply.onAttachmentsChange}
      />
    </>
  );
};

export const ReplyConversation = (props: ReplyConversationProps) => (
  <ReplyConversationBody key={props.conversationId} {...props} />
);
```

The key deliberately resets the composer and drop queue on conversation changes:
changing the hook's `conversationId` alone clears only its selection and unconsumed
Reply files, not attachments already accepted by `ConversationInput`. Old upload
results therefore cannot appear in the next conversation's composer. Within the
same conversation Reply preserves the existing draft and attachments. If the host
also observes attachments, compose its callback with `reply.onAttachmentsChange`
so accepted-insertion announcements continue to work.

For a modal or locally themed surface, pass a same-document `portalContainer`
inside that surface; pass `null` while its callback ref has not mounted. See
[MessageSelectionReply](../conversation-messages/README.md#messageselectionreply)
for appearance overrides and portal placement.

### useConversationComposerDraft

The hook, both store factories and their types are exported from both
`@epam/ai-dial-chat-hooks` and `@epam/ai-dial-chat-hooks/conversation`.

Keeps an unsent composer draft per conversation, so text typed into one
conversation survives a switch to another one, a "New Chat", an unmount while
the next conversation loads, and a reload. The hook owns the whole state
machine:

- a debounced save, flushed on unmount, on a change of `conversationId` (under
  the previous id) and on `pagehide`;
- a single restore per `conversationId`, deferred while `isRestoreReady` is
  `false` and skipped once the user has typed for that id;
- replacing the draft with host-provided content (`handleExternalContent`);
- discarding the draft when a send resolves, unless the user typed while
  `send` was in flight, writing the sent text back when the send rejects, and
  removing the draft when the input is emptied.

State lives in refs, so the hook never re-renders the host, and its handlers
keep their identity until `store` or `conversationId` changes. The host keeps
everything host-specific: which storage, under which key and for which user,
how ids are canonicalised, how a draft is seeded back into its composer and
mention state, and when drafts are evicted (delete, logout).

```tsx
import {
  createWebStorageConversationDraftStore,
  useConversationComposerDraft,
} from '@epam/ai-dial-chat-hooks/conversation';
import {
  ConversationInput,
  useComposerSeed,
} from '@epam/ai-dial-conversation-input';
import '@epam/ai-dial-conversation-input/styles.css';
import { useMemo } from 'react';

interface DraftComposerProps {
  userId: string;
  conversationId: string;
  send: (message: string) => Promise<void>;
}

export const DraftComposer = ({
  userId,
  conversationId,
  send,
}: DraftComposerProps) => {
  const store = useMemo(
    () =>
      createWebStorageConversationDraftStore({
        getStorage: () => window.sessionStorage,
        storageKey: `my-app:drafts:${userId}`,
      }),
    [userId],
  );
  const { message, messageRevision, seedMessage } = useComposerSeed();
  const draft = useConversationComposerDraft({
    store,
    conversationId,
    restoreDraft: ({ text }) => seedMessage(text),
  });

  return (
    <ConversationInput
      key={conversationId}
      message={message}
      messageRevision={messageRevision}
      onChange={draft.handleTextChange}
      onSend={(text) => draft.sendWithDraft(text, () => send(text))}
    />
  );
};
```

#### API

`useConversationComposerDraft(params)`:

| Param                | Type                                  | Description                                                                                                                                                                                                      |
| -------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `store`              | `ConversationDraftStore \| undefined` | Host-owned store. `undefined` (e.g. no signed-in user yet) makes every handler a no-op.                                                                                                                          |
| `conversationId`     | `string`                              | The conversation whose draft is managed.                                                                                                                                                                         |
| `restoreDraft`       | `(draft: ConversationDraft) => void`  | Seeds the host's composer (and mention state) from a stored draft. Receives an empty draft when the id changes to a conversation with nothing stored, so a host whose view stays mounted can reset a stale seed. |
| `isRestoreReady?`    | `boolean`                             | Defers the restore while `false`. Defaults to `true`.                                                                                                                                                            |
| `shouldSkipRestore?` | `boolean`                             | Skips the restore for this id, e.g. while external content is pending. Defaults to `false`.                                                                                                                      |
| `debounceMs?`        | `number`                              | Save delay in milliseconds. Defaults to `300`.                                                                                                                                                                   |

Returns `UseConversationComposerDraftResult`:

| Field                   | Type                                                                       | Description                                                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `handleTextChange`      | `(text: string) => void`                                                   | Wire to the composer's `onChange`.                                                                                                                     |
| `handleSkillsChange`    | `(skills: RequestSkill[]) => void`                                         | Call when the composer's skill mentions change; ignored when unchanged.                                                                                |
| `handleExternalContent` | `(text: string) => void`                                                   | Replaces the draft with host content and no skills.                                                                                                    |
| `sendWithDraft`         | `(text: string, send: () => Promise<unknown> \| unknown) => Promise<void>` | Runs `send`; removes the draft when it resolves (a draft edited while `send` was in flight is kept), stores `text` again and rethrows when it rejects. |
| `clearDraft`            | `() => void`                                                               | Discards the current conversation's draft.                                                                                                             |

#### Draft stores

`ConversationDraftStore` is a synchronous, never-throwing contract —
`read(id)`, `write(id, draft)`, `remove(id)`, `clear()` — over
`ConversationDraft` (`{ text, skills: RequestSkill[], updatedAt }`). Writing an
empty draft (whitespace-only `text` and no `skills`) removes the entry. Two
ready-made implementations ship:

- `createWebStorageConversationDraftStore({ getStorage, storageKey, maxEntries?, normalizeId? })`
  persists one `{ version: 1, drafts }` JSON blob under `storageKey` in the
  `Storage` that `getStorage` returns. It keeps at most `maxEntries` drafts
  (default `50`), evicting the oldest `updatedAt`; on a quota error it evicts
  the oldest half and retries once. A malformed or unknown-version blob reads as
  empty, and an absent or throwing storage behaves as an empty store that
  ignores writes. `normalizeId` (default identity) canonicalises ids so two
  forms of the same id share one entry.
- `createMemoryConversationDraftStore({ maxEntries?, normalizeId? })` has the
  same semantics over an in-memory map — for drafts kept only for the page
  lifetime, and for tests.

The contract is synchronous because the restore runs before the user can type
and the unmount flush must finish synchronously. To persist drafts somewhere
asynchronous (a backend, IndexedDB), implement `ConversationDraftStore` over a
synchronous in-memory cache that you hydrate up front and write through to the
async target in the background.

Both factories also implement the optional `listIds(): readonly string[]` and
`subscribe(listener: () => void): () => void` members. Snapshots keep their
array identity while the id set is unchanged. Adding, removing, emptying or
evicting a draft notifies subscribers; text-only updates do not. Web-storage
instances sharing a `storageKey` notify each other in the same document;
memory instances have their own listeners. Unsubscribe removes the listener,
and a listener error cannot interrupt a write or another listener. A rejected
write may notify, but `listIds()` still reflects the stored blob. Unavailable
storage returns a stable empty snapshot and sends no notifications. These
subscriptions do not observe other tabs.

### useConversationDraftIds / applyConversationDraftMarks

Both helpers are available from the package root and `./conversation`.
`useConversationDraftIds(store)` subscribes through `useSyncExternalStore`,
re-renders only when the id snapshot changes, resubscribes when the store
changes and unsubscribes on unmount. It returns a constant empty array for
`undefined` or a host store missing either optional member.

`applyConversationDraftMarks(items, draftIds, options)` accepts items with
`id: string` and `hasDraft?: boolean`. The required `options.toPanelConversationId`
maps stored draft ids into the form used by the items. The optional
`options.activeConversationId` is already in that form; its row is never
marked. Matching inactive items gain `hasDraft: true`; removed drafts and the
active item lose stale marks. The function does not mutate its input, preserves
unchanged item identities and returns the original array when nothing changes.
The host keeps its row rendering, translated marker and id canonicalisation.
The result's `ConversationDraftMarkedItem<T>` preserves the other item field
types and widens `hasDraft` to a boolean, including for literal-typed input flags.

```tsx
import {
  applyConversationDraftMarks,
  useConversationDraftIds,
  type ConversationDraftStore,
} from '@epam/ai-dial-chat-hooks/conversation';
import { useMemo } from 'react';

interface DraftListProps {
  store: ConversationDraftStore | undefined;
  items: { id: string; title: string; hasDraft?: boolean }[];
  activeConversationId?: string;
  toPanelConversationId: (id: string) => string;
  draftLabel: string;
}

export const DraftList = ({
  store,
  items,
  activeConversationId,
  toPanelConversationId,
  draftLabel,
}: DraftListProps) => {
  const draftIds = useConversationDraftIds(store);
  const markedItems = useMemo(
    () =>
      applyConversationDraftMarks(items, draftIds, {
        toPanelConversationId,
        activeConversationId,
      }),
    [items, draftIds, toPanelConversationId, activeConversationId],
  );
  return (
    <ul>
      {markedItems.map((item) => (
        <li key={item.id}>
          {item.title}
          {item.hasDraft ? ` ${draftLabel}` : ''}
        </li>
      ))}
    </ul>
  );
};
```

### useSendOnEnterPreference

`useSendOnEnterPreference(store)` returns `{ preference, setPreference }` for the composer's send shortcut. The host owns the storage: `store` is a `SendOnEnterPreferenceStore` (`{ read, write, subscribe? }`), so the key and the stored format stay in the host. The hook normalises `read()` with `parseSendOnEnter`; `setPreference` calls `write` once and updates every mounted consumer of the same store in the tab; a `subscribe` notification (for example a relayed `storage` event) re-reads the store. Create the store once at module scope: same-tab sync is keyed by its identity. Available from the root and `./preferences`, which needs only `@epam/ai-dial-conversation-input`.

```ts
import {
  useSendOnEnterPreference,
  type SendOnEnterPreferenceStore,
} from '@epam/ai-dial-chat-hooks/preferences';

const store: SendOnEnterPreferenceStore = {
  read: () => localStorage.getItem('sendOnEnter'),
  write: (value) => localStorage.setItem('sendOnEnter', value),
  subscribe: (notify) => {
    window.addEventListener('storage', notify);
    return () => window.removeEventListener('storage', notify);
  },
};

const { preference, setPreference } = useSendOnEnterPreference(store);
```

### useViewportWidth / usePanelMaxWidth

`useViewportWidth` tracks `window.innerWidth`, updating on the browser `resize` event. `usePanelMaxWidth` derives the maximum pixel width a resizable side panel may occupy without collapsing the main content area below a caller-supplied minimum.

```tsx
import { usePanelMaxWidth } from '@epam/ai-dial-chat-hooks';

const MIN_CONTENT_AREA_WIDTH = 400;

const ResizableSidePanel = () => {
  const maxPanelWidth = usePanelMaxWidth(MIN_CONTENT_AREA_WIDTH);
  return <aside style={{ maxWidth: maxPanelWidth }}>...</aside>;
};
```

#### API

**`useViewportWidth()`** returns `number` — the current `window.innerWidth`.

**`usePanelMaxWidth(minContentAreaWidth: number)`** returns `number` — `Math.max(0, viewportWidth - minContentAreaWidth)`.

| Name                  | Type     | Description                                                                   |
| --------------------- | -------- | ----------------------------------------------------------------------------- |
| `minContentAreaWidth` | `number` | Minimum pixel width the main content area must retain when the panel is open. |

### useAppVersionCheck

Reports when a long-lived tab runs a build that is no longer deployed, so the
host can replace the app with a reload prompt. The host passes its health
request; the hook keeps the first `buildId` as the tab's baseline and flags a
different one. It also flags a new version at once when Vite fails to load a
chunk of the running build (`vite:preloadError`). Available from the root and
from `@epam/ai-dial-chat-hooks/utils`.

```tsx
import { useAppVersionCheck } from '@epam/ai-dial-chat-hooks/utils';

const checkHealth = (signal: AbortSignal) =>
  healthApi.check({ cache: 'no-store', signal });

const App = () => {
  const { isNewVersionAvailable } = useAppVersionCheck({ checkHealth });
  return isNewVersionAvailable ? <NewVersionFallback /> : <Layout />;
};
```

| Option             | Type                                             | Description                                                                                  |
| ------------------ | ------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `checkHealth`      | `(signal: AbortSignal) => Promise<AppBuildInfo>` | Reads the deployed `buildId`; should bypass HTTP caches. A new function each render is fine. |
| `pollIntervalMs`   | `number`                                         | Minimum time between checks while the tab is visible. Defaults to `300000` (5 minutes).      |
| `requestTimeoutMs` | `number`                                         | Time after which one health request is aborted. Defaults to `10000`.                         |

Checks run on mount, on the interval while the tab is visible, when the tab
becomes visible again (`visibilitychange`, `focus`, `pageshow`), and on the
first `pointerdown`/`keydown` after an idle period of at least
`pollIntervalMs`. Only one request is in flight at a time; a missing `buildId`
or a failed request is ignored. Once a new version is reported, all checks stop.

### useShareLink

Resolves and manages share-link data for a DIAL Core resource: loading/error state, a stale-response guard, and re-fetch when the requested access levels change. Accepts an already-configured `ShareApi` instance from `@epam/ai-dial-chat-api-client` — the hook owns only the request lifecycle, not the client's base URL, auth, or CSRF setup. For an application or a conversation the answer also lists what the link grants besides the item, mapped here to the publish panel's dependency model. Available from the root and from `@epam/ai-dial-chat-hooks/sharing`.

```tsx
import type { ShareApi } from '@epam/ai-dial-chat-api-client';
import { useShareLink } from '@epam/ai-dial-chat-hooks/sharing';
import { ShareLinkAccess } from '@epam/ai-dial-share';

const ShareLinkPanel = ({
  shareApi,
  itemId,
}: {
  shareApi: ShareApi;
  itemId: string;
}) => {
  const { data, isLoading, error, dependencies, dependencyError, setAccess } =
    useShareLink(shareApi, itemId, undefined, {
      resolveDependencyIconUrl: () => undefined,
    });

  return (
    <div>
      {isLoading && <span>Creating link...</span>}
      {data && <input readOnly value={data.url} />}
      {dependencies?.shared.map((dependency) => (
        <span key={dependency.id}>{dependency.name}</span>
      ))}
      {dependencyError && <span>{dependencyError.code}</span>}
      <button onClick={() => setAccess([ShareLinkAccess.Edit])}>
        Allow editing
      </button>
    </div>
  );
};
```

#### API

**Parameters**: `useShareLink(shareApi, itemId, origin?, options?)`

| Name       | Type                                | Description                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------- | ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shareApi` | `Pick<ShareApi, 'createShareLink'>` | Already-configured generated-client instance.                                                                                                                                                                                                                                                                                                                                                                     |
| `itemId`   | `string`                            | Identifier of the resource being shared, sent as `createShareLinkDto.itemId`.                                                                                                                                                                                                                                                                                                                                     |
| `origin`   | `string`                            | Origin the returned link is re-anchored to (the response URL keeps its path, query and hash but takes this origin). Defaults to `window.location.origin`.                                                                                                                                                                                                                                                         |
| `options`  | `UseShareLinkOptions`               | Optional host inputs. `resolveDependencyIconUrl(dto: ResourceDependencyDto) => string \| undefined` gives a dependency a displayable icon URL; omit it when the host shows no icons. `includeDependencies` (default `true`) leaves a conversation's agents, toolsets and skills out of the link when `false`; a change requests a new link with the access last asked for and keeps the previous lists meanwhile. |

A new `resolveDependencyIconUrl` function (a host's lookup usually changes identity whenever its lists refresh) only re-maps `dependencies`; it never starts another request and never creates another link.

**Returns** (`UseShareLinkResult`): `{ data, isLoading, error, dependencies, dependencyError, setAccess }`:

- `data` is `ShareLinkData | undefined`, and `setAccess` takes a `ShareLinkAccess[]` and triggers a re-fetch. The initial request, and the one after every `itemId` change, asks for `[ShareLinkAccess.View]`; `isLoading` is `true` while the latest request is in flight.
- `dependencies` is `ShareDependencies | undefined`: `{ shared, notShared, isComplete, hasUnexpandedApplications }` (`hasUnexpandedApplications` is `true` when `shared` holds an application whose own dependencies were not read, and `false` when the backend does not say), each entry a `PublishDependency` (the `notShared` entries drop their `reason`). It is `undefined` when the response has no `dependencies` (any item other than an application or a conversation). It keeps its previous value while a new access level loads, and is cleared when `itemId` changes or when the request fails, so a failed request leaves no stale lists beside the error.
- `dependencyError` is `ShareDependencyError | undefined`: `{ code, resourceUrl? }` when the request failed with the `422` answer that names an application that blocks the link (`code` is a `ShareDependencyErrorCode`: `shareDependencyNotFound` or `shareDependencyRejected` for a dependency application, `shareApplicationFileRejected` for the shared application itself, whose schema names a file that is public or belongs to someone else), and `undefined` for every other failure, which only sets `error`.

The mapping lives in its own light module, so the `./sharing` entry point takes no runtime peer for it, only the type of its result: `ShareDependencies` is built from `PublishDependency` of `@epam/ai-dial-publish-panel`, which is a type-only peer of `./sharing` (see the table above). `mapResourceDependencyDto` is still exported from `./catalog` as before.

### useToolsMenu

Derives the tools submenu from the active deployment's configuration schema: every boolean-typed property becomes a toggle, labelled by its schema `title` (falling back to a humanized property key). Manages toggle state, resets on deployment change, and exposes a stable `toolConfigurationValue` record for inclusion in completion requests. Headless: the host supplies the tool icon via `toolIcon`.

```tsx
import {
  type UseToolsMenuParams,
  useToolsMenu,
} from '@epam/ai-dial-chat-hooks';

const ToolsMenu = ({ params }: { params: UseToolsMenuParams }) => {
  const { toolsMenuItems, onToolToggle, toolConfigurationValue } =
    useToolsMenu(params);

  // Render `toolsMenuItems` with the host's own menu component; the hook is
  // headless and ships no UI. `toolConfigurationValue` is meant to be merged
  // into the completion request payload, not rendered directly.
  return (
    <ul>
      {toolsMenuItems.map((tool) => (
        <li key={tool.id}>
          <button
            aria-pressed={tool.isSelected}
            onClick={() => onToolToggle(tool.id)}
          >
            {tool.icon}
            {tool.label}
          </button>
        </li>
      ))}
    </ul>
  );
};
```

#### API

**Parameters**: `useToolsMenu(params: UseToolsMenuParams)`

| Name                              | Type                                    | Description                                                                    |
| --------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------ |
| `selectedItemId`                  | `string \| null`                        | Selected deployment id; changing it resets toggle state to the schema default. |
| `selectedDeploymentConfiguration` | `DeploymentConfigurationSchema \| null` | JSON-schema for the selected deployment; `null` yields an empty menu.          |
| `toolIcon`                        | `ReactNode`                             | Icon element rendered on every tool item. Defaults to `null`.                  |

**Returns** (`UseToolsMenuResult`): `{ toolsMenuItems: ToolMenuItem[], onToolToggle, toolConfigurationValue: Record<string, boolean>, restoreToolConfiguration }` — `restoreToolConfiguration(record, forDeployment?)` re-applies a persisted tool-config record (e.g. from the last user message) on conversation load. Toggle state is derived during render from the schema defaults plus an overrides record bound to a deployment id: a deployment change resets to defaults with no effect, and a restore recorded for the newly selected deployment applies as soon as that id is current — the conversation load calls `restoreSelectedItemId` and `restoreToolConfiguration` in the same batched update. With `forDeployment` the restore _replaces_ the overrides (schema defaults plus the given values, `undefined` meaning none); without it (live `custom_fields` sync) it _merges_.

### useShareRecipientsCount

Resolves how many users hold shared access to a resource, one resource at a time and only when asked — a deduplicated, per-resource lazy lookup cache. Accepts an already-configured `ShareApi` instance.

```tsx
import { useShareRecipientsCount } from '@epam/ai-dial-chat-hooks';

const RevokeAccessMenuItem = ({
  shareApi,
  itemId,
}: {
  shareApi: ShareApi;
  itemId: string;
}) => {
  const { requestRecipientsCount, getRecipientsCount } =
    useShareRecipientsCount(shareApi);
  const { status, count } = getRecipientsCount(itemId);

  return (
    <button onMouseEnter={() => requestRecipientsCount(itemId)}>
      Revoke access {count != null ? `(${count})` : ''}
    </button>
  );
};
```

#### API

**Parameters**: `useShareRecipientsCount(shareApi: Pick<ShareApi, 'getShareRecipientsCount'>)`

**Returns** (`UseShareRecipientsCountResult`):

| Name                        | Type                                       | Description                                                           |
| --------------------------- | ------------------------------------------ | --------------------------------------------------------------------- |
| `requestRecipientsCount`    | `(itemId: string) => void`                 | Starts a lookup for the resource unless one already ran for it.       |
| `getRecipientsCount`        | `(itemId: string) => RecipientsCountEntry` | Current lookup state for the resource (`{ status, count? }`).         |
| `invalidateRecipientsCount` | `(itemId: string) => void`                 | Drops the resource's cached result so the next request fetches again. |

`RecipientsCountEntry.status` is a `RecipientsCountStatus` of `Idle` / `Loading` / `Resolved` / `Unknown` (`Unknown` on a failed lookup, so a "Revoke access" action stays reachable without a number).

### useAcceptShareInvitation

Accept flow for the landing route of an opened share link. Accepts the invitation once per mount, awaits `refreshLists`, then hands the backend-resolved summaries to `onSharedItem` (model, application or toolset) and `onSharedSkill`, and finally calls `onAccepted`. The summaries are merged after the refresh, never before or in parallel, so a stale bulk list that does not yet reflect the share cannot overwrite them. Any failure — the accept, the refresh or a callback — reaches `onError` already classified by `resolveAcceptShareInvitationError`. Callbacks are read at call time, so new identities never re-run the accept. The hook takes an already-configured `acceptInvitation` function and owns no routing, notification or copy: the host navigates, shows the notification and passes translated `labels`. Available from the root and from `@epam/ai-dial-chat-hooks/sharing`.

```tsx
import { useAcceptShareInvitation } from '@epam/ai-dial-chat-hooks/sharing';

useAcceptShareInvitation({
  invitationId,
  itemId,
  acceptInvitation: (id, hintedItemId) =>
    shareApi.acceptInvitation({ invitationId: id, itemId: hintedItemId }),
  refreshLists: () => Promise.all([refetchDeployments(), refetchSkills()]),
  onSharedItem: mergeSharedItem,
  onSharedSkill: mergeSharedSkill,
  onAccepted: ({ itemId }) =>
    navigate(`/catalog?itemId=${encodeURIComponent(itemId)}`),
  onError: ({ message, requestId }) => {
    showErrorNotification({ message, requestId });
    navigate('/catalog');
  },
});
```

**Parameters** (`UseAcceptShareInvitationOptions`):

| Name               | Type                                                                              | Description                                                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invitationId`     | `string \| undefined`                                                             | Invitation id from the link; nothing is accepted while it is `undefined`.                                                                                                                                                                                        |
| `itemId`           | `string \| undefined`                                                             | Optional. The `item` query of the opened link: the item the link was created for, sent with the accept request so an invitation that holds several resources (an application and its dependencies) lands on that item. A link without one is accepted as before. |
| `acceptInvitation` | `(invitationId: string, itemId?: string) => Promise<AcceptInvitationResponseDto>` | Already-configured accept call; receives the link's `itemId` hint when there is one.                                                                                                                                                                             |
| `refreshLists`     | `(response) => Promise<unknown>`                                                  | Optional. Refreshes the host's lists before the summaries are merged; skipped when omitted.                                                                                                                                                                      |
| `onSharedItem`     | `(item: DeploymentItemDto \| DialToolsetDto) => void`                             | Optional. Receives `sharedDeployment ?? sharedToolset` when the backend resolved one.                                                                                                                                                                            |
| `onSharedSkill`    | `(skill: SkillMetadataItemDto) => void`                                           | Optional. Receives `sharedSkill` when the backend resolved one.                                                                                                                                                                                                  |
| `onAccepted`       | `(response: AcceptInvitationResponseDto) => void`                                 | Called last on success.                                                                                                                                                                                                                                          |
| `onError`          | `(error: AcceptShareInvitationError) => void`                                     | Called with the classified failure.                                                                                                                                                                                                                              |
| `labels`           | `Partial<AcceptShareInvitationErrorLabels>`                                       | Optional. Failure sentences; defaults to `DEFAULT_ACCEPT_SHARE_INVITATION_ERROR_LABELS`.                                                                                                                                                                         |

**Returns**: nothing.

### resolveAcceptShareInvitationError

`resolveAcceptShareInvitationError(error, labels?)` classifies a failed accept into an `AcceptShareInvitationError` — `{ kind, message, requestId?, itemName?, cause }`. `kind` is an `AcceptShareInvitationErrorKind`:

| Member              | When                                                                          | `message`                                                                  | `requestId` |
| ------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------- |
| `NotFound`          | `code` is `ShareInvitationErrorCode.ShareInvitationNotFound`                  | `labels.notFound`                                                          | never       |
| `UsersLimitReached` | `code` is `ShareInvitationErrorCode.ShareInvitationAcceptedUsersLimitReached` | `labels.usersLimitReached(itemName)`, or `labels.usersLimitReachedUnnamed` | never       |
| `Failed`            | anything else                                                                 | the API or `Error` message, or `labels.acceptError`                        | trace id    |

Expired and over-the-limit links are expected outcomes, so they carry no Request ID. `DEFAULT_ACCEPT_SHARE_INVITATION_ERROR_LABELS` holds the English defaults (`notFound`, `usersLimitReached`, `usersLimitReachedUnnamed`, `acceptError`). Available from the root and `./sharing`.

```ts
import { resolveAcceptShareInvitationError } from '@epam/ai-dial-chat-hooks/sharing';

const { kind, message, requestId } = await resolveAcceptShareInvitationError(
  error,
  labels,
);
```

### useAttachmentUpload

Uploads an attachment's file to DIAL Core storage against an already-configured `FilesApi` instance, coalescing a burst of offline/network upload failures into a single debounced callback rather than firing one notification per failed file.

Uploads go to `uploads/<YYYY-MM>/` in `create-only` mode and never replace an existing file: a name already used in this session, or one the server reports as taken, gets a ` (1)`, ` (2)`, … suffix instead. The stored name comes back in the result, so a caller that displays `attachment.name` should replace it with the returned one.

After a 409 conflict, clients providing `listFiles` load the month folder's existing names before allocating the next suffix. This skips files left by earlier chats or removed from the composer without exhausting the five-retry budget. Concurrent uploads keep their local name reservations. If listing is unavailable or fails, uploads fall back to bounded suffix retries; persistent conflicts still reject. Removing an attachment from the composer does not delete its stored file.

```tsx
import { useAttachmentUpload } from '@epam/ai-dial-chat-hooks';

const Composer = ({
  filesApi,
  bucket,
}: {
  filesApi: FilesApi;
  bucket: string;
}) => {
  const { handleUploadAttachment } = useAttachmentUpload({
    filesApi,
    bucket,
    onNetworkError: (fileNames) =>
      showToast(`Failed to upload: ${fileNames.join(', ')}`),
  });

  return (
    <input
      type="file"
      onChange={(e) => handleUploadAttachment(toAttachment(e.target.files![0]))}
    />
  );
};
```

#### API

**Parameters** (`UseAttachmentUploadParams`):

| Name             | Type                                                                  | Description                                                                            |
| ---------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `filesApi`       | `Pick<FilesApi, 'uploadFile'> & Partial<Pick<FilesApi, 'listFiles'>>` | Already-configured client; `listFiles` enables skipping stored names after a conflict. |
| `bucket`         | `string \| undefined`                                                 | DIAL Core bucket the file is uploaded into.                                            |
| `onNetworkError` | `(fileNames: string[]) => void`                                       | Called once per debounce window with all filenames that failed while offline.          |
| `debounceMs`     | `number`                                                              | Debounce window for coalescing offline-failure batches. Defaults to `700`.             |

**Returns** (`UseAttachmentUploadResult`): `{ handleUploadAttachment: (attachment: Attachment) => Promise<UploadedAttachmentResult> }` — resolves to `{ url, name }`, the uploaded file's DIAL Core URL and the name it was actually stored under; rejects with an `Error` tagged `errorReason: AttachmentErrorReason.Network` when offline.

### useTranscribeAudio

Uploads a complete voice recording to DIAL Core storage and recognizes it, preferring a configured ASR model and falling back to the selected deployment. HTTP 429/503 failures reject immediately with `Busy` so the host can restore the draft. Gateway failures (502/504) retry at most twice, honoring `Retry-After` within a six-second total delay budget; a longer requested delay rejects without retrying early. Error text is not this library's concern: failures reject with an `AudioTranscriptionError` carrying a translation-free `AudioTranscriptionErrorReason` — the host maps it to copy at the call site, the same pattern `useAttachmentValidation` uses for rejected files.

```tsx
import {
  AudioTranscriptionError,
  useTranscribeAudio,
} from '@epam/ai-dial-chat-hooks';

const VoiceComposer = ({
  transcriptionApi,
  filesApi,
  transcribeWithDeployment,
  bucket,
  asrModelId,
  selectedDeploymentId,
}: {
  transcriptionApi?: Pick<TranscriptionApi, 'transcribeAudio'>;
  filesApi: Pick<FilesApi, 'uploadFile'>;
  transcribeWithDeployment?: (params: {
    audioUrl: string;
    mimeType: string;
    deployment: string;
    signal: AbortSignal;
  }) => Promise<string>;
  bucket: string | undefined;
  asrModelId?: string;
  selectedDeploymentId?: string | null;
}) => {
  const { transcribeAudio } = useTranscribeAudio({
    transcriptionApi,
    filesApi,
    transcribeWithDeployment,
    bucket,
    asrModelId,
    selectedDeploymentId,
    maxSizeBytes: 5 * 1024 * 1024,
  });

  const handleTranscribeAudio = async (file: File, signal: AbortSignal) => {
    try {
      return await transcribeAudio(file, signal);
    } catch (error) {
      if (error instanceof AudioTranscriptionError) {
        throw new Error(translateReason(error.reason, error.limitBytes));
      }
      throw error;
    }
  };

  // pass handleTranscribeAudio to a recording UI, e.g. Input's `onTranscribeAudio`
};
```

#### API

**Parameters** (`UseTranscribeAudioParams`):

| Name                       | Type                                                                                                           | Description                                                                                                                                                                           |
| -------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `transcriptionApi`         | `Pick<TranscriptionApi, 'transcribeAudio'>`                                                                    | Already-configured generated-client instance used for the ASR-model path.                                                                                                             |
| `filesApi`                 | `Pick<FilesApi, 'uploadFile'>`                                                                                 | Already-configured generated-client instance used to upload the recording.                                                                                                            |
| `transcribeWithDeployment` | `(params: { audioUrl: string; mimeType: string; deployment: string; signal: AbortSignal }) => Promise<string>` | Host-configured call for the selected-deployment path — the generated chat-completions client cannot express that endpoint's request shape, so the host supplies its own raw request. |
| `bucket`                   | `string \| undefined \| null`                                                                                  | DIAL Core bucket the recording is uploaded into.                                                                                                                                      |
| `asrModelId`               | `string`                                                                                                       | Recognizes via `transcriptionApi` when set; otherwise `selectedDeploymentId` is used.                                                                                                 |
| `selectedDeploymentId`     | `string \| undefined \| null`                                                                                  | Deployment id used for recognition when `asrModelId` is not set.                                                                                                                      |
| `maxSizeBytes`             | `number`                                                                                                       | Recordings larger than this are rejected with `TooLarge` before upload.                                                                                                               |

**Returns** (`UseTranscribeAudioResult`): `{ transcribeAudio: (file: File, signal: AbortSignal) => Promise<string> }`.

`AudioTranscriptionErrorReason` is `Unavailable` (no usable ASR model or deployment configured for the current bucket), `TooLarge` (checked before upload; `AudioTranscriptionError.limitBytes` carries the limit that was exceeded), `Busy` (recognition is rate-limited, unavailable, or exhausted short gateway retries), or `Failed` (recognition failed for any other reason).

### useConversationExport / useConversationImport

Import warning jobs retain unique skipped attachment names in `warningNames`, matching the names emitted through `onWarning`. Pass them to the host warning label to identify skipped files in persistent queue rows. Retrying a job clears its previous warning code and names.

A shared conversation-transfer capability: `useConversationExport` downloads one or all conversations as a JSON (`.json`) or `.dial`/`.zip` archive; `useConversationImport` parses a selected file and re-persists its conversations, re-uploading any archive attachments and rewriting their references. Only a `.dial`/`.zip` export carries attachments: a `.json` export — without-attachments or export-all — omits every attachment reference, and an import drops any reference still pointing into a bucket other than the importing user's own or `public` (reporting it as a skipped attachment), so a file exported by one user never leaves another with unreadable previews. Each imported conversation is stored under a fresh `{deploymentId}__{title}__{uuid}` path — collision-free, and with the conversation's own `name` (sanitized to what DIAL Core accepts in a resource name, and reported back that way in `onSuccess`) as the title segment rather than the first-message title the export file embedded. Both share the same job-queue semantics — `jobs`, `cancelJob`, `dismissJob`, `retryJob`, `dismissAll` — and report determinate per-job progress plus outcomes through structured, translation-free `onSuccess`/`onWarning`/`onError` callbacks instead of calling a notification system themselves. A transfer that delivers its file but skips some attachments settles at `Warning` carrying a `warningCode`, so a partial result is distinguishable from a clean one without reading the event stream. Job identity is always structured data (`ConversationTransferSubject`), never pre-rendered text. `cancelJob` and `dismissJob` differ: both abort the job's in-flight requests, but `cancelJob` leaves the job in `jobs` with status `Canceled` so the UI can keep showing it, while `dismissJob` removes it.

```tsx
import { ConversationTransferErrorCode } from '@epam/ai-dial-chat-shared';
import {
  ConversationExportMode,
  useConversationExport,
  useConversationImport,
} from '@epam/ai-dial-chat-hooks';

const ExportButton = ({
  conversationsApi,
  filesApi,
}: {
  conversationsApi: ConversationsApi;
  filesApi: FilesApi;
}) => {
  const { jobs, exportSingle, dismissJob, retryJob } = useConversationExport({
    conversationsApi,
    filesApi,
    normalizeConversationPath: (id) => id,
    onSuccess: (event) => showToast(`Exported ${event.titles?.join(', ')}`),
    onError: (event) => {
      if (event.code !== ConversationTransferErrorCode.Unauthorized)
        showToast('Export failed');
    },
  });

  return (
    <button
      onClick={() =>
        exportSingle(
          'bucket/conv-id',
          'My Chat',
          ConversationExportMode.WithAttachments,
        )
      }
    >
      Export
    </button>
  );
};
```

#### API

**Parameters** (`UseConversationExportParams`):

| Name                        | Type                                                                     | Description                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversationsApi`          | `Pick<ConversationsApi, 'getConversation' \| 'listConversations'>`       | Already-configured generated-client instance.                                                                                                                                       |
| `filesApi`                  | `Pick<FilesApi, 'downloadFileRaw'>`                                      | Already-configured generated-client instance.                                                                                                                                       |
| `normalizeConversationPath` | `(conversationId: string) => string`                                     | Resolves a conversation id to the bucket-qualified path `getConversation` expects.                                                                                                  |
| `classifyTransferError`     | `(error: unknown) => { isUnauthorized?: boolean; isNotFound?: boolean }` | Host-owned error classification. Defaults to `{}` (never unauthorized/not-found).                                                                                                   |
| `resolveErrorTraceId`       | `(error: unknown) => Promise<string \| undefined>`                       | Resolves a trace id for a failing request. Defaults to resolving `undefined`.                                                                                                       |
| `maxArchiveBytes`           | `number`                                                                 | Ceiling on the summed byte length of an export's attachments; a larger export fails with `FileTooLarge` instead of being zipped. Defaults to `DEFAULT_MAX_ARCHIVE_BYTES` (512 MiB). |
| `onSuccess`                 | `(event: ConversationTransferSuccessEvent) => void`                      | Called when a job completes successfully.                                                                                                                                           |
| `onWarning`                 | `(event: ConversationTransferWarningEvent) => void`                      | Called when a job delivers its file but had to skip something (e.g. an attachment). The job settles at `Warning`, not `Success`.                                                    |
| `onError`                   | `(event: ConversationTransferErrorEvent) => void`                        | Called when a job fails.                                                                                                                                                            |

**Returns** (`UseConversationExportResult`): `{ jobs, exportSingle(conversationId, title, mode), exportAll(), cancelJob(jobId), dismissJob(jobId), retryJob(jobId), dismissAll() }`.

**Parameters** (`UseConversationImportParams`): `conversationsApi: Pick<ConversationsApi, 'saveConversation'>`, `filesApi: Pick<FilesApi, 'listFiles' | 'uploadFile'>`, `bucket: string | undefined` (import fails with `MissingBucket` when absent), `onImported?: () => Promise<void> | void` (called after at least one conversation imports successfully), plus the same `classifyTransferError`/`resolveErrorTraceId`/`onSuccess`/`onWarning`/`onError` shape as export.

**Returns** (`UseConversationImportResult`): `{ jobs, importConversations(file), cancelJob(jobId), dismissJob(jobId), retryJob(jobId), dismissAll() }`.

`ConversationTransferJob`, `ConversationTransferSubject`, `ConversationTransferJobStatus`, `ConversationTransferSubjectKind`, `ConversationTransferProgress`, `ConversationTransferUnitKind` and `ConversationTransferErrorCode` are owned and exported by `@epam/ai-dial-chat-shared` — import them from there, not from this package. `ConversationTransferJob` is `{ id: string; subject: ConversationTransferSubject; status: ConversationTransferJobStatus; fileName: string; progress: ConversationTransferProgress; errorCode?: ConversationTransferErrorCode }`, where `ConversationTransferSubject` is `{ kind: Single; title: string; sourceBreadcrumb?: string } | { kind: All }`. Render a row from `fileName` and translate `errorCode` at the call site — never from a library-owned string. `ConversationTransferErrorEvent`/`WarningEvent`/`SuccessEvent` carry a `jobId`, a library-owned code (`ConversationTransferErrorCode`/`WarningCode`), and structured facts (`titles`, `names`, `traceId`) — never translated text.

`progress.percent` is an integer 0–100 that never decreases for a given job id: phase weights are fixed per transfer kind, so discovering how many attachments a job has subdivides the work still to do instead of moving the indicator backwards. `progress.units` describes only the phase currently advancing, and is intended for `aria-valuetext` rather than visible text.

Also exports `DEFAULT_MAX_ARCHIVE_BYTES`, `EXPORT_APP_NAME` and `formatQuotedNameList` (the constants and standalone functions the hooks are built on) for hosts that tune the export size limit or render their own export file names or name lists outside the hooks' own notifications.

### useConversationStream

Owns completion-streaming state — per-conversation-path streaming/stoppable tracking, cross-navigation live-message buffering, stale-chunk rejection, reload-after-complete, and hard-refresh resume detection — driven entirely through an injected `ConversationStreamTransport`. The library never hardcodes an `/api` path, CSRF handling, or a `server-api` import; the host implements the transport against its own BFF/generated-client calls.

The public `resumeIfAwaitingGeneration` leaves a path alone while this hook already owns its local completion stream, including the wait before its first token. Replayed load effects and return navigation therefore cannot replace that stream's buffer with an unnecessary attach/resume. Internal interruption and conflict recovery can still hand the local stream over to attach.

```tsx
import {
  useConversationStream,
  type ConversationStreamTransport,
} from '@epam/ai-dial-chat-hooks';

const ChatPage = ({
  transport,
  generation,
}: {
  transport: ConversationStreamTransport;
  generation: {
    startGeneration: (path: string, id: string) => AbortController;
    completeGeneration: (path: string, id: string) => void;
  };
}) => {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const conversationRef = useRef<Conversation | null>(conversation);

  const { startStream, handleStop, isStreaming, canStopStreaming } =
    useConversationStream({
      conversationId: conversation?.id,
      state: { setConversation, conversationRef },
      transport,
      generation,
    });

  return (
    <button onClick={() => startStream(conversation!.id, 'Hi', 1, 'gpt-4o')}>
      Send
    </button>
  );
};
```

#### API

**Parameters** (`UseConversationStreamParams`):

| Name                           | Type                                | Description                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------ | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `conversationId`               | `string \| undefined`               | The currently displayed conversation's id.                                                                                                                                                                                                                                                                                                                                               |
| `state`                        | `ConversationStateAccessor`         | `{ setConversation, conversationRef }` — the shared mutable channel for displayed state.                                                                                                                                                                                                                                                                                                 |
| `transport`                    | `ConversationStreamTransport`       | Host-owned completion/stop/watch/reload implementation.                                                                                                                                                                                                                                                                                                                                  |
| `generation`                   | `ConversationGenerationLifecycle`   | `{ startGeneration, completeGeneration }` — host-owned cross-navigation generation ownership.                                                                                                                                                                                                                                                                                            |
| `channel`                      | `ConversationStreamChannel`         | Optional. `{ channelId, ensureConnected, waitForChannel }` for tool-signin delivery.                                                                                                                                                                                                                                                                                                     |
| `overlay`                      | `ConversationStreamOverlayNotifier` | Optional. `{ notifyGenerationStart?, notifyGenerationEnd?, notifyStopGenerating? }`.                                                                                                                                                                                                                                                                                                     |
| `onStopError`                  | `(error: Error) => void`            | Called when the transport's `stopCompletion` rejects, except for a `StopCompletionError` with `status` `404` once the generation has ended locally (see [Stop and the end of a generation](#stop-and-the-end-of-a-generation)).                                                                                                                                                          |
| `generationConflictMessage`    | `string`                            | Optional. Shown on the message bubble when the transport reports a `GenerationConflictError` — the conversation is already generating, typically in another browser tab of the same session. Defaults to `DEFAULT_GENERATION_CONFLICT_MESSAGE`.                                                                                                                                          |
| `generationInterruptedMessage` | `string`                            | Optional. Shown on an assistant message whose generation was lost: a reloaded chat whose stored copy still ends in the empty placeholder while attach finds nothing running. Defaults to `DEFAULT_GENERATION_INTERRUPTED_ERROR_MESSAGE`.                                                                                                                                                 |
| `onStreamError`                | `(error: Error) => void`            | Optional. Receives the original error of every failed or interrupted stream, once. The bubble's `streamErrorMessage` carries the host conflict/persistence warning or a `StreamUpstreamError`'s text; other errors set it to `''` so the host shows its localized fallback, and this callback is where the host can log the raw error.                                                   |
| `batchChunksPerFrame`          | `boolean`                           | Optional, default `false`. Publishes streamed chunks to `setConversation` at most once per animation frame (a 16 ms timer where `requestAnimationFrame` is unavailable). Every chunk still reaches the per-path buffer immediately, and a pending update is flushed before completion, error, stop and a superseding `startStream`, and dropped when the displayed conversation changes. |

`ConversationStreamTransport` has five methods the host implements: `streamCompletion(path, message, model, options, customContent?, generationId?, mode?, messageIndex?, clientChannelId?)`, `stopCompletion({ generationId, path, content? })`, `watchConversation(path, signal)`, `attachToGeneration(path, signal)`, and `getConversation(conversationId, signal?)`. A sixth, optional `saveConversation(path, conversation, options?)` saves a conversation at the bucket-stripped `path` and resolves with the saved copy; the hook uses it only for the recovery save described below. `options.settlesGenerationId` (`ConversationSaveOptions`) is the id of the generation whose rejected save the call recovers: the host sends it with its save so the backend stores the answer over that generation's live placeholder.

**Returns** (`UseConversationStreamResult`): `{ startStream, handleStop, resumeIfAwaitingGeneration, restoreBufferedGeneration, isStreaming, canStopStreaming }`. `restoreBufferedGeneration(conversationId, conversation)` reapplies the full in-memory assistant message accumulated by an active stream when the host reloads that conversation during navigation; this includes text and merged `custom_content.stages` received before and while the conversation was hidden. `resumeIfAwaitingGeneration(conversationId, conversation)` detects a hard-refresh-mid-generation conversation and first attaches to the backend's live replay of it via `transport.attachToGeneration` — showing the assistant message populate progressively — falling back to watching for its terminal resolution via `transport.watchConversation` when attach is unavailable or ends without a terminal event. Once that watch is open, the hook re-reads the conversation once, so a generation that finished just before the subscription settles without waiting for the watch timeout. While the conversation holds a live `foregroundGeneration` marker, the hook also re-reads it when the marker expires (a Stop shortens that expiry), instead of waiting for the watch timeout.

`startStream(conversationId, userContent, messageIndex, model, customContent?, generationId?, mode?, options?)` takes an optional `StartStreamOptions` as its last argument. With `{ resumeOnConflict: true }`, a `GenerationConflictError` means "this turn is already being generated": typically the page was reloaded after a new conversation's first message, before the backend saved that generation's start state. The hook then joins the running generation instead of showing `generationConflictMessage`:

- It re-fetches the conversation on the same schedule as an interrupted stream (below), and waits while the server copy still ends in this turn's user message.
- If the server copy holds this turn's unresolved placeholder, the hook rejoins the generation through the attach/watch flow.
- If the answer is already saved, the hook shows it.
- Otherwise it falls back to the conflict message.

`canStopStreaming` is `false` throughout, because the rejected `generationId` has nothing to stop. Pass the option only for a start that sends no new user text, such as continuing a conversation whose last message is the user's. A message the user just typed must keep reporting the conflict.

```tsx
import { SendCompletionDtoModeEnum } from '@epam/ai-dial-chat-api-client';

startStream(
  conversation.id,
  lastUserMessage.content,
  conversation.messages.length,
  'gpt-4o',
  undefined,
  undefined,
  SendCompletionDtoModeEnum.ContinueLastUser,
  { resumeOnConflict: true },
);
```

When the transport reports a `StreamInterruptedError` — the connection was lost or went silent, as a laptop sleep or phone lock mid-generation causes — the hook does not show an error right away, because the backend-owned generation usually keeps running. The path stays streaming and stoppable, and the partial answer stays on screen, while the hook re-fetches the conversation through `transport.getConversation` (retrying a rejected fetch after 1, 2, 4, 8 and 16 s, or as soon as the browser reports `online`). If the server copy still ends in this turn's unresolved placeholder, the hook rejoins the generation through the same attach/watch flow as `resumeIfAwaitingGeneration`; if the answer is already saved, it shows it; otherwise it settles with `streamErrorMessage: ''`, as for any transport error. `handleStop` keeps working throughout.

**Background generations.** A message whose `backgroundGeneration.status` (from `@epam/ai-dial-chat-shared`) is `BackgroundGenerationStatus.Pending` is still being produced by a server-side background job. `resumeIfAwaitingGeneration` resumes it wherever it sits in the conversation — even with a `responseId` already set or a status message after it — and applies the replayed chunks at that message's position. When a completion stream ends and the reload still shows such a message, the hook resumes through `transport.attachToGeneration` instead of settling. `canStopStreaming` is `true` while a pending background message is being resumed, and `handleStop` sends its stored `backgroundGeneration.generationId` to `transport.stopCompletion`. `handleStop` always passes the answer text shown so far as `content`; the backend saves it as the stopped answer of a background generation, whose text it does not hold, and ignores it otherwise. The hook only reads this message field; it makes no decision about which deployments run in the background.

**Stopping a resumed non-background generation.** A resumed generation that is not a background job has no stored id, so the attach stream supplies one: when the `snapshot` event read from `transport.attachToGeneration` carries a `generationId`, `canStopStreaming` becomes `true` and `handleStop` sends that id to `transport.stopCompletion`, so a refreshed page can stop what it rejoined. The id is taken only for a resume started through `resumeIfAwaitingGeneration`: stream recovery keeps using its local id, and a conflict handover (`resumeOnConflict`) keeps `canStopStreaming` `false`. A local id and a stored background id take precedence over it. The id is dropped when the resume settles or when the attach ends without a terminal event and the watch fallback takes over, where Stop stays unavailable; a `snapshot` without the field keeps Stop hidden. The host passes the attach stream through unchanged and needs no extra wiring.

**A lost generation after a reload.** When a page loads a conversation whose last message is the empty placeholder and `resumeIfAwaitingGeneration` finds nothing producing it (attach is unavailable and the stored copy is still the placeholder after the watch opens), the hook stops treating the chat as generating: `isStreaming` and `canStopStreaming` become `false`, so Regenerate, edit and sending work at once, and the message shows `generationInterruptedMessage` as its `streamErrorMessage`. This is display-only: the hook does not save the conversation. The watch keeps running up to its 5-minute bound, so an answer that is saved meanwhile replaces the message, and a generation the user starts on the path takes over. It does not apply while attach is serving a generation, to a pending background message, or when the page holds a partial answer to keep. Because the stored placeholder is unchanged, a reload runs the same check again. A generation running on another instance cannot be told apart from a lost one, so the text says the response may have been interrupted.

Also exports the standalone `getConversationPath` (strips a conversation id's bucket segment and decodes the rest exactly once; pass an encoded id — a list, route or create id — never one that is already decoded, or a name that literally contains `%2F` changes) and `isAwaitingGenerationResume` (the placeholder-detection predicate the hook is built on, which also returns `true` for a pending background message and for a live `foregroundGeneration` marker — another tab, device or participant generating the answer) for hosts that need the same checks outside the hook.

`generationPersistenceErrorMessage?: string` supplies a host-translated warning
when the server reports a failed terminal save or a terminal reload still
contains the empty assistant placeholder after output was received. It defaults
to `DEFAULT_GENERATION_PERSISTENCE_ERROR_MESSAGE`. Both the initiating stream
and resumed generation keep their received text and custom content, including
stages, with this warning. Successful reloads still use the server's enriched
answer. The buffer belongs to the mounted hook; it does not survive a page reload
or provide durable storage, and the hook does not retry the conversation save.

A rejected terminal read is separate from a save failure. Both initiating and
attached streams retain received output without adding `streamErrorMessage` or
reporting a synthetic persistence error to `onStreamError`. The result exposes
`hasConversationReloadError: boolean`, `isReloadingConversation: boolean`, and
`retryConversationReload: () => Promise<void>` for a host-owned notification.
Retry repeats only the conversation read and reconciliation; it never starts a
completion or saves the conversation. Concurrent retries are deduplicated.
Successful reads clear the notification and apply server enrichment, retain
the existing empty-placeholder warning, or resume pending background work on
the initiating path. A newer generation invalidates the previous failure, and
navigation prevents a late read from replacing another displayed conversation.
`restoreBufferedGeneration` accepts a resolved server answer after a failed
terminal read when the host loads the conversation again, provided the loaded
conversation reaches the buffered turn, has an assistant message at that index,
and is not awaiting generation resume. A stale user-only snapshot restores the
buffered answer and keeps the reload notification. These failure and retry
states are transient and are discarded on unmount.

`createChatStreamApi` recognizes `error.type: "conversation_save_failed"` as
`GenerationPersistenceError`, even after an upstream `[DONE]` frame. A numeric
`error.status` on that chunk (the rejected write's status) is exposed as
`GenerationPersistenceError.status`; it is `undefined` when absent. For an
answer that did not complete, the chunk also carries the terminal markers the
rejected write held — `streamErrorMessage` or `wasStoppedByUser: true` — exposed
as `GenerationPersistenceError.terminalMarker`
(`GenerationPersistenceTerminalMarker`); it is `undefined` for a completed
answer. An in-band upstream error is held until the stream ends, so a
persistence failure that follows it is the one reported. The error class
(including its static `type`), the marker type, and the default message are
exported from `@epam/ai-dial-chat-hooks`. Custom transports can report this
error through `onError`; the hook uses the host's warning rather than raw
upstream error text.

When a stream started by `startStream` reports this error with `status: 401`
and the transport implements `saveConversation`, the backend's terminal save
was refused for its credentials, which can expire during a long generation.
The hook then makes one recovery save instead of showing the warning: it reads
the conversation through `getConversation`, restores the received answer at its
index with the error's `terminalMarker` applied, and saves it once with
`{ settlesGenerationId }` set to the generation's id. A stopped or
failed answer is therefore stored as stopped or failed, not left as a
placeholder that reads as a running generation after a reload. When the read
finds the answer already stored, because the backend's deferred terminal write
landed first, the hook shows the stored copy and saves nothing. The warning is
shown only if that read or save fails, or the stored copy is neither this
turn's placeholder nor an assistant message with the received answer's content.
A generation joined through
`completions/attach` gets the same single recovery save when its attach
`error` event carries `errorType: 'conversation_save_failed'` and `status: 401`
and its `snapshot` carried a `generationId`; the replayed answer is saved with
that id. Any other status, a missing status, a generation joined without a
snapshot id, or a transport without `saveConversation` shows the warning
immediately, as before.

#### applyChunkToMessages / mergeStages

The two chunk-merge primitives `useConversationStream` is built on, for hosts that own their own stream loop and cannot delegate it to the hook. `applyChunkToMessages` applies one SSE chunk to a message list; `mergeStages` merges stage deltas on their own, for hosts that keep a flattened `Stage[]` beside the message instead of inside `Message.custom_content.stages`.

```ts
import {
  applyChunkToMessages,
  mergeStages,
} from '@epam/ai-dial-chat-hooks/conversation';
import type { Message, Stage, StreamChunk } from '@epam/ai-dial-chat-shared';

const onChunk = (
  messages: Message[],
  assistantIndex: number,
  chunk: StreamChunk,
) => {
  /* `null` means the chunk carried nothing actionable — keep the previous state. */
  const next = applyChunkToMessages(messages, assistantIndex, chunk);
  if (next) setMessages(next);
};

const onStageDelta = (accumulated: Stage[], incoming: Stage[]): Stage[] =>
  mergeStages(accumulated, incoming);
```

| Export                 | Signature                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------- |
| `applyChunkToMessages` | `(messages: Message[], messageIndex: number, chunk: StreamChunk) => Message[] \| null` |
| `mergeStages`          | `(existing: Stage[], incoming: Stage[]) => Stage[]`                                    |

`applyChunkToMessages` returns `null` when the chunk carries no actionable data — no text, `form_schema`, attachments, stages, annotations, `state`, or `responseId`. A stage-only chunk with empty `content` is **not** a no-op: it returns an updated list. Both helpers merge stages by `index`, concatenating partial `name` and `content` across chunks, merging stage attachments by their own `index`, and normalizing a first chunk's `name: null` to `''`.

Both are also available from the root entry (`@epam/ai-dial-chat-hooks`).

### useConversationHandlers

Composes send/regenerate/edit/delete/rate/starter-submission orchestration for a displayed conversation on top of the library's own `useAttachmentUpload` and the injected `startStream` (the `useConversationStream` result). Optimistic message-pair insertion, delete confirmation, and rate revert-on-failure mutate the same `ConversationStateAccessor` channel passed to `useConversationStream`, so the two hooks stay in lockstep.

```tsx
import {
  useConversationHandlers,
  useConversationStream,
} from '@epam/ai-dial-chat-hooks';

const ChatPage = ({
  conversationsApi,
  filesApi,
  rateApi,
}: {
  conversationsApi: Pick<
    ConversationsApi,
    'saveConversation' | 'deleteConversation'
  >;
  filesApi: Pick<FilesApi, 'uploadFile'>;
  rateApi: Pick<RateApi, 'rateMessage'>;
}) => {
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const conversationRef = useRef<Conversation | null>(conversation);
  const state = { setConversation, conversationRef };

  const { startStream, isStreaming } = useConversationStream({
    conversationId: conversation?.id,
    state,
    transport,
    generation,
  });

  const { handleSend, handleRateMessage } = useConversationHandlers({
    conversation,
    conversationId: conversation?.id,
    bucket: 'my-bucket',
    isStreaming,
    startStream,
    state,
    filesApi,
    conversationsApi,
    rateApi,
    resolveModelId: () => conversation?.model.id ?? '',
    onConversationDeleted: () => navigate('/'),
  });

  return <button onClick={() => handleSend('Hi', [])}>Send</button>;
};
```

#### API

**Parameters** (`UseConversationHandlersParams`):

| Name                     | Type                                                                 | Description                                                                                  |
| ------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `conversation`           | `Conversation \| null`                                               | The currently displayed conversation.                                                        |
| `conversationId`         | `string \| undefined`                                                | The currently displayed conversation's id.                                                   |
| `bucket`                 | `string \| undefined`                                                | Passed through to the internal `useAttachmentUpload`.                                        |
| `isStreaming`            | `boolean`                                                            | The `isStreaming` value returned by `useConversationStream` — gates regenerate/delete/edit.  |
| `startStream`            | `ConversationStreamStarter`                                          | The `startStream` function returned by `useConversationStream`.                              |
| `state`                  | `ConversationStateAccessor`                                          | `{ setConversation, conversationRef }` — the same channel passed to `useConversationStream`. |
| `filesApi`               | `Pick<FilesApi, 'uploadFile'>`                                       | Already-configured generated-client instance used to upload attachments.                     |
| `conversationsApi`       | `Pick<ConversationsApi, 'saveConversation' \| 'deleteConversation'>` | Already-configured generated-client instance used to save/delete the conversation.           |
| `rateApi`                | `Pick<RateApi, 'rateMessage'>`                                       | Already-configured generated-client instance used to rate a message.                         |
| `resolveModelId`         | `() => string`                                                       | Resolves the model id to send with the next completion. Re-evaluated on every call.          |
| `onConversationDeleted`  | `() => void`                                                         | Optional. Called when deleting the last message also deletes the whole conversation.         |
| `showNetworkError`       | `(filenames: string[]) => void`                                      | Optional. Called with batched filenames after a burst of network-error upload failures.      |
| `toolConfigurationValue` | `Record<string, boolean>`                                            | Optional. Tool toggle configuration values merged into every outgoing completion request.    |

**Returns** (`UseConversationHandlersResult`): `{ handleSend, handleUploadAttachment, handleRegenerateMessage, handleDeleteMessage, handleConfirmDelete, handleRateMessage, handleButtonSelect, handleConfirmStarter, handleStartEdit, handleCancelEdit, handleEditMessage, editingMessageIndexes, pendingDeleteIndex, setPendingDeleteIndex, pendingStarterContext, setPendingStarterContext }`.

`handleRegenerateMessage`, `handleRateMessage`, `handleButtonSelect`, `handleConfirmStarter` and `handleEditMessage` read the conversation from `state.conversationRef` when called, so they keep their identity while `conversation` changes (for example on every stream chunk). Pass them straight to memoized message rows — a row re-renders only when its own props change — and keep `state.conversationRef` assigned on every conversation write, as `useConversationStream` and these handlers already do.

`onConversationDeleted` is invoked from the handler body, never from inside a
state updater, so a host may update its own state from it — for example dropping
the deleted conversation from a list it renders.

`handleSend` accepts an optional third `skills` argument (`RequestSkill[]` from
`@epam/ai-dial-chat-shared`) merged into the outgoing message's
`custom_content.skills` — the field is omitted when the array is empty or
absent. `handleEditMessage` accepts an optional fifth `skills` argument:
`undefined` preserves the message's original skills untouched (e.g. an edit
made while the host's feature flag is off), while an array — including an empty
one — is the skill state the edit resolved and replaces them (empty means the
user removed the skill). A skills-only change counts as a change: it re-runs
the generation even when the text and attachments are untouched.

Also exports the standalone `attachmentsToDtos`/`attachmentToDto`, `createMessagePair`, `hasActiveToolConfig`/`isMessageChanged`/`isAnswerIncomplete`/`shouldRerunGenerationOnEdit`, and `getStarterConversationText`/`getStarterDisplayText`/`getStarterSubmitText` (the pure functions the hook is built on) for hosts that need the same logic outside the hook.

The three starter-text helpers share one precedence rule: a starter's own
`dial:widgetOptions.populateText` always wins, and the schema property's shared
`description` is only a fallback for a starter that carries no text of its own —
otherwise every button in a described group would produce the same message.
`getStarterSubmitText` additionally returns `''` for a submit button whose
`populateText` is explicitly `null` ("submit no text"), and
`getStarterDisplayText` falls back to `starter.title` in that case so the user's
message bubble still shows the button label.

```ts
import {
  getStarterDisplayText,
  getStarterSubmitText,
} from '@epam/ai-dial-chat-hooks';

const starter = {
  const: 0,
  title: 'How does feature X work?',
  'dial:widgetOptions': {
    populateText:
      'How does feature X work, and what are its configuration options?',
    submit: true,
    confirmationMessage: null,
  },
};

// Both ignore the group description and use the starter's own populateText.
getStarterSubmitText(starter, 'Follow-Up Questions');
getStarterDisplayText(starter, 'Follow-Up Questions');
```

### useAttachmentValidation

Validates an attachment's content type against a resolved list of allowed MIME types, debouncing a burst of rejected files into a single structured `onValidationError` report instead of firing one per file. Reports rejections through a library-owned reason and interpolation-ready facts — never translated text — so the host maps them to its own copy and notification UI.

```tsx
import {
  AttachmentValidationErrorReason,
  useAttachmentValidation,
} from '@epam/ai-dial-chat-hooks';

const Composer = ({ allowedMimeTypes }: { allowedMimeTypes: string[] }) => {
  const { isAttachmentsAllowed, fileAccept, validateAttachment } =
    useAttachmentValidation({
      allowedMimeTypes,
      onValidationError: ({ reason, formats }) => {
        const noTypesAllowed =
          reason === AttachmentValidationErrorReason.NoTypesAllowed;
        showToast(
          noTypesAllowed
            ? 'Attachments are not allowed'
            : `Unsupported file type. Allowed: ${formats}`,
        );
      },
    });

  return (
    <input type="file" accept={fileAccept} disabled={!isAttachmentsAllowed} />
  );
};
```

#### API

**Parameters** (`UseAttachmentValidationParams`):

| Name                | Type                                              | Description                                                               |
| ------------------- | ------------------------------------------------- | ------------------------------------------------------------------------- |
| `allowedMimeTypes`  | `string[]`                                        | Resolved MIME types currently allowed for attachments.                    |
| `maxFileSizeBytes`  | `number`                                          | Maximum attachment file size, in bytes. Omit to leave size unrestricted.  |
| `onValidationError` | `(event: AttachmentValidationErrorEvent) => void` | Called at most once per debounce window when a rejected file is reported. |
| `debounceMs`        | `number`                                          | Debounce window before firing `onValidationError`. Defaults to `100`.     |

`AttachmentValidationErrorEvent` is `{ reason: AttachmentValidationErrorReason; allowedMimeTypes?: string[]; formats?: string; maxFileSizeBytes?: number }`, where `reason` is `NoTypesAllowed`, `UnsupportedType`, or `FileTooLarge`. `allowedMimeTypes` is present for `NoTypesAllowed`/`UnsupportedType`; `formats` (present only for `UnsupportedType`) is an already-formatted, non-translated extension list (e.g. `".png, .jpg"`); `maxFileSizeBytes` (echoing the caller-supplied limit) is present only for `FileTooLarge`. A file that is both an unsupported type and oversized is reported only as `UnsupportedType` — the MIME-type check runs first and short-circuits the size check.

**Returns** (`UseAttachmentValidationResult`): `{ inputAttachmentTypes: string[], isAttachmentsAllowed: boolean, validateAttachment: (attachment: Attachment) => AttachmentErrorReason | undefined, fileAccept: string | undefined }`.

### buildAttachConstraintDescription / areAllMimeTypesAllowed

`buildAttachConstraintDescription(constraints, labels)` returns the attach dialog's limits as text: the size and type limits as one sentence (`maxSizeWithTypes`, `maxSizeOnly`, or the type label alone), then `upToFiles`, joined with `. ` and ending in `.` — or `null` when nothing is limited. The type label is `allowedTypesLabel` when given, `labels.allTypes` when `allowedTypes` holds `*` or `*/*`, otherwise the extension labels of `allowedTypes`. `areAllMimeTypesAllowed(types)` is that wildcard check. `AttachConstraints` and `AttachConstraintLabels` are exported. Available from the root and `./attachments`.

```ts
import { buildAttachConstraintDescription } from '@epam/ai-dial-chat-hooks/attachments';

const description = buildAttachConstraintDescription(
  { allowedTypes, maxFileSize, maxCount },
  {
    allTypes: t('allTypes'),
    maxSizeWithTypes: (maxSize, types) => t('maxSizeTypes', { maxSize, types }),
    maxSizeOnly: (maxSize) => t('maxSize', { maxSize }),
    upToFiles: (count) => t('upToFiles', { count }),
  },
);
```

### useConversationAnnotationPool

Groups the html-tag citation annotations a conversation persisted in `customViewState.annotations` by citation id, through `useHtmlTagAnnotationGroups` from `@epam/ai-dial-quotations`. Malformed or absent annotations yield the shared empty result, so a host can pass any conversation, `null` or `undefined`. Available from the root and `./conversation-sources`.

```ts
import { useConversationAnnotationPool } from '@epam/ai-dial-chat-hooks/conversation-sources';

const fallbackCitationGroups = useConversationAnnotationPool(conversation);
```

### useConversationSources

Derives, via a pure `useMemo` computation, a deduplicated list of a conversation's uploaded/generated attachments and its quotation sources from a message list.

```tsx
import { useConversationSources } from '@epam/ai-dial-chat-hooks';

const SourcesPanel = ({ messages }: { messages: Message[] }) => {
  const { uploaded, generated, sources } = useConversationSources(messages, {
    resolvePreviewUrl: (dto) => resolveMyIconUrl(dto.url),
    resolvePlayUrl: (dto) => dto.url && resolveMyFileDownloadUrl(dto.url),
  });
  return <div>{/* render uploaded/generated/sources */}</div>;
};
```

#### API

**Parameters**: `useConversationSources(messages: Message[], resolvers?: AttachmentDisplayResolvers)` — `resolvers` (from `@epam/ai-dial-chat-shared`) resolves preview/play URLs for attachments; omit it to use the attachment's own `url`.

**Returns** (`UseConversationSourcesResult`): `{ uploaded: DisplayAttachment[], generated: DisplayAttachment[], sources: QuotationSource[] }`.

`sources` gets one entry per distinct URL. A reference-only attachment keeps its `reference_url` as is. For a citation annotation on a `.pdf` file, the hook appends the cited page from its `pdf_bbox`/`pdf_region` selector (`files/bucket/doc.pdf#page=12`). This applies only when the URL has no fragment yet. As a result, each cited page of a document is a separate source, and two citations of the same page collapse into one.

### prepareStageCitations

Returns a message's stages with the citation markup in each stage's `content` prepared for rendering: hidden while the message streams, unsupported shapes escaped once it has finished. Stages without `<cit` markup — and the array itself when none has any — are returned by reference, so memoized stage rows do not re-render. Available from the root and `./conversation-sources`.

```ts
import { prepareStageCitations } from '@epam/ai-dial-chat-hooks/conversation-sources';

const renderedStages = prepareStageCitations(stages, isStreaming);
```

### useChatSettingsFormConfig

Assembles the config object a chat-settings popover/modal consumes: feature flags derived from deployment features, the current `responseFormat`/`systemPrompt`/`temperature` values, the save handler, and the form labels. Works in two modes — `'local'` (an in-flight composer that holds values in state) and `'conversation'` (a persisted `Conversation` patched on save). Headless: the host supplies translated labels via `labels` and a save toast via `onSaved`.

```tsx
import {
  type ChatSettingsFormLabels,
  useChatSettingsFormConfig,
} from '@epam/ai-dial-chat-hooks';

const labels: ChatSettingsFormLabels = {
  settings: 'Chat settings',
  savedNotification: 'Chat settings have been saved',
  responseFormatLabel: 'Response format',
  responseFormatHint: 'Applies to new and existing messages',
  responseFormatMarkdown: 'Markdown',
  responseFormatPlainText: 'Plain text',
  systemPromptLabel: 'System prompt',
  systemPromptTooltip: 'Enter a prompt',
  temperatureLabel: 'Temperature',
  temperaturePrecise: 'Precise',
  temperatureNeutral: 'Neutral',
  temperatureCreative: 'Creative',
  temperatureHint:
    'Higher values like 0.8 will make the output more random, while lower values like 0.2 will make it more focused and deterministic.',
  saveLabel: 'Apply changes',
  saveDisabledTooltip: 'Please select a response format',
};

const ComposerSettings = ({
  values,
  onValuesChange,
  deploymentFeatures,
  isQuickApp,
}: {
  values: {
    responseFormat: ResponseFormat;
    systemPrompt: string;
    temperature: number;
  };
  onValuesChange: (v: typeof values) => void;
  deploymentFeatures?: DeploymentFeatures;
  isQuickApp?: boolean;
}) => {
  const chatSettings = useChatSettingsFormConfig({
    mode: 'local',
    values,
    onValuesChange,
    deploymentFeatures,
    isQuickApp,
    labels,
    onSaved: () => showToast(labels.savedNotification),
  });

  return <ChatSettingsModal {...chatSettings} />;
};
```

#### API

**Parameters**: `useChatSettingsFormConfig(params)` where `params` is a discriminated union:

| Mode             | Shape                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- |
| `'local'`        | `{ mode: 'local'; values; onValuesChange; deploymentFeatures?; isQuickApp?; labels?; onSaved? }`                    |
| `'conversation'` | `{ mode: 'conversation'; conversation; onConversationChange; deploymentFeatures?; isQuickApp?; labels?; onSaved? }` |

`labels` (`Partial<ChatSettingsFormLabels>`) overrides English fallbacks for every visible string; `onSaved` is called after a successful save so the host can surface its own toast. `isQuickApp` forces the temperature field off regardless of `deploymentFeatures`.

**Returns** (`UseChatSettingsFormConfigResult`): `{ features, responseFormat, systemPrompt, temperature, onSave, menuItemLabel, title, responseFormatLabel, responseFormatHint, responseFormatMarkdownLabel, responseFormatPlainTextLabel, systemPromptLabel, systemPromptTooltip, temperatureLabel, temperatureLabels, temperatureHint, saveLabel, saveDisabledTooltip }` — spread directly into `ChatSettingsModal` / `ChatSettingsBottomSheet` from `@epam/ai-dial-conversation-input`.

### DEFAULT_CHAT_SETTINGS

The `Required<ChatSettingsValues>` a conversation starts with before the user changes anything: `ResponseFormat.Markdown`, an empty system prompt and temperature `0.5`. Available from the root and `./conversation`.

```ts
import { DEFAULT_CHAT_SETTINGS } from '@epam/ai-dial-chat-hooks';

const [settings, setSettings] = useState(DEFAULT_CHAT_SETTINGS);
```

### useAttachmentAction

Default click behavior for an attachment tile: downloads DIAL-hosted and inline (`data`) files, and for reference-only attachments (RAG/search-grounding chunks), opens a PDF in the canvas scrolled to its referenced page when present, otherwise opens/downloads the reference as-is.

```tsx
import { useAttachmentAction } from '@epam/ai-dial-chat-hooks';

const AttachmentTile = ({ attachment }: { attachment: DisplayAttachment }) => {
  const { handleAttachmentClick } = useAttachmentAction({
    resolveDownloadUrl: (fileId) => myResolveFileDownloadUrl(fileId),
  });
  return (
    <button onClick={() => handleAttachmentClick(attachment)}>
      {attachment.name}
    </button>
  );
};
```

#### API

**Parameters** (`UseAttachmentActionParams`): `{ resolveDownloadUrl: (fileId: string) => string | undefined }` — resolves a DIAL Core file id (`files/{bucket}/{path}`) or project file id (`projects/{bucket}/{path}/files/{filePath}`) to a downloadable URL; this is host-owned since it encodes the app's own file-download endpoints. Returning `undefined` means no download is offered for that id.

**Returns** (`UseAttachmentActionResult`): `{ handleAttachmentClick: (attachment: DisplayAttachment) => void }`.

Also exports `isDialFileId`, `isDownloadableAttachment`, and `downloadAttachment` (the standalone functions the hook is built on) for callers that need the download decision outside the click handler. A DIAL folder attachment (`url` ending with `/`) is not downloadable: `isDownloadableAttachment` returns `false` and `downloadAttachment` does nothing for it. A project file attachment (`isDialProjectFileId`) is downloadable: `downloadAttachment` passes its id to `resolveDownloadUrl` and returns `false` when the host resolves it to `undefined`. A blocked attachment returned by the shared mapper has no source fields. As a result, `isDownloadableAttachment` returns `false`, `downloadAttachment` returns `false` and `handleAttachmentClick` returns without a download, canvas or new tab.

### usePromptsState

Fetches a user's personal, shared-with-me, and organisation prompts in a single call on mount and on explicit refetch. The hook owns the request lifecycle (in-flight state, unmount cancellation, error state); the host supplies the fetch function so the hook never imports or constructs an API client.

```tsx
import { usePromptsState } from '@epam/ai-dial-chat-hooks';

const PromptCatalog = ({
  listPrompts,
}: {
  listPrompts: () => Promise<PromptListResponseDto>;
}) => {
  const {
    prompts,
    folders,
    sharedWithMe,
    publicPrompts,
    publicFolders,
    isLoading,
    error,
    refetch,
  } = usePromptsState({ listPrompts });

  if (isLoading) return <Spinner />;
  return (
    <ul>
      {prompts.map((p) => (
        <li key={p.id}>{p.name}</li>
      ))}
    </ul>
  );
};
```

#### API

**Parameters** (`UsePromptsStateParams`):

| Name          | Type                                   | Description                                                                            |
| ------------- | -------------------------------------- | -------------------------------------------------------------------------------------- |
| `listPrompts` | `() => Promise<PromptListResponseDto>` | Host-configured fetch function — the hook never constructs or imports a client itself. |

**Returns** (`UsePromptsStateResult`):

| Name                   | Type                        | Description                                                          |
| ---------------------- | --------------------------- | -------------------------------------------------------------------- |
| `prompts`              | `PromptResponseDto[]`       | The caller's own prompts.                                            |
| `folders`              | `PromptFolderResponseDto[]` | Folders in the caller's own namespace.                               |
| `sharedWithMe`         | `PromptResponseDto[]`       | Prompts other users have shared with the caller.                     |
| `publicPrompts`        | `PromptResponseDto[]`       | Organisation-wide (public) prompts; absent if the API omits them.    |
| `publicFolders`        | `PromptFolderResponseDto[]` | Folders in the organisation namespace; absent if the API omits them. |
| `isLoading`            | `boolean`                   | `true` while the initial fetch is in flight.                         |
| `error`                | `unknown`                   | Rejection reason of the most recent failed listing, or `null`.       |
| `refetch`              | `() => Promise<void>`       | Re-reads all namespaces and replaces the current state.              |
| `refetchPublicPrompts` | `() => Promise<void>`       | Backward-compat alias for `refetch`.                                 |

### useFavoriteEntitiesState

Loads the IDs of installed (favorited) deployments, toolsets, prompts, and skills from a single `loadFavorites` call; exposes an optimistic `toggleFavorite` that updates the local set immediately and rolls back to the pre-toggle state if the write fails.

```tsx
import {
  FavoriteEntityType,
  useFavoriteEntitiesState,
} from '@epam/ai-dial-chat-hooks';

const CatalogCard = ({
  loadFavorites,
  updateFavorite,
}: {
  loadFavorites: () => Promise<FavoritesPayload>;
  updateFavorite: (
    id: string,
    isFavorite: boolean,
    entityType: FavoriteEntityType,
  ) => Promise<void>;
}) => {
  const { favoriteIds, isLoading, toggleFavorite } = useFavoriteEntitiesState({
    loadFavorites,
    updateFavorite,
  });

  return (
    <button
      onClick={() => toggleFavorite('gpt-4o', !favoriteIds.has('gpt-4o'))}
    >
      {favoriteIds.has('gpt-4o') ? 'Unfavorite' : 'Favorite'}
    </button>
  );
};
```

#### API

**`FavoriteEntityType`** (enum):

| Member       | Value          |
| ------------ | -------------- |
| `Deployment` | `'deployment'` |
| `Toolset`    | `'toolset'`    |
| `Prompt`     | `'prompt'`     |
| `Skill`      | `'skill'`      |

**`FavoritesPayload`**: `{ deployments: string[]; toolsets: string[]; prompts: string[]; skills: string[] }`.

**Parameters** (`UseFavoriteEntitiesStateParams`):

| Name             | Type                                                                                 | Description                                                                        |
| ---------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `loadFavorites`  | `() => Promise<FavoritesPayload>`                                                    | Host-configured fetch function — the hook never constructs a client itself.        |
| `updateFavorite` | `(id: string, isFavorite: boolean, entityType: FavoriteEntityType) => Promise<void>` | Persists a single toggle; the hook calls this after updating the optimistic state. |

**Returns** (`UseFavoriteEntitiesStateResult`):

| Name                | Type                                                                                  | Description                                                                                                                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `favoriteIds`       | `ReadonlySet<string>`                                                                 | Current set of favorited IDs across all entity types.                                                                                                                                                                                                             |
| `favoriteIdsByType` | `Readonly<Record<FavoriteEntityType, ReadonlySet<string>>>`                           | The favorited IDs of each entity type, e.g. to count only the favorites a single-type picker can show.                                                                                                                                                            |
| `isLoading`         | `boolean`                                                                             | `true` while the initial load is in flight.                                                                                                                                                                                                                       |
| `toggleFavorite`    | `(id: string, isFavorite: boolean, entityType?: FavoriteEntityType) => Promise<void>` | Optimistically updates `favoriteIds` and `favoriteIdsByType`, calls `updateFavorite`, and rolls back on rejection. An added ID goes into its `entityType` category; a removed ID leaves every category. `entityType` defaults to `FavoriteEntityType.Deployment`. |

### resolveFavoriteEntityType

Returns the `FavoriteEntityType` — the user-config section — a catalog item's favorite state is stored in: `Toolset`, `Prompt` and `Skill` items map to their own section, and every other type, or an unknown one, to `Deployment`. Available from the root and `./catalog`.

```ts
import { resolveFavoriteEntityType } from '@epam/ai-dial-chat-hooks/catalog';

await updateFavorite(item.id, isFavorite, resolveFavoriteEntityType(item.type));
```

### hasFavoritesOfTypes

Whether `favoriteIdsByType` (from `useFavoriteEntitiesState`) holds a favorite in a user-config section one of the given catalog types is stored in, e.g. whether a prompt-only picker has favorites to show. Models and agents share the deployments section, so it counts for either. Available from the root and `./catalog`.

```ts
import { hasFavoritesOfTypes } from '@epam/ai-dial-chat-hooks/catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

const hasPromptFavorites = hasFavoritesOfTypes(favoriteIdsByType, [
  CatalogEntityType.Prompt,
]);
```

### resolveCatalogSortKey / parseCatalogFilterTopics / resolveCatalogActiveTab

Validate catalog view preferences a host read back from its own storage, which may be stale or malformed. `resolveCatalogSortKey(stored)` keeps a known `CatalogSortKey` and otherwise returns `CatalogSortKey.RecentlyUpdated`. `parseCatalogFilterTopics(stored)` returns the string entries of a stored array as a `Set`, and an empty set for anything else. `resolveCatalogActiveTab(stored, availableTabIds)` keeps a stored tab that is still available and otherwise returns the first available tab id (`undefined` when there is none). The functions never read or write storage. Available from the root and `./catalog`.

```ts
import {
  parseCatalogFilterTopics,
  resolveCatalogActiveTab,
  resolveCatalogSortKey,
} from '@epam/ai-dial-chat-hooks/catalog';

const sortKey = resolveCatalogSortKey(storedSortKey);
const filterTopics = parseCatalogFilterTopics(storedFilterTopics);
const activeTab = resolveCatalogActiveTab(storedActiveTab, availableTabIds);
```

### canEditShareAccess

`canEditShareAccess(type)` is `true` for the catalog entity types whose share link may grant edit access — Agent, Prompt, Skill and Toolset — and `false` for Model, which is only ever shared view-only. Available from the root and `./catalog`.

```tsx
import { canEditShareAccess } from '@epam/ai-dial-chat-hooks/catalog';

<SharePopoverContainer
  itemId={item.id}
  canEditAccess={canEditShareAccess(item.type)}
/>;
```

### canRepairToolset

`canRepairToolset(access)` is `true` when the current user may re-register a toolset's dynamically registered OAuth client: the toolset authenticates with OAuth, `isDynamicallyRegistered` is `true`, and the user is an administrator of a public toolset, an editor of a public toolset (`canEditPublic`, such as a writing role in its org unit) while it is not signed in at the global level, the owner of a toolset that is signed out at every level, or a user the toolset is shared with for writing. `mapToolsetToCatalogItem` and `mapToolsetCredentials` (given `ownership`) store the answer as `credentials.isRepairable`, which drives the catalog's "Repair" entry. Available from the root and `./catalog`.

```ts
import { ToolsetAuthenticationType } from '@epam/ai-dial-catalog';
import {
  canRepairToolset,
  type ToolsetRepairAccess,
} from '@epam/ai-dial-chat-hooks/catalog';

const access: ToolsetRepairAccess = {
  authenticationType: ToolsetAuthenticationType.OAuth,
  isDynamicallyRegistered: true,
  isAdmin: false,
  isPublic: false,
  canEditPublic: false,
  isMy: true,
  hasSharedWriteAccess: false,
  isSignedIn: false,
  isGlobalSignedIn: false,
};

canRepairToolset(access); // true
```

### findSkillByUrl

Finds the listed skill a `skills/{bucket}/{path}` resource URL names, across the personal, shared and organisation listings (`SkillListingPools` — the shape `useSkillsState` returns). Both sides are compared per-segment normalized, so a URL that arrives decoded, e.g. from a query string, still matches the percent-encoded `url` DIAL Core lists. Available from the root and `./skills-state`.

```ts
import { findSkillByUrl } from '@epam/ai-dial-chat-hooks/skills-state';

const skill = findSkillByUrl(
  { skills, sharedWithMe, publicSkills },
  'skills/bucket/My skill',
);
```

### useSkillsState

Fetches a user's personal, shared-with-me, and organisation skills from a single listing call, with an `enabled`/`ready` guard to defer the fetch until both the feature flag and user-auth state are settled. Also exposes `mergeSharedSkill` to splice an invitation-accepted skill into the shared list without a full refetch.

```tsx
import { useSkillsState } from '@epam/ai-dial-chat-hooks';

const SkillCatalog = ({
  listSkills,
  isEnabled,
  isReady,
}: {
  listSkills: () => Promise<SkillCatalogListResponseDto>;
  isEnabled: boolean;
  isReady: boolean;
}) => {
  const {
    skills,
    publicSkills,
    sharedWithMe,
    isLoading,
    error,
    refetch,
    mergeSharedSkill,
  } = useSkillsState({ listSkills, enabled: isEnabled, ready: isReady });

  if (!isEnabled) return null;
  if (isLoading) return <Spinner />;
  return (
    <ul>
      {skills.map((s) => (
        <li key={s.url}>{s.name}</li>
      ))}
    </ul>
  );
};
```

#### API

**Parameters** (`UseSkillsStateParams`):

| Name         | Type                                         | Description                                                                           |
| ------------ | -------------------------------------------- | ------------------------------------------------------------------------------------- |
| `listSkills` | `() => Promise<SkillCatalogListResponseDto>` | Host-configured fetch function — the hook never constructs a client itself.           |
| `enabled`    | `boolean`                                    | When `false`, clears all arrays and resolves `isLoading` to `false` without fetching. |
| `ready`      | `boolean`                                    | When `false`, defers the fetch and keeps `isLoading: true` until it becomes `true`.   |

**Returns** (`UseSkillsStateResult`):

| Name               | Type                                   | Description                                                                |
| ------------------ | -------------------------------------- | -------------------------------------------------------------------------- |
| `skills`           | `SkillMetadataItemDto[]`               | The caller's own skills.                                                   |
| `publicSkills`     | `SkillMetadataItemDto[]`               | Organisation-wide skills.                                                  |
| `sharedWithMe`     | `SkillMetadataItemDto[]`               | Skills other users have shared with the caller.                            |
| `isLoading`        | `boolean`                              | `true` while the initial fetch is in flight or deferred by `ready: false`. |
| `error`            | `unknown`                              | Rejection reason of the most recent failed listing, or `null`.             |
| `refetch`          | `() => Promise<void>`                  | Re-reads all namespaces and replaces the current state.                    |
| `mergeSharedSkill` | `(item: SkillMetadataItemDto) => void` | Upserts a skill into `sharedWithMe` by `url`, appending it if not present. |

### useVersionHistory

Builds the Versions history rows of the Save and Publish panels. It selects the caller's own items of an already-loaded deployments or toolsets listing that share the edited resource's `versionGroupId`, leaves the edited version itself out, sorts the others by `updatedAt` (newest first), formats the folder (`rootLabel` plus the folder segments of the id), date and author line through the host `formatters`, and loads the publication statuses in the background through the supplied `client.getCatalogVersionStatuses` while `isEnabled` is `true`. The rows render at once; a failed request keeps them and sets `hasError`, and `onRetry` reloads. A resource that is not the user's own (no row with `isMy === true`), an id missing from the listing, a listing still loading, or a resource with no other saved version returns no rows, `hasVersions: false`, and requests nothing: the host should then render no section. Closing the panel (`isEnabled: false`) clears the loaded statuses and any error, so reopening shows the loading state again. The hook builds no client and no path: the host passes `publishApiClient` from its `createPublishApiClient` and the translated `formatters`.

```tsx
import { useVersionHistory } from '@epam/ai-dial-chat-hooks';

const { rows, isLoading, hasError, onRetry } = useVersionHistory({
  items: toolsets,
  resourceId: toolset.id,
  entityType: 'toolset',
  isEnabled: isPanelOpen,
  client: publishApiClient,
  formatters,
});

<PublishPanel
  {...props}
  versionHistory={{ rows, isLoading, hasError, onRetry }}
/>;
```

`formatters` is `{ rootLabel, formatDate, formatPublishedBy, formatOwner }` (`VersionHistoryFormatters`) and should be referentially stable. The pure `selectOtherVersions` and `buildVersionHistoryRows` it uses are exported too.

### useVersionHistorySection / isVersionedCatalogEntityType

`useVersionHistorySection` wraps `useVersionHistory` for a host that holds both listings. It takes `resourceId`, `resourceType` (a `CatalogEntityType`), `isEnabled`, the `applications` and `toolsets` listing items, the `client`, the translated `labels` and the `formatters`, picks the listing by type, and returns ready `VersionHistorySectionProps` (`rows`, `isLoading`, `hasError`, `onRetry`, `labels`), or `undefined` for an unversioned type, an empty `resourceId`, and while the listing holds no other version the user owns. `isVersionedCatalogEntityType(type)` is `true` for applications (`CatalogEntityType.Agent`) and toolsets.

```tsx
import { useVersionHistorySection } from '@epam/ai-dial-chat-hooks';

const versionHistory = useVersionHistorySection({
  resourceId: item.id,
  resourceType: item.type,
  isEnabled: isPublishOpen,
  applications: deployments,
  toolsets,
  client: publishApiClient,
  labels,
  formatters,
});

<PublishPanel {...props} versionHistory={versionHistory} />;
```

## Usage Utilities

Available from both `@epam/ai-dial-chat-hooks` and `@epam/ai-dial-chat-hooks/usage`.
These adapters use display enums from `@epam/ai-dial-usage-dashboard` at runtime.
It is an optional peer in the package manifest, but must be installed when loading
either entry point; optional means hosts using other feature subpaths can omit it.
The root retains its broader feature-peer requirements listed above.

Four pure functions turning `useUsageData`'s already-fetched `UserLimitStatsResponseDto` (and, for `mapBudgetsToDashboard`, the `budgets` of `GET /user/budgets`) into the normalized display models `@epam/ai-dial-usage-dashboard`'s `UsageLimitCardGroup`, `SpendingBudgetsSection` and `ModelLimitsSection` render. This is the narrow, explicitly justified DIAL-Core-response-adapter exception recorded in AGENTS.md §Library isolation: the adaptation is driven entirely by the generated response's own shape (the unlimited sentinel, status thresholds, field names), fully characterized by an existing test suite, and consumed identically by every DIAL-Core-backed chat application this library serves. Every user-visible string is produced by a caller-supplied `t` function matching i18next's `TFunction` signature, and every host-specific concern (icon-URL construction, locale resolution, date/time formatting) arrives as a caller-supplied callback — none of the four functions imports `react-i18next`, an app context, or `Intl`.

### BREAKING — usage budgets read from `/user/budgets`

The budgets of the Usage page now come from `GET /user/budgets` (`UserBudgetsResponseDto`), not from the `budgets` array of `GET /user/usage`, which DIAL Core removes (epam/ai-dial-core#2523). Three public signatures change. No compatibility wrapper is kept: a wrapper that still read `usage.budgets` would keep the dependency DIAL Core is removing.

| Export                                                 | Before                                                                                       | After                                                                                                                                                         |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mapBudgetsToDashboard`                                | `(usage: Pick<UserLimitStatsResponseDto, 'budgets' \| 'costObject'>, t, formatResetTime, …)` | `(source: { budgets: UserBudgetDto[]; costObject?: string } \| undefined, t, formatResetTime, resolveModelName)`                                              |
| `hasConfiguredCostLimits`                              | `(usage)`; also read `usage.budgets`                                                         | `(usage, budgets: UserBudgetDto[] \| undefined)`; reads `budgets`, never `usage.budgets`, and an unmigrated `hasConfiguredCostLimits(usage)` fails to compile |
| `SpendingLimitsEvidence` / `resolveSpendingLimitsMode` | `{ costObject?, budgets? }`; `configured` needed a `budgets` array and a `costObject`        | `{ costObject?: string }`; `configured` needs only a non-blank `costObject`                                                                                   |

`resolveChargedCostObject(budgetsCostObject, usageCostObject)` is new: it returns the first non-blank of the two, so a host can prefer the `costObject` of the budgets response and fall back to the usage response of a DIAL Core that does not send it yet.

```tsx
// Before
const mode = resolveSpendingLimitsMode(configured, usage);
const budgets = mapBudgetsToDashboard(
  usage,
  t,
  formatResetTime,
  resolveModelName,
);

// After: pass the `getUserBudgets` body and the resolved cost object
const costObject = resolveChargedCostObject(
  budgetsResponse?.costObject,
  usage?.costObject,
);
const mode = resolveSpendingLimitsMode(configured, { costObject });
const budgets = mapBudgetsToDashboard(
  { budgets: budgetsResponse?.budgets ?? [], costObject },
  t,
  formatResetTime,
  resolveModelName,
);
```

A slice of a budget that has `slices` is now its own item, keyed by the budget id and the slice value, and coverage comes from the `packages` of a budget, not from `object`. Migration: type the budgets as `UserBudgetDto[]`, pass them in, and stop reading `usage.budgets`.

### mapUsageDataToDashboard

Maps a `UserLimitStatsResponseDto` into the `cards` array for `UsageLimitCardGroup`, in Today / This week / This month order. A period is omitted when the response carries no usable stat for it.

Requires a host-owned `formatResetTime(resetsAt)` callback, so that all `Date`/`Intl` work stays at the application edge. It receives each period's raw `resetsAt` and returns a `ResetTimeDisplay`, or `undefined` when the value is absent, unparseable, or `Intl` is unavailable — in which case the card carries no reset fields.

```tsx
import {
  mapUsageDataToDashboard,
  USAGE_DATA_I18N_KEYS,
} from '@epam/ai-dial-chat-hooks/usage';
import { UsageLimitCardGroup } from '@epam/ai-dial-usage-dashboard';

// In your component:
const formatResetTime = useCallback(
  (resetsAt: string | undefined) =>
    formatMyResetTime(resetsAt, activeLocale, t),
  [activeLocale, t],
);

const cards = mapUsageDataToDashboard(usage, t, formatResetTime);
// <UsageLimitCardGroup cards={cards} labels={labels} />
```

Keep `formatResetTime` referentially stable (for example with `useCallback`) — it is a dependency of the `useMemo` the function usually sits behind, so an unstable identity recomputes on every render.

#### API

**Parameters**:

| Name              | Type                                     | Description                                                                |
| ----------------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| `usage`           | `UserLimitStatsResponseDto \| undefined` | The already-fetched usage response, or `undefined` before it resolves.     |
| `t`               | `(key: string, options?) => string`      | Translate callback matching i18next's `TFunction` signature.               |
| `formatResetTime` | `FormatResetTime`                        | Host-owned callback formatting a raw `resetsAt` into a `ResetTimeDisplay`. |

**Returns**: `UsageLimitCardData[]` — see `@epam/ai-dial-usage-dashboard`'s README for the shape.

`USAGE_DATA_I18N_KEYS` is a const object of the default i18n key strings this function passes to `t`. Include those keys in your translation bundle.

### hasConfiguredCostLimits

Returns `true` when at least one overall cost limit is finite: the day, week or month cost stats of `usage`, or the `day` or `month` window of any entry of `budgets` (the `budgets` of `GET /user/budgets`; its own `windows` and every slice's `windows`). `usage.budgets` is not read. A `total` at or above `2 ** 53` is the unlimited sentinel. It returns `false` when there is neither `usage` nor `budgets`, so the host guards on its own loading flags. Per-deployment cost stats (always the sentinel) and `minuteCostStats` are ignored. A host uses it to decide which columns `ModelLimitsSection` hides.

```tsx
import { hasConfiguredCostLimits } from '@epam/ai-dial-chat-hooks/usage';
import { ModelLimitsColumn } from '@epam/ai-dial-usage-dashboard';

const hasLimits = hasConfiguredCostLimits(usage, budgets); // budgets: UserBudgetDto[] | undefined while loading
const hiddenColumns = useMemo(
  () => (isLoading || hasLimits ? [] : [ModelLimitsColumn.Month]),
  [isLoading, hasLimits],
);
```

### mapUserUsageToModelLimits

Maps `usage.deployments` into the `rows` array for `ModelLimitsSection`, joined with display metadata from the `Model` and `Application` entries of a list of `DeploymentItemDto` (toolsets never enrich a row). Ids are compared through `normalizeDeploymentId`, so a custom application id matches whether either side is raw or percent-encoded; the row's `id` stays the `usage.deployments` key. Only deployments that have nonzero usage in at least one displayed period are included. Requires two host-owned callbacks to keep URL construction and locale resolution out of this function:

- `resolveIconUrl(iconUrl)` — resolves a deployment's raw `iconUrl` to the URL the avatar should load (typically the host's own icon-proxy endpoint).
- `resolveDisplayName(name, locale)` — resolves a localized-text map or plain string to the display name for the active locale.

Cost and Tokens cells use the same `total >= 2 ** 53` sentinel test. A sentinel Cost `total` produces an `Unlimited` cell showing attributed spend with no cap; a genuinely finite one produces a `Finite` cell whose status folds into the row's overall Status alongside finite Tokens statuses.

A deployment enriched from an `Application` item becomes an agent row: its `typeLabel` is `t(USAGE_MODEL_LIMITS_I18N_KEYS.applicationTypeLabel)`, its Tokens cells are always `Unavailable` (DIAL Core writes no token counters for applications), an `Unlimited` Cost cell carries `supportingLabel: t(USAGE_MODEL_LIMITS_I18N_KEYS.includesCalledModelsLabel)`, and only its Cost stats decide whether the row is included. An application's cost includes the cost of the models it called, which appear as their own rows, so rows must never be summed. Model rows and unmatched ids are built exactly as before and carry no `typeLabel`.

```tsx
import {
  mapUserUsageToModelLimits,
  USAGE_MODEL_LIMITS_I18N_KEYS,
} from '@epam/ai-dial-chat-hooks/usage';
import { ModelLimitsSection } from '@epam/ai-dial-usage-dashboard';

const rows = mapUserUsageToModelLimits(
  usage,
  deploymentItems,
  activeLocale,
  t,
  (iconUrl) => resolveMyIconUrl(iconUrl),
  (name, locale) => resolveLocalizedText(name, locale),
);
// <ModelLimitsSection rows={rows} labels={labels} periodStatuses={periodStatuses} />
```

#### API

**Parameters**:

| Name                 | Type                                                                                      | Description                                                                            |
| -------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `usage`              | `UserLimitStatsResponseDto \| undefined`                                                  | The already-fetched usage response.                                                    |
| `deploymentItems`    | `DeploymentItemDto[]`                                                                     | Enrichment-only model and application metadata; row order follows `usage.deployments`. |
| `activeLocale`       | `string`                                                                                  | Passed to `resolveDisplayName`.                                                        |
| `t`                  | `(key: string, options?) => string`                                                       | Translate callback.                                                                    |
| `resolveIconUrl`     | `(iconUrl: string \| undefined) => string \| undefined`                                   | Host-owned icon URL resolver.                                                          |
| `resolveDisplayName` | `(name: string \| Record<string, string> \| undefined \| null, locale: string) => string` | Host-owned display-name resolver.                                                      |

**Returns**: `ModelLimitRow[]` — see `@epam/ai-dial-usage-dashboard`'s README for the shape.

`USAGE_MODEL_LIMITS_I18N_KEYS` is a const object of the default i18n key strings this function passes to `t`, including `applicationTypeLabel` (`usage.applicationTypeLabel`) and `includesCalledModelsLabel` (`usage.includesCalledModelsLabel`) for agent rows.

### mapOverallCostLimitsToPeriodStatuses

Maps the top-level Cost budget fields from `UserLimitStatsResponseDto` (the same source `mapUsageDataToDashboard` uses for the aggregate cards) into the `periodStatuses` prop for `ModelLimitsSection`. Produces a `{ status, tooltipLabel? }` entry keyed `day`, `week`, and `month`.

Pass the same `formatResetTime` callback used for the aggregate cards as an optional fourth argument to add each header's reset trio, read from the same top-level `*CostStats` stat that drives that header's status. A per-deployment `resetsAt` is never read for a header, and a top-level value is never reconciled against a differing per-deployment one. Omit the argument to produce statuses with no reset fields.

```tsx
import { mapOverallCostLimitsToPeriodStatuses } from '@epam/ai-dial-chat-hooks/usage';

const periodStatuses = mapOverallCostLimitsToPeriodStatuses(
  usage,
  activeLocale,
  t,
  formatResetTime,
);
// <ModelLimitsSection periodStatuses={periodStatuses} ... />
```

#### API

**Parameters**:

| Name              | Type                                     | Description                                                                                  |
| ----------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| `usage`           | `UserLimitStatsResponseDto \| undefined` | The already-fetched usage response.                                                          |
| `activeLocale`    | `string`                                 | Used to lowercase the period label inside tooltip text.                                      |
| `t`               | `(key: string, options?) => string`      | Translate callback.                                                                          |
| `formatResetTime` | `FormatResetTime` (optional)             | Same callback as `mapUsageDataToDashboard`'s. Omit to produce statuses with no reset fields. |

**Returns**: `ModelLimitPeriodStatuses` — see `@epam/ai-dial-usage-dashboard`'s README for the shape.

### mapBudgetsToDashboard

Maps the budgets charged for the caller's model calls — the `budgets` entries of a `GET /user/budgets` response whose `costObject` equals the charged cost object — into the `budgets` prop of `SpendingBudgetsSection`, in DIAL Core's order (the priority order in which a model call picks its payer). Each item carries a Today card (`windows.day`) and a This month card (`windows.month`), built with exactly the same sentinel, status and reset rules as `mapUsageDataToDashboard`'s cards; DIAL Core budgets have no week window. Returns `[]` when `source` has no `costObject` or no `budgets` array.

- A budget with `windows` gives one item, with `id` the `budget` id. A budget with `slices` gives one item per slice, in slice order, with `id` made of the `budget` id and the `slice` value.
- `title` is a non-blank `displayName`, otherwise the `budget` id.
- `coverageLabel` is `t(BUDGET_DATA_I18N_KEYS.allModels)` for `packages` exactly `["*"]`, `t(BUDGET_DATA_I18N_KEYS.coveredModels, { models })` for another non-empty list (in the order of `packages`, each term through the host's `resolveModelName`, an unknown term or a `@package` term kept as is), and absent for an empty or missing `packages`.

```tsx
import {
  mapBudgetsToDashboard,
  BUDGET_DATA_I18N_KEYS,
} from '@epam/ai-dial-chat-hooks/usage';
import { SpendingBudgetsSection } from '@epam/ai-dial-usage-dashboard';

const budgets = mapBudgetsToDashboard(
  { budgets: budgetsResponse.budgets, costObject },
  t,
  formatResetTime,
  (id) => modelNames.get(id),
);
// <SpendingBudgetsSection budgets={budgets} labels={labels} cardLabels={cardLabels} />
```

**Parameters**: `source` (`{ budgets: UserBudgetDto[]; costObject?: string } | undefined`: the budgets of `GET /user/budgets` and the charged cost object, see `resolveChargedCostObject`), `t`, `formatResetTime` (as for `mapUsageDataToDashboard`) and `resolveModelName` (`ResolveModelName`: `(deploymentId: string) => string | undefined`).

**Returns**: `SpendingBudgetData[]` — see `@epam/ai-dial-usage-dashboard`'s README for the shape.

### useUserBudgets

Loads the caller's DIAL Core budgets (packages) and DIAL Core's default budget on mount and on every `reload()`. The host passes the call, so the hook constructs no client: `getUserBudgets()` returns `UserBudgetsResponseDto`. Available from the root and `./usage-limits`.

- `budgets` is DIAL Core's list in Core's order, empty until the first load succeeds.
- `defaultBudget` is the response's `defaultBudget`, `null` when it is `null` or absent. The Chats budget and the Scheduled tasks default are derived from it by `resolveChatsBudget` and `resolveTasksDefaultBudget`.
- `budgetMandatory` is forwarded as received (`false` until the first load succeeds). The response's `autoBudgetSelection` is not returned: under `budgetMandatory` DIAL Core refuses a call that indicates no budget before it would pick one, so no consumer needs it.
- `costObject` is the response's top-level `costObject`, the cost object the caller's model calls are charged to. It is `undefined` until a read succeeds and when DIAL Core omits it (spending limits off). See `resolveChargedCostObject`.
- `hasLoaded` is `true` once any read has succeeded and stays `true` when a later read fails. Unlike `isLoading`, which is `true` on every read, it separates "not loaded yet" from "loaded and empty".
- `loadError` is the `Error` of the latest read (a non-`Error` rejection is wrapped), or `undefined`. It stays set while the next read is in flight, is cleared when a read succeeds, and is replaced by a new `Error` when a read fails. A failed first read leaves `hasLoaded` `false`, `budgets` empty and `loadError` set.
- A failed read keeps the last value, and a newer read supersedes an older one.
- `notifyGenerationCompleted()` re-reads after a model response. Reports that overlap share one read, and one that arrives while a read is in flight adds a single read after it, so the spend of that response is not missed.

**Deprecated** (kept for hosts on 1.4.19, removed in a future release):

- `selectedBudget` is an alias of `defaultBudget`. The Chats budget is host-resolved from the user-config `chat.budget` (see `resolveChatsBudget`).
- `saveDefaultBudget(budget)` calls the optional `putUserDefaultBudget` of the api, applies the stored value and reloads; it rejects with an `Error` when the host passes no `putUserDefaultBudget`. Settings no longer changes the DIAL Core default, so a new host does not pass it.
- `UserBudgetsApi.putUserDefaultBudget` is the optional call behind `saveDefaultBudget`.
- `reconcilePackageDraft` and `PackageDraftState` (`budgets/package-pick`) served the old default-package draft in Settings, which no longer exists.

```tsx
import { useUserBudgets } from '@epam/ai-dial-chat-hooks/usage-limits';
// host-owned configured call: GET /user/budgets
import { getUserBudgets } from './server-api/user-budgets.api';

const { budgets, defaultBudget, costObject, hasLoaded, loadError, reload } =
  useUserBudgets({ getUserBudgets });
```

### Package card and banner mapping

Pure functions over the generated `UserBudgetDto`, available from the root and `./usage-limits`. They take host formatters and a clock, never read app state.

- `getPackageTitle(budget)` returns the non-blank `displayName`, otherwise the `budget` id. One rule for the card title, its radio name and the user-menu caption.
- `findPickedPackage(budgets, budgetId)` returns the listed package with that `budget` id, or `undefined` for no pick or one not in the list.
- `mapBudgetsToOptions(budgets)` returns one `BudgetOptionData` per budget in Core's order: `id`, `title` (as `getPackageTitle`), `costObject` and `iconTint` (`pickAvatarColor` keyed by the id). It feeds the budget selectors of the task form and the Settings dialog.
- `describeBudget(budgets, budgetId)` returns a `BudgetDisplayData` with the title, cost object and tint of a held budget, and only the raw id (as `title`) for one the user no longer holds; `undefined` for `null`.
- `toTaskBudgetDraft({ budget })` returns `null` (Default) when a task holds no explicit budget, else its budget id.
- `resolveChatsBudget({ chatBudget, defaultBudget, budgets })` returns the stored Chats budget (`chat.budget`) while the user holds it, else DIAL Core's default budget.
- `resolveTasksDefaultBudget({ schedulerBudget, defaultBudget, budgets })` returns the Scheduled tasks default (`scheduler.budget`, or the Settings draft of it) while the user holds it, else DIAL Core's default budget while the user holds it, else `null`. It names the Default option of a task.
- `splitDefaultOptionTemplate(translated)` cuts the Default option text, translated with `DEFAULT_OPTION_NAME_PLACEHOLDER` as `{{name}}`, into `{ prefix, suffix }`, so a lib renders prefix + budget label + suffix while translators keep the word order.
- `mapUserBudgetToPackageCard(budget, { formatResetDate, formatAmount? })` returns a `PackageCardData`: `title`, `subtitle` (the cost object), `state` (`PackageCardState.Limited`, `Unlimited` or `NoSpend`), the formatted `usedLabel` and `totalLabel`, `percent` (rounded, not clamped) and `fillPercent` (0–100), `status` (`BudgetStatus` from `@epam/ai-dial-settings-panel`: running low from 75%, reached at 100%), `resetDateLabel`, the `monthWindow` the card is built from, and for a per-model package `isPerModel` and `slices`. A month `total` at or above 2^53 is unlimited and has no percent. A per-model package is built from the slice with the highest used share (a tie keeps the first, an unlimited slice never beats a finite one), and `slices: []` gives `NoSpend`. The reset date is parsed with the offset DIAL Core wrote, and `formatAmount` defaults to `formatCost`.
- `projectMonthSpend(window, now)` returns the "On pace" figure, `used × window length / elapsed`, where the window ends at `resetsAt` and starts one calendar month earlier at the same local time and offset. It returns `undefined` for an unlimited window, an absent or unparseable `resetsAt`, or less than 24 hours elapsed.
- `selectPackageBannerRows(budgets, selectedBudget, deploymentId)` returns the `{ period, stat }` day and month rows of the picked package: its `windows`, or the windows of the slice whose id equals `deploymentId`. It returns `[]` with no pick, a pick not in the list, or no matching slice.

```ts
import {
  mapUserBudgetToPackageCard,
  projectMonthSpend,
} from '@epam/ai-dial-chat-hooks/usage-limits';

const card = mapUserBudgetToPackageCard(budget, {
  formatResetDate: (date) =>
    date.toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
});
const projected = card.monthWindow
  ? projectMonthSpend(card.monthWindow, new Date())
  : undefined;
```

### Spending limits mode

DIAL Core does not report its `spendingLimits.mode` to the caller, so the host declares it (`SpendingLimitsMode`: `Off`, `Shadow`, `Enforce`) and these helpers decide what that means for one response. Available from the root and `./usage-limits` (they need only the generated client's types).

- `parseSpendingLimitsMode(value)` returns the matching `SpendingLimitsMode`, or `Off` for anything else.
- `resolveSpendingLimitsMode(configured, usage)` returns the effective mode: `configured` when `usage` (a `SpendingLimitsEvidence`, `{ costObject?: string }`) carries a non-blank `costObject`, otherwise `Off` (DIAL Core with spending limits off, or older than epam/ai-dial-core#2284, still enforces the role cost limit).
- `resolveChargedCostObject(budgetsCostObject, usageCostObject)` returns the first non-blank of the `costObject` of `GET /user/budgets` and the `costObject` of the usage or limits response, otherwise `undefined`. Pass the result to `resolveSpendingLimitsMode` (as `{ costObject }`) and to `mapBudgetsToDashboard`.
- `omitAccountCostStats(usage)` returns a copy without the four top-level `*CostStats`, keeping every other field.
- `withholdAccountCostInEnforce(usage, configured)` applies `omitAccountCostStats` only in an effective `Enforce`, and returns `usage` itself otherwise. In `Enforce`, DIAL Core limits model calls by budgets instead of the role cost limit, so pass its result to `mapOverallCostLimitsToPeriodStatuses` and `mapDeploymentLimitsToInput`; `useUsageLimitBanner` applies it through its `spendingLimitsMode` option.

```ts
import {
  SpendingLimitsMode,
  resolveSpendingLimitsMode,
  withholdAccountCostInEnforce,
} from '@epam/ai-dial-chat-hooks/usage-limits';

const mode = resolveSpendingLimitsMode(SpendingLimitsMode.Enforce, usage);
const periodStatuses = mapOverallCostLimitsToPeriodStatuses(
  withholdAccountCostInEnforce(usage, SpendingLimitsMode.Enforce),
  activeLocale,
  t,
  formatResetTime,
);
```

### Supporting types

- `ResetTimeDisplay` — `{ resetsAtMs, isoValue, label, ariaLabel }`, the structural shape `formatResetTime` returns. Field-for-field identical to `apps/chat/src/utils/usage-reset-time.ts`'s own `ResetTimeDisplay`, so a host's existing formatter satisfies this type with no adapter or cast.
- `FormatResetTime` — `(resetsAt: string | undefined) => ResetTimeDisplay | undefined`

When migrating the former `usage-dashboard` utility imports, use `ResetTimeDisplay`
instead of `ResetTimeDisplayLike`. The three function names, translation-key constants,
and `FormatResetTime` keep their names; only their owning package changes. See the
[migration guidance](../usage-dashboard/README.md#breaking--dto-interpreting-utilities-removed).

## File Manager

A domain-specific set of hooks (and their supporting types/utilities) implementing the DIAL file manager: browsing/search, upload, create/rename/move/copy/delete, sharing, and metadata, composed against an injected `DialFilesApi` port instead of a configured REST client or React context. `useDialFileManager` is the composed entry point most consumers reach for, and `useDialFileManagerSections` composes three of them for hosts that offer the combined All tab; the five sub-hooks it composes (`useDialFileListing`, `useDialFileMetadata`, `useDialFileMutations`, `useDialFileSharing`, `useDialFileUploadBatch`) and the two standalone hooks (`useDialFileManagerTabConfig`, `useGridEditingScroll`) are exported individually for hosts that need only part of the surface, or that render `@epam/ai-dial-react-file-manager`'s `DialFileManager` grid directly.

None of these hooks call `react-i18next` or read an application context: every user-visible string arrives through a `labels`/`buildValidationErrorMessage`/`disabledNewButtonTooltip` parameter, and every failure/success is reported through a structured, translation-free event (`FileManagerNotification`, `FileOperationSuccessEvent`) the host maps to its own toast/notification copy.

### useDialFileManager

Composes listing/navigation, upload, mutations, sharing, and metadata into the single flat result `DialFileManager`'s host component consumes — action-label/upload/column/loading gating included.

```tsx
import {
  DialFileManager,
  DialFileManagerTabs,
  DialFileManagerActions,
} from '@epam/ai-dial-react-file-manager';
import {
  useDialFileManager,
  type DialFilesApi,
  DownloadDestinationType,
} from '@epam/ai-dial-chat-hooks';

const FileManagerHost = ({
  filesApi,
  bucket,
}: {
  filesApi: DialFilesApi;
  bucket: string;
}) => {
  const fileManager = useDialFileManager({
    filesApi,
    bucket,
    activeTab: DialFileManagerTabs.MyFiles,
    labels: {
      [DialFileManagerActions.Download]: 'Download',
      [DialFileManagerActions.Delete]: 'Delete',
    },
    locale: 'en-US',
    disabledNewButtonTooltip: 'You do not have permission to create files here',
    downloadDestination: {
      resolveDestination: async () => ({ type: DownloadDestinationType.Blob }),
      triggerDownload: async (response, fallbackName) => {
        // write `response`'s bytes to disk under `fallbackName`
        return fallbackName;
      },
    },
    buildValidationErrorMessage: (error) => {
      switch (error.reason) {
        case 'empty':
          return 'Name cannot be empty';
        case 'forbiddenSymbols':
          return `Name cannot contain: ${error.symbols}`;
        case 'reservedName':
          return 'This name is reserved';
        case 'tooLong':
          return `Name must be at most ${error.maxLength} characters`;
        case 'duplicateName':
          return `"${error.existingName}" already exists here`;
      }
    },
  });

  return <DialFileManager {...fileManager} />; // from @epam/ai-dial-react-file-manager
};
```

#### API

**Parameters** (`UseDialFileManagerOptions`): `filesApi`, `bucket`, `labels`, `locale`, `disabledNewButtonTooltip`, `downloadDestination`, and `buildValidationErrorMessage` are required; `rootLabel` (default `'My files'`), `activeTab` (default `MyFiles`), `isActive` (default `true`; `false` issues no request), `sessionKey` (a change resets navigation like a tab switch), `variant` (default `Attach`), `actionProfile`, `forbiddenSymbolsRegExp`, `isPublicFolderVisible`, `onNotification`, and `onOperationSuccess` are optional. `isPublicFolderVisible(publicPath)` (a decoded path relative to the public bucket, `Acme/Reports`) applies only on the Organization tab: a folder it refuses is dropped with its subtree from the tree, the grid and the Copy/Move destination, search results inside it are dropped, and a current folder inside it falls back to the root. `useDialFileListing` takes the same option, and `useDialFileManagerSections` passes it to every section. See the exported `UseDialFileManagerOptions` type for the complete shape.

**Returns** (`UseDialFileManagerResult`): the full set of props `DialFileManager` needs — `items`, `isLoading`, `path`/`onPathChange`, search (`onSearchFiles`/`searchResults`/`isSearching`), tree expand state, upload (`onUploadFiles`/`onUploadArchive`/`uploadBatchState`), create/rename/move/copy/delete callbacks and their `isXxx` flags, sharing (`onUnshareFiles`/`onRemoveFilesAccess`), metadata (`onGetInfo`/`fileMetadata`), `actionLabels`, `visibleColumns`, and the aggregate `isAnyOperationInProgress`. See the exported `UseDialFileManagerResult` type for the complete shape.

### useUnshareConfirmationState

The file manager unshares shared-with-me items as soon as the action is
clicked. `useUnshareConfirmationState(controller)` returns the controller with
`onUnshareFiles` replaced by a request that only records `pendingItems`;
`confirm()` calls the original `onUnshareFiles` with them and `cancel()` drops
them. The host renders its own confirmation while `pendingItems` is set.
`UnshareConfirmationController` and `UnshareConfirmationState` are exported.
Available from the root and `./file-manager`.

```tsx
import { useUnshareConfirmationState } from '@epam/ai-dial-chat-hooks/file-manager';

const { controller, pendingItems, confirm, cancel } =
  useUnshareConfirmationState(fileManagerController);

<DialFileManagerShell controller={controller} />;
{
  pendingItems && (
    <ConfirmationDialog open onConfirm={confirm} onClose={cancel} />
  );
}
```

### useDialFileManagerSections

Runs one `useDialFileManager` per source tab (My files, Shared, Organization). On a single tab it returns that section's result; on `DialFileManagerTabs.All` it merges each enabled section's root into one tree and routes every callback to the section whose `rootLabel` is the path's first segment, so each top-level folder keeps its own tab's columns, upload rules, and actions. A download, delete, unshare, or remove-access batch that spans sections is split into one call per owning section. A copy or move is refused with a `CrossSectionTransferUnsupported` notification unless every item and the destination are in one section. A root label that is empty, contains `/`, or repeats an earlier one is replaced by the tab id, since paths are routed by their first segment. A section still loading outside the browsed one reports its folder in `folderPopupLoadingPaths`, and a root listing that fails there is reported once as a `FolderLoadFailed` notification. `DIAL_FILE_MANAGER_SECTION_TABS` lists the source tabs the hook can merge, in display order.

```tsx
import {
  DIAL_FILE_MANAGER_SECTION_TABS,
  useDialFileManagerSections,
  type DialFileManagerSection,
} from '@epam/ai-dial-chat-hooks';
import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';

const sections: DialFileManagerSection[] = DIAL_FILE_MANAGER_SECTION_TABS.map(
  (tab) => ({ tab, rootLabel: rootLabels[tab] }), // host-translated folder names
);

const fileManager = useDialFileManagerSections({
  ...managerOptions, // the same options useDialFileManager takes, minus rootLabel
  activeTab: DialFileManagerTabs.All,
  sections,
});

fileManager.sectionTab; // source tab of the browsed folder — never All
```

#### API

**Parameters** (`UseDialFileManagerSectionsOptions`): every `UseDialFileManagerOptions` field except `rootLabel`, `activeTab`, `isActive` and `sessionKey`, plus the required `activeTab` (any tab, including `All`) and `sections` (enabled source tabs in display order, each with a distinct translated `rootLabel`).

**Returns** (`UseDialFileManagerSectionsResult`): a `UseDialFileManagerResult` plus `sectionTab`. On All, tree/sharing path sets are unions across sections, operation flags are OR'ed, and the upload queue follows whichever section holds a batch.

### useDialFileListing

Owns folder browsing/navigation, the tree's expand/collapse state, search, and the shared per-folder listing cache the other file-manager hooks invalidate through its returned `invalidateFolders`/`bumpRetry` after their own mutations settle.

```tsx
import { useDialFileListing } from '@epam/ai-dial-chat-hooks';
import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';

const { items, isLoading, path, onPathChange, onSearchFiles, searchResults } =
  useDialFileListing({
    filesApi,
    bucket,
    rootLabel: 'My files',
    activeTab: DialFileManagerTabs.MyFiles,
  });
```

#### API

**Parameters** (`UseDialFileListingOptions`): `filesApi`, `bucket`, `rootLabel`, `activeTab` are required; `onNotification`, `isActive` (default `true`; while `false` the hook issues no `DialFilesApi` call and reports `isLoading: false`), and `sessionKey` (a change resets cache and navigation exactly like an `activeTab` change) are optional.

**Returns** (`UseDialFileListingResult`): `items`, `isLoading`, `error`, `path`/`folderPath`/`onPathChange`, `retry`, search (`onSearchFiles`/`isSearching`/`searchResults`/`clearSearchResults`; `bumpRetry` re-runs the active search so results reflect a finished mutation), tree state (`expandedPaths`/`loadedPaths`/`onExpandedPathsChange`), folder-popup preload state, `sharedWithMeIds`/`sharedByMePaths`/`currentFolder`, and the cache-ownership seam other sub-hooks consume (`cache`, `listingPermissionsCache`, `sharedRootMetaRef`, `setFolderPath`, `invalidateFolders`, `mergeCreatedFolder`, `bumpRetry`).

`loadedPaths` includes both expanded outer-tree folders and destination-popup folders whose listings are present in the cache. `folderPopupLoadingPaths` contains destination-popup folders whose listings are still being fetched.

### useDialFileMetadata

Fetches and holds single-file metadata for a file-details popup — the only sub-hook with no interaction with the shared listing cache.

```tsx
import { useDialFileMetadata } from '@epam/ai-dial-chat-hooks';

const { fileMetadata, isFileMetadataLoading, onGetInfo, clearMetadata } =
  useDialFileMetadata({ filesApi, bucket, rootLabel: 'My files' });

onGetInfo(selectedFile);
```

#### API

**Parameters** (`UseDialFileMetadataOptions`): `filesApi`, `bucket`, `rootLabel` are required; `onNotification` is optional.

**Returns** (`UseDialFileMetadataResult`): `{ fileMetadata: DialFile | undefined, isFileMetadataLoading: boolean, onGetInfo: (file: DialFile) => void, clearMetadata: () => void }`.

### useDialFileManagerTabConfig

Filters the file manager's tab list down to a host-configured set and resets the active tab to the highest-priority still-enabled tab when the current one becomes excluded. A `fileManagerTabs` of `undefined` means no restriction.

```tsx
import { useDialFileManagerTabConfig } from '@epam/ai-dial-chat-hooks';
import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';

const { tabs } = useDialFileManagerTabConfig(
  activeTab,
  setActiveTab,
  allTabs,
  ['my_files', 'shared'], // or undefined for no restriction
);
```

#### API

**Parameters**: `useDialFileManagerTabConfig(activeTab: DialFileManagerTabs, onTabChange: (tab: DialFileManagerTabs) => void, allTabs: FilterChipItem<DialFileManagerTabs>[] | undefined, fileManagerTabs: string[] | undefined)`.

**Returns** (`UseDialFileManagerTabConfigResult`): `{ tabs: FileTreeOptions['tabs'] }` — the filter chips the file manager renders above its folder tree.

### useFileAttachmentPicker

Composes `useDialFileManagerTabs`/`useDialFileManagerTabConfig`/`useDialFileManager` into the stateful part of an attachment picker: active tab, selected paths (reset on tab change, defensively copied on every change), and hidden-path/MIME/size/folder row eligibility. It forwards the resulting controller and picker fields directly to `@epam/ai-dial-chat-shared/file-manager`'s `FileManagerAttachModal`, which remains the sole owner of final attachment filtering, deduplication, and count enforcement — this hook supplies policy, not another attach handler. Available from both the package root and `./file-manager`.

```tsx
import { useFileAttachmentPicker } from '@epam/ai-dial-chat-hooks';
// or: from '@epam/ai-dial-chat-hooks/file-manager';
import { FileManagerAttachModal } from '@epam/ai-dial-chat-shared/file-manager';
import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';

const {
  controller,
  activeTab,
  tabs,
  onTabChange,
  selectedPaths,
  onSelectedPathsChange,
  isRowSelectable,
  isFileTypeAllowed,
  allowedFileTypes,
} = useFileAttachmentPicker({
  fileManagerOptions, // the same options useDialFileManager accepts, minus bucket/activeTab/rootLabel/variant/forbiddenSymbolsRegExp
  bucket,
  tabLabels: {
    [DialFileManagerTabs.MyFiles]: 'My files',
    [DialFileManagerTabs.Shared]: 'Shared with me',
    [DialFileManagerTabs.Organization]: 'Organization',
    [DialFileManagerTabs.Review]: '',
  },
  allowedTabs: ['my_files', 'shared'], // or undefined for no restriction
  allowedTypes: ['image/*'],
  maxSelectableFileSize: 10 * 1024 * 1024,
  canAttachFolders: false,
});

<FileManagerAttachModal
  controller={controller}
  activeTab={activeTab}
  tabs={tabs}
  onTabChange={onTabChange}
  selectedPaths={selectedPaths}
  onSelectedPathsChange={onSelectedPathsChange}
  isRowSelectable={isRowSelectable}
  isFileTypeAllowed={isFileTypeAllowed}
  allowedFileTypes={allowedFileTypes}
  // isOpen, onClose, onAttach, labels, resolveFolderPath, ... — host-owned
/>;
```

#### API

**Parameters** (`UseFileAttachmentPickerOptions`): `fileManagerOptions`, `bucket`, and `tabLabels` are required; `forbiddenSymbolsRegExp`, `allowedTabs`, `initialTab` (defaults to `DialFileManagerTabs.MyFiles`), `allowedTypes`, `maxSelectableFileSize`, and `canAttachFolders` (defaults to `false`) are optional.

**Returns** (`UseFileAttachmentPickerResult`): `controller` (the composed `UseDialFileManagerResult`), `activeTab`, `tabs`, `onTabChange`, `selectedPaths`, `onSelectedPathsChange`, `isRowSelectable`, `isFileTypeAllowed`, `allowedFileTypes`.

### useDialFileMutations

Implements create-folder, download, delete, rename, copy, and move against the injected `DialFilesApi`, reporting validation failures as a `FileNameValidationError` and successful mutations through a structured `FileOperationSuccessEvent` rather than a translated toast.

```tsx
import {
  FileOperationKind,
  useDialFileMutations,
} from '@epam/ai-dial-chat-hooks';

const mutations = useDialFileMutations({
  filesApi,
  bucket,
  rootLabel: 'My files',
  activeTab,
  folderPath,
  currentFolder,
  sharedRootMetaRef,
  listingPermissionsCache,
  invalidateFolders,
  bumpRetry,
  mergeCreatedFolder,
  setFolderPath,
  downloadDestination,
  onOperationSuccess: (event) => {
    if (event.kind === FileOperationKind.FolderCreated)
      showToast(`Created "${event.name}"`);
  },
});
```

#### API

**Parameters** (`UseDialFileMutationsOptions`, ~13 fields): most are the listing-cache seam threaded straight from `useDialFileListing`'s result (`folderPath`, `currentFolder`, `sharedRootMetaRef`, `listingPermissionsCache`, `invalidateFolders`, `bumpRetry`, `mergeCreatedFolder`, `setFolderPath`) plus `filesApi`, `bucket`, `rootLabel`, `activeTab`, `downloadDestination` (required), and the optional `onNotification`/`onOperationSuccess`/`forbiddenSymbolsRegExp`. See the exported `UseDialFileMutationsOptions` type for the complete shape.

**Returns** (`UseDialFileMutationsResult`): `onCreateFolder`/`onCreateFolderValidate`, `onDownloadFiles`, `onDeleteFiles`, `onRenameValidate`/`onMoveToFiles`, `onCopyFiles`, `cancelCopyMove`, and an `isXxx` in-flight flag for each (`isCreatingFolder`, `isDownloading`, `isDeleting`, `isRenaming`, `isCopying`, `isMoving`). `onDownloadFiles` returns at once and runs each download as an entry of `downloadBatchState` (`FileDownloadBatchState`) with byte progress (`Content-Length` for a file, an estimate from the selected sizes for an archive, capped at 99% until done), cancel (`cancelDownloadFile(id)` / `cancelAllDownloads()`), a `failureReason` on failure, and `clearDownloadBatch()`. `isDownloading` is "a download is running" and does not feed `isAnyOperationInProgress`. `onCreateFolderValidate`/`onRenameValidate` return `FileNameValidationError | null` rather than a message string. `onCopyFiles` and `onMoveToFiles` refuse a whole batch before any request, with one Error `onNotification` whose `reason` is `FileManagerNotificationReason.TransferSameAsParentFolder`, when a folder whose path changes would end up directly inside a folder with the same name (trimmed, case-insensitive; the listing root never matches; files and an item whose path is unchanged are not checked, so a same-parent rename `reports/x` to `reports/reports` and a Duplicate into `x copy/x copy` are refused). `onCreateFolder` resolves `true` once the folder exists and `false` when the name is invalid or the request failed (the failure is already reported through `onNotification`); it never rejects.

### useDialFileSharing

Implements unshare and remove-access, bumping `useDialFileListing`'s retry counter after each mutation settles instead of holding its own cache copy.

```tsx
import { useDialFileSharing } from '@epam/ai-dial-chat-hooks';

const { onUnshareFiles, onRemoveFilesAccess, isUnsharing, isRemovingAccess } =
  useDialFileSharing({ filesApi, bucket, rootLabel: 'My files', bumpRetry });
```

#### API

**Parameters** (`UseDialFileSharingOptions`): `filesApi`, `bucket`, `rootLabel`, `bumpRetry` are required; `onNotification` is optional.

**Returns** (`UseDialFileSharingResult`): `{ isUnsharing, isRemovingAccess, onUnshareFiles: (files: DialFile[]) => void, onRemoveFilesAccess: (files: DialFile[]) => void }`.

### useDialFileUploadBatch

Runs a concurrency-limited (`UPLOAD_CONCURRENCY`-worker) upload batch against the injected `DialFilesApi`, including per-file conflict resolution, per-file or whole-queue cancellation, and a ZIP-archive extraction path via `onUploadArchive`. A batch started while earlier uploads are still listed is appended to them, and settled entries stay in `uploadBatchState` until `clearUploadBatch`.

```tsx
import { useDialFileUploadBatch } from '@epam/ai-dial-chat-hooks';

const { onUploadFiles, uploadBatchState, cancelUpload, clearUploadBatch } =
  useDialFileUploadBatch({
    filesApi,
    bucket,
    rootLabel: 'My files',
    activeTab,
    cache,
    sharedRootMetaRef,
    invalidateFolders,
    bumpRetry,
  });
```

#### API

**Parameters** (`UseDialFileUploadBatchOptions`): `filesApi`, `bucket`, `rootLabel`, `activeTab`, `cache`, `sharedRootMetaRef`, `invalidateFolders`, `bumpRetry` are required (all but `filesApi`/`bucket`/`rootLabel`/`activeTab` come straight from `useDialFileListing`'s result); `onNotification` is optional.

**Returns** (`UseDialFileUploadBatchResult`): `onUploadFiles`, `onUploadArchive`, plus (per `UseDialFileManagerResult`'s equivalent fields) `onValidateUpload`, `uploadBatchState: FileUploadBatchState | null`, `cancelUpload`, `cancelUploadFile(id)`, `clearUploadBatch`.

### useGridEditingScroll

Scrolls a newly inline-edited or newly-inserted grid row into view. Binds directly to the AG Grid `GridApi` obtained via `DialFileManager`'s `onGridApiChange` prop, since `@epam/ai-dial-react-file-manager`'s own `GridOptions` type does not forward the raw AG Grid event callbacks this needs. `handleGridApiChange` accepts that raw `GridApi` only to bind to `onGridApiChange` — the narrow AGENTS.md D9 exception for this hook — and the hook otherwise never renders, themes, or depends on AG Grid beyond that one event-binding parameter.

```tsx
import { useGridEditingScroll } from '@epam/ai-dial-chat-shared';

const { handleGridApiChange, reset } = useGridEditingScroll();

// <DialFileManager onGridApiChange={handleGridApiChange} ... />
// reset() on a data-source change such as a tab switch
```

#### API

**Parameters** (`UseGridEditingScrollOptions`, all optional): `resolveTargetNode` — picks which newly-added row to scroll to; defaults to the first row flagged `isTemporary`, or the first new row.

**Returns** (`UseGridEditingScrollResult`): `{ handleGridApiChange: (api: GridApi<FileManagerGridRow>) => void, reset: () => void }`.

### Supporting types

- **`DialFilesApi`** — the operation port every file-manager hook that performs network I/O accepts as a parameter, mirroring the host's own files-API transport (list/upload/download/create/rename/move/copy/delete/share methods) instead of a configured REST client.
- **`FileManagerNotification`** — the structured toast event file-manager hooks emit through `onNotification`, carrying a `variant` (`NotificationVariant`), an optional `reason` (`FileManagerNotificationReason`), and optional interpolation data (`count`, `name`, `folder`, `names`, `restCount`), and, on `UploadFailed`, an optional `failureReason` (`FileUploadFailureReason` from `@epam/ai-dial-chat-shared`) set when every failed file of the batch failed for the same reason.
- **`FileManagerNotificationReason`** — library-owned enum identifying why a hook is surfacing a notification (e.g. `FolderLoadFailed`, `FolderCreateFailed`, `FilesDeleted`, `UploadCompleted`, `UnshareFailed`, `TransferSameAsParentFolder`) — see the exported enum for the full member list.
- **`FileNameValidationErrorReason`** — library-owned enum identifying why a file/folder name failed validation: `Empty`, `ForbiddenSymbols`, `ReservedName`, `TooLong`, `DuplicateName`, `SameAsParent` (a new or renamed folder named like its parent folder; reported by `onCreateFolderValidate` and, for a folder whose name changes, `onRenameValidate`, never at the listing root).
- **`FileNameValidationError`** — discriminated union returned by `onCreateFolderValidate`/`onRenameValidate` instead of a translated message; members are `{ reason: FileNameValidationErrorReason.Empty }`, `{ reason: FileNameValidationErrorReason.ForbiddenSymbols; symbols: string }`, `{ reason: FileNameValidationErrorReason.ReservedName }`, `{ reason: FileNameValidationErrorReason.TooLong; maxLength: number }`, `{ reason: FileNameValidationErrorReason.DuplicateName; existingName: string }`, `{ reason: FileNameValidationErrorReason.SameAsParent }`.
- **`FileOperationSuccessEvent`** — the structured success event `useDialFileMutations` emits through `onOperationSuccess`, carrying a `kind` (`FileOperationKind`) plus optional `name`/`count`/`destinationFolderName`/`isFolder`.
- **`FileOperationKind`** — library-owned enum identifying which mutation just succeeded: `FolderCreated`, `FileRenamed`, `FileDownloaded`, `FilesDownloaded`, `FileCopied`, `FilesCopied`, `FileMoved`, `FilesMoved`, `FileDuplicated`, `FilesDuplicated` (a copy whose every item stays in its own source folder — the Duplicate action), `FilesUnshared` (shared-with-me items removed from the Shared tab).
- **`DownloadDestinationHandlers`** / **`DownloadDestination`** / **`DownloadDestinationType`** — the host-injected "Save As" / blob-download seam for `useDialFileMutations.onDownloadFiles`. `triggerDownload` receives a response whose body is wrapped to count bytes; headers and status are unchanged. `DialFilesApi.downloadArchive(items, signal?)` takes an `AbortSignal`, like `downloadFile`. `DownloadDestinationType` is `Blob | Stream | Cancelled`; `DownloadDestination` is the matching discriminated union (the `Stream` member carries a `WritableStream<Uint8Array>`); `DownloadDestinationHandlers` is `{ resolveDestination(filename, mimeType), triggerDownload(response, fallbackName, destination) }`.
- **`FileUploadStatus`** / **`FileUploadEntry`** / **`FileUploadBatchState`** — an upload batch's progress model. `FileUploadStatus` is `Queued | Uploading | Completed | Failed | Cancelled`; `FileUploadEntry` is `{ id, name, status, percent?, failureReason? }`, where `failureReason` (a `FileUploadFailureReason`, set by `useDialFileUploadBatch` when an upload fails) comes from the response status — 409 `Conflict`, 413 `TooLarge`, 403 `Forbidden`, 502/503 `Unavailable`, no response `Network`, anything else `Unknown`; `FileUploadBatchState` is `{ files: FileUploadEntry[], isOpen: boolean }`.
- **`deriveActionProfile(variant)`** — maps a `DialFileManagerVariant` (`Attach | Standalone | FolderPicker`) to the `DialFileManagerActionProfile` it gates (`Attach | Browse | Full`). Both enums, and `FileUploadValidationResult`, are owned and exported by `@epam/ai-dial-chat-shared`; import them from there.

## Conversation & File Utilities

### toStage / mapStages

Normalize a REST or stream stage payload into the renderable `Stage` shape
`CollapsedGroup` / `StagesPanel` expect. `toStage` handles one stage;
`mapStages` handles a raw array or a message-like payload, reading
`custom_content.stages` and falling back to a camelCasing host's
`customContent.stages`.

```ts
import { mapStages, toStage } from '@epam/ai-dial-chat-hooks/conversation';
import type { RawStage } from '@epam/ai-dial-chat-hooks/conversation';

/* A conversation message loaded over REST — `StageDto` satisfies `RawStage`. */
const stages = mapStages(message); // Stage[] | undefined

/* Or one stage at a time. */
const stage = toStage({
  index: 0,
  name: null,
  status: null,
} satisfies RawStage);
// → { index: 0, name: '', status: null }
```

| Export      | Signature                                                                             |
| ----------- | ------------------------------------------------------------------------------------- |
| `toStage`   | `(stage: RawStage) => Stage`                                                          |
| `mapStages` | `(source: RawStage[] \| RawStageSource \| null \| undefined) => Stage[] \| undefined` |

Normalization rules: `index` defaults to `0`, `name` to `''` (the opening
chunk sends `null`), `status` maps `'completed'` / `'failed'` to `StageStatus`
and anything else — including `null` and an unknown string — to `null` (still
running), and `content` / `tag` / `attachments` pass through when present
(each attachment's missing `title` becoming `''`). `mapStages` returns
`undefined` for a nullish or empty source rather than an empty array.

`parent_stage_index` is kept when present — `0` included — and a nullish value
is dropped (a top-level stage). `mapStages` treats its input as a **complete**
array: an entry without an `index` takes its array position, which is what a
non-streaming snapshot's `parent_stage_index` refers to, while explicit
(possibly sparse) indexes are kept as they are. `toStage` alone keeps the
single-stage `index: 0` default. Do not run either over partial stream deltas —
the defaults would overwrite accumulated values; the stream assemblers
(`mergeStages` / `applyChunkToMessages`) already keep a parent reference sent
only on a child's opening delta.

```ts
import { mapStages } from '@epam/ai-dial-chat-hooks/conversation';

mapStages([
  { name: 'Plan', status: 'completed' },
  { name: 'Search', parent_stage_index: 0 },
]);
// → [
//   { index: 0, name: 'Plan', status: 'completed' },
//   { index: 1, name: 'Search', status: null, parent_stage_index: 0 },
// ]
```

`RawStage`, `RawStageAttachment`, and `RawStageSource` describe the wire shape
before normalization — every field optional and nullable — so the generated
`StageDto` satisfies `RawStage` with no cast.

### getModelIdFromConversationId / findDeploymentForConversationId

Extracts the deployment/model ID from a DIAL Core conversation ID (`{deploymentId}__{title}`, including scheduler paths and versioned application IDs).

```ts
import { getModelIdFromConversationId } from '@epam/ai-dial-chat-hooks';

getModelIdFromConversationId('conversations/bucket/gpt-4__My%20chat'); // 'gpt-4'
```

`getModelIdCandidatesFromConversationId` lists every `/`-separated suffix of that id, longest first, because a conversation stored inside a folder has the same path shape as one on a multi-segment deployment id. `findDeploymentForConversationId` returns the first candidate that matches a deployment by `id` or `reference`.

```ts
import {
  findDeploymentForConversationId,
  getModelIdCandidatesFromConversationId,
} from '@epam/ai-dial-chat-hooks';

getModelIdCandidatesFromConversationId(
  'conversations/bucket/folder/gpt-4__My%20chat',
); // ['folder/gpt-4', 'gpt-4']

findDeploymentForConversationId(
  deployments,
  'conversations/bucket/folder/gpt-4__My%20chat',
); // the `gpt-4` deployment
```

### virtualPathToApiPath / resolveDialFileApiPath

Pure path-algebra helpers shared by the file-manager domain layer and by any host resolving a DIAL file to its bucket-relative API path. `getParentFolderPath` is owned by `@epam/ai-dial-chat-shared`.

```ts
import { resolveDialFileApiPath } from '@epam/ai-dial-chat-hooks';
import { getParentFolderPath } from '@epam/ai-dial-chat-shared';

resolveDialFileApiPath(file, bucket, rootLabel);
getParentFolderPath('reports/file.txt'); // 'reports/'
```

### dialFileToAttachment / dialFilesToAttachments / dialFolderPathToAttachment

Maps a selected DIAL file (or folder path) into the composer's `Attachment` shape. Image previews are resolved through an injected `resolvePreviewUrl` callback — the host owns bucket/icon-URL construction, not the library.

```ts
import { dialFilesToAttachments } from '@epam/ai-dial-chat-hooks';

const attachments = dialFilesToAttachments(selectedFiles, bucket, {
  resolvePreviewUrl: (url) => resolveCatalogIconUrl(url),
});
```

### mimeTypesToFileAccept / isDialFileAcceptType / mimeTypesToDialFileAcceptTypes / mimeTypesToAttachmentExtensionLabels

MIME/accept-type helpers for file pickers. `mimeTypesToFileAccept` always filters through `isDialFileAcceptType`, so it never disagrees with `mimeTypesToDialFileAcceptTypes` about which types are acceptable. Both resolve MIME aliases to the canonical type a picker's own MIME table recognizes, so a deployment declaring `text/json` still offers `.json` files.

```ts
import { mimeTypesToFileAccept } from '@epam/ai-dial-chat-hooks';

mimeTypesToFileAccept(['image/*', 'application/pdf']); // 'image/*,application/pdf'
mimeTypesToFileAccept(['text/json']); // 'application/json'
```

## API Transport

Host-agnostic factories over the browser API transport `apps/chat/src/server-api/*` uses. Every factory takes the host's own CSRF/session state, generated-client instance, or `fetch`/`XMLHttpRequest` implementation as a plain parameter — none of them read global state or construct a client `Configuration` themselves.

### createCsrfMiddleware / createUnauthorizedMiddleware

Generated-client `Middleware` factories: CSRF header injection/rotation, and 401 handling with an invalid-CSRF refresh-and-retry.

```ts
import {
  createCsrfMiddleware,
  createUnauthorizedMiddleware,
} from '@epam/ai-dial-chat-hooks';

const config = new Configuration({
  basePath: '',
  credentials: 'include',
  middleware: [
    createCsrfMiddleware({ getCsrfToken, setCsrfToken }),
    createUnauthorizedMiddleware({
      notifyUnauthorized,
      refreshCsrfToken: refreshCsrfTokenOutcome,
      isInvalidCsrfErrorBody,
      getCsrfToken,
      setCsrfToken,
      createUnauthorizedError: (url) => new UnauthorizedError(url),
    }),
  ],
});
```

`CreateUnauthorizedMiddlewareDeps` is `CsrfRecoveryCallbacks` (`notifyUnauthorized`, `refreshCsrfToken` returning a `CsrfRefreshOutcome`, `isInvalidCsrfErrorBody`, `createUnauthorizedError` returning an `UnauthorizedErrorLike`) plus `getCsrfToken` and `setCsrfToken`. `ChatStreamCsrfRecovery` is the same `CsrfRecoveryCallbacks`, so one object can serve both transports.

### createBudgetHeaderMiddleware

Generated-client `Middleware` factory that attaches `X-DIAL-BUDGET` to every request while the host holds a picked DIAL Core budget (package). `getBudget` is read on every request; `null` adds no header. The chat-api BFF validates the header and forwards it only on the routes that reach a deployment.

The header name is exported as `BUDGET_HEADER` (`'X-DIAL-BUDGET'`), for a host that sets it on its own requests.

```ts
import { createBudgetHeaderMiddleware } from '@epam/ai-dial-chat-hooks';

const config = new Configuration({
  basePath: '',
  credentials: 'include',
  middleware: [createBudgetHeaderMiddleware({ getBudget: getSelectedBudget })],
});
```

### createFilesApiClient

Builds the DIAL files API wrapper functions (`listFiles`, `uploadFile`, `downloadFile`, `copyFiles`, …) over an already-configured generated `FilesApi` instance and an injected progress-reporting upload function.

```ts
import { createFilesApiClient } from '@epam/ai-dial-chat-hooks';

const files = createFilesApiClient(filesApi, uploadFileWithProgress);
```

### createUploadFileWithProgress

Builds a progress-reporting file-upload function backed by `XMLHttpRequest`, parameterized by the host's CSRF state, unauthorized callback, and upload URL.

```ts
import { createUploadFileWithProgress } from '@epam/ai-dial-chat-hooks';

const uploadFileWithProgress = createUploadFileWithProgress({
  getCsrfToken,
  setCsrfToken,
  notifyUnauthorized,
  createUnauthorizedError: (url) => new UnauthorizedError(url),
  uploadUrl: '/api/v1/files',
});
```

The optional `bodyEncoding` dep (`UploadBodyEncoding`) selects how the request carries the file; it must match what the endpoint at `uploadUrl` accepts:

| Member                                   | Request                                                                                                                                                                                                                   |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `UploadBodyEncoding.Multipart` (default) | `POST uploadUrl` with a `FormData` body carrying `file`, `bucket`, `path` and, when set, `uploadMode`                                                                                                                     |
| `UploadBodyEncoding.Raw`                 | `PUT uploadUrl?bucket=…&path=…` (plus `uploadMode` when set and `contentType` when `file.type` is non-empty) with `Content-Type: application/octet-stream` and the `File` itself as the body, so the server can stream it |

Progress, abort, CSRF and `401` handling are the same for both.

```ts
import {
  UploadBodyEncoding,
  createUploadFileWithProgress,
} from '@epam/ai-dial-chat-hooks';

const uploadFileWithProgress = createUploadFileWithProgress({
  getCsrfToken,
  setCsrfToken,
  notifyUnauthorized,
  createUnauthorizedError: (url) => new UnauthorizedError(url),
  uploadUrl: '/api/v1/files/content',
  bodyEncoding: UploadBodyEncoding.Raw,
});
```

### createChatStreamApi

Builds the streamed-completion transport (`streamCompletion`/`stopCompletion`), parameterized by the host's CSRF state, completions base path, and optional timezone and language resolvers.

```ts
import { createChatStreamApi } from '@epam/ai-dial-chat-hooks';

const { streamCompletion, stopCompletion } = createChatStreamApi({
  getCsrfToken,
  setCsrfToken,
  completionsBasePath: '/api/v1/conversations',
  getTimezone: getBrowserTimezone,
  getLanguage: () => i18n.language,
});
```

`getBudget?: () => string | null` is read when each request starts; a non-null value is sent as the `X-DIAL-BUDGET` request header on `POST .../completions` (the chat-api BFF validates it and forwards it to DIAL Core), and `null` or an absent resolver omits the header. `stopCompletion` never sends it. For project conversations, `createProjectConversationDataSource` accepts `getBudget` in its `stream` option.

`csrfRecovery?: ChatStreamCsrfRecovery` makes `streamCompletion` and `stopCompletion` survive a stale CSRF token (a session recreated by a re-login or another tab). It takes the same four callbacks as `createUnauthorizedMiddleware` — `refreshCsrfToken`, `isInvalidCsrfErrorBody`, `notifyUnauthorized`, `createUnauthorizedError`. They may be methods of a class instance: the transport calls them on the object it receives. A `401` on the first attempt calls `notifyUnauthorized` and reports the error from `createUnauthorizedError` the same way. When the endpoint answers `403` with a body `isInvalidCsrfErrorBody` accepts, the transport refreshes the token (reusing one a concurrent request already rotated) and replays the request once; an `'unauthorized'` refresh, or a replay that is still rejected (invalid-CSRF `403` or `401`), calls `notifyUnauthorized` and reports the error from `createUnauthorizedError` through `onError` (a stop request rejects with it); a `'failed'` refresh leaves the generic transport error. A request the caller aborted (`signal`) reports nothing, whichever way the refresh ended. Without `csrfRecovery` that `403` and `401` are generic transport errors. `createProjectConversationDataSource` accepts it in its `stream` option.

`getLanguage`, like `getTimezone`, is resolved per request; a non-empty value is sent as the `X-Lang` request header on `POST .../completions` (validated by the chat-api BFF and forwarded to DIAL Core for language-sensitive tools), and an absent value omits the header.

`streamCompletion` reports a `409` from the completions endpoint as a `GenerationConflictError` (message defaulting to `DEFAULT_GENERATION_CONFLICT_MESSAGE`) rather than a generic transport error, so callers can present it as an expected state — the conversation is already generating, typically in another browser tab of the same session. `useConversationStream` uses that distinction to show its `generationConflictMessage`. Both the error class and the default message are exported:

```ts
import {
  DEFAULT_GENERATION_CONFLICT_MESSAGE,
  GenerationConflictError,
} from '@epam/ai-dial-chat-hooks';

onError: (error: Error) => {
  if (error instanceof GenerationConflictError) {
    showNotice(t('chat.generationConflict'));
  }
};
```

An in-band `data: {"error":{"message":…}}` chunk — DIAL Core itself reporting a failure mid-stream — is reported as a `StreamUpstreamError`, whose `message` is upstream text intended for the user. A network-level failure — a rejected `fetch`, or a stream that breaks mid-read after a 2xx response — is reported as a `StreamInterruptedError` whose `cause` is the original error, and so is a stream that receives no byte (keepalive comments included) for `idleTimeoutMs`, which defaults to `DEFAULT_STREAM_IDLE_TIMEOUT_MS` (45 s) and is re-checked immediately on `visibilitychange`, `online` and `pageshow`. Every other failure (a non-OK status other than `409`, a missing body) stays a plain `Error` with technical detail. `useConversationStream` shows a `StreamUpstreamError`'s text on the message bubble and replaces any other non-conflict error with `''`, so a custom `ConversationStreamTransport` must raise `StreamUpstreamError` for upstream text it wants the user to see:

```ts
import { StreamUpstreamError } from '@epam/ai-dial-chat-hooks';

options.onError(new StreamUpstreamError('Rate limit exceeded'));
```

A custom transport that raises `StreamInterruptedError` for a lost connection opts into the hook's recovery; one that never raises it keeps the plain error behaviour. The idle timeout can be tuned per host:

```ts
import {
  createChatStreamApi,
  DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  StreamInterruptedError,
} from '@epam/ai-dial-chat-hooks';

const chatStreamApi = createChatStreamApi({
  getCsrfToken,
  setCsrfToken,
  completionsBasePath: '/api/v1/conversations',
  idleTimeoutMs: DEFAULT_STREAM_IDLE_TIMEOUT_MS * 2,
});

options.onError(new StreamInterruptedError(new TypeError('Failed to fetch')));
```

### Stop and the end of a generation

`handleStop` sends one stop request per generation: repeated clicks while the request is outstanding or after it was accepted send nothing further, and a failure other than `404` re-enables Stop. When the transport rejects with a `StopCompletionError` whose `status` is `404` — the backend had no active generation to stop because it had just ended, was already being stopped, or was never sent — the hook stays silent if the generation has ended locally or ends within 2 seconds, and calls `onStopError` only if the generation keeps running past that window. `createChatStreamApi` throws `StopCompletionError` for every non-OK stop response, so a custom `ConversationStreamTransport` should do the same to get this behaviour:

```ts
import { StopCompletionError } from '@epam/ai-dial-chat-hooks';

const stopCompletion: ConversationStreamTransport['stopCompletion'] = async (
  params,
) => {
  const response = await fetch('/api/v1/conversations/completions/stop', {
    method: 'POST',
    body: JSON.stringify(params),
  });
  if (!response.ok) throw new StopCompletionError(response.status);
};
```

### getApiErrorDetails / getApiErrorMessage / getApiErrorStatus / isConversationNotFoundError

Host-agnostic API error/trace-ID normalization. Works identically for a generated-client `ResponseError` or any host's own raw-fetch request-error shape.

```ts
import { getApiErrorDetails } from '@epam/ai-dial-chat-hooks';

const { status, message, traceId, code, field, upstreamCode, upstreamMessage } =
  await getApiErrorDetails(error);
```

Besides `status`, `message` and `traceId`, the result carries the body's `code`
(a stable domain code), `field` (what the error is about: a form field, or a
file name for a file rejection), `upstreamCode` and `upstreamMessage` (the code and
reason of the service behind the API, when the API forwards them). Each is
present only when the body holds it as a non-empty string. The library passes
them through untouched — translating a code or deciding to display upstream
text stays with the host.

## Locale Utilities

### getAcceptInvitationErrorItemName

`getAcceptInvitationErrorItemName(error)` resolves the shared item's title that
a refused `acceptInvitation` call carries in its `AcceptInvitationErrorDto` body,
or `undefined` when the error is not a `ResponseError`, the body is not JSON or
the title is empty. The response is cloned, so the body stays readable. Available
from the root and `./utils`. `resolveAcceptShareInvitationError` (see
[useAcceptShareInvitation](#useacceptshareinvitation)) already calls it.

```ts
import { getAcceptInvitationErrorItemName } from '@epam/ai-dial-chat-hooks';

const itemName = await getAcceptInvitationErrorItemName(error);
```

### toBaseLocale / resolveLocalizedText / appendLocaleCode

Resolves DIAL Core's `LocalizedText` shape (a plain string, or a map of locale code to translated value) to a single display string, with base-language and primary-locale fallback.

```ts
import { resolveLocalizedText } from '@epam/ai-dial-chat-hooks';

resolveLocalizedText({ en: 'Name', fr: 'Nom' }, 'fr-FR', 'en'); // 'Nom'
```

### composeLocalePayload / decomposeLocalizedFields / buildAdditionalLocaleOptions

Round-trips a deployment-creation form's "Add locale" popup entries against DIAL Core's `LocaleTextEntryDto[]` write payload, and builds the popup's selectable locale options. `buildAdditionalLocaleOptions(codes, primaryLocale, formatLabel?)` drops the exact `primaryLocale` match (so `en-GB` stays next to `en`) and labels each option with `formatLabel`, which defaults to `code.toUpperCase()`. The host supplies the codes and any language-name resolver; the lib reads no configuration.

```ts
import {
  buildAdditionalLocaleOptions,
  composeLocalePayload,
  decomposeLocalizedFields,
} from '@epam/ai-dial-chat-hooks';

const payload = composeLocalePayload(otherLocales, 'en'); // LocaleTextEntryDto[] | undefined
const rows = decomposeLocalizedFields(displayName, description, 'en');
const options = buildAdditionalLocaleOptions(['en', 'de'], 'en'); // [{ code: 'de', label: 'DE' }]
const named = buildAdditionalLocaleOptions(['de'], 'en', resolveLanguageName);
```

## Shared Utilities

### formatCalendarDate / padTwoDigits

`formatCalendarDate` formats a Unix timestamp (ms) as a locale-formatted calendar date; `padTwoDigits` pads a number or numeric string to at least 2 digits.

```ts
import { formatCalendarDate } from '@epam/ai-dial-chat-hooks';

formatCalendarDate(Date.now()); // e.g. '26/8/2026'
```

### getBrowserTimezone

Resolves the browser's current IANA timezone (`Intl.DateTimeFormat().resolvedOptions().timeZone`), or `undefined` if detection fails or the browser reports ICU's `Etc/Unknown` placeholder (a system zone it cannot map to an IANA name).

```ts
import { getBrowserTimezone } from '@epam/ai-dial-chat-hooks';

getBrowserTimezone(); // e.g. 'Europe/Warsaw'
```

### getTimezoneOptions / findTimezoneOption

`getTimezoneOptions({ now?, locale? })` returns every selectable IANA zone as a `ScheduledTaskTimezoneOption` (from `@epam/ai-dial-scheduled-tasks`), sorted by UTC offset and then by identifier. The list is `Intl.supportedValuesOf('timeZone')` plus `UTC` (engines may omit it), with legacy names such as `Asia/Calcutta` shown under their current name (`Asia/Kolkata`). Offsets and the current abbreviation are read at `now`; the abbreviation is the first letters-only short name `Intl` gives for `locale`, then English (`en-GB`, `en-US`) — so Berlin reads `CET` even in an `en-US` browser, whose own short name is `GMT+1` — and is absent when no locale has one. `searchTerms` also hold the January and July abbreviations and the long names (`Central European Time`, `Central European Summer Time`), so `CET`, `CEST` or `central europe` finds the zone in any month. `findTimezoneOption(options, id)` returns the row for an id, including a legacy or aliased one, or `undefined`. Available from the root and `./scheduled-tasks`.

```ts
import { getBrowserTimezone } from '@epam/ai-dial-chat-hooks/utils';
import {
  findTimezoneOption,
  getTimezoneOptions,
} from '@epam/ai-dial-chat-hooks/scheduled-tasks';

const options = getTimezoneOptions({ locale: 'en-GB' }); // [{ id: 'Pacific/Pago_Pago', offsetLabel: 'GMT-11:00', ... }, ...]
const browserZone = findTimezoneOption(options, getBrowserTimezone())?.id;
```

### applyThemeColors / getOsPreferredTheme / ColorScheme

`applyThemeColors(element, colors?)` writes each entry of `colors` to `element` as a `--<key>` custom property, first removing the properties its previous call wrote to that same element — so switching to a theme that declares fewer keys does not keep the old theme's values. Called without `colors`, it only removes them. Properties it never wrote are left alone. `getOsPreferredTheme()` returns `ColorScheme.Dark` or `ColorScheme.Light` from the `prefers-color-scheme` media query. Available from the root and `./utils`.

```ts
import {
  applyThemeColors,
  ColorScheme,
  getOsPreferredTheme,
} from '@epam/ai-dial-chat-hooks/utils';

const themeId = getOsPreferredTheme(); // ColorScheme.Dark | ColorScheme.Light
const theme = themes.find(({ id }) => id === themeId);

applyThemeColors(document.documentElement, theme?.colors);
```

### apSchedulerDayToJsDay / jsDayToApSchedulerDay

Converts between DIAL Scheduler's APScheduler weekday convention (Monday=0..Sunday=6) and JS `Date`'s weekday convention (Sunday=0..Saturday=6).

```ts
import { apSchedulerDayToJsDay } from '@epam/ai-dial-chat-hooks';

apSchedulerDayToJsDay(0); // 1 (Monday -> JS Monday)
```

### safeDecodeURI / safeDecodeURIComponent / getResourceDisplayName / stripSurroundingSlashes / stripTrailingSlashes

`safeDecodeURI`/`safeDecodeURIComponent` decode a URI-encoded path segment, returning the original string unchanged if decoding fails; `getResourceDisplayName` turns a DIAL Core resource url into a display name: the last path segment, without a trailing `__version`, percent-decoded (a name without a version is returned whole); `stripSurroundingSlashes` strips leading and trailing slashes from a path segment, and `stripTrailingSlashes` strips trailing ones only.

```ts
import {
  getResourceDisplayName,
  safeDecodeURI,
  stripSurroundingSlashes,
  stripTrailingSlashes,
} from '@epam/ai-dial-chat-hooks';

safeDecodeURI('My%20File.txt'); // 'My File.txt'
getResourceDisplayName('applications/bucket/Team/My%20Agent__1.0.0'); // 'My Agent'
stripSurroundingSlashes('/reports/'); // 'reports'
stripTrailingSlashes('/reports//'); // '/reports'
```

### isCustomAppSchema / isQuickAppSchema

Classifies an application schema as the custom-app (code app) schema, or as a Quick App 2.0 schema.

```ts
import { isCustomAppSchema } from '@epam/ai-dial-chat-hooks';

isCustomAppSchema({ id: 'custom_app' }); // true
```

### getRunnerSchemas

Returns the application schemas (runners) that create schema-based apps: unique by `id`, with id-less entries and the custom-app schema removed. It accepts any schema shape with an optional `id` and `displayName` and returns the same objects. `useCatalogEditNavigation` builds one Create option per returned schema that its `canCreateSchema` allows.

```ts
import { getRunnerSchemas } from '@epam/ai-dial-chat-hooks';

getRunnerSchemas([
  { id: 'quickapps2', editorUrl: 'https://editor.example/quickapps' },
  { id: 'mind-map' },
  { id: 'mind-map' },
  { id: 'custom_app', editorUrl: 'https://editor.example/custom' },
]); // [{ id: 'quickapps2', … }, { id: 'mind-map' }]
```

### isValidAbsoluteUrl / parseFeaturesData / isValidFeaturesData

Validation helpers for a custom application's `featuresData` JSON field: `isValidAbsoluteUrl` checks a well-formed `http(s)://` URL, `parseFeaturesData` parses the field, and `isValidFeaturesData` checks it contains only the allowed keys (`rate_endpoint`, `configuration_endpoint`).

```ts
import { isValidFeaturesData } from '@epam/ai-dial-chat-hooks';

isValidFeaturesData('{"rate_endpoint": "https://example.com/rate"}'); // true
```

### parseExternalServiceUrl / buildExternalServiceScopeId / getExternalServiceFallbackName

Splits/rebuilds the scope id an `external-service/signin` event carries (`applications/{bucket}/{app}/external_services/{name}`), and derives a fallback display name from the raw service name.

```ts
import { parseExternalServiceUrl } from '@epam/ai-dial-chat-hooks';

parseExternalServiceUrl('applications/bucket/app/external_services/jira');
// { appId: 'applications/bucket/app', serviceName: 'jira' }
```

### Client-channel interaction events

DIAL Core asks the user to sign in mid-completion through client-channel RPC requests on the `subscribe` SSE stream. `ClientChannelRpcRequest` is that request's shape, and `TOOLSET_SIGNIN_METHOD` (`'toolset/signin'`) and `EXTERNAL_SERVICE_SIGNIN_METHOD` (`'external-service/signin'`) are the two method names a host answers. `PendingSigninEvent` — a union of `PendingToolsetSigninEvent` and `PendingExternalServiceSigninEvent`, told apart by `PendingSigninEventKind` — is a request the host has queued while it waits for the user to sign in or decline. Available from the root and `./utils`.

`RESOURCE_CONSENT_METHOD` (`'resource/consent'`) identifies a question about the
user's DIAL resources. `parseResourceConsentEvent` validates a
`ClientChannelRpcRequest` and returns `PendingResourceConsentEvent` or `null`.
It preserves the RPC `id`, takes `askingAppId` from everything before its last
slash, and takes `application` from the non-empty `params.application` string.
`PendingClientChannelEvent` is the union of that question and `PendingSigninEvent`;
`isResourceConsentEvent` narrows it. Filter consent questions out before passing
the pending list to `useSigninInterrupt`. These exports are available through
`./utils`. Refusal applies only to the current questions; the host can deliver
a new question immediately, without a cooldown.

`shouldAutoDenyResourceConsent(event)` enforces exact equality between the target
`application` and `askingAppId`. `isResourceConsentReportExpired(status)` identifies
terminal report `4xx` statuses, excluding retryable `408` and `429`. The provider
and headless hook share these helpers through `./utils`.

`resolveConsentApplicationOrigin(applicationId, userBucket)` is available through
`./external-services`. It returns the catalog's `ResourceConsentOrigin`: `Own`
for the user's bucket, `Published` for `public`, `Administrators` for an id
without `applications/`, and `Shared` for another or unknown bucket. No request
or user lookup runs inside this pure resolver.

```ts
import {
  EXTERNAL_SERVICE_SIGNIN_METHOD,
  parseExternalServiceUrl,
  PendingSigninEventKind,
  TOOLSET_SIGNIN_METHOD,
  type ClientChannelRpcRequest,
  type PendingSigninEvent,
} from '@epam/ai-dial-chat-hooks/utils';

const toPendingEvent = (
  request: ClientChannelRpcRequest,
): PendingSigninEvent | undefined => {
  const url = String(request.params?.url ?? '');
  if (request.method === TOOLSET_SIGNIN_METHOD) {
    return {
      kind: PendingSigninEventKind.Toolset,
      id: request.id,
      toolsetId: url,
    };
  }
  const service =
    request.method === EXTERNAL_SERVICE_SIGNIN_METHOD
      ? parseExternalServiceUrl(url)
      : undefined;
  return service
    ? {
        kind: PendingSigninEventKind.ExternalService,
        id: request.id,
        ...service,
      }
    : undefined;
};
```

### useResourceConsentInterrupt

Available from `@epam/ai-dial-chat-hooks/external-services`, this headless hook
groups `PendingResourceConsentEvent` questions by asking application and merges
their correlation ids into `ResourceConsentInterruptRow.eventIds`. It loads each
row's `ResourceConsentStatus` once through an injected, cancellable `getConsent`
callback. `access` comes from the star entry, or defaults to read/write.

The hook also enforces self-consent before loading or grouping: foreign targets
are reported denied without a row or grant. Valid rows use `id`
as the single canonical application identity for status reads and grants.

`UseResourceConsentInterruptOptions` takes `pendingEvents`, `channelId`,
`getConsent`, `grantConsent`, `reportEvent` and an
optional `getApplicationName` for announcements. It configures no API client and
owns no persistent storage. A channel replacement cancels reads and isolates
late actions from the replacement's questions.

`UseResourceConsentInterruptResult` exposes memoized `rows`, `announcement` and
stable `allow`, `refuse`, `retryLoad`, `retryReport`, `declineAll` actions. Allow
grants first, then reports success; grant failure reports denied. Refuse reports
denied for the current questions without suppressing later requests. Questions
arriving while denial is reporting or awaiting Retry remain undecided in a
separate queue. Once the declined reports finish, the queued questions form a
fresh row with reloaded access details and enabled Allow/Decline actions. Retry
never applies the earlier denial to those queued ids. Skip-all
denies idle rows. Report `4xx`, except `408` and `429`, resolves the
row as expired; network, timeout, rate-limit and server failures retain only
outstanding ids for a report-only retry that
never repeats the grant. The host report callback must also release its pending
event on terminal `4xx`, excluding `408` and `429`.

Resolved ids suppress duplicate delivery only while the corresponding request
remains in `pendingEvents`. Once it leaves, a later question may reuse the same
id on the same channel and receives a fresh row and status read. A report that
finishes after its request leaves does not retain the id.

Rows expose `id`, `access`, `isAdminConsented`, `isLoading`, `loadError`,
`isProcessing`, `isReportRetry`, and `error` alongside their ids. Load/report
errors use `ResourceConsentRowError`. `ResourceConsentAnnouncement` carries a
name and `ResourceConsentAnnouncementKind` (`Allowed`, `Refused`, `Expired`,
`GrantFailed`) for the host to translate.

### ExternalServiceAuthType / ExternalServiceAuthStatus / ExternalServiceCredentialsLevel

The external-service auth enums `useExternalServiceLogin` takes and compares: the authentication method (`None`, `ApiKey`, `OAuth`, `DialNative`), the sign-in state DIAL Core reports per credentials level (`SignedIn`, `SignedOut`, `Failed` — the values of `GetExternalServiceResponseDto`'s `*AuthStatus` fields), and the level credentials belong to (`Global`, `Application`, `User`). Available from the root and `./external-services`.

```ts
import { ExternalServiceAuthStatus } from '@epam/ai-dial-chat-hooks';

const isSignedIn =
  service.userLevelAuthStatus === ExternalServiceAuthStatus.SignedIn;
```

### useSigninInterrupt

Resolves pending `toolset/signin` and `external-service/signin` client-channel events
(`PendingSigninEvent`) into dialog rows and runs their login, decline and result
reporting. It fetches metadata missing from `toolsets` once per resource (the fallback
name renders meanwhile), auto-reports `success` for a `NONE`-auth external service,
reports `success` for sibling events on the same resource and credentials level after a
login, always logs in with `forceStale: true`, and calls `refetchToolsets` before
reporting a toolset login. `login` stays synchronous up to the login call, so an OAuth
popup opens inside the click. A failed attempt leaves the event pending with a
`SigninInterruptRowError` (`LoginFailed`, `PopupBlocked`, `DeclineFailed`,
`AdminConsentRequired`, `OfflineUnavailable`); a cancelled login returns the row to
`SigninInterruptRowStatus.Idle` without one. `announcement`
(`SigninInterruptAnnouncementKind.LoginSucceeded` / `Declined` plus the resource name)
carries the latest resolution for a status region. `resolvedRows`
(`SigninInterruptResolvedRow`: the announcement's `kind` and `name` plus a session
`id`) lists the requests resolved since the dialog opened, one per resolved event —
a login that also resolves sibling events adds one row for each — and clears once
nothing is pending. A row's `isLoggingIn` is `true` while its own login or a Log in
all step runs, and `false` while it is declined or its report is retried, so a
host can show an OAuth waiting state only for a login. A row's `canStopLogin` is
`true` while its own OAuth login (toolset or external service) waits for its
window — never for an API-key or DIAL-native login or a Log in all step, and no
longer once the login has resolved. `decline` on such a row aborts the login,
which closes the window, drops its outcome and reports only `denied`; unmounting
the hook aborts every waiting login too. `offlineUsageConsent` defaults to
`true`; `isOfflineUsageConsentShown` is `true` while any row uses an API key or OAuth.
Every success report is awaited per event id. With `channelId`, every report is bound to
the channel current when its login started (`reportEvent` then receives it as the third
argument). A report that fails after a successful login leaves its row with
`SigninInterruptRowError.ReportFailed` and `isReportRetry`; `retryReport(eventId)`
resends only that report.

**Log in all.** With `isBulkLoginEnabled` and at least two distinct toolset targets
(toolset id and credentials level, with resolved metadata), `canLogInAll` is `true`.
`logInAll` refuses to start while a target's API key is empty — it sets
`SigninInterruptRowError.ApiKeyRequired` and an `apiKeyFocusRequest` — and otherwise
snapshots the targets and the offline-use consent, opens one window through
`createBatchSession` (typically `useToolsetLogin().createBatchSession`) synchronously, and
runs API-key targets first, then OAuth targets, one at a time. A failed step keeps its row
error and the run moves on; a lost window pauses the run (`run.phase` is
`SigninInterruptRunPhase.Paused`) until `continueRun`, which opens a replacement inside
the click. Each target is logged out at most once per run, and a success that arrives
after its step looked lost confirms it. `stopRun` ends the run without declining anything;
`declineAll`, losing `isBulkLoginEnabled`, a changed `channelId` and unmounting stop it too.
While a run is active every row has `isLoginDisabled`.

The hook never constructs a client and holds no copy: the host passes its configured
fetch, login and report operations and the locales, and maps errors and announcements
to its own strings. `SigninInterruptDialog` from `@epam/ai-dial-catalog` renders the
rows. Available from the root and `./external-services`, together with `SigninRowInfo`,
`SigninInterruptRow`, `SigninInterruptAnnouncement`, `SigninInterruptResolvedRow`,
`UseSigninInterruptOptions`, `UseSigninInterruptResult` and the row helpers
`resolveToolsetSigninRowInfo`, `resolveExternalServiceSigninRowInfo`,
`getSigninEventResourceKey` and `resolveOAuthProviderName`. `SigninRowInfo`
carries the resource's `iconUrl` (toolsets only) and an `oauthProviderName` that
`resolveOAuthProviderName` derives from the authorization endpoint's host: a
brand for the few domains that do not spell it (`login.microsoftonline.com` →
`Microsoft`, `github.com` → `GitHub`), otherwise the capitalized registrable
domain label (`mcp.notion.com` and `login.notion.co.uk` → `Notion`), the bare host
for a single-label host, a bare public suffix or an IP address, and `undefined`
for a missing or invalid URL.

```tsx
import {
  useExternalServiceLogin,
  useSigninInterrupt,
} from '@epam/ai-dial-chat-hooks/external-services';
import { useToolsetLogin } from '@epam/ai-dial-chat-hooks/oauth';

const { login: loginToolset } = useToolsetLogin(toolsetLoginOptions);
const { login: loginExternalService } = useExternalServiceLogin(
  externalServiceLoginOptions,
);
const { rows, announcement, login, decline, declineAll, changeApiKey } =
  useSigninInterrupt({
    pendingEvents,
    toolsets,
    activeLocale: language,
    primaryLocale: 'en',
    getToolset, // (toolsetId) => Promise<DialToolsetDto>
    getExternalService, // (appId, serviceName) => Promise<GetExternalServiceResponseDto>
    loginToolset,
    loginExternalService,
    refetchToolsets,
    reportEvent, // (eventId, 'success' | 'denied', channelId?) => Promise<unknown>
  });

// Log in all: opt in and supply the batch window factory.
const { createBatchSession } = useToolsetLogin(toolsetLoginOptions);
const { canLogInAll, logInAll, run, continueRun, stopRun, retryReport } =
  useSigninInterrupt({
    ...signinOptions,
    channelId,
    isBulkLoginEnabled: true,
    createBatchSession,
  });
```

## OAuth Popup Flow

Host-agnostic OAuth authorization-code popup orchestration. Three resource kinds share this machinery — toolsets, an application's external services, and Scheduled Tasks offline-credentials consent — which is why the module is named for the concern rather than for toolsets.

The module imports only browser APIs, `@epam/ai-dial-chat-shared`, and `@epam/ai-dial-chat-api-client` **types**. It knows no application route: every entry point that needs the callback location takes a `callbackPath` string supplied by the host.

### OAuth enums and models

| Name                                | Kind      | Purpose                                                                                                 |
| ----------------------------------- | --------- | ------------------------------------------------------------------------------------------------------- |
| `ToolsetAuthTypes`                  | enum      | `NONE` / `API_KEY` / `OAUTH` — the mechanism a toolset requires.                                        |
| `ToolsetAuthStatus`                 | enum      | `SIGNED_IN` / `SIGNED_OUT` / `FAILED` — sign-in state for one credentials level.                        |
| `ToolsetCredentialsLevel`           | enum      | `GLOBAL` / `USER` / `APP` — scope the submitted credentials apply to.                                   |
| `WithLogin`                         | enum      | `with-login` / `without-login` / `with-config`.                                                         |
| `OAuthResourceKind`                 | enum      | `toolset` / `external-service` / `offline-credentials`.                                                 |
| `ToolsetOAuthInitiationResultType`  | enum      | `started` / `blocked` / `invalid-config`.                                                               |
| `ToolsetOAuthResultType`            | enum      | `success` / `failure` / `cancelled`.                                                                    |
| `ToolsetOAuthFailureReason`         | enum      | `missing-code` / `missing-redirect-state` / `state-mismatch` / `login-request-failed`.                  |
| `ToolsetOAuthChannelControlType`    | enum      | `result-acknowledged` — the opener's consumption acknowledgement.                                       |
| `ToolsetOAuthCallbackQuery`         | enum      | `toolsetOAuthResult` / `toolsetOAuthFailureReason` — query keys written into the callback popup URL.    |
| `TOOLSET_REDIRECT_STATE_KEY`        | const     | `sessionStorage` key the redirect state is written under, inside the popup.                             |
| `ToolsetOAuthSettings`              | interface | `clientId` / `authorizationEndpoint` / `scopes` / `codeChallenge` / `codeChallengeMethod` / `resource`. |
| `ToolsetOAuthSettingsSource`        | interface | Public OAuth fields of a DIAL Core auth-settings DTO, as `toToolsetOAuthSettings` reads them.           |
| `ToolsetRedirectState`              | interface | State handed to the popup: `toolsetId`, `credentialsLevel`, `redirectUri`, `state`, `resourceKind`.     |
| `ToolsetOAuthInitiationResult`      | type      | Discriminated result of opening/navigating the popup.                                                   |
| `ToolsetOAuthResult`                | type      | Discriminated result resolved to the initiating tab.                                                    |
| `ToolsetOAuthChannelMessage`        | type      | Non-secret success/failure message posted by the callback.                                              |
| `ToolsetOAuthResultAcknowledgement` | interface | Control message confirming the opener consumed a result.                                                |

These declarations live in the package rather than being copied per host: TypeScript string enums are nominal, so a structurally identical host-side copy would not type-check against a lib signature that names the enum.

```ts
import {
  OAuthResourceKind,
  TOOLSET_REDIRECT_STATE_KEY,
  ToolsetCredentialsLevel,
  type ToolsetRedirectState,
} from '@epam/ai-dial-chat-hooks';

const redirectState: ToolsetRedirectState = {
  toolsetId: 'toolsets/public/jira',
  credentialsLevel: ToolsetCredentialsLevel.User,
  resourceKind: OAuthResourceKind.Toolset,
};

popup.sessionStorage.setItem(
  TOOLSET_REDIRECT_STATE_KEY,
  JSON.stringify(redirectState),
);
```

### encodeToolsetId / decodeToolsetId / normalizeToolsetId / isPublicToolsetId / resolveToolsetCredentialsLevel / selectToolsetAuthStatus

`encodeToolsetId` percent-encodes each `/`-separated segment of a toolset id so it satisfies the backend's id pattern, keeping `/` as a literal separator — the counterpart of `encodeDeploymentId` on the applications side. `decodeToolsetId` inverts it, passing a malformed percent-encoded segment through unchanged rather than throwing, since it decodes externally-sourced ids. `normalizeToolsetId` decodes then re-encodes, which is idempotent whether the id it receives is already percent-encoded or raw — use it instead of `encodeToolsetId` at a boundary that cannot guarantee which form it gets (e.g. a `postMessage` payload from an embedded iframe), since encoding an already-encoded id a second time double-escapes it and the backend only ever undoes one layer. `isPublicToolsetId` reports whether an id lives in the org-wide `public` bucket. `resolveToolsetCredentialsLevel` resolves the level a toolset's login applies to from that same public/private convention — `User` for a public-bucket toolset, `Global` otherwise — so every login surface (the sign-in-interrupt dialog, the QuickApps editor iframe bridge, `useToolsetLogin`) picks the same level for the same toolset. `selectToolsetAuthStatus` then picks the matching `userLevelAuthStatus`/`globalAuthStatus` field off a toolset's `authSettings` for that level.

```ts
import {
  decodeToolsetId,
  encodeToolsetId,
  isPublicToolsetId,
  normalizeToolsetId,
  resolveToolsetCredentialsLevel,
  selectToolsetAuthStatus,
} from '@epam/ai-dial-chat-hooks';

encodeToolsetId('toolsets/b/My Toolset__1.0.0');
// 'toolsets/b/My%20Toolset__1.0.0'

decodeToolsetId('toolsets/b/My%20Toolset__1.0.0');
// 'toolsets/b/My Toolset__1.0.0'

normalizeToolsetId('toolsets/b/My Toolset__1.0.0');
// 'toolsets/b/My%20Toolset__1.0.0' (same result for either input form)
normalizeToolsetId('toolsets/b/My%20Toolset__1.0.0');
// 'toolsets/b/My%20Toolset__1.0.0'

isPublicToolsetId('toolsets/public/jira__1.0.0'); // true

const credentialsLevel = resolveToolsetCredentialsLevel(
  'toolsets/b/jira__1.0.0',
); // ToolsetCredentialsLevel.Global

selectToolsetAuthStatus(toolset.authSettings, credentialsLevel);
// toolset.authSettings?.globalAuthStatus
```

### getToolsetFallbackName

`getToolsetFallbackName(toolsetId)` returns a display name for a toolset whose metadata has not loaded: the last path segment, without its `__version` suffix, percent-decoded (kept as is when it is not valid encoding); it is `getResourceDisplayName` for a toolset id. Available from the root and `./oauth`.

```ts
import { getToolsetFallbackName } from '@epam/ai-dial-chat-hooks/oauth';

getToolsetFallbackName('toolsets/bucket/My%20Toolset__1.0.0'); // 'My Toolset'
```

### getToolsetRedirectUri / buildToolsetAuthorizeUrl / toToolsetOAuthSettings

`getToolsetRedirectUri` resolves the host's own callback path against `window.location.origin`. `buildToolsetAuthorizeUrl` builds an authorization-code URL carrying `response_type=code`, `client_id`, `redirect_uri` and `state`, plus `code_challenge`/`code_challenge_method`, a space-joined `scope` and the RFC 8707 `resource` when the supplied settings carry them. `resource` is the value DIAL Core stored for the client and sends on the token exchange; it is added trimmed and otherwise verbatim, and left out when blank — servers that check it on both legs reject a mismatch with `invalid_target`. It returns `null` — never throws — for a configuration that cannot produce a valid URL: a missing or blank `clientId`/`authorizationEndpoint`, an unparseable endpoint, or an endpoint whose scheme is not `http:`/`https:` (so `javascript:` and `data:` URLs never reach the popup). Plain `http:` is accepted for any host.

**Parameters** (`buildToolsetAuthorizeUrl`):

| Name          | Type                   | Description                                                              |
| ------------- | ---------------------- | ------------------------------------------------------------------------ |
| `auth`        | `ToolsetOAuthSettings` | OAuth client settings. A wider host form model is accepted structurally. |
| `redirectUri` | `string`               | Absolute callback URI, typically from `getToolsetRedirectUri`.           |
| `state`       | `string`               | Per-flow CSRF state, which also doubles as the flow id.                  |

```ts
import {
  buildToolsetAuthorizeUrl,
  getToolsetRedirectUri,
} from '@epam/ai-dial-chat-hooks';

const redirectUri = getToolsetRedirectUri('/auth/toolset-signin');
const url = buildToolsetAuthorizeUrl(
  {
    clientId: 'client',
    authorizationEndpoint: 'https://auth.example.com/authorize',
    scopes: ['read', 'write'],
    resource: 'https://mcp.example.com/mcp',
  },
  redirectUri,
  crypto.randomUUID(),
);
```

`toToolsetOAuthSettings(source?)` maps the public OAuth fields of a toolset's `authSettings` or an external service's metadata (`clientId`, `authorizationEndpoint`, `scopesSupported`, `codeChallenge`, `codeChallengeMethod`, `resource`) onto `ToolsetOAuthSettings`, so every login entry point passes the same fields; an absent source yields all-`undefined` settings. Available from the root and `./oauth`.

```ts
import { toToolsetOAuthSettings } from '@epam/ai-dial-chat-hooks';

await login({
  toolsetId: toolset.id,
  credentialsLevel,
  authenticationType: ToolsetAuthTypes.OAuth,
  oauthSettings: toToolsetOAuthSettings(toolset.authSettings),
});
```

### openToolsetOAuthPopup / navigateToolsetOAuthPopup / initiateOAuthLogin

`openToolsetOAuthPopup` opens a blank, same-origin popup. Call it as the very first synchronous statement of a click handler, before any `await` — that ordering is what makes a blocked popup detectable and keeps the browser treating the open as user-triggered.

`initiateOAuthLogin` is the one-shot path for a config already known synchronously: it validates the config, opens the popup, writes the redirect state into **the popup's own** `sessionStorage`, sets the popup's `opener` to `null`, and navigates it to the provider. `navigateToolsetOAuthPopup` is the deferred path for a config that can only be fetched after the popup is open — it closes the already-open popup and returns `InvalidConfig` when no authorize URL can be built.

**Parameters** (`navigateToolsetOAuthPopup`):

| Name               | Type                      | Description                                                                  |
| ------------------ | ------------------------- | ---------------------------------------------------------------------------- |
| `popup`            | `Window`                  | The already-open blank popup.                                                |
| `auth`             | `ToolsetOAuthSettings`    | OAuth client settings.                                                       |
| `toolsetId`        | `string`                  | Resource id, or an opaque correlation id for the non-toolset resource kinds. |
| `callbackPath`     | `string`                  | The host's own OAuth callback route.                                         |
| `credentialsLevel` | `ToolsetCredentialsLevel` | Defaults to `ToolsetCredentialsLevel.User`.                                  |
| `resourceKind`     | `OAuthResourceKind`       | Defaults to `OAuthResourceKind.Toolset`.                                     |

`initiateOAuthLogin` takes `(auth, toolsetId, callbackPath, credentialsLevel?)` — same meanings, and it opens the popup itself.

```ts
import {
  initiateOAuthLogin,
  navigateToolsetOAuthPopup,
  openToolsetOAuthPopup,
  ToolsetOAuthInitiationResultType,
} from '@epam/ai-dial-chat-hooks';

// Config known up front.
const initiation = initiateOAuthLogin(
  {
    clientId: 'client',
    authorizationEndpoint: 'https://auth.example.com/authorize',
  },
  'toolsets/public/jira',
  '/auth/toolset-signin',
);
if (initiation.type === ToolsetOAuthInitiationResultType.Blocked) return;

// Config fetched after the click.
const popup = openToolsetOAuthPopup();
if (!popup) return;
const settings = await fetchSettings();
const deferred = navigateToolsetOAuthPopup(
  popup,
  settings,
  'toolsets/public/jira',
  '/auth/toolset-signin',
);
```

### getToolsetOAuthChannelName / waitForToolsetOAuthResult

`getToolsetOAuthChannelName` names the same-origin `BroadcastChannel` an OAuth flow's opener and its callback popup share. `waitForToolsetOAuthResult` resolves success, failure, or cancellation over three redundant channels: that `BroadcastChannel`, a poll of the popup's same-origin URL for the completion marker, and a focus listener on the initiating window.

Two subtleties it exists to handle. A closed popup is treated as cancelled **only** once the initiating window regains focus, never from the poll alone — cross-origin navigation can make a retained window reference report `closed` while the popup is in fact open. Because a popup's close can reach the initiating window after that focus event, the flow reads the popup once more 250 ms after each focus and counts it as cancelled if it then reads closed while the initiating document still has focus. It is one re-check, not a stretch of polls, because a provider page that severs the window reference later also reads closed while its window stays open. And the flow channel stays open past the settling tick so the consumption acknowledgement is actually delivered, which is what lets a callback popup whose `WindowProxy` was severed close itself.

**Options**:

| Name               | Type                      | Description                                                                                           |
| ------------------ | ------------------------- | ----------------------------------------------------------------------------------------------------- |
| `toolsetId`        | `string`                  | Resource id echoed back in a success result.                                                          |
| `credentialsLevel` | `ToolsetCredentialsLevel` | Credentials level echoed back in a success result.                                                    |
| `callbackPath`     | `string`                  | The route this flow's popup was opened against; a same-origin popup URL on any other path is ignored. |
| `timeoutMs`        | `number`                  | Defaults to 5 minutes, after which the popup is closed and the flow resolves cancelled.               |
| `pollIntervalMs`   | `number`                  | Defaults to `500`.                                                                                    |
| `signal`           | `AbortSignal`             | Optional. Aborting it closes the popup and resolves the flow cancelled.                               |

```ts
import {
  waitForToolsetOAuthResult,
  ToolsetCredentialsLevel,
  ToolsetOAuthResultType,
} from '@epam/ai-dial-chat-hooks';

const result = await waitForToolsetOAuthResult(popup, flowId, {
  toolsetId: 'toolsets/public/jira',
  credentialsLevel: ToolsetCredentialsLevel.User,
  callbackPath: '/auth/toolset-signin',
});

if (result.type === ToolsetOAuthResultType.Success) {
  // refresh status
}
```

### createToolsetOAuthBatchSession

The initiating tab's side of a bulk sign-in run that reuses **one** window for successive OAuth providers. `openWindow()` opens it synchronously (call it inside the click) on `callbackPath` with the run and window ids in the query; that page waits for commands. `runStep(params)` waits for the window, builds the step's `state`, authorize URL and redirect state with `buildToolsetOAuthBatchStep`, sends them on the run's same-origin `BroadcastChannel` until the window accepts, and resolves `ToolsetOAuthBatchStepOutcomeType` `Success`, `Failure` (with its reason), `WindowLost`, `InvalidConfig` or `Stopped`. The window navigates itself, so a provider that severs this tab's `WindowProxy` does not break the run. Every step's result listener stays open until `close()`: a success that arrives after its step resolved `WindowLost` reaches `onLateSuccess`, and a window that answers again while the run has none reaches `onWindowAvailable`. `showProgress` sends the upcoming target to the window. Commands carry no token, key, secret or code. Hosts usually create it through `useToolsetLogin().createBatchSession`.

**Options**: `callbackPath`, `onLateSuccess`, `onWindowAvailable`, and the timeouts `readyTimeoutMs` (30 s), `acceptTimeoutMs` (10 s), `resultTimeoutMs` (5 min), `retryIntervalMs` (500 ms) and `closeGraceMs` (5 s).

```ts
import {
  createToolsetOAuthBatchSession,
  ToolsetCredentialsLevel,
  ToolsetOAuthBatchStepOutcomeType,
} from '@epam/ai-dial-chat-hooks';

const session = createToolsetOAuthBatchSession({
  callbackPath: '/auth/toolset-signin',
});
session.openWindow(); // inside the click
const outcome = await session.runStep({
  auth: oauthSettings,
  toolsetId: 'toolsets/public/jira',
  credentialsLevel: ToolsetCredentialsLevel.User,
});
if (outcome.type === ToolsetOAuthBatchStepOutcomeType.Success) {
  // report the toolset's events
}
session.close();
```

`openToolsetOAuthBatchWindow`, `getToolsetOAuthBatchWindowUrl` and `buildToolsetOAuthBatchStep` (popup helpers) are the pieces the session uses; `ToolsetRedirectState.batch` (`ToolsetOAuthBatchCorrelation`: `runId`, `windowId`, `stepId`) ties a stored redirect state to its run.

### useToolsetLogin

Toolset API-key and OAuth login orchestration, so no two surfaces fork the popup handshake or the stale-credential-clearing rule. Every backend call arrives as an injected callback — the hook constructs no client instance and reads no app context. It resolves an outcome and shows nothing itself; mapping an outcome to notifications is the caller's job.

For OAuth, a reported cancellation is re-checked against the backend through `getToolset` and upgraded to success when the target level reads signed in, so a login that completed server-side is never reported as cancelled.

**Parameters**:

| Name                       | Type                                                                  | Description                                                                                                                                                                                                                                                             |
| -------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `callbackPath`             | `string`                                                              | The host's OAuth callback route.                                                                                                                                                                                                                                        |
| `loginToolset`             | `(toolsetId: string, body: ToolsetLoginBodyDto) => Promise<unknown>`  | Submits credentials at one level.                                                                                                                                                                                                                                       |
| `logoutToolset`            | `(toolsetId: string, body: ToolsetLogoutBodyDto) => Promise<unknown>` | Clears credentials at one level.                                                                                                                                                                                                                                        |
| `getToolset`               | `(toolsetId: string) => Promise<DialToolsetDto>`                      | Re-reads a toolset to verify a reported cancellation.                                                                                                                                                                                                                   |
| `shouldFetchOAuthSettings` | `boolean`                                                             | Optional, default `false`. An OAuth login opens the popup first, then reads the toolset's current OAuth settings with `getToolset` instead of using `params.oauthSettings`; a popup closed meanwhile resolves cancelled, a toolset no longer on OAuth resolves failure. |

**Returns**: `{ login: (params: ToolsetLoginParams) => Promise<ToolsetLoginOutcome>; createBatchSession: (options?) => ToolsetOAuthBatchSession }` — both are `useCallback`-stable while the injected callbacks are unchanged. With `params.batchSession`, an OAuth login opens no popup of its own: it applies the `forceStale` logout, then runs as one step of that run, and a lost window that the backend does not show as signed in resolves `ToolsetLoginOutcomeType.WindowLost`. `createBatchSession` creates such a run on this hook's `callbackPath`. Aborting `params.signal` stops an OAuth login that has its own popup: the popup closes and the login resolves `Cancelled` without re-reading the toolset. API-key logins and logins in a `batchSession` ignore it.

```tsx
import {
  ToolsetAuthTypes,
  ToolsetCredentialsLevel,
  ToolsetLoginOutcomeType,
  useToolsetLogin,
} from '@epam/ai-dial-chat-hooks';

const { login } = useToolsetLogin({
  callbackPath: '/auth/toolset-signin',
  loginToolset,
  logoutToolset,
  getToolset,
});

const outcome = await login({
  toolsetId: 'toolsets/public/jira',
  credentialsLevel: ToolsetCredentialsLevel.User,
  authenticationType: ToolsetAuthTypes.OAuth,
  oauthSettings: {
    clientId: 'client',
    authorizationEndpoint: 'https://auth.example.com/authorize',
  },
});

if (outcome.type === ToolsetLoginOutcomeType.PopupBlocked) {
  showPopupBlockedNotification();
}
```

### useOAuthCallbackCompletion

Runs inside the OAuth callback popup and completes the flow: reads and clears the redirect state from the popup's own `sessionStorage`, removes the authorization code from the visible URL **before** any request, validates the returned `state` against the stored one, performs the exchange through the injected callback, then reports the outcome into the popup URL and over the flow channel until the opener acknowledges it, closing the popup afterwards. It runs its effect once per mount even under StrictMode double-invocation, renders nothing, and produces no user-visible text.

The hook itself has no per-resource-kind branching — it sees only the one injected `exchange` callback. A host serving toolsets, external services and offline credentials through one callback route builds that callback with [`createOAuthCallbackExchange`](#createoauthcallbackexchange); a host with a single resource kind may pass its own.

**Parameters**:

| Name           | Type                                                                          | Description                                                                                                                               |
| -------------- | ----------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `searchParams` | `URLSearchParams`                                                             | Callback query parameters; `code` and `state` are read from it.                                                                           |
| `callbackPath` | `string`                                                                      | Used to build the echoed `redirect_uri` when the stored redirect state carries none.                                                      |
| `exchange`     | `(params: OAuthExchangeParams) => Promise<ToolsetOAuthFailureReason \| null>` | Performs the exchange. Resolve `null` for success, a reason for a host-side validation failure; a rejection reports `LoginRequestFailed`. |

**Returns**:

| Name            | Type                                   | Description                                                                                                                                 |
| --------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `isInProgress`  | `boolean`                              | `true` until the flow has reported an outcome.                                                                                              |
| `failureReason` | `ToolsetOAuthFailureReason \| null`    | The failure reason, or `null` while in progress or on success.                                                                              |
| `batchWindow`   | `ToolsetOAuthBatchWindowState \| null` | What a bulk sign-in window shows: `phase` (`ToolsetOAuthBatchWindowPhase.Waiting` / `Idle`) and the run's `progress`; `null` outside a run. |
| `isBatchWindow` | `boolean`                              | Whether the window belongs to a bulk sign-in run, known from the first render.                                                              |

A window opened for a run (`toolsetOAuthBatchRun` / `toolsetOAuthBatchWindow` in the query, no `code`) waits for the run's commands without an exchange. A window whose stored redirect state carries `batch` completes its step as usual and, once the run acknowledges the result, waits for the next step instead of closing. A waiting window that hears nothing for 60 seconds goes `Idle`.

```tsx
import {
  useOAuthCallbackCompletion,
  type OAuthExchangeParams,
} from '@epam/ai-dial-chat-hooks';

const exchange = useCallback(
  async ({
    code,
    redirectUri,
    credentialsLevel,
    redirectState,
  }: OAuthExchangeParams) => {
    await loginToolset(redirectState.toolsetId, {
      url: redirectState.toolsetId,
      credentialsLevel,
      authenticationType: 'OAUTH',
      code,
      redirectUri,
    });
    return null;
  },
  [],
);

const { isInProgress, failureReason } = useOAuthCallbackCompletion({
  searchParams,
  callbackPath: '/auth/toolset-signin',
  exchange,
});
```

### createOAuthCallbackExchange

`createOAuthCallbackExchange(operations)` returns the `exchange` callback `useOAuthCallbackCompletion` takes, dispatching the authorization code by the stored redirect state's `resourceKind`:

| `resourceKind`       | Operation called                                | Body                                                                                                                               |
| -------------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `Toolset` or absent  | `loginToolset(toolsetId, body)`                 | `url`, `credentialsLevel`, `authenticationType: OAUTH`, `code`, `redirectUri`, `offlineUsageConsent`                               |
| `ExternalService`    | `signInExternalService(appId, serviceId, body)` | `credentialsLevel`, `authenticationType: OAUTH`, `code`, `redirectUri`, `offlineUsageConsent`; ids parsed from the stored scope id |
| `OfflineCredentials` | `signInOfflineCredentials(body)`                | `code`, `redirectUri`                                                                                                              |

An external-service scope id that `parseExternalServiceUrl` cannot split resolves `ToolsetOAuthFailureReason.MissingRedirectState` without calling anything. Success resolves `null`; a rejected operation rejects, which the hook reports as `LoginRequestFailed`. The operations (`OAuthCallbackExchangeOperations`) are the host's already-configured sign-in adapters — the lib never builds a client — and their resolved values are ignored. The returned function is stateless, so build it once at module scope. Available from the root and `./oauth`.

```tsx
import {
  createOAuthCallbackExchange,
  useOAuthCallbackCompletion,
} from '@epam/ai-dial-chat-hooks/oauth';

const exchange = createOAuthCallbackExchange({
  loginToolset,
  signInExternalService,
  signInOfflineCredentials,
});

const ToolsetAuthCallback = () => {
  const [searchParams] = useSearchParams();
  const { isInProgress, failureReason } = useOAuthCallbackCompletion({
    searchParams,
    callbackPath: '/auth/toolset-signin',
    exchange,
  });
  // render isInProgress / failureReason with the host's own copy
};
```

## Toolset Login Events

### emitToolsetLoginSuccess / subscribeToolsetLoginSuccess

Broadcasts (and subscribes to) a successful toolset login within the current window — a same-document `EventTarget`, not `postMessage`, for notifying another mounted React tree (e.g. an `AppEditorIframe`) rather than a cross-origin iframe. Generic over the host's own credentials-level type.

```ts
import {
  emitToolsetLoginSuccess,
  subscribeToolsetLoginSuccess,
  type ToolsetLoginSuccessDetail,
} from '@epam/ai-dial-chat-hooks';

const unsubscribe = subscribeToolsetLoginSuccess<'SIGNED_IN'>((detail) => {
  console.log(detail.toolsetId, detail.credentialsLevel);
});

emitToolsetLoginSuccess<'SIGNED_IN'>({
  toolsetId: 'toolsets/public/jira',
  credentialsLevel: 'SIGNED_IN',
});
```

## Conversation Utilities

### createDeploymentChangedMessage

Creates a `StatusMessage` recording a deployment change in the conversation timeline. Status messages are never forwarded to DIAL Core.

```ts
import { createDeploymentChangedMessage } from '@epam/ai-dial-chat-hooks';

const statusMessage = createDeploymentChangedMessage('gpt-4', 'gpt-4o');
```

### isMessageStreaming / getLastDeploymentId / messageHasStages / getLastUserMessageToolConfiguration / normalizeResponseFormat

Pure predicates/lookups over a conversation's `Message[]`: whether a message is the actively-streaming assistant response, the deployment the conversation was last running on (the later of a `model_changed` status message's `new_deployment_id` and a message's own `deploymentId`), whether a message carries any stages, the last user message's persisted tool-configuration value, and normalizing a legacy `responseFormat` string to the current enum.

```ts
import { getLastDeploymentId } from '@epam/ai-dial-chat-hooks';

getLastDeploymentId(conversation.messages); // string | null
```

### getToolConfigurationFromCustomFields / getLatestToolConfiguration / getCustomFieldsToolSyncKey

Let a DIAL app drive a tools-menu toggle from an assistant message's `custom_fields.configuration` dictionary. `getToolConfigurationFromCustomFields(configuration)` returns the boolean values keyed by property name; non-boolean values are ignored, and filtering by the deployment's declared tool ids happens at the application site (`restoreToolConfiguration` / `toolIds`), so a schema that is still loading cannot drop a value. `getLatestToolConfiguration(messages)` returns the last user message's `configuration_value` overlaid by the `custom_fields.configuration` values of the assistant messages after it, for restoring a (re-)loaded conversation. `getCustomFieldsToolSyncKey(conversationId, messages, toolIds)` returns the last assistant message's values restricted to the given tool ids plus a key that changes only when those values do, so a host applies each app value once and keeps a later user toggle.

```ts
import {
  getCustomFieldsToolSyncKey,
  getLatestToolConfiguration,
  getToolConfigurationFromCustomFields,
} from '@epam/ai-dial-chat-hooks';

getToolConfigurationFromCustomFields({ deep_research: true }); // { deep_research: true }

restoreToolConfiguration(getLatestToolConfiguration(conversation.messages));

const sync = getCustomFieldsToolSyncKey(conversationId, conversation.messages, [
  'deep_research',
]);
if (sync && sync.key !== appliedKeyRef.current) {
  appliedKeyRef.current = sync.key;
  restoreToolConfiguration(sync.values);
}
```

### isChatMessageInputDisabledByFormSchema / isChatMessageInputDisabledByLastMessage

Whether free-text input is disabled by a message-level flag. `isChatMessageInputDisabledByFormSchema(schema)` reads `dial:chatMessageInputDisabled === true` off a single `form_schema` top level; `isChatMessageInputDisabledByLastMessage(messages)` applies it to the conversation's LAST message only when that message is an assistant message — each agent reply re-arms or lifts the block, and a non-assistant last message (or an empty conversation) never disables the input. The deployment-configuration flag of the same name governs the welcome screen only.

```ts
import { isChatMessageInputDisabledByLastMessage } from '@epam/ai-dial-chat-hooks';

isChatMessageInputDisabledByLastMessage(conversation.messages); // boolean
```

### getEffectiveDeploymentIds

`getEffectiveDeploymentIds(messages, initialModelId?)` returns, index for index, the deployment each message ran on: its own `deploymentId`, otherwise the model set by the latest preceding `model_changed` status message, otherwise `initialModelId`. One linear pass. Available from the root and `./conversation`.

```ts
import { getEffectiveDeploymentIds } from '@epam/ai-dial-chat-hooks/conversation';

const deploymentIds = getEffectiveDeploymentIds(messages, initialModelId);
```

### getTimeOfDayGreeting

Returns a time-of-day greeting string (morning/afternoon/evening/night, with/without a first name) from a pre-translated `GreetingTranslations` object.

```ts
import {
  getTimeOfDayGreeting,
  type GreetingTranslations,
} from '@epam/ai-dial-chat-hooks';

const translations: GreetingTranslations = {
  morningWithName: 'Good morning, {{name}}',
  morningNoName: 'Good morning',
  afternoonWithName: 'Good afternoon, {{name}}',
  afternoonNoName: 'Good afternoon',
  eveningWithName: 'Good evening, {{name}}',
  eveningNoName: 'Good evening',
  nightWithName: 'Good night, {{name}}',
  nightNoName: 'Good night',
};

getTimeOfDayGreeting(new Date().getHours(), translations, 'Ada');
```

### getQuickAppConversationStarters

Parses a Quick App's raw `conversationStarters` schema value into starter options, intro text, and whether the chat input should stay disabled.

```ts
import { getQuickAppConversationStarters } from '@epam/ai-dial-chat-hooks';

const { starters, introText, isChatMessageInputDisabled } =
  getQuickAppConversationStarters(schema.conversationStarters);
```

### getStarterPopulateText / getStartersFromSchema

Extracts starter-button options (and the schema property key and description) from a deployment configuration schema, and resolves the text to populate when a starter is selected.

```ts
import { getStartersFromSchema } from '@epam/ai-dial-chat-hooks';

const { starters, propertyKey, description } = getStartersFromSchema(
  deploymentConfiguration,
);
```

### sanitizeAnnouncementHtml / sanitizeAnnouncementMessageHtml / hasStructuredAnnouncement / hasAnnouncementContent / buildAnnouncementSignature

Announcement-banner helpers: sanitize operator-supplied HTML, check whether structured (`title`/`description`) or any content is present, and build the content-keyed signature used to track dismissal.

`buildAnnouncementSignature` covers every part of the banner surface: the title, the description, and the `items` entries behind the `+N` pill, whose popover is hidden along with the banner. Editing any of them produces a new signature, so a host that persists it re-shows a banner the user had dismissed. An entry's `severity` is not signed: the Chat surfaces do not render it, so changing only the severity leaves a dismissed banner hidden. A legacy-only announcement (`html` with no title or description) signs as the raw HTML string, and `items` is left out of the payload when the list is empty — both so signatures stored by earlier builds keep matching.

The two sanitizers differ in the tags they keep, because the two banner layouts differ. `sanitizeAnnouncementHtml` is for the structured `description`, which renders as one truncating line, so it keeps inline markup only — `a`, `b`, `strong`, `em`, `br`, `span`. `sanitizeAnnouncementMessageHtml` is for the legacy `html` message, a free-standing block, so it additionally keeps `u` and `p`. Both keep `href`, `target` and `rel` on links, drop everything else including `style`, and force `rel="noopener noreferrer"` on any link that already carries `target="_blank"`.

```ts
import {
  buildAnnouncementSignature,
  hasAnnouncementContent,
  sanitizeAnnouncementMessageHtml,
  type AnnouncementContent,
} from '@epam/ai-dial-chat-hooks';

const content: AnnouncementContent = {
  title: 'Maintenance window',
  description: null,
  html: null,
  items: [
    {
      title: 'Release 1.47',
      description: 'Skills are now available.',
      link: { label: 'Read more', href: 'https://example.com/1-47' },
    },
  ],
};

hasAnnouncementContent(content); // true

buildAnnouncementSignature(content);
// changes as soon as the title, the description, or any `items` entry does

sanitizeAnnouncementMessageHtml('<p>Upgraded to <strong>1.47</strong></p>');
// '<p>Upgraded to <strong>1.47</strong></p>'
```

### AnnouncementSeverity / mapAnnouncementSeverity

`AnnouncementSeverity` says how urgent an `AnnouncementListItem` is, so a host can mark a maintenance or outage notice — for example with a warning icon before the title. Members: `Info` (`'info'`, an ordinary news item) and `Warning` (`'warning'`). `AnnouncementListItem.severity` is optional; absent means `Info`.

`mapAnnouncementSeverity` converts the generated client's `AnnouncementSeverity` (from an `AnnouncementItemDto`) into the lib enum. It returns `Info` when the value is `null`, `undefined` — as from a backend that predates the field — or a level this build does not know, so a host can switch on the result exhaustively.

```ts
import type { AnnouncementItemDto } from '@epam/ai-dial-chat-api-client';
import {
  type AnnouncementListItem,
  AnnouncementSeverity,
  mapAnnouncementSeverity,
} from '@epam/ai-dial-chat-hooks';

const toListItems = (
  dtos: readonly AnnouncementItemDto[],
): AnnouncementListItem[] =>
  dtos.map((dto) => ({
    ...dto,
    severity: mapAnnouncementSeverity(dto.severity),
  }));

const isWarning = (item: AnnouncementListItem): boolean =>
  item.severity === AnnouncementSeverity.Warning;
```

### sanitizeFooterHtml / formatAppVersion

Sanitizes footer-message HTML to an allowed tag/attribute set, and normalises a version string for display (`'0.45.0'` -> `'v0.45.0'`, `'v0.45.0'` left unchanged).

```ts
import { formatAppVersion } from '@epam/ai-dial-chat-hooks';

formatAppVersion('0.45.0'); // 'v0.45.0'
```

### shouldWatchForDisplayNameUpdate

Returns `true` when a conversation's first user/assistant exchange is complete and LLM-generated naming may still run for it.

```ts
import { shouldWatchForDisplayNameUpdate } from '@epam/ai-dial-chat-hooks';

if (shouldWatchForDisplayNameUpdate(conversation)) {
  // poll for the generated display name
}
```

### toOverlayMessages

Maps chat messages to the DIAL Chat Overlay protocol's message shape. Each
message is projected to `id`/`role`/`content`, plus `stages` when the message
carries agent execution stages in `custom_content.stages`. Stage attachments
are dropped, and `StageStatus` is translated to the protocol's own
`OverlayStageStatus` so the chat's model does not cross the boundary.

```ts
import { toOverlayMessages } from '@epam/ai-dial-chat-hooks';

const overlayMessages = toOverlayMessages(conversation.messages);
// [{ id: '0', role: 'user', content: 'Hi' },
//  { id: '1', role: 'assistant', content: 'Done',
//    stages: [{ index: 0, name: 'Render canvas', status: 'completed' }] }]
```

This is the only export that needs `@epam/ai-dial-chat-overlay`, so it lives behind
`@epam/ai-dial-chat-hooks/conversation-overlay` rather than on `./conversation`.

## Catalog Mapping Utilities

Pure mappers from DIAL Core deployment/prompt/skill/toolset DTOs into `@epam/ai-dial-catalog`'s `CatalogItem`/`CatalogItemTabData` shapes. Every label is a fixed English string — i18n stays at the app edge, passed in via a `*Labels` parameter.

### encodeDeploymentId / decodeDeploymentId / normalizeDeploymentId / findDeploymentByIdOrReference / createDeploymentLookup

`encodeDeploymentId` percent-encodes each `/`-separated segment of a deployment/application id, keeping `/` as a literal separator. `decodeDeploymentId` inverts it, passing a malformed percent-encoded segment through unchanged rather than throwing, since it decodes externally-sourced ids (the settings iframe's postMessage protocol). `normalizeDeploymentId` decodes then re-encodes, which is idempotent whether the id it receives is already percent-encoded or raw — use it instead of `encodeDeploymentId` at a boundary that cannot guarantee which form it gets (e.g. a `postMessage` payload from an embedded iframe), since encoding an already-encoded id a second time double-escapes it and the backend only ever undoes one layer. `findDeploymentByIdOrReference` finds a deployment matching an id or (fallback) `reference`.

`createDeploymentLookup(deployments)` builds an index for repeated lookups against a deployment-list snapshot. It returns a resolver accepting an id, reference, `null` or `undefined`. Matches prefer exact id, then exact reference, then normalized id, preserving the first matching deployment in each category. Memoize the index and rebuild it when the deployment list changes; repeated lookups avoid scanning and normalizing the whole list again.

```ts
import {
  decodeDeploymentId,
  encodeDeploymentId,
  normalizeDeploymentId,
} from '@epam/ai-dial-chat-hooks';

encodeDeploymentId('applications/bucket/My App__1.0');
// 'applications/bucket/My%20App__1.0'

decodeDeploymentId('applications/bucket/My%20App__1.0');
// 'applications/bucket/My App__1.0'

normalizeDeploymentId('applications/bucket/My App__1.0');
// 'applications/bucket/My%20App__1.0' (same result for either input form)
normalizeDeploymentId('applications/bucket/My%20App__1.0');
// 'applications/bucket/My%20App__1.0'
```

### buildChatCompletionsUrl / buildResponsesUrl / buildAnthropicMessagesUrl / buildDeploymentConnectApi

Builds the "Connect" tab's independently gated Chat Completions, Responses and Anthropic Messages entries for a model or application deployment. The host supplies the external Core base; the helper reads no configuration, credentials or provider information. Messages-only support produces one endpoint and keeps Connect available; no supported generation API and no custom route returns `undefined`.

```ts
import { buildDeploymentConnectApi } from '@epam/ai-dial-chat-hooks';

const api = buildDeploymentConnectApi(baseUrl, deploymentId, {
  hasChatCompletion: true,
  hasResponsesApi: false,
  hasAnthropicMessages: true,
});
```

`buildAnthropicMessagesUrl(baseUrl)` appends `/anthropic/v1/messages`, trims the existing trailing slash, and preserves base-relative behavior when the host supplies an empty base. Its cURL example contains the selected deployment ID, `max_tokens: 128`, user `messages`, `Content-Type: application/json`, a caller-owned DIAL `Api-Key` placeholder and `anthropic-version: 2023-06-01`. All three cURL examples JSON-serialise the body and shell-quote every argument, so an ID with quotes, apostrophes or `$(...)` stays one inert argument; Core supplies upstream authentication/routing. This does not route Chat conversations through the Messages protocol.

The optional fourth argument is `Partial<DeploymentConnectLabels>`: `chatCompletions`, `responses` and `anthropicMessages`, with the defaults "Chat Completions", "Responses" and "Anthropic Messages". `DEFAULT_DEPLOYMENT_CONNECT_LABELS` exports these English defaults. Hosts pass translated values; existing three-argument calls stay compatible.

### DeploymentCustomRoute / DeploymentCustomRouteMethod / ModelCustomRoute

A model can declare extra DIAL Core paths it is called through in `catalog_properties.customRoutes`. The details mapper carries them as `ModelEntityDetails.customRoutes` (`ModelCustomRoute[]`: `name` as `LocalizedText`, `method`, `path`, optional `requestExample`). The optional fifth argument of `buildDeploymentConnectApi` takes them with their names already resolved, as `DeploymentCustomRoute[]`, and appends one entry per route after the built-in ones, in the given order:

```ts
import {
  buildDeploymentConnectApi,
  DeploymentCustomRouteMethod,
  type DeploymentCustomRoute,
} from '@epam/ai-dial-chat-hooks';

const customRoutes: DeploymentCustomRoute[] = [
  {
    label: 'OpenRouter',
    method: DeploymentCustomRouteMethod.Post,
    path: '/v1/chat/completions',
    requestExample: {
      model: 'gpt-4o',
      messages: [{ role: 'user', content: 'Hello' }],
    },
  },
  {
    label: 'Realtime',
    method: DeploymentCustomRouteMethod.WebSocket,
    path: '/openai/realtime?deployment=gpt-4o',
  },
];

const api = buildDeploymentConnectApi(
  baseUrl,
  deploymentId,
  { hasChatCompletion: true },
  undefined,
  customRoutes,
);
```

Each entry's URL is the path appended to the trimmed base; for `WEBSOCKET` an `http:`/`https:` base becomes `ws:`/`wss:`, and an empty base leaves the path base-relative. An HTTP route gets one cURL example with its method and the DIAL `Api-Key` placeholder, plus `Content-Type: application/json` and the JSON-serialised `requestExample` for a `POST`, `PUT` or `PATCH` route that has one. A `WEBSOCKET` route gets the URL only, with no snippet. A route whose method is unknown or whose path could leave the Core host (over 2048 characters, no single leading `/`, `//`, `\`, `#`, whitespace or a `.`/`..` segment) is skipped. Routes that share a URL (GET and POST on one path) are both listed. With custom routes the result is defined even when no generation API is supported.

### McpResourceKind / resolveMcpResourceKind / buildConnectApi / buildToolsetMcpUrl / buildApplicationMcpUrl

Resolves which MCP resource kind (toolset or application) a catalog item exposes, and builds the "Connect" tab's MCP endpoint data for it.

```ts
import {
  resolveMcpResourceKind,
  buildConnectApi,
} from '@epam/ai-dial-chat-hooks';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

const kind = resolveMcpResourceKind(CatalogEntityType.Toolset);
const api = kind && buildConnectApi(baseUrl, toolsetId, kind);
```

### mapDeploymentLimitsToInput

Maps a `UsageLimitsSources` pair (see `useDeploymentUsageLimits`) into display-ready `CatalogItemLimits` for a conversation-input usage affordance, or `undefined` when nothing reports a usable limit. It emits up to two groups: the day/week/month **token** limits of `sources.deployment`, formatted with compact K/M notation, followed by the day/week/month **cost** budget of `sources.account`, formatted as currency. The worst-case `CatalogLimitStatus` is taken across the capped rows of both. Cost stats on `sources.deployment` are never read, and a missing source drops only its own group.

The cost group is the caller's account budget and spans every deployment — the same figures whichever deployment is selected. It is therefore listed as its own group, whose label should say so, and never as a caption on a token row, which would read as that model's spend. No row carries a `captionLabel`.

**Only limits at or past 75% of their cap are mapped** — the same threshold `CatalogLimitStatus` uses for running-low. The affordance this feeds is a warning, not a dashboard: a deployment at 2% of its token allowance listed beside an account budget at 90% buries the figure worth acting on. When nothing reaches the threshold the function returns `undefined`, which is how a host removes the affordance entirely. A period whose total is the uncapped sentinel (`total >= Number.MAX_SAFE_INTEGER`) has no ratio and is therefore never listed.

Minute and request stats are not mapped either: a rolling-minute counter changes between two openings of a popover for reasons the viewer cannot attribute to their own actions. Labels and value/aria formatters are injected through a `ConversationInputLimitsLabels` object so the function stays i18n-free.

Pass `formatResetTime` to add each period's reset line. The function never parses or formats a timestamp itself: it hands the raw `resetsAt` to the callback and stores only the strings it returns, as a present-or-all-absent trio. Omit the callback, or return `undefined` from it, and the row renders without a reset line.

```ts
import {
  mapDeploymentLimitsToInput,
  type ConversationInputLimitsLabels,
} from '@epam/ai-dial-chat-hooks';

const labels: ConversationInputLimitsLabels = {
  tokenGroup: 'Token limits',
  costGroup: 'Cost limits · all agents',
  periodDay: 'Today',
  periodWeek: 'This week',
  periodMonth: 'This month',
  formatValueLabel: (used, total) => `${used} / ${total}`,
  formatProgressAriaLabel: ({ label, used, total }) =>
    `${label}: ${used} of ${total} used`,
};

const limits = mapDeploymentLimitsToInput(
  { deployment: deploymentUsageDto, account: userUsageDto },
  labels,
  formatResetTime,
);
```

### findWorstCappedRow

`findWorstCappedRow(limits)` returns the capped row closest to its limit across every group of a `CatalogItemLimits` — `{ label, usedPercent }` (`WorstCappedRow`), the percentage rounded and clamped to 0–100 — or `undefined` when no row is capped. Unlimited rows and DIAL Core's unlimited sentinel never count. Available from the root and `./catalog`.

```ts
import { findWorstCappedRow } from '@epam/ai-dial-chat-hooks/catalog';

const worst = findWorstCappedRow(mapDeploymentLimitsToInput(limits, labels));
```

### getGaugeNeedleAngle

`getGaugeNeedleAngle(usedPercent)` returns the angle, in degrees clockwise from 12 o'clock, at which a usage dial's needle points: `-135` at 0%, `0` at 50% and `135` at 100%, with the percentage clamped to 0–100. Available from the root and `./usage-limits`.

```ts
import { getGaugeNeedleAngle } from '@epam/ai-dial-chat-hooks/usage-limits';

const style = { '--usage-angle': getGaugeNeedleAngle(worst.usedPercent) };
```

### mapDeploymentLimitsDtoToCatalogLimits

Maps a deployment limits DTO into display-ready `CatalogItemLimits` — a single "token limits" group of day/week/month `UsageLimitProgressRow` entries plus the worst-case `CatalogLimitStatus` across them — or `undefined` when no qualifying stats exist. Rows cover the current UTC calendar day, week, and month — the same periods the Usage page reports — and, when `labels.formatResetTime` is given, each carries the reset line built from its own `resetsAt`. A row whose total is effectively unlimited gets a "follows cost limit" note instead of a total. The DTO's cost stats are ignored: they are the caller's account-wide budget and spend across every deployment, not the queried deployment's own spend, so no row carries a `captionLabel`. Stat labels and value/aria formatters are injected through a `DeploymentLimitsLabels` object so the function stays i18n-free.

```ts
import {
  mapDeploymentLimitsDtoToCatalogLimits,
  type DeploymentLimitsLabels,
} from '@epam/ai-dial-chat-hooks';

const labels: DeploymentLimitsLabels = {
  tokenGroup: t('catalog.details.limits.tokenGroup'),
  tokensPerDay: t('usage.todayTitle'),
  tokensPerWeek: t('usage.thisWeekTitle'),
  tokensPerMonth: t('usage.thisMonthTitle'),
  followsCostLimit: t('catalog.details.limits.followsCostLimit'),
  formatValueLabel: (used, total) =>
    t('catalog.details.limits.value', { used, total }),
  formatProgressAriaLabel: ({ label, used, total }) =>
    t('catalog.details.limits.progressAriaLabel', { label, used, total }),
  formatFollowsCostLimitAriaLabel: ({ label, used }) =>
    t('catalog.details.limits.followsCostLimitAriaLabel', { label, used }),
  // Optional; returns `{ resetsAtMs, isoValue, label, ariaLabel }` or `undefined`.
  formatResetTime: (resetsAt) => formatResetTime(resetsAt),
};

const limits = mapDeploymentLimitsDtoToCatalogLimits(dto, labels);
```

### mapEntityDetailsToCatalogDetails / mapDeploymentDetailsDtoToEntityDetails / mapToolsetCredentials

Converts a backend `DeploymentDetailsDto` (model/application/toolset) into the strongly-typed `EntitySpecificDetails` domain model, then into the catalog UI's `CatalogItemTabData`; `mapToolsetCredentials` maps a toolset's specification into the credential-status shape used to refresh the details panel after login/logout.

The details response does not say how the user relates to the toolset, so `mapToolsetCredentials(toolsetId, data, isAdmin, ownership?)` takes that as an optional `ToolsetCredentialsOwnership` (`isMy`, `hasSharedWriteAccess`, `canEditPublic`). Given it, the result carries `isRepairable: true` when `canRepairToolset` allows a repair; without it the flag is never set.

```ts
import { mapToolsetCredentials } from '@epam/ai-dial-chat-hooks/catalog';

const credentials = mapToolsetCredentials(item.id, toolsetDetails, isAdmin, {
  isMy: item.isMyApp === true,
  hasSharedWriteAccess: item.sharedWithMe === true && item.isEditable === true,
  canEditPublic: item.isEditable === true,
});
```

```ts
import {
  mapDeploymentDetailsDtoToEntityDetails,
  mapEntityDetailsToCatalogDetails,
} from '@epam/ai-dial-chat-hooks';

const entityDetails = mapDeploymentDetailsDtoToEntityDetails(detailsDto);
const tabData = mapEntityDetailsToCatalogDetails(entityDetails);
```

The Overview section titles and spec labels default to English (`DEFAULT_ENTITY_DETAILS_LABELS`). A host that shows the Overview in another language passes `labels` (`Partial<EntityDetailsLabels>`), merged over those defaults. Only the strings change, never which rows appear or their order:

```ts
import {
  type EntityDetailsLabels,
  mapEntityDetailsToCatalogDetails,
} from '@epam/ai-dial-chat-hooks/catalog';

const labels: Partial<EntityDetailsLabels> = {
  specificationTitle: 'Spécification',
  hostedBy: 'Hébergé par',
};

const translated = mapEntityDetailsToCatalogDetails(entityDetails, labels);
```

### mapDeploymentToCatalogItem / mapToolsetToCatalogItem / mapDeploymentToolsetCredentials / resolveDeploymentFolder

Maps a deployment or toolset listing row into a catalog `CatalogItem`. Both take a `folderLabels` (`DeploymentFolderLabels`, the translated Personal/Shared/Public folder labels) and a `resolveIconUrl` callback — the host owns icon-URL construction, not the library.

For application deployments, `resolveDeploymentFolder` gives ownership flags priority: owned applications use the Personal label, and shared applications use the Shared label. Other applications with no folder path use the Public label (displayed as **Organization** by the chat app). Public application paths retain their nested folders. Models do not receive this fallback.

`mapDeploymentToCatalogItem` also sets `catalogTabs` from the deployment's DIAL Core `interfaces`, keeping `type: Agent` for every application: an application exposing `chat` or `custom_ui` is listed under Agents, one exposing `mcp` under Toolsets, one exposing both under both. Models, deployments without `interfaces`, and applications exposing none of these get no `catalogTabs` (their tab is their `type`). Pass `isToolsetTabEnabled: false` (default `true`) when the host shows no Toolsets tab; Toolsets is then dropped, and an MCP-only application stays under Agents.

`mapDeploymentToCatalogItem` sets `supportsChat` through `supportsChatInterface(deployment)`, which is `true` when the deployment offers the `chat` interface or declares no `interfaces`. A host that must apply the same rule outside the catalog (e.g. validating a deep-linked deployment) calls `supportsChatInterface` directly.

An application whose id is in the `public` bucket becomes editable, on top of the owner and schema rules, when `mapDeploymentToCatalogItem` is given the optional `canEditPublicApplication(deployment)` predicate and it returns `true`; the lib reads no flag, unit or URL itself, and without the predicate nothing changes.

`mapToolsetToCatalogItem` applies the same label priority when `folderLabels` are supplied: Personal for owned toolsets, Shared for shared toolsets, and Public for configured toolsets with plain IDs. Toolset resource paths retain their nested folders. When labels are omitted, no root label is added. A toolset whose id is in the `public` bucket becomes editable, on top of `isMy` and `canEdit`, when the host passes the optional `canEditPublicToolset(toolset)` predicate and it returns `true`; the lib reads no flag, unit or URL itself, and without the predicate nothing changes.

```ts
import {
  mapDeploymentToCatalogItem,
  type DeploymentFolderLabels,
} from '@epam/ai-dial-chat-hooks';

const folderLabels: DeploymentFolderLabels = {
  personal: 'My workspace',
  shared: 'Shared with me',
  public: 'Public',
};

const item = mapDeploymentToCatalogItem(deploymentDto, {
  folderLabels,
  activeLocale: 'en-US',
  primaryLocale: 'en',
  resolveIconUrl: (iconUrl) => iconUrl && resolveMyIconUrl(iconUrl),
});
```

### mapPromptToCatalogItem / buildPromptOverview / isOrganisationPromptItem

Maps a prompt DTO into a catalog `CatalogItem`, given the source namespace it came from (`PromptSource`), folder labels, Overview-tab labels, and favorited-id lookup.

```ts
import {
  mapPromptToCatalogItem,
  PromptSource,
  type PromptOverviewLabels,
} from '@epam/ai-dial-chat-hooks';

const overviewLabels: PromptOverviewLabels = {
  authorLabel: 'Author',
  updatedLabel: 'Updated',
  sectionTitle: 'Details',
};

const item = mapPromptToCatalogItem(promptDto, {
  folderLabels,
  overviewLabels,
  source: PromptSource.Personal,
  favoriteIds: new Set(['my-prompt-path']),
});
```

A prompt of the `Public` source is never editable unless the host passes the optional `canEditPublicPrompt(prompt)` predicate and it returns `true` (for example from the org-unit write right the host resolved); the lib reads no flag, unit or URL itself. Every other source keeps `prompt.canEdit ?? isPersonal`.

```ts
const publicItem = mapPromptToCatalogItem(promptDto, {
  folderLabels,
  overviewLabels,
  source: PromptSource.Public,
  favoriteIds: new Set(),
  canEditPublicPrompt: (prompt) => hostMayEdit(prompt.id),
});
```

### mapSkillToCatalogItem / buildSkillOverview / buildSkillContentTree / resolveSkillManifestFileId / resolveSkillFileDownloadPath / readSkillFileBytes / readSkillFilePreviewBytes / readSkillManifest

Maps a skill's DIAL Core metadata into a catalog `CatalogItem` — the item's `description` carries the listing entry's `description` (an empty string when the listing has none), so the catalog card and details header show it before any manifest fetch; the remaining functions build the Overview tab's Specification section, the Content tab's hierarchical file tree, resolve the manifest file's opaque listing id, resolve a file-listing id to its download path, and read a skill file/manifest response's bytes/text bounded by `SKILL_MANIFEST_MAX_BYTES`. `readSkillFilePreviewBytes` is the unbounded counterpart used for the supporting-file preview path, where a realistic binary (a PDF, an image) routinely exceeds that manifest-sized cap; it never returns `null`, so file size is not a failure class there.

```ts
import {
  mapSkillToCatalogItem,
  buildSkillOverview,
  SkillSource,
  type SkillOverviewLabels,
} from '@epam/ai-dial-chat-hooks';

const item = mapSkillToCatalogItem(skillMetadataDto, {
  folderLabels,
  source: SkillSource.Personal,
  favoriteIds: new Set(['skills/my-bucket/my-skill']),
});

const overviewLabels: SkillOverviewLabels = {
  whenToUseLabel: 'When to use',
  allowedToolsLabel: 'Allowed tools',
  bundledResourcesLabel: 'Bundled resources',
  specificationSectionTitle: 'Specification',
  authorLabel: 'Created by',
  updatedLabel: 'Last updated',
  fileCountLabel: 'Files',
};

const overview = buildSkillOverview(
  skillMetadataDto,
  files,
  about,
  overviewLabels,
);
```

A skill of the `Public` source is never editable unless the host passes the optional `canEditPublicSkill(skill)` predicate and it returns `true` (for example from the org-unit write right the host resolved); the lib reads no flag, unit or URL itself. Every other source keeps `skill.canEdit ?? isPersonal`.

### toPublishEntityType / mapPublishHistoryEntryDto / mapPublishConversationResultDto / mapResourceDependencyDto

Maps a catalog entity type to the publish API's entity-type path param (`CatalogPublishEntityType`), maps publish-history API responses into the publish panel's `PublishHistoryEntry` model, and maps a publish-dependencies API entry (`ResourceDependencyDto`) into the panel's `PublishDependency` model.

```ts
import { toPublishEntityType } from '@epam/ai-dial-chat-hooks';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

toPublishEntityType(CatalogEntityType.Skill); // 'skill'
```

### isPublicCatalogEntityId / getPublicCatalogEntityFolderPath

Recognises a catalog entity id that addresses the shared `public` bucket — a
published copy rather than the author's own source item — and reads the publish
folder out of it. The bucket is the second path segment, so a personal folder
named `public` is not matched, and the folder segments are decoded to the plain
text the publish API takes.

```ts
import {
  getPublicCatalogEntityFolderPath,
  isPublicCatalogEntityId,
} from '@epam/ai-dial-chat-hooks';

isPublicCatalogEntityId('applications/public/Data%20Science/Revenue bot'); // true
isPublicCatalogEntityId('applications/my-bucket/Revenue bot'); // false

getPublicCatalogEntityFolderPath(
  'applications/public/Data%20Science/Revenue bot',
); // ['Data Science']
```

### resolveCatalogEntityKind / findSchemaDisplayName / CatalogEntityKind

`resolveCatalogEntityKind(type, deployment?, schemas = [])` returns the `CatalogEntityKind` of a catalog item. Non-application types map one to one (`Model`, `Toolset`, `Skill`, `Prompt`). An `Agent` item is narrowed by its deployment's `applicationTypeSchemaId`: `CustomApp` with no schema, `QuickApp` for the QuickApp schema (matched by id or display name, as `isQuickAppSchema` does), `SchemaApp` when the schema's display name is known, and `Agent` otherwise or when no deployment is given. `findSchemaDisplayName(schemas, schemaId)` returns that schema's display name, or `undefined`. A host maps the kind onto its own copy — for example a notification noun. Available from the root and `./catalog`.

```ts
import {
  CatalogEntityKind,
  findSchemaDisplayName,
  resolveCatalogEntityKind,
} from '@epam/ai-dial-chat-hooks';

const kind = resolveCatalogEntityKind(item.type, deployment, schemas);
if (kind === CatalogEntityKind.SchemaApp) {
  const schemaName = findSchemaDisplayName(
    schemas,
    deployment?.applicationTypeSchemaId,
  );
}
```

## Prompt Utilities

### validatePromptName / validatePromptDescription / validatePromptContent / getRemainingCharacters / buildPromptPath

Client-side mirrors of the backend's prompt-editor validation rules (name rule, description/content length limits), plus a character-remaining counter for length-limited fields and a folder-path/name joiner.

```ts
import {
  validatePromptName,
  PromptFieldError,
  getRemainingCharacters,
  PROMPT_NAME_MAX_LENGTH,
} from '@epam/ai-dial-chat-hooks';

const error = validatePromptName('My Prompt'); // PromptFieldError | null
const remaining = getRemainingCharacters('My Prompt', PROMPT_NAME_MAX_LENGTH);
```

`validatePromptName` trims the name, then returns `Required` for an empty one, `TooLong` when it exceeds `PROMPT_NAME_MAX_BYTES` (255 UTF-8 bytes), and `InvalidName` for any of `: ; , = / \ { } % & " ? #`, a tab, a control or bidi-override character, or the names `.` and `..`. Letters of any script, digits, spaces and emoji are valid, as are `v` and `files`. The character list equals `PROHIBITED_CONVERSATION_NAME_CHARS_RE` from `@epam/ai-dial-chat-shared` plus `?` and `#`; it is spelled out locally because the `./utils` entry loads without `chat-shared`.

`isUnchangedPromptName(name, storedName)` tells whether the name in an edit form is still the stored one (compared after trimming). A host skips `validatePromptName` for such a name and leaves it out of the update, so a prompt stored under a name the rule for new names rejects can still have its content changed; pass `undefined` as `storedName` when creating.

`PROMPT_FIELD_VALIDATORS` maps each prompt form field (`name`, `description`, `content`) to its validator, and `PromptFieldErrors` holds one optional `PromptFieldError` per field — the shape a prompt form validates into on each change.

```ts
import { PROMPT_FIELD_VALIDATORS } from '@epam/ai-dial-chat-hooks';

const validateField = PROMPT_FIELD_VALIDATORS[field];
const error = validateField(value) ?? undefined;
```

### PromptSource / parsePromptResourceUrl

`PromptSource` identifies which prompt namespace a catalog prompt item came from. `CatalogItem.id` for a prompt is always the full `prompts/{bucket}/{path}` resource path, regardless of source; `parsePromptResourceUrl` splits it back into `{ bucket, path }` for the one caller that still needs the bucket-relative sub-path on its own — the organisation (public) prompt read, whose endpoint kept a bucket-relative `path` argument.

```ts
import { parsePromptResourceUrl, PromptSource } from '@epam/ai-dial-chat-hooks';

PromptSource.SharedWithMe; // 'sharedWithMe'
parsePromptResourceUrl('prompts/public/Work/AI/summarize');
// { bucket: 'public', path: 'Work/AI/summarize' }
```

### buildPromptExportEnvelope / serializePromptExport / buildPromptExportFileName

Builds a prompt's download envelope (including its folder chain), serializes it to a pretty-printed JSON `Blob`, and builds the download file name.

```ts
import {
  buildPromptExportEnvelope,
  serializePromptExport,
  buildPromptExportFileName,
} from '@epam/ai-dial-chat-hooks';

const envelope = buildPromptExportEnvelope(promptDto);
const blob = serializePromptExport(envelope);
const fileName = buildPromptExportFileName(promptDto.name, 'ai_dial');
```

## Scheduled-Task Utilities

### Scheduled-task contracts

Import scheduled-task utilities from the focused subpath. The scheduler facade
accepts an already configured generated client: hosts retain the base URL,
authentication, CSRF, retries, and notification policy.

```ts
import {
  createScheduledTasksApiClient,
  describeScheduledTaskTrigger,
  prepareScheduledTaskCreateBody,
  useScheduledTasks,
} from '@epam/ai-dial-chat-hooks/scheduled-tasks';

const scheduler = createScheduledTasksApiClient(configuredClient);
const prepared = prepareScheduledTaskCreateBody(values, { now: new Date() });
const descriptor = describeScheduledTaskTrigger(trigger);
const state = useScheduledTasks(scheduler, {
  enabled: true,
  pageSize: 20,
  debounceMs: 300,
});
```

`prepareScheduledTaskCreateBody` and `prepareScheduledTaskUpdateBody` return
a discriminated success/failure result, so a host never sends a silently
changed schedule. The older `mapFormValuesToCreateBody` and
`mapFormValuesToUpdateBody` stay available for validated input only.

`useScheduledTasks` defaults to a 20-item page and 300ms search debounce;
`useScheduledTaskRuns` defaults to a 10-item page. Both cancel and ignore
stale generations, distinguish `initialError` from `loadMoreError`, preserve
loaded records after a page failure, and expose `retryLoadMore`. No hook
constructs a client or reads application state.

### useStartScheduledTask / mergeScheduledTaskRuns

`useStartScheduledTask` owns one manual "Start now" request for a schedule and
the run it accepts. `start()` sends at most one request while one is pending,
while `canStart` is false, or while any accepted or `loadedRuns` entry is
`InProgress`. An accepted `InProgress` run is polled every 2s for up to 70s;
polling pauses while the tab is hidden, honours `Retry-After`, and stops on a
terminal status, a 401/403/404, or a terminal copy of the run in `loadedRuns`.
`statusFeedback` is `ScheduledTaskRunStatusFeedback.Unavailable` after a
failed status request and `Delayed` once the deadline passes;
`refreshStatus()` polls once more on demand. Changing `scheduleId` or
`enabled` resets everything.

`mergeScheduledTaskRuns(acceptedRuns, loadedRuns)` deduplicates runs by id,
keeping first-seen order and never replacing a terminal status with
`InProgress`. All three are available from the root and `./scheduled-tasks`.

```ts
import {
  mergeScheduledTaskRuns,
  useStartScheduledTask,
  type StartScheduledTaskApi,
} from '@epam/ai-dial-chat-hooks/scheduled-tasks';

// Bound to the host's configured client; keep the object stable.
const startApi: StartScheduledTaskApi = {
  startScheduledTask: (scheduleId) => client.startScheduledTask({ scheduleId }),
  getScheduledTaskRun: (scheduleId, runId, signal) =>
    client.getScheduledTaskRun(
      { scheduleId, runId },
      signal ? { signal } : undefined,
    ),
};

const { acceptedRuns, isStarting, statusFeedback, start, refreshStatus } =
  useStartScheduledTask({
    api: startApi,
    scheduleId,
    enabled: true,
    canStart: task != null,
    loadedRuns: runs,
  });
const historyRuns = mergeScheduledTaskRuns(acceptedRuns, runs);
```

### Scheduled-task display adapters

Turn scheduler DTOs into the props `@epam/ai-dial-scheduled-tasks` renders.
The lib decides everything the response determines — the trigger kind and the
zone its wall times are read in (the task's own `timezone`, never converted to the viewer's), the duration units, whether a run started today, the
run status, and which delete or mutation error applies — and the host supplies
every word through formatter objects. Available from the root and
`./scheduled-tasks`.

| Export                                                                                            | Returns                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `formatScheduledTaskScheduleLabel(task, labels, options?)`                                        | One `ScheduledTaskScheduleLabels` member's output, showing the task's stored wall time in its own zone; `labels.withTimezone` appends the zone when it differs from `options.browserTimezone` (default: the browser's), or always with `options.alwaysShowTimezone`; the daily, weekly and monthly `time` is the locale's short clock time (`9:00 AM` or `09:00`), `options.locale` formats dates and weekdays (several weekdays are joined with `Intl.ListFormat`) |
| `formatScheduledTaskTriggerTime(value, timezone, locale?)`                                        | A stored trigger datetime — zone-local, or an instant from an older client — as the wall time it shows in `timezone`                                                                                                                                                                                                                                                                                                                                                |
| `formatScheduledTaskClockTime(time, locale?)`                                                     | A stored `HH:mm` wall time as the locale's short clock time (`9:00 AM` or `09:00`), never shifted to another zone                                                                                                                                                                                                                                                                                                                                                   |
| `formatZonedDateTime(dateTime, locale?)`                                                          | A zone-local `YYYY-MM-DDTHH:mm` as a medium date and short time, never shifted to another zone                                                                                                                                                                                                                                                                                                                                                                      |
| `formatScheduledTaskInstant(instant, locale?, timeZone?)`                                         | An absolute instant such as `nextRunTime` as a medium date and short time in `timeZone` (default: the viewer's zone), so a host that labels the value with a zone formats it in that same zone; the raw value when it is not a date or the zone is unknown                                                                                                                                                                                                          |
| `formatScheduledTaskRunTime(date, locale?)` / `formatScheduledTaskRunDate(date, locale?)`         | A run start's short time (`11:00 AM`) / its month and day without a year (`Nov 17`), in the viewer's zone                                                                                                                                                                                                                                                                                                                                                           |
| `formatScheduledTaskWeekday(day, locale?, style?)` / `formatScheduledTaskWeekdays(days, locale?)` | An APScheduler weekday (`0` is Monday) as a `ScheduledTaskWeekdayStyle.Long` or `Narrow` name / several as one locale list                                                                                                                                                                                                                                                                                                                                          |
| `hasScheduledTaskWindowEnded(endDate, now?)`                                                      | Whether a cron activity window's `endDate` is at or before `now` (default: the current time)                                                                                                                                                                                                                                                                                                                                                                        |
| `formatScheduledTaskNextRunTime(nextRunTime, labels, options?)`                                   | The `nextRunTime` instant in `options.browserTimezone` (default: `getBrowserTimezone()`) wrapped in `labels.withTimezone`, so the clock time and the named zone agree; no suffix when no zone resolves                                                                                                                                                                                                                                                              |
| `formatScheduledTaskActiveWindow(task, labels, locale?)`                                          | The cron activity window as task-zone wall times joined by `labels.range` and wrapped in `labels.withTimezone` (`UTC` when the task has none); it starts at `startDate`, else `nextRunTime`, else the next cron occurrence. Returns `undefined` without an `endDate`                                                                                                                                                                                                |
| `getScheduledTaskActivationBlock(task, now?)`                                                     | Why a task cannot be turned on: `ScheduledTaskActivationBlock.OneTimeFired` (a `date` trigger with no next run) or `WindowEnded` (a `cron` window whose `endDate` passed); `undefined` when it can                                                                                                                                                                                                                                                                  |
| `toScheduledTaskItem` / `toScheduledTaskItems`                                                    | `ScheduledTaskItem`(s) with the schedule label; the other fields are copied unchanged                                                                                                                                                                                                                                                                                                                                                                               |
| `formatScheduledTaskRunDuration(seconds, labels)`                                                 | Non-zero hour/minute/second units wrapped by `labels.suffix`, or `undefined` when absent                                                                                                                                                                                                                                                                                                                                                                            |
| `formatScheduledTaskRunTimestamp(start, seconds, labels, options?)`                               | `todayAt` or `dateAt`, plus the duration when `options.durationLabels` is given; `options.now` defaults to the current time                                                                                                                                                                                                                                                                                                                                         |
| `toScheduledTaskRunItem` / `toScheduledTaskRunItems`                                              | `ScheduledTaskRunItem`(s); an unknown status maps to `Missed`, `isUnread` uses the host's `conversationIdsMatch`                                                                                                                                                                                                                                                                                                                                                    |
| `classifyScheduledTaskDeleteError(status)`                                                        | `ScheduledTaskDeleteErrorKind`: `NotFound` (404/409), `Retryable` (502), otherwise `Generic`                                                                                                                                                                                                                                                                                                                                                                        |
| `selectScheduledTaskErrorMessage(details, messages)`                                              | `messages.adminConsentRequired`, else the trimmed upstream reason, else `messages.fallback`                                                                                                                                                                                                                                                                                                                                                                         |

```ts
import {
  toScheduledTaskItems,
  toScheduledTaskRunItems,
  type ScheduledTaskRunDurationLabels,
  type ScheduledTaskRunTimestampLabels,
  type ScheduledTaskScheduleLabels,
} from '@epam/ai-dial-chat-hooks/scheduled-tasks';

const scheduleLabels: ScheduledTaskScheduleLabels = {
  onceAt: (date) => `Once on ${date}`,
  everyNMinutes: (count) => `Every ${count} minutes`,
  hourlyAt: (minute) => `Every hour at :${minute}`,
  dailyAt: (time) => `Every day at ${time}`,
  weeklyAt: (day, time) => `Every ${day} at ${time}`,
  monthlyAt: (day, time) => `Monthly on day ${day} at ${time}`,
  invalid: 'Invalid schedule',
  recurringFallback: 'Recurring',
  withTimezone: (label, timezone) => `${label} (${timezone})`,
};
const durationLabels: ScheduledTaskRunDurationLabels = {
  hours: (count) => `${count}h`,
  minutes: (count) => `${count}m`,
  seconds: (count) => `${count}s`,
  suffix: (duration) => `(${duration})`,
};
const timestampLabels: ScheduledTaskRunTimestampLabels = {
  todayAt: (time) => `Today at ${time}`,
  dateAt: (date, time) => `${date} at ${time}`,
};

const items = toScheduledTaskItems(tasks, scheduleLabels, { locale: 'en' });
const runItems = toScheduledTaskRunItems(runs, {
  timestampLabels,
  durationLabels,
  conversations,
  conversationIdsMatch: (left, right) => left === right,
});
```

The detail view's dates name the zone they are shown in. The host supplies the suffix and the range wording:

```ts
import {
  formatScheduledTaskActiveWindow,
  formatScheduledTaskNextRunTime,
  getScheduledTaskActivationBlock,
} from '@epam/ai-dial-chat-hooks/scheduled-tasks';

const withTimezone = (label: string, timezone: string) =>
  `${label} (${timezone})`;

// "Nov 19, 2026, 5:45 PM (Europe/Kyiv)" for a viewer in Kyiv
const nextRun = task.nextRunTime
  ? formatScheduledTaskNextRunTime(
      task.nextRunTime,
      { withTimezone },
      { locale: 'en' },
    )
  : undefined;
// "Dec 1, 2026, 9:00 AM – Dec 31, 2026, 6:00 PM (America/New_York)"
const activeWindow = formatScheduledTaskActiveWindow(
  task,
  { withTimezone, range: (start, end) => `${start} – ${end}` },
  'en',
);
const activationBlock = getScheduledTaskActivationBlock(task);
```

Keep the formatter objects stable (module constants or `useMemo`) when the
mapping runs inside a memoized selector. `apps/chat` wraps these as
`buildScheduleLabel`, `mapScheduledTaskDtoToItem(s)`, `formatRunDuration`,
`formatRunTimestamp`, `mapScheduledTaskRunDtoToItem(s)`,
`getDeleteErrorMessageKey` and `resolveScheduledTaskErrorMessage`, each
building the formatters from `t()`.

### mapFormValuesToCreateBody / mapFormValuesToUpdateBody / mapScheduledTaskDtoToFormValues

Maps validated scheduled-task create/edit form values to their request bodies, and inverts that mapping back to editable form values — failing closed with an `UnsupportedTriggerReason` when a task's trigger cannot be represented losslessly by the editor. The body carries the wall time the user entered (cron `hour`/`minute`/`day_of_week`/`day`, an offset-less one-time `date`, and `T00:00:00.000`/`T23:59:59.999` window boundaries) next to a top-level `timezone`; DIAL Scheduler evaluates all of it in that zone, so a daily 09:00 task keeps running at 09:00 local time across daylight-saving changes and the browser's own offset is never involved. The reverse mapping reads the stored fields as they are and takes `values.timezone` from the DTO (`UTC` when absent); a one-time `date` or window boundary written by an older client as an instant (`Z` or an offset) is shown in the task's zone. A zone `Intl` does not know fails closed.

```ts
import {
  mapFormValuesToCreateBody,
  mapScheduledTaskDtoToFormValues,
} from '@epam/ai-dial-chat-hooks';

const body = mapFormValuesToCreateBody(formValues);
const result = mapScheduledTaskDtoToFormValues(scheduledTaskDto);
if (result.ok) {
  // result.values: ScheduledTaskCreateFormValues
}
```

### getNextCronOccurrence

Returns the next local `YYYY-MM-DDTHH:mm` at which a cron trigger with a fixed `hour`/`minute` fires in `timezone` after `from` (default: now) — cron fields are wall time in the task's zone, so the answer is wall time too — honouring its `day_of_week` (APScheduler Monday=0, one weekday or a comma list such as `'0,2,4'`) or `day` (a number or `'last'`) constraint. Returns `undefined` when the fields are not plain values it can evaluate (`*`, ranges, steps) or the zone is unknown. Available from the root and `./scheduled-tasks`.

```ts
import { getNextCronOccurrence } from '@epam/ai-dial-chat-hooks/scheduled-tasks';

getNextCronOccurrence(
  { fields: { hour: '9', minute: '0', day_of_week: '0' } },
  'Europe/Berlin',
  new Date('2026-10-07T08:00:00.000Z'),
); // '2026-10-12T09:00' — the next Monday
```

## Catalog Hooks

### useCatalogItemDetails

Headless hook for fetching and normalizing full detail data for any catalog item (model, agent, toolset, skill, or prompt). Accepts an injected `CatalogDetailsApi` adapter — the hook never constructs or imports a client itself. Returns three stable callbacks.

```ts
import { useCatalogItemDetails } from '@epam/ai-dial-chat-hooks';

const { onFetchDetails, onLoadContentFile, onLoadSkillDetailsFile } =
  useCatalogItemDetails({
    api, // CatalogDetailsApi — host-configured adapter
    skills, // SkillMetadataItemDto[] — all skills visible to the user
    isAdmin, // boolean
    dialCoreExternalUrl, // string | null | undefined
    skillOverviewLabels, // SkillOverviewLabels
    promptOverviewLabels, // PromptOverviewLabels
    deploymentLimitsLabels, // DeploymentLimitsLabels
    entityDetailsLabels, // optional Partial<EntityDetailsLabels>, memoised
    deploymentConnectLabels, // optional Partial<DeploymentConnectLabels>, memoised
    activeLocale, // optional string, resolves model custom route names
    primaryLocale, // optional string, their fallback content locale
  });

// Fetch full details for a catalog item (returns undefined on failure)
const details = await onFetchDetails(catalogItem);

// Load the text content of a file within the open skill package
const text = await onLoadContentFile(fileId);

// Download preview bytes for a skill file (throws on HTTP error)
const { bytes, mimeType } = await onLoadSkillDetailsFile(fileId);
```

#### API

`CatalogDetailsApi` is the injected adapter interface. Its methods mirror the server-api wrapper signatures used by the DIAL Chat app but carry no base URL, auth, CSRF, or context — the host constructs and configures the adapter.

**Options** (`UseCatalogItemDetailsOptions`):

| Name                      | Type                               | Description                                                  |
| ------------------------- | ---------------------------------- | ------------------------------------------------------------ |
| `api`                     | `CatalogDetailsApi`                | Host-configured API adapter.                                 |
| `skills`                  | `SkillMetadataItemDto[]`           | All skills visible to the user (personal + shared + public). |
| `isAdmin`                 | `boolean`                          | Whether the user has admin privileges.                       |
| `dialCoreExternalUrl`     | `string \| null \| undefined`      | DIAL Core external base URL for the Connect tab.             |
| `skillOverviewLabels`     | `SkillOverviewLabels`              | Labels for skill overview sections.                          |
| `promptOverviewLabels`    | `PromptOverviewLabels`             | Labels for prompt overview sections.                         |
| `deploymentLimitsLabels`  | `DeploymentLimitsLabels`           | Labels for the deployment limits table.                      |
| `deploymentConnectLabels` | `Partial<DeploymentConnectLabels>` | Optional translated generation API names; English defaults.  |
| `activeLocale`            | `string`                           | Optional display locale for custom route names.              |
| `primaryLocale`           | `string`                           | Optional fallback locale for them; else their first name.    |

**Returns** (`UseCatalogItemDetailsResult`):

| Name                     | Type                                                                         | Description                                                  |
| ------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `onFetchDetails`         | `(item: CatalogItem) => Promise<CatalogItemDetailsFetchResult \| undefined>` | Fetches full detail data; returns `undefined` on failure.    |
| `onLoadContentFile`      | `(fileId: string) => Promise<string \| undefined>`                           | Loads text content for a file within the open skill package. |
| `onLoadSkillDetailsFile` | `(fileId: string) => Promise<SkillFileContent>`                              | Downloads preview bytes; throws on HTTP error.               |

The skill branch (manifest download + parse, package file listing,
authoritative metadata fetch, in-package file loads) is delegated to
`useSkillItemDetails` below — `CatalogDetailsApi` extends that hook's
`SkillDetailsApi` port with the deployment and prompt methods.

### useSkillItemDetails

The skill-scoped half of the details pipeline, for hosts that only surface
skill details and therefore have no deployment/prompt ports to inject.
`useCatalogItemDetails` composes it internally; consuming it directly avoids
supplying the four unused adapter methods the full pipeline requires.

```ts
import { useSkillItemDetails } from '@epam/ai-dial-chat-hooks';

const { onFetchSkillDetails, onLoadContentFile, onLoadSkillDetailsFile } =
  useSkillItemDetails({
    api, // SkillDetailsApi — downloadSkillFile + listSkillFiles + getSkillMetadata
    skills, // SkillMetadataItemDto[] — all skills visible to the user
    skillOverviewLabels, // SkillOverviewLabels
  });

// Fetch full details for a skill catalog item (returns undefined on failure)
const details = await onFetchSkillDetails(skillCatalogItem);
```

**Options** (`UseSkillItemDetailsOptions`): `api`
(`SkillDetailsApi`), `skills` (`SkillMetadataItemDto[]`), and
`skillOverviewLabels` (`SkillOverviewLabels`).

**Returns** (`UseSkillItemDetailsResult`): `onFetchSkillDetails`,
`onLoadContentFile`, and `onLoadSkillDetailsFile`, with the same shapes as
the `useCatalogItemDetails` returns above.

### useSkillDetailsPanelData

The data pipeline behind a skill details side panel, for hosts that render
details from the skill listings directly. Resolves the selected skill across
the personal/shared/public arrays, maps it to a `CatalogItem` with its
ownership flags and folder prefix, fetches its details with cancellation, and
merges the fetch result into the item. It renders nothing — pairing it with a
details panel component (e.g. `@epam/ai-dial-skills`'s `SkillDetailsSidePanel`)
is the host's job.

```ts
import { useSkillDetailsPanelData } from '@epam/ai-dial-chat-hooks';

const {
  detailsPanelItem,
  isDetailsLoading,
  isStarred,
  onLoadSkillDetailsFile,
} = useSkillDetailsPanelData({
  api, // SkillDetailsApi — downloadSkillFile + listSkillFiles + getSkillMetadata
  skills, // SkillMetadataItemDto[] — the user's own skills
  sharedWithMe, // SkillMetadataItemDto[] | undefined
  publicSkills, // SkillMetadataItemDto[] | undefined
  skillId, // string | null — null resolves no item
  folderLabels, // DeploymentFolderLabels — personal/shared/public
  skillOverviewLabels, // SkillOverviewLabels
  favoriteIds, // ReadonlySet<string> — keyed by skill resource URL
});
```

**Options** (`UseSkillDetailsPanelDataOptions`): `api` (`SkillDetailsApi`),
`skills`/`sharedWithMe`/`publicSkills` (`SkillMetadataItemDto[]`, the latter
two optional), `skillId` (`string | null`), `folderLabels`
(`DeploymentFolderLabels`), `skillOverviewLabels` (`SkillOverviewLabels`),
and `favoriteIds` (`ReadonlySet<string>`).

**Returns** (`UseSkillDetailsPanelDataResult`): `detailsPanelItem`
(`CatalogItem | null` — the mapped item with fetched details merged in, `null`
while unselected or unresolved), `isDetailsLoading` (`boolean`),
`isStarred` (`boolean`), and `onLoadSkillDetailsFile` — the same loader
`useSkillItemDetails` returns, for previewing a file picked in the item's
Content tab. The details fetch is keyed on the item's id and cancelled on
change, so a favorite toggle that rebuilds the item does not refetch.

### resolveCatalogPrimaryAction

Pure async resolver for the catalog's "Use" primary action. Returns a discriminated `CatalogPrimaryActionResult` — either a deployment selection or a resolved prompt with optional parameter placeholders. Does not navigate, select, or show notifications — those remain the caller's responsibility.

```ts
import {
  resolveCatalogPrimaryAction,
  CatalogPrimaryActionType,
  type CatalogPrimaryActionResult,
} from '@epam/ai-dial-chat-hooks';

const action: CatalogPrimaryActionResult = await resolveCatalogPrimaryAction(
  catalogItem,
  fetchPrompt,
);

if (action.kind === CatalogPrimaryActionType.Prompt) {
  // action.id, action.name, action.description, action.content, action.hasParameters
} else {
  // CatalogPrimaryActionType.Deployment — action.id
}
```

### Catalog derivation helpers

Pure immutable helpers for deriving UI state from catalog item lists. All accept readonly arrays and return new arrays or sets without mutating their inputs.

```ts
import {
  filterCatalogItemsBySelector,
  filterHiddenOwnedItems,
  deriveFavoriteItems,
  deriveAvailableTabIds,
  reconcileFilterTopics,
} from '@epam/ai-dial-chat-hooks';

// Keep only items listed under a tab in visibleTypes (getCatalogItemTabs) whose supportsChat is not false (for selector mode)
const selected = filterCatalogItemsBySelector(
  items,
  new Set([CatalogEntityType.Model]),
);

// Remove items owned by the current user when hideOwned is true
const visible = filterHiddenOwnedItems(items, hideOwned);

// Extract user-favorited items in original order
const favorites = deriveFavoriteItems(items);

// Derive available tab ids (in tabOrder sequence) from the tabs items are listed under
const tabs = deriveAvailableTabIds(items, tabOrder);

// Intersect persisted filter topics with those that still exist in items
const topics = reconcileFilterTopics(persistedTopics, items);
```

### useCatalogEditNavigation

Owns the catalog's edit/delete/create-menu navigation: routing the details panel's Edit action to the right editor URL for each item type, deleting an item through the endpoint its type owns and refetching on completion, and building the Create dropdown's options. Every editor route arrives as an injected `CatalogEditNavigationUrls` adapter — the hook knows no route path or query-parameter scheme, only "the URL to edit/create this kind of item".

**Parameters** (`UseCatalogEditNavigationParams`):

| Name                                                                          | Type                                                        | Description                                                                                          |
| ----------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `deployments`                                                                 | `DeploymentItemDto[]`                                       | Used to tell a custom app apart from a schema-based app, and to find its schema, when routing Edit.  |
| `isCustomAppsEnabled`                                                         | `boolean`                                                   | Gates the custom-app editor route and Create option.                                                 |
| `isSchemaAppsEnabled`                                                         | `boolean`                                                   | Gates the runner (schema-based app) Create options.                                                  |
| `isHideCustomAppCreationEnabled`                                              | `boolean`                                                   | Hides the runner and custom-app Create options.                                                      |
| `isToolsetsEnabled`                                                           | `boolean`                                                   | Gates the toolset Create option.                                                                     |
| `isPromptsEnabled`                                                            | `boolean`                                                   | Gates the prompt Create option.                                                                      |
| `schemas`                                                                     | `ApplicationSchemaSummaryDto[]`                             | Application schemas (runners); each one except the custom-app schema gets its own Create option.     |
| `urls`                                                                        | `CatalogEditNavigationUrls`                                 | Injected editor-route URL builders.                                                                  |
| `onNavigate`                                                                  | `(url: string) => void`                                     | Navigates the host to a URL built by `urls`.                                                         |
| `deletePrompt`                                                                | `(id: string) => Promise<unknown>`                          | Deletes a personal or shared prompt.                                                                 |
| `deleteToolset`                                                               | `(id: string) => Promise<unknown>`                          | Deletes a toolset.                                                                                   |
| `deleteSkill`                                                                 | `(bucket: string, path: string) => Promise<unknown>`        | Deletes a skill package.                                                                             |
| `deleteApplication`                                                           | `(id: string) => Promise<unknown>`                          | Deletes a deployment/application.                                                                    |
| `refetchPrompts` / `refetchToolsets` / `refetchSkills` / `refetchDeployments` | `() => Promise<void>`                                       | Refreshes the deleted item's list.                                                                   |
| `onDeleteSuccess`                                                             | `(item: CatalogItem) => void`                               | Called after a successful delete, so the host can notify with its own entity/operation vocabulary.   |
| `labels`                                                                      | `CatalogEditNavigationLabels`                               | Localized notification and Create-menu copy, resolved by the host.                                   |
| `onNotify`                                                                    | `(notification: CatalogEditNavigationNotification) => void` | Called to surface a host notification when a delete fails.                                           |
| `onSkillUploadClick`                                                          | `() => void`                                                | Called when the Create menu's Skill → Upload option is picked.                                       |
| `canCreateCustomApp?` / `canCreateToolset?` / `canCreatePrompt?`              | `boolean`                                                   | Host-resolved creation decisions for that Create option, on top of its feature flag. Default `true`. |
| `canCreateSkill?`                                                             | `boolean`                                                   | Gates the Skill group and both its children (no feature flag). Default `true`.                       |
| `canCreateSchema?`                                                            | `(schemaId: string) => boolean`                             | Whether a runner Create option is offered for this exact schema id. Defaults to every schema.        |

The creation inputs narrow only the Create menu — `createOptions`, `createMenuByType`, `createSearch`, and `hasCreateOptions`. They never change `handleEdit`, `handleDelete`, or the schemas edit routing resolves against, and they cannot offer an option whose feature flag is off. A host without a creation policy omits them and keeps the flag-only menu. The hook takes plain decisions: it reads no roles, configuration, or app state.

`CatalogEditNavigationUrls` has one URL-builder pair per item kind — `buildPromptEditUrl(promptId)` / `buildPromptCreateUrl()`, and the same edit/create pair for `Skill`, `Toolset`, and `CustomApp` — plus `buildQuickAppEditUrl(schemaId, appId)` / `buildQuickAppCreateUrl(schemaId)`, which every runner schema (the quick app included) uses.

**Returns** (`UseCatalogEditNavigationResult`):

| Name               | Type                                                       | Description                                                                                                                                                                                                                                                                                                              |
| ------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `handleEdit`       | `(item: CatalogItem) => void`                              | Navigates to the right editor URL for the item's type.                                                                                                                                                                                                                                                                   |
| `handleDelete`     | `(item: CatalogItem) => Promise<void>`                     | Deletes the item and notifies the outcome.                                                                                                                                                                                                                                                                               |
| `createOptions`    | `DropdownItem[]`                                           | The Create dropdown's items, gated by the enabled feature flags and filtered by the search query: Toolset, Skill and Prompt sorted by label, then a divider and a `labels.createRunners` header, then Custom App and the runners sorted by label. The divider and header appear only while both sections hold an option. |
| `createSearch`     | `CatalogCreateSearch \| undefined`                         | The Create menu's search state for `Catalog`'s `createSearch` prop; `undefined` when no runner option is creatable.                                                                                                                                                                                                      |
| `createMenuByType` | `Partial<Record<CatalogEntityType, CatalogTabCreateMenu>>` | The same menu narrowed per entity type, for `Catalog`'s `createMenuByTab` prop: agents get the runners and custom app (with `createSearch`), toolsets, skills and prompts their own options; models have no entry.                                                                                                       |
| `hasCreateOptions` | `boolean`                                                  | Whether any Create option passes the feature flags and creation decisions, before the search query is applied. Hide the host's Create controls when it is `false`; a search that matches nothing leaves it `true`.                                                                                                       |

```tsx
import {
  useCatalogEditNavigation,
  type CatalogEditNavigationLabels,
  type CatalogEditNavigationUrls,
} from '@epam/ai-dial-chat-hooks';

const urls: CatalogEditNavigationUrls = {
  buildPromptEditUrl: (id) => `${ROUTES.PromptEditor}?id=${id}`,
  buildPromptCreateUrl: () => ROUTES.PromptEditor,
  // ...buildSkillEditUrl/buildSkillCreateUrl, buildToolsetEditUrl/buildToolsetCreateUrl,
  // buildCustomAppEditUrl/buildCustomAppCreateUrl, buildQuickAppEditUrl/buildQuickAppCreateUrl
};

const labels: CatalogEditNavigationLabels = {
  createToolset: t('catalog.create.toolset'),
  createCustomApp: t('catalog.create.customApp'),
  createSkill: t('catalog.create.skill'),
  createSkillWriteInstructions: t('catalog.create.skillWriteInstructions'),
  createSkillUpload: t('catalog.create.skillUpload'),
  createPrompt: t('catalog.create.prompt'),
  createRunners: t('catalog.create.runners'),
  deleteError: t('catalog.details.deleteError'),
};

const {
  handleEdit,
  handleDelete,
  createOptions,
  createSearch,
  hasCreateOptions,
} = useCatalogEditNavigation({
  deployments,
  isCustomAppsEnabled,
  isSchemaAppsEnabled,
  isHideCustomAppCreationEnabled,
  isToolsetsEnabled,
  isPromptsEnabled,
  schemas,
  urls,
  onNavigate: navigate,
  deletePrompt,
  deleteToolset,
  deleteSkill,
  deleteApplication,
  refetchPrompts,
  refetchToolsets,
  refetchSkills,
  refetchDeployments,
  onDeleteSuccess: (item) => notifyOperationSuccess(item),
  labels,
  onNotify: showErrorNotification,
  onSkillUploadClick: openSkillUploadDialog,
  // Optional host creation decisions; omitted ones allow creation.
  canCreateSkill,
  canCreateSchema,
});
```

### useCatalogItemDelete

The delete handler `useCatalogEditNavigation` returns, for a host that builds its
own Edit and Create flows. `useCatalogItemDelete(params)` returns
`(item) => Promise<void>`: it deletes a prompt, toolset or skill through its own
operation (a skill by the bucket and path parsed from its resource URL) and any
other item as an application, refetches that listing and calls
`onDeleteSuccess`. On failure it calls `onNotify` with `deleteErrorLabel` and
the request's trace id, then rethrows so a confirmation stays open.
`UseCatalogItemDeleteParams` and `CatalogItemDeleteNotification` are exported.
Available from the root and `./catalog`.

```ts
import { useCatalogItemDelete } from '@epam/ai-dial-chat-hooks/catalog';

const handleDelete = useCatalogItemDelete({
  deletePrompt,
  deleteToolset,
  deleteSkill,
  deleteApplication,
  refetchPrompts,
  refetchToolsets,
  refetchSkills,
  refetchDeployments,
  onDeleteSuccess: notifyDeleted,
  deleteErrorLabel: t('catalog.details.deleteError'),
  onNotify: showErrorNotification,
});
```

### rememberPublishFolderKey / hasPublishFolderWriteAccess

The publish-destination rules `usePublishFolders` applies, for a host that
builds its own folder tree. `rememberPublishFolderKey(storedKeys, folderKey)`
returns the remembered destination keys with `folderKey` moved to the front and
the list capped at 50, or `undefined` when nothing changes (an empty key, or one
already first); a stored value that is not an array of strings is ignored.
`hasPublishFolderWriteAccess(folderPath)` is `false` for a folder under a
`Production` segment; it is the fallback `usePublishFolders` returns as
`hasPublishWriteAccess` until the host passes `canPublishTo` (for example from
`buildFolderGuards`), which then replaces it and also hides a remembered
destination the rule refuses. `usePublishFolders` also takes an optional
`isFolderVisible(folderPath)`: a folder it refuses is dropped from
`folderItems` with its whole subtree, also when it comes from a remembered key
or a folder created in this session, so it never comes back through them (for
example `isPublicFolderVisible` of `useOrgUnits`, with the path joined by `/`).
Without it every folder is listed. Available from the root and `./catalog`.

```ts
import {
  hasPublishFolderWriteAccess,
  rememberPublishFolderKey,
} from '@epam/ai-dial-chat-hooks/catalog';

const next = rememberPublishFolderKey(storedKeys, toFolderPathKey(folderPath));
if (next) setStoredKeys(next);
```

### useResourceFolders / parseResourceFolderPath

`useResourceFolders({ listFolders, isEnabled })` lazily loads one resource
type's personal folder tree for a destination picker: the root once
`isEnabled` (default `true`) is first true, then one listing per expanded
folder. `listFolders(path)` is the host's already-bound listing operation (a
plain-text path, `''` for the root) returning a `ResourceFoldersResponseDto`;
the hook builds no request itself. `onCreateFolder` adds a folder to the
in-memory tree only, kept across later listings. `hasError` is `true` while
any folder's last fetch failed, and `retry()` re-fetches those folders. Pass
`folderItems`, `expandedPaths`, `onExpandedPathsChange` and `loadingPaths` to a
`FolderDestinationRoot` of `@epam/ai-dial-publish-panel`'s multi-root tree.

`parseResourceFolderPath(id)` returns the decoded folder segments of a personal
resource id `{type}/{bucket}/{folder…}/{name}` — `[]` at the bucket root or for
an id that is not a full resource id. Both are available from the root and
`./catalog`.

```ts
import {
  parseResourceFolderPath,
  useResourceFolders,
} from '@epam/ai-dial-chat-hooks/catalog';

const personal = useResourceFolders({
  listFolders: listApplicationFolders,
  isEnabled: isPanelOpen,
});
const currentFolder = parseResourceFolderPath(application.id);
```

### useResourceSavePanel / runResourceSave

`useResourceSavePanel(params)` owns the Save panel flow for one resource and
returns `panelProps` to spread on `StandaloneSaveToFolderPanel` from
`@epam/ai-dial-publish-panel`, plus `submit()`. It covers:

- the Personal root, loaded through `useResourceFolders`;
- the Organization root, built from the `organizationFolders` a host gets
  from `usePublishFolders`; omit it when the user may not publish, and the
  root is not offered;
- the version choice, checked against `versionPattern` and reported as a
  `ResourceSaveVersionError` (`Invalid`, `Unchanged`, `Exists`) that
  `labels.getVersionError` turns into text;
- the private dependencies of what is being saved: pass `loadDependencies`
  (`() => Promise<PublishDependency[]>`, already mapped with
  `mapResourceDependencyDto`) and `panelProps.dependencies` holds its result while
  the committed destination is under the Organization root, whether the save then
  sends a publication request or writes directly into an org unit. It is empty for
  the Personal root, while the read is in flight, after a failed read and after a
  read that finished once the destination moved away; it never blocks Save. For
  application values that are not saved yet, build the read with
  `PublishApiClient.getApplicationValuesPublishDependencies({ schemaId, properties })`.
  The list is also read while an Organization folder is only being browsed in
  the folder view, so a folder that cannot take the dependencies is disabled
  before it is committed; `panelProps.dependencies` still shows it only for a
  committed Organization destination.
- the namespaces a direct write needs: pass `getMissingNamespaces(folderPath,
namespaces)` (the namespaces, among those asked, where the user may not write
  into the unit that owns the folder; `getMissingDirectWriteNamespaces` builds it
  from the `useOrgUnits` answers) and `getMissingNamespacesReason(missing)` (the
  host's translated text). With a `getDisabledReason` given, a folder on the
  direct path where the namespace of any listed dependency
  (`getDependencyOrgUnitNamespaces`: a `file` has none) is missing is returned
  with that reason through `panelProps.getDisabledReason`, like the application's
  own namespace. Without the dependencies known (an application with an embedded
  editor) nothing is disabled and the server's check after the save decides.
- a taken name found before Save: when `publishClient` has `checkPublishTarget`
  (the `PublishApiClient` from `createPublishApiClient` does) and the host gives
  `getTargetTakenReason(folderPath, version)` (`version` is the typed one for
  "Save as new version", `undefined` for "Keep version") and `getDisabledReason`
  (the reason is returned through it), the committed destination of a direct write into a unit
  folder is checked through `checkPublishTarget` (entity type, resource id, folder,
  version): without a version for "Keep version", and with
  the typed version for "Save as new version", only once it matches
  `versionPattern`, differs from `currentVersion` and 400 ms have passed without
  typing. A taken name disables Save with the reason; an answer that arrives
  after the folder or version changed is discarded, a failed check leaves Save
  enabled, and nothing is asked for a Personal folder, a folder created in this
  session, a destination that sends a publication request or a resource that is
  not saved yet (a create adapter). The refusal after the save stays as the
  safety net.
- two host-supplied sentences: `dependenciesNote` is passed through as
  `panelProps.dependenciesNote` only for a committed Organization destination,
  and `iconNote` becomes `panelProps.destinationNote` only on a direct write into
  a unit folder where `getMissingNamespaces` reports `files` as missing; pass
  `iconNote` only when the saved resource has an uploaded icon.
- the folder-reference rule: pass `hasAdminAccess` (from `useOrgUnits`) and
  `folderReferenceNote`. When a listed dependency is a folder of files
  (`isFolder`) and the user is not a DIAL admin, an Organization destination
  that would otherwise be a direct write takes the publication request instead,
  the folder stays selectable, and `folderReferenceNote` becomes
  `panelProps.destinationNote` in place of the icon sentence. Without
  `hasAdminAccess` the rule does not apply.

The host owns everything else: the resource summary, the panel's own labels,
`onClose`, and the notification it shows from `onSaved(result, choice)`. The
hook reads no i18n, app context or storage.

`runResourceSave(adapter, choice, publish)` is the orchestrator the hook runs.
With an edit adapter (`ResourceEditSaveAdapter`) it saves in place or as a
new version, then moves into another Personal folder, or publishes to an
Organization folder. The publish request carries `choice.rules` when the
choice has them, and no rules key otherwise, so DIAL Core keeps any rules
already stored on the folder. With a create adapter (`ResourceCreateSaveAdapter`, told
apart by `isResourceCreateAdapter`) it calls `createIn` with the chosen
Personal folder, or with the root before publishing; the result's `isCreated`
is then `true`, and the panel offers no version choice. A failure after the save resolves with the
`ResourceSaveOutcome` `SavedButMoveFailed`, `SavedButPublishFailed` or
`SavedButOrgUnitWriteFailed`.

An Organization destination takes a direct write instead of a publish request
when `choice.isDirectWrite` is `true` and the adapter has `saveIntoOrgUnit`
(`ResourceOrgUnitWriter`): the steps before it are the Organization rows, then
`saveIntoOrgUnit(savedId, folderPath)` replaces `publish`, and the result's
`isWrittenToOrgUnit` is `true`. When that direct write fails with the server's `422` code
`folderReferenceNeedsRequest` (`OrgUnitCopyErrorCode` of the generated client, read through
`getApiErrorDetails`; the application, or an application dependency the server would copy, refers to a folder of files and the user is not a DIAL
admin), the save continues with `publish` for the saved id instead, the result's `isPublished` is
`true` and `isWrittenToOrgUnit` stays `false`; a failed `publish` then gives
`SavedButPublishFailed`, and any other direct-write failure stays
`SavedButOrgUnitWriteFailed`. `useResourceSavePanel` sets `isDirectWrite`
from its optional `canSaveDirectlyTo(folderPath)` parameter (for example from
`buildFolderGuards`), only for the Organization root, and for such a
destination it fetches no rules and hides the rules editor through
`accessRules.isHiddenFor`. Without the parameter every
Organization destination keeps the publish rows. The optional
`getDisabledReason(folderPath, root)` parameter (for example the guards'
`getDisabledReason`) is returned to the panel as
`panelProps.getDisabledReason(destination)`; a committed destination for which
it returns a reason disables Save (`isSubmitDisabled`) and makes `submit` do
nothing, and the main view shows the reason.

The module also exports:

- `SaveDestinationRoot` (`Personal`, `Organization`);
- the `SavedResource`, `ResourceSaveChoice`, `ResourceSaveResult` and
  `PublishSavedResource` types;
- `ResourceSaveError`, for a failure whose message is already translated;
- `createPublishSavedResource(publishClient)`.

All of it is available from the root and `./catalog`.

```ts
import {
  getMissingDirectWriteNamespaces,
  useResourceSavePanel,
} from '@epam/ai-dial-chat-hooks';

const { panelProps } = useResourceSavePanel({
  isOpen,
  adapter,
  resourceId: application.id,
  currentFolderPath: parseResourceFolderPath(application.id),
  currentVersion: application.version,
  versionPattern: /^\d+(\.\d+)*$/,
  listPersonalFolders: listApplicationFolders,
  organizationFolders: canPublish ? publishFolders : undefined,
  publishClient,
  getMissingNamespaces: (folderPath, namespaces) =>
    getMissingDirectWriteNamespaces(
      { isEnabled, status, canSaveDirectlyAt },
      folderPath,
      namespaces,
    ),
  getMissingNamespacesReason: (missing) =>
    `You have no write access to ${missing.join(', ')} in this folder`,
  labels: {
    personalRoot: 'Personal',
    organizationRoot: 'Organization',
    foldersLoadError: 'Folders could not be loaded',
    saveError: 'Saving failed',
    getVersionError: (error, version) => `${error}: ${version}`,
  },
  areAccessRulesEnabled: !isOrgUnitsEnabled,
  ruleSourceOptions: ['title', 'role', 'dial_roles'],
  onSaved: (result, choice) => notifySaved(result, choice),
});
```

Publication access rules are off unless the host passes `areAccessRulesEnabled`
(the chat app: while its org-units feature is off) together with
`publishClient.getPublishRules` (`createPublishApiClient` provides it). Then the
Organization root takes rules (`hasAccessRules`), `panelProps.accessRules`
carries the editor state with `ruleSourceOptions` and `labels.accessRules`, the
rules of the Organization folder the user browses are loaded and kept while it
stays chosen, the committed folder's rules are read again when another folder
was browsed meanwhile, Save waits while they load or after they failed, and the
publication request sends them. `toPublishRuleDto` maps a `PublicationRule` to
the request shape.

```ts
const publishClient = createPublishApiClient(publishApi);
```

### Resource save adapters

These functions build the `ResourceSaveAdapter` for each resource type.
Each one takes a configured generated client and never creates one:

- **`createEmbeddedApplicationSaveAdapter({ applicationsApi, applicationId, runEmbeddedSave, getCommitFailedMessage, publishClient? })`**
  is for Quick Apps, whose embedded editor is the only writer. A new version
  runs in three steps:
  1. fork the stored application;
  2. run the editor's save on the original;
  3. commit, which swaps the two bodies.

  If the save fails, the fork is deleted. If the commit fails, it throws a
  `ResourceSaveError` with `getCommitFailedMessage(version)`.

  It also gives the adapter `saveIntoOrgUnit(id, folderPath)`, which copies the
  saved application into an org-unit folder of the public bucket through
  `publishClient.copyCatalogEntityToOrgUnit('application', id, { folderPath })`
  and never overwrites; for an application the BFF also copies its first-level private dependencies and its uploaded icon and answers 403 naming the namespaces the user cannot write. `publishClient` is a `ResourceSavePublishClient`, the
  `PublishApiClient` from `createPublishApiClient`; `createOrgUnitWriter(publishClient, entityType)`
  builds the same `saveIntoOrgUnit` for any other adapter. `publishClient` is optional on every adapter factory (as in `useSkillEditorSubmit`): without it the adapter has no `saveIntoOrgUnit` and keeps only the publish path, and `isWrittenToOrgUnit` on a result is optional, so a host built before org units needs no change. A host that wants the direct write passes the client and a BFF that serves `copy-to-org-unit`.

- **`createHostApplicationSaveAdapter({ applicationsApi, applicationId, update, createVersion, getMissingIdMessage, publishClient? })`**
  is for applications the host writes itself. A new version is a create-only
  `createVersion(version, folderPath)`; when it resolves without an `id`, it
  throws a `ResourceSaveError` with `getMissingIdMessage()`, so the Save panel
  shows the host's translated text inline.
- **`createToolsetSaveAdapter({ toolsetsApi, toolsetId, body, publishClient? })`** writes a new
  version with `createOnly: true` into the chosen folder.
- **`createPromptSaveAdapter({ promptsApi, promptId, body, publishClient? })`** is unversioned:
  it updates the prompt and then moves it.
- **`createPromptFolderLister(promptsApi)`** returns the `listPersonalFolders`
  for prompts, one folder level built from the prompt listing.
- **`createToolsetCreateAdapter({ toolsetsApi, body, publishClient? })`** and
  **`createPromptCreateAdapter({ promptsApi, body, publishClient? })`** create a new toolset
  (create-only) or prompt in the chosen folder.
- **`createSkillFolderLister(skillsApi, bucket)`** returns the
  `listPersonalFolders` for skills: the grouping folders of one level, across
  every listing page.
- **`createMergedFolderLister(listers)`** combines several
  `listPersonalFolders`-shaped listers into one: it calls every lister for the
  same path in parallel, lists each folder `path` once (the first lister's
  entry wins), sorts by name (numeric, case-insensitive) and rejects when any
  lister rejects, so the Save panel's Retry fetches every source again. The
  listers arrive already bound to the host's clients; the helper knows no
  endpoint.
- **`withResourceNameConflictMessages(adapter, messages)`** wraps the create,
  in-place and new-version steps of any `ResourceSaveAdapter` so that a `409`
  rejecting a duplicate name and version reaches the Save panel as a
  `ResourceSaveError` carrying `messages[kind]`. `messages` holds one already
  translated string per `ResourceNameConflictKind` (`Agent` or `Toolset`).
  Moving a saved resource is left untouched, and any other failure passes
  through. **`getResourceNameConflictKind(error)`** returns that kind for such
  a `409`, or `undefined`.
- **`withResourceCreateGuard(adapter, getCreateBlockedMessage)`** re-checks
  creation on every `createIn` of a create adapter: when
  `getCreateBlockedMessage()` returns an already translated message, the step
  rejects with a `ResourceSaveError` carrying it, which the Save panel shows
  inline, and the wrapped `createIn` never runs. It returns an edit adapter
  unchanged. Use it when the permission to create can change while the panel
  is open.

The client parameters are typed as the narrow `Pick`s
`ResourceSaveApplicationsApi`, `ResourceSaveToolsetsApi`,
`ResourceSavePromptsApi` and `ResourceSaveSkillsApi`. All of it is available from the root and
`./catalog`.

```ts
import {
  createMergedFolderLister,
  createPromptFolderLister,
  createToolsetSaveAdapter,
} from '@epam/ai-dial-chat-hooks/catalog';

const adapter = createToolsetSaveAdapter({
  toolsetsApi,
  toolsetId: toolset.id,
  body,
});
const listPromptFolders = createPromptFolderLister(promptsApi);
// listFileFolders: the host's own wrapper of its file-folder listing.
const listPersonalFolders = createMergedFolderLister([
  listPromptFolders,
  listFileFolders,
]);
```

### useCatalogToolsetCredentials

Owns the catalog's toolset credential login/logout flow: wires `useToolsetLogin` (see OAuth Popup Flow) to the host's DIAL Core operations, resolves each outcome to a notification and toolset refetch, and owns the notification copy for every credential level / API-key / org-fallback combination. Every backend call and OAuth callback route arrives as an injected parameter — the hook constructs no client instance and reads no app context or i18n.

**Parameters** (`UseCatalogToolsetCredentialsParams`):

| Name              | Type                                                                  | Description                                                      |
| ----------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `isAdmin`         | `boolean`                                                             | Whether the user has admin privileges.                           |
| `toolsets`        | `DialToolsetDto[]`                                                    | All toolsets, used to look up OAuth client settings.             |
| `refetchToolsets` | `() => Promise<void>`                                                 | Refreshes the toolset list after a successful login/logout.      |
| `callbackPath`    | `string`                                                              | The host's OAuth callback route, forwarded to `useToolsetLogin`. |
| `loginToolset`    | `(toolsetId: string, body: ToolsetLoginBodyDto) => Promise<unknown>`  | Submits credentials at one level.                                |
| `logoutToolset`   | `(toolsetId: string, body: ToolsetLogoutBodyDto) => Promise<unknown>` | Clears credentials at one level.                                 |
| `getToolset`      | `(toolsetId: string) => Promise<DialToolsetDto>`                      | Re-reads a toolset to verify a reported OAuth cancellation.      |
| `repair`          | `ToolsetRepairOptions` (optional)                                     | The repair operation (`repairToolset`) and its copy (`labels`).  |
| `labels`          | `ToolsetCredentialsLabels`                                            | Localized notification copy, resolved by the host.               |
| `onNotify`        | `(notification: ToolsetCredentialsNotification) => void`              | Called to surface a host notification.                           |

`ToolsetCredentialsLabels` holds a title plus a `ToolsetCredentialsMessageLabels` (`user` / `org` / `global` formatter functions, each `(params: { name: string; version?: string }) => string`) for each of four outcomes — `loginSuccess`, `apiKeyAddedSuccess`, `logoutSuccess`, `apiKeyDeletedSuccess` — plus three flat error strings: `popupBlockedError`, `loginFailedError`, `logoutFailedError`. The optional `repair` (`ToolsetRepairOptions`) pairs `repairToolset: (toolsetId: string) => Promise<unknown>` with its `labels` (`ToolsetRepairLabels`): `success`, `authServerUnavailableError` (shown when the API answers 424) and `failedError`. Passing both together keeps a host from wiring the operation without its copy.

**Returns** (`UseCatalogToolsetCredentialsResult`):

| Name           | Type                                                                                         | Description                                                                                                                     |
| -------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `handleLogin`  | `(item: CatalogItem, params: { level: CredentialsLevel; apiKey?: string }) => Promise<void>` | Runs one login attempt and notifies the outcome.                                                                                |
| `handleLogout` | `(item: CatalogItem, params: { level: CredentialsLevel }) => Promise<void>`                  | Clears credentials and notifies the outcome.                                                                                    |
| `handleRepair` | `((item: CatalogItem) => Promise<void>) \| undefined`                                        | Repairs the toolset, notifies the outcome and refetches; rejects after notifying a failed repair; `undefined` without `repair`. |

```tsx
import {
  useCatalogToolsetCredentials,
  type ToolsetCredentialsLabels,
  type ToolsetRepairOptions,
} from '@epam/ai-dial-chat-hooks';

const labels: ToolsetCredentialsLabels = {
  loginSuccessTitle: t('catalog.credentials.loginSuccessTitle'),
  loginSuccess: {
    user: ({ name, version }) =>
      t('catalog.credentials.loginSuccessUser', { name, version }),
    org: ({ name, version }) =>
      t('catalog.credentials.loginSuccessOrg', { name, version }),
    global: ({ name, version }) =>
      t('catalog.credentials.loginSuccessGlobal', { name, version }),
  },
  // ...apiKeyAddedSuccess, logoutSuccess, apiKeyDeletedSuccess follow the same shape
  popupBlockedError: t('catalog.credentials.popupBlockedError'),
  loginFailedError: t('catalog.credentials.loginFailedError'),
  logoutFailedError: t('catalog.credentials.logoutFailedError'),
};

const repair: ToolsetRepairOptions = {
  repairToolset,
  labels: {
    success: t('catalog.details.repair.success'),
    authServerUnavailableError: t(
      'catalog.details.repair.authServerUnavailableError',
    ),
    failedError: t('catalog.details.repair.error'),
  },
};

const { handleLogin, handleLogout, handleRepair } =
  useCatalogToolsetCredentials({
    isAdmin,
    toolsets,
    refetchToolsets,
    callbackPath: ROUTES.ToolsetSignIn,
    loginToolset,
    logoutToolset,
    getToolset,
    repair,
    labels,
    onNotify: showNotification,
  });

<Catalog onRepair={handleRepair} /* ... */ />;
```

## Skill Utilities

### isValidSkillRelativePath / normalizeSkillName / buildSkillManifest / buildSkillManifestFromFrontmatter / parseSkillManifest / unpackSkillArchive

Client-side skill-authoring helpers: validates a relative file path against the backend's naming rules (inline feedback only — the server stays authoritative), normalizes a skill name to the DIAL naming convention, builds/parses a `SKILL.md`'s YAML frontmatter plus instructions body, and unpacks a whole-skill ZIP archive into its manifest text, its `files` map, and the `folders` its empty-folder markers stand for. `unpackSkillArchive` is async: it loads the ZIP engine (`fflate`) on first use, so the engine stays out of a host's entry chunk.

```ts
import {
  buildSkillManifest,
  parseSkillManifest,
  normalizeSkillName,
} from '@epam/ai-dial-chat-hooks';

const manifestText = buildSkillManifest({
  name: normalizeSkillName('My Skill'),
  description: 'Summarizes documents',
  instructions: 'You are a summarization assistant...',
});

const { frontmatter, instructions } = parseSkillManifest(manifestText);
```

### getSkillFieldLengthViolations / SKILL_TEXT_FIELD_MAX_LENGTHS

Returns, for each of a skill's `name`, `description` and `instructions` values that is longer than its limit once trimmed, the limit it exceeds (256, 2000 and 50000 — the shared entity limits from `@epam/ai-dial-chat-shared`). `useSkillEditorSubmit` uses it to show `messages.tooLong(limit)` as the user types and to block a submit.

```ts
import {
  getSkillFieldLengthViolations,
  SKILL_TEXT_FIELD_MAX_LENGTHS,
} from '@epam/ai-dial-chat-hooks';

const violations = getSkillFieldLengthViolations(values);
// e.g. { name: 256 } when values.name is 300 characters long
const nameLimit = SKILL_TEXT_FIELD_MAX_LENGTHS.name;
```

### parseSkillManifestDocument

Splits a `SKILL.md` into its frontmatter fields (`name`, `description`, and recognised `about.*` fields) and its prose body. Never throws — a file with no frontmatter fence resolves to the whole input as `body`.

```ts
import { parseSkillManifestDocument } from '@epam/ai-dial-chat-hooks';

const { name, description, about, body } =
  parseSkillManifestDocument(rawManifestText);
```

### startsWithFrontmatterBlock

Reports whether a text value's first non-blank line is a bare `---` fence closed by a later bare `---` — i.e. whether appending it after `buildSkillManifest`'s own fence would produce a `SKILL.md` with two frontmatter blocks. Detection is structural, not YAML-based, so a pasted block whose fenced content fails to parse is still reported; a single unclosed fence and a `---` appearing later in the body are not.

```ts
import { startsWithFrontmatterBlock } from '@epam/ai-dial-chat-hooks';

startsWithFrontmatterBlock('---\nname: pdf\n---\n\n# PDF Tools'); // true
startsWithFrontmatterBlock('# PDF Tools\n\n---\n\nMore.'); // false
```

### skillFileToAttachment

Converts a skill supporting file's in-memory bytes into the `Attachment` shape the chat attachment-canvas pipeline expects, so it can be previewed the same way a chat attachment is.

```ts
import { skillFileToAttachment } from '@epam/ai-dial-chat-hooks';

const attachment = skillFileToAttachment(fileTreeNode, {
  bytes: fileBytes,
  mimeType: 'text/markdown',
});
```

### nameFromPath / skillFileBytesToBlob / buildSkillManifestForSubmit / buildSkillFilesPayload

Small file-tree and submit-payload helpers shared by skill-editing UI: resolves a skill-relative path's display name (its final segment), wraps raw supporting-file bytes in a `Blob` (copying them so the source buffer can be reused) ahead of an upload request, builds `SKILL.md` for a create/edit submission (reassigning onto the loaded/imported frontmatter when one exists, otherwise building fresh), and builds the ordered `filePaths`/`files` payload `createSkill`/`updateSkill` expect from the editor's file tree and in-memory content map. A folder node with no descendants is sent as a zero-byte `<folder>/.dial_folder` marker after the real files, so an empty folder survives the save.

```ts
import {
  buildSkillFilesPayload,
  buildSkillManifestForSubmit,
  nameFromPath,
  skillFileBytesToBlob,
} from '@epam/ai-dial-chat-hooks';

nameFromPath('agents/analyzer.md'); // 'analyzer.md'
const blob = skillFileBytesToBlob(fileBytes);

const skillManifest = buildSkillManifestForSubmit(
  frontmatter,
  'good-morning',
  'Summarizes documents',
  'You are a summarization assistant...',
);
const { filePaths, files } = buildSkillFilesPayload(
  fileTreeNodes,
  filesContent,
);
```

### SKILL_FOLDER_MARKER / isSkillFolderMarkerPath / skillFolderMarkerParent

The empty-folder marker name (`.dial_folder`, the same `HIDDEN_FILE` DIAL uses for empty folders elsewhere) and the helpers that recognise a marker path and resolve the folder it stands for. `buildSkillFilesPayload` writes markers, `unpackSkillArchive` and `useSkillEditorLoad` turn them back into folder nodes, `buildSkillContentTree` hides them, and `isValidSkillRelativePath` rejects the name for user input.

```ts
import {
  isSkillFolderMarkerPath,
  skillFolderMarkerParent,
} from '@epam/ai-dial-chat-hooks';

isSkillFolderMarkerPath('docs/.dial_folder'); // true
isSkillFolderMarkerPath('.dial_folder'); // false — a root marker stands for no folder
skillFolderMarkerParent('docs/.dial_folder'); // 'docs'
```

### useSkillEditorLoad

Owns the edit-mode skill download/unpack/parse flow: the in-memory supporting-file map, the loaded manifest values and frontmatter, the concurrency ETag, and the `SkillEditorLoadState` machine driving a skill-editing form's loading/error/forbidden/not-found presentation. Create mode never leaves `Loaded` and starts with empty state. Accepts an already-configured `client` (the host's own `downloadSkill`/`downloadSkillFile`/`listSkillFiles` wrappers) rather than importing or configuring one itself.

```ts
import {
  useSkillEditorLoad,
  SkillEditorLoadState,
  type SkillEditorLoadClient,
} from '@epam/ai-dial-chat-hooks';

// Host-owned adapter over the generated `SkillsApi` client — see
// `SkillEditorLoadClient` for the exact shape. The library never imports or
// configures a client itself.
const client: SkillEditorLoadClient = {
  downloadSkill: (bucket, path) => skillsApi.downloadSkill(bucket, path),
  downloadSkillFile: (bucket, path, filePath) =>
    skillsApi.downloadSkillFile(bucket, path, filePath),
  listSkillFiles: (params) => skillsApi.listSkillFiles(params),
};

const { loadState, loadedValues, files, filesContentRef, retryLoad } =
  useSkillEditorLoad({ isEditMode, bucket, skillPath, client });

if (loadState === SkillEditorLoadState.Loading) {
  // render a loading state
}
```

### useSkillEditorSubmit

`phase` uses `SkillEditorSubmitPhase`: `Idle = 'idle'`, `Submitting = 'submitting'`, `Success = 'success'`, and `Failure = 'failure'`. Import the enum from `@epam/ai-dial-chat-hooks` or `@epam/ai-dial-chat-hooks/skill-editor` and compare with `phase === SkillEditorSubmitPhase.Submitting` to disable submission while saving. Dirty tracking remains separate from the submit lifecycle.

Owns a Skill Editor's create/edit submission flow: field validation, building and (in edit mode) merging the `SKILL.md` manifest, calling `client.createSkill`/`client.updateSkill`, and mapping the resulting success/error/conflict outcomes to presentable state. Accepts an already-configured `client`, a `messages` object, and `onNavigate`/`onNotify` callbacks rather than importing routing, notification, or i18n modules itself. Pass `getCreateReturnUrl` when the host needs to select the created skill; it receives the normalized skill path and keeps host routing out of the hook. Pass `publishClient` (an object with `copyCatalogEntityToOrgUnit`) to give the Save-panel adapters a direct write into an org-unit folder; without it they offer none. Edit mode never renames the skill (its Name is read-only), so a `409` there is reported as a generic save failure (`messages.saveError`), not as a name conflict; `messages.nameConflict` is for create mode.

`isSubmitErrorRetryable` is `true` only when `submitError` came from something a plain re-send can clear, such as an unavailable service; `retrySubmit` then re-sends the failed attempt's values, reusing the manifest and file blobs it already built. Pair the two to offer the action only where it can help — `onRetrySubmit={isSubmitErrorRetryable ? retrySubmit : undefined}` on `SkillEditor`.

```ts
import {
  useSkillEditorSubmit,
  type SkillEditorSubmitClient,
} from '@epam/ai-dial-chat-hooks';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';

// Host-owned adapter over the generated `SkillsApi` client — see
// `SkillEditorSubmitClient` for the exact shape.
const client: SkillEditorSubmitClient = {
  createSkill: (bucket, path, skillManifest, filePaths, files) =>
    skillsApi.createSkill(bucket, path, skillManifest, filePaths, files),
  updateSkill: (bucket, path, skillManifest, filePaths, files, ifMatch) =>
    skillsApi.updateSkill(
      bucket,
      path,
      skillManifest,
      filePaths,
      files,
      ifMatch,
    ),
};

const {
  phase,
  errors,
  submitError,
  isSubmitErrorRetryable,
  retrySubmit,
  conflict,
  clearConflict,
  handleSubmit,
} = useSkillEditorSubmit({
  bucket,
  isEditMode,
  files,
  filesContentRef,
  // From `useSkillFileActions`; optional.
  contentRevisions,
  frontmatterRef,
  loadedPathRef,
  etagRef,
  returnUrl,
  getCreateReturnUrl: (path) =>
    `/catalog?itemId=${encodeURIComponent(`skills/${bucket}/${path}`)}`,
  refetchSkills,
  client,
  messages: {
    required: 'Required',
    tooLong: (maxLength) => `Use ${maxLength} characters or fewer.`,
    instructionsFrontmatter: 'Front matter belongs in the fields above',
    nameInvalid: 'Invalid name',
    nameConflict: 'A skill with this name already exists',
    archiveTooLarge: 'The uploaded content is too large',
    serviceUnavailable: 'Service is temporarily unavailable',
    pathInvalid: 'Invalid path',
    saveError: 'Could not save the skill',
    saveSuccessTitle: 'Skill created',
    createSuccess: (name) => `"${name}" has been created.`,
    updateSuccessTitle: 'Skill updated',
    updateSuccess: (name) => `"${name}" has been updated.`,
    conflictMessage: 'Someone else changed this skill',
  },
  onNavigate: (url) => navigate(url),
  onNotify: (notification) => showNotification(notification),
});
```

Pass `onSaveRequest(adapter, values)` to save through the Save panel (`useResourceSavePanel`). A submit that passes validation then writes nothing itself. Instead it hands the host a `ResourceSaveAdapter`:

- **Create mode:** `createIn(folderPath)` creates the skill under the chosen folder.
- **Edit mode:** `saveInPlace()` updates the skill with the loaded ETag, and `move(id, folderPath)` calls `client.moveSkill`.

In this mode the hook shows no success notification and does not navigate; the panel does both. Write failures reject with a `ResourceSaveError` whose message is the matching `messages` text. A stale edit (412) still sets `conflict`.

### useSkillFileActions

Owns a Skill Editor's batch file upload workflow: validating a staged batch, committing it atomically (supporting files plus an optional `SKILL.md` manifest import, with a confirmation gate), creating empty folders, expanding `.zip` archives for staging, and removing already-committed nodes. Accepts a `messages` object (host-translated strings) rather than resolving them itself.

`commitBatch` overwrites the bytes of a candidate that replaces an existing file instead of adding a second node, and bumps that path in the returned `contentRevisions` (`Readonly<Record<string, number>>`). A replaced file keeps its node, so pass `contentRevisions` to `useSkillEditorSubmit` (a retry must not reuse a payload built from the old bytes) and to any preview that has to reopen the file.

The returned `fileActions` also carries `onCreateFolder` (adds a folder node, ignoring an existing path), `validateFolderPath` (`messages.pathInvalid` for a path `isValidSkillRelativePath` rejects), and `extractArchive` (reads a `.zip` with `fflate`, skipping directory, `__MACOSX/`, `.DS_Store` and `.dial_folder` marker entries; path and size limits apply afterwards through `validateBatch`). The optional `pickFromFileSystem` param is passed through unchanged as `fileActions.pickFromFileSystem` — the host owns the picker, buckets and downloads.

```ts
import { useSkillFileActions } from '@epam/ai-dial-chat-hooks';

const {
  fileActions,
  pendingManifestImport,
  resolveManifestImport,
  contentRevisions,
} = useSkillFileActions({
  maxFiles: config.skillUploadMaxFiles,
  maxFileBytes: config.skillFileUploadMaxBytes,
  maxTotalBytes: config.skillUploadMaxTotalBytes,
  files,
  setFiles,
  filesContentRef,
  frontmatterRef,
  loadedValues,
  setLoadedValues,
  isEditMode,
  isDirty,
  setSelectedPath,
  messages: {
    required: 'Required',
    pathReserved: 'Reserved name',
    pathInvalid: 'Invalid path',
    pathDuplicate: 'Duplicate path',
    fileTooLarge: (maxSize) => `File exceeds ${maxSize}`,
    manifestCasingInvalid: 'Must be exactly SKILL.md',
    manifestDuplicate: 'Only one SKILL.md allowed',
    manifestInvalidUtf8: 'Invalid UTF-8',
    manifestInvalidFrontmatter: 'Invalid frontmatter',
    totalSizeExceeded: 'Total size exceeded',
    totalCountExceeded: 'Total count exceeded',
    manifestNameMismatch: "Manifest name doesn't match this skill",
    manifestImportDeclined: 'Manifest import was declined',
    saveError: 'Could not save the skill',
  },
  // Optional: enables the editor's "Open DIAL file system" entry.
  pickFromFileSystem: openHostFilePicker,
});
```

### useSkillArchiveImport

Headless controller for a skill-archive-upload flow: dialog visibility, an exact-`SKILL.md`/`.zip` filename precheck, in-flight exclusion, and import completion. The dialog stays open while the request runs and closes only on success; a failure leaves it open with `errorKind` set so the host can render the message inline and the user can pick another file. `closeDialog` aborts an in-flight request through the `AbortSignal` passed to `importArchive`, so a hanging upload never locks the flow. Accepts the host's already-configured `importArchive` request and observes completion/failure through `onImported`/`onError` — it never imports app contexts, i18n, notification transports, or a configured API client, and error outcomes are semantic values (`SkillArchiveImportErrorKind`) rather than translation keys. Available from both the package root and `./skill-editor`.

```ts
import {
  useSkillArchiveImport,
  SkillArchiveImportStatus,
  SkillArchiveImportErrorKind,
  SkillArchiveSelectionRejectionReason,
} from '@epam/ai-dial-chat-hooks';
// or: from '@epam/ai-dial-chat-hooks/skill-editor';

interface SkillImportResult {
  name: string;
}

const {
  isDialogOpen,
  status,
  isUploading,
  selectionRejectionReason,
  errorKind,
  openDialog,
  closeDialog,
  handleFilesSelected,
  handleFilesRejected,
} = useSkillArchiveImport<SkillImportResult>({
  importArchive: (file, signal) => skillsApi.importSkillArchive(file, signal),
  onImported: async (result) => {
    notifySuccess(`"${result.name}" has been created.`);
    await refetchSkills();
  },
  onError: (error, kind) => {
    reportImportFailure(error, kind); // optional side channel — the dialog stays open either way
  },
});

if (status === SkillArchiveImportStatus.Error && errorKind) {
  // translate `errorKind` (Validation/Collision/RateLimited/ServiceUnavailable/Generic)
} else if (
  selectionRejectionReason ===
  SkillArchiveSelectionRejectionReason.UnsupportedFilename
) {
  // show the local "pick a ZIP or a file named exactly SKILL.md" rejection
}
```

### useSkillFilePreview

Headless hook that manages the lifecycle of a lazy skill-file preview load. Starts a new load on mount and whenever `fileId` changes, classifies HTTP 403 rejections as `Forbidden` and all other failures as `Generic`, and discards settlements from superseded or unmounted loads. The hook does not open the attachment canvas — the host component is responsible for bridging the result into the canvas protocol and calling `openCanvas`.

```ts
import {
  useSkillFilePreview,
  SkillPreviewErrorKind,
} from '@epam/ai-dial-chat-hooks';

const { isLoading, content, error } = useSkillFilePreview({
  fileId,
  onLoadFile, // (fileId: string) => Promise<SkillFileContent> — host-owned
});

if (error === SkillPreviewErrorKind.Forbidden) {
  // open a "403 forbidden" canvas overlay
} else if (error === SkillPreviewErrorKind.Generic) {
  // open a generic load-error canvas overlay
} else if (content != null) {
  // bridge content.bytes / content.mimeType into the canvas sync protocol
}
```

#### API

**Options** (`UseSkillFilePreviewOptions`):

| Name         | Type                                            | Description                                                                                                                     |
| ------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `fileId`     | `string`                                        | Opaque id of the selected skill file. Changing this resets all state and starts a new load; stale resolutions are discarded.    |
| `onLoadFile` | `(fileId: string) => Promise<SkillFileContent>` | Host-owned loader; resolves with raw bytes when the request succeeds. The hook never constructs a URL or imports a REST client. |

**Returns** (`UseSkillFilePreviewResult`):

| Name        | Type                            | Description                                                       |
| ----------- | ------------------------------- | ----------------------------------------------------------------- |
| `isLoading` | `boolean`                       | `true` while the async load is in flight.                         |
| `content`   | `SkillFileContent \| null`      | Resolved file content, or `null` while loading or after an error. |
| `error`     | `SkillPreviewErrorKind \| null` | Classified load error, or `null` while loading or after success.  |

`SkillPreviewErrorKind` values: `Forbidden` (HTTP 403), `Generic` (any other failure).

### validateSkillFileBatch

Validates a staged skill-file upload batch against per-file/limit and path-safety rules, in-batch and against-existing duplicates, and projected total size/count — mirroring the BFF's authoritative limits for immediate feedback; the server remains the final gate. Detects at most one root `SKILL.md` in the batch as a manifest-import candidate.

Pass the optional `maxFiles` to check the total count, including the root manifest. When omitted, the server enforces the count on save.

A candidate with `replacesExisting: true` whose path is in `existingPaths` is a confirmed overwrite, not a duplicate: it is counted once toward the file limit, and the optional `existingFileBytes` (bytes per existing path) lets the projected size drop the replaced file's share. Two candidates at the same path are still both duplicates. A candidate at a path in the optional `existingFolderPaths` is always a duplicate — a file never replaces a folder.

```ts
import { validateSkillFileBatch } from '@epam/ai-dial-chat-hooks';

const { results, batchErrors, manifestCandidate } =
  await validateSkillFileBatch(candidates, {
    maxFiles: config.skillUploadMaxFiles,
    maxFileBytes: config.skillFileUploadMaxBytes,
    maxTotalBytes: config.skillUploadMaxTotalBytes,
    existingPaths: ['agents/analyzer.md'],
    existingTotalBytes: 2048,
    existingFileBytes: new Map([['agents/analyzer.md', 2048]]),
    existingFolderPaths: ['agents'],
    manifestByteLength: 256,
    messages: {
      required: 'Required',
      pathReserved: 'Reserved name',
      pathInvalid: 'Invalid path',
      pathDuplicate: 'Duplicate path',
      fileTooLarge: (maxSize) => `File exceeds ${maxSize}`,
      manifestCasingInvalid: 'Must be exactly SKILL.md',
      manifestDuplicate: 'Only one SKILL.md allowed',
      manifestInvalidUtf8: 'Invalid UTF-8',
      manifestInvalidFrontmatter: 'Invalid frontmatter',
      totalSizeExceeded: 'Total size exceeded',
      totalCountExceeded: 'Total count exceeded',
    },
  });
```

### Supporting types and constants

- **`SkillSource`** — which skill namespace a catalog skill item came from: `Personal`, `SharedWithMe`, `Public`.
- **`SKILL_MANIFEST_MAX_BYTES`** / **`SKILL_LISTING_PAGE_SIZE`** / **`SKILL_LISTING_MAX_PAGES`** — size/pagination bounds for skill manifest reads and skill listings.
- **`SkillEntityDetails`** — a skill's parsed manifest details (`{ about?: SkillAboutDetails }`).
- **`ParsedSkillResourceUrl`** / **`parseSkillResourceUrl`** — splits a `skills/{bucket}/{path}` resource URL into its bucket and path, or `null` if it doesn't match that shape.

## File & Attachment Utilities

### sanitizeFileName / splitFileNameExtension / trimFileNameToByteLimit

Sanitizes a filename for upload (forbidden characters replaced, trailing dots/whitespace trimmed, capped to 255 UTF-8 bytes), splitting/trimming helpers it is built on.

```ts
import { sanitizeFileName } from '@epam/ai-dial-chat-hooks';

sanitizeFileName('report:final?.pdf'); // 'report_final_.pdf'
```

### isDialFileId / isOwnDialFileId / isDialFolderId / isDialProjectFileId / parseDialProjectFileId / isDialStoredFileId / resolveRelativeDialFilePath / resolveDialFileBucketAndPath

Recognizes a DIAL Core file id (`files/{bucket}/{path}`) or folder id (a file id ending with `/`) and resolves it to a bucket-relative path or its `{ bucket, path }` parts.

`parseDialProjectFileId` splits a file inside a project, `projects/{bucket}/{path}/files/{filePath}` (as an agent in a project conversation returns it), into a `DialProjectFileIdParts` value: the decoded `projectId` and the decoded `filePath` segments. The id is percent-encoded per segment, as DIAL Core writes it, so a `#` in a name is `%23` and a raw `#...` is a fragment it ignores. It returns `undefined` for a folder, an empty segment or a malformed escape; `isDialProjectFileId` is the same test as a boolean. The host maps the parts to its own route.

`isOwnDialFileId(url, bucket)` is true for a file id in `bucket` that has no `..` segment (decoded), ignoring a query string or fragment; a theme icon name, an absolute URL and a file in another bucket are `false`. A host uses it to tell an application's uploaded icon of the user's own from any other `iconUrl`.

`isDialStoredFileId` is true for either kind of id — the ids a host resolves to its own download routes. The citation, reference and canvas resolvers use it to decide between the host resolver and opening the URL as-is.

```ts
import {
  isDialFolderId,
  isDialProjectFileId,
  isOwnDialFileId,
  isDialStoredFileId,
  parseDialProjectFileId,
  resolveDialFileBucketAndPath,
} from '@epam/ai-dial-chat-hooks';

resolveDialFileBucketAndPath('files/my-bucket/reports/q1.pdf');
// { bucket: 'my-bucket', path: 'reports/q1.pdf' }
isDialFolderId('files/my-bucket/reports/'); // true
isDialProjectFileId('projects/my-bucket/q4/files/artifacts/report.pdf'); // true
parseDialProjectFileId(
  'projects/my-bucket/Q4%20launch/files/artifacts/run-1/a.csv',
);
// { projectId: 'projects/my-bucket/Q4 launch', filePath: ['artifacts', 'run-1', 'a.csv'] }
isDialStoredFileId('files/my-bucket/reports/q1.pdf'); // true
isOwnDialFileId('files/my-bucket/icons/logo.png?v=2', 'my-bucket'); // true
isOwnDialFileId('files/public/logo.png', 'my-bucket'); // false
```

### FileSelectionKind / getFileSelectionKind / resolveDialFolderPath

`getFileSelectionKind(items)` returns `FileSelectionKind.File` or `Folder` for a single file-manager item, by its `nodeType`, and `Multiple` otherwise — the host maps it to its confirmation copy. `resolveDialFolderPath(file, bucket)` returns the `files/{bucket}/{path}/` DIAL folder path for a file-manager folder (its own `bucket` wins over the given one, an existing `files/` path is kept, `.`/`..` segments are dropped), or `null` when it has neither `url` nor `id`. Available from the root and `./file-manager`.

```ts
import {
  FileSelectionKind,
  getFileSelectionKind,
  resolveDialFolderPath,
} from '@epam/ai-dial-chat-hooks/file-manager';

const isFolder = getFileSelectionKind(items) === FileSelectionKind.Folder;
const folderPath = resolveDialFolderPath(folder, bucket);
```

### openAnnotationAttachment

Default click behavior for a cited/referenced attachment: triggers a browser download for DIAL-hosted files (`isDialStoredFileId`: a `files/` id or a project file id) via the injected `resolveDownloadUrl`, otherwise opens the URL in a new tab. `useAttachmentAction` uses the same function for a reference-only attachment.

```ts
import { openAnnotationAttachment } from '@epam/ai-dial-chat-hooks';

openAnnotationAttachment(attachmentResource, (fileId) =>
  myResolveFileDownloadUrl(fileId),
);
```

### Attachment canvas content resolvers

Reachable from the root entry and from `@epam/ai-dial-chat-hooks/file-manager-canvas` — the subpath that owns them, so `./file-manager` stays free of the `@epam/ai-dial-attachment-canvas`/`@epam/ai-dial-quotations` peers.

A family of resolvers that turn a `DisplayAttachment` into the content payload `@epam/ai-dial-attachment-canvas` renders (image, plain text, markdown, code, HTML, PDF, OOXML/CSV, JSON, or a custom visualizer), plus the annotation-specific PDF resolvers and the shared LRU fetch cache they use. Every resolver takes the same host-injected `AttachmentCanvasUrlResolvers` — DIAL-file URL resolution is host-owned, since it encodes the app's own file-download endpoint. The citation and reference PDF/OOXML resolvers pass a source that is a `files/` id or a project file id (`isDialStoredFileId`) to `resolveDialFileDownloadUrl`, so a host that serves project files resolves both kinds there. Before serving a cached blob/text body, the cache revalidates the resource's current ETag through `resolveDialFileMetadataUrl` and only reuses the cached body on an exact match, so a resource overwritten since it was cached is refetched instead of replayed.

```ts
import {
  resolveMarkdownCanvasContent,
  resolvePdfCanvasContent,
  clearAttachmentCache,
  type AttachmentCanvasUrlResolvers,
} from '@epam/ai-dial-chat-hooks';

const resolvers: AttachmentCanvasUrlResolvers = {
  resolveDialFileDownloadUrl: (fileId) => myResolveFileDownloadUrl(fileId),
  resolveDialUrl: (attachment) => myResolveDisplayAttachmentUrl(attachment),
  resolveDialFileMetadataUrl: (fileId) => myResolveFileMetadataUrl(fileId),
  // Optional: renders HTML with no download URL under its own response CSP
  htmlSrcdocHostUrl: '/my-app/html-preview-frame',
};

const content = await resolveMarkdownCanvasContent(attachment, resolvers);

// on conversation navigation:
clearAttachmentCache();
```

Also exports `resolveImageCanvasContent`, `resolveTextCanvasContent`, `resolveCodeCanvasContent`, `resolveHtmlCanvasContent`, `resolveOoxmlCanvasContent`, `resolveJsonCanvasContent`, `resolveVisualizerCanvasContent`, `resolveGroupedVisualizerCanvasContent` (both take the host's `themeId` and an optional trailing `colorScheme` (`VisualizerColorScheme` from `@epam/ai-dial-chat-shared`), which lands in the payload's `layout`; the grouped one builds an application visualizer's grouped payload from the attachments its entry claims, taking a host `resolveAbsoluteUrl` callback — the URLs go to a cross-origin iframe, so a host-relative path would resolve against the visualizer's own origin — and reporting which claimed attachments it used so the caller can return the rest to the attachment tray), `annotationToPdfCanvasContent`, `referenceAttachmentToPdfCanvasContent`, `hasAttachmentTextSource`, `getUrlFileName`, `isExternalSourcePreviewable`, and `resolveExternalSourceContentType` (corrects a content type that mislabels an external citation — e.g. a web-search grounding API reporting `text/markdown` for every reference — against a `.pdf`/`.docx`/`.xlsx`/`.pptx`/`.csv` URL extension).

`resolveInlineHtmlWidgetText(attachment, resolvers)` gives an inline HTML widget its text through the same resolver, cache and 1 MiB limit as the canvas's `srcdoc` path: it resolves the text, resolves `null` when the attachment has no text source or the text is over the limit, and rejects when the fetch fails. `partitionInlineHtmlWidgets(attachments)` splits a message's display attachments into `{ widgets, rest }` (each in original order), where a widget is an attachment of type `text/html;profile=dial-inline` that has a `url` or `data`; it knows nothing about feature flags or message state.

`resolveInlineHtmlWidgetText` is available from the root and `./file-manager-canvas`; `partitionInlineHtmlWidgets` from the root and `./attachments` (it needs only `@epam/ai-dial-chat-shared`).

```ts
import { partitionInlineHtmlWidgets } from '@epam/ai-dial-chat-hooks/attachments';
import { resolveInlineHtmlWidgetText } from '@epam/ai-dial-chat-hooks/file-manager-canvas';

const { widgets, rest } = partitionInlineHtmlWidgets(displayAttachments);
const loadHtml = () => resolveInlineHtmlWidgetText(widgets[0], resolvers);
```

PDF citation previews use `annotationToPdfCanvasContent(annotation, groups, resolvers)`.
Pass the exact annotation object selected in the citation popup. The mapper finds
its group by membership (cit groups can share a URL), filters highlights to that
annotation's PDF, and sets `page` from its first valid `pdf_bbox`/`pdf_region`
body selector.
Missing/invalid pages leave `page` unset; nonexistent highlight IDs are omitted.

Office (DOCX/PPTX/XLSX) citation previews use
`annotationToOoxmlCanvasContent(annotation, annotations, resolvers)` — the sibling
mapper for `OoxmlCanvasContent`. Unlike the PDF mapper's `groups` parameter, it takes
the message's full resolved annotation list and gathers same-source annotations
across it (`gatherSameSourceAnnotations` from `@epam/ai-dial-quotations`), so a
citation behind a different marker that cites the same document is still included.
Returns `null` when there is no source attachment, the source is not a format
`@silurus/ooxml` renders as DOCX/XLSX/PPTX (a CSV source returns `null` too — citation
highlighting targets Office documents only), or no URL resolves. A missing or
unresolvable selector still returns content — just with no `highlights` field —
rather than `null`, so the document opens without a highlight instead of falling
through to a plain attachment open.

For the temporary [#8863](https://github.com/epam/ai-dial-chat/issues/8863)
compatibility path, validated `docx_text_anchor`/`pptx_text_anchor` table rows map
to `OoxmlHighlightKind.DocxTableRow`/`PptxTableRow`. The mapper passes plain cell
text, the 1-based occurrence and the PPTX slide through, preserving source grouping
and the selected highlight ID. The renderer resolves geometry from the displayed
document; this mapper does not fetch or search document text.

```ts
import { annotationToOoxmlCanvasContent } from '@epam/ai-dial-chat-hooks';

const content = annotationToOoxmlCanvasContent(
  clickedAnnotation,
  messageAnnotations,
  resolvers,
);
if (content != null) openCanvas(content, fileName);
```

### resolveAnnotationCanvasContent

`resolveAnnotationCanvasContent(annotation, groups, annotations, resolvers)` tries `annotationToPdfCanvasContent` and then `annotationToOoxmlCanvasContent`, and returns `{ content, fileName }` (`AnnotationCanvasContent`) — `fileName` is the source attachment's `title`, or, when that is missing or empty, the decoded last segment of its URL — or `null` when the citation opens in neither viewer, so the host can fall back to opening the plain attachment.

```ts
import { resolveAnnotationCanvasContent } from '@epam/ai-dial-chat-hooks';

const canvas = resolveAnnotationCanvasContent(
  annotation,
  citationGroups,
  messageAnnotations,
  resolvers,
);
if (canvas != null) openCanvas(canvas.content, canvas.fileName);
```

### attachmentDtoToDisplayAttachment / attachmentDtosToDisplayAttachments / annotationToDisplayAttachment

Maps Chat API message-attachment DTOs (and an annotation's source attachment) to the display-only `DisplayAttachment` model UI components consume.

```ts
import { attachmentDtosToDisplayAttachments } from '@epam/ai-dial-chat-hooks';

const displayAttachments = attachmentDtosToDisplayAttachments(dtos, {
  resolvePreviewUrl: (url) => resolveMyIconUrl(url),
});
```

### prepareDownloadDestination

Resolves where a download should be written: the browser's native "Save As" picker (`window.showSaveFilePicker`) when available, otherwise a plain blob download. Resolves to `Cancelled` if the user dismisses the picker.

```ts
import { prepareDownloadDestination } from '@epam/ai-dial-chat-hooks';

const destination = await prepareDownloadDestination(
  'report.pdf',
  'application/pdf',
);
```

## Conversation Panel Controller

Five hooks and two utility functions extracted from `ConversationPanelView.tsx` make the conversation-panel controller logic reusable. They carry no dependency on `@epam/ai-dial-conversation-panel` or `ConversationItem`. Both libraries consume the canonical `FilterTab` enum from `@epam/ai-dial-chat-shared`, so neither library depends on the other.

### useConversationPanelItems

Maps `ConversationListItemDto[]` to `ConversationItem[]` for `ConversationPanel`, resolving icons, tooltips, hrefs, and scheduled-task row presentation through injected callbacks so the hook stays free of `/api` routes, `resolveCatalogIconUrl`, or routing utilities.

```tsx
import { useConversationPanelItems } from '@epam/ai-dial-chat-hooks';
import type {
  ConversationListItemDto,
  DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';

const conversations = useConversationPanelItems({
  items,
  deployments,
  isDeploymentsLoading,
  toPanelConversationId,
  resolveIconUrl: (d?: DeploymentItemDto) => d?.iconUrl ?? undefined,
  resolveIconTooltip: (d: DeploymentItemDto | undefined, fallback: string) =>
    d?.displayName ?? fallback,
  resolveHref: (id) => `/chat/${id}`,
  resolveTaskPresentation: (item: ConversationListItemDto) =>
    item.isScheduledTask
      ? { leadingIcon: taskIcon, isUnread: item.isUnread ?? false }
      : undefined,
});
```

#### API

**Parameters** (`UseConversationPanelItemsParams`):

| Name                      | Type                                                                                             | Description                                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items`                   | `ConversationListItemDto[]`                                                                      | Raw DTOs from the API.                                                                                                                                                                             |
| `deployments`             | `DeploymentItemDto[]`                                                                            | Current deployment catalogue used for icon/tooltip resolution.                                                                                                                                     |
| `isDeploymentsLoading`    | `boolean`                                                                                        | When `true`, all items are returned with `isIconLoading: true`.                                                                                                                                    |
| `toPanelConversationId`   | `(id: string) => string`                                                                         | Maps a DTO `id` to the panel-space identifier.                                                                                                                                                     |
| `resolveIconUrl`          | `(deployment?: DeploymentItemDto) => string \| undefined`                                        | Returns the resolved icon URL for a deployment.                                                                                                                                                    |
| `resolveIconTooltip`      | `(deployment?: DeploymentItemDto, fallback: string) => string \| undefined`                      | Returns the tooltip text for the icon.                                                                                                                                                             |
| `resolveHref`             | `(id: string) => string`                                                                         | Converts a panel-space ID to a navigation href.                                                                                                                                                    |
| `resolveTaskPresentation` | `(item: ConversationListItemDto) => { leadingIcon?: ReactNode; isUnread: boolean } \| undefined` | Optional; returns the row presentation for scheduled-task conversations. `leadingIcon` (a host-rendered, `aria-hidden` node) replaces the deployment avatar; `isUnread` drives the unread styling. |

**Returns**: `ConversationItem[]` — the mapped panel items, memoized by reference-stable inputs. The hook maps every item it is given; collapsing a scheduled task's runs into one row is left to the host. While every input except `items` keeps its reference, a DTO that is the same object as in the previous render maps to the same `ConversationItem` object, so a list change only produces new items for the DTOs that changed. Keep the resolvers referentially stable (`useCallback`) to benefit; a new resolver or `deployments` array rebuilds every item. Deployments are resolved by `id` first, then by `reference`.

`resolveTaskPresentation` replaced `resolveTaskBadge` (`{ label, isUnread }`) when the conversation panel dropped its TASK pill.

A regular chat (no task presentation) keeps the chat kind and carries `isUnread: true` onto its item when its DTO reports `isUnread: true`; otherwise `isUnread` stays absent. Hiding the dot for the open conversation is a host display rule, not part of this hook.

### getConversationSource

Classifies a conversation using the canonical `FilterTab` values without depending on the conversation-panel package.

```ts
import { FilterTab } from '@epam/ai-dial-chat-shared';
import { getConversationSource } from '@epam/ai-dial-chat-hooks';

getConversationSource({ sharedWithMe: true, publishedWithMe: false });
// FilterTab.Shared
```

The function accepts `Pick<ConversationListItemDto, 'sharedWithMe' | 'publishedWithMe'>`. `sharedWithMe` takes precedence over `publishedWithMe`; conversations with neither flag return `FilterTab.MyChats`.

### useConversationLookupMaps

Maintains two `Map`-backed lookups — panel-id → context-id and panel-id → raw DTO — rebuilt only when `items` or `toPanelConversationId` changes.

```tsx
import { useConversationLookupMaps } from '@epam/ai-dial-chat-hooks';

const { toContextId, getRawItem } = useConversationLookupMaps({
  items,
  toPanelConversationId,
});

const contextId = toContextId(panelItem.id); // string | undefined
const rawItem = getRawItem(panelItem.id); // ConversationListItemDto | undefined
```

#### API

**Parameters** (`UseConversationLookupMapsParams`):

| Name                    | Type                        | Description                                    |
| ----------------------- | --------------------------- | ---------------------------------------------- |
| `items`                 | `ConversationListItemDto[]` | Raw DTOs from the API.                         |
| `toPanelConversationId` | `(id: string) => string`    | Maps a DTO `id` to the panel-space identifier. |

**Returns** (`ConversationLookupMaps`):

| Name          | Type                                                        | Description                                           |
| ------------- | ----------------------------------------------------------- | ----------------------------------------------------- |
| `toContextId` | `(panelId: string) => string \| undefined`                  | Reverse-maps a panel id back to its context (DTO) id. |
| `getRawItem`  | `(panelId: string) => ConversationListItemDto \| undefined` | Returns the raw DTO for a panel id.                   |

### useActiveConversationSync

Keeps the panel's highlighted row in sync with the app's active conversation and marks a viewed conversation when the panel renders it. Returns the panel-space id to highlight, or `undefined` when none is active.

The viewed callback runs when the matching active identity first becomes
available, including after a delayed list load. List refreshes or an optimistic
rollback do not repeat the write; leaving and revisiting the conversation invokes
the callback again so the host can retry failed persistence.

```tsx
import { useActiveConversationSync } from '@epam/ai-dial-chat-hooks';

const panelActiveConversationId = useActiveConversationSync({
  activeConversationId,
  items,
  refreshConversations,
  markConversationViewed,
  conversationIdsMatch,
  toPanelConversationId,
});
```

#### API

**Parameters** (`UseActiveConversationSyncParams`):

| Name                     | Type                                         | Description                                                                                                                          |
| ------------------------ | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `activeConversationId`   | `string \| undefined`                        | The app's currently active conversation (context-space).                                                                             |
| `items`                  | `ConversationListItemDto[]`                  | Raw DTOs from the API.                                                                                                               |
| `refreshConversations`   | `() => Promise<void>`                        | Called when the active conversation is not found in `items`.                                                                         |
| `markConversationViewed` | `(id: string) => Promise<void>`              | Called with the matching raw DTO id when the active conversation or matched identity changes.                                        |
| `conversationIdsMatch`   | `(a: string, b: string) => boolean`          | Equality predicate for context-space ids: each DTO `id` is matched against `activeConversationId`, never against the panel-space id. |
| `toPanelConversationId`  | `(id: string) => string`                     | Maps a DTO `id` to the panel-space identifier.                                                                                       |
| `shouldMarkViewed`       | `(item: ConversationListItemDto) => boolean` | Optional. Whether the matched active conversation is marked viewed; defaults to every one.                                           |

**Returns**: `string | undefined` — the panel-space id to highlight.

### readConversationTitleStream / createSseFrameDecoder / parseConversationTitleStreamEvent

Typed reader for the body of `streamConversationTitles` (the finite SSE title
stream). `readConversationTitleStream(body)` yields each event as a
`ConversationTitleStreamEventDto`; `createSseFrameDecoder` splits bytes into SSE
frames and `parseConversationTitleStreamEvent` validates one `data:` payload
against the generated event union. A frame over
`CONVERSATION_TITLE_STREAM_MAX_FRAME_BYTES` or a payload outside the union throws
`ConversationTitleStreamProtocolError`, after which the attempt must stop
without retrying. `isConversationTitleStreamUnsupported(error)` is `true` when
the route answered 404 or 405 (an older backend), so the host can fall back to
the JSON titles endpoint. `CONVERSATION_TITLE_STREAM_MAX_IDS` and
`CONVERSATION_TITLE_STREAM_MAX_ID_BYTES` are the request bounds. Available from
the root and `./conversation`.

```ts
import { readConversationTitleStream } from '@epam/ai-dial-chat-hooks/conversation';

const response = await conversationsApi.streamConversationTitlesRaw(
  { streamConversationTitlesBodyDto: { ids } },
  { signal },
);
for await (const event of readConversationTitleStream(response.raw.body!)) {
  applyTitleEvent(event);
}
```

### useVisibleConversationIdsReporter

Feeds the conversation panel's viewport report into title-enrichment priority. It returns the `(panelIds: string[]) => void` callback the panel calls with its visible rows, maps those panel ids back to list ids through `toPanelConversationId`, and registers them with `setVisibleConversationIds(viewKey, ids)` (from `useConversationTitleEnrichmentController`) under a per-instance key. While `isVisible` is `false` it registers `null` but keeps the last report, so reopening restores priority without a scroll; unmounting withdraws the registration. `UseVisibleConversationIdsReporterParams` is exported.

```tsx
import { useVisibleConversationIdsReporter } from '@epam/ai-dial-chat-hooks/conversation';

const handleVisibleConversationIdsChange = useVisibleConversationIdsReporter({
  items,
  isVisible,
  toPanelConversationId,
  setVisibleConversationIds,
});

<ConversationListSection
  onVisibleConversationIdsChange={handleVisibleConversationIdsChange}
/>;
```

### isTotalDeletionFailure / resolveConversationPinChange

Conversation-list decisions. `isTotalDeletionFailure(result)` is `true` when a delete-all `ConversationDeletionResultDto` reports failures and nothing deleted or already absent. `resolveConversationPinChange(targetGroupKey, isPinned)` returns the pin state for a conversation dragged into a group: `true` for `FilterTab.Pinned`, `false` when a pinned conversation leaves it, and `undefined` otherwise. Available from the root and `./conversation`.

```ts
import {
  isTotalDeletionFailure,
  resolveConversationPinChange,
} from '@epam/ai-dial-chat-hooks/conversation';

if (isTotalDeletionFailure(await deleteAllConversations())) throw new Error();

const pinned = resolveConversationPinChange(targetGroupKey, item.isPinned);
if (pinned != null) void pinConversation(id, pinned);
```

### toConversationListId / isConversationInBucket / toOwnConversationListItem

Conversation-list rows built without re-reading the list. `toConversationListId(conversationId)` turns a decoded `<bucket>/<path>` conversation id into the list endpoint's id, `conversations/<bucket>/<encoded path>`, percent-encoding each segment. `isConversationInBucket(conversationId, bucket)` is `true` when the id lives in `bucket` (a bucket-name prefix does not count; a missing bucket is `false`). `toOwnConversationListItem(conversationId, conversation, title)` returns a `ConversationListItemDto` for a conversation in the user's own bucket — not shared, published, pinned, read-only or scheduled — stamped with the conversation's `updatedAt`, or the current time when it has none. Available from the root and `./conversation`.

```ts
import {
  isConversationInBucket,
  toOwnConversationListItem,
} from '@epam/ai-dial-chat-hooks/conversation';

if (isConversationInBucket(conversationId, user.bucket)) {
  const row = toOwnConversationListItem(conversationId, conversation, title);
  setConversations((rows) => [row, ...rows]);
}
```

### useAsyncConfirmDialog

Generic single-slot pending/loading/error state machine for confirmation dialogs. The `confirm` method calls `run(pending)`, closes the dialog on success, or sets an error message and keeps the dialog open on throw.

The hook also restores keyboard focus when the dialog closes — confirmed, cancelled or dismissed alike — so focus does not fall to `<body>`. By default it returns focus to whatever held it when `open()` was called. When that control will not outlive the dialog (a menu item unmounts with its menu), pass a stable element as `open()`'s second argument; a disconnected target is skipped rather than throwing.

```tsx
import { useAsyncConfirmDialog } from '@epam/ai-dial-chat-hooks';

const deleteDialog = useAsyncConfirmDialog<string>();

// Open the dialog with the item id as the pending value:
deleteDialog.open(itemId);

// Opened from a row menu, whose item unmounts with the menu: name the trigger
// that survives, so focus has somewhere to return to.
deleteDialog.open(itemId, rowActionsTriggerRef.current);

// Confirm:
await deleteDialog.confirm(
  async (id) => {
    await deleteItem(id);
  },
  (e) => (e instanceof Error ? e.message : 'Delete failed'),
);

// Cancel:
if (!deleteDialog.isRunning) deleteDialog.close();
```

#### API

**Returns** (`AsyncConfirmDialogControls<T>`):

| Name | Type | Description |
| ----------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pending` | `T \| null` | The value passed to `open()`, or `null` when the dialog is closed. |
| `isPending` | `boolean` | `true` while `pending` is non-null (dialog is open). |
| `isRunning` | `boolean` | `true` while `confirm`'s `run` callback is executing. |
| `error` | `string \| null` | Error message from the most recent failed `confirm`, or `null`. |
| `open` | `(value: T, returnFocusTo?: HTMLElement                                                | null) => void` | Opens the dialog with `value` as the pending payload; clears any prior error. `returnFocusTo` overrides the focus-restore target, which otherwise defaults to the currently focused element. |
| `close` | `() => void` | Closes the dialog and clears pending + error. |
| `confirm` | `(run: (value: T) => Promise<void>, onError: (e: unknown) => string) => Promise<void>` | Executes `run(pending)`: calls `close()` on success, or sets `error = onError(thrown)` on throw. |

### useImportFilePicker

Manages a hidden `<input type="file">` element for conversation import: applies an already resolved `accept` value via `useLayoutEffect`, then returns the ref and event handlers. The host owns breakpoint and allowed-file policy; the hook owns only DOM wiring.

```tsx
import { useImportFilePicker } from '@epam/ai-dial-chat-hooks';

const { inputRef, triggerImport, handleFileChange } = useImportFilePicker({
  accept: isMobile ? undefined : '.json',
  onFileSelected: (file) => void importConversations(file),
});

// In JSX:
<input ref={inputRef} type="file" className="sr-only" onChange={handleFileChange} />
<button onClick={triggerImport}>Import</button>
```

#### API

**Parameters** (`UseImportFilePickerParams`):

| Name             | Type                   | Description                                                                           |
| ---------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| `accept`         | `string \| undefined`  | Host-resolved `accept` string (e.g. `'.json,.zip'`); omit it to remove the attribute. |
| `onFileSelected` | `(file: File) => void` | Called with the first selected file when the picker resolves.                         |

**Returns** (`UseImportFilePickerResult`):

| Name               | Type                                             | Description                                                                         |
| ------------------ | ------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `inputRef`         | `RefObject<HTMLInputElement \| null>`            | Attach to the hidden `<input type="file">`.                                         |
| `triggerImport`    | `() => void`                                     | Programmatically clicks the input to open the file picker.                          |
| `handleFileChange` | `(event: ChangeEvent<HTMLInputElement>) => void` | `onChange` handler for the hidden input; passes the first file to `onFileSelected`. |

### deriveConversationRowActionState

Pure function that derives the action-menu visibility flags for a conversation row from its sharing/publish metadata, resolved publish history, and current recipient count.

```tsx
import { deriveConversationRowActionState } from '@epam/ai-dial-chat-hooks';

const {
  isReadonly,
  publishedFolders,
  isRevokeVisible,
  isPublishApplicable,
  isUnpublishApplicable,
} = deriveConversationRowActionState(
  { sharedWithMe, publishedWithMe, isReadonly: rawItem.isReadonly },
  publishHistory,
  recipients,
);
```

#### API

**Parameters**:

| Name             | Type                                                                                 | Description                                                     |
| ---------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| `item`           | `Pick<ConversationListItemDto, 'sharedWithMe' \| 'publishedWithMe' \| 'isReadonly'>` | Sharing/readonly flags from the DTO.                            |
| `publishHistory` | `PublishHistoryEntry[] \| undefined`                                                 | Resolved publish history entries, or `undefined` while loading. |
| `recipients`     | `RecipientsCountEntry`                                                               | Current recipient count entry for the conversation.             |

**Returns**:

| Name                    | Type       | Description                                                                          |
| ----------------------- | ---------- | ------------------------------------------------------------------------------------ |
| `isReadonly`            | `boolean`  | `true` when the conversation is owned by someone else or is a published copy.        |
| `publishedFolders`      | `string[]` | Slash-delimited destination folder paths the conversation is currently published to. |
| `isRevokeVisible`       | `boolean`  | `true` when a revoke-access menu item should be shown.                               |
| `isPublishApplicable`   | `boolean`  | `true` when a publish menu item should be offered.                                   |
| `isUnpublishApplicable` | `boolean`  | `true` when an unpublish menu item should be offered.                                |

## MCP Apps

`./mcp-apps` wraps the generated `ToolsetsApi` (`@epam/ai-dial-chat-api-client`) and the host-agnostic
building blocks from `@epam/ai-dial-mcp-apps` into the surface a host injects into that library's
`useMcpAppInlinePreview`/`McpAppInlinePreview`, plus the full-width canvas equivalent
(`useOpenMcpAppCanvas`) and tool discovery (`useMcpAppTools`). None of these hooks read app
context, i18n, or construct a client — every DIAL Core call goes through a `McpAppsApiClient`
the host builds once via `createMcpAppsApiClient`, and every user-visible string (error labels)
is passed in as a parameter. The canvas/inline-preview panel title is the matched tool's own
`mcpToolName`, not a host-supplied label.

### createMcpAppsApiClient

Wraps a configured `ToolsetsApi` instance in the `McpAppsApiClient` surface every hook below accepts.

```tsx
import { createMcpAppsApiClient } from '@epam/ai-dial-chat-hooks/mcp-apps';
import { toolsetsApi } from './server-api/api-client'; // your configured ToolsetsApi

export const mcpAppsApiClient = createMcpAppsApiClient(toolsetsApi);
```

#### API

| Name                | Type                                                                                                       | Description                                                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fetchResourceHtml` | `(toolsetId: string, resourceUri: string) => Promise<string>`                                              | Fetches a toolset's MCP Apps `ui://` resource HTML. Throws `McpAppResourceFetchError` on a non-OK response.                                                |
| `callTool`          | `(toolsetId: string, toolName: string, args: unknown, kind: McpDeploymentKind) => Promise<CallToolResult>` | Forwards a tool call through chat-api.                                                                                                                     |
| `listAppTools`      | `(deploymentId: string, kind: McpDeploymentKind) => Promise<McpAppToolSummary[]>`                          | Lists a deployment's tools that declare an MCP Apps UI resource, each with an optional `requiredArguments` (names from the tool's `inputSchema.required`). |
| `listToolNames`     | `(deploymentId: string, kind: McpDeploymentKind) => Promise<string[]>`                                     | Lists every tool name a deployment's `tools/list` exposes, unfiltered.                                                                                     |

### useMcpAppTools

Discovers the active conversation's MCP-Apps-capable tools: the deployment's own capability, the toolset a quick app delegates to (found by tool-call name), and the toolsets configured on a DIAL loop application (read from `deploymentDetails`, queried once a message reports a tool call as a stage). The direct source is permanent: an application or toolset with `features.mcp` lists its own UI tools. An application with `features.mcp` also gets a `<display name>_<tool>` alias ref for each tool (one per distinct localized name), because a quick app that declares `features.mcp` records its own tools under that prefixed name; these alias refs are temporary and are skipped when a known toolset in `toolsets` has the same name, since a call with that prefix may belong to that toolset. The quick-app and DIAL loop sources are temporary adapters; see `docs/mcp-apps.md`, "Temporary adapters".

```tsx
import { useMcpAppTools } from '@epam/ai-dial-chat-hooks/mcp-apps';

const mcpAppTools = useMcpAppTools(
  mcpAppsApiClient,
  selectedDeployment,
  messages,
  toolsets,
  selectedDeploymentDetails,
);
```

### useMcpAppHostAdapter

Builds the `McpAppHostAdapter` (`@epam/ai-dial-mcp-apps`) a host injects into that library's hooks/components, from a `McpAppsApiClient`, a sandbox-proxy URL, the host's theme/locale values, and the host's own identity (`hostInfo`). The fourth parameter (`McpAppHostContextParams`) also accepts `availableDisplayModes`, the display modes the host can switch an app between via `ui/request-display-mode`; it defaults to `['inline', 'fullscreen']` — the compact inline preview and the full-width canvas.

The host context's `theme` is always `light` or `dark`, as the MCP UI host context requires: `mcpAppTheme` when it is one of those, else the optional `colorScheme` (`ColorScheme`, the host's resolved scheme), else `dark` only when `theme` is `'dark'`. Pass `colorScheme` whenever the host serves custom theme IDs, so a custom dark theme reaches the app as `dark`.

```tsx
import { useMcpAppHostAdapter } from '@epam/ai-dial-chat-hooks/mcp-apps';

const hostAdapter = useMcpAppHostAdapter(
  'inline',
  mcpAppsApiClient,
  sandboxUrl,
  {
    theme: currentTheme,
    colorScheme, // ColorScheme.Light | ColorScheme.Dark
    locale: i18n.language,
  },
  { name: 'ai-dial-chat', version: appVersion },
);
```

### useOpenMcpAppCanvas

Opens a full-width attachment-canvas panel for a discovered MCP App tool, sharing `@epam/ai-dial-mcp-apps`'s response cache with an inline preview mounted for the same message. An app mounted in the canvas that sends a `ui/request-display-mode` request for `'inline'` gets the canvas closed — which restores the message's inline preview without re-fetching (the two surfaces share the cache); any other requested mode keeps the canvas.

```tsx
import { useOpenMcpAppCanvas } from '@epam/ai-dial-chat-hooks/mcp-apps';

const { openMcpAppCanvas } = useOpenMcpAppCanvas(
  mcpAppCache,
  hostAdapter,
  {
    forbiddenErrorLabel: t('mcpApp.forbidden'),
    loadErrorLabel: t('mcpApp.loadError'),
  },
  () => {
    closeConversationPanel();
    closeSourcesPanel();
  },
);
```

### useApplicationCredentials

Loads uncached application service metadata using host-configured
`ExternalServicesApi` and `OfflineCredentialsApi` operations. It owns service-list,
loading/error and offline-connection state, filters `NONE` services, and reads
offline status only for `DIAL_NATIVE` services. A generation guard ignores obsolete
responses and refresh callbacks after an application switch or unmount.

```tsx
import { useApplicationCredentials } from '@epam/ai-dial-chat-hooks/catalog';

const { services, isLoading, hasError, isOfflineConnected, refresh } =
  useApplicationCredentials({
    appId,
    externalServicesClient,
    offlineCredentialsClient,
  });
```

`UseApplicationCredentialsParams` is exported. Its clients are already configured
by the host (including auth and CSRF); keep their identities stable. Only
`listExternalServices` and `getOfflineCredentials` are required respectively.
The hook owns no client configuration, localization, UI or login flow. The host
maps returned service DTOs into its view models and calls `refresh` after a
successful credential mutation. Errors, including offline-status failures, set
`hasError`; `refresh` retries them.

### mapApplicationCredentials / buildApplicationCredentialLoginParams

Pure adapters between `useApplicationCredentials` and the catalog's
`ApplicationCredentials` forms. `mapApplicationCredentials(services, options)`
returns one `ApplicationCredential` per service: a `DIAL_NATIVE` service counts
as signed in only when `isOfflineConnected` and its app-level status is
`SIGNED_IN`, and it can be neither logged out nor offered offline consent;
every other service follows its user-level status, and shows
`hasSharedCredentials` while signed out with a global or app-level login.
`buildApplicationCredentialLoginParams(appId, service, params)` returns the
user-level `ExternalServiceLoginParams` for `useExternalServiceLogin().login`,
with the service's OAuth settings (including its `resource`, through
`toToolsetOAuthSettings`) and `forceStale` when its user-level status is
`FAILED`.

```tsx
import {
  buildApplicationCredentialLoginParams,
  mapApplicationCredentials,
} from '@epam/ai-dial-chat-hooks/catalog';

const credentials = mapApplicationCredentials(services, {
  isOfflineConnected,
  dialNativeHint: t('toolsetSignin.dialNativeHint'),
});

const outcome = await login(
  buildApplicationCredentialLoginParams(appId, service, params),
);
```

`MapApplicationCredentialsOptions` is exported. The host keeps localization;
the login/logout flow is `useApplicationCredentialActions` below.

### useApplicationCredentialActions

Returns the `onLogin` / `onLogout` callbacks of the catalog's
`ApplicationCredentials` forms. `onLogin(serviceId, params)` builds the request
with `buildApplicationCredentialLoginParams` and calls the host's `login`: success
refreshes and resolves `true`; cancellation or an unknown service resolves
`false`; a blocked popup, missing administrator consent or unavailable offline
access throws an `Error` with that label, and any other outcome (or a thrown
`login`) throws `loginFailed`. `onLogout(serviceId)` signs out only `USER`
credentials through the host's `signOutExternalService`, then refreshes; it
does nothing for a `DIAL_NATIVE` or unknown service and throws `logoutFailed`
when sign-out fails. Available from the root and `./catalog`.

```tsx
import {
  useApplicationCredentialActions,
  useApplicationCredentials,
} from '@epam/ai-dial-chat-hooks/catalog';

const { services, refresh } = useApplicationCredentials({
  appId,
  externalServicesClient,
  offlineCredentialsClient,
});
const { onLogin, onLogout } = useApplicationCredentialActions({
  appId,
  services,
  login, // useExternalServiceLogin(...).login
  signOutExternalService, // (appId, serviceId, body) => configured client call
  refresh,
  labels: { loginFailed: t('toolsetSignin.errorLoginFailed') },
});
```

`UseApplicationCredentialActionsParams`, `UseApplicationCredentialActionsResult`,
`ApplicationCredentialActionsLabels` and
`DEFAULT_APPLICATION_CREDENTIAL_ACTIONS_LABELS` are exported. Each omitted label
falls back to its English default. The hook owns no client, localization or UI.

### useOfflineCredentialsGate

Offline-credentials status check behind a host's offline-credentials surfaces
(a login banner, a settings tab): fires on mount while `isEnabled` is `true`
(the default) and again when `isEnabled` turns `true` or the client changes,
aborts the in-flight request on unmount, and re-runs any time via `refetch`.
While `isEnabled` is `false` the hook sends no request and `status` is
`Checking` until a check has settled; turning it off aborts an in-flight
request and keeps the last status (`refetch` still works). A failed check never
collapses into `connected: false` — a failed check must not trigger a
login-required surface.

```tsx
import { useOfflineCredentialsGate } from '@epam/ai-dial-chat-hooks';

const { status, connect, connected, schedulerServiceConsent, refetch } =
  useOfflineCredentialsGate({ offlineCredentialsClient });
```

`UseOfflineCredentialsGateOptions` is exported. The host-configured client is
required (only `getOfflineCredentials`); the hook owns no client configuration.
`isEnabled` (optional, `true`) lets a host defer the check until its surface is
needed, for example the first time a settings subview opens.
`status` is the `OfflineCredentialsGateStatus` enum (`Checking`/`Hidden`/
`Available`/`Unavailable`/`Error`); `connect` carries usable OAuth client
settings only while `status` is `Available`. `schedulerServiceConsent` is the
generated `SchedulerServiceConsentStatus` (`signed_in`/`signed_out`/`unknown`,
defaulting to `unknown` before the first check resolves or while it failed) —
the hook parses and exposes the field only; which banner, badge, or button each
surface renders from it stays with the consuming surface.

### useOfflineCredentialsLogin

Offline-credentials counterpart of `useToolsetLogin`: the same OAuth
popup/`BroadcastChannel` handshake, driving the `offline-credentials` BFF
domain, with a fresh status refetch authoritative for reporting success.
Callers that fetch settings after the click can pass a popup they already
opened synchronously (`preparedPopup`).

```tsx
import { useOfflineCredentialsLogin } from '@epam/ai-dial-chat-hooks';

const { login } = useOfflineCredentialsLogin({ callbackPath: '/toolset-signin' });
const outcome = await login(connect, refetch, preparedPopup?);
```

`callbackPath` is the host route the OAuth popup posts its result back to.
`login` resolves an `OfflineCredentialsLoginOutcome` whose `type` is the
`OfflineCredentialsLoginOutcomeType` enum (`Success`/`Failure`/`PopupBlocked`/
`Cancelled`/`TimedOut`); `refetch` re-runs the status check and resolves
`{ available, connected }` — the same authoritative call a gate owns.

### useOfflineCredentialsAuth

Shared login/logout orchestration for the external scheduler service's
offline credentials: tracks the in-flight flags and the terminal login
outcome, and treats a fresh gate refetch as authoritative for the logout
outcome. Outcome-based — presentation and announcement stay with the
caller, which maps `loginOutcome` and `logOut`'s resolved
`OfflineCredentialsLogoutOutcomeType` (`Disconnected`/`NotDisconnected`/
`Failed`) onto its own states and text.

```tsx
import { useOfflineCredentialsAuth } from '@epam/ai-dial-chat-hooks';

const { isLoggingIn, loginOutcome, isLoggingOut, logIn, logOut } =
  useOfflineCredentialsAuth({
    connect,
    refetch,
    offlineCredentialsClient,
    callbackPath: '/toolset-signin',
  });
```

`UseOfflineCredentialsAuthOptions` extends the exported
`OfflineCredentialsAuthGate` (`connect` + `refetch`) with the
host-configured client (only `signOutOfflineCredentials`) and the callback
path. `logIn` no-ops while `connect` is absent; `logOut` resolves
`Disconnected` only when a fresh refetch confirms `connected: false`.

### ScheduledTasksLoginBannerState / getScheduledTasksLoginRetryState / resolveScheduledTasksLoginBannerState

State of the scheduled-tasks offline-credentials login banner. `getScheduledTasksLoginRetryState(outcome)` turns an `OfflineCredentialsLoginOutcomeType` into the retry state it leaves (`undefined` after `Success`). `resolveScheduledTasksLoginBannerState({ isLoggingIn, retryState, status })` returns `LoginInProgress` while a login runs, then the retry state, then `Shown` while the gate reports `Available` or `Unavailable`, and `undefined` to hide the banner. Available from the root and `./offline-credentials`.

```ts
import {
  getScheduledTasksLoginRetryState,
  resolveScheduledTasksLoginBannerState,
} from '@epam/ai-dial-chat-hooks/offline-credentials';

const bannerState = resolveScheduledTasksLoginBannerState({
  isLoggingIn,
  retryState: loginOutcome && getScheduledTasksLoginRetryState(loginOutcome),
  status,
});
```

### resolveExtensionServiceRow / isSchedulerConsentMissing

`resolveExtensionServiceRow({ status, connected, canConnect, schedulerServiceConsent? })` returns how a host's Extensions service row renders: `isRowVisible` (only for the gate's `Hidden` and `Available` states), `isLimitedAccess` (`isSchedulerConsentMissing`), `isWarningVisible` (limited access or `Available`) and `action`, an `ExtensionServiceActionKind` from `@epam/ai-dial-settings-panel`: `None` while the row is hidden or access is limited, otherwise `LogOut` when connected, else `LogIn` when `canConnect`. `isSchedulerConsentMissing(consent)` is true only for `SchedulerServiceConsentStatus.SignedOut`; an omitted or `Unknown` consent fails open. Available from the root and `./offline-credentials`.

```tsx
import {
  resolveExtensionServiceRow,
  useOfflineCredentialsGate,
} from '@epam/ai-dial-chat-hooks/offline-credentials';
import { ExtensionServiceAction } from '@epam/ai-dial-settings-panel';

const { status, connect, connected, schedulerServiceConsent } =
  useOfflineCredentialsGate({ offlineCredentialsClient });
const row = resolveExtensionServiceRow({
  status,
  connected,
  canConnect: connect != null,
  schedulerServiceConsent,
});

<ExtensionServiceAction
  kind={row.action}
  onLogIn={logIn}
  onLogOut={openLogoutDialog}
/>;
```

### mapOfflineCredentialsResponse / normalizeOfflineCredentialsConnectSettings

The single DTO→status-result mapping every offline-credentials consumer
shares — the gate's check, the 403 disambiguation check, and the login
refetch — so their normalization rules cannot drift apart.

```ts
import {
  mapOfflineCredentialsResponse,
  normalizeOfflineCredentialsConnectSettings,
} from '@epam/ai-dial-chat-hooks';

const { available, connected, connect } =
  mapOfflineCredentialsResponse(response);
const connectSettings = normalizeOfflineCredentialsConnectSettings(
  response.connect,
);
```

`mapOfflineCredentialsResponse` null-coalesces the `available`/`connected`
flags and includes login-usable connect settings only while available and
disconnected. `normalizeOfflineCredentialsConnectSettings` normalizes the
connect object alone — present when `clientId` and `authorizationEndpoint`
are both set, `scopes` defaulting to an empty list — without gating on the
connection state, which is what the 403 check's one-check contract needs.

### checkScheduledTaskAuthSessionError

Checks whether a failed scheduled-task submit should be attributed to the
logged-out external Scheduler auth service, from one fresh status check
passed in by the host: exactly when the failure is a `403` and the check
reports an available OAuth client with no stored grant. Every other outcome
returns `isAuthSessionError: false` so the caller keeps its generic error
handling; at most one status request is issued, only on the `403` path. The
connect settings come back from the same check regardless of the connection
state, so the caller decides from one check.

```ts
import { checkScheduledTaskAuthSessionError } from '@epam/ai-dial-chat-hooks';

const { isAuthSessionError, connect } =
  await checkScheduledTaskAuthSessionError(
    error,
    getOfflineCredentials, // host's already-configured status operation
  );
```

`ScheduledTaskAuthSessionCheckResult` is exported. The disambiguation rule
depends only on the DIAL Core response's own shape (the `403` status, the
`available`/`connected` flags, the `connect` object's completeness), per
the fourth library-isolation exception; toasts, wording, and the
login-and-retry orchestration stay with the host.

## Building

```sh
npm exec nx build ai-dial-chat-hooks
```

## Testing

```sh
npm exec nx test ai-dial-chat-hooks
```

## Packed-package fixtures and source-vs-packed parity

`e2e-fixtures/` proves the published `exports`/`peerDependenciesMeta`/`sideEffects`
contract from the outside (packed-tarball installs into an isolated
`node_modules`), and — since `fix-published-library-cold-load` — additionally
compares a representative host entry's initial JS/CSS built from `libs/*/src`
aliases against the same entry built from packed tarballs. See
[`e2e-fixtures/README.md`](e2e-fixtures/README.md) for what each fixture
proves and how to run the full comparison locally
(`node libs/chat-hooks/e2e-fixtures/parity.mjs` or
`npm exec nx run @epam/ai-dial-chat-hooks:test-packed-parity`).

## Rollback

`chat-hooks` is published by `tools/publish-lib.mjs`, which reads the version from this
package's `package.json` and writes it into `dist/package.json` before `npm publish`. To roll a
consuming host back to a previous `@epam/ai-dial-chat-hooks` release:

1. Pin the host's dependency back to the previous version (e.g.
   `"@epam/ai-dial-chat-hooks": "1.1.0-dev.410"` instead of `"1.1.0-dev.412"`).
2. `chat-hooks` declares 17 `@epam/ai-dial-*` packages as optional peers, several of which
   (`@epam/ai-dial-chat-shared`, `@epam/ai-dial-catalog`, `@epam/ai-dial-attachment-canvas`)
   are themselves published from this same repository revision — revert every package from
   this change's release set to its own matching previous version in the same host update,
   rather than leaving a newer sibling installed against an older `chat-hooks` (or vice versa).
3. Reinstall (`npm install`) so the host's lockfile records every reverted package's previous
   resolved version and integrity hash, rather than a partial mix of pre- and post-change
   versions.

## Scheduler request lifetime and descriptions

`useScheduledTasks` and `useScheduledTaskRuns` abort initial and next-page
requests when their identity changes or they unmount. Generation checks also
ignore results from transports that do not honor abort. A new generation
clears old data, loading guards and errors. An incremental failure retains
loaded records and its offset; `retryLoadMore` retries that page.

`describeScheduledTaskTrigger(trigger, { timeZone, referenceDate })` is
independent of editability. Defaults are UTC and the current date. A host
displaying local time should explicitly pass
`Intl.DateTimeFormat().resolvedOptions().timeZone`. The reference date
determines the offset for the existing UTC-storage policy; this is not a
timezone-aware future scheduler. Numeric weekday values use Monday = 0.
Hourly `time` is the local minute; daily/weekly/monthly `time` is HH:mm.
`EveryNMinutes` supplies `intervalMinutes`. A `Weekly` description also
carries `daysOfWeek`, every local weekday Monday first, so a `day_of_week`
list such as `'0,2,4'` (the Custom repeat) is described as one weekly
schedule. Any `week` constraint is `Custom`.

The scheduler APIs are available from both the root barrel and the
`/scheduled-tasks` entry; prefer the subpath for a focused dependency graph.
An explicit wildcard or nonzero `second` is `Custom`, preserving the original
expression instead of describing it as a single minute-level run.

Additional cron constraints and supported scheduler expressions outside the
simple categories stay `Custom` with their complete expression. Invalid
numeric ranges/dates are `Invalid`. Monthly schedules crossing midnight stay Custom when the shifted day is not
equivalent around short months; shifts wholly within days 1–28 remain Monthly. The host owns all localized text.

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

### Generation registry

Import createGenerationRegistry, ClientGenerationStatus and the GenerationRegistry
and GenerationEntry types from the root or conversation entry. Each factory call
owns independent entries. startGeneration aborts only an active predecessor on
the same exact path; completeGeneration ignores stale identities. getGeneration
returns the current entry and hasActiveGeneration queries the instance. Operations
are stable and non-reactive. There is no automatic teardown or persistence; the
host retains one registry for its provider lifetime.

### Active scheduled task

The root and scheduled-tasks entry export resolveActiveScheduledTask and
useActiveScheduledTaskDetails, their input types, and ActiveScheduledTaskStatus
and ActiveScheduledTaskDetailState. The resolver accepts guarded route identity,
list loading state, feature eligibility, candidate metadata and a matching callback.
The details hook accepts scheduleId and a stable loader taking (id, AbortSignal).
It returns taskState, task, taskError and retryTask. Missing identity is idle;
404 is unavailable; other failures expose an error. Identity change and unmount
abort requests and discard late completions. Run identity is not a fetch input.
Hosts retain route validation, client configuration and run-history composition;
the parent provider shares one details instance across its consumers.

### Title enrichment controller

The root and conversation entry export useConversationTitleEnrichmentController.
Pass an identity scope, a React list setter and stable ConversationTitleEnrichmentOptions.
The controller owns revisions, tombstones, local-title protection, visible-ID priority
and bounded scheduling. Hosts supply getTitles, optional streamTitles, batch/count/byte/
flush limits, protectionMs and optionally now. Omitting streamTitles uses sequential
JSON batches; set batchSize to 25 to match the parent. The incremental adapter reports
ConversationTitleRequestEnd plus settledIds and emits titles through its callback.
Wire parsing and unsupported-endpoint detection remain in the parent adapter.
Parent policy remains 315000 ms local protection. No package publication or downstream
migration is implied. Packed-consumer proof remains pending.

### Skill preview synchronization

useSkillFilePreviewSyncController is exported from the root and skill-editor entry.
Pass SkillFilePreviewSyncOptions containing a resolved node and content, an opaque
resource key, content revision, canvas snapshot, open/close callbacks and a
provider-scoped beginRequest predicate. Hosts invoke feature hooks themselves.
The controller reuses skillFileToAttachment and returns state plus retry. Empty
selection is Idle; the parent retains its existing Loading presentation for the
manifest. Failures remain stable until retry or changed resource/revision.
A newer canvas owner invalidates old commits and prevents cleanup closing its
content. Cleanup runs in the layout phase before the host request hook retires
its passive-effect lifetime. No file fetching or resource-key construction lives
in the controller.

### External-service login

useExternalServiceLogin and its params/outcome/auth enums are available from the
root and external-services entry. ExternalServiceLoginOptions supplies callbackPath,
service get/sign-in/sign-out operations, offline status and offline login callbacks.
The controller uses the existing OAuth popup/handshake implementation; hosts retain
client configuration and callback code exchange. `ExternalServiceOAuthSettings`
is an alias of `ToolsetOAuthSettings`, `resource` included, so the authorize URL
carries the service's RFC 8707 resource indicator. A reserved popup is reused, stale
logout is best-effort, API keys are trimmed, ambiguous cancellation is checked against
fresh service status and DIAL-native login verifies administrator consent again after
successful offline login. Offline timeout maps explicitly to failure. Aborting
`ExternalServiceLoginParams.signal` stops an OAuth login: the popup closes and the
login resolves `Cancelled` without re-reading the service. API-key and DIAL-native
logins ignore it.

The parent callback already dispatches ExternalService, OfflineCredentials and Toolset
separately. Downstream adoption must add the missing ExternalService callback exchange
branch and forward consent before switching its adapter. This change does not edit or
verify that repository and does not publish packages.

### Deployment change tracking

useDeploymentChangeTracking and DeploymentChangeTrackingOptions are exported from
root and conversation. Supply conversationId, selectedDeploymentId, isLoaded and a
stable onChange(previous, next) callback. Initial restoration, direct loaded-to-loaded
conversation switches, unloaded changes and null selections emit no notification.
The next non-null user selection reports its baseline and new ID. The host retains
createDeploymentChangedMessage, persistence and deployment-context lookup.

Skill preview hosts backed by a mutable byte cache may supply getContent instead
of content. It synchronously reads already-loaded bytes during the controller effect;
it must not fetch. This keeps mutable refs out of render.

### Compatibility policies

useTranscribeAudio defaults to UploadMimeTypePolicy.Preserve (original File upload).
Opt into UploadMimeTypePolicy.Normalize with uploadMimeTypePolicy to strip codec
parameters from the uploaded File while preserving its bytes, name and lastModified.
Already-normalized files retain identity. Both policies normalize transcription metadata,
validate before upload and reuse the uploaded URL during recognition retries.

formatUsageResetTime accepts a fourth UsageResetTimeOptions argument. The default
UsageResetOffsetPolicy.CurrentOffset retains the viewer's formatting-time offset;
UsageResetOffsetPolicy.ResetInstant uses the offset at the reset boundary. Both preserve
isoValue and resetsAtMs. The shortened formatter and parent defaults are unchanged.
Downstream can select the explicit policies instead of copying these algorithms.

The project entry point's `getPinnedProjectMenuActions` includes
`PinnedProjectMenuAction.RevokeAccess` after Share for owners only when its
second argument, `canRevokeAccess`, is true. It defaults to false; pass
`canRevokeAccess(project.id)` from `useProjectShareRecipients` after a confirmed
positive count. Other actions keep their existing ownership rules. Hosts map this
action to their confirmation and revoke request; recipients retain the
existing Remove from My List flow.

### Project access revocation

The project entry point exports `useProjectShareRecipients(client)` and
`useProjectRevokeAccess(client, project, handlers)`. Supply the same stable,
already-configured `ProjectSharingClient` (the `ShareApi` recipient-count and revoke
operations) to both. No authentication or transport configuration occurs here.

Recipient state returns `requestRecipients(projectId)` for menu-open refreshes
and `canRevokeAccess(projectId)`, false until a positive count is confirmed.
Revoke state returns `isRevoking` and `confirmRevoke()`, guards ownership and
duplicate requests, and updates all menus on the same client after success.
`ProjectRevokeAccessHandlers.onRevoked(project)` and
`onError(project, requestId)` carry notifications and dialog lifecycle.
`notifyProjectAccessRevoked(client, projectId)` supports revokes performed
outside the hook. Client instances have isolated subscriptions; unmounting
unsubscribes and discards pending responses. No persistent cache is created.
