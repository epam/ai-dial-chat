# project-conversations-ui Specification

## Purpose

The app and lib side of project chats: `ConversationPage` reading through `ConversationDataSourceContext`, `ProjectChatPage` hosting a project conversation, the host-agnostic list, panel and header in `libs/projects`, the project view's chat input and Chats list, and their i18n, responsive, RTL and accessibility requirements.

## Requirements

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

- `createChatStreamApi({ completionsBasePath: '/api/v1/projects/{encodeURIComponent(projectId)}/conversations', csrfRecovery: chatStreamCsrfRecovery })`, plus `getProjectConversation` for the transport;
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
- apply the same deployment filter as the project view to an open project chat's model selector, including when opened from the chat panel. `ConversationView` (`apps/chat/src/components/ConversationView/ConversationView.tsx`) SHALL identify project chats from the full route id (`draftConversationId`, falling back to the stored conversation id) with `isProjectConversationId` (`apps/chat/src/utils/conversation-id-match.ts`). `useConversationDeploymentState` (`apps/chat/src/hooks/conversation/useConversationDeploymentState.ts`) SHALL filter the input's deployment list and supply the same filter to `useDeploymentSelectorOverlay`, covering favorites, pinned/current selections and the full catalog. Models and the Models tab SHALL remain available; only Quick Apps SHALL appear as agents. An incompatible selected application SHALL NOT be shown as a selectable item or used to send a message. Switching to a regular chat SHALL restore its unrestricted picker. Fixed-model application previews SHALL remain unchanged;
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

#### Scenario: Open project chat retains the project agent filter

- **WHEN** a user selects a project chat from the chat panel and opens its model selector or full catalog
- **THEN** models remain available, and its agents, favorites and pinned/current selections exclude Custom Apps, Code Apps and other non-Quick Apps
- **AND** an incompatible selected application cannot send a project message

#### Scenario: Every project generation entry point respects selection eligibility

- **GIVEN** a project chat has an incompatible application selected globally
- **WHEN** the user sends, regenerates, submits an edit, activates a starter or confirms a pending starter
- **THEN** the app's `useConversationHandlers` adapter (`apps/chat/src/hooks/conversation/useConversationHandlers.ts`) prevents the generating handler from running before message state changes
- **AND** the conversation view disables generation actions while leaving deletion, rating and cancellation available

The app hook `useProjectDeploymentEligibility`
(`apps/chat/src/hooks/conversation/useProjectDeploymentEligibility.ts`) SHALL own
the filter, selected deployment and generation-disabled decision consumed by the
page, `useConversationDeploymentState`, project composer and picker. Project scope
uses the canonical route/draft id or an explicit project-composer flag. Fixed app
previews remain exempt. The project classification SHALL reuse
`splitProjectConversationId`; Quick App classification SHALL reuse
`resolveCatalogEntityKind` rather than duplicate either parser.

#### Scenario: An incompatible project selection explains the disabled actions

- **GIVEN** a project chat selects a Custom App or another ineligible application
- **THEN** the existing always-mounted `LiveRegion` displays
  `conversation.projectModelUnavailableNotice`
- **AND** the text explains that a model or Quick App must be selected
- **AND** switching to a regular chat clears the project notice

#### Scenario: Switching out of a project restores regular selection

- **WHEN** the user switches from a project chat to a regular chat
- **THEN** the model selector and full catalog again offer the regular chat's supported applications

#### Scenario: Route identity retains project filtering

- **WHEN** the project route id starts with `projects/` but the stored body id is bucket-relative
- **THEN** the open chat's agent selector still applies the project filter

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

### Requirement: ProjectConversationList is a host-agnostic list in libs/projects

`libs/projects` SHALL export `ProjectConversationList` (`libs/projects/src/components/ProjectConversationList/ProjectConversationList.tsx`) and its `ProjectConversationListProps`, `ProjectConversationListItem`, `ProjectConversationListLabels` and `ProjectConversationListColors` types. It imports no REST path, flag, i18n, router or app context.

