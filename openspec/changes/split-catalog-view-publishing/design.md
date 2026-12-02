## Context

`apps/chat/src/components/CatalogView/CatalogView.tsx` (1180 lines) is the only host of `Catalog` from `libs/catalog`. It renders the Catalog page and, with `isSelectorMode`, the agent, prompt and skill pickers. An earlier split (archived `2026-09-07-extract-catalog-view-hooks`) moved the handlers into six hooks; the component regrew because the wiring around them, and every translated string, stayed inline. Today's function body, grouped by concern:

| Group | What is in `CatalogView` today | Approx. lines |
| --- | --- | ---: |
| **Data sources** | `useTranslation`, `useLanguage`, `useNavigate`, `useSearchParams`, `useNotification`, `useOperationNotification`, `useUser` (`isAdmin`), `useAppConfig`, `useDeployments`, `useFavoriteApplications`, `useCatalogSortFilterPreference`, eleven `useUiFeature`/`useFeatureFlag` reads, `usePrompts`, `useSkills`, `useSkillArchiveImport` | 110 |
| **View state** | `itemId` param → `initialDetailsItemId` (two effects), `folderRoots`, `skillsError`/`promptsError` effects, `isLoading`, `useCatalogItems`, `useCatalogActiveTabPreference`, `searchPlaceholder`, `renderCredentials` | 90 |
| **Publish** | `publishOpenItem` state, `publishEntityType`, `useOrgUnitFolderGuards`, `usePublishFolders`, `usePublishErrorNotification`, `useCatalogPublishing`, `useOrgUnitsContext` + `useFeatureFlag('orgUnitsEnabled')`, `getPublishDirectAvailabilityFor`, `canPublishDirectlyTo`, `getPublishDirectUnavailableNote`, `handlePublishOpenChange`, `useResourceVersionHistory`, `useUserProfile().displayName`; in JSX: inline `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels`, `getPublishDisabledReason={toPublishDisabledReason(…)}`, `publishLabels={{…}}` | 150 + 75 JSX |
| **Edit / credentials adapters** | `toolsetCredentialsLabels`, `useCatalogToolsetCredentials` (+ `loginToolset`/`logoutToolset`/`getToolset`), `catalogEditUrls`, `catalogEditNavigationLabels`, `handleDeleteSuccess`, `useCatalogCreationPermissions`, `useCatalogEditNavigation` (+ `deletePrompt`/`deleteToolset`/`deleteSkill`/`deleteApplication`) | 165 |
| **Other handlers** | `useCatalogItemActions`, `useCatalogSharing` | 40 |
| **Labels (JSX)** | `titles={{…}}` (62 keys incl. `folders`, `browseSettings`, `tabLabels`), `detailsLimitsFooterNote` (`<Trans>` + `<Link to={ROUTES.Usage}>`), `detailsTexts={{…}}` (~110 keys, four `<Trans>` confirm messages, `ToolsetAuthenticationType`/`CredentialsLevel` branches) | 290 |
| **Rest of JSX** | `SkillArchiveUploadDialog`, `LiveRegion`, the remaining `Catalog` props, `shareOverlay` | 80 |

Constraints:

- `CatalogView.spec.tsx` (2172 lines) and `CatalogView.publish.spec.tsx` (671 lines) exercise all of this through the rendered page and mock by module path (`server-api/*`, `hooks/publish/*`, contexts). They must pass unmodified.
- Sequencing: `openspec/changes/catalog-topic-filter-and-folders` (only task 7.4 left) edits this file — its D8 adds `folderRoots`, `folderSelection`, and the `filter*`/`folders`/`browseSettings` titles that are already in the code. This change starts after it archives and treats those additions as current code; it does not alter any of them.
- `.claude/rules/bundle-performance.md`: object props passed to a memoized component should be memoized. `Catalog` itself is not `memo`, but its children (cards, details panel, `MarkdownRenderer`) are.

## Goals / Non-Goals

**Goals:**

- `CatalogView.tsx` under 500 lines, reading as composition: data sources → hooks → JSX.
- One owner per concern, each testable without rendering the page.
- No `server-api` import in `CatalogView.tsx`.
- Zero observable change: same props to `Catalog`, same strings, same calls with the same arguments, same effect order where it matters.

**Non-Goals:**

- Any change in `libs/*`, including `Catalog.tsx` and `PublishPanel.tsx` (D1).
- Rewriting the six existing hooks or the specs that describe the catalog's user-facing behaviour.
- Splitting `CatalogView.spec.tsx`.
- New translation keys, new UI, new endpoints.

## Decisions

### D1. Scope: app-side only; `Catalog.tsx` and `PublishPanel.tsx` stay out

