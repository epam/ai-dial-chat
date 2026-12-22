# Spec: conversation-routing

## Purpose

Conversation URLs: creating a conversation on the first message, redirecting to its route, loading a conversation from its URL, and appending subsequent messages.

## Requirements

### Requirement: Sending the first message creates a conversation via the API and redirects to its URL

When the user submits a message from the welcome screen at `/` (`ROUTES.Root`, rendered by `ConversationRoute` in `apps/chat/src/pages/ConversationRoute/ConversationRoute.tsx` through `NewConversationComposer`), the application SHALL call `POST /api/v1/conversations` through `createConversation` from `apps/chat/src/server-api/conversations.api.ts` (a thin wrapper over the generated `conversationsApi.createConversation`) with the first message, the selected deployment id, and any attachments, tool configuration, or skills as `custom_content`. The BFF responds `201` with the created conversation and its server-assigned `id`.

`ConversationRoute`'s `handleCreateConversation` SHALL then persist the composer's chat settings (`prompt`, `temperature`, `responseFormat`) with `saveConversation`, and navigate with `useNavigate()` to `getConversationRoute(conversation.id)` (`/conversations/<encoded id>`), passing the saved conversation as router state (`state: { conversation }`). Navigation MUST NOT occur until the create request resolves. If the follow-up save fails after the conversation was created, the application SHALL still navigate to the new conversation (so a retry cannot create a duplicate) and surface the error.

`getConversationRoute` (in `apps/chat/src/constants/routes.ts`) SHALL percent-encode each id segment (decoding it safely first, to avoid double-encoding) and SHALL return `/` when any segment is empty, `.`, or `..`.

#### Scenario: First send navigates to /conversations/:id

- **WHEN** the user types a message in the welcome screen input and sends it
- **THEN** `POST /api/v1/conversations` is called, the browser URL changes to `/conversations/<id>` for the id returned by the server, and the conversation page is rendered with the user's message visible

#### Scenario: Navigation waits for API response

- **WHEN** the create request is pending
- **THEN** the URL remains `/` and no navigation occurs until the request resolves

#### Scenario: API error prevents navigation

- **WHEN** `POST /api/v1/conversations` rejects
- **THEN** the URL remains `/` and `NewConversationComposer` shows an error notification with the API error message, or `ChatI18nKeys.CreateConversationError` when none is available

#### Scenario: Unsafe id segment does not leave the conversations subtree

- **WHEN** `getConversationRoute` is called with an id containing a `..` segment
- **THEN** it returns `/`

---

### Requirement: The /conversations/* route renders the correct conversation

The application SHALL declare a React Router route at `/conversations/*` in `apps/chat/src/app/app.tsx`, inside the `ChatLayout` route, wrapped in `RouteErrorBoundary` and `Suspense`. The route SHALL render the lazy-loaded `ConversationPage` exported from `apps/chat/src/pages/Conversation/Conversation.tsx`. `ConversationPage` SHALL read the conversation id with `getRouteConversationId(pathname)` from `apps/chat/src/constants/routes.ts`, which returns the still-encoded remainder of the path after `/conversations/`, or `null` when a segment, decoded once, is empty, `.` or `..`. The page SHALL NOT take the id from the router's `*` splat param, because the router decodes it and a name that literally contains `%2F` or `%25` would then name a different path. It SHALL use the conversation passed as router state when present, and otherwise fetch it with `getConversation(toConversationRequestId(id))`, which decodes each segment of the route id exactly once. After using a router-state snapshot it SHALL replace the history entry with `state: null` so a hard refresh re-fetches from the server.

The message list SHALL render in `ConversationView` inside a container with `role="log"`, `aria-live="polite"`, and `aria-relevant="additions"`.

#### Scenario: Known conversation ID renders messages

- **WHEN** the user navigates to `/conversations/<id>` for an existing conversation
- **THEN** `ConversationPage` mounts, loads the conversation, and the message log is visible with `role="log"` and `aria-live="polite"`

#### Scenario: A name with a literal percent escape opens

- **WHEN** the user opens `/conversations/bkt/gpt-4o__50%2525%20done__u`, whose conversation is named `50%25 done`
- **THEN** `ConversationPage` requests `bkt/gpt-4o__50%25 done__u`, not `bkt/gpt-4o__50% done__u`

#### Scenario: Load failure redirects to home page with notification

- **WHEN** the user navigates to `/conversations/does-not-exist` and loading the conversation fails
- **THEN** `ConversationPage` displays an error notification with the message "The conversation was not found." (`ChatI18nKeys.ConversationNotFound`), removes the id from the conversation list when the error is a not-found error, and navigates to `/`. The notification SHALL be shown at most once per failed conversation ID, even if the load is retried

#### Scenario: ConversationPage is code-split

- **WHEN** the application bundle is built
- **THEN** `ConversationPage` is emitted in its own chunk loaded through `React.lazy`; `app.tsx` starts importing that chunk at module evaluation so the `Suspense` fallback is skipped on first navigation

