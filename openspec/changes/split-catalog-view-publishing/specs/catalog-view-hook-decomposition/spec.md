## MODIFIED Requirements

### Requirement: Sub-hook ownership map
`CatalogView.tsx` SHALL be composed from nine focused hooks, each owning exactly one concern's state, memoized derivations, and backend calls, with no concern's state or handler duplicated across two hooks. Seven live in the app (`apps/chat/src/hooks/`); two (`useCatalogToolsetCredentials`, `useCatalogEditNavigation`) were subsequently moved to `libs/chat-hooks/src/catalog/` behind an injected-adapter contract (labels, notification callback, and — for `useCatalogEditNavigation` — an editor-route URL-builder adapter) to keep them free of app-owned i18n keys, routing, and server-api imports, per the library isolation rule:

- `useCatalogItems` (`apps/chat/src/hooks/`) SHALL own: `quickAppSchemaId`, `runnerSchemaIds`, `quickAppDeploymentIds`, the label memos (`promptOverviewLabels`, `skillOverviewLabels`, `deploymentLimitsLabels`), `catalogDetailsApi`, `combinedSkills`, the `useCatalogItemDetails` call (`onFetchDetails`, `onLoadContentFile`, `onLoadSkillDetailsFile`), `catalogItems`, `visibleCatalogItems`, `reconciledFilterTopics`, `reconciledFolderSelection`, `availableTabIds`, and `favorites`.
- `useCatalogToolsetCredentials` (`libs/chat-hooks/src/catalog/`) SHALL own: `getLevelStatus`, `showLoginSuccess`, `showLogoutSuccess`, `handleLogin`, `handleLogout` (including its `useToolsetLogin` call).
- `useCatalogPublishing` (`apps/chat/src/hooks/`) SHALL own: `getPublishHistory`, `getPublishDependencies`, `handlePublish`, `handlePublishDirectly`, `handleUnpublish`, `handlePublishSuccess`, `handlePublishError`, `checkTargetExists`, `isTargetTakenError`, `isPublishVisible`, `isUnpublishVisible`.
- `useCatalogSharing` (`apps/chat/src/hooks/`) SHALL own: `isShareVisible`, `isUnshareVisible`, `isRevokeShareVisible`, `handleUnshare`, `handleRevokeShare`, `handleFetchRecipientsCount`.
- `useCatalogItemActions` (`apps/chat/src/hooks/`) SHALL own: `fetchPromptDto`, `handleUseInChat`, `handleCardSelect`, `handleDownload`, `isDownloadVisible`, `isPrimaryActionVisible`, `onToggleFavorite`, `renderContentFilePreview`.
- `useCatalogEditNavigation` (`libs/chat-hooks/src/catalog/`) SHALL own: `handleEdit`, `handleDelete`, `createOptions`, `createSearch`, `createMenuByType`, `hasCreateOptions` (URL construction itself lives in the app's injected `CatalogEditNavigationUrls` adapter, not in this hook).
- `useCatalogPublishController` (`apps/chat/src/hooks/catalog/`) SHALL own: the `publishOpenItem` state and `handlePublishOpenChange`, the `useOrgUnitFolderGuards` call (`isDestinationUsable`, `getPublishFolderReason`, `canCreatePublishFolderIn`), the `usePublishFolders` call, the `usePublishErrorNotification` call, the `useCatalogPublishing` call, the `useOrgUnitsContext` and `orgUnitsEnabled` feature-flag reads, `getPublishDirectAvailabilityFor`, `canPublishDirectlyTo`, `getPublishDirectUnavailableNote`, the `useResourceVersionHistory` call, the publish default author from `useUserProfile`, `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels`, `getPublishDisabledReason`, and `publishLabels`.
- `useCatalogViewLabels` (`apps/chat/src/hooks/catalog/`) SHALL own: the `titles`, `detailsTexts` and `detailsLimitsFooterNote` values passed to `Catalog`, including the `searchPlaceholder` derivation.
- `useCatalogEditController` (`apps/chat/src/hooks/catalog/`) SHALL own: `toolsetCredentialsLabels`, `catalogEditUrls`, `catalogEditNavigationLabels`, `handleDeleteSuccess`, the `useCatalogCreationPermissions` call, the `useCatalogToolsetCredentials` call and the `useCatalogEditNavigation` call, together with the `apps/chat/src/server-api` functions those two library hooks receive (`loginToolset`, `logoutToolset`, `getToolset`, `deletePrompt`, `deleteToolset`, `deleteSkill`, `deleteApplication`).

#### Scenario: Every extracted field maps to exactly one owning hook
- **WHEN** any state value, memoized derivation, or handler currently declared inside `CatalogView.tsx`'s function body is inspected after decomposition
- **THEN** it SHALL originate from exactly one of the nine hooks listed above, or remain in `CatalogView.tsx` itself only if it is (a) a direct call to an existing data-source or host hook (`useTranslation`, `useNavigate`, `useSearchParams`, `useDeployments`, `usePrompts`, `useSkills`, `useFavoriteApplications`, `useCatalogSortFilterPreference`, `useCatalogActiveTabPreference`, `useSkillArchiveImport`, `useUiFeature`, `useFeatureFlag`, `useUser`, `useAppConfig`, `useNotification`, `useOperationNotification`, `useLanguage`), (b) the `itemId` query-param handling (the `initialDetailsItemId` state, the effect that copies the param into it and clears it from the URL, and the effect that releases it once the item is listed), (c) an app-owned adapter passed straight to `Catalog` (`renderCredentials`, `folderRoots`, the share overlay renderer), or (d) a trivial view derivation (`isLoading`, the `skillsError` and `promptsError` notification effects), and never duplicated across two of the nine hooks

#### Scenario: The publish panel is inactive in selector mode
- **WHEN** `CatalogView` renders with `isSelectorMode` true, or with no item's publish panel open
- **THEN** `useCatalogPublishController` SHALL pass `isActive: false` to `useOrgUnitFolderGuards` and `false` as the enabled argument of `useResourceVersionHistory`, exactly as `CatalogView.tsx` did before this decomposition

## ADDED Requirements

### Requirement: CatalogView imports no server-api module
`apps/chat/src/components/CatalogView/CatalogView.tsx` SHALL NOT import any module under `apps/chat/src/server-api/`. Every backend call the catalog page makes SHALL reach it through an app hook under `apps/chat/src/hooks/`, which passes the same `server-api` functions to the same library hooks with the same arguments as before.

#### Scenario: Delete and toolset sign-in still call the same wrappers
- **WHEN** the user deletes a prompt, toolset, skill or application, or signs in to or out of a toolset, from the catalog
- **THEN** the same `apps/chat/src/server-api` function SHALL be called with the same arguments as before this decomposition, now supplied by `useCatalogEditController`

### Requirement: Catalog label and publish prop objects are memoized
`useCatalogViewLabels` SHALL return `titles` and `detailsTexts` objects memoized on `t` (plus `searchPlaceholder` for `titles`), and `useCatalogPublishController` SHALL return `publishLabels`, `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels` and `getPublishDisabledReason` memoized on their inputs, so a `CatalogView` re-render with unchanged language and inputs passes the same object references to `Catalog`. Every string SHALL come from the same translation key with the same interpolation values as before; no translation key is added, renamed or removed, and no RTL, accessibility or feature-gate behaviour changes.

#### Scenario: Labels keep their identity across re-renders
- **WHEN** `useCatalogViewLabels` re-renders with the same `t` and `searchPlaceholder`
- **THEN** it SHALL return the same `titles` and `detailsTexts` object references as the previous render

#### Scenario: Labels change with the language
- **WHEN** the active language changes and `t` changes identity
- **THEN** `useCatalogViewLabels` SHALL return new `titles` and `detailsTexts` objects whose strings come from the new language
