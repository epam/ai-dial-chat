## MODIFIED Requirements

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
