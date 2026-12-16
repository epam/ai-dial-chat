**Slicing strategy: contract-first, then vertical.**

1. Fix the lib contract (types, labels, selection hook).
2. Build the lib UI slice by slice: rows, header, then bar and section. Each slice is verifiable with lib specs alone.
3. Build the app path end to end for Delete: wrapper → context → hook → view.
4. Widen the app path to Export: chat-shared → chat-hooks → hook.

Slices 5 and 6 depend only on slice 1's types and can run in parallel with slices 2–4.

**Architecture guard for every `libs/conversation-panel` task.** The lib gains no import of `@epam/ai-dial-chat-api-client`, `apps/*`, server-api, app contexts, routing, i18n, env, feature flags, analytics or storage, and no `/api` string. Actions arrive only through `selectionActions`. Mode changes leave only through `onSelectionModeChange`.

**Architecture guard for `libs/chat-hooks` and `libs/chat-shared`.** The client is still injected (`conversationsApi` parameter). No client construction, base URL, auth, routing or i18n is added.

**Conventions for every TypeScript task:**

- extensionless relative imports;
- string enums, not literal unions;
- `/* */` for multi-line comments;
- `stroke={DIAL_KIT_ICON_STROKE}` on every Tabler icon;
- 2.0 kit components only, discovered through the kit MCP.

## 1. Lib contract and selection state

- [x] 1.1 Add `libs/conversation-panel/src/types/conversation-selection-action-variant.ts` (`ConversationSelectionActionVariant`, string enum `Default`/`Danger`) and `libs/conversation-panel/src/models/conversation-selection.ts` (`ConversationSelectionAction`, `ConversationSelectionState`) (spec `conversation-list-selection-mode`, first requirement). Export both from `libs/conversation-panel/src/index.ts`. Add `isSelectionMode`, `onSelectionModeChange` and `selectionActions` to `ConversationListSectionProps` (`libs/conversation-panel/src/models/conversation-list-section.ts`), with JSDoc.
- [x] 1.2 Add the label fields to `ConversationListHeaderLabels` (`libs/conversation-panel/src/models/conversation-list-header.ts`: `selectAllLabel`, `selectedCountLabel`, `exitSelectionLabel`) and `ConversationListLabels` (`libs/conversation-panel/src/models/conversation-list.ts`: `selectionActionsLabel`, `moreSelectionActionsLabel`, `selectionActionUnavailableLabel`). Add `ConversationListColors.itemSelected` and `ConversationListSectionStyles.selectionBar`. Each field gets JSDoc stating its English default.
- [x] 1.3 Add `CONVERSATION_PANEL_CLASS.selectionBar = 'dial-cp-selection-bar'` and `rowCheckbox = 'dial-cp-row-checkbox'` to `libs/conversation-panel/src/constants/public-class-names.ts`.
- [x] 1.4 Implement the private `libs/conversation-panel/src/hooks/useConversationSelection.ts` (design D1, D4):
  - `selectedIds: ReadonlySet<string>`, identity-stable until changed;
  - `toggle(id)`, `selectMany(ids)`, `deselectMany(ids)`, `clear()`;
  - reset on mode off;
  - prune on `conversations` change;
  - `getSelectedItems(conversations)` in list order.
- [x] 1.5 Unit tests `libs/conversation-panel/src/hooks/tests/useConversationSelection.spec.ts`: toggle, select/deselect many, clear when the mode turns off, pruning of removed ids, hidden picks kept, set identity stable across unrelated re-renders.
  - Verification: `npm run test:file -- libs/conversation-panel/src/hooks/tests/useConversationSelection.spec.ts`

## 2. Lib rows in select mode

- [x] 2.1 Thread `isSelectionMode`, `selectedIds` and `onToggleSelected` through `ConversationListProps` (`libs/conversation-panel/src/models/conversation-list.ts`), `RowRendererData` (`libs/conversation-panel/src/models/virtual-row.ts`), `ConversationList` and `RowRenderer`. `RowRenderer` passes `isSelected` (boolean) and `onToggleSelected` to each `VirtualRowKind.Item` `ConversationRow`. It renders project, See all and nested rows inside an `inert` `opacity-50` wrapper while in select mode (design D8 memo rule).
- [x] 2.2 In `libs/conversation-panel/src/components/ConversationRow/ConversationRow.tsx`, add the select-mode branch:
  - a full-width `<button type="button" role="checkbox" aria-checked>` with the class `dial-cp-row-checkbox`;
  - kit `CheckboxBox` (no `htmlFor`) in the 24px leading slot;
  - title `Highlight`, draft label and visually hidden unread label kept;
  - `aria-current` moved to the `li`;
  - no `RowActionsMenu`, no drag handlers, no `RowLink`.
