## Slicing

**Strategy: contract-first.** The shared types are fixed by the delta specs: `ConversationDraftStore.listIds`/`subscribe`, `ConversationItem.hasDraft`, `ConversationListLabels.draftLabel`. Slices 1-2 (`libs/chat-hooks`) and slice 3 (`libs/conversation-panel`) do not depend on each other and can be done in either order or in parallel. Slice 4 (`apps/chat`) joins them and needs all three. Slice 5 closes the change.

Before touching any file under `libs/*`, re-read `AGENTS.md` "Library isolation" and `.claude/rules/libs.md`. Before touching a `.tsx` file, re-read `.claude/rules/all-tsx.md` and `.claude/rules/rtl.md`. Relative imports are extensionless; multi-line comments use `/* */`.

Nx project names are scoped: `@epam/ai-dial-chat-hooks`, `@epam/ai-dial-conversation-panel` and `@epam/chat`; the commands below use them.

There is no loading-skeleton task: the data is local (`sessionStorage`), not server-loaded. There is no backend, OpenAPI or endpoint task.

## 1. Observable draft stores (`libs/chat-hooks`)

Depends on: nothing.

- [x] 1.1 Add the optional `listIds?(): readonly string[]` and `subscribe?(listener: () => void): () => void` members, with JSDoc, to `ConversationDraftStore` in `libs/chat-hooks/src/conversation/conversation-draft/conversation-draft.ts`.
  **Verification:** `npm exec nx typecheck @epam/ai-dial-chat-hooks` passes, and `apps/chat/src/hooks/conversation/useConversationDraftStore.ts` still type-checks unchanged (`npm exec nx typecheck @epam/chat`).
- [x] 1.2 Implement them in `createWebStorageConversationDraftStore` (`conversation-draft-store.ts`): the module-level registry keyed by `storageKey` (deleted when empty), notification from `write`/`remove`/`clear` when the key set before and after differs (also after an eviction or a rejected write), listener errors swallowed, and the `lastRaw`/`lastIds` snapshot cache with a frozen shared empty array for an absent or throwing `Storage`. Write the failing specs first.
  **Verification:** `npm run test:file -- libs/chat-hooks/src/conversation/conversation-draft/tests/conversation-draft-store.spec.ts` covers each scenario of "Draft stores report which conversations hold a draft": first draft notifies; a text-only rewrite is silent and keeps the array reference; emptying, `remove` and `clear` notify; the cap eviction notifies; two instances over one key see each other; another key is not notified; unsubscribe stops notifications; a throwing listener does not stop a second one or the writer; absent storage returns one stable empty array. Also `npm run test:file -- libs/chat-hooks/src/tests/no-import-time-effects.spec.ts` still passes: the registry is an empty container allocated at import and mutated only by `subscribe`.
- [x] 1.3 Implement the same members in `createMemoryConversationDraftStore` (per-instance listeners, same set-change rule).
  **Verification:** the same spec file gains a memory-store block asserting that notifications and `listIds()` match the web store for the same sequence of writes, and that two memory instances do not notify each other.
- [x] 1.4 Add the source-inspection guard for the new code: no `sessionStorage`/`localStorage` identifier, no storage-key literal and no `apps/*` import under `libs/chat-hooks/src/conversation/conversation-draft/`, `.../useConversationComposerDraft/` and (after slice 2) `.../useConversationDraftIds/`.
  **Verification:** `grep -rn -E "sessionStorage|localStorage|apps/" libs/chat-hooks/src/conversation/conversation-draft libs/chat-hooks/src/conversation/useConversationComposerDraft --include='*.ts' --exclude-dir=tests` prints nothing.
- [x] 1.5 Run the slice check: `npm run verify:changed`.

## 2. Draft marks helpers (`libs/chat-hooks`)

Depends on: 1.

- [x] 2.1 Add `applyConversationDraftMarks(items, draftIds, options)` in `libs/chat-hooks/src/conversation/conversation-draft/conversation-draft-marks.ts` (generic over `{ id: string; hasDraft?: boolean }`, no feature-lib import), with JSDoc on every export. Write the failing spec first.
  **Verification:** `npm run test:file -- libs/chat-hooks/src/conversation/conversation-draft/tests/conversation-draft-marks.spec.ts` covers: a draft id marks only its item and leaves the others as the same objects; ids in different forms meet through `toPanelConversationId`; the active item is exempt and has a stale flag cleared; nothing changed returns the same array; a removed draft clears its mark while other items keep identity; the input is not mutated.
