## Context

`ConversationPage` (`apps/chat/src/pages/Conversation/Conversation.tsx`, 1139 lines) is the route component for `/conversations/*` and for project chats. It already delegates streaming (`useConversationStream`) and message actions (`useConversationHandlers`) to `@epam/ai-dial-chat-hooks`, and the overlay bridge, visualizer send, audio and deployment-change effects to app hooks. What is left inline is 14 `useEffect`s and the refs they share.

### Effect inventory (declaration order today)

| # | Effect | Deps | Reads | Writes | Order notes |
| --- | --- | --- | --- | --- | --- |
| 1 | `currentConversationIdRef` sync | `[conversationId]` | `conversationId` | ref | Read after an `await` in `handleDuplicateConversation`. No effect reads it. |
| 2 | `viewerLookupRef` sync | `[deployments, schemas]` | catalog | ref | Read only by `loadConversation` (called from #11). Must run before #11 in a commit. |
| 3 | `toolIdsRef` sync | `[toolIds]` | `toolIds` | ref | Read only by `loadConversation`. Must run before #11. |
| 4 | Sources sidebar sync | messages, model ids, two setters | `conversation` | `SourcesSidebarContext` | None. |
| 5 | `form_schema` tool sync | `[conversation, conversationId, restoreToolConfiguration, toolIds]` | `restoredToolConfigIdRef`, `appliedFormSchemaKeyRef` | the same refs, `restoreToolConfiguration` | Gated on `restoredToolConfigIdRef === conversationId`, which `loadConversation` sets. |
| 6 | Sources sidebar unmount cleanup | three stable callbacks | — | sidebar close, clear | Setup is a no-op. Only the destroy matters. |
| 7 | Mark open chat viewed | id, loaded, unread, streaming, recovery-failed, `markViewed` | `loadedConversationId`, `isStreaming`, list rows | `listSync.markViewed` | Must follow `useConversationStream`, which supplies `isStreaming`. The loader's `setLoadedConversationId` gates it. |
| 8 | Display-name watch unmount cleanup | `[]` | cleanup ref | calls cleanup | Destroy only. |
| 9 | Display-name watch | conversation, id, name, count, `watchTitle` | key and cleanup refs | `setConversation`, `conversationRef` | Pairs with #8. |
| 10 | `loadConversationRef` sync | none (every commit) | `loadConversation` | ref | Must run before #11 in the same commit. |
| 11 | Load on `conversationId` | `[conversationId]` + **suppression** | `loadConversationRef`, `prefetchedConversation` | fetching, conversation, loaded id, sidebar via #4 | Aborts on change or unmount. |
| 12 | Clear prefetched router state | id, prefetched, `navigate`, `pathname`, `search` | `clearedPrefetchIdRef` | `navigate(…, { replace, state: null })` | Runs after #11 in the mount commit. #11 has already captured `prefetchedConversation` from the same render, so the clear cannot starve the load. |
| 13 | Overlay `notifyConversationLoaded` | overlay, fetching, conversation, id | `notifiedLoadedConversationIdRef` | overlay message | Independent. |
| 14 | Spend the overlay input content | view shown, `isPending` | `pendingInputContent` | `setPendingInputContent` | Independent. Must stay after the `isConversationViewShown` inputs (`useCustomViewer`). |

### Existing coverage

`Conversation.spec.tsx` has 45 cases and `ConversationReloadConflict.spec.tsx` has 2. These effects are already covered:

- #5 (form_schema cases);
- #6 sidebar close (but not `setMessages([])`);
- #7 (two read-state blocks);
- #10/#11 (mid-load, client-channel, not-found, reload-conflict);
- #14 (overlay input content).

No case asserts these:

- #4 (`setMessages` and `setConversationModelId` with the loaded conversation);
- #8/#9 (`watchForDisplayNameUpdate` is stubbed and never asserted);
- #12 (the replace navigation that clears state);
- #13 (`notifyConversationLoaded`).

#1, #2 and #3 are ref syncs, observable only through #11 and the duplicate handler, which are covered.

### `server-api` imports

The page imports `filesApi` and `rateApi` from `apps/chat/src/server-api/api-client.ts`, only to inject them into `useConversationHandlers`. It imports `CompletionMode` from `apps/chat/src/server-api/chat-stream.api.ts`, used only in `loadConversation`'s auto-start. It also imports `ConversationErrorCode` and the `ConversationResponseDto` type straight from `@epam/ai-dial-chat-api-client`, which the boundary rules allow for `apps/chat`.

### Lint suppressions

There is one suppression, `// eslint-disable-next-line react-hooks/exhaustive-deps`, on #11. It omits `prefetchedConversation`. There is also a plain comment on `handleConversationChange` ("conversationRef is a stable ref — intentionally omitted"). That one is not a suppression, because the rule does not require refs.

## Goals / Non-Goals

**Goals:**

- One hook per effect concern, named after what it owns, with the page calling them in today's effect order.
- One effect group per slice, each guarded by characterization tests that exist before the move.
- An explicit decision for the one `exhaustive-deps` suppression and for each `server-api` import.

**Non-Goals:**

- Behavior changes or bug fixes found on the way. They are recorded as follow-ups.
- Lib changes, `ConversationDataSource` contract changes and new contexts.
- Moving `filesApi`/`rateApi` injection (F17), splitting the page spec (F15) and extracting the JSX or non-effect handlers.

## Decisions

### D1 — Seven concern hooks; effect #1 stays

| Hook (`apps/chat/src/hooks/conversation/…`) | Effects | Returns |
| --- | --- | --- |
| `useSourcesSidebarConversationSync.ts` | #4, #6 | `void` |
| `useFormSchemaToolSync.ts` | #3, #5 | `restoreToolsForLoadedConversation(id, messages)` |
| `useMarkOpenChatViewed.ts` | #7 | `void` |
| `useConversationDisplayNameWatch.ts` | #8, #9 | `void` |
| `useConversationLoader.ts` | #2, #10, #11, #12 | `void` (the page needs nothing back; the state setters are passed in) |
| `useOverlayConversationLoadedNotice.ts` | #13 | `void` |
| `usePendingComposerInput.ts` | #14 | `{ pendingInputContent, pendingInputInsertion, handleSetPendingInputContent, handleInsertText }` |

#1 stays in the page next to `handleDuplicateConversation`, its only reader. Moving one ref sync out would need a generic `useLatestRef`, which no module in the repo has today. Adding one only for this would be a new pattern for a three-line effect.

The model is `apps/chat/src/hooks/conversation/useActiveConversationBridge.ts`: a `Params` interface, JSDoc on why, and page-owned state (`setConversation`, `conversationRef`) passed in. A hook reads a context itself only where the page reads that context for nothing else:

- `useSourcesSidebarConversationSync` reads `useSourcesSidebar`.
- `useOverlayConversationLoadedNotice` takes `overlay` as a param, because the page already reads `useOptionalOverlay` for `useConversationStream`.

Anything the page also uses (`useConversationDataSource`, `useNotification`, `useTranslation`, `useNavigate`, `useLocation`) is passed in. That keeps a single read per render.

Alternative: the hooks read every context themselves. Rejected. It duplicates `useConversationDataSource()` calls and hides which page value a hook depends on.

### D2 — Order: contiguous blocks, called at the old position

React runs passive effects in hook-call order within a component, and a custom hook's effects run where the hook is called. So a hook called at the position of its first effect, with its effects in the original order, reproduces the commit order. Three effects move. Each move is safe because nothing in between reads what they write:

- **#3 moves later**, from after `useToolsMenu` to #5's position. Only `loadConversation` reads `toolIdsRef`, and only from #11, which still runs later.
- **#2 moves later**, from after `useDeployments` to the loader's position. The argument is the same: only #11 reads it.
- **#6 moves earlier**, from after #5 to right after #4. Its setup is empty. React runs every passive destroy of a commit before any create, and #5 has no destroy, so the unmount and dependency-change sequences do not change.

The hook call order in the page becomes:

```text
useToolsMenu → … → useCustomViewer → useSourcesSidebarConversationSync (#4,#6)
→ useFormSchemaToolSync (#3,#5) → useDeploymentChangeEffect → useConversationStream
→ startStream → useMarkOpenChatViewed (#7) → useConversationDisplayNameWatch (#8,#9)
→ useConversationLoader (#2,#10,#11,#12) → useConversationHandlers
→ useOverlayConversationLoadedNotice (#13) → usePendingComposerInput (#14)
→ useVisualizerMessageSendHandler → useActiveConversationBridge
```

`usePendingComposerInput` owns two `useState`s that are declared before `useAudioTranscription` today. Moving a `useState` call site is not observable as long as the order is the same on every render. React tracks state by call order, not by position in the source.

### D3 — The loader keeps its ref indirection

`loadConversation` keeps its full dependency list. `startStream` changes identity on every client-channel connect and disconnect, and #10 and #11 keep the load effect keyed only on `conversationId`. The hook takes these in a single `Params` object:

- the data-source members (`getConversation`, `getExitRoute`, `notFoundMessageKey`, `listSync.updateTitle`, `listSync.remove`);
- `restoreSelectedItemId`, `deployments` and `schemas` (for #2);
- the stream members (`startStream`, `resumeIfAwaitingGeneration`, `restoreBufferedGeneration`, `getGeneration`);
- `restoreToolsForLoadedConversation`;
- the page setters (`setConversation`, `setIsFetching`, `setLoadedConversationId`) and `conversationRef`;
- `prefetchedConversation`, `pathname`, `search`, `navigate`, `showErrorNotification` and `t`.

That is a wide interface. The width is the real coupling, and it is now named. Narrowing it is a lib-contract change and stays out of scope.

### D4 — The tool-restore step crosses a hook boundary through a callback

Today `loadConversation` writes `restoredToolConfigIdRef` and `appliedFormSchemaKeyRef` inline. `useFormSchemaToolSync` owns those refs and returns `restoreToolsForLoadedConversation(id, messages)`, a `useCallback` on `[restoreToolConfiguration]` that holds the moved lines verbatim:

- the `!== id` guard;
- `restoreToolConfiguration(getLatestToolConfiguration(…))`;
- the key reset through `toolIdsRef`.

The loader calls it at the same point, after the viewer early return. Its identity changes exactly when `restoreToolConfiguration` does, so the loader's dependency churn is unchanged.

Alternative: pass the refs into the loader. Rejected. Two hooks would write the same refs.

### D5 — The `exhaustive-deps` suppression moves unchanged

#11 moves into `useConversationLoader` with the suppression and its comment. It still omits `prefetchedConversation`, and its only dependency is still `[conversationId]`.

An equivalent rewrite reads `prefetchedConversation` through a ref synced in #10. That works because #10 runs before #11 in the same commit, so the ref holds the same render's value. It is not taken here: it changes the code being moved, which this change avoids. It goes on the follow-up list.

The `handleConversationChange` comment stays in the page unchanged.

### D6 — `server-api` imports

- `CompletionMode` (`server-api/chat-stream.api`) moves with `loadConversation` into `useConversationLoader`, so the page stops importing that module. This is natural, because the loader is a container hook.
- `filesApi` and `rateApi` (`server-api/api-client`) stay in the page for now. A wrapper hook made only to hide two injected constants would pre-empt F17 (`server-api-container-hooks`), which sets the convention for all views. This is listed as an open question.
- The direct `@epam/ai-dial-chat-api-client` imports (`ConversationErrorCode`, `ConversationResponseDto`) stay. They serve the duplicate handler and persistence, which stay in the page, and `apps/chat` may import the client.

### D7 — Tests

- **Slice 0 adds characterization cases** to `Conversation.spec.tsx` for #4, the `setMessages([])` part of #6, #9, #12 and #13. It goes through the existing mocks: `SourcesSidebarContext`, `react-router`'s `navigate`, the `watchForDisplayNameUpdate` stub and the overlay mock. The two page specs are then frozen for the rest of the change.
- **Each hook gets a co-located spec** in `apps/chat/src/hooks/conversation/tests/`, using `renderHook` with injected `Params`. That covers edge cases that are awkward to reach through the page. Examples: the watch key not restarting on a re-render with the same message count, the prefetch clear running once per id, and the overlay notice firing once per id.
- **Verification follows the `lean-verification` skill.** The loop is `npm run test:file -- <paths>`. Run `npm run verify:changed` once per slice, and `npm run verify:full` once at the end. A full Nx run is `npm exec nx run-many -t test lint -p @epam/chat`. The `@epam/chat` typecheck target is a no-op, so types are checked with `tsc -p apps/chat/tsconfig.app.json --noEmit`.

## Risks / Trade-offs

- **[A moved effect lands at a different position and changes commit order]** → Mitigations:
  - D2 fixes each call site.
  - Every slice's review checks the hook call order against the list in D2.
  - The client-channel, mid-load and `form_schema` cases fail on the known order bugs.
- **[The loader's `Params` misses a dependency, and `loadConversation` goes stale]** → Mitigations:
  - The dependency list moves verbatim. The only additions are the stable page setters and `conversationRef`, which `react-hooks/exhaustive-deps` cannot recognise as stable once they arrive as params. This is also why the title-watch effect lists `setConversation` and `conversationRef`.
  - `react-hooks/exhaustive-deps` lints the `useCallback` inside the hook.
  - The not-found, superseded-load and reload-conflict cases cover the paths.
- **[Characterization cases pin incidental details]** → Assert observable effects only: sidebar setter arguments, the `navigate` call, the overlay call and title application. Do not assert the number of renders.
- **[Concurrent edits to `Conversation.tsx` cause conflicts]** → Small slices, one commit each, rebased often. The audit puts F12 after F18.
- **[Wide hook interfaces]** → Accepted. They name coupling that exists today (D3).

## Migration Plan

This is a pure refactor with no data, API or host change. Each slice is one commit on one branch. A slice is reverted with `git revert <sha>`, which works only in reverse slice order when later slices touched the same lines. The whole change is reverted by reverting the branch's merge.

## Open Questions

- Move `filesApi`/`rateApi` injection here, or keep it for F17 (D6)?
- Replace the #11 suppression with a `prefetchedConversation` ref in a follow-up (D5)?
- Is a generic `useLatestRef` wanted repo-wide? If yes, #1, #2, #3 and #10 could adopt it later. This change does not introduce it.
