## Context

`apps/chat/src/components/CatalogView/CatalogView.tsx` (1351 lines at `d0045272d`) is the only host of `Catalog` from `libs/catalog`. It renders the Catalog page and, with `isSelectorMode`, the agent, prompt and skill pickers. It is exported as `memo(CatalogView)`.

An earlier split (archived `2026-09-07-extract-catalog-view-hooks`) moved the handlers into six hooks. The component regrew because the wiring around them, and every translated string, stayed inline. The function body today, grouped by concern:

| Group | What is in `CatalogView` today | Lines |
| --- | --- | ---: |
| **Imports** | 128 lines, of which about 45 are used only by the groups that move | 128 |
| **Data sources** | `useTranslation`, `useLanguage`, `useNavigate`, `useSearchParams`, `useNotification`, `useOperationNotification`, `useUser`, `useUserProfile`, `useAppConfig`, `useDeployments`, `useFavoriteApplications`, `useCatalogSortFilterPreference`, eleven `useUiFeature`/`useFeatureFlag` reads, `usePrompts`, `useSkills`, `useSkillArchiveImport` | 110 |
| **View state** | `itemId` param handling (two effects), the loading flags, `folderRoots`, the two load-error effects, the `useCanEditUnitEntity` callbacks fed to `useCatalogItems`, `useCatalogItems`, `useCatalogActiveTabPreference`, `searchPlaceholder`, `renderCredentials` | 140 |
| **Publish** | `publishOpenItem`, `publishEntityType`, `useOrgUnitFolderGuards`, `usePublishFolders`, `usePublishErrorNotification`, `useCatalogPublishing`, `hasUnpublishableItemOpened` with `getPublishHistoryAndLoadRights`, `useUnpublishDirectCheck` with `isUnpublishDirect`, `useOrgUnitsContext` and `orgUnitsEnabled`, `usePublishAccessRulesEnabled` with `publishAccessRulesLabels`, `getPublishDirectAvailabilityFor`, `canPublishDirectlyTo`, `getPublishDirectUnavailableNote`, `handlePublishOpenChange`, `useResourceVersionHistory`. In JSX: the inline `resolvePublishDependenciesLabels`/`resolvePublishApprovalLabels`, `getPublishDisabledReason={toPublishDisabledReason(…)}`, `ruleSourceOptions`, `onFetchExistingRules` and `publishLabels={{…}}` | 162 + 76 JSX |
| **Edit and credentials adapters** | `toolsetCredentialsLabels`, `toolsetRepair` (`repairToolset` and its labels), `useCatalogToolsetCredentials` (`loginToolset`, `logoutToolset`, `getToolset`), `catalogEditUrls`, `catalogEditNavigationLabels`, `handleDeleteSuccess`, `useCatalogCreationPermissions`, `useCatalogEditNavigation` (`deletePrompt`, `deleteToolset`, `deleteSkill`, `deleteApplication`) | 195 |
| **Other handlers** | `useCatalogItemActions`, `useCatalogSharing` | 40 |
| **Labels (JSX)** | `styles`, `titles={{…}}` (including `folders`, `browseSettings`, `tabLabels`), `detailsLimitsFooterNote` (`<Trans>` plus `<Link to={ROUTES.Usage}>`), and `detailsTexts={{…}}` (about 130 keys, seven `<Trans>` confirm messages, the `ToolsetAuthenticationType`/`CredentialsLevel` branches, the repair copy) | 340 |
| **Rest of JSX** | `SkillArchiveUploadDialog`, `LiveRegion`, the remaining `Catalog` props, `shareOverlay` | 130 |

Constraints:

- **The page specs must pass unmodified.** `CatalogView.spec.tsx` (2588 lines) and `CatalogView.publish.spec.tsx` (783 lines) exercise all of this through the rendered page. They mock by module path: `server-api/*`, `hooks/publish/*` and the contexts.
- **Memoize object props.** `.claude/rules/bundle-performance.md` says object props passed to a memoized component should be memoized. `Catalog` itself is not `memo`, but its children (cards, the details panel, `MarkdownRenderer`) are.
- **Worktree.** The change is applied in a worktree whose `node_modules` is a junction. Tests run with Vitest directly, typecheck with `tsc` on git-ignored configs, and lint with ESLint from `apps/chat`. CI runs `nx`.

