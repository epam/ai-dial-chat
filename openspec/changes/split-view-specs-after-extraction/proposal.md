## Why

Four view specs are much larger than the views they cover. This is item F15 of the 2026-11 refactoring audit (P2), which notes: "View specs still test extracted logic through the view". Measured on `b0800e1bb`:

| Spec | Lines | `it` occurrences | Executed | Runtime (vitest `duration`) |
| --- | --- | --- | --- | --- |
| `apps/chat/src/components/ConversationPanel/tests/ConversationPanelView.spec.tsx` | 3323 | 128 | 135 | 8.2 s |
| `libs/catalog/src/components/Details/tests/DetailsPanel.spec.tsx` | 3338 | 180 | 182 | 24.1 s |
| `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.spec.tsx` | 2982 | 91 | 102 | 9.4 s |
| `libs/catalog/src/components/Details/Header/tests/Header.spec.tsx` | 2353 | 145 | 145 | 7.4 s |

Each was the characterization suite for an earlier split:

- `split-conversation-panel-view`;
- `split-catalog-details-panel`;
- `split-conversation-view`.

Those changes required the suites to pass *byte-identical* so that they could prove the code moves. The production code now sits in focused hooks and sections, but each spec is still one file, organized in the order it grew:

- A change to one concern means scrolling past 2,000–3,000 lines of unrelated cases.
- Everything shares one 300–635-line preamble of `vi.mock` factories.
- A failing run cannot be narrowed to a concern by file name.

The byte-identical constraint did its job when those splits landed and now blocks nothing, so this is the time to reorganize.

## What Changes

**Test-only change.** No production module, i18n key, prop or behavior changes.

Each of the four specs is split verbatim into per-concern spec files in the same `tests/` folder:

- Every top-level and nested `describe` block keeps its name and nesting.
- Every `it` keeps its name and body.
- Each new file re-wraps its blocks in the original outer `describe` name, so full test names (describe chain plus `it`) stay identical.
- The mock factories, hoisted mock state, constants and render helpers move to shared modules next to the specs. This follows the repo's shared-mock pattern in `apps/chat/src/context/tests/app-config-context-mock.ts`, where a spec calls `vi.mock(path, async () => import('./shared-mock'))`.

| Original spec | New files (`tests/`) | Shared modules |
| --- | --- | --- |
| `ConversationPanelView.spec.tsx` | `ConversationPanelView.{list,row-actions,edit-dialogs,header-menu,transfer,sharing,unpublish}.spec.tsx` | `conversation-panel-view-mocks.tsx`, `conversation-panel-view-fixtures.tsx` |
| `ConversationMessageItem.spec.tsx` | `ConversationMessageItem.{content,actions,citation-preview,citation-identity,stages,visualizers,stream-error}.spec.tsx` | `conversation-message-item-mocks.tsx`, `conversation-message-item-fixtures.ts` |
| `DetailsPanel.spec.tsx` | `DetailsPanel.{publish-target,publish-sub-view,unpublish,content-files,tabs,shell,credentials,confirmation}.spec.tsx` | `details-panel-mocks.tsx`, `details-panel-fixtures.tsx` |
| `Header/tests/Header.spec.tsx` | `Header.{primary-actions,publish,manage-menu,revoke-access,credentials,action-surfaces}.spec.tsx` | `header-mocks.tsx`, `header-fixtures.ts` |

Every original file is deleted in the same commit that creates its replacements. The executed count and the multiset of full test names are equal before and after, compared from vitest JSON reports. No case is deleted, weakened or retargeted.

`libs/catalog/tsconfig.lib.json` excludes `src/**/tests/**`, and `libs/catalog/tsconfig.spec.json` includes it. Without that, the new test-helper modules (which import `vitest` and Testing Library) would be type-checked as lib sources and emitted as declarations. This is the one non-spec file edit, and it touches build configuration only.

`apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx` (1663 lines, 53 tests) is **not** in scope. It does map onto the F12 hook seams. However, it is the smallest candidate, its 21 `vi.mock` factories make the per-file overhead high, and its sibling `ConversationReloadConflict.spec.tsx` repeats the same mocks. Both should share one harness in a follow-up (design "Follow-ups").

## Non-goals

- Retargeting cases to the extracted hooks' own specs. Most extracted units here have no spec at all, so a retarget would mean writing new tests rather than moving existing ones. Candidates are listed as follow-ups.
- Removing cases that overlap existing unit specs. They are listed as follow-ups and kept.
- Changing any assertion, mock behavior or test name, beyond the mechanical edits that design D3 allows.

## Alternatives considered

- **(a) Verbatim split by concern with shared mock modules (chosen).** It is mechanically checkable: same names, same count, `git diff --color-moved`. It is the same shape as `split-use-dial-file-mutations` slices 2–5.
- **(b) Retarget extracted-logic cases to hook/util specs.** This produces smaller view specs, but each move needs a new harness and an equivalent assertion against a different subject, so the result is new tests and a review burden per case. Rejected for this change and deferred per case.
- **(c) Leave as is, and only add `describe` navigation comments.** Rejected: it fixes neither file size nor the shared preamble.

## Acceptance criteria

- Each original spec file is gone, and its replacements pass from the project folder with `npx vitest run`.
- For each original file, the executed count (135 / 102 / 182 / 145) and the sorted list of full test names from `--reporter=json` are identical before and after.
- No new file exceeds about 700 lines, and each shared module stays under about 500.
- `npx eslint` is clean on every touched file. A typecheck that is proven to report errors is clean for every touched file.
- `npm run validate:specs` and `openspec validate split-view-specs-after-extraction --strict` pass.

## Rollback

There is no runtime surface. Revert the slice commit to restore the original spec. Slices are independent, one per original file.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `conversation-panel-view-decomposition`: "Existing panel specs pass unchanged" and the `getActions`-stability scenario name the per-concern files. A new requirement states how the view specs are organized.
- `conversation-view-decomposition`: the "pass unchanged" scenario names the `ConversationMessageItem.*.spec.tsx` files. A new requirement states how the item specs are organized.
- `catalog-details-decomposition`: "The split preserves behavior and the public API" no longer requires the two specs to stay byte-identical. A new requirement states how the panel and header specs are organized.
- `conversation-panel-header-menu`, `conversation-rename`, `conversation-unshare-flow`, `conversation-revoke-share-flow`, `share-revoke-access`: their test requirements cite `ConversationPanelView.spec.tsx`, `DetailsPanel.spec.tsx` or `Header.spec.tsx` by path. They are updated to the file that now holds those cases. Otherwise `npm run validate:specs` fails on the deleted paths.

## Impact

- **Test files:** `apps/chat/src/components/ConversationPanel/tests/`, `apps/chat/src/components/ConversationView/tests/`, `libs/catalog/src/components/Details/tests/`, `libs/catalog/src/components/Details/Header/tests/`.
- **Config:** `libs/catalog/tsconfig.lib.json` and `libs/catalog/tsconfig.spec.json` (the `tests/**` include/exclude).
- **Production code:** none.
- **i18n:** no new strings.
- **Libs:** `libs/catalog` gains test-only modules, which never enter the build or the public API. No host knowledge is involved.
- **CI:** the number of test files grows by 24. Total runtime is expected to stay within noise, since per-file module setup is paid once per file instead of once in total. This is measured per slice.