| Prop | Type |
| --- | --- |
| `items` | `ProjectConversationListItem[]`, where an item is `{ id: string; title: string; authorName?: string; lastUsedText?: string; isUnread?: boolean; leading?: ReactNode; trailing?: ReactNode }` |
| `isLoading` | optional `boolean` |
| `hasError` | optional `boolean` |
| `onRetry` | `() => void` |
| `hasMore` | optional `boolean`, default `false`: more conversations exist after `items` |
| `isLoadingMore` | optional `boolean`, default `false`: disables the See more link |
| `onLoadMore` | optional `() => void`; the See more link is hidden when omitted |
| `isEmptyStateShown` | optional `boolean`, default `true`: with `false`, an empty list renders nothing instead of the empty state |
| `isEmptyHeadingShown` | optional `boolean`, default `false`: keeps the Chats heading above the displayed empty state |
| `onOpen` | `(id: string) => void` |
| `onRename` | optional `(id: string) => void`; the menu item is hidden when omitted |
| `onDelete` | optional `(id: string) => void`; the menu item is hidden when omitted |
| `labels` | `ProjectConversationListLabels`, including the optional `unreadLabel` (default `'Unread'`) and `loadMoreLabel` (default `'See more'`) |
| `typography` | optional `ProjectConversationListTypography`, including `unreadRowTitleClassName` (default `'dial-body-semi-text'`) and `lastUsedClassName` (default `'dial-body-text'`, regular 16px/24px) |
| `colors` | optional `ProjectConversationListColors` `{ rowBackground?: string; readDot?: string; unreadDot?: string; rowHoverBackground?: string; lastUsedText?: string }`, applied with `buildCssVars` as `--pcl-row-bg`, `--pcl-read-dot`, `--pcl-unread-dot`, `--pcl-row-hover` and `--pcl-last-used-text` |

**Rendering:**
- a `<section>` named by its `<h2>` `labels.title` ("Chats"). When the list is empty, `isEmptyHeadingShown` keeps the heading visible. The default empty state names the section through `aria-label={labels.title}`;
- the section has `12px` top padding and `8px` between the heading, the rows and the See more link, as in the design (Figma *DIAL Chat 2.0 — Projects*, frame "Chat - View project - Unpinned", node `1:2407`);
- a `<ul>` with one `<li>` per item, `8px` apart. Each row is a button named `labels.openLabel(title, authorName)`, with `12px` padding, a `12px` radius and `12px` between its parts, containing:
  - the **status point**, an `aria-hidden` `16px` slot holding a `7.11px` circle: an outline when the chat is read (`.readDot { border: 1.5px solid var(--pcl-read-dot, var(--stroke-secondary, #d1dbea)); }`) and a fill when it is unread (`.unreadDot { background: var(--pcl-unread-dot, var(--text-accent, #1d4ed8)); }`), both in `ProjectConversationList.module.scss`. It replaces the author avatar of the earlier design; the author stays in the accessible name. An item's host-rendered `leading` node (a deployment avatar, say) replaces the status point, and the unread state then shows as a `24px` slot at the end of the row button holding the same `.unreadDot` circle, as in the conversation panel's rows; a host `trailing` node replaces that dot;
  - the title in `dial-body-text` (16/24), truncated to one line with `EllipsisTooltip`, or in `typography.unreadRowTitleClassName` when `isUnread`.

  Every resting row has a layer-sunken background through `colors.rowBackground` (`--pcl-row-bg`, default `--bg-layer-sunken`). A hovered or focused row has the background `.row:hover, .row:focus-within { background: var(--pcl-row-hover, var(--bg-control-accent-alpha-hover, #2764d924)); }` in `ProjectConversationList.module.scss`, set through `colors.rowHoverBackground`.
