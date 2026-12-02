**Slicing strategy: one slice per original spec, simplest first** (design "Migration Plan"): Header → DetailsPanel → ConversationMessageItem → ConversationPanelView. The slices are independent. Each slice is one commit, typed `test(catalog)` or `test(chat)`. The PR title check rejects `refactor`. Commit only your own paths: `git commit -- <paths>`, after `git add` of the new files.

Read these before starting:

- `.claude/rules/spec.md`: `tests/` folder, describe naming, render helpers, mocking;
- `.claude/rules/all-ts.md`: extensionless relative imports, const arrow helpers, kebab-case non-component files, `/* */` multi-line comments;
- `.claude/rules/libs.md` for `libs/catalog`;
- design.md: D2 (the shared-module rules), D3 (the only allowed edits), D5 (the sameness proof) and D6 (verification).

Bodies move **verbatim**. Review each slice with `git diff --color-moved=zebra`.

**Verification commands** (design D6). `PROJ` is `C:\tmp\f15\libs\catalog` or `C:\tmp\f15\apps\chat`. `SCRATCH` is the session scratchpad.

- `BEFORE`: from `PROJ`, `npx vitest run <old spec> --reporter=json --outputFile=SCRATCH/<name>-before.json`. Run it before editing.
- `AFTER`: from `PROJ`, `npx vitest run <new spec files> --reporter=json --outputFile=SCRATCH/<name>-after.json`. Also run each new file once on its own.
- `NAMES`: `node SCRATCH/compare-names.cjs SCRATCH/<name>-before.json SCRATCH/<name>-after.json` (the script from design D5). It must print `<n> <n> SAME`, with every status `passed`.
- `OCC`: `grep -cE "^\s*it(\.each)?[(\x60]"` summed over the new files must equal the original occurrence count.
- `LINT`: from `C:\tmp\f15`, `npx eslint <touched files>`.
- `TSC`: from `PROJ`, `npx tsc -p out-tsc/tsconfig.typecheck.json 2>&1 | grep "^src/"`. For `apps/chat`, also add `| grep -v TS6059`. It must print nothing. Create the config as in design D6 if it is missing, and re-prove it once per project with the `zz-probe.spec.tsx` probe, which must report `TS2322` and then be deleted.
- `verify:full`, `nx typecheck` and the lib build are left to CI.

## 0. Baseline (no commit)

- [x] 0.1 Re-measure on the branch head and record the numbers here: line count, `it` occurrences, executed count and test time of the four specs. The plan's values, measured on `b0800e1bb`:

  | Spec | Lines | Occurrences | Executed | Time |
  | --- | --- | --- | --- | --- |
  | `ConversationPanelView.spec.tsx` | 3323 | 128 | 135 | 8.2 s |
  | `ConversationMessageItem.spec.tsx` | 2982 | 91 | 102 | 9.4 s |
  | `DetailsPanel.spec.tsx` | 3338 | 180 | 182 | 24.1 s |
  | `Header.spec.tsx` | 2353 | 145 | 145 | 7.4 s |

  If a count differs, the spec changed after planning. Re-map its new cases to a group before slicing.

  Measured on the branch head (`d2c3df61b`): ConversationPanelView, ConversationMessageItem and DetailsPanel match the plan. `Header.spec.tsx` was 2423 lines with 150 occurrences and 150 executed, because #10142 (`85ab0b283`) added a sixth mock (`../HeaderCopyLinkButton`) and the `Header — direct link` describe (5 cases); that describe went to the end of `Header.primary-actions.spec.tsx`.
- [x] 0.2 Write `SCRATCH/compare-names.cjs` (design D5). Create and prove both `out-tsc/tsconfig.typecheck.json` configs with the probe (design D6).
- [x] 0.3 For each spec, list the mock values set outside `beforeEach` (`mockResolvedValue|mockImplementation|mockReturnValue|mockRejectedValue`) and the later describes that may consume them (design "Risks", first item). Known examples:
  - ConversationPanelView: `getShareRecipientsCount` from the revoke `beforeEach`, and the `unpublishConversation` rejection at the unpublish-confirmation cases.

  This list decides which D3-style `beforeEach` additions a slice may need. Add one only if a moved case fails or changes meaning.

