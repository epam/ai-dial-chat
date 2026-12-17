## MODIFIED Requirements

### Requirement: ConversationPage reads its data through ConversationDataSourceContext

`apps/chat/src/context/ConversationDataSourceContext.tsx` SHALL follow the `ThemeContext` pattern (`createContext<T | undefined>`, a memoised value, a guard hook). It provides a `ConversationDataSource` to `ConversationPage` (`apps/chat/src/pages/Conversation/Conversation.tsx`):

| Member | Type | Purpose |
| --- | --- | --- |
| `transport` | `ConversationStreamTransport` | stream, stop, attach and get for `useConversationStream` |
| `getConversation` | `(id, signal?) => Promise<ConversationResponseDto>` | load and custom-viewer reload |
| `saveConversation` | `(path, body) => Promise<ConversationResponseDto>` | model change, status messages |
| `handlersApi` | `Pick<ConversationsApi, 'saveConversation' \| 'deleteConversation'>` | `useConversationHandlers` |
| `watchTitle` | `(id, previousName, onUpdated) => () => void` | the title update after the first reply |
| `getConversationRoute` | `(id) => string` | navigation after duplicate or custom-viewer create |
| `getExitRoute` | `() => string` | where a deleted or missing conversation navigates |
| `isReadOnly` | `(id) => boolean` | read-only mode |
| `listSync` | `ConversationListSync` | list callbacks and viewed-state handling; includes `markUnread`, `markViewed` and optional `shouldMarkOpenChatViewed` |
| `canDuplicate` | `boolean` | the read-only Duplicate action |
| `notFoundMessageKey` | optional `string` | host-resolved translation key for the not-found toast; the page's own message when unset |

**Default value.** `ConversationDataSourceProvider` builds the regular source with `createRegularConversationDataSource` (`apps/chat/src/hooks/conversation/regular-conversation-data-source.ts`), preserving today's calls:

- `conversationStreamTransport`;
- `server-api/conversations.api.ts`;
- `ConversationsContext`'s watch and list functions;
- `getConversationRoute`, `ROUTES.Root`;
- the bucket-based read-only rule.

The provider supplies it at `AppRoot` level, so `/conversations/*` and `/` behave exactly as before. `useConversationDataSource` returns the nearest provided value and throws outside every provider. A project provider overrides the regular value only for its subtree.