- **Unread rows** (`isUnread: true`) follow the indicator rows of `ConversationRow` in `libs/conversation-panel`, which this lib does not import: the filled point and the semibold title. The row button carries `aria-describedby` pointing to a visually hidden `<span>` with `labels.unreadLabel`, so screen readers announce "…, Unread" after the accessible name without changing it. A read row has the outline point and no unread description; supplied last-used text may still describe it. The point is always visible. With a `leading` node the filled point moves to the end of the row.
- when `onRename` or `onDelete` is supplied, a ⋮ `ActionMenu` (`@epam/ai-dial-chat-shared`) per row, triggered by a `GhostIconButton` named `labels.moreActionsLabel(title)`, with Rename (`IconPencilMinus`) and Delete (`IconTrashX`), each with `DIAL_KIT_ICON_STROKE` and `aria-hidden`: the kit `Dropdown` on tablet and desktop, and on a phone a bottom sheet titled `labels.moreActionsLabel(title)` and closed by `labels.closeLabel` (default `'Close'`). The arrow keys, Enter and Space come from the kit. The design shows rows without a trigger, so on `desktop` the trigger is transparent (`desktop:opacity-0`) until the row is hovered or holds focus, and it stays visible while its menu is open. It stays in the tab order, so focusing it reveals it. On `mobile`, which has no hover, it is always visible.
- an optional, already-localized `lastUsedText` inside the opening button at its inline end, in `lastUsedClassName` and `colors.lastUsedText` (default `--text-secondary`). It SHALL be hidden below desktop. On desktop, hover, keyboard focus or an open menu SHALL hide the text and show the separate action trigger without changing the slot width. Read-only rows keep the text visible; omitted or empty text adds no slot. Clicking the text or surrounding opening-button area SHALL open the chat; using the menu SHALL NOT open it. Raw timestamps, locale and clock are not fields or behavior of the UI item.
- with `hasMore` and `onLoadMore`, a kit `LinkButton` (`labels.loadMoreLabel`, default `'See more'`) at the inline start follows the rows, disabled while `isLoadingMore`.
- **States:**
  - loading: the kit `SkeletonListRows` icon-and-text row recipe with `labels.loadingLabel`, timed by `useSkeletonTiming` with its defaults and crossfade; resolved rows, errors and empty states wait for `showContent`;
  - error: `labels.errorLabel` and a retry `Button`;
  - empty: `PanelEmptyState` with the list illustration, `labels.emptyTitle` and `labels.emptyDescription`. DIAL Chat uses "No chats yet" and supplies copy appropriate to whether the viewer can start a chat.
- Error and empty text are in a `role="status"` region.
- Rows are keyed by `id`, so an item that changes title or unread state in place keeps its DOM node and any focus inside it.

`ProjectView`'s Details panel and this list are independent: the host passes the list in `mainContent`.

The component's stylesheet ships in the lib's existing `./styles.css` export, and the README's colour table lists `--pcl-read-dot` and `--pcl-unread-dot` (`.claude/rules/libs.md`, `lib-theming`).

#### Scenario: Read row shows an outline point

- **WHEN** an item is read
- **THEN** its row starts with an outline status point, no avatar renders, and the title follows it

#### Scenario: Row menu appears on hover on desktop

- **WHEN** the owner's list renders on `desktop` and no row is hovered or focused
- **THEN** every ⋮ trigger is transparent, and hovering or focusing a row shows its trigger

#### Scenario: Read-only list has no row menu

- **WHEN** `ProjectConversationList` renders without `onRename` and `onDelete`
- **THEN** no ⋮ trigger renders, and rows still open on click

#### Scenario: Empty state

- **WHEN** `items` is empty and neither `isLoading` nor `hasError` is set
- **THEN** the host's empty title and description render beneath the heading when `isEmptyHeadingShown` is set

#### Scenario: Keyboard opens a row

- **WHEN** a row has focus and the user presses Enter
- **THEN** `onOpen(id)` is called