- [x] 2.3 Add the `.itemSelected` rule to `libs/conversation-panel/src/components/ConversationPanel/ConversationPanel.module.scss`: `var(--cp-item-selected, var(--bg-control-accent-alpha-active, <hex>))`. Suppress `.itemActive` in select mode. `ConversationList` sets `--cp-item-selected` from `colors.itemSelected` with `buildCssVars`. No color utility goes in JSX.
- [x] 2.4 Tests in `libs/conversation-panel/src/components/ConversationRow/tests/ConversationRow.selection.spec.tsx`: a click toggles and does not call `onSelectConversation`; Space toggles; `aria-checked` follows `isSelected`; no "More actions" trigger; not draggable; the unread label is still announced.
  - Verification: `npm run test:file -- libs/conversation-panel/src/components/ConversationRow/tests/ConversationRow.selection.spec.tsx` and `npm run test:file -- libs/conversation-panel/src/components/ConversationRow/tests/ConversationRow.spec.tsx` (unchanged, passes)

## 3. Lib header in select mode

- [x] 3.1 In `libs/conversation-panel/src/components/ConversationListHeader/ConversationListHeader.tsx`, add the select-mode branch (design D3, spec requirement "The header shows Select all…"):
  - kit `Checkbox` (`aria-label={labels.selectAllLabel ?? 'Select all'}`, `isSelected`, `isIndeterminate`, `disabled`);
  - count text `selectedCountLabel(count)` in `titleClassName`, `min-w-0 truncate`;
  - search and filter kept;
  - Exit `GhostIconButton` (`IconX`, `ICON_BUTTON_CLASS`, `aria-label={labels.exitSelectionLabel ?? 'Cancel selection'}`) in place of `actions`;
  - no collapse chevron;
  - after search closes in select mode, the selection row comes back.

  Add the props `isSelectionMode`, `selectionState`, `onToggleSelectAll` and `onExitSelection` to `libs/conversation-panel/src/models/conversation-list-header.ts`.
- [x] 3.2 Tests in `libs/conversation-panel/src/components/ConversationListHeader/tests/ConversationListHeader.selection.spec.tsx`: tri-state rendering, select-all and exit callbacks, `actions` not rendered, search still opens and closes back to the selection row, default English labels.
  - Verification: `npm run test:file -- libs/conversation-panel/src/components/ConversationListHeader/tests/ConversationListHeader.selection.spec.tsx` and `npm run test:file -- libs/conversation-panel/src/components/ConversationListHeader/tests/ConversationListHeader.spec.tsx`

## 4. Lib action bar and section wiring

- [x] 4.1 Create the private `libs/conversation-panel/src/components/SelectionActionBar/SelectionActionBar.tsx` and its `SelectionActionBar.module.scss` (design D3; spec requirement "An action bar…"):
  - `role="group"` with `aria-label`;
  - kit `Button` with `ButtonAppearance.Outlined`, `ElementSize.Standard`, and `ButtonVariant.Neutral`/`Danger`;
  - one or two actions inline at `flex-1`; three or more: the first inline plus a `Dropdown` (`placement="top-end"`) behind an icon-only Outlined Neutral `Button` with `IconDots`, its items marked `danger` for the Danger variant;
  - disabled when nothing applies or while loading, with `tooltipProps` only when the selection is non-empty;
  - border and background from `--cp-selection-bar-border` / `--cp-selection-bar-bg`, set with `buildCssVars`;
  - the `dial-cp-selection-bar` class.
- [x] 4.2 Wire select mode in `libs/conversation-panel/src/components/ConversationListSection/ConversationListSection.tsx`:
  - active only with non-empty `selectionActions`;
  - `useConversationSelection`;
  - compute the matching ids with the predicate from `libs/conversation-panel/src/utils/conversation-filter.ts` (export a pure helper there if needed) for the tri-state and select all;
  - force the list expanded in the mode and restore it after;
  - render `SelectionActionBar` below the list wrapper;
  - an always-mounted visually hidden polite kit `LiveRegion` announcing the count;
  - Escape handler (dropdown and search take precedence);
  - focus moves on enter (Select all) and on exit (title button or search toggle);
  - `applicableItems` / `selectedItems` built in list order.
- [x] 4.3 Tests in `libs/conversation-panel/src/components/SelectionActionBar/tests/SelectionActionBar.spec.tsx` (variants, one/two/three-action layouts, disabled with and without tooltip, `onAction` arguments). Tests in `libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.selection.spec.tsx` covering every case listed in the spec's "Select mode has unit tests" requirement.
  - Verification: `npm run test:file -- libs/conversation-panel/src/components/SelectionActionBar/tests/SelectionActionBar.spec.tsx`, `npm run test:file -- libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.selection.spec.tsx`, and `npm run test:file -- libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.spec.tsx` (unchanged)
