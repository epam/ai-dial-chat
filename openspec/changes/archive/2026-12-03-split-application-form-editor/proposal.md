## Why

`apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx` has 879 lines, and its one component `ApplicationFormEditor` runs from line 111 to the end of the file. It holds 16 `useState`, 5 `useRef`, 13 `useMemo`, 20 `useCallback`, 2 `useEffect` and 1 `useLayoutEffect`. It is item F13 (`split-application-form-editor`, P1) of the local refactoring plan.

That state belongs to seven unrelated concerns: the metadata form and its reseed freeze, the Setup values and their baseline, description refinement, the name-conflict error, persisting, the Save panel, submit and confirmation, and the preview. They are coupled only through a handful of values (`setup`, `metadata.values`, `isSaving`, `setupRef`, `allowNextNavigation`). A fix in one concern means reading past all the others. The two most-edited callbacks, `persist` (87 lines) and `openSavePanel` (48 lines), have 18 and 8 dependencies.

No test renders `ApplicationFormEditor` on its own. It is covered only through `ApplicationEditorPage` in `apps/chat/src/pages/ApplicationEditor/tests/ApplicationEditorPage.spec.tsx` (17 tests) and the definition specs `customAppDefinition.spec.tsx` (26), `quickAppDefinition.spec.tsx` (32) and `schemaAppDefinition.spec.tsx` (22). Several branches with real logic are pinned by none of them (see design "Existing coverage").

## What Changes

Each state group moves into a focused hook in `apps/chat/src/hooks/application-editor/`, next to the three hooks already extracted from this editor (`useEditedApplication`, `useApplicationAvatarPicker`, `useMetadataLabels`). There is one hook per file, each with JSDoc that explains why it exists, a `Params` interface and a co-located spec in `apps/chat/src/hooks/application-editor/tests/`. The model is `apps/chat/src/hooks/application-editor/useEditedApplication.ts` for shape and `apps/chat/src/hooks/conversation/useActiveConversationBridge.ts` for page-owned values passed in as params. Code moves verbatim: the same callbacks, dependency arrays and comments.

| New hook | Takes from the component | Approx. moved lines |
| --- | --- | --- |
| `useApplicationMetadataForm` | `wasCreatedThisSession`, `useEditedApplication`, the metadata initial values and validation options, `useMetadataForm` with its reseed key | 28 |
| `useApplicationSetupState` | `setup`, `setupBaseline`, `latestSetupRef`, `setupErrors`, `isLoadingSetup`, `isSetupReady`, `isEmbeddedEditorLoaded`, `isSetupEditorDirty`, `isSetupDirty`, `deploymentRef` and its layout effect, the one-shot `loadSetup` effect (with its `exhaustive-deps` suppression), `handleSetupChange`, `handleSetupInitialize`, `handleSetupFieldBlur` | 120 |
| `useApplicationDescriptionRefinement` (`.tsx`) | `useTextRefinementCallback`, `useTextRefinementLabels`, `useTextRefinement`, `renderRefinableDescription` | 26 |
| `useApplicationNameConflict` | `conflictedIdentity`, `isNameConflicted`, `metadataErrors`, the Name and Version blur handlers | 34 |
| `useApplicationPersist` | `switchToCreatedApp`, `isCreationBlocked`, `persist` | 127 |
| `useApplicationSavePanel` | `isSavePanelFlow`, `isSavePanelOpen`, `saveAdapter`, `openSavePanel`, the close and saved handlers, the dependency values, folder path, icon URL and uploaded-icon flag (reads `useUser` itself) | 92 |
| `useApplicationSubmit` | `proceedWithSave`, `handleSubmit`, `isConfirmOpen` and its confirm and close handlers | 33 |
| `useApplicationPreview` | `isPreviewing`, `previewResetKey`, their handlers, the Preview-button registry and the focus-return effect, `handlePreviewStart` | 51 |

`ApplicationFormEditor` keeps the route and context reads its own render needs (each hook reads the ones it uses itself), the derived mode values (`appId`, `isEditMode`, `isMetadataFirst`, `context`, the notification target), `isSaving` (shared by Save and the preview start), `setupRef`, the Metadata column width and labels, the leave guard, `handleCancel`, and the render. It drops from 879 to under 480 lines with no `useEffect`, no `useLayoutEffect` and 2 `useState`.

No presentational sections are extracted. The JSX is prop wiring for `EntityEditor`, `MetadataForm`, the definition's `Setup` and `Preview`, the lazy Save panel and the confirmation popup (design D6).

Nothing moves to a lib. Every group reads `definition`, `t`, routing, app contexts or `server-api`, and the pure parts are a few lines each over app-owned types (design D7).

The first slice adds characterization tests for the behaviour no test pins today, in a new `apps/chat/src/pages/ApplicationEditor/tests/ApplicationFormEditor.spec.tsx` that renders the component with fake definitions. That spec and the four page and definition specs stay unedited after it.