## 1. Header (`test(catalog)`)

- [x] 1.1 In a separate first commit, `chore(catalog): keep tests/ helper modules out of the lib program`:
  - add `"src/**/tests/**"` to `libs/catalog/tsconfig.lib.json` `exclude`;
  - add `"src/**/tests/**/*.ts"` and `"src/**/tests/**/*.tsx"` to `libs/catalog/tsconfig.spec.json` `include` (design D4).

  Verify that `npx tsc -p tsconfig.lib.json --noEmit --listFilesOnly` from `PROJ` lists no `/tests/` path. If `--listFilesOnly` with `composite` complains, use a scratch copy with `composite: false`.
- [x] 1.2 `BEFORE` for `src/components/Details/Header/tests/Header.spec.tsx` (145).
- [x] 1.3 Create the shared modules in `libs/catalog/src/components/Details/Header/tests/`:
  - `header-mocks.tsx`: exported factories for the 5 `vi.mock` bodies (ui-kit with `importOriginal`, tabler, chat-shared `EntityHeader`, `ShareButton`, `CredentialsApiKeyOverlay`), moved verbatim. It imports only `react`, `vitest` and types.
  - `header-fixtures.ts`: `makeItem`, `openManage`, `openManageIfPresent`, and `makeSharedItem`, which moves from inside Header #2.
- [x] 1.4 Create the six files (design "Header.spec.tsx" table). Each has the 5 per-file `vi.mock` lines and keeps its blocks in their original relative order:
  - `Header.primary-actions.spec.tsx`: 31 runs, about 470 lines
  - `Header.publish.spec.tsx`: 19, about 250
  - `Header.manage-menu.spec.tsx`: 25, about 305
  - `Header.revoke-access.spec.tsx`: 19, about 300
  - `Header.credentials.spec.tsx`: 24, about 465
  - `Header.action-surfaces.spec.tsx`: 27, about 480

  Direct cases of both `Header` blocks are re-wrapped in `describe('Header', …)`. Cluster B is cut around the Publish case (D3 item 4). Fix the "covered above" comment in the arrangement block (D3 item 5).
- [x] 1.5 `git rm` `Header/tests/Header.spec.tsx`.
- [x] 1.6 Check that the revoke cases that `share-revoke-access` names (visibility for owned, shared-with-me and callback-absent items, with a `Skill` fixture) are in `Header.revoke-access.spec.tsx`. If any sits in another file, correct the delta spec's file name; do not move the case.
- [x] 1.7 Verification:
  - `AFTER` and `NAMES` print `145 145 SAME`;
  - `OCC` equals 145;
  - `LINT` and `TSC` print nothing;
  - record each new file's line count, the wall clock before and after, and the D3 edits made.

  Commit `test(catalog): split Header.spec into per-concern spec files`.

## 2. DetailsPanel (`test(catalog)`)

- [x] 2.1 `BEFORE` for `src/components/Details/tests/DetailsPanel.spec.tsx` (182).
- [x] 2.2 Create the shared modules in `libs/catalog/src/components/Details/tests/`:
  - `details-panel-mocks.tsx`: factories for the 14 `vi.mock` bodies, including the `Header` stub with its trigger buttons and the publish-panel stubs. It does not import `DetailsPanel`. `CredentialsLevel` comes in through `importOriginal` or a type-free value import that the module does not mock.
  - `details-panel-fixtures.tsx`: `item`, `folderItems`, `makeItem`, `renderPanel`, `toolsetWithCredentials`, `selectSharedFolder`, `openPublish`, `credentialsToggle`.
- [x] 2.3 Create the eight files. Same-named local helpers with different bodies stay local to their describe (`dependency`, `files`, `skillWithFiles`, `openSelector`, `MANAGE_TRIGGER`), and `mockOverflowingTables` stays in `tabs`:
  - `DetailsPanel.publish-target.spec.tsx`: 29 runs, about 500 lines
  - `DetailsPanel.publish-sub-view.spec.tsx`: 24, about 300
  - `DetailsPanel.unpublish.spec.tsx`: 15, about 340
  - `DetailsPanel.content-files.spec.tsx`: 17, about 520
  - `DetailsPanel.tabs.spec.tsx`: 36, about 575
  - `DetailsPanel.shell.spec.tsx`: 11, about 140
  - `DetailsPanel.credentials.spec.tsx`: 20, about 385
  - `DetailsPanel.confirmation.spec.tsx`: 30, about 410

  Slices of the `DetailsPanel` describe (clusters A1–E) are re-wrapped in `describe('DetailsPanel', …)`.