---

### Requirement: Opening a conversation shows a skeleton of its messages

While `ConversationPage` cannot show the route's conversation yet, it SHALL render `ConversationViewSkeleton` (`apps/chat/src/components/ConversationView/ConversationViewSkeleton.tsx`) in place of the conversation, and no `Spinner`. That is the case while the host is still resolving (`isHostLoading`, see `project-conversations-ui`), while `isOpenConversationLoaded` is false for a route id (which includes the first commit after a route switch, when the previous conversation is still in state), and while the loaded conversation's Custom Viewer is still resolving (see `custom-viewers`). The skeleton follows `loading-skeletons`:

- it is the message column of `ConversationView`: both take their width, padding and gap from `CONVERSATION_MESSAGE_COLUMN_CLASS` (`apps/chat/src/constants/layout.ts`). It holds four pairs of a user message and an assistant reply under one `SkeletonShimmer`. A user message is a `SkeletonTone.Sunken` bar at the inline end, 40% or 70% wide from `SKELETON_BAR_WIDTHS`, with the user bubble's vertical padding. An assistant reply is a `SKELETON_CIRCLE_SIZE_LIST` circle beside a paragraph of three or two bars that shorten through `SKELETON_BAR_WIDTHS` and alternate `SkeletonTone.Sunken` and `SkeletonTone.Base`;
- its timing comes from `useSkeletonTiming(…, { crossfade: true })`. The skeleton is mounted for the whole load with `placeholderClassName`; `ConversationView` or `CustomViewerFrame` mounts on `showContent` inside a wrapper with `contentClassName`; both are siblings in one `relative` slot without padding, so a drawn skeleton fades out over the arriving content. The delete and starter confirmations and the negative-feedback dialog mount only with `ConversationView`;
- its `label` is the translation key `chat.loadingConversation` ("Loading conversation"), passed only while `showSkeleton` is `true`.

The composer is not part of the loading state: its model, tools, chat settings, read-only footer and draft belong to the loaded conversation, and a Custom Viewer conversation has no composer at all, so it appears with the conversation. The layout around the page (header, sidebar) stays real and usable.

#### Scenario: A slow load shows the skeleton, not a spinner

- **WHEN** the conversation's request is still pending after `SKELETON_DELAY_MS`
- **THEN** the page shows the message-column skeleton in an `aria-busy` region, a status region that was mounted with the skeleton reads "Loading conversation", no spinner and no conversation view are rendered, and the conversation appears only once the skeleton has been shown for `SKELETON_MIN_DURATION_MS`

#### Scenario: A fast load shows no skeleton

- **WHEN** the conversation's request settles within `SKELETON_DELAY_MS`
- **THEN** nothing is announced and the conversation appears without a fade

#### Scenario: Opening another conversation takes the previous one down at once

- **WHEN** conversation A is shown and the user opens conversation B, whose request is pending
- **THEN** A's view is removed in the same commit and the page shows B's loading state until B has loaded

---

### Requirement: Subsequent messages in a conversation append to the existing conversation

After the first message creates the conversation, every additional message sent on the `/conversations/<id>` page SHALL be appended to the loaded conversation without navigation. `handleSend` from `useConversationHandlers` (`libs/chat-hooks/src/conversation/useConversationHandlers/useConversationHandlers.ts`), wrapped in `useCallback`, SHALL append the new user message and an assistant placeholder to the page's conversation state and start a streamed completion with `CompletionMode.Append`. The assistant response SHALL come from the streamed completion, not from a simulated reply.

#### Scenario: Sending a second message appends to the conversation

- **WHEN** the user sends a second message while on `/conversations/<id>`
- **THEN** the URL does NOT change, and the new message appears in the message log

#### Scenario: Assistant response streams into the placeholder

- **WHEN** the user sends a message
- **THEN** an assistant placeholder is appended immediately and filled by the streamed completion for that conversation

---

### Requirement: useConversations hook throws when used outside ConversationsProvider

The conversation-list context lives in `apps/chat/src/context/ConversationsContext.tsx`. Its consumer hook `useConversations` SHALL throw a descriptive error (`'useConversations must be used inside ConversationsProvider'`) when called outside of a `<ConversationsProvider>`.

#### Scenario: Hook throws outside provider

- **WHEN** `useConversations` is called in a component that is not wrapped in `<ConversationsProvider>`
- **THEN** the thrown error message is `'useConversations must be used inside ConversationsProvider'`

---

### Requirement: Context value is memoised to prevent unnecessary re-renders

The `ConversationsContext` value MUST be wrapped in `useMemo` over its state and callbacks. This prevents all consumers from re-rendering on every parent render, following the pattern established by `ThemeContext`.

#### Scenario: Context value is memoised

- **WHEN** `ConversationsProvider` re-renders due to an unrelated parent state change
- **THEN** the context value reference is stable and consumers do not re-render unnecessarily