**Project value.** `createProjectConversationDataSource({ projectId, canEdit })` (`apps/chat/src/hooks/projects/project-conversation-data-source.ts`, which binds the shared factory of the same name in `@epam/ai-dial-chat-hooks/project` to the app's project requests, CSRF store, routes and viewed-mark queue) uses:

- `createChatStreamApi({ completionsBasePath: '/api/v1/projects/{encodeURIComponent(projectId)}/conversations' })`, plus `getProjectConversation` for the transport;
- the host-supplied configured `projectsClient` for project get, save and delete operations;
- `watchTitle`: re-reads the conversation after the first reply completes, up to 5 times, two seconds apart, and reports a changed `name`; cleanup cancels pending reads;
- `getConversationRoute = getProjectConversationRoute`;
- `getExitRoute = () => getProjectViewRoute(projectId)`;
- `isReadOnly = () => !canEdit`;
- `listSync`: no-op sidebar list callbacks, plus `markViewed` through the host's serialized viewed writer, `markUnread` to drop a queued viewed mark when generation starts, and `shouldMarkOpenChatViewed: true`; viewed-write failures are ignored;
- `canDuplicate: false`.

`transport.watchConversation` SHALL keep the existing synthetic polling stream: one `UPDATE` event every five seconds until aborted. It SHALL NOT open a native Core resource subscription for a project file. The folder switch SHALL preserve this polling and the viewed-state callbacks above.

The direct server-api calls, the routing and the read-only rule SHALL remain behind the data source. `ConversationPage` has no import of `server-api/conversations.api`. The data-source objects are module constants or `useMemo` keyed by `projectId` and `canEdit`, so the page's effects do not re-run on every render.

#### Scenario: Regular chat is unchanged

- **WHEN** the existing `ConversationPage` tests run against the default provider
- **THEN** they pass without changes, and the same server-api calls are made

#### Scenario: Project chat streams through the project base path

- **WHEN** a message is sent in `projects/a1b2c3/q4/.conversations/x`
- **THEN** the request goes to `POST /api/v1/projects/projects%2Fa1b2c3%2Fq4/conversations/completions` with `path: 'a1b2c3/q4/.conversations/x'`

#### Scenario: Missing project conversation exits to the project

- **WHEN** loading a project conversation fails with `404`
- **THEN** a `projects.chat.notFound` error toast is shown, the router is at the project's view route, and no sidebar list function is called

#### Scenario: Hidden-folder chat retains polling

- **WHEN** the watch stream for `projects/a1b2c3/q4/.conversations/x` is read and the five-second poll interval elapses
- **THEN** one synthetic `UPDATE` event is emitted without a Core resource subscription, and aborting the signal closes the stream

#### Scenario: Open hidden-folder chat retains viewed-state handling

- **WHEN** the loaded chat `projects/a1b2c3/q4/.conversations/x` is marked viewed without a generation running
- **THEN** its unchanged full ID is enqueued through the host's viewed writer, and a write failure does not reject the viewed callback
- **AND** when generation starts with a viewed mark still queued, that mark is dropped through the same writer

### Requirement: ProjectChatPage hosts a project conversation

`ProjectChatPage` (`apps/chat/src/pages/ProjectChatPage/ProjectChatPage.tsx`), at `ROUTES.ProjectChat`, SHALL:

- render `NotFoundPage` when `projectsEnabled` is off;
- parse the route with `parseProjectConversationRouteParams`. On `null` it renders the project not-found state with a link back to `/projects`;
- load the project with `useProject(projectId)` for its name and `canEdit`. When the opening project page passed `ProjectChatNavigationState.project` (`apps/chat/src/models/project-chat.ts`) for the same project id in router state, the page renders the chat from it at once, captured on mount because `ConversationPage` clears the router state, and the details replace it when they arrive; a details failure other than `404` or `403` then keeps the chat open. Without it, the page renders no spinner of its own while the project loads: it mounts `ConversationPage` with `isHostLoading`, which loads nothing and shows the conversation's loading skeleton (`conversation-routing` "Opening a conversation shows a skeleton of its messages"), and the same page instance loads the conversation once the project arrives, so one skeleton covers both waits and its show delay does not start over. The breadcrumb appears with the project. Where the breadcrumb is a bar above the conversation (on mobile), `ProjectChatHeaderSkeleton` (`apps/chat/src/pages/ProjectChatPage/ProjectChatHeaderSkeleton.tsx`) holds that bar while the project loads, so a drawn conversation skeleton does not move down when the breadcrumb arrives: one `SkeletonShimmer` with `ProjectChatHeader`'s row classes, an empty slot of the back button's size and a `SKELETON_SHORT_BAR_WIDTH` × `SKELETON_BAR_HEIGHT` name bar. Its own `useSkeletonTiming` starts in the commit that mounts `ConversationPage`, so the two are drawn together; it is mounted on `showPlaceholder`, the breadcrumb replaces it on `showContent`, and it has no `label`, because the conversation's skeleton already announces the load. The layout's top bar on desktop needs no placeholder;
- keep one visually hidden kit `LiveRegion` mounted at the top of the page while the project loads and put the not-found or access-denied state's title and description text into it, so a project that resolves to `404`, to `403`, or to another failure with no summary replaces the conversation's loading skeleton with an announced state. The region is not part of the branch it announces, so it exists before its text; it takes no space. The `StateScreen` itself, with its Browse projects action, renders outside the region, so the button label is not read as part of the message and no control sits inside an atomic live region. `StateScreen` gets no `announce` of its own, which would mount its region together with its text;
- when `useProject` reports `isAccessDenied` (the details read answered `403`), render the same centred kit `StateScreen` it uses for not-found, even when router state supplied a summary, because the caller can no longer read or write the project's chats: the title is `t(ProjectsI18nKeys.ViewAccessDenied)` ("You no longer have access to this project"), the description is `t(ProjectsI18nKeys.ViewAccessDeniedDescription)` ("The owner may have stopped sharing it or deleted it."), and the only action is the `PrimaryButton` `t(ProjectsI18nKeys.ViewBrowseProjects)` navigating to `ROUTES.Projects`. No Retry is offered;
- wrap `ConversationPage` in `ConversationDataSourceContext.Provider` with the project value, and pass it the parsed `conversationId` (the page's optional `conversationId` prop; it defaults to the `/conversations/*` splat);
- render a breadcrumb (`ProjectChatHeader`). On desktop it is portalled into the start cell of `ChatLayout`'s top bar through `ChatLayoutHeaderSlotContext` (`apps/chat/src/context/ChatLayoutHeaderSlotContext.tsx`), beside the sources toggle, with no border of its own; on mobile, where that bar is hidden, it is a bar above the conversation: a back `GhostIconButton` named `projects.chat.backToProject` (with `IconArrowNarrowLeft`, `aria-hidden`, `stroke={DIAL_KIT_ICON_STROKE}`, `rtl:scale-x-[-1]`), then the project name truncated with `EllipsisTooltip`, linking to `getProjectViewRoute(projectId)`.

**Who may write.** `canEdit` is `true` for the owner and for a recipient with edit access (see the `project-detail-api` capability). For both, the project value of `ConversationDataSourceContext` is writable: the input, regenerate, message edit and delete, and rating work as in a regular chat. The conversation is read-only only when `canEdit` is `false` (a view-only recipient or an organization project). `ProjectChatNavigationState.project.canEdit` keeps the same meaning: whether the caller may write the project's chats.

The page owns no conversation state: `ConversationPage` and `GenerationContext` own it, as for a regular chat. The generation-registry key is the stripped path `{bucket}/{projectPath}/.conversations/{name}`. It begins with a bucket id and therefore does not collide with a regular bucket-relative path in practice.

**RTL impact:** none for the access-denied screen. It is a centred `StateScreen` with a non-directional alert icon.

#### Scenario: Read-only shared project chat

- **WHEN** a view-only recipient (`canEdit: false`) opens a conversation of a project shared with them
- **THEN** the conversation renders read-only: no input and no regenerate or edit actions, and no Duplicate action

#### Scenario: A shared editor's chat is writable

- **WHEN** a recipient with edit access (`canEdit: true`, `canManage: false`) opens a conversation the owner started
- **THEN** the input, regenerate and message edit actions render, and sending a message posts to `POST /api/v1/projects/{id}/conversations/completions`

#### Scenario: Back to project

- **WHEN** the user activates the breadcrumb's back button
- **THEN** the router is at `getProjectViewRoute(projectId)`

#### Scenario: One loading indicator while the project loads

- **WHEN** a project chat URL is opened without the opening page's project in router state and `getProject` is still pending
- **THEN** `ProjectChatPage` renders no spinner and no breadcrumb and announces nothing of its own, `ConversationPage` is mounted with `isHostLoading` and requests no conversation, and when the project arrives the same `ConversationPage` instance loads the conversation

#### Scenario: The breadcrumb bar keeps its place on mobile

- **GIVEN** a mobile viewport and no project in router state
- **WHEN** `getProject` outlasts the skeleton's show delay
- **THEN** a placeholder bar is drawn above the conversation, with nothing in the layout's top bar, and the breadcrumb replaces it only once the project has arrived and the placeholder has met its minimum display time

#### Scenario: A project that is not found after the skeleton is announced

- **GIVEN** a project chat URL opened without the project in router state, with the loading skeleton drawn
- **WHEN** `getProject` rejects with `404`
- **THEN** the not-found `StateScreen` replaces the conversation, and its title is announced by a `role="status"` region that was already mounted while the project loaded and holds no button

#### Scenario: Chat of a project the caller lost access to

- **WHEN** a recipient opens a project chat URL, router state carries a summary for that project, and `getProject` then rejects with `403`
- **THEN** the chat is replaced by "You no longer have access to this project" with "Back to projects", which navigates to `/projects`, and no conversation input renders

### Requirement: The project view's main column holds the chat input and the Chats list

`ProjectViewPage` (`apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`) SHALL own the Chats list state through `useProjectConversations(projectsClient, projectId)` (`libs/chat-hooks/src/project/use-project-conversations.ts`, exported from `@epam/ai-dial-chat-hooks/project`, called directly with the app's `projectsClient` from `apps/chat/src/hooks/projects/projects-client.ts`). It passes that state to `ProjectConversationsSection` (`apps/chat/src/components/ProjectConversationsSection/ProjectConversationsSection.tsx`) as the new `conversations` prop, together with an optional `outputs` node (the page's `ProjectOutputs`, see the `project-view-ui` capability), and passes the section to `ProjectView` as `mainContent`. The page owns the state so the project watch can refresh it (see the `project-view-live-updates` capability).

The section renders:

1. **The chat input, only when `project.canEdit`.**
   - It is `NewConversationComposer` with a new `ComposerLayout.Embedded` (`apps/chat/src/types/conversation-composer.ts`): no greeting, no page footer (`FooterMessage`: operator message and app version), the input in normal flow at the top of the column, with the model selector, attachments, tools, the `+` menu's Prompts and Skills entries, the `/` command menu, skill mentions (sent as the first message's `skills`, restored on a failed create) and the deployment's `isChatMessageInputDisabled`, exactly as on the new-conversation screen. Both screens take the prompt and skill wiring from one hook, `useComposerMenus` (`apps/chat/src/hooks/conversation/useComposerMenus.tsx`), so the two composers cannot drift apart.
   - The selection comes from `DeploymentsContext`, and the section calls `restoreDefaultSelection` on mount, as `ConversationRoute` does, so a model restored from a viewed chat does not leak in.
   - Its placeholder is the shared `chat.placeholder` ("How can I help you today?").
   - The host owns the gutters: the embedded composer adds zero padding at every width, including a desktop override of the reusable input's default. With no visible usage notice, the input begins 24px below the header, not 24px plus an empty-notice margin.
2. **The Outputs section, when `outputs` is set**, for every reader (owner or not).
   - The section passes `outputs` to `ProjectConversationsPanel`'s new `outputs?: ReactNode` slot (`libs/projects/src/models/project-conversations-panel-props.ts`, documented as "Content between `composer` and the Chats list; omitted when unset").
   - The panel renders `composer`, then `outputs`, then `ProjectConversationList`, with no wrapper of its own around `outputs`, so the host's node sits in the column's flow. The panel knows nothing about outputs beyond the slot and its `hasOutputs` flag (default `false`), which it passes to the list as `isEmptyStateShown={!hasOutputs}`.
   - `ProjectViewPage` sets `hasOutputs` while the Outputs section shows files or its error, so a project with outputs but no chats does not say "No outputs or chats yet".
3. **`ProjectConversationList`**, fed by the `conversations` prop.
   - The hook owns `{ items, isLoading, hasError, hasMore, isLoadingMore, retry, loadMore, rename, generateTitle, remove, refresh, markViewed }` in local state. It follows the `useFavicon` pattern: `AbortController` cleanup, async/await.
   - DIAL Core cannot page a project's conversations in display order, so the hook reads the whole list once (`listProjectConversations(projectId, signal)`, no paging) and pages it locally: `items` is the first 20 rows, as in the design (node `23:24330`), and `hasMore` is whether more rows are loaded than shown. While `hasMore`, the list ends with a See more link (`buttons.seeMore`).
   - `loadMore` shows the next 20 rows. When any of them carries `isTitlePending`, it first reads their titles with `getProjectConversationTitles(projectId, names, signal)` (`POST /api/v1/projects/:id/conversations/titles`), with `isLoadingMore` set meanwhile, so no row shows its file-name title. Without pending rows it makes no request. A failed read rejects, keeps the rows shown so far, and the host shows `projects.chats.error`.
   - Items map from `ProjectConversationItemDto` (`title`, `author` → `authorName`, `isUnread`) into chat-hooks `ProjectConversationListDataItem`, with optional epoch-millisecond `updatedAt`. A resolved title retains the listing timestamp when it omits one; a supplied resolved timestamp replaces it without a newest-wins comparison.
   - The app formats the timestamp into `lastUsedText` using its display locale: now, whole minutes/hours today, calendar yesterday, otherwise a short-month/day/year date. Invalid or missing timestamps yield no text. The app refreshes once a minute and cleans up its timer. It strips raw metadata before passing `ProjectConversationListItem` to the UI library; project-card relative formatting is a separate display policy.
   - `refresh()` re-reads the whole list silently:
     - it replaces the rows in one update and keeps the number shown, so new, renamed, deleted and newly answered chats appear without a reload;
     - it then reads the titles of the shown rows that are still pending, in batches of at most 100 names, and a failed read keeps their file-name titles;
     - it never sets `isLoading` or `hasError`, and a failure keeps the current rows;
     - a newer `refresh`, a `retry`, a project change or unmount aborts it.
   - A delete that brings a pending row into view reads its title the same way, silently.
   - `markViewed(id)` sets that item's `isUnread` to `false` immediately, fires `client.markProjectConversationViewed?.(id)` without awaiting it, and swallows its failure. Until a later read reports a newer `updatedAt` for that item, every `refresh` result keeps it read. This hides the old dot when a refresh that started before the mark lands after it.

**First message.** Submitting the input SHALL:

0. call the optional `onChatCreateStart` prop, so the page holds its live refresh (see the `project-view-live-updates` capability); when the create fails before any chat exists, call the optional `onChatCreateFailed` prop, and never call it once the chat exists;
1. call `createProjectConversation(projectId, …)` with the same fields `ConversationRoute`'s `handleCreateConversation` sends;
2. save the prompt, temperature and response format through `saveProjectConversation`;
3. `navigate(getProjectConversationRoute(conversation.id), { state: { conversation } })`.

`ConversationPage` then starts the stream, as for a new regular chat. A `413 project-storage-full` shows `projects.chats.storageFull`; other failures show `projects.chats.createError`. In both cases the draft is kept.

**Row actions:**
- `onOpen` (every reader) calls `conversations.markViewed(id)`, then navigates to the project chat route.
- `onRename` (when `project.canEdit`) opens a kit `Popup` named `projects.chats.renameTitle`, with a labelled `Input` seeded with the title and Save and Cancel buttons (`buttons.save`, `buttons.cancel`). Save, or Enter in the input, trims the value, refuses an empty one inline (`projects.chats.renameEmpty`), and calls `renameProjectConversation`. The dialog also has a sparkles button (`conversationPanel.rename.renameWithAiLabel`) that fills the input with the title from `generateProjectConversationTitle` without saving it; a failure shows `conversationPanel.rename.renameWithAiError` inline.
- `onDelete` (when `project.canEdit`) opens `DeleteConfirmationDialog` with `projects.chats.deleteConfirmTitle` (`{{title}}`) and `projects.chats.deleteConfirmDescription`, then calls `deleteProjectConversation`.

Success updates the list in place and shows a toast. Failure shows `projects.chats.renameError` or `projects.chats.deleteError`. Neither dialog can be closed while its request is pending. When a refresh removes the row a rename or delete dialog was opened for, the dialog closes and focus moves to the list.

After a delete, the Chats list updates immediately. The page has no local chat-count bookkeeping for a publish warning while publishing is unsupported; project metadata is refreshed through the existing project refresh flow.

**Who may write.** `canEdit` is `true` for the owner and for a recipient with edit access. Both get the input and the row menus, and an editor may rename and delete any row, the owner's included, because Core grants `WRITE` to the whole project.

**Read-only** (`canEdit: false`: a view-only recipient or an organization project): no input, and `onRename`/`onDelete` are omitted. The list still opens chats and marks them viewed.

The section labels pass `unreadLabel: t(ConversationPanelI18nKeys.UnreadIndicatorLabel)`, which reuses `conversationPanel.unreadIndicatorLabel`, through `useProjectConversationsPanelLabels`.

Handlers are memoised with `useCallback`, and the mapped items with `useMemo`.

#### Scenario: Outputs sit between the input and the Chats list

- **WHEN** the owner opens a project with one output and two chats
- **THEN** in document order the chat input comes first, then the Outputs heading and card, then the Chats heading and its rows

#### Scenario: The panel renders no outputs slot when unset

- **WHEN** `ProjectConversationsPanel` renders with a `composer` and no `outputs`
- **THEN** the Chats list directly follows the composer, and the rendered markup is unchanged from before

#### Scenario: First message opens the new chat

- **WHEN** the owner types a message and sends it on the project page
- **THEN** `createProjectConversation` is called, and the router is at `/projects/chat/{bucket}/{projectPath}/.conversations/{name}`, where the reply streams

#### Scenario: Shared project shows chats without the input

- **WHEN** a view-only shared project (`canEdit: false`) with two conversations is opened
- **THEN** the Chats list shows both without row menus, and no chat input renders

#### Scenario: A shared editor gets the input and row menus

- **WHEN** a recipient with edit access opens a shared project with two conversations, one started by the owner
- **THEN** the chat input renders, and both rows offer Rename and Delete

#### Scenario: Rename from the list

- **WHEN** the owner renames a row to `Login article`
- **THEN** `renameProjectConversation` is called with `newTitle: 'Login article'`, and the row shows the new title

#### Scenario: Live refresh adds a new chat

- **WHEN** a collaborator's tab creates chat D and the page's watch triggers `refresh()`
- **THEN** D appears at the top of the list, and no spinner renders

#### Scenario: See more pages locally

- **WHEN** the project holds 45 chats, the 25 oldest listed with `isTitlePending`, and the user activates See more
- **THEN** one titles request names the 21st to 40th chats, the list then shows 40 rows with their body titles, and the list itself is not requested again

#### Scenario: Refresh keeps the shown rows

- **WHEN** 25 rows are shown after a `loadMore` and `refresh()` runs
- **THEN** it reads the whole list once, still shows 25 rows plus any new ones, and reads the titles of the shown rows the list left pending

#### Scenario: Opening marks the chat read

- **WHEN** a reader activates an unread row
- **THEN** `markProjectConversationViewed` is called with its id, and the row is read before the route changes

#### Scenario: Title resolution preserves a known timestamp

- **WHEN** the listing supplies an update timestamp and the resolved title omits it
- **THEN** the headless row retains the listing timestamp for host formatting

#### Scenario: Resolved timestamps replace listing metadata

- **WHEN** a resolved title supplies an update timestamp
- **THEN** the resolved value replaces the listing value, even when older; the host formats the resulting value

#### Scenario: The embedded composer adds no empty-notice gap

- **WHEN** a project editor opens the page with no visible usage notice
- **THEN** the host's 24px header-to-input spacing is not increased by composer padding or an empty live-region margin