- [x] 2.4 `git rm` `DetailsPanel.spec.tsx`. Check that the revoke confirmation cases that `share-revoke-access` names are in `DetailsPanel.confirmation.spec.tsx`; if not, correct the delta spec as in 1.6.
- [x] 2.5 Verification:
  - `AFTER` and `NAMES` print `182 182 SAME`;
  - `OCC` equals 180;
  - `LINT` and `TSC` are clean;
  - run `src/components/Details` as a whole folder once, to cover `ApiDetails.spec.tsx` and the Header files together;
  - record line counts, wall clock and D3 edits.

  Commit `test(catalog): split DetailsPanel.spec into per-concern spec files`.

## 3. ConversationMessageItem (`test(chat)`)

- [x] 3.1 `BEFORE` for `src/components/ConversationView/tests/ConversationMessageItem.spec.tsx` (102).
- [x] 3.2 Create the shared modules in `apps/chat/src/components/ConversationView/tests/`:
  - `conversation-message-item-mocks.tsx`: factories for every mock except the inline pair (D3 item 2), plus exported `mockOpenCanvas`, `mockHandleAttachmentClick`, `visualizerSubscriptions`, `capturedActions`, `capturedLabels`, `capturedStageGroupProps` and `resetCapturedMessageItemProps()`. The stages factory reads `AttachmentType`/`RequestStatus` through its own `importOriginal` or a dynamic import inside the factory, never through a static import at the top of the module.
  - `conversation-message-item-fixtures.ts`: `USER_MESSAGE`, `defaultProps`.
- [x] 3.3 Create the seven files. Each keeps `let isMobileMock`, `let applicationVisualizersMock`, their two factories and the outer `beforeEach`/`afterEach` inline (D3 item 2). `vi.mock('../../../hooks/useUiFeature')` stays an automock line.
  - `ConversationMessageItem.content.spec.tsx`: 12 runs, about 320 lines
  - `ConversationMessageItem.actions.spec.tsx`: 16, about 430
  - `ConversationMessageItem.citation-preview.spec.tsx`: 14, about 620
  - `ConversationMessageItem.citation-identity.spec.tsx`: 17, about 670
  - `ConversationMessageItem.stages.spec.tsx`: 14, about 470
  - `ConversationMessageItem.visualizers.spec.tsx`: 15, about 360
  - `ConversationMessageItem.stream-error.spec.tsx`: 14, about 230

  The `inline citations` describe is cut at the repeated-citation case (the original line 994). Both halves keep the name `ConversationMessageItem — inline citations`.
- [x] 3.4 `git rm` `ConversationMessageItem.spec.tsx`.
- [x] 3.5 Verification:
  - `AFTER` and `NAMES` print `102 102 SAME`;
  - `OCC` equals 91;
  - `LINT` and `TSC` are clean;
  - also run the five `ConversationView.*.spec.tsx` files unedited, since the `conversation-view-decomposition` scenario names them;
  - record line counts, wall clock and D3 edits.

  Commit `test(chat): split ConversationMessageItem.spec into per-concern spec files`.

## 4. ConversationPanelView (`test(chat)`)

- [x] 4.1 `BEFORE` for `src/components/ConversationPanel/tests/ConversationPanelView.spec.tsx` (135).
- [x] 4.2 Create the shared modules in `apps/chat/src/components/ConversationPanel/tests/`:
  - `conversation-panel-view-mocks.tsx`: factories for every non-automock `vi.mock` (D2), plus the singletons `panelRenderCount`, `panelPropsLog`, `visibleIdsCallbacks`, `getShareRecipientsCount`, `deploymentsValue`, `mockUseIsMobile` and `mockNavigate`. Drop the `testing-library/no-node-access` directive from the panel stub (D3 item 3).
  - `conversation-panel-view-fixtures.tsx`: the label constants, the `mock*` spies, `baseContextValue`, `defaultProps`, `getImportFileInput` (directive dropped, D3 item 3), `getQueuePanels`, `openDropdown`, `openDeleteAllPopup`, and `setupConversationPanelView()`, which holds the outer `beforeEach` body.
