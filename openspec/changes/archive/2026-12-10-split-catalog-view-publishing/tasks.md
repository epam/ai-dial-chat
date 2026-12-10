## Slicing strategy

Risk first, then vertical:

- **Slice 1 (publish wiring)** goes first. It has the most coupling: hook order and dependencies between the moved calls.
- **Slices 2 (labels) and 3 (edit and credentials adapters)** are mechanical and independent of each other.

Each slice moves code verbatim, leaves `CatalogView.spec.tsx` and `CatalogView.publish.spec.tsx` unmodified and green, and is one commit. The change adds no translation key, UI, RTL surface, feature flag, endpoint or docs page, so there are no i18n, RTL, feature-flag, OpenAPI or docs tasks. Findings outside the scope go to section 5.

## Standard checks

**Worktree.** `C:\tmp\f20` has a junctioned `node_modules`, so never run `nx`, `npm install` or `npm ci` there.

**`<scratch>`** is `C:/Users/PalinaKryvasheyeva/AppData/Local/Temp/claude/3435ff383a8556b9/a288437a-62a5-487b-b273-e64431bdd926/scratchpad`.

**Tests** run from `apps/chat`:

```sh
node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run --config vite.config.mts <files> --reporter=json --outputFile=<scratch>/f20-<step>.json
```

Compare runs by test name with `compare-names.cjs`. The full run is sharded into 3.

**Typecheck:** `tsc` on the git-ignored `apps/chat/out-tsc/tsconfig.typecheck.json`. Ignore TS6059, TS6196 and TS4113.

**Lint:** ESLint from `apps/chat` on the touched files.

**Commits:** explicit pathspecs. Each commit body ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## 0. Baseline

- [x] 0.1 Record the baseline:
  - the full `apps/chat` run, by name;
  - the two page specs on their own;
  - the typecheck error count.

  Baseline at `d0045272d`: `apps/chat` 5275 tests, all passing; the `CatalogView/tests` specs 122; typecheck 0 errors. Run Vitest from `C:`, not `c:`: with a lower-case drive letter the module graph loads twice and `vi.mock` stops applying.

## 1. Slice 1: `useCatalogPublishController` (design D2, D6)

- [x] 1.1 Create `apps/chat/src/hooks/catalog/useCatalogPublishController.ts`, with JSDoc on the hook explaining why it exists. Move these verbatim, in their current order:
  - the `publishOpenItem` state and `publishEntityType`;
  - the `useOrgUnitFolderGuards`, `usePublishFolders`, `usePublishErrorNotification` and `useCatalogPublishing` calls;
  - `hasUnpublishableItemOpened`, `getPublishHistoryAndLoadRights`, the `useUnpublishDirectCheck` call and `isUnpublishDirect`;
  - `useOrgUnitsContext`, `useFeatureFlag('orgUnitsEnabled')`, `usePublishAccessRulesEnabled` and `publishAccessRulesLabels`;
  - `getPublishDirectAvailabilityFor`, `canPublishDirectlyTo` and `getPublishDirectUnavailableNote`;
  - `handlePublishOpenChange` and the `useResourceVersionHistory` call;
  - the default author from `useUserProfile`.
- [x] 1.2 In the same hook, memoize the values that are inline in JSX today:
  - `resolvePublishDependenciesLabels` and `resolvePublishApprovalLabels` as `useCallback` on `[t]`;
  - `getPublishDisabledReason` as `useMemo` over `toPublishDisabledReason(getPublishFolderReason)`;
  - `publishLabels` as `useMemo` on `[t, publishAccessRulesLabels]`;
  - `ruleSourceOptions` and `onFetchExistingRules` with their current conditions.

  Return one `useMemo` object typed as `Pick<CatalogProps, …>`, whose keys are the `Catalog` prop names. `getPublishHistory` is the rights-loading wrapper.
- [x] 1.3 In `CatalogView.tsx`, call the hook after `useCatalogItemActions` and spread its result on `<Catalog>`. Remove the imports that are now unused. Relative imports stay extensionless.
- [x] 1.4 Add unit tests in `apps/chat/src/hooks/catalog/tests/useCatalogPublishController.spec.tsx`. Use `renderHook` and mock the same module paths as `CatalogView.publish.spec.tsx`. Cover:
  - the direct-unavailable note for a folder reference, for missing dependency types, and `undefined` when none are missing;
  - `canPublishDirectlyTo` is false while `orgUnitsEnabled` is off;
  - the guards and the version history are inactive in selector mode and while no panel is open, and active after `onPublishOpenChange(true, item)`;
  - the unpublish-rights check turns active only after a history with folders for an unpublishable item;
  - `ruleSourceOptions` and `onFetchExistingRules` are `undefined` while access rules are off;
  - `publishLabels` keeps its identity across a re-render with the same `t`.
- [x] 1.5 Verify:
  - the new spec and both page specs pass, the page specs with the same names as the baseline;
  - typecheck and lint pass.

  Commit.

## 2. Slice 2: `useCatalogViewLabels` (design D3)

