## MODIFIED Requirements

### Requirement: Public package surface exports the shared publish UI and state
`libs/publish-panel/src/index.ts` SHALL be the only public entry for the publish UI (`libs/catalog/src/index.ts` no longer re-exports any publish symbol; it only imports `@epam/ai-dial-publish-panel/styles.css`) and SHALL export: components `PublishPanel`, `StandalonePublishPanel`, `PublishFooter`, `PublishHistoryList`, `PublishAccessRules`, `PublishAccessRuleEditor`; the `usePublishFlow` hook (its `UsePublishFlowOptions.onPublish` signature now `(item: TItem, folderPath: string[], author: string, publishCredentials: boolean, rules?: PublicationRule[]) => Promise<void>`, `UsePublishFlowOptions` now also accepting an optional `defaultAuthor?: string` and an optional `onFetchExistingRules?: (folderPath: string[]) => Promise<PublicationRule[]>`, and `UsePublishFlowResult` now including `author: string`, `setAuthor: (author: string) => void`, `publishCredentials: boolean`, `setPublishCredentials: (value: boolean) => void`, `rules: PublicationRule[]`, `setRules: (rules: PublicationRule[]) => void`, `isRulesLoading: boolean` and `hasRulesLoadError: boolean`); the pure functions `derivePublishState`, `formatPublishedDate`, and the `publish-folder-tree` helpers (`filterFolderTree`, `sortFolderTree`, `mergeFolderPaths`, `collectFolderKeys`, `toFolderPathKey`, `fromFolderPathKey`, `toDialFileTree`, `validateFolderName`, `getUniqueFolderName`, `getSiblingFolderNames`); the `PUBLISH_PANEL_CLASS` public class-name constant; and all associated types/interfaces (`PublishFolderNode`, `PublishHistoryEntry`, `PublishResourceSummary`, `PublishCalloutKind`, `PublishDerivationInput`, `PublishDerivedState`, `PublishFlowItem`, `UsePublishFlowOptions`, `UsePublishFlowResult`, `PublicationRule`, `PublicationRuleFunction`, `SaveToFolderAccessRulesProps`, `FolderNameValidationMessages`, every `*Labels`, `*Props`, `*Colors`, and `*Styles` interface, including `PublishAccessRulesProps`/`PublishAccessRuleEditorProps` and their labels, colors and styles). Internal-only helpers (e.g. `PublishPanel.tsx`'s unexported `calloutVariant`/`calloutMessage`/`withBoldFolderName`) SHALL NOT be exported from the barrel.

#### Scenario: Consumer imports the publish panel from the new package
- **WHEN** `apps/chat` or `libs/catalog` code writes `import { StandalonePublishPanel, usePublishFlow } from '@epam/ai-dial-publish-panel'`
- **THEN** the import resolves successfully and yields the same component/hook behavior as before the move

#### Scenario: Internal helper is not part of the public surface
- **WHEN** code outside `libs/publish-panel` attempts to import `calloutVariant` (or any other unexported internal helper) from `@epam/ai-dial-publish-panel`
- **THEN** the import fails to resolve, since the barrel does not re-export it

#### Scenario: Access-rules symbols are part of the public surface
- **WHEN** `apps/chat` code writes `import { PublicationRule, PublicationRuleFunction, PublishAccessRules } from '@epam/ai-dial-publish-panel'`
- **THEN** the import resolves and type-checks

#### Scenario: usePublishFlow's extended onPublish signature is exercised by both consumers
- **WHEN** `PublishConversationPanelContainer` and `DetailsPanel` each call `usePublishFlow`
- **THEN** both supply an `onPublish` assignable to the five-argument signature `(item, folderPath, author, publishCredentials, rules) => Promise<void>` — a callback declaring only the first three or four parameters remains assignable — and both read `author`/`setAuthor` from the hook's return value to wire into `PublishPanel`'s controlled props

#### Scenario: usePublishFlow's defaultAuthor option is exercised by both consumers
- **WHEN** `PublishConversationPanelContainer` and `DetailsPanel` each call `usePublishFlow`
- **THEN** both supply a `defaultAuthor` resolved by the host from the signed-in user's display name, with no session, claims, or context access inside the library

### Requirement: Save-to-folder panel components are exported
`@epam/ai-dial-publish-panel` (`libs/publish-panel/src/index.ts`) SHALL export:

- `StandaloneSaveToFolderPanel`, which renders the file manager's `FolderDestinationPanel` (`@epam/ai-dial-react-file-manager`) with this flow's sections;
- the models `StandaloneSaveToFolderPanelProps`, `SaveToFolderPanelLabels`, `SaveToFolderPanelColors`, `FolderDestination` (`{ rootKey: string; path: string[] }`) and `FolderDestinationRoot` (`{ key: string; label: string; items: PublishFolderNode[]; canCreateFolders?: boolean; hasAccessRules?: boolean }`) and `SaveToFolderAccessRulesProps`;
- the string enum `SaveVersionMode` (`Keep = 'keep'`, `New = 'new'`).

The components SHALL take every user-visible string from `labels`, with English defaults. Every color SHALL come from `colors`, applied as `var(--publish-panel-x, fallback)` in their `.module.scss`. Typography comes from `*ClassName` props whose defaults are kit `dial-*-text` classes.

The components SHALL know no resource ids, REST paths, i18n, routing or storage. The host supplies:

- the summary `resource`, `roots`, the committed `destination` and `onDestinationChange`;
- `onCreateFolder(rootKey, parentPath, name)`;
- optional version props: `versionMode`, `onVersionModeChange`, `currentVersion`, `newVersion`, `onNewVersionChange`, `newVersionError`;
- `isSubmitting`, `isSubmitDisabled`, `onSubmit` and `onClose`;
- optional `accessRules` (`SaveToFolderAccessRulesProps`: `rules`, `onRulesChange`, `ruleSourceOptions`, `isRulesLoading`, `hasRulesLoadError`, `labels`), supplied only when the host offers publication access rules.

The version section renders only when `version` (`SaveToFolderVersionProps`) is provided. The view state, the pending Change-view destination, the per-view header and the footer (Save, or Select) belong to `FolderDestinationPanel`; `StandaloneSaveToFolderPanel` passes it the Save action, the version, dependency, note and history sections as `mainSections`. The former `SaveToFolderPanel` body and `SaveToFolderView` enum no longer exist.

The main view shows the committed destination as the kit `FolderName` (the path joined with " / ", `destinationClassName` defaulting to `dial-small-semi-text`) followed by a small ghost Change button. When `accessRules` is passed and the pending destination belongs to a root with `hasAccessRules`, `StandaloneSaveToFolderPanel` SHALL render the lazily loaded `PublishAccessRules` below the tree in the Change view, through `FolderDestinationPanel.renderFolderViewFooter`; without `accessRules`, or for a root without `hasAccessRules`, no rules section renders and the editor chunk is not requested. The shell reports the pending destination through `onPendingDestinationChange`, including the reset to `destination` on entering and leaving that view, so the host can react to the folder the user is browsing and load that folder's rules.

#### Scenario: Unversioned host
- **WHEN** a host renders `StandaloneSaveToFolderPanel` without `versionMode`
- **THEN** no Version section is rendered

#### Scenario: Change view commits on Select only
- **WHEN** the user selects a folder in the Change view
- **THEN** `onDestinationChange` is not called until Select is pressed, and is never called when Back or Cancel is pressed

#### Scenario: Rules render only for a root that has them
- **GIVEN** `accessRules` is passed, the Organization root has `hasAccessRules: true` and the Personal root does not
- **WHEN** the user browses an Organization folder in the Change view, then a Personal folder
- **THEN** the rules section renders under the tree for the Organization folder and disappears for the Personal folder

#### Scenario: No rules without accessRules
- **WHEN** a host renders `StandaloneSaveToFolderPanel` without `accessRules`
- **THEN** no rules section renders for any root

#### Scenario: No history or dependencies
- **WHEN** `StandaloneSaveToFolderPanel` renders without `versionHistory` and `dependencies`
- **THEN** it renders no publish history and no dependencies list

## ADDED Requirements

### Requirement: usePublishFlow owns publication access rules when the host supplies a lookup

`usePublishFlow` (`libs/publish-panel/src/utils/use-publish-flow.ts`) SHALL own `rules`, `setRules`, `isRulesLoading` and `hasRulesLoadError`, and SHALL manage them only when the host passes `onFetchExistingRules`. The option's presence is the switch that tells the hook rules are offered; the hook reads no flag or config.

- With `onFetchExistingRules`: rules start as `[]`, are pre-filled on every folder selection and reset by `reset()` (see `publish-access-rules-editor`). `handleSubmit` SHALL call `onPublish(item, folderPath, author, publishCredentials, rules)`. The exception is a failed lookup the user has not edited since, which passes `undefined` (see `publish-access-rules-editor`).
- Without `onFetchExistingRules`: `rules` stays `[]`, `isRulesLoading` and `hasRulesLoadError` stay `false`, no lookup runs, and `handleSubmit` SHALL pass `undefined` as the fifth argument, so the host's request carries no `rules`.
- A direct write (`onPublishDirectly`, see "usePublishFlow can submit through a direct write") SHALL never receive rules.

A late lookup response for a previously selected folder SHALL be ignored (a request id or abort guard, cleaned up on folder change and unmount), so it never overwrites the current folder's rules. `setRules` SHALL be a stable `useCallback`, and the returned result object stays memoised as it is today.

#### Scenario: Without a lookup the host receives no rules
- **WHEN** a host calls `usePublishFlow` without `onFetchExistingRules` and the user publishes
- **THEN** `onPublish` is called with `undefined` as its fifth argument and no rules lookup was made

#### Scenario: With a lookup the host receives the edited rules
- **GIVEN** a host passes `onFetchExistingRules` that resolves `[{ source: 'role', function: 'CONTAIN', targets: ['eng'] }]` for folder `A`
- **WHEN** the user selects `A`, removes that rule, adds `{ source: 'title', function: 'EQUAL', targets: ['x'] }` and publishes
- **THEN** `onPublish` receives `[{ source: 'title', function: 'EQUAL', targets: ['x'] }]` as `rules`

#### Scenario: A stale lookup does not overwrite the current folder
- **GIVEN** the lookup for folder `A` is still pending
- **WHEN** the user selects folder `B`, and `A`'s lookup then resolves
- **THEN** `rules` reflects only `B`'s lookup result

#### Scenario: Four-argument callers keep compiling
- **WHEN** a host passes an `onPublish` declaring only `(item, folderPath, author, publishCredentials)`
- **THEN** it type-checks unchanged