`libs/catalog/src/components/Catalog/Catalog.tsx` (1066 lines) and `libs/publish-panel/src/components/PublishPanel/PublishPanel.tsx` (749 lines) are also large, but:

- splitting them changes lib internals that ship as packages, which needs the `libs.md` README/exports review and a separate test strategy;
- `Catalog.tsx` is the core file of `catalog-topic-filter-and-folders`, the feature that keeps growing it; a lib split is better done against a settled filter pipeline;
- the app split alone hits the F20 goal and is reviewable in one PR.

*Alternative rejected:* one change for all three files — doubles risk and mixes a lib-isolation review into an app refactor. Recommended follow-up: a separate `split-catalog-component` change (filter pipeline + details state into lib-internal hooks), and leave `PublishPanel` unless it grows again.

### D2. `useCatalogPublishController` — one hook for all publish wiring

File `apps/chat/src/hooks/catalog/useCatalogPublishController.ts` (the folder already holds `useCatalogCreationPermissions` and `useResolveCatalogIconUrl`).

Inputs (values `CatalogView` already has): `isSelectorMode`, `isAdmin`, `deployments`, `toolsets`, `schemas`, `notifyOperationSuccess`, `showSuccessNotification`. It reads `useOrgUnitsContext`, `useFeatureFlag('orgUnitsEnabled')`, `useUserProfile` and `useTranslation` itself — these are context reads only the publish path uses.

Output: a single `useMemo` object whose keys are exactly the `Catalog` prop names (`isPublishVisible`, `getPublishHistory`, `getPublishDependencies`, `publishVersionHistory`, `onPublishOpenChange`, `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels`, `publishFolderItems`, `publishExpandedPaths`, `onPublishExpandedPathsChange`, `publishLoadingPaths`, `getPublishDisabledReason`, `canCreatePublishFolderIn`, `onCreatePublishFolder`, `hasPublishWriteAccess`, `publishDefaultAuthor`, `onPublish`, `onPublishDirectly`, `canPublishDirectlyTo`, `getPublishDirectUnavailableNote`, `onPublishSuccess`, `onUnpublish`, `isUnpublishVisible`, `onPublishError`, `onCheckTargetExists`, `isTargetTakenError`, `publishLabels`), typed as `Pick<CatalogProps, …>` from `@epam/ai-dial-catalog`. `CatalogView` spreads it: `<Catalog {...publishProps} … />`.

- The internal hook order is kept verbatim: guards → folders → error notification → `useCatalogPublishing` → direct-availability callbacks → version history. `usePublishFolders` depends on `isDestinationUsable` from the guards, and `useCatalogPublishing` on `rememberPublishFolder` from the folders.
- Callbacks keep their current dependency arrays. The JSX-inline values become `useCallback`/`useMemo`: `resolvePublishDependenciesLabels`/`resolvePublishApprovalLabels` on `[t]`, `getPublishDisabledReason` on `[getPublishFolderReason]`, `publishLabels` on `[t]`.
- *Alternative rejected:* returning the hook's raw names (`handlePublish`, `publishFolderItems`, …) and mapping them to props in JSX — keeps ~30 lines of renaming in the component and two names per value. *Alternative rejected:* merging this into `useCatalogPublishing` — that hook is the server-api adapter with its own spec; mixing in panel UI state would blur both.

### D3. `useCatalogViewLabels` — every `Catalog` string in one memo

File `apps/chat/src/hooks/catalog/useCatalogViewLabels.tsx` (`.tsx` because `detailsTexts` returns `<Trans>` elements and `detailsLimitsFooterNote` a `<Link>`). Model: `apps/chat/src/hooks/projects/useProjectViewLabels.ts`.

- Input: `{ availableTabIds, isUsagePageHidden }`. It calls `useTranslation` itself and derives `searchPlaceholder` via `getCatalogSearchPlaceholder` (moved from `CatalogView`).
- Output: `{ titles, detailsTexts, detailsLimitsFooterNote }` typed with `CatalogTitles` / `ItemDetailsTexts` from `@epam/ai-dial-catalog`. Each is a separate `useMemo` so a tab change rebuilds only `titles`.
- `styles` (the static `pageHeadingFontClassName`/`PAGE_HEADER_ROW_CLASS` object) becomes a module constant in `CatalogView.tsx` — not a label.
- Labels consumed by library hooks (`toolsetCredentialsLabels`, `catalogEditNavigationLabels`) stay with the hook that consumes them (D4) — they are adapter inputs, not render props. `publishLabels` stays with publish (D2) for the same reason of cohesion.
- *Alternative rejected:* splitting titles and details into two hooks — both are plain `t()` tables with one consumer; one file keeps the "where is this string set" lookup to one place.

### D4. `useCatalogEditController` — the adapters for the two library hooks