- [x] 2.1 Create `apps/chat/src/hooks/catalog/useCatalogViewLabels.tsx`, following `apps/chat/src/hooks/projects/useProjectViewLabels.ts`.
  - Input: `{ availableTabIds, isUsagePageHidden }`.
  - It calls `useTranslation` and derives `searchPlaceholder` with `getCatalogSearchPlaceholder`.
  - It returns `{ titles, detailsTexts, detailsLimitsFooterNote }`, each in its own `useMemo`.

  Move every key, `<Trans>` element and `ToolsetAuthenticationType`/`CredentialsLevel` branch verbatim.
- [x] 2.2 In `CatalogView.tsx`:
  - replace the inline `titles`, `detailsTexts` and `detailsLimitsFooterNote` with the hook's values;
  - hoist the static `styles` object to a module constant;
  - drop the `searchPlaceholder` memo;
  - drop the imports only the labels used.
- [x] 2.3 Add unit tests in `apps/chat/src/hooks/catalog/tests/useCatalogViewLabels.spec.tsx`. Cover:
  - `titles` and `detailsTexts` keep their identity across a re-render with unchanged inputs;
  - a `t` change returns new objects;
  - the search placeholder names only the available tabs;
  - `detailsLimitsFooterNote` is `undefined` while the usage page is hidden, and otherwise renders a link to the usage page (query it by role `link`);
  - a credentials title picks the API-key text for `ToolsetAuthenticationType.ApiKey`.
- [x] 2.4 Verify as in 1.5. Commit.

## 3. Slice 3: `useCatalogEditController` (design D4)

- [x] 3.1 Create `apps/chat/src/hooks/catalog/useCatalogEditController.ts`. Move these verbatim:
  - `toolsetCredentialsLabels`, `toolsetRepair` and the `useCatalogToolsetCredentials` call;
  - `catalogEditUrls`, `catalogEditNavigationLabels` and `handleDeleteSuccess`;
  - the `useCatalogCreationPermissions` and `useCatalogEditNavigation` calls;
  - the imports of `loginToolset`, `logoutToolset`, `getToolset`, `repairToolset` and `deleteToolset` (`apps/chat/src/server-api/toolsets.ts`), `deletePrompt` (`apps/chat/src/server-api/prompts.api.ts`), `deleteSkill` (`apps/chat/src/server-api/skills.api.ts`) and `deleteApplication` (`apps/chat/src/server-api/applications.ts`).
- [x] 3.2 In `CatalogView.tsx`, call the hook after `useCatalogSharing` and pass its handlers to `Catalog`. Confirm that `CatalogView.tsx` has no import from `../../server-api/` left.
- [x] 3.3 Add unit tests in `apps/chat/src/hooks/catalog/tests/useCatalogEditController.spec.tsx`. Cover:
  - deleting a starred item removes it from favourites;
  - deleting an unstarred item calls no `toggleFavorite`;
  - a failing favourite cleanup still reports the delete success;
  - the edit URL for a quick app carries the schema and app id;
  - the create options respect `canCreateType`;
  - repair calls `repairToolset` through the library hook.
- [x] 3.4 Verify as in 1.5. Commit.

## 4. Close

- [x] 4.1 Check the acceptance criteria in `proposal.md`:
  - `CatalogView.tsx` is under 650 lines and has no `server-api` import;
  - the full `apps/chat` run matches the baseline names plus the new hook specs;
  - typecheck is clean.
- [x] 4.2 Run `npm run validate:specs` and `openspec validate split-catalog-view-publishing --strict`. Commit the change folder.
- [ ] 4.3 Run the five-axis review (`code-review-and-quality` skill) on the diff before merge.
  - Not run before archiving (archived 2026-12-10 at the user's request); the review happens on PR #10270.

Result: `CatalogView.tsx` 1351 → 551 lines with no `server-api` import. Full `apps/chat` run: 5301 tests, all passing — the 5275 baseline names plus 26 hook-spec cases (12 publish controller, 8 labels, 6 edit controller); the 122 `CatalogView/tests` cases `SAME` after every slice; the translation keys used by `CatalogView.tsx` and the hooks equal the original file key for key. Typecheck: 0 errors in the changed code; two `UsePublishDependenciesResult` errors in `PublishConversationPanelContainer`/`PublishProjectPanelContainer` come from uncommitted work in the main checkout leaking through the `node_modules` junction and are not part of this branch.

## 5. Follow-ups (do not implement here)

- [x] 5.1 Record in the local refactoring plan:
  - a separate change for `libs/catalog/src/components/Catalog/Catalog.tsx` (the filter pipeline and the details-panel state into lib-internal hooks);
  - leave `libs/publish-panel/src/components/PublishPanel/PublishPanel.tsx` unless it keeps growing (design D1).
- [x] 5.2 Record the page-level tests in `CatalogView.spec.tsx` that duplicate the new hook specs, for the `refactoring-audit` test-cleanup mode.
  - Recorded 2026-12-10 in the local plan (F20). Candidates: in `CatalogView.spec.tsx`, the access-rules pair ("offers access rules from the client config while they are enabled" / "offers no access rules while they are disabled"), the Limits footer pair, and the favourite-cleanup cases ("removes a deleted prompt from favourites", "removes a deleted skill from favourites", "leaves favourites untouched when the deleted skill was not starred"); in `CatalogView.publish.spec.tsx`, "never publishes directly while the orgUnitsEnabled flag is off". They still pass and stay until the test-cleanup pass decides.
