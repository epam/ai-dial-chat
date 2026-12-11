# publish-panel-library Specification

## Purpose

The standalone publish-panel library: its public surface, and the independence from catalog models, i18n, and app context it must keep.

## Requirements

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

### Requirement: The library has no dependency on catalog domain models
`PublishPanel` and `StandalonePublishPanel` SHALL NOT import `CatalogItem`, `EntityHeader`, or any other symbol from `@epam/ai-dial-catalog`. `PublishPanel` SHALL accept an optional `renderSummary?: () => ReactNode` prop in place of the removed `item?: CatalogItem` prop. The summary row SHALL render through `@epam/ai-dial-chat-shared`'s `ResourceSummary`: when `resource?.type` is set, the typed `ResourceSummary` (type, `resource.title`, `resource.version`, `resource.iconUrl`) renders and `renderSummary` is ignored; otherwise `renderSummary()`'s return value renders inside `ResourceSummary` when provided, and the title-only `resource.title` row renders when it is absent. `StandalonePublishPanel` SHALL forward the same `renderSummary` prop through to `PublishPanel` without inspecting it. `usePublishFlow`'s generic type parameter default SHALL be `<TItem extends PublishFlowItem = PublishFlowItem>`, not `CatalogItem`.

#### Scenario: PublishPanel renders a caller-supplied summary
- **WHEN** a consumer renders `<PublishPanel renderSummary={() => <CustomHeader />} ... />`
- **THEN** `CustomHeader`'s output appears where the entity-header block previously rendered, with no reference to `CatalogItem` inside `PublishPanel` itself

#### Scenario: PublishPanel falls back to the resource summary
- **WHEN** a consumer renders `<PublishPanel resource={{ title: 'Q3 planning notes' }} ... />` without `renderSummary` or `resource.type`
- **THEN** the panel renders the existing title-only summary row, matching current conversation-publish behavior

#### Scenario: Static analysis confirms no catalog import
- **WHEN** `libs/publish-panel/src/**` is searched for imports of `@epam/ai-dial-catalog` or relative paths into `libs/catalog`
- **THEN** no such import exists

### Requirement: The library has no dependency on i18n, server-api, or app-level context
All user-facing strings SHALL be supplied via `labels` (`*Labels`) props with English-language defaults. The library SHALL NOT import `react-i18next`, `i18next`, any module under `apps/chat/src/server-api`, `@epam/chat-api-client`, or any app-level React Context/provider (matching the library-isolation contract in AGENTS.md §Library isolation).

#### Scenario: No i18n import
- **WHEN** `libs/publish-panel/src/**` is searched for `react-i18next`/`i18next` imports
- **THEN** none are found; all copy is passed in via props

#### Scenario: No server-api or generated-client import
- **WHEN** `libs/publish-panel/src/**` is searched for imports from `apps/chat/src/server-api` or `@epam/chat-api-client`
- **THEN** none are found

### Requirement: The library builds as an independent Nx/Vite publishable project
`libs/publish-panel` SHALL define a `package.json` (`name: "@epam/ai-dial-publish-panel"`, `private: true`, `nx.tags: ["publishable"]`, `nx.targets.publish` running the shared `tools/publish-lib.mjs`, and a `./styles.css` export of `./dist/index.css`), a `vite.config.mts` (React + `dts()` plugins plus the shared lib-Tailwind and published-styles verification plugins, `build.lib` entry `src/index.ts` with `formats: ['es']`, React, `@epam/ai-dial-ui-kit`, `@tabler/icons-react`, `@epam/ai-dial-chat-shared`, and `@epam/ai-dial-react-file-manager` externalized via `build.rolldownOptions.external`, and a test-only `test.alias` resolving `@epam/ai-dial-chat-shared` from source), and a `tsconfig.json` / `tsconfig.lib.json` / `tsconfig.spec.json` triad. `tsconfig.base.json`'s `compilerOptions.paths` SHALL register `"@epam/ai-dial-publish-panel/*": ["./libs/publish-panel/*"]`. A `README.md` SHALL document the package's purpose, public exports, and the `renderSummary` extension point.

#### Scenario: Library builds standalone
- **WHEN** `npm exec nx build publish-panel` is run
- **THEN** it succeeds and emits declaration files via `dts()`, independent of `libs/catalog`

#### Scenario: Path alias resolves for consumers
- **WHEN** `apps/chat` or `libs/catalog` source imports `@epam/ai-dial-publish-panel`
- **THEN** TypeScript and Vite resolve it via the `tsconfig.base.json` path alias without error

### Requirement: Moving the code preserves RTL and accessibility behavior unchanged
Since this is a structural extraction and not a behavior change, all RTL logical-property usage (`ms-*`/`me-*`, `start-*`/`end-*`) and existing accessibility semantics (dialog roles, `aria-live` regions, list semantics on `PublishHistoryList`, keyboard dismissal) already implemented on the moved components SHALL be preserved; the library SHALL NOT introduce new physical-direction classes or remove any existing ARIA attribute. `StandalonePublishPanel` now renders inside the ui-kit `SideDrawer`, which owns the slide-in edge, the `role="dialog"`, focus trapping, and Escape handling.

#### Scenario: RTL slide-in behavior comes from the kit drawer
- **WHEN** `StandalonePublishPanel` is rendered with `dir="rtl"` on an ancestor
- **THEN** it slides in from the drawer's logical edge as implemented by the ui-kit `SideDrawer`, with no physical-direction class added by the library

#### Scenario: Accessibility attributes survive the move
- **WHEN** the moved components are inspected after relocation
- **THEN** every ARIA role/attribute present before the move (e.g. `PublishHistoryList`'s `<ul>`/`<li>` list semantics, and the submit-error callout's `role="alert"` supplied by the ui-kit `Notification` error variant) is still present, unchanged

### Requirement: usePublishFlow reports the publish rejection reason to the host

