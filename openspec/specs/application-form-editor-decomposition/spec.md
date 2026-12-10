# application-form-editor-decomposition Specification

## Purpose

Defines how `ApplicationFormEditor` is split into focused hooks under `apps/chat/src/hooks/application-editor/`: which hook owns each state group, which hook order and dependency semantics the split keeps, and the characterization tests that pin the editor's behaviour.

## Requirements
### Requirement: Application form editor state groups live in focused hooks

`ApplicationFormEditor` (`apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`) SHALL delegate its state groups to these hooks. Each hook is in its own file under `apps/chat/src/hooks/application-editor/`, takes a `Params` object and has a JSDoc summary that explains why it exists:

| Hook | Owns |
| --- | --- |
| `useApplicationMetadataForm` | `wasCreatedThisSession`, the edited deployment from `useEditedApplication`, the metadata initial values and validation options, and `useMetadataForm` with a reseed key whose deployment part is frozen once a metadata-first create switched the session to edit mode and which also changes with a new `defaultMetadata` (a pending kind resolved on the same mount); returns `markCreatedThisSession` |
| `useApplicationSetupState` | the Setup values, their baseline and `latestSetupRef`, the Setup errors, `isLoadingSetup`, `isSetupReady`, `isEmbeddedEditorLoaded`, the Setup editor's own dirty flag, `isSetupDirty`, the `deploymentRef` layout effect, the one-shot `loadSetup` effect (deferred while `isKindPending`), the re-seed of all of these for a new `definition` on the same mount, the change, initialise and field-blur handlers, `validateSetupForSubmit` (the submit-time Setup validation, so the Setup errors have one writer), and `rebaselineSetup` |
| `useApplicationDescriptionRefinement` | the description refinement callback and labels, `useTextRefinement`, and `renderRefinableDescription` |
| `useApplicationNameConflict` | the conflicted name/version identity, the derived Metadata errors with the conflict message on Name, and the Name and Version blur handlers |
| `useApplicationPersist` | `switchToCreatedApp`, `isCreationBlocked` and `persist` |
| `useApplicationSavePanel` | whether Save goes through the Save panel, its open state and adapter, `openSavePanel`, the close and saved handlers, and the folder path, icon URL, uploaded-icon flag, dependency values and version it passes to the panel |
| `useApplicationSubmit` | `handleSubmit`, `proceedWithSave`, the confirmation popup's open state and its confirm and close handlers |
| `useApplicationPreview` | `isPreviewing`, `previewResetKey`, their handlers, the Preview-button registry, the focus-return effect and `handlePreviewStart` |

`ApplicationFormEditor` SHALL keep:

- the route and context reads its own render, `handleCancel` and the editor context need, and the derived `appId`, `isEditMode`, `isMetadataFirst`, creation decision, editor context and notification target;
- `isSaving` and the Setup handle ref `setupRef`, which several hooks share, set through a callback ref that also records whether the mounted Setup can start a preview;
- the Metadata column width state, avatar picker, labels and locale options;
- `useBuilderLeaveGuard` with `isDirty` as the OR of the metadata, Setup and Setup-editor dirty flags, and `handleCancel`;
- the render, including the lazy `ResourceSavePanelContainer` and its mount condition.

It SHALL keep its `Props` (`definition`, `creationCheck`, and the later optional `isKindPending` — see `schema-app-editor`) and its default export `memo(ApplicationFormEditor)`.

Each hook SHALL read the router, `t` and the app contexts it uses itself, and SHALL return to `ROUTES.Catalog` by importing it; its `Params` SHALL carry only editor state — values the component derives or owns, and the seams one hook hands another.

A spec that names a member of `ApplicationFormEditor`, such as `switchToCreatedApp`, `persist`, `previewResetKey` or the setup load, refers to that member in the hook this table assigns it to. The behaviour it describes still belongs to `ApplicationFormEditor`.

The hooks SHALL NOT create a React context, SHALL NOT change `ApplicationEditorFormDefinition` or `ApplicationSetupProps` (`apps/chat/src/models/application-editor.ts`), and SHALL NOT change any lib. No hook moves to `libs/chat-hooks`: each one reads the app's editor definition, `t`, routing, app contexts or `server-api`.