## Goals / Non-Goals

**Goals:**

- `CatalogView.tsx` reads as composition (data sources, then hooks, then JSX) and is under 650 lines. The estimate after the move is about 590.
- One owner per concern, each testable without rendering the page.
- No `server-api` import in `CatalogView.tsx`.
- No observable change: the same props to `Catalog`, the same strings, the same calls with the same arguments, and the same order of hook calls.

**Non-Goals:**

- Any change in `libs/*`, including `Catalog.tsx` and `PublishPanel.tsx` (D1).
- Rewriting the six existing hooks, or the specs that describe the catalog's user-facing behaviour.
- Splitting `CatalogView.spec.tsx`.
- New translation keys, new UI or new endpoints.

## Decisions

### D1. Scope: app-side only; `Catalog.tsx` and `PublishPanel.tsx` stay out

`libs/catalog/src/components/Catalog/Catalog.tsx` (1206 lines) and `libs/publish-panel/src/components/PublishPanel/PublishPanel.tsx` (854 lines) are also large. They stay out for three reasons:

- Splitting them changes lib internals that ship as packages. That needs the `libs.md` README and exports review and its own test strategy.
- The app split alone meets the F20 goal and fits in one PR.
- Mixing a lib-isolation review into an app refactor doubles the risk.

Follow-up: a separate `split-catalog-component` change (the filter pipeline and the details state into lib-internal hooks). Leave `PublishPanel` unless it keeps growing.

### D2. `useCatalogPublishController`: one hook for all publish wiring

File `apps/chat/src/hooks/catalog/useCatalogPublishController.ts`. The folder already holds `useCatalogCreationPermissions` and the other catalog app hooks.

- **Inputs** are values `CatalogView` already has: `isSelectorMode`, `isAdmin`, `deployments`, `toolsets`, `schemas`, the four refetchers, `notifyOperationSuccess` and `showSuccessNotification`.
- **Context reads inside the hook.** Only the publish path uses these, so the hook reads them itself:
  - `useOrgUnitsContext` and `useFeatureFlag('orgUnitsEnabled')`;
  - `usePublishAccessRulesEnabled` and `useAppConfig().config.publicationFilterSources`;
  - `useUserProfile` and `useTranslation`.
- **Output.** One object literal whose keys are the `Catalog` prop names, typed as `Pick<CatalogProps, …>` from `@epam/ai-dial-catalog`. The container is not memoized: `CatalogView` spreads it and `Catalog` is not `memo`, so its identity is never compared; the fields that need a stable identity keep their own memos:
  - `isPublishVisible`, `getPublishHistory`, `getPublishDependencies`, `publishVersionHistory`, `onPublishOpenChange`;
  - `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels`;
  - `publishFolderItems`, `publishExpandedPaths`, `onPublishExpandedPathsChange`, `publishLoadingPaths`;
  - `getPublishDisabledReason`, `canCreatePublishFolderIn`, `onCreatePublishFolder`, `hasPublishWriteAccess`, `publishDefaultAuthor`;
  - `onPublish`, `ruleSourceOptions`, `onFetchExistingRules`, `onPublishDirectly`, `canPublishDirectlyTo`, `getPublishDirectUnavailableNote`;
  - `onPublishSuccess`, `onUnpublish`, `isUnpublishVisible`, `isUnpublishDirect`, `onPublishError`, `onCheckTargetExists`, `isTargetTakenError`, `publishLabels`.

  `CatalogView` spreads it with `<Catalog {...publishProps} … />`.
- **Call order inside the hook stays as it is today:** guards, then folders, then the error notification, `useCatalogPublishing`, the unpublish-rights loading, the org-units and access-rules reads, the direct-availability callbacks, and the version history. Two dependencies force this order:
  - `usePublishFolders` needs `isDestinationUsable` from the guards;
  - `useCatalogPublishing` needs `rememberPublishFolder` from the folders.