- [x] 4.3 Create the seven files. Each has the full per-file `vi.mock` list (four automocks inline) and `describe('ConversationPanelView', () => { beforeEach(setupConversationPanelView); … })`.
  - `ConversationPanelView.list.spec.tsx`: 20 runs, about 500 lines
  - `ConversationPanelView.row-actions.spec.tsx`: 22, about 430
  - `ConversationPanelView.edit-dialogs.spec.tsx`: 9, about 300
  - `ConversationPanelView.header-menu.spec.tsx`: 21, about 410
  - `ConversationPanelView.transfer.spec.tsx`: 24, about 590
  - `ConversationPanelView.sharing.spec.tsx`: 25, about 570
  - `ConversationPanelView.unpublish.spec.tsx`: 14, about 325

  The duplicate case at the start of `— rename` stays in that block.
- [x] 4.4 `git rm` `ConversationPanelView.spec.tsx`.
- [x] 4.5 Check the leaked-state list from 0.3: run `list` and `unpublish` alone. If a case there relied on the revoke `getShareRecipientsCount` implementation, add that implementation to its describe's `beforeEach` (a recorded D3-style edit) and say why in the commit body.
- [x] 4.6 Verification:
  - `AFTER` and `NAMES` print `135 135 SAME`;
  - `OCC` equals 128;
  - `LINT` and `TSC` are clean;
  - also run `ConversationPanelViewSidebar.spec.tsx` unedited;
  - record line counts, wall clock and D3 edits.

  Commit `test(chat): split ConversationPanelView.spec into per-concern spec files`.

## 5. Close-out

Results (vitest was run as `node <main checkout>/node_modules/vitest/vitest.mjs run`, because the lowercase junction target loads `npx vitest` twice):

| Spec | NAMES | OCC | Wall clock before → after |
| --- | --- | --- | --- |
| Header (6 files, 534/242/300/300/465/479 lines) | `150 150 SAME` | 150 | 14.3 s → 11.5 s |
| DetailsPanel (8 files, 524/311/355/540/605/147/397/425) | `182 182 SAME` | 180 | 26.6 s → 23.1 s |
| ConversationMessageItem (7 files, 381/456/668/720/514/398/275) | `102 102 SAME` | 91 | 116 s (inflated) → 30.9 s |
| ConversationPanelView (7 files, 556/495/355/485/657/637/378) | `135 135 SAME` | 128 | 42.2 s → 22.3 s |

No project grew in wall clock, so the merge rule did not apply. No leaked mock state needed a `beforeEach` addition (4.5). Main specs keep citing the old files until the delta specs are synced at archive.

- [x] 5.1 `git grep -nE "ConversationPanelView\.spec\.tsx|ConversationMessageItem\.spec\.tsx|DetailsPanel\.spec\.tsx|Header/tests/Header\.spec\.tsx" -- ':!openspec/changes'` returns only "former" mentions. `npm run validate:specs` passes; it reads the main specs, so run it again after sync/archive.
- [x] 5.2 Record the final table: each new file's lines and executed count against the targets, the before/after totals (135 / 102 / 182 / 145), and the wall-clock change per project. If a project grew by more than about 30 %, apply the merge rule in design "Risks" and re-run `NAMES`.
- [x] 5.3 `openspec validate split-view-specs-after-extraction --strict`. For each MODIFIED main spec, run `openspec validate <capability> --type spec` after sync.
- [x] 5.4 Confirm that no production file changed: `git diff --stat origin/development -- apps libs ':!**/tests/**' ':!libs/catalog/tsconfig.lib.json' ':!libs/catalog/tsconfig.spec.json'` is empty.
- [x] 5.5 Follow-ups stay recorded in design.md "Follow-ups". Do not apply them in this change.