- [x] 2.2 Add `useConversationDraftIds(store)` in `libs/chat-hooks/src/conversation/useConversationDraftIds/useConversationDraftIds.ts` over `useSyncExternalStore`, returning one constant empty array for an `undefined` store or one missing either member, resubscribing when the store changes.
  **Verification:** `npm run test:file -- libs/chat-hooks/src/conversation/useConversationDraftIds/tests/useConversationDraftIds.spec.ts` covers: follows a store that gains a draft (one re-render); ignores text-only changes to an existing draft (no re-render of the host component); returns an empty array and never throws for `undefined` and for a store without the members; unsubscribes on unmount; resubscribes when the store identity changes.
- [x] 2.3 Export both from `libs/chat-hooks/src/entry-points/conversation.ts` and `libs/chat-hooks/src/index.ts`.
  **Verification:** `npm run test:file -- libs/chat-hooks/src/entry-points/tests/entry-points.spec.ts` passes (the barrel and `index.ts` re-export the same set), `npm run test:file -- libs/chat-hooks/src/entry-points/tests/reusable-workflow-exports.spec.ts` still passes, and `npm exec nx typecheck @epam/ai-dial-chat-hooks` compiles an import of each name from `@epam/ai-dial-chat-hooks/conversation` and from the package root.
- [x] 2.4 Document the new store members, `useConversationDraftIds` and `applyConversationDraftMarks` in `libs/chat-hooks/README.md` next to the existing conversation-draft section, with examples that use only existing names and pass the required `toPanelConversationId` option. Do not change dependencies or peers, so no `docs:install-matrix` run is needed.
  **Verification:** `npm run validate:docs` passes.
- [x] 2.5 Run the slice check: `npm run verify:changed`.

## 3. Draft marker on the row (`libs/conversation-panel`)

Depends on: nothing (contract fixed by the delta spec). Independent of slices 1-2.

- [x] 3.1 Add `hasDraft?: boolean` to `ConversationItem` (`libs/conversation-panel/src/models/panel-props.ts`), `draftLabel?: string` to `ConversationListLabels`, `draftLabelClassName?: string` to `ConversationListTypography` and `draftLabel?: string` to `ConversationListColors` (`libs/conversation-panel/src/models/conversation-list.ts`), each with an inline JSDoc that states its default (`'(draft)'`, `'dial-small-text'`, the secondary text token). Add the matching row props to `libs/conversation-panel/src/models/virtual-row.ts`.
  **Verification:** `npm exec nx typecheck @epam/ai-dial-conversation-panel` passes.
- [x] 3.2 Render the marker in `libs/conversation-panel/src/components/ConversationRow/ConversationRow.tsx`: unchanged markup without the flag; with it, the `flex min-w-0 items-baseline gap-1` wrapper holding the existing `Highlight` (`min-w-0`) and a `shrink-0` label span outside the highlight. Add `.draftLabel` reading `--cp-draft-label` with the secondary-text fallback chain to `libs/conversation-panel/src/components/ConversationPanel/ConversationPanel.module.scss`. Write the failing specs first.
  **Verification:** `npm run test:file -- libs/conversation-panel/src/components/ConversationRow/tests/ConversationRow.spec.tsx` covers: the link's accessible name is "Quarterly plan (draft)"; a row without the flag renders the same text and name as before; unread plus draft shows the label, the dot and its hidden "Unread" label; searching a title containing "draft" highlights the title only; a label, class and color override reach the label. `npm run test:file -- libs/conversation-panel/src/components/ConversationRow/tests/ConversationRowIndicator.spec.tsx` covers the `Indicator` variant showing the label after the title.
- [x] 3.3 Thread `draftLabel`, `draftLabelClassName` and the color through every layer that threads `unreadIndicatorLabel`/`unreadItemTitleClassName`/`unreadDot`: `RowRenderer`, `ConversationList` (including where `--cp-unread-dot` is set through `buildCssVars`), `ConversationListSection` and `ConversationPanel`. No layer may leave the child on its English default.
  **Verification:** `npm run test:file -- libs/conversation-panel/src/components/ConversationList/tests/ConversationList.spec.tsx` and `npm run test:file -- libs/conversation-panel/src/components/ConversationPanel/tests/ConversationPanel.spec.tsx` each render a list with one `hasDraft` item and a custom `draftLabel` and find that text in the row; the list spec also asserts the color variable reaches the list root.