`usePublishFlow`'s `handleSubmit` SHALL bind the rejection thrown by `onPublish` and pass it to a new optional option `onPublishError?: (item: TItem, folderPath: string[], error: unknown) => void`, the symmetric counterpart of the existing `onPublishSuccess`. A bindingless `catch` that discards the error SHALL NOT be used, since the rejection carries the only means of resolving the failed response's server message and trace ID ([GitHub issue #7898](https://github.com/epam/ai-dial-chat/issues/7898)).

`onPublishError` SHALL be called after `hasSubmitError` is set and before `handleSubmit` resolves to `false`. The hook SHALL NOT await the callback, so `isSubmitting` clears without waiting on host-side work such as parsing a response body; the callback's declared return type SHALL therefore be `void`.

The library SHALL NOT itself display a notification, toast, or any user-visible failure copy beyond the existing `PublishCalloutKind.SubmitError` callout, whose text remains a host-supplied `PublishPanelLabels.submitError` label with an English default. Notification presentation stays entirely with the host, consistent with the library's no-i18n and no-host-integration rules.

`onPublishError` SHALL be part of the public surface via the already-exported `UsePublishFlowOptions` type, and `libs/catalog` SHALL thread it from `CatalogProps` → `Catalog` → `DetailsPanel` → `usePublishFlow` so catalog hosts can supply it.

#### Scenario: A rejected publish reaches the host with the original error
- **GIVEN** a host supplies `onPublishError` and its `onPublish` rejects with an error
- **WHEN** the user submits the publish flow
- **THEN** `onPublishError` is called exactly once with the item, the selected folder path, and that same error object
- **AND** `hasSubmitError` is `true`, `isSubmitting` is `false`, and `handleSubmit` resolves to `false`

#### Scenario: A successful publish never invokes the error callback
- **GIVEN** a host supplies both `onPublishSuccess` and `onPublishError`
- **WHEN** the publish request succeeds
- **THEN** only `onPublishSuccess` is called

#### Scenario: Omitting the callback keeps the previous behavior
- **GIVEN** a host does not supply `onPublishError`
- **WHEN** its `onPublish` rejects
- **THEN** `hasSubmitError` is still set and `handleSubmit` still resolves to `false`, with no error thrown from the hook

#### Scenario: The library still renders no failure notification of its own
- **WHEN** a publish request fails
- **THEN** the only library-rendered failure feedback is the submit-error callout, and no notification/toast is created inside `libs/publish-panel`

### Requirement: usePublishFlow owns the publication's display author

`usePublishFlow` SHALL own the display-author value for the publish flow, exactly as it already owns folder selection.

`UsePublishFlowOptions` SHALL gain an optional `defaultAuthor?: string`, defaulting to `''`. `UsePublishFlowResult` SHALL gain `author: string` and `setAuthor: (author: string) => void`.

The hook SHALL seed `author` from `defaultAuthor` and SHALL keep an internal "edited" flag, initially false. While that flag is false, a subsequent change to `defaultAuthor` SHALL replace the current `author`; once `setAuthor` has been called, later `defaultAuthor` changes SHALL be ignored. This exists because the host resolves the display name asynchronously — it can arrive after the panel first renders, and it changes when a different user's session loads — so neither a one-shot `useState` seed nor an unconditional sync is correct on its own.

`handleSubmit` SHALL pass the current `author`, trimmed, as `onPublish`'s third argument. `reset()` SHALL restore `author` to the current `defaultAuthor` and clear the edited flag, alongside the folder and submit-error state it already resets.

The library SHALL NOT resolve the author itself: it holds no notion of a session, OIDC claims, or the signed-in user, per AGENTS.md §Library isolation. `defaultAuthor` is the app-level adapter contract carrying that host knowledge into the lib.

#### Scenario: Author is seeded from defaultAuthor

- **WHEN** a host calls `usePublishFlow({ defaultAuthor: 'Daniil Pavlov', ... })`
- **THEN** the returned `author` is `'Daniil Pavlov'` on first render

#### Scenario: Late-arriving defaultAuthor replaces an untouched value

- **GIVEN** the hook was first called with `defaultAuthor: ''` because the user profile had not loaded
- **WHEN** the host re-renders with `defaultAuthor: 'Daniil Pavlov'` and `setAuthor` has never been called
- **THEN** the returned `author` becomes `'Daniil Pavlov'`

#### Scenario: Late-arriving defaultAuthor does not overwrite an edited value

- **GIVEN** the user has changed the field via `setAuthor('DIAL Team')`
- **WHEN** the host re-renders with a different `defaultAuthor`
- **THEN** the returned `author` stays `'DIAL Team'`

#### Scenario: Submit forwards the trimmed author

- **GIVEN** `author` is `'  DIAL Team  '` and a destination folder is selected
- **WHEN** `handleSubmit()` runs
- **THEN** `onPublish` is called with `'DIAL Team'` as its fourth argument

#### Scenario: Reset restores the prefill

- **GIVEN** the user has changed the field via `setAuthor('DIAL Team')`
- **WHEN** `reset()` runs
- **THEN** `author` returns to the current `defaultAuthor` and a later `defaultAuthor` change replaces it again

#### Scenario: Omitted defaultAuthor leaves the field empty

- **WHEN** a host calls `usePublishFlow` without `defaultAuthor`
- **THEN** `author` is `''` and `onPublish` receives `''`, leaving the decision to the host's own publish call

### Requirement: PublishPanel renders a controlled author field below the destination folder

`PublishPanel` SHALL render, only when `onAuthorChange` is supplied, a labelled, single-line text input for the publication's display author inside the destination-folder block of the main view: after the destination row and its callout. `StandalonePublishPanel` SHALL forward the same props through to `PublishPanel` without inspecting them.

`PublishPanelProps` and `StandalonePublishPanelProps` SHALL each carry controlled props `author?: string` (default `''`) and `onAuthorChange?: (author: string) => void`, following the controlled-prop pattern of `onPublishCredentialsChange`. Supplying `onAuthorChange` is what renders the field, the same way `onPublishCredentialsChange` renders the credentials opt-in: a host that collects the author elsewhere omits it and gets a panel without the field, with no other layout change.

The field SHALL be rendered with ui-kit 2.0 `Input` (`labelProps`, `placeholder`, `caption`, `maxLength={200}`, `disabled` while `isSubmitting` is true), matching the panel's other kit 2.0 fields. It SHALL never block submission: an empty author is a valid state, and no inline error or callout is introduced for it.

`PublishPanelLabels` SHALL gain optional `authorLabel`, `authorPlaceholder`, and `authorHint` entries with English defaults (`'Author'`, `'Author name'`, and `'Shown as the publication’s author. Defaults to you — replace it to credit a team instead.'`), so the library stays free of i18n per AGENTS.md §Library isolation.

Accessibility: the input SHALL be associated with its visible label through `Input`'s `labelProps` (not a bare `aria-label`), SHALL be reachable in the panel's natural tab order directly after the destination row, and SHALL carry its hint as the field's `caption` so it is announced as the field's description. No new live region is required, because the field produces no dynamic feedback.

RTL/direction impact: none beyond what the surrounding panel already provides. The field uses ui-kit `Input` and existing layout utilities with CSS logical properties only; no directional icon is added, so no `rtl:` mirroring applies.

Memoisation: no new `useMemo`/`useCallback` is required. The field is a controlled input whose value and change handler come from `usePublishFlow`, whose `setAuthor` is already stable.

#### Scenario: Field renders after the destination row

- **WHEN** the publish panel is open on its main view
- **THEN** the author input appears after the destination row (and its callout, when shown)

#### Scenario: Field is omitted without onAuthorChange

- **WHEN** the publish panel renders on its main view without `onAuthorChange`
- **THEN** no author input is rendered, and the destination row and credentials opt-in are unaffected

#### Scenario: Editing the field calls onAuthorChange

- **WHEN** the user types in the author input
- **THEN** `onAuthorChange` is called with the input's next value, and the rendered value comes from the `author` prop

#### Scenario: Field is disabled while a publish request is in flight

- **GIVEN** `isSubmitting` is true
- **THEN** the author input is disabled, alongside the folder tree

#### Scenario: Empty author does not block submission

- **GIVEN** the user clears the author input and a destination folder is selected
- **THEN** the Publish action stays enabled and no error callout appears

#### Scenario: Labels fall back to English defaults

- **WHEN** a consumer renders `PublishPanel` without `labels.authorLabel`
- **THEN** the field renders with the library's English default label, with no i18n import inside the library

#### Scenario: StandalonePublishPanel forwards the author props unchanged

- **WHEN** a consumer renders `<StandalonePublishPanel author={author} onAuthorChange={setAuthor} ... />`
- **THEN** the inner `PublishPanel` receives both values unmodified

### Requirement: PublishPanel renders an optional, host-driven credentials opt-in

`PublishPanel` SHALL accept an optional credentials section:

- `publishCredentials?: boolean` — the current value;
- `onPublishCredentialsChange?: (value: boolean) => void` — called with the next value on toggle;
- `labels.credentialsLabel?: string` — the checkbox label, defaulting to `'Publish with my credentials'`;
- `labels.credentialsHint?: string` — the caption below it, defaulting to `'Members will use this without signing in themselves. Your credential itself is never shown to them.'`.

The section SHALL render only when `onPublishCredentialsChange` is supplied, so a host that has no use for it (a conversation publish panel, for example) gets exactly the panel it has today. When rendered, it SHALL sit inside the destination block alongside the author field, and SHALL be `disabled` while `isSubmitting` is `true`, matching every other field in the panel.

The control SHALL be ui-kit's 2.0 `Checkbox` with `labelProps={{ label }}`, `caption={hint}`, and `isSelected={publishCredentials}`, so the hint is wired as the control's accessible description by the kit rather than by hand-rolled ARIA. The hint SHALL state the consequence of ticking the box, not merely restate the label.

The library SHALL hold no knowledge of what the flag means to any backend. It SHALL NOT reference toolsets, credential levels, authentication types, sign-in status, or DIAL Core; the decision of whether to offer the control, and all of its copy, belong to the host — consistent with the library's existing independence from catalog domain models, i18n, and app context.

#### Scenario: Host supplies the change handler

- **WHEN** `PublishPanel` receives `onPublishCredentialsChange`
- **THEN** the credentials checkbox renders with the supplied (or default) label and caption, reflecting `publishCredentials`

#### Scenario: Host omits the change handler

- **WHEN** `PublishPanel` receives no `onPublishCredentialsChange`
- **THEN** no credentials checkbox is rendered and the panel is identical to its pre-change output

#### Scenario: Toggling reports the next value

- **WHEN** the user toggles the checkbox
- **THEN** `onPublishCredentialsChange` is called with the negation of the current `publishCredentials`, and the panel holds no state of its own for it

#### Scenario: The control is disabled while submitting

- **WHEN** `isSubmitting` is `true`
- **THEN** the credentials checkbox is disabled

#### Scenario: The hint is the control's accessible description

- **WHEN** the credentials checkbox is rendered with a caption
- **THEN** assistive technology reads the caption as the checkbox's description, and the caption states what happens when the box is ticked

### Requirement: usePublishFlow owns the credentials opt-in and always clears it

`usePublishFlow` SHALL own the credentials opt-in as flow state alongside `author`:

- `publishCredentials: boolean`, initialised to `false`;
- `setPublishCredentials: (value: boolean) => void`;
- `reset()` SHALL restore it to `false`, together with the folder selection, locally created folders, and submit error it already resets.

The value SHALL NOT be derived from, or pre-filled by, publish history, the selected destination folder, or a previous publication. Selecting it is always a deliberate act, so a folder whose previous publication carried shared credentials SHALL still open with the option cleared.

`onPublish` SHALL receive it as a fourth positional argument: `onPublish(item, folderPath, author, publishCredentials)`. A host callback that declares only the first three parameters remains assignable and keeps compiling.

`handleSubmit` SHALL pass the current value; a successful publish SHALL NOT clear it on its own, because the flow is closed and `reset()` runs on close.

#### Scenario: The option starts cleared

- **WHEN** `usePublishFlow` initialises
- **THEN** `publishCredentials` is `false`

#### Scenario: reset clears a selected option

- **GIVEN** the user has set `publishCredentials` to `true`
- **WHEN** `reset()` is called
- **THEN** `publishCredentials` is `false` again

#### Scenario: A previous publication with shared credentials does not pre-select it

- **GIVEN** publish history contains an entry for the selected folder whose `publishCredentials` is `true`
- **WHEN** the flow is initialised and that folder is selected
- **THEN** `publishCredentials` is `false`

#### Scenario: The value reaches onPublish

- **GIVEN** `publishCredentials` is `true` and a destination folder is selected
- **WHEN** `handleSubmit()` runs
- **THEN** `onPublish` is called with `true` as its fourth argument

#### Scenario: A three-parameter host callback still works

- **WHEN** a host passes an `onPublish` declaring only `(item, folderPath, author)`
- **THEN** the call type-checks and behaves exactly as before, ignoring the extra argument

### Requirement: PublishHistoryEntry records whether a publication carried shared credentials

`PublishHistoryEntry` SHALL gain `publishCredentials?: boolean`, meaning that publication requested the publisher's credentials be shared. It is optional on the model because an unversioned or host-synthesised entry may not know, and absent SHALL read the same as `false`.

`PublishHistoryList` SHALL mark entries whose `publishCredentials` is `true` with a host-supplied label (`sharedCredentialsLabel`, defaulting to `'Shared credentials'`), rendered as a ui-kit `Tag`. The marker SHALL be text, not an icon alone; any icon rendered beside it SHALL carry `aria-hidden`. Entries without the flag SHALL render exactly as they do today.

The marker reports what a publication **requested**. The library SHALL NOT claim the credential was applied, and SHALL NOT display, echo, or accept any credential value.

#### Scenario: An entry with shared credentials is marked

- **WHEN** `PublishHistoryList` renders an entry whose `publishCredentials` is `true`
- **THEN** that row carries the shared-credentials label as text

#### Scenario: An entry without the flag is unchanged

- **WHEN** `PublishHistoryList` renders an entry whose `publishCredentials` is `false` or absent
- **THEN** that row renders exactly as it did before this change, with no marker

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

### Requirement: StandaloneSaveToFolderPanel lists private dependencies in the main view

`StandaloneSaveToFolderPanelProps` (`libs/publish-panel/src/models/save-to-folder-panel.ts`) SHALL accept optional `dependencies?: PublishDependency[]`, `dependenciesLabels?: PublishDependenciesLabels`, `dependenciesStyles?: PublishDependenciesStyles` and `dependenciesNote?: string`, and `StandaloneSaveToFolderPanel` SHALL render `PublishDependenciesList` with the first three in the main view only, above the versions history. The section SHALL be informational: it SHALL NOT change `isSubmitDisabled` or any submit behavior, and SHALL render nothing while `dependencies` is omitted or empty and no note is given. When `dependenciesNote` is given and `dependencies` is omitted or empty, the panel SHALL render that text as a plain paragraph in the same place, under the section's heading from `dependenciesLabels`; when both are given the list is rendered and the note is not. The panel SHALL NOT decide when the section or the note applies; the host passes them only for the destinations and resource kinds that need them, and the library learns nothing about the resource's kind.

#### Scenario: Dependencies are listed in the main view
- **WHEN** `StandaloneSaveToFolderPanel` renders the main view with `dependencies` holding one prompt
- **THEN** the dependencies heading and the prompt's name are present

#### Scenario: Empty or omitted list renders nothing
- **WHEN** `dependencies` is `[]` or omitted and no `dependenciesNote` is given
- **THEN** no dependencies section is rendered

#### Scenario: Note without a list
- **WHEN** `dependencies` is omitted and `dependenciesNote` is "Dependencies are saved together."
- **THEN** the dependencies heading and that text are present and no rows are rendered

#### Scenario: List wins over the note
- **WHEN** `dependencies` holds one prompt and `dependenciesNote` is also given
- **THEN** the prompt is listed and the note is not rendered

#### Scenario: Folder view shows no section
- **WHEN** the panel renders the folder view with `dependencies` non-empty
- **THEN** no dependencies section is rendered

### Requirement: FolderDestinationTree supports multiple roots
The file manager's `FolderDestinationTree` (`@epam/ai-dial-react-file-manager`), which this library renders through `FolderDestinationPanel` and `FolderDestinationPanelBody` rather than exporting, SHALL accept optional `roots?: FolderDestinationRoot[]`, `destination?: FolderDestination` and `onDestinationChange?: (destination: FolderDestination | undefined) => void`. When `roots` is given:

- the tree renders one always-expanded top-level node per root, in order;
- each root node and every folder under it is selectable;
- search filters all roots, and inline creation targets the root the parent belongs to, using the same validation as the single-root mode;
- arrow-key navigation moves across root boundaries;
- a root with `canCreateFolders: false` offers no create actions.

When `roots` is absent, `items` / `rootLabel` / `selectedPath` / `onSelectedPathChange` SHALL behave exactly as before.

#### Scenario: Selecting a folder under the second root
- **WHEN** the tree has roots `personal` and `organization` and the user clicks `organization › EPAM › Delivery`
- **THEN** `onDestinationChange` receives `{ rootKey: 'organization', path: ['EPAM', 'Delivery'] }`

#### Scenario: Single-root callers are unchanged
- **WHEN** the tree is rendered with `items` and `rootLabel` only
- **THEN** it renders and selects exactly as before this change

### Requirement: PublishPanel picks the destination through a drill-in folder view
`PublishPanel` SHALL render one of two views, chosen by its `view` prop (`PublishPanelView`, default `Main`), matching the save-to-folder panel. The main view SHALL show the entity summary, a "Publish to folder" heading, and a destination row with the committed path (`rootFolderLabel` followed by `selectedFolderPath`, joined with ` / ` in one truncating `FolderName`), or `noFolderSelectedLabel` beside an accent folder icon when nothing is selected. The whole row SHALL be one full-width button that calls `onChangeFolderClick`: a filled field without a border (`--pp-destination-bg`, hover and keyboard focus `--pp-destination-bg-hover`) with a trailing chevron mirrored in RTL, whose background turns to `--pp-destination-bg-invalid` while the no-access callout shows, and which is disabled while submitting. The callout, author field and credentials opt-in SHALL follow the row. The `ChangeFolder` view SHALL show only the folder search and the file manager's `FolderDestinationTree`, bound to `pendingFolderPath` and `onPendingFolderPathChange`.

`usePublishFolderView` SHALL hold the view and the pending folder: opening copies the committed folder into the pending one, `selectFolder` commits a defined pending folder through `onSelectedFolderPathChange` and returns to the main view, `backToMain` returns without committing, and every opening of the flow starts on the main view. `PublishFooter` SHALL render Cancel and Select in place of the submit action when `view` is `ChangeFolder`. `StandalonePublishPanel` and the catalog `DetailsPanel` SHALL title the folder view "Change folder" and show a Back button that returns to the main view.

Accessibility: the destination row SHALL be a `group` named `destinationAriaLabel`; the field button SHALL take its name from the path or placeholder and carry `changeFolderLabel` or `chooseFolderLabel` as its accessible description. The folder view root SHALL be a named `group` that receives focus when the view opens, and focus SHALL return to the field button when the main view comes back.

#### Scenario: Choosing a folder commits it only on Select
- **WHEN** the user presses the destination field, picks a folder in the tree and presses Select
- **THEN** `onSelectedFolderPathChange` is called with that folder and the main view shows its path in the destination row

#### Scenario: Leaving the folder view discards the pick
- **WHEN** the user picks a folder in the folder view and presses Back or Cancel
- **THEN** the committed folder is unchanged and the main view is shown

### Requirement: PublishPanel lists private dependencies in a read-only section

`PublishPanel` (`libs/publish-panel/src/components/PublishPanel/PublishPanel.tsx`) SHALL accept an optional `dependencies?: PublishDependency[]` prop, and, in the way `PublishPanelLabels` and `PublishPanelStyles` already nest per-section fields, an optional `dependenciesLabels?: PublishDependenciesLabels` field inside `PublishPanelLabels` and an optional `dependencies?: PublishDependenciesStyles` field inside `PublishPanelStyles`. `StandalonePublishPanel` SHALL forward the new `dependencies` prop unchanged, without inspecting it; its existing `labels` and `styles` already reach `PublishPanel`, so no other new prop is added to it, to `libs/catalog` or to a host.

`PublishDependency` is `{ id: string; name: string; version?: string; type: PublishDependencyType; location: string; iconUrl?: string; isFolder?: boolean }`, where `PublishDependencyType` is a string enum with the members `Application`, `Toolset`, `Prompt`, `Skill` and `File`. Both are exported from `libs/publish-panel/src/index.ts`.

When `dependencies` is absent or empty the section SHALL NOT render and SHALL leave no gap, so a host that supplies nothing renders exactly today's panel. When it is non-empty, the section SHALL render in the Main view as its last section, below the destination folder and author block, as:

- a heading from `dependenciesLabels.title`;
- the description `dependenciesLabels.description`, presented according to `dependenciesLabels.appearance`, a member of the exported string enum `PublishDependenciesAppearance` (`Warning`, `Published`). When the host passes nothing the appearance SHALL be `Warning` and the title, description and announcement defaults SHALL be today's, so a host that supplies nothing renders exactly today's section;
- in the `Warning` appearance the description is a warning `Notification` (ui-kit 2.0 `NotificationType.SectionMessage`) and each row is an icon, then the name with `version` appended when present, and a second line with the type label and the location, which is omitted together with its separator when `location` is empty;
- in the `Published` appearance the description is a plain muted caption directly under the heading, with no notification and no warning, and each row is a 40px icon with 12px rounded corners, 12px before the text, the type label above the name (the type label upper-cased and in the accent color), the `version` appended to the name when present, the `location` after the type label when not empty, and a thin divider between rows.

The section is informational: rows SHALL NOT be interactive, selectable or removable, and the section SHALL NOT change the submit button's enabled state or the callout derivation.

The library SHALL NOT know why a host picks an appearance. A host that publishes the listed dependencies together with the item passes `Published` with text saying so; a host that only warns passes nothing. Every color of the `Published` appearance (`captionText`, `typeText`, `divider`) SHALL come from `PublishDependenciesColors` as a `--pp-dependencies-*` CSS variable with a token fallback, and its typography from `captionClassName` and `typeClassName` props defaulted to kit classes.

Accessibility: the section SHALL be a landmark-free `section` named by its heading (`aria-labelledby`), the rows SHALL be `<li>` items of a `<ul>`, and when the section first appears or its count changes the panel SHALL announce `dependenciesLabels.getAnnouncement(count)` through the ui-kit `LiveRegion`, mounted before the text it announces.

RTL: all spacing and alignment SHALL use logical Tailwind classes (`ms-*`, `me-*`, `ps-*`, `pe-*`, `text-start`). The icon is decorative (the name always stands beside it) and is chosen by the entity, never invented per kind: an application, toolset, prompt or skill shows `DeploymentIcon` from `@epam/ai-dial-chat-shared` (the host-resolved `iconUrl`, else the initials of the name, as the panel's own header does), and a `File` shows the UI kit's `FileIcon`, whose glyph is picked from the extension in `name`, or the folder glyph when `isFolder` is `true`.

Memoisation: none required; the host keeps the `dependencies` array identity stable between renders (the `usePublishDependencies` hook returns a module-level empty array).

The app host's strings for the **application** panel SHALL be new i18n keys (`publish.dependenciesPublishedTitle` whose English text is `Dependencies`, `publish.dependenciesPublishedDescription` with the `{{entity}}` placeholder, `publish.dependenciesPublishedAnnouncement_one` and `publish.dependenciesPublishedAnnouncement_other`) added to `apps/chat/src/i18n/locales/en.json`; the existing `publish.dependenciesTitle`, `publish.dependenciesDescription` and announcement keys SHALL stay unchanged and keep serving the conversation and project panels.

#### Scenario: Private dependencies are shown
- **WHEN** `PublishPanel` renders with `dependencies` holding one prompt and one toolset and no `dependenciesLabels`
- **THEN** the panel shows today's title, a warning, and two rows, each with its type label, name and location

#### Scenario: Host publishes the dependencies with the item
- **WHEN** a host passes `dependenciesLabels` with `title: 'Dependencies'`, text saying the artifacts are published with the item and `appearance: PublishDependenciesAppearance.Published`
- **THEN** the section shows that title and text as a plain caption, with no notification and no warning, and each row shows the type label above the name

#### Scenario: Default appearance is a warning
- **WHEN** `dependenciesLabels.appearance` is omitted
- **THEN** the description is a warning notification and the rows keep their compact layout

#### Scenario: No dependencies renders today's panel
- **WHEN** `PublishPanel` renders with `dependencies` omitted or `[]`
- **THEN** no dependencies heading, notification or list is present

#### Scenario: Versioned dependency shows its version
- **WHEN** a dependency has `version: '1.0.0'` and `name: 'Search'`
- **THEN** its row shows `Search` with `1.0.0`

#### Scenario: Root-level dependency shows no location
- **WHEN** a dependency's `location` is `''`
- **THEN** its second line shows only the type label, with no separator

#### Scenario: Section does not affect submit
- **WHEN** the panel has a valid destination and non-empty dependencies
- **THEN** the submit button is enabled exactly as it would be without the section

#### Scenario: Appearance is announced
- **WHEN** dependencies arrive after the panel has opened
- **THEN** the live region announces the count

#### Scenario: Conversation and project panels are unchanged
- **WHEN** the conversation or project publish panel renders with dependencies
- **THEN** it shows the same title, warning and announcement as before this change

### Requirement: The dependencies section is themeable and carries only host-supplied text and data

Every user-visible string of the section SHALL come from `PublishDependenciesLabels` (`title`, `description`, `typeLabels` keyed by `PublishDependencyType`, and `getAnnouncement: (count: number) => string`, the function form the repo's libs use for count-dependent text) with English defaults. Every colour SHALL come from `PublishDependenciesColors` as `var(--pp-dependencies-*, fallback)` in the component's `.module.scss`, set through `buildCssVars`, and every `dial-*-text` class SHALL come from `*ClassName` props whose defaults are kit classes. The library SHALL NOT import `react-i18next`, a generated client, a server-api module, an app context, or build an endpoint path; it receives the list as data.

`PUBLISH_PANEL_CLASS` SHALL gain stable public class names for the section, its list and its rows, and `libs/publish-panel/README.md` SHALL document the new exports, props, labels, colours and class-name table (`npm run validate:docs` checks both directions).

#### Scenario: Host supplies labels
- **WHEN** a host passes `labels.dependenciesLabels` with translated text
- **THEN** the section renders that text and none of the English defaults

#### Scenario: Library stays host-agnostic
- **WHEN** `libs/publish-panel/src/**` is searched for `react-i18next`, `@epam/ai-dial-chat-api-client`, `server-api` and `/api/`
- **THEN** no such reference is found

#### Scenario: README and class names agree
- **WHEN** `npm run validate:docs` runs after the change
- **THEN** it passes, with the new public class names present in the README table

### Requirement: Publish panel shows an admin-approval banner

`PublishPanel` SHALL render the `PublishCalloutKind.Info` state as a ui-kit `Notification` (`NotificationType.SectionMessage`, `NotificationVariant.Info`) with a title and a message, directly below the destination row and above the author field, spaced 16px from both. Its text SHALL come from `PublishPanelLabels.adminApprovalTitle` (default `'Admin approval required'`) and `PublishPanelLabels.adminApprovalMessage`, whose English default does not name an entity; a host SHALL replace it to name what is being published. The replace-warning, no-access and submit-error callouts SHALL take the banner's place when they apply, and no banner SHALL show while no folder is selected or a request is in flight. `libs/catalog` SHALL accept `resolvePublishApprovalLabels(item)` on `Catalog` and `DetailsPanel`, merged over `publishLabels`, so the message can name the item's kind.

#### Scenario: Fresh folder with write access
- **WHEN** a folder is selected, the user can publish to it and the version is not there yet
- **THEN** the banner shows with the title and message labels

#### Scenario: Another callout applies
- **WHEN** the version already exists, the user lacks write access, or the last submit failed
- **THEN** that callout shows and the banner does not

#### Scenario: Host names the entity
- **WHEN** the host passes an `adminApprovalMessage` naming an application, conversation or project
- **THEN** the banner renders that text instead of the English default

### Requirement: FolderDestinationTree supports a per-row disabled state with a reason
The file manager's `FolderDestinationTree` (`@epam/ai-dial-react-file-manager`) SHALL accept an optional `getDisabledReason?: (destination: FolderDestination) => string | undefined` (in single-root mode `rootKey` is the empty string). A folder for which it returns a non-empty string SHALL render disabled with that string as its reason: `aria-disabled="true"`, not selectable by click, Enter or Space, still reachable by keyboard and arrow navigation, and still expandable so its children can be reached. The reason SHALL show as a kit tooltip on hover and focus and SHALL also be exposed through `aria-describedby` on the row, so it never depends on hover. The disabled look SHALL NOT rely on color or opacity alone. The tree takes no rights data and knows no unit: the host decides and passes the text. If the tree turns out not to support a per-row disabled state with a reason, the work stops and is reported before anything is built around it. When the callback is absent, or returns `undefined` for every folder, the tree behaves exactly as before. The whole-tree `disabled` prop keeps its meaning and wins over the per-row state. Search results and the existing keyboard navigation include disabled rows, and inline folder creation is not offered under a disabled folder. Layout uses logical properties and the tooltip places by `start`/`end`.

`StandaloneSaveToFolderPanel`, `PublishPanel` and `StandalonePublishPanel` SHALL forward `getDisabledReason` to the tree, so a host sets one callback per panel (the catalog's details panel takes it as `getPublishDisabledReason`). `StandaloneSaveToFolderPanel` passes the same callback to `FolderDestinationPanel`, whose main view owns showing and announcing the reason of the committed destination under the destination row; this library no longer renders that notice itself.

#### Scenario: Disabled row cannot be selected
- **WHEN** `getDisabledReason` returns a reason for `{ rootKey: 'organization', path: ['EPAM', 'Sales'] }` and the user clicks that row
- **THEN** `onDestinationChange` is not called

#### Scenario: Reason reaches assistive technology
- **WHEN** keyboard focus reaches a disabled row
- **THEN** the row has `aria-disabled="true"` and its accessible description is the reason text, and the tooltip shows it

#### Scenario: Children of a disabled folder stay reachable
- **WHEN** a disabled folder is expanded and `getDisabledReason` returns `undefined` for its child
- **THEN** the child is selectable

#### Scenario: No callback, no change
- **WHEN** the tree is rendered without `getDisabledReason`
- **THEN** it renders, selects and navigates exactly as before this change

#### Scenario: Whole-tree disabled wins
- **WHEN** the tree has `disabled` set and `getDisabledReason` returns `undefined` for a folder
- **THEN** that folder is still disabled

### Requirement: StandaloneSaveToFolderPanel can show a notice under the destination

`StandaloneSaveToFolderPanelProps` SHALL accept an optional `destinationNote?: string`, and `StandaloneSaveToFolderPanel` SHALL render it in the main view as a plain paragraph under the destination path, in the same section. The panel SHALL render it as given, SHALL NOT decide when it applies, SHALL NOT change `isSubmitDisabled` or any submit behavior because of it, and SHALL NOT put it in a live region. It SHALL render nothing while `destinationNote` is omitted or empty, and nothing in the folder view.

Both notes (`dependenciesNote` and `destinationNote`) SHALL take their typography from the optional `noteClassName` prop, whose default is `'dial-small-text'`, and their text color from `SaveToFolderPanelColors.noteText`, set as the CSS custom property `--stf-note-text` and falling back to `--text-secondary`. The notes SHALL use no physical left/right classes.

#### Scenario: Destination note is shown
- **WHEN** `StandaloneSaveToFolderPanel` renders the main view with `destinationNote` "The icon will not be copied."
- **THEN** that text is present under the destination and is not inside an element with role `alert` or `status`

#### Scenario: No note
- **WHEN** `destinationNote` is omitted
- **THEN** no paragraph is rendered under the destination

#### Scenario: Notes in a right-to-left page
- **WHEN** both notes are rendered under `dir="rtl"`
- **THEN** both are plain text in reading order and carry no physical direction classes

### Requirement: usePublishFlow can submit through a direct write
`UsePublishFlowOptions` SHALL gain two optional options: `canPublishDirectlyTo?: (folderPath: string[]) => boolean` and `onPublishDirectly?: (item: TItem, folderPath: string[]) => Promise<void>`. `UsePublishFlowResult` SHALL gain `isDirectWrite: boolean`, `true` when a folder is selected and both options are supplied and `canPublishDirectlyTo` holds for it. While `isDirectWrite` is `true`, `handleSubmit` SHALL call `onPublishDirectly` instead of `onPublish`, with the same success, error and taken-target handling (`onPublishSuccess`, `onPublishError`, `isTargetTakenError`, `hasSubmitError`), and SHALL NOT send author or credentials. `onPublishSuccess` receives `isDirectWrite` as an additive third argument, so a host can word a save into the folder differently from a filed request; a callback declaring two parameters stays assignable. A host that supplies neither option sees no change. The library SHALL learn nothing about endpoints, rights data or the `publications` namespace: the predicate and the callback arrive from the host.

#### Scenario: Direct folder
- **WHEN** `canPublishDirectlyTo` returns `true` for the selected folder and the user submits
- **THEN** `onPublishDirectly` is called, `onPublish` is not, and `onPublishSuccess` runs on resolve

#### Scenario: Request folder
- **WHEN** `canPublishDirectlyTo` returns `false`
- **THEN** `onPublish` is called as before

#### Scenario: Options omitted
- **WHEN** the host passes neither option
- **THEN** `isDirectWrite` is `false` and behaviour is unchanged

#### Scenario: Taken target on a direct write
- **WHEN** `onPublishDirectly` rejects and `isTargetTakenError` recognises the error
- **THEN** the selected folder is marked taken instead of setting `hasSubmitError`

### Requirement: PublishPanel renders a direct destination
`PublishPanel` SHALL also accept an optional host-supplied `directUnavailableNote?: string` (default none), a finished sentence for when the direct path is unavailable for a reason the host names; the library decides nothing about it. While the admin-approval callout is shown, the sentence SHALL be rendered inside that same callout as a continuation of its text, so the panel shows one callout. When a callout of another kind is shown instead of the admin-approval callout, the sentence SHALL be rendered as an information callout of its own while submit is still possible (a failed submit that can be retried, or a replace that is allowed), and SHALL NOT be rendered while submit is blocked. It SHALL NOT be rendered when `isDirectWrite` is `true`. `PublishPanel` SHALL accept optional `isDirectWrite?: boolean` (default `false`) and, for `true`, SHALL NOT render the author field or the credentials checkbox, SHALL render `labels.directWriteNote` (optional, default none: rendered only when the host supplies it) in the credentials section's place. The panel takes no decision of its own: the host passes the flow's `isDirectWrite`.

#### Scenario: Direct destination
- **WHEN** `isDirectWrite` is `true`
- **THEN** none of the three publication-only sections is rendered and the note is shown when `labels.directWriteNote` is supplied

#### Scenario: Direct path unavailable because of dependencies
- **WHEN** the host supplies `directUnavailableNote`, `isDirectWrite` is `false` and the admin-approval callout is shown
- **THEN** the sentence is the continuation of that callout's text in the same block, no second callout is rendered, and submit files a request as usual

#### Scenario: Another callout, submit still possible
- **WHEN** the host supplies `directUnavailableNote`, `isDirectWrite` is `false` and a callout of another kind is shown instead of the approval callout while submit is enabled (the replace warning with replace allowed, or a failed submit)
- **THEN** the sentence is rendered as an information callout of its own

#### Scenario: Another callout, submit blocked
- **WHEN** the host supplies `directUnavailableNote`, `isDirectWrite` is `false` and a callout of another kind is shown while submit is disabled (the replace warning with replace not allowed)
- **THEN** the sentence is not rendered

#### Scenario: Direct write ignores the note
- **WHEN** the host supplies `directUnavailableNote` and `isDirectWrite` is `true`
- **THEN** the sentence is not rendered

#### Scenario: Default
- **WHEN** `isDirectWrite` is omitted
- **THEN** the panel renders exactly as before

### Requirement: usePublishFlow checks whether the target in the selected folder is taken

`usePublishFlow` SHALL accept an optional host callback `onCheckTargetExists(item, folderPath)` that resolves to a boolean, and SHALL call it whenever the selected folder changes to a defined folder, and whenever `item.version` changes while a folder is selected. The result SHALL be exposed as `isTargetTaken` and the in-flight state as `isTargetChecking`. The hook SHALL NOT know what the host sends: how the target is derived or checked stays with the host.

The check SHALL be skipped, with `isTargetTaken` `false` and `isTargetChecking` `false`, when no folder is selected, when `onCheckTargetExists` is omitted, when the selected folder was created in the current session, and when the item's own publication history already holds it in that folder (`hasExistingPublicationInFolder`). A result that arrives after the folder or version changed again SHALL be discarded. A rejected callback SHALL leave `isTargetTaken` `false`, `isTargetChecking` `false` and SHALL NOT set `hasSubmitError`.

When `onPublish` rejects and the host reports the rejection as a taken target, the hook SHALL expose `isTargetTaken` as `true` for the selected folder, so the panel shows the same callout as after the pre-check. The host reports this by an optional `isTargetTakenError(error)` predicate; without it the rejection keeps behaving as `hasSubmitError`.

`isTargetTaken` and `isTargetChecking` SHALL be reset by `reset`.

#### Scenario: Selecting a folder triggers one check
- **GIVEN** a host supplies `onCheckTargetExists` and the user has not selected a folder
- **WHEN** the user selects folder `A`
- **THEN** the callback is called once with the item and `["A"]`, and `isTargetChecking` is `true` until it resolves

#### Scenario: Changing the version re-checks
- **GIVEN** folder `A` is selected and the check resolved
- **WHEN** `item.version` changes
- **THEN** the callback is called again for `A` with the new item

#### Scenario: Stale result is discarded
- **GIVEN** a check for folder `A` is in flight
- **WHEN** the user selects folder `B` and `A`'s check resolves `true` afterwards
- **THEN** `isTargetTaken` stays for `B` and is not set by `A`'s result

#### Scenario: Own history short-circuits the check
- **GIVEN** the selected folder is in the item's own publish history for this version
- **WHEN** the folder is selected
- **THEN** the callback is not called

#### Scenario: Failed check does not block
- **WHEN** `onCheckTargetExists` rejects
- **THEN** `isTargetTaken` is `false`, `isTargetChecking` is `false` and `hasSubmitError` is unchanged

#### Scenario: Submit rejected as a taken target
- **GIVEN** the host's `isTargetTakenError` returns `true` for the rejection of `onPublish`
- **WHEN** the user submits
- **THEN** `isTargetTaken` is `true` and the generic submit-error callout is not shown

### Requirement: derivePublishState and PublishPanel show a target-taken callout and disable Publish

`derivePublishState` SHALL accept `isTargetTaken` and `isTargetChecking` and return a new callout kind for a taken target. The order of the outcomes SHALL be: submitting; blocked by the host (see "PublishPanel shows a host-supplied blocked reason and disables Publish"); no folder selected; no write access; target check in flight (submit disabled, no callout); the last submit failed (`SubmitError`); the item's own publication already in the folder (`ReplaceWarning`); target taken (the new kind); then the informational callout. A taken target SHALL disable submit regardless of `allowReplace`.

`PublishPanel` SHALL render the new kind in the same slot and warning style as `ReplaceWarning`, with the folder name emphasised the same way, using host-supplied labels `targetTakenLabel` and `targetTakenVersionedLabel`, each with an English default and a `{folder}` placeholder (the versioned one also `{version}`). The panel SHALL use the versioned label when the resource has a version and the plain one otherwise, so a host does not choose between them. The callout SHALL be the same kit notification the panel's other callouts use. The label, like every other text of the library, SHALL come from the host. `README.md` SHALL list the new option, result fields and label.

#### Scenario: Taken target disables Publish
- **GIVEN** a folder is selected, the user has write access, and `isTargetTaken` is `true`
- **WHEN** the panel renders
- **THEN** the target-taken callout is shown under the destination row and the submit button is disabled

#### Scenario: Label follows the resource's version
- **WHEN** the callout is shown for a resource with a version
- **THEN** it uses `targetTakenVersionedLabel`; for a resource without a version it uses `targetTakenLabel`

#### Scenario: Own publication wins
- **GIVEN** `hasExistingPublicationInFolder` and `isTargetTaken` are both `true` (no failed submit)
- **WHEN** the panel renders
- **THEN** only the `ReplaceWarning` callout is shown

#### Scenario: Checking disables Publish without a callout
- **WHEN** `isTargetChecking` is `true`
- **THEN** the submit button is disabled and no target-taken callout is shown

#### Scenario: No access wins over a taken target
- **GIVEN** the user has no write access to the folder
- **WHEN** `isTargetTaken` is `true`
- **THEN** the no-access callout is shown, not the target-taken one

### Requirement: PublishPanel shows a host-supplied blocked reason and disables Publish

`PublishPanel` and `StandalonePublishPanel` SHALL accept an optional `blockedReason?: PublishBlockedReason` (default none), where `PublishBlockedReason` is `{ title: string; message: string }`, exported as a type from `libs/publish-panel/src/index.ts`. It is for a host that knows the item cannot be published yet (for example it depends on a resource that has to be published first); the library decides nothing about when that is and has no label of its own for it. `derivePublishState` SHALL accept an optional `isBlocked` (the panels pass `blockedReason != null`) and, when it is `true`, return the new callout kind `PublishCalloutKind.Blocked` with submit disabled, ahead of every outcome except a request in flight (which keeps its loading state, `PublishCalloutKind.None`). It SHALL hold whether or not a folder is selected, whether or not the user has write access, and whatever `allowReplace` says.

`PublishPanel` SHALL render `Blocked` in the callout slot of the other kinds as a ui-kit `Notification` (`NotificationType.SectionMessage`, `NotificationVariant.Warning`) with `blockedReason.title` as its title and `blockedReason.message` as its message, and SHALL NOT render the admin-approval callout or any other callout beside it. `StandalonePublishPanel` SHALL forward `blockedReason` to `PublishPanel` and use the same `isBlocked` for the footer's Publish. `README.md` SHALL describe `blockedReason`, `PublishBlockedReason`, `isBlocked` and the `Blocked` kind.

#### Scenario: Blocked before a folder is selected
- **GIVEN** the host supplies `blockedReason` and no folder is selected
- **WHEN** the panel renders
- **THEN** the warning with the title and the message is shown and the submit button is disabled

#### Scenario: Blocked wins over folder callouts
- **GIVEN** the host supplies `blockedReason`, a folder is selected and `hasExistingPublicationInFolder` is `true`
- **WHEN** the panel renders
- **THEN** only the blocked warning is shown, not the replace warning or the admin-approval callout, and submit is disabled

#### Scenario: Request in flight
- **GIVEN** the host supplies `blockedReason` and `isSubmitting` is `true`
- **WHEN** `derivePublishState` runs
- **THEN** the callout kind is `None` and submit is disabled and loading

#### Scenario: Standalone shell
- **WHEN** `StandalonePublishPanel` receives `blockedReason`
- **THEN** the panel body receives it unchanged and the footer's Publish is disabled

#### Scenario: Default
- **WHEN** `blockedReason` is omitted
- **THEN** the panel renders exactly as before

### Requirement: The Save and Publish panels render an optional Versions history section

The package SHALL export a versions history section component that renders rows handed to it. Each row carries the version, a flag for the current version, the status (Not published, which draws no badge, In review, Published or unknown), the folder text, the last modified date and the author line. The section SHALL take every string through a `*Labels` prop with an English default, every color through a `*Colors` prop as `var(--<prefix>-x, fallback)` set with `buildCssVars`, and typography through a `*ClassName` prop. It SHALL render loading, empty, error and retry states from props, announce loading and error through the kit `LiveRegion`, use logical properties, and import no host module. It SHALL NOT build REST paths, call an API client, read app storage or navigate.

`SaveToFolderPanel` (and so `StandaloneSaveToFolderPanel`) and `PublishPanel` (and so `StandalonePublishPanel`) SHALL render the section as the last section of their main body when the host passes its props, and SHALL render nothing when the host omits them. The existing `PublishHistoryList` component and the per-folder `PublishHistoryEntry` model SHALL be left as they are. `libs/publish-panel/README.md` SHALL document the new export, props, labels and colors, and `npm run validate:docs` SHALL pass.

#### Scenario: Section only when the host supplies the props
- **WHEN** a host renders `SaveToFolderPanel` or `PublishPanel` without the history props
- **THEN** no Versions history section is rendered

#### Scenario: Section renders handed rows
- **WHEN** the section receives three rows
- **THEN** it renders three rows in the given order, with no action on any row

#### Scenario: Error keeps the rows
- **WHEN** the section receives rows and an error flag for the statuses
- **THEN** the rows stay visible, the error message is announced, and **Retry** calls the host callback

#### Scenario: Both panels share one component
- **WHEN** the Save panel and the Publish panel are rendered with the same rows
- **THEN** the sections look and read the same

### Requirement: The access-rules section draws its rules list as a skeleton while existing rules load

While `isLoading` is `true` (the host is fetching the selected folder's existing rules), `PublishAccessRules` (`libs/publish-panel/src/components/PublishAccessRules/PublishAccessRules.tsx`) SHALL follow the `loading-skeletons` capability: the rules list slot SHALL hold one kit `SkeletonShimmer` of three `Skeleton` bars (widths cycling `SKELETON_BAR_WIDTHS`, tones alternating `SkeletonTone.Sunken` and `SkeletonTone.Base`) timed by `useSkeletonTiming(isLoading, { crossfade: true })`, and the loaded rules SHALL crossfade in. The section SHALL NOT render a spinner or visible loading text for this load; `labels.loadingLabel` SHALL be the shimmer's announcement, set only while the skeleton is drawn. The heading and the folder hints SHALL stay rendered and usable. "Add rule" SHALL stay rendered but disabled until the loaded rules are shown (`showContent`), because a rule added meanwhile would be hidden behind the skeleton and then replaced by the folder's loaded rules. A `PublishAccessRuleEditor` already open when the load starts SHALL keep its fields and Cancel usable, but its Save SHALL be disabled (`isSaveDisabled`) and `PublishAccessRules` SHALL ignore a save until the loaded rules are shown. The load-error notice and `labels.rulesLoadedAnnouncement` SHALL wait until the loaded state is shown (`showContent`). The section SHALL expose no typography or colour for a loading message: the former `loadingClassName` prop and `PublishAccessRulesColors.loadingText` field were removed.

#### Scenario: Existing rules load slowly
- **WHEN** the existing rules take longer than `SKELETON_DELAY_MS`
- **THEN** the rules list is a skeleton, "Add rule" is disabled, the loading label is announced, and the rules replace the skeleton once loading ends and the skeleton has shown for `SKELETON_MIN_DURATION_MS`
- **AND** "Add rule" is enabled once the rules are shown

#### Scenario: Existing rules load fast
- **WHEN** the existing rules arrive within `SKELETON_DELAY_MS`
- **THEN** no skeleton is drawn, nothing is announced for the load, and "Add rule" is enabled as soon as the rules arrive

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
