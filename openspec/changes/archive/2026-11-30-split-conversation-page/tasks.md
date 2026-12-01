Slicing strategy: **risk-first, one effect group per slice.**

- Slice 1 adds characterization tests before any code moves.
- The independent leaf groups go next: #13, #14, #4/#6, #8/#9 and #7.
- Then the `form_schema` group (#3/#5). It produces the restore callback the loader needs.
- The order-critical loader group (#2, #10, #11 and #12) goes last.

Each slice is one commit. Each hook is called at the position design D2 fixes. After slice 1, `apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx` and `apps/chat/src/pages/Conversation/tests/ConversationReloadConflict.spec.tsx` are not edited again.

The effect numbers (#1–#14) refer to the design's effect inventory.

Read `apps/chat/AGENTS.md` and `.claude/rules/apps.md` before starting. New hooks follow `apps/chat/src/hooks/conversation/useActiveConversationBridge.ts`:

- a `Params` interface;
- JSDoc that explains why the hook exists;
- `const` arrow syntax;
- relative imports without extensions.

Verification follows the `lean-verification` skill:

- Run `npm run test:file -- <paths>` during the loop.
- Run `npm run verify:changed` once per completed slice. It covers the Nx `test` and `lint` targets for `@epam/chat`. The direct form is `npm exec nx run-many -t test lint -p @epam/chat`.
- Run `npm run verify:full` once at the end.

Page specs, referred to below as PAGE_SPECS: `apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx apps/chat/src/pages/Conversation/tests/ConversationReloadConflict.spec.tsx`

## 1. Baseline and characterization (no production code)

- [x] 1.1 Record the baseline:
  - the line count of `apps/chat/src/pages/Conversation/Conversation.tsx` (1139);
  - its `useEffect` count (14);
  - its `eslint-disable` count (1, on the load effect);
  - the `it` counts of PAGE_SPECS (45 and 2).
- [x] 1.2 Add characterization cases to `apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx` for the effects no case pins. Assert observable calls only, never render counts. Add each case to the closest existing `describe`, or a new `describe('ConversationPage — …')`:
  - #4: after load, the sources sidebar receives the conversation's messages and model id (`setMessages`, `setConversationModelId`).
  - #6: on unmount, besides the close the existing case checks, `setMessages([])` and `setConversationModelId(undefined)` are called.
  - #8/#9: `watchForDisplayNameUpdate` starts for a conversation awaiting its LLM name. Its callback applies the title to the rendered conversation. It is not restarted for the same message count, and its cleanup runs on unmount.
  - #12: a page mounted with `state.conversation` replaces the history entry with `state: null` exactly once.
  - #13: `overlay.notifyConversationLoaded` is called once per loaded conversation id and not again on re-render.
- [x] 1.3 Record the new `it` counts. This is the frozen baseline that every later slice must match. Recorded: `Conversation.spec.tsx` 51 (45 + 6), `ConversationReloadConflict.spec.tsx` 2.
- Verification: `npm run test:file -- PAGE_SPECS`. All cases pass against the unchanged page.

## 2. Overlay load notice (#13)

- [x] 2.1 Create `apps/chat/src/hooks/conversation/useOverlayConversationLoadedNotice.ts`, which owns `notifiedLoadedConversationIdRef` and effect #13 verbatim. Params: `overlay` (the page's existing `useOptionalOverlay()` value), `isFetching`, `conversation`, `conversationId`. Call it at #13's position.
- [x] 2.2 Add `apps/chat/src/hooks/conversation/tests/useOverlayConversationLoadedNotice.spec.ts`. Cover these cases: no overlay is a no-op; it notifies once per id; it waits while fetching; a new id notifies again.
- Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/useOverlayConversationLoadedNotice.spec.ts PAGE_SPECS`, then `npm run verify:changed`.

## 3. Pending composer input (#14)

- [x] 3.1 Create `apps/chat/src/hooks/conversation/usePendingComposerInput.ts`. It owns:
  - the `pendingInputContent` and `pendingInputInsertion` state;
  - `handleSetPendingInputContent` and `handleInsertText` (`useCallback`, `[]`);
  - effect #14.

  Its param is `isConversationViewShown`. Call it at #14's position, after #13 and before `useActiveConversationBridge`. Keep the #8754 comment.
- [x] 3.2 Add `apps/chat/src/hooks/conversation/tests/usePendingComposerInput.spec.ts`. Cover these cases: the revision increments; content stays pending until the view is shown, then is spent; insertion does not affect content; both handlers are stable.
- Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/usePendingComposerInput.spec.ts PAGE_SPECS`, then `npm run verify:changed`.

## 4. Sources sidebar sync (#4, #6)

- [x] 4.1 Create `apps/chat/src/hooks/conversation/useSourcesSidebarConversationSync.ts`. It reads `useSourcesSidebar` and owns #4 and #6 in that order. Move the #8840 comment unchanged, and keep #6's dependencies limited to the three stable callbacks. Param: `conversation`. Call it at #4's position. The page stops reading `useSourcesSidebar`.
- [x] 4.2 Add `apps/chat/src/hooks/conversation/tests/useSourcesSidebarConversationSync.spec.ts`. Cover these cases: it publishes messages and the model id (`assistantModelId` before `model.id`); a message change does not close the sidebar; unmount closes and clears.
- Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/useSourcesSidebarConversationSync.spec.ts PAGE_SPECS`, then `npm run verify:changed`.

## 5. Display-name watch (#8, #9)

- [x] 5.1 Create `apps/chat/src/hooks/conversation/useConversationDisplayNameWatch.ts`. It owns `displayNameWatchCleanupRef`, `displayNameWatchKeyRef`, and #8 then #9 verbatim, including the derived `messageCount` and `conversationName`. Params: `conversationId`, `conversation`, `watchForDisplayNameUpdate`, `setConversation`, `conversationRef`. Call it at #8's position.
- [x] 5.2 Add `apps/chat/src/hooks/conversation/tests/useConversationDisplayNameWatch.spec.ts`. Cover these cases:
  - no watch when `shouldWatchForDisplayNameUpdate` is false;
  - one watch per id and message count;
  - the title callback updates state and the ref;
  - the previous watch is cleaned up on a key change and on unmount.
- Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/useConversationDisplayNameWatch.spec.ts PAGE_SPECS`, then `npm run verify:changed`.

## 6. Mark open chat viewed (#7)

- [x] 6.1 Create `apps/chat/src/hooks/conversation/useMarkOpenChatViewed.ts`. It owns `isOpenChatUnread`, `isOpenChatLoaded`, `isRecoveryFailed` and #7 with the same dependencies. Move both explanatory comments unchanged. Params:
  - `conversationId`, `conversations`, `shouldMarkOpenChatViewed`;
  - `isFetching`, `conversation`, `loadedConversationId`;
  - `isStreaming`, `hasConversationReloadError`, `markConversationViewed`.

  Call it right after `startStream`, which follows `useConversationStream`.
- [x] 6.2 Add `apps/chat/src/hooks/conversation/tests/useMarkOpenChatViewed.spec.ts`. Cover these cases:
  - it marks when the chat is loaded, unread and idle;
  - it does not mark while streaming, after a failed recovery, for a scheduled run, or before `loadedConversationId` matches;
  - `shouldMarkOpenChatViewed` forces the mark.
- Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/useMarkOpenChatViewed.spec.ts PAGE_SPECS`, then `npm run verify:changed`.

## 7. Form-schema tool sync (#3, #5)

- [x] 7.1 Create `apps/chat/src/hooks/conversation/useFormSchemaToolSync.ts`. It owns:
  - `toolIdsRef` with #3;
  - `restoredToolConfigIdRef` and `appliedFormSchemaKeyRef`;
  - #5 verbatim;
  - `restoreToolsForLoadedConversation(id, messages)`, a `useCallback` on `[restoreToolConfiguration]` that holds the restore block moved verbatim out of `loadConversation` (design D4).

  Params: `conversationId`, `conversation`, `toolIds`, `restoreToolConfiguration`. Call it at #5's position. `toolIds` stays computed in the page.
- [x] 7.2 In `loadConversation` (still in the page), replace the inline restore block with `restoreToolsForLoadedConversation(id, result.messages)` at the same point, after the viewer early return. In its dependency list, replace `restoreToolConfiguration` with the new callback.
- [x] 7.3 Add `apps/chat/src/hooks/conversation/tests/useFormSchemaToolSync.spec.ts`. Cover these cases:
  - the restore runs once per id;
  - #5 waits for the restore of the current id;
  - the same key is not re-applied;
  - a new key is applied;
  - tool ids that arrive late apply the pending value.
- Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/useFormSchemaToolSync.spec.ts PAGE_SPECS`, then `npm run verify:changed`. The `form_schema` cases must pass unedited.

## 8. Conversation loader (#2, #10, #11, #12)

Depends on slice 7.

- [x] 8.1 Create `apps/chat/src/hooks/conversation/useConversationLoader.ts`. In this order, it owns:
  - `viewerLookupRef` with #2;
  - `autoStartedPathsRef` and `notificationShownForRef`;
  - `loadConversation` with its dependency list verbatim (after 7.2), plus the stable page setters and `conversationRef` it now receives as params;
  - `loadConversationRef` with #10 (no deps);
  - #11 with its `eslint-disable-next-line react-hooks/exhaustive-deps` and justification comment, unchanged (design D5);
  - `clearedPrefetchIdRef` with #12.

  Move the `CompletionMode` import from `apps/chat/src/server-api/chat-stream.api.ts` into this hook. Take the `Params` listed in design D3. Call the hook at `loadConversation`'s position, after `useConversationDisplayNameWatch` and before `useConversationHandlers`.
- [x] 8.2 Confirm that the page no longer imports `server-api/chat-stream.api`, and that it contains exactly one `useEffect` (#1) and no `eslint-disable`.
- [x] 8.3 Add `apps/chat/src/hooks/conversation/tests/useConversationLoader.spec.ts`. Cover these cases:
  - the load runs only on a `conversationId` change, not when `startStream` identity changes;
  - a superseded load is aborted and ignored;
  - the not-found error removes the row and navigates to the exit route;
  - the auto-start happens once per path with `{ resumeOnConflict: true }`;
  - a viewer conversation never auto-starts;
  - the prefetched state is cleared once per id;
  - no id clears fetching.
- Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/useConversationLoader.spec.ts PAGE_SPECS`, then `npm run verify:changed`. The client-channel, mid-load, not-found and reload-conflict cases must pass unedited.

## 9. Close

- [x] 9.1 Record the final numbers against the targets:
  - the page line count (target under 850) and `useEffect` count (target 1);
  - each new hook's line count (target under 250) and JSDoc;
  - the suppression count across the page and hooks (target at most 1).
- [x] 9.2 Confirm that PAGE_SPECS are unedited since slice 1 (`git diff <slice-1-sha> -- apps/chat/src/pages/Conversation/tests`) and that their `it` counts match 1.3.
- [x] 9.3 Check the hook call order in `ConversationPage` against the list in design D2.
- [x] 9.4 Type-check through `tsc -p apps/chat/tsconfig.app.json --noEmit`, because `@epam/chat:typecheck` is a no-op. Report only errors in touched files.
- [x] 9.5 Run `npm run validate:specs` and `npm run validate:docs`. No doc cites the page's internals, so no doc edit is expected. Confirm with the `dial-docs` skill.
- [ ] 9.6 Run `npm run verify:full` once. Not run: replaced by the checks listed under 9.6 in the close-out record.

## 10. Follow-ups (out of scope; record, do not implement)

- [x] 10.1 F17 (`server-api-container-hooks`): move the `filesApi`/`rateApi` injection for `useConversationHandlers` out of the page (design D6).
- [x] 10.2 Replace #11's `exhaustive-deps` suppression with a `prefetchedConversation` ref synced in #10 (design D5).
- [x] 10.3 F15: split `apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx` along the new hook boundaries.

## Close-out record (2026-11-30)

- `Conversation.tsx`: 1139 → 750 lines, 14 → 1 `useEffect`, 1 → 0 `eslint-disable`; no `server-api/chat-stream.api` import.
- New hooks: `useOverlayConversationLoadedNotice` 33, `useSourcesSidebarConversationSync` 55, `useFormSchemaToolSync` 72, `useMarkOpenChatViewed` 86, `usePendingComposerInput` 88, `useConversationDisplayNameWatch` 94, `useConversationLoader` **332** (over the 250 target: `loadConversation` alone is ~150 lines moved verbatim, plus the 24-field `Params`). One `exhaustive-deps` suppression in total, on the load effect.
- PAGE_SPECS unedited since the slice-1 commit; `it` counts 51 and 2.
- Hook call order matches D2.
- 9.4: no type error in a touched file (`tsc` on `tsconfig.app.json` and `tsconfig.spec.json`).
- 9.6: the work ran in a git worktree, where Nx is unreliable, so `verify:full` was replaced by the full `apps/chat` suite run with `vitest run` (325 files, 4779 tests passed) and `eslint src` with the app config (0 errors, no warning in a touched file), plus `validate:specs` and `validate:docs`. Run `npm run verify:full` in CI or the main checkout before merge.
- Follow-ups 10.1–10.3 are recorded in the local refactoring plan under F17, F15 and a new F12 follow-up.
