## Context

`ApplicationFormEditor` (`apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx`, 879 lines on `origin/development` at the time of writing) is the shared form editor behind `ApplicationEditorPage` for every kind without `renderPage`: the Quick App (`quickAppDefinition`, `MetadataFirst`, embedded editor, Preview), the schema-form app (`schemaAppDefinition`) and the custom app (`customAppDefinition`), both `AllAtOnce` with `loadSetup`, `update` and a `savePanel`. `ApplicationEditorPage` renders it keyed by the resolved kind with two props, `definition` and `creationCheck`. It is the default export `memo(ApplicationFormEditor)`.

Three hooks were already extracted from it earlier and live in `apps/chat/src/hooks/application-editor/`: `useEditedApplication` (deployment resolution), `useApplicationAvatarPicker` and `useMetadataLabels`. They are not state groups of this component and are not changed here; the new hooks join them.

### Baseline (measured)

| Metric | Value |
| --- | --- |
| Lines | 879 (component body lines 111–877) |
| `useState` | 16 |
| `useRef` | 5 (`latestSetupRef`, `setupRef`, `deploymentRef`, `previewButtonsRef`, `wasPreviewingRef`) |
| `useMemo` | 13 |
| `useCallback` | 20 |
| `useEffect` / `useLayoutEffect` | 2 / 1 |
| `eslint-disable` | 1 (`react-hooks/exhaustive-deps` on the `loadSetup` effect) |
| JSX return | ~145 lines (lines 732–876) |

### Measured at close

Component 457 lines (target under 480) with 2 `useState`, 1 `useRef`, 0 `useEffect`/`useLayoutEffect`, 0 `eslint-disable`. Hooks: `useApplicationMetadataForm` 89, `useApplicationSetupState` 212, `useApplicationDescriptionRefinement` 73, `useApplicationNameConflict` 95, `useApplicationPersist` 255 (over the 250 target from moved code plus its 23-member `Params`; recorded, not trimmed, see "Risks"), `useApplicationSavePanel` 238, `useApplicationSubmit` 98, `useApplicationPreview` 119.

After the review fixes (tasks 12): component 431 lines; `useApplicationSetupState` 220, `useApplicationNameConflict` 92, `useApplicationPersist` 245 (16-member `Params`, under the target), `useApplicationSavePanel` 233, `useApplicationSubmit` 93.

### State inventory (declaration order)

| Group | Members | Consumed by |
| --- | --- | --- |
| G1 Metadata form | `wasCreatedThisSession` (S1), `useEditedApplication`, `metadataInitialValues`, `metadataValidationOptions`, `useMetadataForm` (`reseedKey` frozen at `undefined` once S1 is set) | `MetadataForm`, every save path, `isSavePanelFlow`, `isLoading` |
| G2 Setup | `setup` (S2), `setupBaseline` (S3), `latestSetupRef`, `setupErrors` (S4), `isLoadingSetup` (S5), `isSetupReady` (S6), `isEmbeddedEditorLoaded` (S7), `deploymentRef` + `useLayoutEffect` (E0), the one-shot `loadSetup` effect (E1), `handleSetupChange`, `handleSetupInitialize`, `isSetupEditorDirty` (S14), `isSetupDirty`, `handleSetupFieldBlur` | `Setup` props, leave guard, submit validation, `switchToCreatedApp`, `isBusy`, submit/Preview disabled |
| G3 Busy | `isSaving` (S8) | persist, preview start, overlay, `EntityEditor.isSubmitting`, refinement `disabled`, `Setup.isSubmitting` |
| G4 Metadata column | `avatarPicker`, `metadataWidth` (S12), `resizableMetadata`, `metadataFormLabels`, `metadataLabels`, `localeOptions` | `EntityEditor`, `MetadataForm`, Save panel icon |
| G5 Description refinement | `onRefineDescription`, `refinementLabels`, `descriptionRefinement`, `renderRefinableDescription` | `MetadataForm.renderDescription`, submit disabled |
| G6 Name conflict | `conflictedIdentity` (S13), `isNameConflicted`, `metadataErrors`, `handleNameBlur`, `handleVersionBlur` | `MetadataForm`, `persist` (writes S13) |
| G7 Leave guard | `useBuilderLeaveGuard` → `allowNextNavigation` | persist, `switchToCreatedApp`, Save panel saved |
| G8 Persist | `handleCancel`, `switchToCreatedApp`, `isCreationBlocked`, `persist` | submit |
| G9 Save panel | `isSavePanelFlow`, `isSavePanelOpen` (S15), `savePanelDependencyValues`, `savedVersion`, `saveAdapter` (S16), `openSavePanel`, `handleSavePanelClose`, `currentFolderPath`, `useUser`, `hasUploadedIcon`, `savePanelIconUrl`, `handleSavePanelSaved` | `ResourceSavePanelContainer` (lazy), submit |
| G10 Submit | `proceedWithSave`, `handleSubmit`, `isConfirmOpen` (S11), `handleConfirm`, `handleConfirmClose` | `EntityEditor.onSubmit`, `Setup.onSubmit`, `ConfirmationPopup` |
| G11 Preview | `isPreviewing` (S9), `previewResetKey` (S10), `handlePreviewReset`, `handleExitPreview`, `previewButtonsRef`, `registerPreviewButton`, `wasPreviewingRef` + focus effect (E2), `handlePreviewStart` | Preview button, wrappers' `hidden`/`inert`, `Preview` |