#### Scenario: Unread row is announced

- **WHEN** an item has `isUnread: true` and `labels.unreadLabel` is "Unread"
- **THEN** its row button has an accessible description of "Unread", its title uses `dial-body-semi-text`, and its status point is filled

#### Scenario: Read row has no indicator

- **WHEN** an item has neither `isUnread` nor `lastUsedText`
- **THEN** its status point is an outline, no accessible description renders, and the title uses `dial-body-text`

#### Scenario: Leading node replaces the status point

- **WHEN** an item has `leading` and `isUnread: true`
- **THEN** the `leading` node starts the row button, no status point renders, and the filled unread point sits at the end of the row button; a `trailing` node replaces that point

#### Scenario: Row menu is a bottom sheet on a phone

- **WHEN** the viewport is below 768px and the user activates a row's ⋮ trigger
- **THEN** a bottom sheet titled `labels.moreActionsLabel(title)` lists Rename and Delete, and choosing one closes it and runs the action

#### Scenario: A row turns unread in place

- **WHEN** a row has keyboard focus and its item changes to `isUnread: true`
- **THEN** focus stays on that row, and its status point fills at once

#### Scenario: Desktop last-used text swaps with actions

- **WHEN** a desktop row supplies last-used text and action callbacks
- **THEN** the text is visible at rest, hidden on row hover/focus or while the menu is open, and its area belongs to the opening button

#### Scenario: Mobile omits last-used text

- **WHEN** a row with last-used text renders below the desktop breakpoint
- **THEN** the timestamp is not visible and its action trigger stays available without hover

#### Scenario: Resting rows are sunken and host-overridable

- **WHEN** rows render without hover or focus
- **THEN** each uses the layer-sunken resting background, and the host can override resting, hover and last-used colors and typography

### Requirement: The project view's main column holds the chat input and the Chats list

`ProjectViewPage` (`apps/chat/src/pages/ProjectViewPage/ProjectViewPage.tsx`) SHALL own the Chats list state through `useProjectConversations(projectsClient, projectId)` (`libs/chat-hooks/src/project/use-project-conversations.ts`, exported from `@epam/ai-dial-chat-hooks/project`, called directly with the app's `projectsClient` from `apps/chat/src/hooks/projects/projects-client.ts`). It passes that state to `ProjectConversationsSection` (`apps/chat/src/components/ProjectConversationsSection/ProjectConversationsSection.tsx`) as the new `conversations` prop, together with an optional `outputs` node (the page's `ProjectOutputs`, see the `project-view-ui` capability), and passes the section to `ProjectView` as `mainContent`. The page owns the state so the project watch can refresh it (see the `project-view-live-updates` capability).

The section renders:

1. **The chat input, only when `project.canEdit`.**
   - It is `NewConversationComposer` with a new `ComposerLayout.Embedded` (`apps/chat/src/types/conversation-composer.ts`): no greeting, no page footer (`FooterMessage`: operator message and app version), the input in normal flow at the top of the column, with the model selector, attachments, tools, the `+` menu's Prompts and Skills entries, the `/` command menu, skill mentions (sent as the first message's `skills`, restored on a failed create) and the deployment's `isChatMessageInputDisabled`, exactly as on the new-conversation screen. Both screens take the prompt and skill wiring from one hook, `useComposerMenus` (`apps/chat/src/hooks/conversation/useComposerMenus.tsx`), so the two composers cannot drift apart.
   - The selection comes from `DeploymentsContext`, and the section calls `restoreDefaultSelection` on mount, as `ConversationRoute` does, so a model restored from a viewed chat does not leak in.
   - The project picker SHALL keep models and the Models tab available. Only Quick Apps SHALL be offered in its Agents section. The host filters applications by their schema using the existing Quick App classification, before building the input list, favorites, pinned/current selection and full catalog results or filter choices. Custom Apps, Code Apps and other application schemas SHALL NOT appear. An incompatible application selected globally is not shown or used to create a project chat. Models remain selectable and ordinary chat pickers remain unrestricted.
   - Its placeholder is the shared `chat.placeholder` ("How can I help you today?").
   - The host owns the gutters: the embedded composer adds zero padding at every width, including a desktop override of the reusable input's default. With no visible usage notice, the input begins 24px below the header, not 24px plus an empty-notice margin.
