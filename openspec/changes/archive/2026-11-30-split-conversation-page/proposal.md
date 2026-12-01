## Why

`apps/chat/src/pages/Conversation/Conversation.tsx` has 1139 lines, and its single component `ConversationPage` runs from line 87 to the end of the file. It holds 14 `useEffect`s. They are item F12 of the 2026-11 refactoring audit (P1).

The effects belong to seven unrelated concerns:

- the sources-sidebar sync;
- the `form_schema` tool sync;
- the read state;
- the LLM title watch;
- conversation loading;
- the overlay load notice;
- the overlay input hand-off.

They also depend on order:

- `loadConversationRef` must be refreshed before the load effect reads it.
- The tool-restore refs that `loadConversation` writes are read by the `form_schema` effect.
- The read-state effect waits on `loadedConversationId`, which the loader sets.

Comments are the only thing that holds these constraints. A fix in one concern means reading past all the others. The audit says: "the effects are order-sensitive — one effect group per slice".

## What Changes

Each effect group moves into a focused hook in `apps/chat/src/hooks/conversation/`. There is one hook per file, each with JSDoc, modelled on `apps/chat/src/hooks/conversation/useActiveConversationBridge.ts:25`: a `Params` interface, and state setters plus `conversationRef` passed in. Code moves verbatim, with the same callbacks, dependency arrays and comments. Each hook is called where its first effect used to be, so effects keep their commit order.

| New hook | Effects it takes (current order) | Also owns |
| --- | --- | --- |
| `useSourcesSidebarConversationSync` | #4 messages/model sync, #6 unmount cleanup | — |
| `useFormSchemaToolSync` | #3 `toolIdsRef` sync, #5 `form_schema` apply | `restoredToolConfigIdRef`, `appliedFormSchemaKeyRef`, the load-time restore step it returns to the loader |
| `useMarkOpenChatViewed` | #7 mark viewed | `isOpenChatUnread`, `isOpenChatLoaded`, `isRecoveryFailed` |
| `useConversationDisplayNameWatch` | #8 unmount cleanup, #9 title watch | `displayNameWatchCleanupRef`, `displayNameWatchKeyRef` |
| `useConversationLoader` | #2 `viewerLookupRef` sync, #10 `loadConversationRef` sync, #11 load on id change, #12 clear the prefetched router state | `loadConversation`, `autoStartedPathsRef`, `notificationShownForRef`, `clearedPrefetchIdRef`, the `CompletionMode` import from `server-api/chat-stream.api` |
| `useOverlayConversationLoadedNotice` | #13 `notifyConversationLoaded` | `notifiedLoadedConversationIdRef` |
| `usePendingComposerInput` | #14 spend the overlay content | `pendingInputContent`, `pendingInputInsertion`, `handleSetPendingInputContent`, `handleInsertText` |

`ConversationPage` keeps the following:

- the conversation, fetching and loaded-id state, and the render-phase reset on a route change;
- effect #1, the `currentConversationIdRef` sync, which the duplicate handler reads after an `await`;
- the duplicate, persistence, rating and custom-viewer handlers;
- the labels and the render.

It drops to about 800 lines and one `useEffect`.

The page also stops importing `server-api/chat-stream.api`, because `CompletionMode` moves with the loader. It still imports `filesApi` and `rateApi` from `server-api/api-client` to inject them into `useConversationHandlers`. Moving that wiring is item F17 (`server-api-container-hooks`), which sets the container-hook convention for every view, so it is deferred to F17.

There is one `eslint-disable-next-line react-hooks/exhaustive-deps`, on the load effect. It moves into `useConversationLoader` unchanged, together with its justification. The design (D5) explains why it is kept rather than replaced.

No behavior changes. Props, the default export, the DOM, i18n keys, notifications, navigation, API calls, effect timing and memo behavior all stay the same.

### Non-goals

