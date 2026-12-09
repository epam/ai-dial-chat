# Spec: conversation-page-decomposition

## Purpose

Which hook in `apps/chat/src/hooks/conversation/` owns each effect group of `ConversationPage` (`apps/chat/src/pages/Conversation/Conversation.tsx`), the effect-order and memoization constraints the split preserves, and how other specs that name a page member such as `loadConversation` map to its owning hook, so each concern can change without reading past the others while the page behaves exactly as before.

## Requirements

### Requirement: Conversation page effect groups live in focused hooks

`ConversationPage` (`apps/chat/src/pages/Conversation/Conversation.tsx`) SHALL delegate its effect groups to these hooks. Each hook is in its own file under `apps/chat/src/hooks/conversation/` and has a JSDoc summary that explains why it exists:

| Hook | Owns |
| --- | --- |
| `useSourcesSidebarConversationSync` | publishing the open conversation's messages and model id to `SourcesSidebarContext`, and the unmount-only cleanup that closes the sidebar and clears both |
| `useCustomFieldsToolSync` | `toolIdsRef` and its sync effect, `restoredToolConfigIdRef`, `appliedCustomFieldsKeyRef`, the effect that applies a new assistant `custom_fields.configuration` tool value once, and the load-time restore step it returns to the loader |
| `useMarkOpenChatViewed` | `isOpenChatUnread`, the recovery-failed guard and the effect that calls `listSync.markViewed` |
| `useConversationDisplayNameWatch` | the display-name watch key and cleanup refs, the unmount cleanup and the effect that starts `watchTitle` for a conversation awaiting its LLM name |
| `useConversationLoader` | `loadConversation`, `loadConversationRef` and its sync effect, `viewerLookupRef` and its sync effect, `autoStartedPathsRef`, the not-found notification guard, the load-on-`conversationId` effect and the effect that clears the prefetched router state |
| `useOverlayConversationLoadedNotice` | the once-per-conversation `notifyConversationLoaded` call to the overlay |
| `usePendingComposerInput` | the overlay input-content and prompt-insertion hand-off state, their setters and the effect that marks the overlay content spent |

`ConversationPage` SHALL keep these:

- the `conversation`, `isFetching` and `loadedConversationId` state;
- `isOpenConversationLoaded`, derived from that state (see "One loaded check gates the route-owned effects");
- the render-phase reset of `createdHereId` and `duplicateError` on a route change;
- `currentConversationIdRef` and its sync effect;
- `handleConversationChange`, `addStatusMessage`, `startStream`, the duplicate, rating, deletion and custom-viewer handlers;
- the labels, `topContent` and the render.

The page SHALL keep its named `ConversationPage` export and its `Props`.

A spec that names a member of `ConversationPage`, such as `loadConversation`, the mark-viewed effect or the overlay hand-off, refers to that member in the hook this table assigns it to. The behavior it describes still belongs to `ConversationPage`.

The hooks SHALL take the page-owned state through a `Params` object: setters, `conversationRef`, and data-source and context callbacks. They SHALL NOT create a new React context. They SHALL NOT change the `ConversationDataSource` contract (`apps/chat/src/context/ConversationDataSourceContext.tsx`) or any lib.

The split SHALL NOT change any of these:

- props, the DOM, i18n keys, notifications or navigation;
- request counts or abort behavior;
- effect timing, except where "One loaded check gates the route-owned effects" changes it;
- memo behavior.

It introduces no endpoint, cache, feature gate, telemetry, user-visible string or direction-dependent UI. RTL impact: none. Accessibility impact: none.

#### Scenario: The page keeps a single effect

- **WHEN** `apps/chat/src/pages/Conversation/Conversation.tsx` is read
- **THEN** it contains exactly one `useEffect`, the `currentConversationIdRef` sync, and imports nothing from `apps/chat/src/server-api/chat-stream.api.ts`

### Requirement: One loaded check gates the route-owned effects

`ConversationPage` SHALL derive `isOpenConversationLoaded` once, as `!isFetching && !!conversation && loadedConversationId === conversationId`, and pass it to `useMarkOpenChatViewed`, `useConversationDisplayNameWatch` and `useOverlayConversationLoadedNotice`. `isFetching` alone does not identify the route's conversation: the first commit after a route switch still holds the previous conversation with `isFetching` false. These hooks SHALL NOT take `isFetching` or `loadedConversationId` and SHALL NOT re-derive the check. The page's own loading state reads the same check: for a route id it shows its loading skeleton while `isOpenConversationLoaded` is false (`conversation-routing` "Opening a conversation shows a skeleton of its messages"), so the previous conversation is not rendered under the new route.