2. **The Outputs section, when `outputs` is set**, for every reader (owner or not).
   - The section passes `outputs` to `ProjectConversationsPanel`'s new `outputs?: ReactNode` slot (`libs/projects/src/models/project-conversations-panel-props.ts`, documented as "Content between `composer` and the Chats list; omitted when unset").
   - The panel renders `composer`, then `outputs`, then `ProjectConversationList`, with no wrapper of its own around `outputs`, so the host's node sits in the column's flow. The panel knows nothing about outputs beyond the slot and its `hasOutputs` flag (default `false`), which it passes to the list as `isEmptyStateShown={!hasOutputs}`.
   - DIAL Chat sets `isEmptyHeadingShown` and leaves `hasOutputs` at its default, so Chats has its own heading and empty state independently of Outputs.
3. **`ProjectConversationList`**, fed by the `conversations` prop.
   - The hook owns `{ items, isLoading, hasError, hasMore, isLoadingMore, retry, loadMore, rename, generateTitle, remove, refresh, markViewed }` in local state. It follows the `useFavicon` pattern: `AbortController` cleanup, async/await.
   - DIAL Core cannot page a project's conversations in display order, so the hook reads the whole list once (`listProjectConversations(projectId, signal)`, no paging) and pages it locally: `items` is the first 20 rows, as in the design (node `23:24330`), and `hasMore` is whether more rows are loaded than shown. While `hasMore`, the list ends with a See more link (`buttons.seeMore`).
   - `loadMore` shows the next 20 rows. When any of them carries `isTitlePending`, it first reads their titles with `getProjectConversationTitles(projectId, names, signal)` (`POST /api/v1/projects/:id/conversations/titles`), with `isLoadingMore` set meanwhile, so no row shows its file-name title. Without pending rows it makes no request. A failed read rejects, keeps the rows shown so far, and the host shows `projects.chats.error`.
   - Items map from `ProjectConversationItemDto` (`title`, `author` → `authorName`, `isUnread`) into chat-hooks `ProjectConversationListDataItem`, with optional epoch-millisecond `updatedAt`. A resolved title retains the listing timestamp when it omits one; a supplied resolved timestamp replaces it without a newest-wins comparison.
   - The app formats the timestamp into `lastUsedText` using its display locale: now, whole minutes/hours today, calendar yesterday, otherwise a short-month/day/year date. The first character SHALL be uppercased using the display locale, producing "Now" and "Yesterday" in English; numeric prefixes and the remaining text SHALL stay unchanged. Invalid or missing timestamps yield no text. The app refreshes once a minute and cleans up its timer. It strips raw metadata before passing `ProjectConversationListItem` to the UI library; project-card relative formatting is a separate display policy.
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

#### Scenario: Project agent selection excludes incompatible applications

- **GIVEN** available deployments include Quick Apps, Custom Apps, Code Apps and models, with an incompatible app selected globally or pinned as the default
- **WHEN** an editor opens the project agent picker or its full catalog
- **THEN** the Agents section only offers Quick Apps, including among favorites and pinned/current selections
- **AND** the Models tab and model selections remain available
- **AND** no project chat can be created with the incompatible global selection

#### Scenario: Hidden project selector cannot turn an invalid send into success

- **GIVEN** no compatible deployment is selected and the host hides the empty-chat selector
- **WHEN** the owner enters a draft in the project composer
- **THEN** sending is disabled independently of the selector's visibility
- **AND** a send attempted without a selection rejects, preserving the draft and attachments rather than treating the no-op as a successful creation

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