- Changing `ConversationPage`'s props, the `ConversationDataSource` contract or any lib (`@epam/ai-dial-chat-hooks`, `useConversationStream`, `useConversationHandlers`).
- Splitting the JSX or the duplicate, rating and custom-viewer handlers. They hold no effects.
- Moving `filesApi`/`rateApi` injection out of the page (F17).
- Splitting `Conversation.spec.tsx` (F15).

### Acceptance criteria

- `Conversation.tsx` is under 850 lines and contains exactly one `useEffect` (#1). Each new hook is under 250 lines and has a JSDoc summary that explains why it exists. The actual numbers are recorded.
- Before any extraction, characterization cases are added for the effects no test pins today: #4 (sidebar sync), the `setMessages([])` part of #6, #8/#9 (title watch), #12 (prefetch clear) and #13 (overlay notice). After that, `Conversation.spec.tsx` and `ConversationReloadConflict.spec.tsx` pass after every slice without edits, and their `it` counts stay at the post-characterization baseline.
- Each new hook has its own co-located `apps/chat/src/hooks/conversation/tests/<hook>.spec.ts(x)`.
- `npm exec nx test @epam/chat`, `npm exec nx lint @epam/chat`, `npm run validate:specs` and `npm run validate:docs` pass, and `npm run verify:full` passes once at the end.

### Alternatives considered

1. **Leave the page as it is and document the order in comments** (conservative baseline). No delivery risk, but the 14-effect component stays the most-edited P1 file, and its order constraints stay implicit.
2. **One hook per effect** (14 hooks). Rejected. #4/#6, #8/#9 and #10/#11/#12 share refs and can only be read together. Splitting them would pass refs between hooks and blur ownership.
3. **One hook per concern, called at the old position** (chosen). The ownership is named, each slice moves one contiguous group, and order is preserved by construction (design D2).
4. **A `useConversationPageController` that returns everything.** Rejected. It hides the coupling instead of naming it, as in `split-conversation-view`.

### Rollback

The change is internal to `apps/chat` and not breaking. Each slice is its own commit, so `git revert` of a slice restores that group, with no data, API, lib or host change.

### Open questions

- Should `filesApi`/`rateApi` injection move here into a `useConversationPageHandlers` wrapper, or wait for F17 as proposed?
- Should the remaining `exhaustive-deps` suppression be replaced with a `prefetchedConversationRef` (design D5) in a follow-up?

## Capabilities

### New Capabilities

- `conversation-page-decomposition`: which hook owns each effect group of `ConversationPage`, the ordering constraints the split preserves, and how other specs' references to page members (`loadConversation`, the mark-viewed effect, the overlay hand-off) map to the new owners.

### Modified Capabilities

None. The specs that cite `apps/chat/src/pages/Conversation/Conversation.tsx` say what `ConversationPage` does:

- `conversation-deployment-selection` (`loadConversation`);
- `generation-resume-on-refresh` (`ConversationPage.loadConversation`);
- `regular-conversation-read-state`;
- `project-conversation-read-state`;
- `conversation-draft-persistence` (overlay hand-off);
- `custom-viewers`;
- `conversation-start-timestamp`;
- `client-channel-demand-lifecycle`.

That behavior does not change. The ownership table in the new capability resolves the member names.

## Impact

- **Code:** `apps/chat/src/pages/Conversation/Conversation.tsx` is edited. Seven hooks are added in `apps/chat/src/hooks/conversation/`, each with a spec in `apps/chat/src/hooks/conversation/tests/`.
- **Tests:** characterization cases are added to `apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx` first (slice 0). They stay unedited after that. The module mocks (`server-api/api-client`, `server-api/conversations.api`, the contexts, `useActiveConversationBridge`) still apply, because the specifiers resolve to the same modules.
- **Bundle:** none. The new hooks are imported only by the already-lazy `ConversationPage` chunk (`.claude/rules/bundle-performance.md`).
- **Docs:** none. No `docs/` file cites the page's internals.
- **Unaffected:** libs, the backend, i18n (no new strings), RTL and a11y (DOM unchanged), feature gating and telemetry.
