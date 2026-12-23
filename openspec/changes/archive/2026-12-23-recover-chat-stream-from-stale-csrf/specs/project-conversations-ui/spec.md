# Spec Delta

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