### Requirement: Project conversation strings flow through react-i18next

New strings SHALL be added to `apps/chat/src/i18n/locales/en.json` and to `ProjectsI18nKeys` (`apps/chat/src/constants/translation-keys.ts`), resolved in `useProjectConversationListLabels` (`apps/chat/src/hooks/projects/useProjectConversationListLabels.ts`), which memoises on `t`:

- `projects.view.mainContent` ("Project chats");
- `projects.chats.title` ("Chats");
- `projects.chats.empty` ("No chats yet");
- `projects.chats.emptyDescription` ("Start a chat using the chat input. Your chats will appear here.");
- `projects.chats.emptyReadOnlyDescription` ("Chats from this project will appear here.");
- `projects.chats.loading`, `projects.chats.error`;
- `projects.chats.openLabel` ("{{title}}, by {{author}}") and `projects.chats.openLabelNoAuthor` ("{{title}}");
- `projects.chats.moreActions` ("More actions for {{title}}");
- `projects.chats.renameTitle`, `projects.chats.renameInputLabel`, `projects.chats.renameEmpty`, `projects.chats.renameSuccess`, `projects.chats.renameError`;
- `projects.chats.deleteConfirmTitle`, `projects.chats.deleteConfirmDescription`, `projects.chats.deleteSuccess`, `projects.chats.deleteError`;
- `projects.chats.createError`, `projects.chats.storageFull`;
- `projects.chat.backToProject` ("Back to {{name}}");
- `projects.chat.notFound`;
- `projects.publish.chatsWarning_one` / `_other`.

The Rename, Delete, Save, Cancel and Retry labels reuse `buttons.rename`, `buttons.delete`, `buttons.save`, `buttons.cancel` and `buttons.retry`. The See more link takes the new generic key `buttons.seeMore` ("See more", `ButtonsI18nKeys.SeeMore`), because the design's wording differs from `buttons.showMore`. The lib never imports i18n.

#### Scenario: Labels come from the projects namespace

- **WHEN** `ProjectConversationsSection` renders an empty project
- **THEN** the empty state shows the `projects.chats.empty` and `projects.chats.emptyDescription` translations

### Requirement: Project chats are mobile-first, RTL-safe and meet WCAG 2.1 AAA

The project chat surfaces (`ProjectConversationsSection`, `ProjectConversationList`, `ProjectChatPage`) SHALL meet the following:

- **Mobile.** The main column stacks above the Details panel. List rows are full width, and titles truncate, so there is no horizontal scroll. The input keeps the composer's mobile behaviour.
- **RTL.** Only logical properties are used (`ms-*`, `ps-*`, `text-start`, `border-s`). The breadcrumb back arrow mirrors with `rtl:scale-x-[-1]`. The ⋮ icon is symmetric and is not mirrored.
- **a11y.**
  - The Chats section is named by its heading.
  - Rows are buttons with accessible names that include the author.
  - The status point is `aria-hidden`; the unread state reaches screen readers through the row's description.
  - The ⋮ trigger hidden on `desktop` is only transparent, so keyboard users still reach it, and it shows as soon as it holds focus.
  - Every Tabler icon uses `stroke={DIAL_KIT_ICON_STROKE}`.
  - The row menu is keyboard-operable.
  - The rename and delete dialogs are labelled, focus moves into them and returns to the row's ⋮ trigger on close. After a delete, whose row is gone, focus moves to the row now in its place, the one before it, or the list.
  - The embedded composer is not a landmark of its own: it carries no `Welcome screen` region inside the Chats column.
  - Loading, error and create/rename/delete outcomes are announced through a `role="status"` region or toasts.
  - Text fallbacks resolve to at least 7:1 contrast.