- [x] 4.4 Loading skeleton: conversation list in select mode. Follow the `loading-skeleton` skill. No new skeleton is added; the existing list skeleton (`isLoading` + `labels.loadingLabel`, filled by the app with `t(ConversationPanelI18nKeys.Loading)`) stays the only loading surface, with the same loading → error → empty → content order.
  - While `isLoading`, select mode disables Select all and every action, and keeps the selection.
  - Add `libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.selection-loading.spec.tsx`. It uses `expectDrawnSkeletonLifecycle` and `expectFastLoadWithoutSkeleton` from `tools/testing/skeleton.mjs` with select mode on, asserts the controls are disabled during loading, and checks that the selection survives.
  - Verification: `npm run test:file -- libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.selection-loading.spec.tsx`
- [x] 4.5 RTL: confirm that the header, row and bar classes use only logical utilities (`ps-*`, `pe-*`, `ms-*`, `me-*`, `gap-*`, `inset-e-*`, `text-start`), and that no icon gets `rtl:scale-x-[-1]` (all are symmetric). Add an RTL case to `ConversationListSection.selection.spec.tsx` that renders under `dir="rtl"` and asserts DOM order (checkbox first, Exit last) with no physical classes.
  - Verification: `npm run test:file -- libs/conversation-panel/src/components/ConversationListSection/tests/ConversationListSection.selection.spec.tsx`
- [x] 4.6 Docs (lib): update `libs/conversation-panel/README.md`:
  - a "Select mode" subsection under `ConversationListSection`, with a compiling example that passes `isSelectionMode`, `onSelectionModeChange` and two actions;
  - `ConversationSelectionAction` and `ConversationSelectionActionVariant` under Types and Enums;
  - the new labels and colors with their defaults;
  - `dial-cp-selection-bar` and `dial-cp-row-checkbox` in the class table.

  Verification: `npm run validate:docs`
- [x] 4.7 Slice check: `npm run verify:changed`. In this workspace install `@tabler/icons-react` has no `.d.ts`, so `nx typecheck` fails in `chat-shared` before reaching the lib (not caused by this change). The slice was checked instead with `nx lint`, `nx test @epam/ai-dial-conversation-panel` and `tsc` over the lib sources (ignoring TS7016 for that package).

## 5. App: delete by ids (wrapper → context)

- [x] 5.1 Add `deleteConversations(ids: string[])` to `apps/chat/src/server-api/conversations.api.ts`, delegating to `conversationsApi.deleteConversations({ deleteConversationsBodyDto: { ids } })`, with no `base.ts` use. Extend `apps/chat/src/server-api/tests/conversations.api.spec.ts` with the forwarding case.
  - Verification: `npm run test:file -- apps/chat/src/server-api/tests/conversations.api.spec.ts`
- [x] 5.2 Add the pure helpers `MAX_DELETE_CONVERSATIONS_BATCH`, `toDeletionBatches`, `toFailedDeletionResult` and `mergeDeletionResults` to `libs/chat-hooks/src/conversation/conversation-list.ts` (next to `isTotalDeletionFailure`; host-agnostic logic over DIAL Core data belongs in the lib, per `.claude/rules/apps.md`), with tests in its spec and a README entry. Then add `deleteConversations(ids)` to `ConversationsContextType` and its provider in `apps/chat/src/context/ConversationsContext.tsx` (spec `conversation-bulk-actions`, context requirement):
  - dedup, then chunks of 100, sent sequentially;
  - merge the results, counting a thrown chunk as `UNKNOWN`;
  - draft cleanup for every id not in `failed`;
  - refresh unless total failure;
  - add it to the memoized value.

  Update the context mock in `apps/chat/src/components/ConversationPanel/tests/conversation-panel-view-fixtures.tsx`.
- [x] 5.3 Tests in `apps/chat/src/context/tests/ConversationsContext.deleteConversations.spec.tsx`: dedup; 230 ids → three sequential calls of 100/100/30; merge; a thrown chunk; draft cleanup; no refresh on total failure. Assert that the context ids (`conversations/{bucket}/…` resource URLs, see design "Id format") reach the wrapper unchanged.
  - Verification: `npm run test:file -- apps/chat/src/context/tests/ConversationsContext.deleteConversations.spec.tsx` and `npm run test:file -- apps/chat/src/context/tests/ConversationsContext.spec.tsx`