No behaviour changes. Props, the default export (`memo(ApplicationFormEditor)`), the DOM, i18n keys, notifications, navigation, API calls, effect order and memo behaviour stay the same.

### Non-goals

- Changing `ApplicationEditorFormDefinition`, `ApplicationSetupProps`, any definition, `ApplicationEditorPage` or any lib (`@epam/ai-dial-builder-form`, `@epam/ai-dial-chat-hooks`, `@epam/ai-dial-chat-shared`).
- Fixing behaviour quirks found on the way. They are listed in design "Open Questions".
- Extracting JSX sections, or moving the `applicationsApi`/`publishApiClient`/`listApplicationFolders` imports behind a container hook (F17 `server-api-container-hooks` sets that convention).
- Splitting the definition specs.

### Acceptance criteria

- `ApplicationFormEditor.tsx` is under 480 lines, with 0 `useEffect`, 0 `useLayoutEffect`, at most 2 `useState` and no `eslint-disable`. Each new hook is under 250 lines and has a JSDoc summary. The measured numbers are recorded at close; a hook over target is recorded with its measured size, not trimmed by rewriting moved code.
- Before any extraction, the characterization cases listed in design D8 exist and pass against the unchanged component. After that, the characterization spec and `ApplicationEditorPage.spec.tsx`, `customAppDefinition.spec.tsx`, `quickAppDefinition.spec.tsx` and `schemaAppDefinition.spec.tsx` pass after every slice without edits, with the recorded test counts.
- Each new hook has its own spec in `apps/chat/src/hooks/application-editor/tests/`.
- Lint and typecheck report nothing new in touched files; `npm run validate:specs` and `npm run validate:docs` pass.

### Alternatives considered

1. **Leave the component as is** (conservative baseline). No delivery risk, but the component stays a P1 god component, and the untested branches stay untested.
2. **One `useApplicationFormController` hook that returns everything.** Rejected: it moves the god component into a god hook and hides the coupling, as rejected in `split-conversation-view` and `split-conversation-page`.
3. **Hooks plus presentational sections** (`ApplicationEditorBusyOverlay`, `ApplicationSavePanelSection`). Rejected for now: the sections would be thin prop relays; a section that reads no app context belongs in a lib under `.claude/rules/apps.md`; and the Save panel's `lazy` boundary must stay where it is (design D6).
4. **One hook per concern, called at the old position** (chosen). Each hook names one concern, each slice moves one group, and effect order is preserved by construction (design D2).

### Rollback

The change is internal to `apps/chat` and not breaking. Each slice is one commit, so `git revert` of a slice restores that group, with no data, API, lib or host change.

## Capabilities

### New Capabilities

- `application-form-editor-decomposition`: which hook owns each state group of `ApplicationFormEditor`, what the component keeps, the call-order and memoisation constraints the split preserves, the characterization tests that pin the behaviour, and how other specs' references to component members (`switchToCreatedApp`, `persist`, `previewResetKey`, the load effect) map to the new owners.

### Modified Capabilities

- `app-preview-chat`: the "Preview is a full-page mode" requirement says `ApplicationFormEditor` owns `isPreviewing` and `previewResetKey` as "local `useState`". They move into `useApplicationPreview`; the delta restates the ownership. Behaviour is unchanged.

The other specs that cite `ApplicationFormEditor` describe what it does, and that does not change: `application-editor-registry` ("Shared page lifecycle", "Create strategies"), `app-editor-flow` (the dirty-state OR, the resizable Metadata column, which stays in the component), `builder-unsaved-changes-guard`, `catalog-creation-role-restrictions`, `custom-app-editor`, `schema-app-editor`, `resource-save-panel`, `entity-operation-notifications`, `content-locale-configuration` and `toolset-editor-library`. The ownership table in the new capability resolves member names.

## Impact

- **Code:** `apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx` is edited. Eight hooks are added in `apps/chat/src/hooks/application-editor/`, each with a spec in `apps/chat/src/hooks/application-editor/tests/`.
- **Tests:** a new characterization spec `apps/chat/src/pages/ApplicationEditor/tests/ApplicationFormEditor.spec.tsx` is added first and frozen. The existing module mocks in the page and definition specs keep working, because the hooks import the same modules (`context/DeploymentsContext`, `context/NotificationContext`, `context/auth/UserContext`, `hooks/useOperationNotification`, `server-api/*`).
- **Bundle:** none. The hooks are imported only by `ApplicationFormEditor`, inside the lazy editor route. The Save panel stays `React.lazy` in the component (`.claude/rules/bundle-performance.md`).
- **i18n:** no new user-visible strings and no key changes.
- **RTL, a11y:** none. The DOM, the `LiveRegion` and focus return are unchanged.
- **Docs:** none. No `docs/` file or README cites the component's internals.
- **Libs, backend, feature gating, telemetry:** unaffected.
