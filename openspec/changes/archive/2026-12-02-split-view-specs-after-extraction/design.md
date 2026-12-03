## Context

See proposal.md for the motivation. This is a test-only change with four independent slices, one per original spec file. The pattern follows two earlier changes:

- the spec splits in `openspec/changes/archive/2026-12-01-split-use-dial-file-mutations/tasks.md`, where describes were moved verbatim into `useDialFileMutations.<concern>.spec.tsx` files with a shared harness;
- the existing `apps/chat/src/components/ConversationView/tests/ConversationView.<concern>.spec.tsx` family.

For shared mock factories the repo already has a pattern in `apps/chat/src/context/tests/app-config-context-mock.ts`. The spec calls `vi.mock(path, async () => import('./…-mock'))`, and the mock spies are module-level singletons, so the spec and the mocked module see the same function.

### Baseline (HEAD `b0800e1bb`, run from `C:\tmp\f15\<project>` with `npx vitest run <file> --reporter=json`)

| Spec | Lines | `it`/`it.each` occurrences | Executed | Test time | Wall clock (with the sibling specs of the same run) |
| --- | --- | --- | --- | --- | --- |
| `ConversationPanelView.spec.tsx` | 3323 | 128 | 135 | 8.2 s | 42 s (run with ConversationMessageItem and Conversation) |
| `ConversationMessageItem.spec.tsx` | 2982 | 91 | 102 | 9.4 s | (same run) |
| `DetailsPanel.spec.tsx` | 3338 | 180 | 182 | 24.1 s | 34 s (run with Header) |
| `Header/tests/Header.spec.tsx` | 2353 | 145 | 145 | 7.4 s | (same run) |
| `pages/Conversation/tests/Conversation.spec.tsx` (not in scope) | 1663 | 53 | 53 | 1.8 s | (first run) |

All of them passed.

### What each spec actually exercises

**ConversationPanelView.spec.tsx.** It has one top-level describe with 20 nested blocks and a 635-line preamble. The preamble holds 27 `vi.mock` calls, 6 `vi.hoisted` values and about 25 constants/helpers.

| Group (new file) | Blocks | Runs | Unit exercised |
| --- | --- | --- | --- |
| `list` | memo boundary; mark viewed on open; unread dot; one row per scheduled task; UI feature gates; visible-ID priority | 20 | the view itself: memo, list derivation, `useActiveConversationSync` and `useVisibleConversationIdsReporter` wiring |
| `row-actions` | navigation keeps panel inputs (with "with a hidden model"); share; publish | 22 | `useConversationRowActions`, plus the share/publish state in `useConversationSharingDialogs` |
| `edit-dialogs` | single-conversation delete navigation; rename | 9 | `useConversationEditDialogs` and `ConversationPanelOverlays` |
| `header-menu` | delete-all header action; import header action | 21 | `ConversationPanelMenu`, plus the import picker of `useConversationTransfer` |
| `transfer` | export/import notification mapping; export; separate transfer queues | 24 | `useConversationTransfer` and the overlays queue |
| `sharing` | unshare; revoke access | 25 | `useConversationSharingDialogs` and row actions |
| `unpublish` | unpublish; unpublish confirmation | 14 | `useConversationSharingDialogs` (publish history, folder) and overlays |

The estimated sizes are 500 / 430 / 300 / 410 / 590 / 570 / 325 lines. Each file has about 70 lines of imports, per-file `vi.mock` lines and the outer describe, plus its blocks. The shared modules are `conversation-panel-view-mocks.tsx` (about 480 lines: mock factories and hoisted state) and `conversation-panel-view-fixtures.tsx` (about 130 lines: label constants, mock spies, `baseContextValue`, `defaultProps`, `getImportFileInput`, `getQueuePanels`, `openDropdown`, `openDeleteAllPopup` and `setupConversationPanelView()`, which holds the outer `beforeEach` body).

**ConversationMessageItem.spec.tsx.** It has one top-level describe with 19 nested blocks and a 290-line preamble: 12 `vi.mock` calls, no `vi.hoisted`, and module `let` state.