- **Memoization.**
  - The existing callbacks keep their dependency arrays.
  - The values that are inline in JSX today become memoized:
    - `resolvePublishDependenciesLabels` and `resolvePublishApprovalLabels` as `useCallback` on `[t]`;
    - `getPublishDisabledReason` as a `useMemo` on `[getPublishFolderReason]`;
    - `publishLabels` as a `useMemo` on `[t, publishAccessRulesLabels]`.
  - `ruleSourceOptions` and `onFetchExistingRules` keep their current conditions on `arePublishAccessRulesEnabled`.
- **Unpublish-rights loading.** `getPublishHistory` in the output is the hook's wrapper `getPublishHistoryAndLoadRights`, not the raw `useCatalogPublishing` value, exactly as `CatalogView` passes it today.

*Alternatives rejected:*

- **Return the raw names** (`handlePublish`, `publishFolderItems`, …) and map them to props in JSX. This keeps about 30 lines of renaming in the component and gives each value two names.
- **Merge this into `useCatalogPublishing`.** That hook is the `server-api` adapter and has its own spec. Adding panel UI state would blur both.

### D3. `useCatalogViewLabels`: every `Catalog` string in one place

File `apps/chat/src/hooks/catalog/useCatalogViewLabels.tsx`. It is `.tsx` because `detailsTexts` returns `<Trans>` elements and `detailsLimitsFooterNote` returns a `<Link>`. Model: `apps/chat/src/hooks/projects/useProjectViewLabels.ts`.

- **Input:** `{ availableTabIds, isUsagePageHidden }`. The hook calls `useTranslation` itself and derives `searchPlaceholder` with `getCatalogSearchPlaceholder`, which moves out of `CatalogView`.
- **Output:** `{ titles, detailsTexts, detailsLimitsFooterNote }`, typed with the `Catalog` prop types from `@epam/ai-dial-catalog`. Each value is a separate `useMemo`, so a tab change rebuilds only `titles`.
- **`styles` is not a label.** The static `pageHeadingFontClassName`/`PAGE_HEADER_ROW_CLASS` object becomes a module constant in `CatalogView.tsx`.
- **Labels that a hook consumes stay with that hook:**
  - `toolsetCredentialsLabels`, the repair labels and `catalogEditNavigationLabels` go with the edit controller (D4). They are adapter inputs, not render props.
  - `publishLabels` and the access-rules labels go with publish (D2).

*Alternative rejected:* splitting titles and details into two hooks. Both are plain `t()` tables with one consumer, and one file keeps the question "where is this string set" to one place.

### D4. `useCatalogEditController`: the adapters for the two library hooks

File `apps/chat/src/hooks/catalog/useCatalogEditController.ts`.

- **Moves verbatim:**
  - `toolsetCredentialsLabels`, `toolsetRepair` and the `useCatalogToolsetCredentials` call;
  - `catalogEditUrls`, `catalogEditNavigationLabels` and `handleDeleteSuccess`;
  - `useCatalogCreationPermissions` and the `useCatalogEditNavigation` call;
  - their eight `server-api` imports: `loginToolset`, `logoutToolset`, `getToolset`, `repairToolset`, `deleteToolset`, `deletePrompt`, `deleteSkill`, `deleteApplication`.
- **Inputs:**
  - `isAdmin`, `toolsets`, `deployments`, `schemas`;
  - `favoriteIds`, `toggleFavorite`;
  - the four refetchers;
  - the five feature flags it needs: `isCustomAppsEnabled`, `isSchemaAppsEnabled`, `isHideCustomAppCreationEnabled`, `isToolsetsEnabled`, `isPromptsEnabled`;
  - `navigate`, `showNotification`, `showErrorNotification`, `notifyOperationSuccess`, `openSkillArchiveDialog`.
- **Output:** `{ handleLogin, handleLogout, handleRepair, handleEdit, handleDelete, createOptions, createSearch, createMenuByType, hasCreateOptions }`.

The refactoring plan's rule "container hooks own API calls" lands here for this file. The publish path already calls `server-api` from `useCatalogPublishing`, so after D4 `CatalogView.tsx` has no `server-api` import. It is a hook of its own, not part of the publish controller, because nothing in it relates to publishing.

### D5. What stays in `CatalogView.tsx`