## 6. Export selected (chat-shared → chat-hooks)

- [x] 6.1 Add these to `libs/chat-shared/src/models/conversation-transfer.ts`:
  - `ConversationTransferSubjectKind.Selected = 'selected'`, with the `{ kind: Selected; count: number }` subject member;
  - `ConversationTransferWarningCode.ConversationSkipped = 'conversationSkipped'`.

  Check that `toConversationTransferQueueItems` handles both, adding cases to its existing spec if it branches on `kind` or warning code.
- [x] 6.2 In `libs/chat-hooks`:
  - add `ConversationTransferKind.ExportSelected` (`libs/chat-hooks/src/conversation/conversation-transfer/progress.ts`, same weights as `ExportAll`);
  - add `ExportFileNameKind.SelectedConversations = 'chat_selected_conversations'` (`libs/chat-hooks/src/conversation/conversation-transfer/types.ts`);
  - add optional `count` on `ConversationTransferSuccessEvent`;
  - extract the fetch → strip → envelope → download part of `runExportAll` into a private `runExportConversations` in `libs/chat-hooks/src/conversation/useConversationExport/useConversationExport.ts`. It takes a private string enum `ExportFailurePolicy` (`SkipFailed`, `AbortOnError`). Export-all passes `AbortOnError` and keeps its current behaviour exactly.
  - add `exportSelected(refs)` to `UseConversationExportResult`, using `SkipFailed`. It collects skipped titles, settles with `warnJob(..., ConversationSkipped, skippedTitles)` when the result is partial, and with `failJob` (`NotFound` if every skip was a 404, otherwise `Unknown`) when nothing was exported. 401, cancellation and a file-build failure stop the job (spec `conversation-export`, design D6).
  - update `libs/chat-hooks/README.md` for the new return member and enum members.
- [x] 6.3 Tests in `libs/chat-hooks/src/conversation/useConversationExport/tests/useConversationExport.spec.ts`:
  - `exportSelected` full success (envelope contents, file name, `count` on the success event);
  - partial success (one 500 and one 404 among 5 → file with 3, `Warning` with both titles, no per-conversation error event during the run);
  - all failed → `Failed` (`NotFound` versus `Unknown`), no download;
  - 401 stopping the job without a toast;
  - cancellation;
  - the export-all cases pass unchanged.
  - Verification: `npm run test:file -- libs/chat-hooks/src/conversation/useConversationExport/tests/useConversationExport.spec.ts`
- [x] 6.4 In `apps/chat/src/hooks/conversation-panel/useConversationTransfer.ts`:
  - return `exportSelected`;
  - make `handleExportSuccess` show `ConversationExportI18nKeys.SuccessSelected` with `count` when `event.count` is set;
  - make `handleExportWarning` and the export queue's `getWarningMessage` choose by warning code: `AttachmentSkipped` keeps today's text, and `ConversationSkipped` shows `ConversationExportI18nKeys.WarningConversationsSkipped` with `names: formatTransferNameList(names, t)`;
  - leave `getExportFailureToastKey` (`apps/chat/src/utils/conversation-transfer.ts`) unchanged: an untitled failure already maps to `FailedAll`. Add a util test asserting that.
  - Verification: `npm run test:file -- apps/chat/src/utils/tests/conversation-transfer.spec.ts`
- [x] 6.5 Slice check: `npm run verify:changed`. As for 4.7, `nx typecheck` cannot run in this install, so the slice was checked with eslint, the touched specs and `tsc` over the touched files (noise from the missing icon declarations filtered); that check also caught the existing mocks of `useConversationExport` that lacked `exportSelected`.

## 7. App: select mode, actions and dialog

