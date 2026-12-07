# reusable-prompt-selector-workflow Specification

## Purpose

Define the reusable `@epam/ai-dial-prompts` prompt-selection workflow (`usePromptSelectorOverlay`): the favorites overlay, the host-rendered browse modal, the parameters popup and their transitions, and the boundary between that library workflow and the app adapter (`apps/chat/src/components/PromptSelector/usePromptSelectorOverlay.tsx`) that supplies data, labels, enablement and the lazy catalog.

## Requirements

### Requirement: Prompt selection is a public UI workflow

`@epam/ai-dial-prompts` SHALL export `usePromptSelectorOverlay` and named public options/result/labels/prompt-input types. It SHALL accept structural prompt data, favorite IDs, favorite/insertion callbacks, resolved enablement, labels and a host catalog renderer. It SHALL own browse visibility, pending prompt and selection origin, reuse existing prompt components and canonical parameter utilities, and SHALL NOT import generated API DTOs, parent providers, routing, storage, feature flags or i18n.

#### Scenario: Favorite prompt without parameters

- **WHEN** a user chooses a favorite whose content has no valid double-brace parameters
- **THEN** the workflow closes selection and inserts the content once through the host callback without showing parameters

#### Scenario: Favorites update

- **WHEN** the user removes a favorite and the host supplies updated favorite IDs
- **THEN** the favorites list reflects the supplied data without a new library-owned request

### Requirement: Browse and parameter transitions survive popover dismissal

The workflow SHALL render browse and parameter surfaces independently of the transient Add-menu popover. Browse content SHALL come from the host renderer, which receives open state and select/close callbacks. Selection SHALL use the existing double-brace grammar and unique parameter ordering. A parameterized browse selection SHALL retain its browse context behind the popup and offer Back; direct/favorites entry SHALL omit Back. Submission SHALL resolve parameters, insert exactly once and close both surfaces. Cancel SHALL clear the pending prompt without insertion and preserve the existing underlying-browse behavior.

#### Scenario: Browse with parameters

- **WHEN** a prompt requiring parameters is selected from the host browse modal after the Add-menu popover closes
- **THEN** the parameters popup remains mounted, Back returns to browse, and submitting populated values inserts resolved content once and closes both surfaces

#### Scenario: Browse without parameters

- **WHEN** an unparameterized prompt is selected in browse
- **THEN** its content is inserted and the browse modal closes

#### Scenario: Direct catalog entry

- **WHEN** the host directly opens parameters for a prompt from its route-level Catalog action
- **THEN** no browse Back action is offered and cancel inserts nothing

### Requirement: Enablement and catalog remain host policy

The parent SHALL pass its resolved `OverlayFeature.Prompts` policy from its existing adapter; another host SHALL be able to pass true. Disabled mode SHALL expose no menu renderer, no browse or parameter surfaces, and a no-op direct-open handler. The host catalog SHALL remain lazy-loaded and the workflow SHALL NOT eagerly import a catalog implementation or fetch prompt/favorite data on menu open.

#### Scenario: Disabled parent and enabled client application

- **WHEN** a parent adapter supplies false and a second host supplies true
- **THEN** the parent exposes no prompt surface while the second host uses the same public workflow with its own catalog

### Requirement: The favorites list shows a skeleton while its data loads

`usePromptSelectorOverlay` SHALL accept `isLoading` and forward it to `FavoritePromptsPanel`; the app adapter (`apps/chat/src/components/PromptSelector/usePromptSelectorOverlay.tsx`) SHALL pass `true` while either the prompt listing (`usePrompts`) or the favorites (`useFavoriteApplications`) is loading. While loading, the panel SHALL render one `SkeletonListRows` block in the list's slot, timed by `useSkeletonTiming` with the `crossfade` option, and SHALL NOT render the empty-state hint, because a list that has not loaded is unknown, not empty. The header and the Browse action SHALL stay real and usable. The skeleton and the rows (or the hint) SHALL share one padding-free `relative` slot, so the leaving skeleton fades out over the content fading in. The shimmer's status region SHALL announce `labels.loadingLabel` (default `'Loading prompts'`; the app passes the `promptSelector.loading` translation key) only once the skeleton is drawn.

#### Scenario: Favorites still loading

- **WHEN** the Prompts entry of the Add menu opens before the prompts or favorites have loaded
- **THEN** the list area shows the skeleton instead of "Star a prompt to pin it here", and the loading label is announced only after the kit's show delay

#### Scenario: Loading finishes with no favorites

- **WHEN** loading finishes and the user has no favorite prompts
- **THEN** the empty-state hint appears only after the skeleton's minimum display time

### Requirement: Prompt UI preserves localization and accessibility

Labels SHALL be supplied by the host using existing translation keys, plus the favorites loading announcement (`promptSelector.loading`); no other new user-facing strings or feature flags SHALL be required. Existing keyboard/focus handling, accessible names, parameter validation and RTL/mobile behavior SHALL be preserved. Callbacks and derived lists SHALL be memoized. No new API endpoint, cache or telemetry transport SHALL be introduced.

#### Scenario: Localized keyboard flow

- **WHEN** a host renders the workflow with translated labels under RTL and navigates using the keyboard
- **THEN** favorites, browse and parameters retain accessible labels, focus restoration, logical layout and existing validation