`setupRef` (the Setup handle) is read by persist, the Save panel's embedded adapter and the preview start, and is passed to `Setup` as `ref`.

### Existing coverage

97 tests render the component through `ApplicationEditorPage`: `ApplicationEditorPage.spec.tsx` 17 (a fake `AllAtOnce` kind without `savePanel`, plus 3 registry cases), `customAppDefinition.spec.tsx` 26, `quickAppDefinition.spec.tsx` 32, `schemaAppDefinition.spec.tsx` 22. The hook specs in `apps/chat/src/hooks/application-editor/tests/` add 12 for the three existing hooks. All pass on the baseline.

Pinned today: metadata/Setup validation blocking the request; the 409 conflict paths (fake kind, quick create, custom rename); generic create failure; metadata-first create switching to edit in place and the reseed freeze (#9169 guard); reseed once in edit mode; `loadSetup` failure returning to the catalog; update in place; the custom and quick Save panel paths; confirmation then save; Save/Preview disabled until ready; preview open, exit and focus return; the leave-guard cases per kind, including `onInitialize` baseline capture (schema app) and the iframe dirty flag (quick app); the resizable column; description refinement.

Pinned by nothing (each is real logic that moves):

1. `handleSetupChange` clears the errors of the patched keys only.
2. `handleSetupFieldBlur` validates the value from the same event cycle (`latestSetupRef`).
3. `loadSetup` runs once per `appId` and does not re-run when the deployments list updates.
4. The busy `LiveRegion` announces `loadingOverlay` while the setup loads and `savingOverlay` while saving, from the same node, and the editor wrapper is `inert` meanwhile.
5. A failed edit-mode `update` without an API message falls back to `messageKeys.saveFailed` with the trace id.
6. A metadata-first create whose result has no `id` raises an error notification with the thrown error's own message (`Created application has no id`, untranslated: `getApiErrorDetails` falls back to `Error.message`, so the `createFailed` fallback is never reached) and stays in create mode.
7. Leaving right after a metadata-first create does not prompt (`switchToCreatedApp` re-baselines metadata and Setup), and the next Save of that session opens the Save panel (`wasCreatedThisSession`).
8. In the Save-panel flow, a creation permission lost while the form is open shows the denied notification and opens no panel.
9. Cancelling the confirmation popup closes it and sends nothing.
10. `onPreviewReset` remounts `Preview` (the `previewResetKey` bump).
11. A rejected `startPreview` keeps the editor visible, shows no preview and re-enables Save.
12. The Save panel receives the derived `currentFolderPath`, `iconUrl` (through `avatarPicker.resolveIconUrl`), `hasUploadedIcon` (own-bucket file id), `dependencyValues` and `currentVersion`.

## Goals / Non-Goals

**Goals:**

- One hook per state concern, named after what it owns, called from the component at the position of the group's first hook call today.
- Characterization tests for the twelve unpinned branches, in their own slice, before any code moves.
- Explicit decisions for the one `exhaustive-deps` suppression, the shared `isSaving`/`setupRef`, JSX sections and lib placement.

**Non-Goals:**

- Behaviour changes or bug fixes (recorded under Open Questions).
- Changes to `ApplicationEditorFormDefinition` (`apps/chat/src/models/application-editor.ts`), the definitions, `ApplicationEditorPage` or any lib.
- Container hooks for the `server-api` imports (F17), JSX sections, splitting the definition specs.

## Decisions

### D1 — Eight concern hooks

All in `apps/chat/src/hooks/application-editor/`, flat files like the existing three, `const` arrow syntax, `Params` interface, JSDoc on why.

| Hook | Owns | Params (from the component) | Returns |
| --- | --- | --- | --- |
| `useApplicationMetadataForm.ts` | G1 | `appId`, `isEditMode`, `defaultMetadata`, `metadataValidation` | `{ metadata, deployment, isResolving, wasCreatedThisSession, markCreatedThisSession }` |
| `useApplicationSetupState.ts` | G2, E0, E1, the submit-time Setup validation | `definition`, `appId`, `isEditMode`, `deployment` | `{ setup, setupErrors, validateSetupForSubmit, isLoadingSetup, isSetupReady, setIsSetupReady, isEmbeddedEditorLoaded, setIsEmbeddedEditorLoaded, setIsSetupEditorDirty, isSetupDirty, isSetupEditorDirty, rebaselineSetup, handleSetupChange, handleSetupInitialize, handleSetupFieldBlur }` |
| `useApplicationDescriptionRefinement.tsx` | G5 | `metadata` (`values.description`, `setValues`), `isSaving`, `appId`, `descriptionLabel` | `{ descriptionRefinement, renderRefinableDescription }` |
| `useApplicationNameConflict.ts` | G6 | `metadata` (`values`, `visibleErrorCodes`, `markTouched`), `t` | `{ metadataErrors, setConflictedIdentity, handleNameBlur, handleVersionBlur }` |
| `useApplicationPersist.ts` | `switchToCreatedApp`, `isCreationBlocked`, `persist` | `definition`, `appId`, `isEditMode`, `isMetadataFirst`, `context`, `creationDecision`, `metadata`, `setup`, `setupRef`, `notifiableEntity`, `notificationType`, `setIsSaving`, `markCreatedThisSession`, `rebaselineSetup`, `setConflictedIdentity`, `allowNextNavigation` | `{ persist, isCreationBlocked }` |
| `useApplicationSavePanel.ts` | G9 | `definition`, `appId`, `isEditMode`, `isMetadataFirst`, `wasCreatedThisSession`, `deployment`, `context`, `metadata`, `setup`, `setupRef`, `avatarPicker`, `allowNextNavigation` | `{ isSavePanelFlow, openSavePanel, isSavePanelOpen, saveAdapter, handleSavePanelClose, handleSavePanelSaved, savePanelDependencyValues, savedVersion, currentFolderPath, hasUploadedIcon, savePanelIconUrl }` |
| `useApplicationSubmit.ts` | G10 | `definition`, `metadata` (`attemptSubmit`), `setup`, `validateSetupForSubmit`, `isSavePanelFlow`, `isCreationBlocked`, `openSavePanel`, `persist` | `{ handleSubmit, isConfirmOpen, handleConfirm, handleConfirmClose }` |
| `useApplicationPreview.ts` | G11, E2 | `setupRef`, `metadata` (`values`), `setIsSaving` | `{ isPreviewing, previewResetKey, handlePreviewReset, handleExitPreview, registerPreviewButton, handlePreviewStart }` |

Each hook reads the router, `t` and the app contexts it uses itself, and the save and load paths return to the imported `ROUTES.Catalog`: `useApplicationSetupState` calls `useTranslation`, `useNavigate` and `useNotification`; `useApplicationPersist` calls `useTranslation`, `useNavigate`, `useSearchParams`, `useDeployments`, `useNotification` and `useOperationNotification`; `useApplicationSavePanel` calls `useTranslation`, `useNavigate`, `useDeployments` and `useUser`; `useApplicationDescriptionRefinement` calls `useTextRefinementCallback`/`useTextRefinementLabels` (which read `useAppConfig`/`useTranslation` internally, as today). `Params` carry only editor state: values the component derives or owns, and the seams one hook hands another.

`useApplicationDescriptionRefinement` is a `.tsx` file because `renderRefinableDescription` returns `TextRefinementField` JSX; `.tsx` hooks have precedent (`apps/chat/src/hooks/conversation/useComposerMenus.tsx`, `apps/chat/src/hooks/scheduled-tasks/useScheduledTaskSubmit.tsx`).

**`ApplicationFormEditor` keeps:** the route and context reads its own render, `handleCancel` and the editor context need (`useTranslation`, `useNavigate`, `useSearchParams`, `useDeployments`); `appId`, `isEditMode`, `isMetadataFirst`, `creationDecision`, `context` and the notification target; `isSaving` and `setupRef` (D3); G4 (avatar picker, width state, labels, locale options — `app-editor-flow` says the editor owns the width, and keeping it avoids a hook for five lines); `useBuilderLeaveGuard` with the dirty OR; `handleCancel`; `extraActions`, `isBusy`, `overlayLabel`, `title`; the render.

Alternative: the component reads each context once per render and passes the values in, as in `split-conversation-page` D1 and as first implemented here. Rejected in review: a `useContext` read is a lookup, so reading once buys nothing, while threading the router, `t`, notification and deployment values grew `useApplicationPersist`'s `Params` to 23 members, and the rule was not applied consistently (`useApplicationSavePanel` already read `useUser`).

### D2 — Call order: each hook at its group's first position

Within one component, React runs effects of the same phase in hook-call order, and a custom hook's hooks run where it is called. The component has three own effects today: E0 (`useLayoutEffect`, `deploymentRef` sync, no deps), E1 (the `loadSetup` effect), E2 (preview focus return). Library hooks with internal effects are interleaved: `useMetadataForm`, `useApplicationAvatarPicker`, `useTextRefinement`, `useBuilderLeaveGuard`.

The final order:

```text
useTranslation → useNavigate → useSearchParams → useDeployments
→ useCatalogCreationDecision → context/notification memos
→ useApplicationMetadataForm (S1, useEditedApplication, useMetadataForm)
→ useApplicationSetupState (S2–S7, S14, E0, E1, handlers, isSetupDirty)
→ isSaving, setupRef
→ useApplicationAvatarPicker → width/labels/locale memos
→ useApplicationDescriptionRefinement (useTextRefinement)
→ useApplicationNameConflict
→ useBuilderLeaveGuard → handleCancel
→ useApplicationPersist → useApplicationSavePanel → useApplicationSubmit
→ useApplicationPreview (E2)
```

E0 and E1 stay after `useMetadataForm` and before `useApplicationAvatarPicker` and `useTextRefinement`, as today. E2 stays after `useBuilderLeaveGuard`. Three things move position, none observably:

- `isSaving`, `isPreviewing`, `previewResetKey`, `isConfirmOpen`, `isSetupEditorDirty`, `isSavePanelOpen` and `saveAdapter` change declaration position. React tracks state by call order, which is the same on every render; a `useState` has no effect to reorder.
- `isSetupEditorDirty` and `isSetupDirty` move up into `useApplicationSetupState`, before `useApplicationAvatarPicker`. They are a `useState` and a `useMemo`, with no effect.
- `useUser` moves from after `openSavePanel` into `useApplicationSavePanel`, still after the leave guard. It is a context read.
- The router, `t` and context reads made inside `useApplicationSetupState`, `useApplicationPersist` and `useApplicationSavePanel` sit at the top of each hook. They are `useContext` lookups plus the libraries' own bookkeeping effects (`useNavigate`'s active-ref layout effect, `useTranslation`'s language subscription), which none of the editor's effects depend on.

### D3 — `isSaving` and `setupRef` stay in the component

`isSaving` is written by `persist` and by `handlePreviewStart` (`app-preview-chat` "Saving overlay while a save (or preview-save) is in flight" requires both), and read by the overlay, `EntityEditor`, `Setup` and the refinement. `setupRef` is read by persist, the embedded Save-panel adapter and the preview, and attached to `Setup`. Owning either in one hook would make another hook depend on it; the component owns both and passes the setter and the ref in.

### D4 — Cross-hook seams are stable callbacks

Four writes cross a hook boundary. Each is exposed as a function, so dependency arrays only grow by values that never change identity or that the caller already depended on:

- `markCreatedThisSession` = `setWasCreatedThisSession(true)` wrapped in `useCallback([])` (S1 stays private to `useApplicationMetadataForm`).
- `rebaselineSetup` = `setSetupBaseline(latestSetupRef.current)` wrapped in `useCallback([])` — the exact statement `switchToCreatedApp` runs today.
- `setConflictedIdentity` is the raw `useState` setter.
- The Setup errors have one writer, `useApplicationSetupState`. It exposes `validateSetupForSubmit`, the submit validation `handleSubmit` ran inline: it validates the rendered `setup` (not `latestSetupRef`), sets or clears the errors and returns whether the Setup is valid. `useApplicationSubmit` calls it; the raw `setSetupErrors` is not returned. It changes identity with `definition`, `setup` and `t`, which `handleSubmit` already depended on, so `handleSubmit` re-creates exactly as before.

The callbacks keep their dependency arrays verbatim. Values that arrive as params and were stable before (setters, refs, `markCreatedThisSession`, `rebaselineSetup`) join the arrays where a callback reads them, because `react-hooks/exhaustive-deps` cannot know a param is stable. They never change identity, so no callback re-creates more often. `returnUrl`, now the imported `ROUTES.Catalog`, leaves the arrays of `persist`, `handleSavePanelSaved` and `handleCancel`: a module constant is not a dependency.

### D5 — The `exhaustive-deps` suppression moves unchanged

E1 (`[appId, definition]`, omitting `navigate`, `showErrorNotification` and `t`, which the hook reads itself; a failed load returns to the imported `ROUTES.Catalog`) moves into `useApplicationSetupState` with its suppression and its comment ("one-shot load per edited id — re-fetching on other changes would overwrite in-progress edits"). No new suppression is added anywhere.

Rewriting it (reading the omitted values through a ref, as E0 already does for `deployment`) is equivalent but changes moved code; it is listed as a follow-up.

### D6 — No presentational sections

The JSX is ~145 lines of prop wiring: the two `hidden`/`inert` wrappers, `EntityEditor` with `MetadataForm` and the definition's `Setup`, the definition's `Preview`, the always-mounted `LiveRegion` with the busy overlay, the lazy Save panel and the confirmation popup. Extracting sections was considered:

- A busy-overlay or Save-panel section that only relays props adds a file and an interface without removing coupling.
- Under `.claude/rules/apps.md` "Presentational components belong to libs", a component that reads no app context belongs in a lib, which is out of scope.
- `ResourceSavePanelContainer` must stay `React.lazy` and keep its `saveAdapter && definition.savePanel` mount condition, so the folder listing is fetched only on the first Save.

The composer therefore stays at about 450 lines, most of it imports and JSX. That is recorded, not bent (see the acceptance criteria).

### D7 — Nothing moves to `libs/chat-hooks`

Checked against `.claude/rules/apps.md` "Reuse before you declare" and the `extract-to-lib` guidance:

- Every hook reads `definition` (an app type with i18n keys and app components), `t`, routing or app contexts, or calls `server-api` (`applicationsApi`, `publishApiClient`). None is host-agnostic.
- The pure pieces are a few lines each over app-owned types: the patched-key error clearing, the trimmed name/version comparison, the `isSavePanelFlow` decision (host policy, documented in `resource-save-panel`). Moving them out would add an exported helper for a line or two.
- The host-agnostic parts already live in libs: `createHostApplicationSaveAdapter`, `createEmbeddedApplicationSaveAdapter`, `createOrgUnitWriter`, `parseResourceFolderPath`, `isOwnDialFileId`, `getApiErrorDetails` (`@epam/ai-dial-chat-hooks`), `useMetadataForm`, `withStoredVersionRule` (`@epam/ai-dial-builder-form`), `useTextRefinement` (`@epam/ai-dial-chat-shared`).

`npm run validate:lib-duplicates` is run once at close to confirm no new duplicate.

### D8 — Tests

**Characterization (slice 1, before any code moves).** A new `apps/chat/src/pages/ApplicationEditor/tests/ApplicationFormEditor.spec.tsx` renders `ApplicationFormEditor` directly, inside `renderWithLeaveGuard` (`apps/chat/src/hooks/unsaved-changes/tests/render-with-leave-guard.tsx`) and a `Routes` tree with a Catalog route, with a `buildDefinition(overrides)` fake (one-field `Setup`, mocked `create`/`update`/`loadSetup`, optional `savePanel`, `Preview`, `needsConfirmation`, `confirmation`, `MetadataFirst`). It mocks the same modules as `ApplicationEditorPage.spec.tsx` plus `ResourceSavePanelContainer` (records props, renders a dialog stub). The cases, one per gap in "Existing coverage":

1. Editing a Setup field after a failed submit clears that field's error and keeps the other field's error.
2. A Setup that calls `onChange` and `onFieldBlur` in one handler gets the error for the new value, not the previous one.
3. `loadSetup` is called once for the edited id and not again after the deployments list updates and the component re-renders.
4. While `loadSetup` is pending the `status` region holds the `loadingOverlay` label and the editor wrapper is `inert`; after it resolves the same region node is empty; while `update` is pending it holds `savingOverlay`.
5. A rejected edit-mode `update` with no API message raises `saveFailed` with the trace id as `requestId` and stays on the page.
6. A metadata-first create resolving without an `id` raises an error notification with the thrown error's own message (`Created application has no id`, untranslated: `getApiErrorDetails` falls back to `Error.message`, so the `createFailed` fallback is never reached) and stays in create mode.
7. After a metadata-first create switched to edit mode, Cancel navigates to the Catalog without the unsaved-changes dialog, and Save opens the Save panel.
8. With a `savePanel` definition in create mode and creation denied after mount, Create raises `CatalogI18nKeys.CreationDenied` and the Save panel is not rendered.
9. With `needsConfirmation` returning `true`, cancelling the popup closes it and calls neither `create` nor the Save panel.
10. A Setup calling `onPreviewReset` remounts the `Preview` (a mount counter in the fake `Preview` increases).
11. A rejected `startPreview` keeps the editor visible, renders no preview, and Save is enabled again.
12. Opening the Save panel for an own edited app passes `currentFolderPath` parsed from the id, the resolved `iconUrl`, `hasUploadedIcon: true` for an icon in the user's bucket, the definition's `dependencyValues` and `currentVersion`.

Selectors follow `.claude/rules/spec.md`: roles, labels and text; no `data-testid`. Assertions are on observable calls and DOM only, never on render counts (case 10 counts `Preview` mounts, which is the observable effect of the key).

**Frozen guard specs** (`GUARD_SPECS`): the new characterization spec plus `ApplicationEditorPage.spec.tsx`, `customAppDefinition.spec.tsx`, `quickAppDefinition.spec.tsx`, `schemaAppDefinition.spec.tsx`. Their test counts are recorded after slice 1 and must match after every later slice, with no edits.

**Hook specs.** Each new hook gets `apps/chat/src/hooks/application-editor/tests/<hook>.spec.ts(x)` with `renderHook`, injected params and `vi.mock` of the router, `react-i18next` and the contexts the hook reads, covering the edge cases awkward to reach through the page (listed per slice in tasks.md).

### D9 — Verification in the junctioned worktree

The worktree's `node_modules` is a junction to the main checkout, so Nx and `npx vitest` are unreliable here (vitest loads twice through the lowercase path). The direct commands are:

- **Tests:** from `C:\tmp\f13\apps\chat`, `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run <files>`.
- **Typecheck:** a git-ignored `apps/chat/out-tsc/tsconfig.typecheck.json` (`out-tsc` is in `.gitignore`):

  ```json
  {
    "extends": "../tsconfig.spec.json",
    "compilerOptions": {
      "noEmit": true,
      "composite": false,
      "declaration": false,
      "declarationMap": false,
      "emitDeclarationOnly": false
    },
    "include": ["../src/**/*.ts", "../src/**/*.tsx"],
    "references": []
  }
  ```

  Run from `C:\tmp\f13\apps\chat` as `npx tsc -p out-tsc/tsconfig.typecheck.json 2>&1 | grep "^src/" | grep -v TS6059`. Prove it once by adding `apps/chat/src/zz-probe.spec.tsx` with `const x: number = 'a';`, confirming a TS2322 on that file is printed, then deleting the probe. The gate passes when nothing in a touched file is printed.

- **Lint:** from `C:\tmp\f13`, `npx eslint <touched files>`.
- `npm run validate:specs`, `npm run validate:docs` and `npm run validate:lib-duplicates` run from `C:\tmp\f13` at close. `npm run verify:full` and the Nx targets run in CI or the main checkout before merge.

## Risks / Trade-offs

- **[A moved effect changes commit order]** → D2 fixes every call site; each slice checks the call order against the D2 list; E1 and E2 are covered by characterization cases 3, 4 and the existing focus-return case.
- **[A callback loses a dependency and goes stale]** → Dependency arrays move verbatim and lint runs on every touched file; the additions are only stable params (D4). Cases 1, 2, 5–8 and 11 exercise the moved callbacks with changed inputs.
- **[Wide hook interfaces]** → `useApplicationPersist` took 23 params at close. After the review fixes the hooks read the router, `t` and the contexts themselves (D1), so it takes 16, all editor state: the definition, both forms and the cross-hook seams. Narrowing it further needs a definition-contract change, out of scope.
- **[A hook exceeds its size target]** → `useApplicationPersist` (~127 moved lines plus the params interface) and `useApplicationSetupState` (~120 plus params) are the closest to 250. If either exceeds it, the measured number is recorded; moved code is not rewritten to fit. `useApplicationPersist` measured 255 at close and 245 after the review fixes.
- **[Characterization cases pin incidental details]** → assert notifications, API calls, navigation, the `status` region text and `inert`, never render counts.
- **[The definition specs mock modules by path]** → the hooks import the same modules (`context/*`, `hooks/useOperationNotification`, `server-api/*`), so `vi.mock` keeps applying; the guard specs prove it.
- **[Concurrent edits to `ApplicationFormEditor.tsx`]** → one commit per slice, rebased often; the latest change to the file was `3a248923b7` (Issue #10003).

## Migration Plan

Pure refactor, no data, API or host change. Each slice is one commit on `chore/split-application-form-editor`, typed `test(chat)` for the characterization slice and `chore(chat)` for code moves (the PR title check allows `feat`/`fix`/`docs`/`test`/`ci`/`chore`, not `refactor`), committed with explicit pathspecs. A slice is reverted with `git revert <sha>`, in reverse slice order when later slices touched the same lines.

## Open Questions

All resolved by the user before implementation:

- **Save-panel create and lost permission — resolved: keep, fix separately.** `isCreationBlocked` runs when the Save panel opens, but the panel's `createIn` (built in `openSavePanel`) does not re-check, so a permission revoked while the panel is open still creates, although `catalog-creation-role-restrictions` asks for the decision "before dispatching create operations". This refactor keeps the behaviour; it becomes a separate `fix` change (tasks 11.2).
- **Preview start shows the saving overlay — resolved: keep.** `handlePreviewStart` sets `isSaving`, so the overlay announces `savingOverlay` and the primary button shows its submitting state during a preview save. `app-preview-chat` requires this, so it is kept.
- **JSX sections — resolved: none.** D6 stands; no presentational section is extracted.
- **The E1 suppression — resolved: moves unchanged.** It moves into `useApplicationSetupState` as is (D5); replacing it with a ref-based read is a later follow-up (tasks 11.1).
- **Metadata-first create without an id shows an untranslated message (found while writing case 6, not changed).** `persist` throws `new Error('Created application has no id')`, and `getApiErrorDetails` returns that `Error.message`, so the notification shows the English developer string instead of `messageKeys.createFailed`. Characterization case 6 pins today's behaviour; a fix belongs in its own change (tasks 11.4).
- **Earlier partial extraction.** `useEditedApplication`, `useApplicationAvatarPicker` and `useMetadataLabels` were already pulled out of this editor; this change builds on them and does not revisit them.