- `useMarkOpenChatViewed` marks the chat viewed only while `isOpenConversationLoaded` is true.
- `useConversationDisplayNameWatch` stops the running watch while `isOpenConversationLoaded` is false, and starts `watchTitle` only with the id and name of the conversation loaded for the route.
- `useOverlayConversationLoadedNotice` calls `notifyConversationLoaded` for an id only once `isOpenConversationLoaded` is true for it, so `SELECTED_CONVERSATION_LOADED` fires when that conversation finishes loading, as `chat-overlay-app-mode` requires.

#### Scenario: A route switch does not report the next conversation loaded early

- **WHEN** the overlay page switches from a loaded conversation A to a conversation B that is not cached, and B's request is still pending
- **THEN** `notifyConversationLoaded` is not called for B until B's load settles, and is called once after it does

#### Scenario: A route switch never watches the next id with the previous name

- **WHEN** the page switches from conversation A, which awaits its LLM name, to conversation B, and B's request is still pending
- **THEN** A's watch is stopped, `watchTitle` is not called for B with A's name, and once B loads `watchTitle` is called with B's id and name

### Requirement: Effect order and dependency semantics survive the split

Each extracted hook SHALL be called at the position of the first effect it owns. Inside each hook, the effects SHALL stay in their original relative order, with the same dependency arrays, except that a page-owned `useState` setter or `conversationRef` a hook now receives as a param joins the array where the hook reads it. Those values are stable, so adding them changes no re-run. Specifically:

- `useConversationLoader` SHALL run the `loadConversationRef` sync effect before the load-on-`conversationId` effect, and that effect before the prefetched-state clear. The load effect SHALL still depend only on `conversationId`. It reads `loadConversation` through the ref, so a new `startStream` identity after a client-channel reconnect does not re-fetch the conversation.
- `useCustomFieldsToolSync` SHALL keep its `toolIdsRef` sync effect before the load effect in the commit. The load-time restore step SHALL write `restoredToolConfigIdRef` and `appliedCustomFieldsKeyRef` exactly as `loadConversation` does today. The `custom_fields` effect SHALL still wait until `restoredToolConfigIdRef` equals the open `conversationId`.
- `useMarkOpenChatViewed` SHALL be called after `useConversationStream`. Its effect SHALL keep the dependencies `conversationId`, `isOpenChatLoaded`, `isOpenChatUnread`, `isStreaming`, the recovery-failed flag and `markViewed`.
- `useSourcesSidebarConversationSync` SHALL keep the cleanup effect's dependencies limited to the three stable sidebar callbacks, so that a message mutation never closes the sidebar.
- `useOverlayConversationLoadedNotice` SHALL be called before `usePendingComposerInput`. Both SHALL be called before `useActiveConversationBridge`, which takes `handleSetPendingInputContent`.

These memoization constraints SHALL hold:

- `handleSetPendingInputContent` and `handleInsertText` SHALL remain `useCallback`s with empty dependency arrays.
- The load-time restore step returned by `useCustomFieldsToolSync` SHALL depend only on `restoreToolConfiguration`.
- `loadConversation` SHALL keep its current dependency list, plus the stable page setters (`setConversation`, `setIsFetching`, `setLoadedConversationId`) and `conversationRef` it now receives as params. The restore step replaces `restoreToolConfiguration` in that list.

#### Scenario: A client-channel reconnect does not reload the conversation

- **WHEN** the `channelId` changes after the conversation has loaded
- **THEN** `getConversation` is not called again and the page does not show its loading skeleton, as the existing client-channel demand case asserts

#### Scenario: A custom_fields value from the loaded conversation is applied once

- **WHEN** a conversation loads whose last assistant message turned a tool off through `custom_fields.configuration`, and the user then re-arms the toggle while the same value streams again
- **THEN** the toggle is off on load and keeps the user's re-armed state, as the existing `custom_fields` cases assert

#### Scenario: Superseded loads are still ignored

- **WHEN** the user opens another conversation while the first one is loading
- **THEN** the first request is aborted, and its late response or failure neither shows a notification nor navigates

### Requirement: Lint suppressions are carried or removed explicitly

The only `eslint-disable-next-line react-hooks/exhaustive-deps` in `apps/chat/src/pages/Conversation/Conversation.tsx` is on the load-on-`conversationId` effect, which omits `prefetchedConversation`. It SHALL move into `useConversationLoader` with its justification comment, and the effect SHALL keep `[conversationId]` as its only dependency. The split SHALL NOT add any new `react-hooks/exhaustive-deps` suppression.

#### Scenario: Suppression count does not grow

- **WHEN** `apps/chat/src/pages/Conversation/Conversation.tsx` and the seven hooks in the ownership table are read
- **THEN** together they contain at most one `react-hooks/exhaustive-deps` suppression