| Group | Blocks | Runs | Unit exercised |
| --- | --- | --- | --- |
| `content` | attachment tile labels; reference-only attachments; stopped generation; markdown file URLs; user message markdown | 12 | `useMessageAttachments`, `MessageReferenceChips`, and the item's `isEmptyStopped` and `resolveMarkdownUrl` use |
| `actions` | form buttons; message action gates; send time; user message Copy; Markdown table actions | 16 | `buildMessageActions` wiring, feature gates, table canvas handler |
| `citation-preview` | inline citations, cases 431–992 (routing by type, Office/OOXML) | 14 | `useMessageCitations` preview handlers |
| `citation-identity` | inline citations, cases 994–1379 (repeated-citation identity, the #8822 `it.each`); annotation pool; citation page label | 17 | `useMessageCitations` groups, fallback pool, `buildCitationMarkerLabels` |
| `stages` | stage attachment click handling; stage normalization; stage citations | 14 | the item's stage mapping, `renderStageCitation`, `displayStages` |
| `visualizers` | application visualizers; sizing and fallbacks | 15 | `useGroupedVisualizer` and `MessageVisualizerSlot` |
| `stream-error` | stream error banner (#8979) | 14 | `MessageStreamError` and the retry gating |

The estimated sizes are 320 / 430 / 620 / 670 / 470 / 360 / 230 lines. The shared modules are `conversation-message-item-mocks.tsx` (about 260 lines) and `conversation-message-item-fixtures.ts` (about 50 lines: `USER_MESSAGE`, `defaultProps`).

**DetailsPanel.spec.tsx.** It has 19 top-level describes and a 500-line preamble: 14 `vi.mock` calls, no `vi.hoisted`, no module-level hooks. The `DetailsPanel` describe holds 43 direct cases and 5 nested describes, and has no `beforeEach` of its own.

| Group | Cases | Runs | Unit exercised |
| --- | --- | --- | --- |
| `publish-target` | republishing; taken path; direct publish; private dependencies; credentials opt-in | 29 | `useDetailsPublish`, `canPublishCredentials` |
| `publish-sub-view` | `DetailsPanel` direct cases 1834–2042 (cluster C); versions history | 24 | `DetailsPublishContent`, the panel's publish open state |
| `unpublish` | Unpublish | 15 | `useDetailsPublish` history, `resolveUnpublishFolder` via `useDetailsConfirmation` |
| `content-files` | Content file selector; file preview | 17 | `useDetailsContentFile` |
| `tabs` | Content tab; `DetailsPanel` clusters B, D, E; code-block label; table label; tab list; empty tabs | 36 | `DetailsTabs`, `getCatalogDetailsTabs` |
| `shell` | header star; favourite visibility; clusters A1, A3; host slots | 11 | the panel shell and slot forwarding |
| `credentials` | cluster A2; Credentials management, Delete API key and Logout sub-views; host credential slot | 20 | panel credential state, `useDetailsConfirmation` |
| `confirmation` | Download action; Confirmation sub-view | 30 | `useDetailsConfirmation` |

The estimated sizes are 500 / 300 / 340 / 520 / 575 / 140 / 385 / 410 lines. The shared modules are `details-panel-mocks.tsx` (about 410 lines). It must not import `DetailsPanel`, because a factory importing the component would load the mocked `Header` while the mock is still being built. The fixtures module, `details-panel-fixtures.tsx` (about 60 lines: `item`, `folderItems`, `makeItem`, `renderPanel`, `toolsetWithCredentials`, `selectSharedFolder`, `openPublish`, `credentialsToggle`), does import it. `mockOverflowingTables` stays local to `tabs`, its only user.

**Header.spec.tsx.** It has two separate top-level `describe('Header')` blocks, 7 other describes and a 278-line preamble: 5 `vi.mock` calls, no hooks, no fake timers, no duplicate full names.

| Group | Cases | Runs | Unit exercised |
| --- | --- | --- | --- |
| `primary-actions` | Header #1 clusters A (type label), B (Use in chat), C (Share); Download as primary; limit status; renderDetailsIdentity | 31 | `resolveHeaderActionVisibility` (`shouldShowPrimaryAction`, `isDownloadActionPrimary`), `LimitStatusBadge` |
| `publish` | cluster D plus the nested "Manage slot while the unpublish lookup is outstanding" | 19 | util publish rules, `HeaderManageSlot` |
| `manage-menu` | clusters E (Edit), F (Download in menu), G (Delete), H (Unshare), K (Manage trigger) | 25 | `useManageActions`, `HeaderManageSlot` |
| `revoke-access` | clusters I (Revoke visibility), J (recipient count) | 19 | `useRecipientsCount`, util count gating |
| `credentials` | cluster L; OAuth; API-key | 24 | `HeaderCredentialsButton` |
| `action-surfaces` | arrangement; read-only; last action standing | 27 | util arrangement and `mayGain*`, `useManageActions` promotion |

The estimated sizes are 470 / 250 / 305 / 300 / 465 / 480 lines. The shared modules are `header-mocks.tsx` (about 235 lines of factories) and `header-fixtures.ts` (about 50 lines: `makeItem`, `openManage`, `openManageIfPresent`, `makeSharedItem`).

`makeSharedItem` is declared inside Header #2 but used by clusters H and I, which go to different files. It moves to the fixtures module. `makeSharedToolset` stays local to `action-surfaces`.

## Goals / Non-Goals

**Goals:**

- One file per concern, each about 700 lines at most, named `<Subject>.<concern>.spec.tsx` like the `ConversationView.*` family.
- Mock factories and fixtures exist exactly once per subject.
- The same executed count and the same multiset of full test names per original file, proven per slice.
- No behavior or production-code change.

**Non-Goals:**

- Retargeting cases to hook or util specs (strategy (b)). Design D5 records why.
- Deleting overlap with existing unit specs.
- Making the order-dependent mock state explicit beyond what the split needs (see Risks).
- Splitting `Conversation.spec.tsx` (see Follow-ups).

## Decisions

### D1. Verbatim split (a) for all four files; no retargets (b)

The instructions allow (b) only where a case clearly tests a pure util or hook that its own spec lacks. Here, most of the units the view specs drive have no spec at all:

- `useConversationTransfer`, `useConversationEditDialogs`, `useConversationSharingDialogs`, `useConversationRowActions`, `ConversationPanelMenu`, `ConversationPanelOverlays`;
- `useMessageCitations`, `useMessageAttachments`, `useGroupedVisualizer`, every `message/*` section;
- `useDetailsContentFile`, `useDetailsPublish`, `useDetailsConfirmation`, `DetailsTabs`;
- `resolveHeaderActionVisibility`, `useManageActions`, `useRecipientsCount`, `LimitStatusBadge`, `HeaderManageSlot`, `HeaderCredentialsButton`.

Moving a rendered case to them would mean building a new harness and rewriting the assertion against a different subject. That is a new test, not a move with an equivalent assertion. The pure-util candidates are listed in Follow-ups so a later change can add those unit specs with new cases and keep the view cases.

*Alternative:* retarget the `resolveHeaderActionVisibility` rows now, since it is a pure function. Rejected: about 40 Header cases assert rendered buttons through it. A util spec would duplicate rather than replace them, and the Header cases also prove the wiring.

### D2. Mock factories in a shared module; `vi.mock` calls stay per file

`vi.mock` is hoisted only within the file that calls it, so every new spec keeps one `vi.mock` line per mocked path. The factory body comes from the shared module:

```ts
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) =>
  (await import('./conversation-panel-view-mocks')).mockUiKit(importOriginal),
);
vi.mock('../../../context/ConversationsContext'); // automocks stay as they are
```

Every new file keeps the full mock set of its original file, not only the mocks its blocks seem to need. Dropping a mock would change what the component renders for the cases in that file.

The rules for the shared modules:

- **Hoisted state.** Every `vi.hoisted` value becomes an exported module-level singleton of the mocks module: `panelRenderCount`, `panelPropsLog`, `visibleIdsCallbacks`, `getShareRecipientsCount`, `deploymentsValue`, `mockUseIsMobile`, and `mockNavigate`, which today is a plain const that the `react-router` factory closes over. Tests import them, so reads and `.push`/`.current` writes stay verbatim.
- **What the mocks module may import.** Only `react`, `vitest` and types, plus `importOriginal` passed in as a parameter. It never statically imports a module that it also mocks, nor the component under test. This avoids circular mock initialization: for example, a chat-shared factory that dynamically imports a module statically importing chat-shared values.
- **What the fixtures module holds.** The values and helpers that do import app or lib modules, such as `vi.mocked(useConversations)` setup, `defaultProps` with `MessageRole`, and `renderPanel`, which renders `DetailsPanel`. It is imported normally by the specs, after their `vi.mock` lines are hoisted.
- **Outer setup.** The outer `beforeEach` body moves to an exported `setup…()` in the fixtures module. Each file's outer describe calls `beforeEach(setup…)` and keeps the same `afterEach`. ConversationMessageItem's afterEach is `vi.clearAllMocks()`.

*Alternative:* duplicate the full preamble in every file, as `ConversationView.*.spec.tsx` and `ConversationReloadConflict.spec.tsx` do today. Rejected: with 27 factories for ConversationPanelView, that is seven copies of about 480 lines that would drift.

### D3. The only edits allowed to moved code

Describe and `it` bodies move byte-for-byte except in the following cases. Each one is listed in the slice's task and is visible in `git diff --color-moved=zebra` as a non-moved line.

1. **Imports.** Each new file imports what its blocks use, and drops unused imports to satisfy `noUnusedLocals`.
2. **Module `let` state written by tests.** In ConversationMessageItem, `isMobileMock` (written at 4 sites) and `applicationVisualizersMock` (written at 14 sites) are module `let` variables that tests assign. An imported binding is read-only, so these two variables and their small factories (`@epam/ai-dial-chat-shared`'s `useIsMobile`, `useApplicationVisualizers`) stay inline in every ConversationMessageItem spec file, together with their `beforeEach` reset lines. This also keeps the chat-shared factory free of the circular import that D2 forbids. The `captured*` variables are written only by mock factories and reset in `beforeEach`, so the mocks module exports them with a `resetCapturedMessageItemProps()` that the setup calls.
3. **Lint directives.** An `eslint-disable` for a `testing-library/*` rule cannot move into a non-spec module. `eslint.config.mjs` loads that plugin only for `**/*.spec.ts(x)`, so the directive would report an unknown rule. In a helper module (`getImportFileInput`, the panel mock's `action.children` comment), the directive is dropped because the rule does not apply there. Directives inside moved test bodies stay.
4. **Sliced describes.** Where a describe is cut across files (`DetailsPanel`, both `Header` blocks, `ConversationMessageItem — inline citations`), each slice is re-wrapped in a describe with the same name. Header #1 cluster B is cut in two around the Publish case at 313. Both halves go to `primary-actions` and the Publish case goes to `publish`, so the cases inside a file keep their original relative order.
5. **Stale comments.** One comment in Header's arrangement block says "covered above". It becomes "covered in `Header.publish.spec.tsx`". No other comment changes.

### D4. Catalog test-helper modules are excluded from the lib program

`libs/catalog/tsconfig.lib.json` includes `src/**/*.ts(x)` and excludes only `*.spec`/`*.test`. A `tests/details-panel-mocks.tsx` would therefore be type-checked as lib source, and `vite-plugin-dts` would emit its declarations, which import `vitest` and Testing Library.

The fix:

- add `"src/**/tests/**"` to that `exclude`;
- add `"src/**/tests/**/*.ts"` and `"src/**/tests/**/*.tsx"` to `libs/catalog/tsconfig.spec.json` `include`, so `nx typecheck` still checks the helpers.

The catalog lib has no non-spec file under `tests/` today, so the exclude changes nothing else. `apps/chat` needs no change: its `tests/` helpers already follow the `context/tests/*-mock.ts` precedent.

> **Correction (review of #10154):** two statements here were wrong. `tsconfig.spec.json` in both projects inherits `composite` and `emitDeclarationOnly` from `tsconfig.base.json`, so the spec program does emit declarations, for `apps/chat` too. Every exported factory that spreads `importOriginal()` therefore has an explicit `ModuleMock` return type (`Promise<Record<string, unknown>>`), and catalog's `renderPanel` returns `RenderResult`. The tsconfig exclude was also only half of keeping `tests/` helpers out of the lib: `libs/catalog/eslint.config.mjs` now lists `{projectRoot}/src/**/tests/**` in `@nx/dependency-checks` `ignoredFiles`, as `libs/chat-hooks` does.

*Alternative:* name the helpers `*.spec-helpers.tsx`. Rejected: the exclude globs do not match that, and vitest's `include` would not either, so nothing would be gained.

### D5. How sameness is proven

The proof is per slice, from the project folder (`C:\tmp\f15\apps\chat` or `C:\tmp\f15\libs\catalog`, uppercase `C:`):

1. **Before the edit:** `npx vitest run <old spec> --reporter=json --outputFile=<scratch>/before.json`.
2. **After the edit:** `npx vitest run <new spec files> --reporter=json --outputFile=<scratch>/after.json`.
3. **Compare** with a scratch script (not committed):

   ```js
   const names = (f) => require(f).testResults
     .flatMap((r) => r.assertionResults.map((a) => [...a.ancestorTitles, a.title].join(' > ')))
     .sort();
   const [b, a] = [names(process.argv[2]), names(process.argv[3])];
   console.log(b.length, a.length, JSON.stringify(b) === JSON.stringify(a) ? 'SAME' : 'DIFF');
   ```

   It must print `135 135 SAME`, `102 102 SAME`, `182 182 SAME` or `145 145 SAME`, with every status `passed`.
4. **Count occurrences:** `grep -cE "^\s*it(\.each)?[(\x60]"` over the new files must equal the original occurrences (128 / 91 / 180 / 145).
5. **Confirm moves:** `git diff --color-moved=zebra --stat` and a skim of the diff, to confirm that only the D3 lines are non-moved.

### D6. Verification in the junctioned worktree

`node_modules` is a junction to the main checkout, and Nx is unreliable here. So each slice runs the following commands directly:

- **Tests:** `npx vitest run <files>` from the project folder.
- **Lint:** `npx eslint <touched files>` from `C:\tmp\f15`.
- **Typecheck:** use a git-ignored `<project>/out-tsc/tsconfig.typecheck.json` (`out-tsc` is in `.gitignore`):

  ```json
  {
    "extends": "../tsconfig.spec.json",
    "compilerOptions": {
      "noEmit": true, "composite": false, "declaration": false,
      "declarationMap": false, "emitDeclarationOnly": false
    },
    "include": ["../src/**/*.ts", "../src/**/*.tsx"],
    "references": []
  }
  ```

  Run `npx tsc -p out-tsc/tsconfig.typecheck.json` from the project folder and keep only lines starting with `src/`.

  - For `apps/chat`, also drop `TS6059` (rootDir). Those lines come from lib sources that resolve through the junction to `C:\projects\ai-dial-chat`, and are noise for this change.
  - The config is proven before use. A temporary `src/**/tests/zz-probe.spec.tsx` containing `const probe: number = 'x'` must be reported as `TS2322`; then the probe is deleted.
  - Both configs were proven this way while planning: on `b0800e1bb`, catalog reported only the probe, in 30 s, and chat reported only the probe plus TS6059 noise, in 80 s.
  - A config placed outside the repo checks nothing, so it is not used.
> **Correction (review of #10154):** this config hid exactly the errors CI found. With `noEmit` and `declaration: false` it never runs declaration emit, so TS2883/TS4023 on unnameable inferred types cannot appear. A verifying config keeps `declaration: true` and `emitDeclarationOnly: true` with an `outDir` outside the repo; in this worktree that reproduces the catalog errors, but not the chat ones, because `@epam/*` resolves to lib sources through the junction. The authoritative check is `npm exec nx run-many -t typecheck` in a normal checkout or CI.

- **Not run here:** `verify:full`, `nx typecheck` and the lib build run in CI. `apps/chat` specs resolve `@epam/*` through the junction to the main checkout, which is acceptable because no production file changes.

## Risks / Trade-offs

- **[Leaked mock implementations change meaning silently]**
  - The problem: in vitest 4, `vi.clearAllMocks()` keeps implementations, and these files do not set `restoreMocks`. A `mockResolvedValue` set in one describe therefore stays in force for every later describe in the same file. In ConversationPanelView, `getShareRecipientsCount` has no implementation until the revoke `beforeEach` runs. After it, blocks 17–20 see `{ recipientsCount: 1 }`. Once split, `unpublish` and `list` see "no implementation": the hook's `catch` swallows the TypeError (`useShareRecipientsCount`).
  - Mitigation:
    - Each new file must pass both alone and together with its siblings.
    - Per slice, grep for `mockResolvedValue|mockImplementation|mockReturnValue` outside `beforeEach` and list each describe that consumes a value set by an earlier describe of the original file.
    - If a moved case passes only by accident, or fails, give it the original value in its own describe's `beforeEach`. That is a D3-style recorded edit and never an assertion change.
- **[Runtime grows with the file count]** Each file pays module setup again (about 3–5 s of transform and import per apps/chat file). Mitigation: record the wall clock per slice. If a project's suite grows by more than about 30 %, merge the two smallest groups of that subject. `DetailsPanel.shell` (about 140 lines) is the first candidate. Report the numbers in the slice's task.
- **[Shared mocks module grows into a god-fixture]** Mitigation: one mocks and one fixtures module per subject, never shared across subjects. Factories are only moved, never generalized.
- **[Spec references to the deleted files]** Eight main specs cite the old files. The delta specs update all of them, and `npm run validate:specs` (a PR gate) fails on any reference that is missed.
- **[Header cluster boundaries]** Cluster B is interleaved with a Publish case, and Header #2 declares `makeSharedItem` between `it`s. Mitigation: D3 item 4 and the fixtures module. The name diff catches a dropped case.
- **[Future audit re-merges the family]** The refactoring-audit collector proposes merging only families of 400 lines or fewer. Every family here is over 2,000 lines, so the families are Keep (SKILL.md: "Never re-merge a family that a previous spec split produced").

## Migration Plan

Four independent commits on one branch, in this order:

1. Header, the simplest file: no hooks, 5 mocks. It also carries the D4 tsconfig edit.
2. DetailsPanel.
3. ConversationMessageItem, which has the `let`-state edit.
4. ConversationPanelView, which has the most hoisted state and the leaked-implementation risk.

Rollback: revert a slice commit.

## Follow-ups (out of scope, recorded, not done)

1. **Split `Conversation.spec.tsx` together with `ConversationReloadConflict.spec.tsx`.** They share 21 `vi.mock` factories. A single `conversation-page-mocks.tsx` would serve both. The proposed groups are loader (11), read state (13), sidebar and title (8), composer hand-off (10) and view (11). About 35 of its 53 cases overlap the F12 hook specs in `apps/chat/src/hooks/conversation/tests/`, but they add route-switch integration value, so they are kept.
2. **Unit specs for extracted units that have none:**
   - `resolveHeaderActionVisibility` (`libs/catalog/src/utils/details-header-actions.ts`), `useManageActions`, `useRecipientsCount`, `LimitStatusBadge`;
   - `resolveUnpublishFolder`, `defaultCredentialsManagementTitle`, `defaultDeleteApiKeyConfirmMessage`, `getDetailsPanelCssVars` (`libs/catalog/src/utils/details-panel.ts`), `getCatalogMarkdownLabels`;
   - `getSignedInLevel` and `findContentNodeName`, which have no describe in their util specs;
   - `useConversationTransfer`, `useConversationEditDialogs`, `useConversationSharingDialogs`, `useConversationRowActions`, `ConversationPanelMenu`;
   - `useMessageCitations`, `useMessageAttachments`, `useGroupedVisualizer`, `MessageStreamError`, `getMessageStarterProps`, `resolveMarkdownUrl`, `isStageAttachmentDownloadable`.

   Add new cases there. Do not move the view cases.
3. **Overlap to review later (all kept):**
   - **Duplicate-shaped pairs:**
     - ConversationPanelView visible-ID priority ↔ `useVisibleConversationIdsReporter.spec.ts`;
     - one row per scheduled task ↔ `scheduled-task-grouping.spec.ts`;
     - mark viewed ↔ `useActiveConversationSync.spec.ts`;
     - revoke recipient count ↔ `useShareRecipientsCount.spec.ts` and `deriveConversationRowActionState.spec.ts`;
     - unpublish history ↔ `useConversationPublishHistory.spec.ts`;
     - UI feature gates and the overflow trigger ↔ `ConversationPanelViewSidebar.spec.tsx`.
   - **Same-assertion pairs at the util layer:**
     - ConversationMessageItem Copy ↔ `build-message-actions.spec.ts`;
     - citation page label ↔ `citation-labels.spec.ts`;
     - stage normalization ↔ `libs/chat-hooks` `stage.spec.ts`;
     - DetailsPanel credentials opt-in and banner ↔ `toolset-credentials.spec.ts`;
     - tab sets ↔ `details-tabs.spec.ts`;
     - Header OAuth ↔ `toolset-credentials.spec.ts`.
4. **Make leaked mock state explicit.** Each describe would set what it consumes in its own `beforeEach`, or the projects would adopt `mockReset` in `beforeEach`. That is a separate test-hygiene change.

## Open Questions

- Is the D4 tsconfig edit acceptable inside a `test(catalog)` commit, or should it be its own `chore(catalog)` commit in slice 1? The plan puts it in its own commit within slice 1.
- Should the size cap be enforced by a lint or collector check? It is not proposed here. The audit collector already reports the largest specs.
