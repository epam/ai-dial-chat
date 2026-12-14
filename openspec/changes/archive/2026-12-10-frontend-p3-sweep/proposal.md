## Why

The local refactoring plan has two P3 frontend items left: F19 (small structural fixes) and F22 (dead-code questions that F21 could not settle alone). Each one is small. Doing them together closes both items in one PR.

Every item was checked against `origin/development` at `a5ef4f3a2`:

- **F19.1.** `libs/catalog/src/components/Details/hooks/useDetailsConfirmation.tsx` (473 lines) branches on `DetailsConfirmationKind` twice: once to run the action (`:147`) and once to build the copy (`:244`).
  - Adding a kind means editing both switches, and nothing makes the compiler check that a kind has both parts.
  - The same four-line reset of the pending state is written out four times (`:140`, `:186`, `:201`, the `item.id` effect at `:89`).
- **F19.2.** `apps/chat/src/hooks/attachment/usePdfPreviewLoader.ts:43` is the only `fetch(` in `apps/chat/src` outside `server-api/` and tests. Every other HTTP call goes through `apps/chat/src/server-api/` (for example `auth.api.ts:23` `logout`).
- **F19.3.** `libs/usage-dashboard/src/utils/model-limits.ts` holds two five-case switches over `ModelLimitStatus` that only pick a value. A lookup table states the same mapping more directly.
- **F19.4.** `libs/chat-hooks/src/scheduled-task/scheduled-task-display.ts` is out of scope, though the audit listed it:
  - Its schedule-label switch (`:210`) runs different logic per kind, so it is not a lookup.
  - `toRunStatus` (`:309`) is a switch on purpose: its comment says a module-level map would read the scheduled-tasks enum when the module is imported (cold load).
  - The plan item is closed as "not applicable" with this reason.
- **F22.1, `ButtonsI18nKeys.Apply` and `Clear`.** Knip reports them unused. The main spec `catalog-mobile-browse-settings` still says `CatalogView` translates a Clear/Apply footer with them.
  - The code is right. #10066 (merged 2026-11-27) replaced the footer with a "Clear all" header button, `CatalogView.tsx:1056` passes `clearAll: t(CatalogI18nKeys.FilterClearAll)`, and no file reads either member.
  - That PR's change, `catalog-topic-filter-and-folders`, was never archived. Its delta already removes the footer from the spec. Only its final verification task is open.
  - So the members and their `en.json` keys are dead, and the spec is stale only until that change is archived.
- **F22.2, the 13 `UsageI18nKeys` "mirrors."** `apps/chat/src/constants/i18n-keys/usage.ts` has nine members with no reference and four referenced only from tests.
  - They are not dead. `chat-hooks` calls `t()` with the same key strings through `USAGE_DATA_I18N_KEYS` (`libs/chat-hooks/src/usage/map-usage-data-to-dashboard.ts:30`) and the model-limits keys. The app enum is the app-side registry of those `en.json` keys.
  - Knip cannot see that link, so it reports them on every run.
- **F22.3, root `monaco-editor` and `@monaco-editor/react`.** No source file imports them, and the `apps/chat` production bundle contains no Monaco code.
  - The installed `@epam/ai-dial-ui-kit` is 0.17.7. Its 0.16.0 migration guide says Monaco is no longer an optional peer, and the kit's `package.json` does not name it.
  - They are kept only because `UI_KIT_EDITOR_PEERS` (`libs/chat-hooks/e2e-fixtures/fixtures.mjs:101`) lists them for the packed consumer fixtures. That list's comment describes the pre-0.16 kit, and the fixtures read their versions from `package-lock.json`.
- **F22.4, `ApiEndpoints.MODELS`.** `apps/chat/src/server-api/base.ts:10` is referenced only by `server-api/tests/base.spec.ts:595`. Models are listed through the generated client.
- **F22.5, `toRootToken`.** `libs/publish-panel/src/utils/folder-destination.ts:17` is exported, but only its own file uses it, and the lib's `src/index.ts` does not re-export it.
- **F22.6, `@nx/devkit`.** `tools/module-boundaries.spec.mjs`, `tools/publish-lib.mjs`, `tools/test-partition.mjs` and two more `tools/*.spec.mjs` import it, but the root `package.json` does not declare it. It resolves only as a transitive dependency of `nx`.

## What Changes

- **Archive `catalog-topic-filter-and-folders`** first. Its code shipped in #10066; archiving merges its delta, so the `catalog-mobile-browse-settings` spec stops citing the Apply/Clear footer.
- **`useDetailsConfirmation`:** one `Record<DetailsConfirmationKind, …>` entry per kind, holding the action runner and the copy builder, plus one `resetPendingConfirmation` helper.
  - The hook's return value is unchanged.
  - The panel's behaviour, copy, variants and callback order are unchanged.
  - Nothing new is exported from `@epam/ai-dial-catalog`.