- **Flag.** Everything here is behind `FeatureKey.ProjectsEnabled` (`PROJECTS_ENABLED`). No `ENABLED_FEATURES` role key applies.
- **Observability.** There are no new analytics events. The existing toasts (`notifyOperationSuccess` / `showErrorNotification`) report outcomes, and the BFF logs (see the `project-conversations-api` capability) carry counts only.

#### Scenario: No horizontal scroll on mobile

- **WHEN** the project view with a 200-character chat title renders at 360px width
- **THEN** the document has no horizontal scroll, and the title is truncated with its full text in a tooltip

#### Scenario: Focus after a delete

- **WHEN** the owner deletes the first of two rows
- **THEN** focus moves to the row that is now first

#### Scenario: Delete dialog returns focus

- **WHEN** the user cancels the delete dialog opened from a row's ⋮ menu
- **THEN** focus returns to that row's ⋮ trigger

### Requirement: Project file attachments in a project conversation open, download, preview and play

Project file attachments in a project conversation SHALL open, download, preview and play as the rules below describe. A message in a project conversation MAY carry an attachment whose `url` is a DIAL Core project file id, `projects/{bucket}/{projectPath}/files/{filePath}`, percent-encoded segment by segment. An agent answering a call with `x-project-id` returns its outputs this way. The BFF stores and streams that id unchanged (see the `project-conversations-api` capability).

Every attachment surface of the conversation SHALL resolve such an id through `resolveProjectFileDownloadUrl` (`apps/chat/src/utils/dial-file.ts`; mapping rules in the `project-view-ui` capability), so one attachment requests one URL everywhere:

- **Canvas preview.** `resolveDialUrl` already falls back to `resolveProjectFileDownloadUrl` for a non-`files/` `url`. The canvas content resolvers, the canvas Download action and `resolveAbsoluteDialUrl` therefore need no further change. A Core-encoded id SHALL NOT be encoded twice.
- **Tile download.** `libs/chat-hooks` SHALL export a pure `parseDialProjectFileId(url)` and `isDialProjectFileId(url)` from `src/files/dial-file.ts`, next to `isDialFileId`.
  - `parseDialProjectFileId` returns the decoded project id and file path segments of `projects/{bucket}/{…}/files/{…}`, ignoring a `#…` fragment, and `undefined` for a folder id (trailing `/`), an empty segment or a malformed escape. `isDialProjectFileId` is the same test as a boolean.
  - `isDownloadableAttachment` and `downloadAttachment` (`libs/chat-hooks/src/attachment/useAttachmentAction/useAttachmentAction.ts`) SHALL treat such an id as downloadable and pass it to the host's injected `resolveDownloadUrl`. When that returns `undefined`, no download starts and `downloadAttachment` returns `false`.
  - The library SHALL NOT build a URL or know an `/api` route. The app passes `resolveAttachmentDownloadUrl` (`apps/chat/src/utils/dial-file.ts`), which delegates to `resolveDialFileDownloadUrl` for a `files/` id and to `resolveProjectFileDownloadUrl` for a project file id, at the `useAttachmentAction` call sites (`apps/chat/src/hooks/conversation/useMessageAttachments.ts` and `apps/chat/src/components/ConversationSourcesPanel/ConversationSourcesPanel.tsx`).
- **Image thumbnail.** `resolveCatalogIconUrl` (`apps/chat/src/utils/icon-path.ts`) SHALL resolve a project file id through `resolveProjectFileDownloadUrl` instead of treating it as a theme icon name.
- **Audio playback.** The `resolvePlayUrl` resolver built by `createAttachmentDisplayResolvers` (`apps/chat/src/utils/attachment-display-resolvers.ts`) SHALL resolve a project file id through `resolveAttachmentDownloadUrl`.
- **Download all.** The Sources panel's Download all (`ConversationSourcesPanel.tsx`) SHALL count an attachment only when both the library's `isDownloadableAttachment` and the app's `isAttachmentDownloadable` accept it, so a project file no route serves never shows a button that downloads nothing.
- **Citations, references and markdown links.** `libs/chat-hooks` SHALL export `isDialStoredFileId(url)`, true for a `files/` id or a project file id. `openAnnotationAttachment`, the reference-only branch of `useAttachmentAction`, and the citation/reference PDF and OOXML canvas resolvers SHALL pass such an id to the host resolver instead of opening it as a URL. The app passes `resolveAttachmentDownloadUrl` there (`attachmentCanvasUrlResolvers.resolveDialFileDownloadUrl`, the `openAnnotationAttachment` call sites), gates its own source and citation previews on `isDialStoredFileId`, and rewrites a markdown link to a project file id through `resolveMarkdownUrl`.