The split SHALL NOT change props, the DOM, i18n keys, notifications, navigation, API calls and their arguments, effect timing or memo behaviour. It introduces no endpoint, cache, feature gate, telemetry, user-visible string or direction-dependent UI. RTL impact: none. Accessibility impact: none; the always-mounted busy `LiveRegion`, the `inert` wrappers and the Preview focus return are unchanged. (Later, the loading overlay gave way to `EntityEditor`'s loading skeleton: the busy region announces only the saving label and only a save makes the editor `inert` — see `application-editor-registry`.)

#### Scenario: The component becomes a composer

- **WHEN** the last extraction slice is complete
- **THEN** `apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx` contains no `useEffect`, no `useLayoutEffect`, at most two `useState` (`isSaving` and the Metadata column width) and no `eslint-disable` comment
- **AND** each of the eight hooks lives in its own file under `apps/chat/src/hooks/application-editor/` with a JSDoc summary

#### Scenario: A metadata-first create still switches to edit mode in place

- **WHEN** a Quick App is created from the editor
- **THEN** the URL gains the new app id, the title and primary button switch to edit mode, the Name keeps the typed value even after the deployments list later returns a different display name, and leaving without further edits does not open the unsaved-changes dialog

### Requirement: Hook order and dependency semantics survive the split

Each extracted hook SHALL be called at the position of its group's first hook call today, in this order: `useApplicationMetadataForm`, `useApplicationSetupState`, then `isSaving` and `setupRef`, `useApplicationAvatarPicker` and the Metadata column values, `useApplicationDescriptionRefinement`, `useApplicationNameConflict`, `useBuilderLeaveGuard`, `useApplicationPersist`, `useApplicationSavePanel`, `useApplicationSubmit`, `useApplicationPreview`. Specifically:

- the `deploymentRef` layout effect and the `loadSetup` effect SHALL run after `useMetadataForm` and before `useApplicationAvatarPicker` and `useTextRefinement`;
- the Preview focus-return effect SHALL run after `useBuilderLeaveGuard`;
- the `loadSetup` effect SHALL keep `[appId, definition]` as its only dependencies, with its `eslint-disable-next-line react-hooks/exhaustive-deps` and justification moved unchanged, so the setup is loaded once per edited id and a deployments-list update never re-fetches it. No other `exhaustive-deps` suppression SHALL be added.

Every moved `useCallback` and `useMemo` SHALL keep its dependency array, except that a value it now receives as a param and that never changes identity (a `useState` setter, `setupRef`, `markCreatedThisSession`, `rebaselineSetup`) joins the array where the callback reads it, the imported `ROUTES.Catalog` replaces `returnUrl` and leaves the arrays it was in, and `handleSubmit` depends on `validateSetupForSubmit` instead of the Setup error setter and `t`. These memoisation constraints SHALL hold:

- `handleSetupChange`, `handleSavePanelClose`, `handleConfirmClose`, `handlePreviewReset`, `handleExitPreview`, `registerPreviewButton`, `markCreatedThisSession` and `rebaselineSetup` SHALL be stable for the component's lifetime;
- `onExit` passed to the definition's `Preview` SHALL stay a stable `useCallback`;
- the objects passed to `EntityEditor` (`resizableLeftColumn`) and `MetadataForm` (`labels`) SHALL stay memoised.

#### Scenario: The setup is loaded once per edited id

- **WHEN** a custom app opens in edit mode and the deployments list updates after `loadSetup` resolved
- **THEN** `loadSetup` has been called once, and the Setup values the user edited are not overwritten

#### Scenario: Focus returns to the visible Preview button

- **WHEN** the user leaves the preview with Back to setup
- **THEN** focus moves to the Preview button that is visible in the current layout, as before the split

### Requirement: Behaviour is pinned by characterization tests before code moves

Before any code moves, a new characterization spec `apps/chat/src/pages/ApplicationEditor/tests/ApplicationFormEditor.spec.tsx` SHALL render `ApplicationFormEditor` with fake definitions and SHALL pin each behaviour that no existing test covers:

- a Setup change clears the patched field's error only;
- field-blur validation uses the value from the same event cycle;
- `loadSetup` runs once per edited id;
- the busy `status` region announces the saving label while the editor is `inert`, and loading draws skeletons in the form slots with the editor still usable;
- a failed edit-mode update falls back to the `saveFailed` message with the trace id;
- a metadata-first create without an id raises the thrown error's own message, not the `createFailed` fallback, and stays in create mode;
- after a metadata-first create, leaving does not prompt and the next Save opens the Save panel;
- in the Save-panel flow, creation lost after mount raises the denied notification and opens no panel;
- cancelling the confirmation popup sends nothing;
- `onPreviewReset` remounts the `Preview`;
- a rejected `startPreview` keeps the editor and re-enables Save;
- the Save panel receives the derived folder path, icon URL, uploaded-icon flag, dependency values and version.

After that slice, the characterization spec and `apps/chat/src/pages/ApplicationEditor/tests/ApplicationEditorPage.spec.tsx`, `apps/chat/src/pages/ApplicationEditor/tests/customAppDefinition.spec.tsx`, `apps/chat/src/pages/ApplicationEditor/tests/quickAppDefinition.spec.tsx` and `apps/chat/src/pages/ApplicationEditor/tests/schemaAppDefinition.spec.tsx` SHALL NOT be edited, and their test counts SHALL equal the counts recorded after the characterization slice. Each new hook SHALL have its own spec in `apps/chat/src/hooks/application-editor/tests/`.

The tests SHALL use role, label and text queries, no `data-testid`, and SHALL assert observable calls and DOM, never render counts.

#### Scenario: Guard specs pass unchanged after every slice

- **WHEN** any extraction slice is complete
- **THEN** the five guard specs pass without edits since the characterization slice, with the recorded test counts

#### Scenario: Each hook has its own spec

- **WHEN** a slice adds a hook under `apps/chat/src/hooks/application-editor/`
- **THEN** the same slice adds its spec under `apps/chat/src/hooks/application-editor/tests/`, rendered with `renderHook`, injected params and mocks of the router, `react-i18next` and the contexts the hook reads

