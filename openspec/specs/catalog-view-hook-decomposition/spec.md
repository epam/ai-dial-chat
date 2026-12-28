# catalog-view-hook-decomposition Specification

## Purpose

Decomposition of `CatalogView.tsx` into focused sub-hooks, each owning exactly one concern's state, memoized derivations, and backend calls — preserving the component's public contract, error-handling behavior, and memoization dependencies.

## Requirements

### Requirement: Sub-hook ownership map
`CatalogView.tsx` SHALL be composed from nine focused hooks, each owning exactly one concern's state, memoized derivations, and backend calls, with no concern's state or handler duplicated across two hooks. Seven live in the app (`apps/chat/src/hooks/`); two (`useCatalogToolsetCredentials`, `useCatalogEditNavigation`) live in `libs/chat-hooks/src/catalog/` behind an injected-adapter contract (labels, notification callback, and — for `useCatalogEditNavigation` — an editor-route URL-builder adapter) to keep them free of app-owned i18n keys, routing, and server-api imports, per the library isolation rule:

- `useCatalogItems` (`apps/chat/src/hooks/`) SHALL own: `quickAppSchemaId`, `runnerSchemaIds`, the label memos (`promptOverviewLabels`, `skillOverviewLabels`, `deploymentLimitsLabels`), `catalogDetailsApi`, `combinedSkills`, the `useCatalogItemDetails` call (`onFetchDetails`, `onLoadContentFile`, `onLoadSkillDetailsFile`), `catalogItems`, `visibleCatalogItems`, `reconciledFilterTopics`, `reconciledFolderSelection`, `availableTabIds`, and `favorites`.
- `useCatalogToolsetCredentials` (`libs/chat-hooks/src/catalog/`) SHALL own: `getLevelStatus`, `showLoginSuccess`, `showLogoutSuccess`, `handleLogin`, `handleLogout` (including its `useToolsetLogin` call), and `handleRepair`.
- `useCatalogPublishing` (`apps/chat/src/hooks/`) SHALL own: `getPublishHistory`, `getPublishDependencies`, `handlePublish`, `handleFetchExistingRules`, `handlePublishDirectly`, `handleUnpublish`, `handlePublishSuccess`, `handlePublishError`, `checkTargetExists`, `isTargetTakenError`, `isPublishVisible`, `isUnpublishVisible`.
- `useCatalogSharing` (`apps/chat/src/hooks/`) SHALL own: `isShareVisible`, `isUnshareVisible`, `isRevokeShareVisible`, `handleUnshare`, `handleRevokeShare`, `handleFetchRecipientsCount`.
- `useCatalogItemActions` (`apps/chat/src/hooks/`) SHALL own: `fetchPromptDto`, `handleUseInChat`, `handleCardSelect`, `handleDownload`, `isDownloadVisible`, `isPrimaryActionVisible`, `onToggleFavorite`, `renderContentFilePreview`.
- `useCatalogEditNavigation` (`libs/chat-hooks/src/catalog/`) SHALL own: `handleEdit`, `handleDelete`, `createOptions`, `createSearch`, `createMenuByType`, `hasCreateOptions` (URL construction itself lives in the app's injected `CatalogEditNavigationUrls` adapter, not in this hook).
- `useCatalogPublishController` (`apps/chat/src/hooks/catalog/`) SHALL own: the `publishOpenItem` state and `handlePublishOpenChange`; the `useOrgUnitFolderGuards`, `usePublishFolders`, `usePublishErrorNotification` and `useCatalogPublishing` calls; the unpublish-rights loading (`hasUnpublishableItemOpened`, the history wrapper that sets it, the `useUnpublishDirectCheck` call and `isUnpublishDirect`); the `useOrgUnitsContext`, `orgUnitsEnabled`, `usePublishAccessRulesEnabled` and `publicationFilterSources` reads; `getPublishDirectAvailabilityFor`, `canPublishDirectlyTo`, `getPublishDirectUnavailableNote`; the `useResourceVersionHistory` call; the publish default author from `useUserProfile`; and `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels`, `getPublishDisabledReason`, `publishAccessRulesLabels` and `publishLabels`.
- `useCatalogViewLabels` (`apps/chat/src/hooks/catalog/`) SHALL own: the `titles`, `detailsTexts` and `detailsLimitsFooterNote` values passed to `Catalog`, including the `searchPlaceholder` derivation.
- `useCatalogEditController` (`apps/chat/src/hooks/catalog/`) SHALL own: `toolsetCredentialsLabels`, the toolset repair adapter and its labels, `catalogEditUrls`, `catalogEditNavigationLabels`, `handleDeleteSuccess`, the `useCatalogCreationPermissions` call, the `useCatalogToolsetCredentials` call and the `useCatalogEditNavigation` call, together with the `apps/chat/src/server-api` functions those two library hooks receive (`loginToolset`, `logoutToolset`, `getToolset`, `repairToolset`, `deletePrompt`, `deleteToolset`, `deleteSkill`, `deleteApplication`).

#### Scenario: Every extracted field maps to exactly one owning hook
- **WHEN** any state value, memoized derivation, or handler currently declared inside `CatalogView.tsx`'s function body is inspected after decomposition
- **THEN** it SHALL originate from exactly one of the nine hooks listed above, or remain in `CatalogView.tsx` itself only if it is (a) a direct call to an existing data-source or host hook (`useTranslation`, `useNavigate`, `useSearchParams`, `useDeployments`, `usePrompts`, `useSkills`, `useFavoriteApplications`, `useCatalogSortFilterPreference`, `useCatalogActiveTabPreference`, `useSkillArchiveImport`, `useCanEditUnitEntity`, `useUiFeature`, `useFeatureFlag`, `useUser`, `useAppConfig`, `useNotification`, `useOperationNotification`, `useLanguage`), (b) the `itemId` query-param handling (the `initialDetailsItemId` state, the effect that copies the param into it and clears it from the URL, and the effect that releases it once the item is listed), (c) an app-owned adapter passed straight to `useCatalogItems` or `Catalog` (the `canEditPublic*` callbacks, `renderCredentials`, `folderRoots`, the share overlay renderer), or (d) a trivial view derivation (the loading flags, the `skillsError` and `promptsError` notification effects), and never duplicated across two of the nine hooks

#### Scenario: The publish panel is inactive in selector mode
- **WHEN** `CatalogView` renders with `isSelectorMode` true, or with no item's publish panel open
- **THEN** `useCatalogPublishController` SHALL pass `isActive: false` to `useOrgUnitFolderGuards` and `false` as the enabled argument of `useResourceVersionHistory`, and SHALL keep `useUnpublishDirectCheck` inactive in selector mode, exactly as `CatalogView.tsx` did before this decomposition

### Requirement: Composer public contract equivalence
`CatalogView.tsx` SHALL continue to accept the same `Props` interface (`isSelectorMode`, `onClose`, `onSelect`, `visibleTypes`, `isFallbackSkeletonDrawn`, `isFullWidth`) and render the same JSX tree — same `Catalog` props, same conditional early return when the catalog feature is disabled, same `SkillArchiveUploadDialog` and visually hidden kit `LiveRegion` for the skill-archive import status — as before decomposition.

#### Scenario: Consumers require no changes
- **WHEN** any existing caller renders `<CatalogView {...props} />` after the decomposition
- **THEN** the component SHALL accept the same `Props` shape and produce the same rendered output for the same inputs as before decomposition, with no prop renames, removals, or type changes

#### Scenario: Feature-disabled early return is preserved
- **WHEN** `isCatalogEnabled` is `false` and `isSelectorMode` is `false`
- **THEN** `CatalogView` SHALL render `null`, exactly as before decomposition

### Requirement: Error handling and notification copy are preserved verbatim
Each extracted hook SHALL preserve the exact error-handling behavior of the handler it replaces, including intentional asymmetries already present in `CatalogView.tsx` — a swallowed error is not something to be treated as an oversight and "fixed" during extraction.

#### Scenario: Toolset login cancellation stays silent
- **WHEN** `useCatalogToolsetCredentials`'s `handleLogin` receives a `ToolsetLoginOutcomeType.Cancelled` outcome
- **THEN** it SHALL return without calling any notification function, exactly as `CatalogView.tsx`'s inline `handleLogin` did before decomposition

#### Scenario: Unshare refetch failure does not surface as an error
- **WHEN** `useCatalogSharing`'s `handleUnshare` successfully calls `discardSharedCatalogItem` but the subsequent `refetchToolsets`/`refetchSkills`/`refetchPrompts`/`refetchDeployments` call throws
- **THEN** it SHALL swallow that refetch error and still show the unshare success notification, exactly as `CatalogView.tsx`'s inline `handleUnshare` did before decomposition

#### Scenario: Publish/unpublish notification and rethrow ordering is preserved
- **WHEN** `useCatalogPublishing`'s `handleUnpublish` call to `unpublishCatalogEntity` throws
- **THEN** it SHALL call `showPublishError` and then rethrow the error, exactly as `CatalogView.tsx`'s inline `handleUnpublish` did before decomposition

### Requirement: Memoization dependencies are preserved
Each extracted `useCallback`/`useMemo` SHALL keep the same dependency array (adjusted only for the hook's own local parameter names) as the code it replaces, so that re-render and re-computation behavior is unchanged.

#### Scenario: catalogItems recomputes on the same input changes only
- **WHEN** any of `deployments`, `favoriteIds`, `t`, `language`, `toolsets`, `runnerSchemaIds`, `isAdmin`, `isToolsetsEnabled`, `isCustomAppsEnabled`, `isPromptsEnabled`, `prompts`, `sharedPrompts`, `publicPrompts`, `promptOverviewLabels`, `isSkillsEnabled`, `skills`, `sharedSkills`, or `publicSkills` changes
- **THEN** `useCatalogItems`'s `catalogItems` memo SHALL recompute, and SHALL NOT recompute for a change to any other value, matching the dependency array of the original inline `catalogItems` memo

### Requirement: CatalogView imports no server-api module
`apps/chat/src/components/CatalogView/CatalogView.tsx` SHALL NOT import any module under `apps/chat/src/server-api/`. Every backend call the catalog page makes SHALL reach it through an app hook under `apps/chat/src/hooks/`, which passes the same `server-api` functions to the same library hooks with the same arguments as before.

#### Scenario: Delete, repair and toolset sign-in still call the same wrappers
- **WHEN** the user deletes a prompt, toolset, skill or application, repairs a toolset, or signs in to or out of a toolset, from the catalog
- **THEN** the same `apps/chat/src/server-api` function SHALL be called with the same arguments as before this decomposition, now supplied by `useCatalogEditController`

### Requirement: Catalog label and publish prop objects are memoized
`useCatalogViewLabels` SHALL return `titles`, `detailsTexts` and `detailsLimitsFooterNote` memoized on their inputs, and `useCatalogPublishController` SHALL return `publishLabels`, `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels` and `getPublishDisabledReason` memoized on their inputs, so a `CatalogView` re-render with unchanged language and inputs passes the same references to `Catalog`. The memoization refactor itself SHALL keep every string on the same translation key with the same interpolation values, and SHALL change no RTL, accessibility or feature-gate behaviour. `detailsTexts` SHALL also fill the details texts the Catalog page renders: the About, Overview and Pricing tabs (`catalog.details.tabAbout`, `catalog.details.tabOverview`, `catalog.details.tabPricing`), the overview Yes/No values (`catalog.details.overviewYes`, `catalog.details.overviewNo`), `entityTypeLabels` from `buildCatalogEntityTypeLabels`, the Featured chip, the limit badges (the existing `usage` running-low and limit-reached badge keys) and the sub-view Back button (`ButtonsI18nKeys.Back`). Its factory SHALL return `AppFilledLabels<ItemDetailsTexts, DetailsTextsNotRendered>`, where `DetailsTextsNotRendered` names only the Copy link texts, because the page passes no `getDirectLink`.

#### Scenario: Labels keep their identity across re-renders
- **WHEN** `useCatalogViewLabels` re-renders with the same `t`, `availableTabIds` and `isUsagePageHidden`
- **THEN** it SHALL return the same `titles` and `detailsTexts` object references as the previous render

#### Scenario: Labels change with the language
- **WHEN** the active language changes and `t` changes identity
- **THEN** `useCatalogViewLabels` SHALL return new `titles` and `detailsTexts` objects whose strings come from the new language