A project file id the mapping rejects, such as a file outside `context/` and `artifacts/` or a malformed escape, resolves to nothing:

- the canvas opens its Unsupported state;
- the tile offers no download;
- no request is sent.

**Feature flag:** these ids only occur in project conversations, which are behind `features.projectsEnabled`. Regular conversations, whose attachments are `files/` ids, are unaffected. **RTL impact:** none. **i18n impact:** none; the canvas's existing load-error, forbidden and unsupported strings apply.

#### Scenario: A generated file opens in a project chat

- **GIVEN** a project conversation in `projects/a1b2c3/Q4 launch` whose assistant message carries `{ "url": "projects/a1b2c3/Q4%20launch/files/artifacts/report%20v2.md", "type": "text/markdown", "title": "report v2.md" }`
- **WHEN** the user activates the attachment
- **THEN** one `GET /api/v1/projects/projects%2Fa1b2c3%2FQ4%20launch/artifacts/report%20v2.md` request is made, and the canvas renders the Markdown

#### Scenario: A nested output opens and downloads under its own name

- **GIVEN** an assistant message attachment `projects/a1b2c3/q4/files/artifacts/run-1/data.csv`
- **WHEN** the user activates it, then the canvas Download action
- **THEN** the canvas requests `/api/v1/projects/projects%2Fa1b2c3%2Fq4/artifacts/run-1%2Fdata.csv` and shows the CSV table, and the downloaded file is named `data.csv`

#### Scenario: Tile download of a project file

- **WHEN** the user activates the download action of a tile whose attachment `url` is `projects/a1b2c3/q4/files/artifacts/report.pdf`
- **THEN** a download of `/api/v1/projects/projects%2Fa1b2c3%2Fq4/artifacts/report.pdf` starts

#### Scenario: Image thumbnail of a project file

- **WHEN** an assistant message carries an image attachment `projects/a1b2c3/q4/files/artifacts/chart.png`
- **THEN** its thumbnail `<img>` source is `/api/v1/projects/projects%2Fa1b2c3%2Fq4/artifacts/chart.png`

#### Scenario: A project file outside context and artifacts

- **WHEN** an attachment `url` is `projects/a1b2c3/q4/files/tmp/x.csv`
- **THEN** activating it opens the canvas Unsupported state, its tile offers no download, and no request is made

#### Scenario: A citation of a project context file

- **GIVEN** a citation whose source attachment `url` is `projects/a1b2c3/q4/files/context/handbook.pdf#page=3`
- **WHEN** the user opens it in the canvas or downloads it
- **THEN** the PDF is requested from `/api/v1/projects/projects%2Fa1b2c3%2Fq4/files/handbook.pdf`, and no tab opens on the raw id

#### Scenario: Download all skips a project file no route serves

- **WHEN** the only attachment in the Sources panel has `url` `projects/a1b2c3/q4/files/conversations/notes.pdf`
- **THEN** the panel shows no Download all button

#### Scenario: Regular conversations are unchanged

- **WHEN** an attachment in a regular conversation has `url` `files/a1b2c3/docs/report.txt`
- **THEN** it resolves to `/api/v1/files/download?bucket=a1b2c3&path=docs%2Freport.txt`, exactly as before