File `apps/chat/src/hooks/catalog/useCatalogEditController.ts`. It moves `toolsetCredentialsLabels`, `useCatalogToolsetCredentials`, `catalogEditUrls`, `catalogEditNavigationLabels`, `handleDeleteSuccess`, `useCatalogCreationPermissions` and `useCatalogEditNavigation` verbatim, plus their seven `server-api` imports. Inputs: `isAdmin`, `toolsets`, `deployments`, `schemas`, `favoriteIds`, `toggleFavorite`, the refetchers, the feature flags it needs, `navigate`, `showNotification`, `showErrorNotification`, `notifyOperationSuccess`, `openSkillArchiveDialog`. Output: `{ handleLogin, handleLogout, handleEdit, handleDelete, createOptions, createSearch, createMenuByType, hasCreateOptions }`.

This is where the refactoring plan's "container hooks own API calls" lands for this file: the publish path already calls `server-api` from `useCatalogPublishing`, so after D4 `CatalogView.tsx` has no `server-api` import. It is a separate hook rather than part of the publish controller because nothing in it relates to publishing.

*Alternative considered:* defer D4 to F17 (`server-api-container-hooks`). Rejected as a default because it is the same file and a purely mechanical move, but it is the last, separable slice — it can be dropped without affecting D2/D3 (Open question 1).

### D5. What stays in `CatalogView.tsx`

Data-source hooks, the feature-flag reads that more than one consumer needs, the `itemId` effects, `folderRoots`, the two load-error effects, `isLoading`, `useCatalogItems`, `useCatalogActiveTabPreference`, `useCatalogItemActions`, `useCatalogSharing`, `renderCredentials`, `renderContentFileTree`, and the JSX. `shareOverlay` stays inline: it closes over `quickAppDeploymentIds` and renders an app component; moving it gains nothing.

### D6. Hook call order and effects

React runs effects of one component in declaration order. The only effects in the moved code are inside the called hooks (`useOrgUnitFolderGuards` refresh-on-open, `useResourceVersionHistory` fetch), and none of them reads state that `CatalogView`'s own effects write. The publish controller is called at the same relative position (after `useCatalogItems`, before `useCatalogSharing`), so the order of fetches stays as it was.

### D7. Tests

- New specs in `apps/chat/src/hooks/catalog/tests/` (`useCatalogPublishController.spec.tsx`, `useCatalogViewLabels.spec.tsx`, `useCatalogEditController.spec.tsx`) with `renderHook`, mocking the same module paths `CatalogView.publish.spec.tsx` mocks.
- Coverage targets: `getPublishDirectUnavailableNote` branches (folder reference, missing types, none, org units disabled), `isActive`/enabled gating with `isSelectorMode` and open/closed item, `handlePublishOpenChange`, label identity across re-renders and on `t` change, `detailsLimitsFooterNote` undefined when the usage page is hidden, `handleDeleteSuccess` favourite cleanup (starred, not starred, failing `toggleFavorite`).
- `CatalogView.spec.tsx` and `CatalogView.publish.spec.tsx` are not edited. If one fails, the move changed behaviour — fix the hook, not the test.
- Some existing page-level tests duplicate what the new hook specs cover. Moving them is optional and left to the `refactoring-audit` test-cleanup mode, not this change.

## Risks / Trade-offs

- [The active change lands more lines in the same JSX before archiving] → Task 0 blocks apply until it is archived; slice 1 starts with a fresh read of the file and re-maps any new prop.
- [Memoizing label objects changes reference identity] → Strings are unchanged; only fewer re-renders downstream. No component compares label identity in an effect (`Catalog`'s effects depend on items, tabs and ids only).
- [A missed dependency in a new `useMemo` freezes a string] → Spec scenario for `t` change; `react-hooks/exhaustive-deps` in lint.
- [`Pick<CatalogProps, …>` spread silently drops a prop if a name is mistyped] → TypeScript rejects unknown keys on the returned object literal typed with the `Pick`; the page specs fail on a missing handler.
- [Moving `vi.mock`ed calls into a new module] → `vi.mock` is by module path and applies to every importer, so the page specs keep intercepting them.
- [The catalog keeps absorbing features mid-refactor] → Three independent slices, each merged-green on its own; a slice can ship alone.

## Migration Plan

Three slices in one PR (one commit each), app-only. Rollback: revert the commits; no data, storage, API or translation contract changes.

## Open Questions

1. Keep D4 (`useCatalogEditController`) in this change, or leave it to F17 `server-api-container-hooks`? Default: keep, as the last slice.
2. Hook names: the plan says `useCatalogPublishController`; `useCatalogPublishProps` would describe the return value more precisely. Default: keep the plan's name.