- [x] 3.4 Row re-render guarantee: assert that setting `hasDraft` on one item re-renders only that `ConversationRow`. Keep idle rows independent of the virtual-row array by passing `rows` from `RowRenderer` only during an active drag; retain current drop-position data during dragging.
  **Verification:** a case in `libs/conversation-panel/src/components/ConversationList/tests/ConversationList.spec.tsx` counts row renders for rows A, B, C with a stable `getActions`, flips B's flag, and expects only B to re-render.
- [x] 3.5 RTL task (`.claude/rules/rtl.md`): the wrapper uses `gap`, not physical margins; the label has no directional icon; no `ml-*`/`mr-*`/`left-*`/`right-*` was added.
  **Verification:** `grep -n -E "\b(ml|mr|pl|pr|left|right|text-left|text-right)-" libs/conversation-panel/src/components/ConversationRow/ConversationRow.tsx` shows no line added by this change, and a spec renders the row under `dir="rtl"` and finds the title followed by the label in DOM order.
- [x] 3.6 Accessibility task (`.claude/rules/a11y.md`): the label is visible link text, not `aria-hidden`, with no added role or live region; its color default meets 4.5:1 on default, hover and active rows.
  **Verification:** the `ConversationRow.spec.tsx` cases from 3.2 query by role and name only; the default token chain is checked against `tools/tailwind/theme.css` and recorded in the task's commit message.
- [x] 3.7 Library architecture guard: `libs/conversation-panel` gained a boolean and strings only, with no import of storage, ids, draft code, routing, i18n or `@epam/ai-dial-chat-hooks`.
  **Verification:** `git diff --stat -- libs/conversation-panel` shows no `package.json` change, and `npm exec nx lint @epam/ai-dial-conversation-panel` passes.
- [x] 3.8 Document `hasDraft`, `draftLabel`, `draftLabelClassName` and `colors.draftLabel` with their defaults in `libs/conversation-panel/README.md` (the `ConversationItem` field list and the labels, typography and colors listings), with examples that compile against the new types. Add no public `dial-cp-*` class.
  **Verification:** `npm run validate:docs` passes.
- [x] 3.9 Run the slice check: `npm run verify:changed`.

## 4. Sidebar wiring (`apps/chat`)

Depends on: 1, 2, 3.

- [x] 4.1 i18n task: add `DraftLabel = 'conversationPanel.draftLabel'` to `ConversationPanelI18nKeys` in `apps/chat/src/constants/i18n-keys/conversation-panel.ts` and `"draftLabel": "(draft)"` under `conversationPanel` in `apps/chat/src/i18n/locales/en.json`. Confirm no existing key has the value "(draft)".
  **Verification:** `grep -n '"(draft)"' apps/chat/src/i18n/locales/en.json` prints exactly one line, and a case in `apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.drafts.spec.tsx` resolves `ConversationPanelI18nKeys.DraftLabel` against `en.json` and expects `"(draft)"`, the way `apps/chat/src/constants/tests/navigation.spec.ts` resolves its keys.
- [x] 4.2 In `apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`, call `useConversationDraftStore()` and `useConversationDraftIds`, apply `applyConversationDraftMarks` (with `toPanelConversationId` and `panelActiveConversationId`) to the mapped items before the unread step, make `displayedConversations` read the marked array, and add `draftLabel: t(ConversationPanelI18nKeys.DraftLabel)` to the memoised `sectionLabels`. Write the failing specs first.
  **Verification:** `npm run test:file -- apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.drafts.spec.tsx` (new, set up like the sibling `ConversationPanelView.list.spec.tsx`) covers each scenario of "apps/chat marks sidebar conversations that hold a draft": a draft in A shows "(draft)" on A's row after opening B and not on B; the open conversation's row shows none; sending or emptying then leaving shows none; a draft written after the panel mounted appears without a reload; `conversation-drafts` off shows none and writes no key; another user's drafts are not shown; a search for "draft" lists only matching titles and does not highlight the marker; a pinned-project chat row is not marked.