- **PDF preview fetch:** move the HTTP call to a new `apps/chat/src/server-api/pdf-preview.api.ts`. `usePdfPreviewLoader` keeps the origin policy (which origins get browser credentials) and calls the adapter.
- **Lint guard for app `fetch`:** a `no-restricted-globals` rule bans bare `fetch` in `apps/chat/src` outside `server-api/` and specs. Today the PDF loader is the only offender, so after the move the rule keeps it that way.
- **`model-limits.ts`:** both switches become `Record<ModelLimitStatus, …>` tables. Same results, same exports.
- **Remove dead code:**
  - `ButtonsI18nKeys.Apply`, `ButtonsI18nKeys.Clear`, and the `buttons.apply` and `buttons.clear` keys in `apps/chat/src/i18n/locales/en.json`;
  - `ApiEndpoints.MODELS`, its spec assertion, and its `docs/architecture.md` row;
  - the `export` on `toRootToken`;
  - root `monaco-editor` and `@monaco-editor/react`, and the two Monaco names in `UI_KIT_EDITOR_PEERS`, whose comment is updated.
- **Declare `@nx/devkit`** as a root `devDependency` at the version the lockfile already installs.
- **`UsageI18nKeys`:** mark the 13 mirror members for Knip with a comment that names their `chat-hooks` source, so Knip stops reporting them. They are not deleted.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `frontend-code-conventions`: adds "App HTTP calls go through `server-api`", with the lint rule that enforces it.

`catalog-mobile-browse-settings` changes through the archived change's own delta, not through this one.

## Non-goals

- No change to `scheduled-task-display.ts` (see Why, F19.4).
- No fix for Knip's `--production` reachability gap across the libs. That is B23.
- No other `ButtonsI18nKeys` or `UsageI18nKeys` cleanup, and no locale other than `en.json` (it is the only locale file).
- No change to which origins get credentials when a PDF preview is fetched.

## Acceptance criteria

- `useDetailsConfirmation` has no `switch`. A kind missing from the table is a type error. Every `libs/catalog` Details spec passes with the same test names as the baseline.
- The only `fetch` in `apps/chat/src` outside tests is under `server-api/`. ESLint reports a bare `fetch` added to a hook. The `usePdfPreviewLoader` spec keeps its cases and passes.
- `model-limits.ts` has no `switch`, and the usage-dashboard specs pass unchanged.
- No source file names `ButtonsI18nKeys.Apply`, `ButtonsI18nKeys.Clear`, `ApiEndpoints.MODELS` or `monaco`, except the `FORBIDDEN_PACKAGES` guard in `reusable-workflow-exports.spec.ts`. `en.json` has no `buttons.apply` or `buttons.clear` key.
- The `package-lock.json` diff only removes Monaco packages that nothing else depends on and adds the root `@nx/devkit` entry.
- Knip no longer reports the 13 `UsageI18nKeys` members, `toRootToken`, or `@nx/devkit` as unlisted.
- `validate:docs`, `validate:specs` and `openspec validate --strict` pass. The full `apps/chat` run gives the same test names as the baseline, and the catalog, usage-dashboard and publish-panel runs do too.

## Alternatives considered

- **Keep F19 and F22 as two PRs.** Rejected: both are small, and the user asked for one PR.
- **Turn the `scheduled-task-display.ts` switches into tables anyway.** Rejected: it would break the cold-load guarantee its comment records.
- **Delete the 13 `UsageI18nKeys` mirrors.** Rejected: they are the app's registry of keys that `chat-hooks` translates, and their `en.json` entries are live.
- **Keep the Monaco packages as insurance.** Rejected: the kit no longer asks for them, and keeping them installs `monaco-editor` (102 MB in `node_modules`) for nothing.

## Rollback

Not breaking. No public lib export, endpoint or user-visible string changes. The removed `en.json` keys are never rendered. Revert the commits; the lockfile revert restores Monaco.

## Impact

- **Code:**
  - `libs/catalog/src/components/Details/hooks/useDetailsConfirmation.tsx`;
  - `apps/chat/src/hooks/attachment/usePdfPreviewLoader.ts` and a new `apps/chat/src/server-api/pdf-preview.api.ts`;
  - `libs/usage-dashboard/src/utils/model-limits.ts`;
  - `libs/publish-panel/src/utils/folder-destination.ts`;
  - `apps/chat/src/constants/i18n-keys/{buttons,usage}.ts`;
  - `apps/chat/src/server-api/base.ts`;
  - `apps/chat/src/i18n/locales/en.json`;
  - `libs/chat-hooks/e2e-fixtures/fixtures.mjs`.
- **Config:** `eslint.config.mjs`, root `package.json` and `package-lock.json`.
- **Docs and specs:** `docs/architecture.md` (the `ApiEndpoints` table); the archive of `catalog-topic-filter-and-folders`.
- **Shared libs:** `libs/catalog`, `libs/usage-dashboard` and `libs/publish-panel` change internals only. Their public API, props and host integration are unchanged, and no host knowledge moves into a lib. The PDF fetch adapter stays at the app edge.
- **i18n:** no new strings. Two unused `en.json` keys are removed.
- **Loading skeletons:** none. No surface that loads server data changes.