- [x] 7.1 i18n: add the `ConversationPanelI18nKeys.Selection*` members listed in the `conversation-bulk-actions` spec to `apps/chat/src/constants/i18n-keys/conversation-panel.ts`, and `SuccessSelected` (`_one` / `_other`) plus `WarningConversationsSkipped` ("{{names}} could not be exported and were skipped.") to the export key enum. Add the English text (with `_one` / `_other` plurals) to `apps/chat/src/i18n/locales/en.json` under `conversationPanel.selection` and `conversationExport`.
- [x] 7.2 Create `apps/chat/src/constants/conversation-bulk-actions.ts` (`ConversationBulkActionKey` string enum, `DEFAULT_CONVERSATION_BULK_ACTION_KEYS = [Export, Delete]`), then `apps/chat/src/hooks/conversation-panel/useConversationBulkActions.tsx` taking an optional `actionKeys` (default that constant), with JSDoc explaining why it exists (spec `conversation-bulk-actions`, design D5/D6/D8):
  - mode state;
  - memoized `selectionActions`: Export (omitted when hidden; `exportSelected`, then exit) and Delete (`isApplicable` from the raw item's readonly/shared/published flags);
  - the bulk delete dialog through `useAsyncConfirmDialog`;
  - confirm handling for total, partial and success outcomes, with toasts and navigation to `ROUTES.Root` when the open chat is removed;
  - exit on success.
- [x] 7.3 In `apps/chat/src/components/ConversationPanel/ConversationPanelMenu.tsx`, add `onSelect` and `isSelectDisabled` and the first `select` item (`IconListCheck`).
- [x] 7.4 In `apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`:
  - call `useConversationBulkActions`;
  - pass `onSelect` and `isSelectDisabled` (`isLoading || conversations.length === 0`) into the memoized `ConversationPanelMenu`;
  - pass `isSelectionMode`, `onSelectionModeChange` and `selectionActions` to `ConversationListSection`;
  - fill the new lib labels in `sectionLabels` with `t()`.

  In `apps/chat/src/components/ConversationPanel/ConversationPanelOverlays.tsx`, render the bulk delete `ConfirmationDialog` (danger, count title, skipped paragraph, inline `ErrorMessageNotification`, loading status).
- [x] 7.5 Tests:
  - `apps/chat/src/hooks/conversation-panel/tests/useConversationBulkActions.spec.tsx`, covering the cases in the spec's tests requirement;
  - `apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.selection.spec.tsx`: the menu item is disabled while loading or empty; entering the mode shows checkboxes and the action bar; delete end to end with the mocked context; export calls `exportSelected`; Export is absent under `HideConversationExport`;
  - update the item-count and order assertions in `apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.header-menu.spec.tsx` (four items, or three when export is hidden).
  - Verification: `npm run test:file -- apps/chat/src/hooks/conversation-panel/tests/useConversationBulkActions.spec.tsx`, `npm run test:file -- apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.selection.spec.tsx`, `npm run test:file -- apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.header-menu.spec.tsx`
- [x] 7.6 i18n audit: run the `i18n-strings` skill on the branch. Every lib `*Labels` field the app renders must be filled with `t()`, with no raw keys and no hardcoded English in `apps/chat`.
- [x] 7.7 Slice check: `npm run verify:changed`. Checked as in 6.5: eslint, all ten `ConversationPanel` view specs (195 tests), the hook and context specs, and `tsc` over the touched app files. The one `verify:full` at the end (8.3) covers the rest.

## 8. Docs and close

- [x] 8.1 Update `docs/architecture.md` if it lists `ConversationsContext` methods or the conversation-panel hooks (add `deleteConversations` and `useConversationBulkActions`). Update the conversation panel section of any `docs/` page that describes the header menu items. Run `npm run validate:docs` and `npm run validate:specs`.
- [x] 8.2 Existing-spec conformance: run `npm run spec:impact` and confirm that every listed spec is covered by this change's deltas (`conversation-panel-header-menu`, `conversation-export`, `bulk-conversation-deletion-api`, `conversation-panel-view-decomposition`, `conversation-history-panel`, `conversation-transfer-progress`, `conversation-panel-icon-loading-state`, `conversation-draft-persistence`) or is unaffected.
  - Result: `scripts/spec-impact.mjs` only reads commits, so it was run on a working-tree copy against `HEAD`: 70 changed files, 51 specs listed. Most share only a path (catalog, usage, auth, client channel). The ones that constrain changed behaviour were read and each got a delta: `conversation-transfer-progress` (weights table), `conversation-panel-icon-loading-state` (checkbox replaces the icon), `conversation-draft-persistence` (eviction point), `conversation-history-panel` and `conversation-export` (gating). `chat-hooks-conversation-transfer`, `conversations-context`, `loading-skeletons` and the share, unshare, unpublish and revoke specs name no member or behaviour that the change removes or narrows. Existing specs: 51 checked, no unresolved violation.
- [ ] 8.3 Final verification: `npm run verify:full` once. Run `npm run build:quiet`, because the lib's public exports and styles change.

## 9. Follow-ups (out of scope, record only)

- [ ] 9.1 Follow-up: bulk export with attachments (a multi-conversation `.dial`), as a second export action.
- [ ] 9.2 Follow-up: Shift+click range selection and touch long-press to enter select mode.
- [ ] 9.3 Follow-up: further bulk actions (pin/unpin, move to project) as host-only descriptors.
- [ ] 9.4 Follow-up: move export-all to `ExportFailurePolicy.SkipFailed` (needs a `conversation-export` delta, because its spec mandates abort on non-404 errors).