- [x] 4.3 Id forms and shared notification: the spec writes drafts under the API form (`conversations/<bucket>/<path>`), the route form and a percent-encoded form, and asserts the same row is marked; and shows that a write through one `useConversationDraftStore()` instance notifies a subscriber on another.
  **Verification:** `ConversationPanelView.drafts.spec.tsx` covers the id forms, and `npm run test:file -- apps/chat/src/hooks/conversation/tests/useConversationDraftStore.spec.ts` gains a case with two `renderHook` instances where a write through the first fires a listener subscribed on the second. The existing cases in that file still pass unchanged.
- [x] 4.4 Navigation re-render guarantee: with a stable item list, opening B from A (A holding a draft, C and D none) re-renders only the rows for A and B. Cache changed draft-marked item variants in a per-view `WeakMap` keyed by the original mapped item, so another draft or a subsequent navigation leaves unrelated marked rows unchanged.
  **Verification:** a case in `ConversationPanelView.drafts.spec.tsx` counts renders of the mocked or spied row component and expects only A and B.
- [x] 4.5 Feature-flag wiring task: confirm `conversation-drafts` needs no new key. `apps/chat-api`'s `KNOWN_UI_FEATURES` and `DEFAULT_ENABLED_UI_FEATURES` are unchanged.
  **Verification:** `git diff --stat -- apps/chat-api apps/chat/src/constants/ui-features.ts libs/chat-overlay` shows no change.
- [x] 4.6 Run the slice check: `npm run verify:changed`.

## 5. Docs and close-out

Depends on: 4.

- [x] 5.1 Docs-update task. In `docs/reusable-chat-workflows.md`, extend the "Conversation drafts" adoption paragraph and the `ConversationView` row, or add a `ConversationPanelView` row, with the sidebar marker: the helpers a host calls, and what it keeps (the row component, the label, the id canonicalisation function). In `docs/chat-overlay-migration-guide.md`, add to the `conversation-drafts` description that the same key turns the sidebar marker off. State in the commit message that `docs/architecture.md` needs no change (no lib, app, context, route or endpoint was added).
  **Verification:** `npm run validate:docs` passes.
- [x] 5.2 Validate the planning artifacts against the shipped specs.
  **Verification:** `openspec validate add-conversation-draft-indicator --strict` passes, and `npm run validate:specs` still passes (it reads only `openspec/specs/**`).
- [x] 5.3 The lib barrels changed, so check the entry chunk.
  **Verification:** `npm run build:quiet`, then `node scripts/measure-initial-bundle.mjs` on the new build compared with a build of `origin/development`; the `vendor` and `app-shell` totals do not grow beyond the few hundred bytes of the helpers, and `dist/index.html` gains no new preload or stylesheet.
- [x] 5.4 Close the change with the one full check: `npm run verify:full`.

## Verification notes

- The single full command passed full typecheck, then stopped at the pre-existing icon-upload cast. The approved companion repair reuses `toUploadBody` unchanged at runtime. All 14 icon-upload tests and backend typecheck/lint pass. Full lint/format and the full test stage were then resumed individually and passed; full verification is complete without repeating the completed full typecheck stage.
- The clean baseline is `origin/development` at `2147ffdd4f9402d86b478eab1472df68e3af2b5a`.
- Entry assets add 672 gzip bytes in total: app-shell JS +654, CSS +20 and entry JS -2. Raw app-shell JS grows by 2,548 bytes and CSS by 106. Vendor bytes, three module preloads and one stylesheet request are unchanged.
- Browser layout passes 32 cases at 360, 900, 1280 and 1920px, in LTR and RTL, for both row variants and short/long titles. Short-title marker gaps are 4px; long titles ellipsize and markers do not overlap the action trigger.
- The secondary-text fallback has at least 4.89:1 contrast on the checked default, hover, active and open-menu light fallback surfaces.
- Commit note: `docs/architecture.md` needs no change; no library, application, context, route or endpoint was added.

## Follow-ups (out of scope; not done in this change)

- The shipped `conversation-draft-persistence` spec and `docs/reusable-chat-workflows.md` say `LogoutConfirmationModal` clears drafts; the code does it in `apps/chat/src/hooks/logout/useLogout.ts`. Correct the spec and doc wording in a separate change.
- Pinned-project tree rows and project page lists: reuse `useConversationDraftIds` and `applyConversationDraftMarks` if the product decides they should show the marker.
- `localStorage` or cross-tab drafts: a separate proposal. The `subscribe` contract already lets a store add a `storage` listener without an API change.