- The data-source hooks and the feature-flag reads.
- The `itemId` effects, the loading flags (`isItemsLoading`, `isLoading`) and `folderRoots`.
- The two load-error effects.
- The four `canEditPublic*` callbacks over `useCanEditUnitEntity`. They are inputs to `useCatalogItems`; moving them there would change an existing hook, which is a non-goal.
- `useCatalogItems`, `useCatalogActiveTabPreference`, `useCatalogItemActions` and `useCatalogSharing`.
- `renderCredentials`, `renderContentFileTree`, the share overlay and the JSX.

### D6. Hook call order and effects

React runs the effects of one component in declaration order. The only effects in the moved code are inside the called hooks:

- the `useOrgUnitFolderGuards` refresh, active only while a publish panel is open;
- the `useResourceVersionHistory` fetch, enabled only while a publish panel is open;
- the `useUnpublishDirectCheck` rights load, active only after an unpublishable item's history was loaded;
- the `useToolsetLogin` listener inside `useCatalogToolsetCredentials`, registered on mount.

Today the publish code is split around the credentials code: the guards and folders come before it, `useCatalogPublishing` and the rest after `useCatalogItemActions`. The edit code is split the same way, around `useCatalogSharing`. One controller per concern cannot keep both interleavings.

The order chosen:

1. `useCatalogItemActions`;
2. the publish controller;
3. `useCatalogSharing`;
4. the edit controller.

This is safe because:

- on mount, only the `useToolsetLogin` listener registers anything, and nothing else in these hooks depends on when it registers;
- every other effect waits for a user action (opening a panel or loading a history), long after mount;
- none of these effects reads state that another group or `CatalogView`'s own effects write.

The page specs confirm the move; any difference they show is a bug in the move.

### D7. Tests

- **New specs** in `apps/chat/src/hooks/catalog/tests/`: `useCatalogPublishController.spec.tsx`, `useCatalogViewLabels.spec.tsx` and `useCatalogEditController.spec.tsx`. They use `renderHook` and mock the same module paths `CatalogView.publish.spec.tsx` mocks.
- **Coverage targets:**
  - the `getPublishDirectUnavailableNote` branches: folder reference, missing types, none, and org units disabled;
  - the gating of the folder guards, the version history and the unpublish-rights check in selector mode and while no panel is open;
  - `handlePublishOpenChange`, and the unpublish-rights load after a history with folders;
  - `ruleSourceOptions` and `onFetchExistingRules` only while access rules are on;
  - label identity across re-renders and on a `t` change;
  - `detailsLimitsFooterNote` undefined while the usage page is hidden;
  - the `handleDeleteSuccess` favourite cleanup: starred, not starred, and a failing `toggleFavorite`.
- **Page specs.** `CatalogView.spec.tsx` and `CatalogView.publish.spec.tsx` are not edited. If one fails, the move changed behaviour: fix the hook, not the test.
- **Duplicated page tests.** Some page-level tests duplicate what the new hook specs cover. Moving them is left to the `refactoring-audit` test-cleanup mode.

## Risks / Trade-offs

- **[Memoizing label objects changes reference identity]** → The strings are unchanged; only downstream re-renders drop. No component compares label identity in an effect: `Catalog`'s effects depend on items, tabs and ids only.
- **[A missed dependency in a new `useMemo` freezes a string]** → A spec scenario covers a `t` change, and lint runs `react-hooks/exhaustive-deps`.
- **[A `Pick<CatalogProps, …>` spread silently drops a mistyped prop]** → TypeScript rejects unknown keys on the returned object literal typed with the `Pick`, and the page specs fail on a missing handler.
- **[Moving `vi.mock`ed calls into a new module]** → `vi.mock` works by module path and applies to every importer, so the page specs keep intercepting them.
- **[The catalog absorbs another feature mid-refactor]** → Three independent slices, one commit each. A rebase conflict is resolved by moving the new lines into the owning hook.

## Migration Plan

Three slices in one PR, one commit each, app-only. To roll back, revert the commits; no data, storage, API or translation contract changes.

## Open Questions

None blocking. Decided by default:

- Keep D4 in this change rather than defer it to F17 (`server-api-container-hooks`). It is the same file and a mechanical move, and it is the last slice, so it can be dropped without affecting D2 and D3.
- Keep the name `useCatalogPublishController` (it owns state and effects, not only props).
