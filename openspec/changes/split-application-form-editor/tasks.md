Slicing strategy: **risk-first, one state group per slice.**

- Slice 1 adds characterization tests and records the baseline before any code moves.
- The leaf groups without effects go next: name conflict, description refinement.
- Then the order-sensitive groups with effects: preview (E2), then metadata form and Setup state (E0, E1).
- The save chain goes last, in dependency order: persist, Save panel, submit.

Each slice is one commit with explicit pathspecs: `test(chat): …` for slice 1, `chore(chat): …` for code moves (the PR title check allows `feat`/`fix`/`docs`/`test`/`ci`/`chore`, not `refactor`). Example: `git add <new files>` then `git commit -m "chore(chat): extract useApplicationNameConflict from ApplicationFormEditor" -- <paths>`. Do not push without being asked.

Read `apps/chat/AGENTS.md`, `.claude/rules/apps.md`, `.claude/rules/all-ts.md` and `.claude/rules/spec.md` before starting. New hooks follow `apps/chat/src/hooks/application-editor/useEditedApplication.ts`: a `Params` interface, JSDoc that explains why, `const` arrow syntax, extensionless relative imports, `/* */` for multi-line comments. Code moves **verbatim** (same bodies, dependency arrays and comments); review each slice with `git diff --color-moved=zebra`. Each hook is called at the position design D2 fixes.

**Verification in this worktree** (design D9). `C:\tmp\f13\node_modules` is a junction to the main checkout: never delete it, never run `npm install`/`npm ci`.

- `VITEST` = from `C:\tmp\f13\apps\chat`: `node C:/projects/ai-dial-chat/node_modules/vitest/vitest.mjs run <files>` (not `npx vitest`, which loads twice through the lowercase junction).
- `GUARD_SPECS` = `src/pages/ApplicationEditor/tests/ApplicationFormEditor.spec.tsx src/pages/ApplicationEditor/tests/ApplicationEditorPage.spec.tsx src/pages/ApplicationEditor/tests/customAppDefinition.spec.tsx src/pages/ApplicationEditor/tests/quickAppDefinition.spec.tsx src/pages/ApplicationEditor/tests/schemaAppDefinition.spec.tsx` (relative to `apps/chat`).
- `TSC` = from `C:\tmp\f13\apps\chat`: `npx tsc -p out-tsc/tsconfig.typecheck.json 2>&1 | grep "^src/" | grep -v TS6059`. Nothing may be printed for a touched file. The config is created in 1.2.
- `LINT` = from `C:\tmp\f13`: `npx eslint <touched files>`. No error and no new warning.
- `npm run test:file`, `verify:changed`, `verify:full` and `nx` targets go through Nx, which is unreliable in this worktree; the commands above replace them locally, and CI (or the main checkout) runs `npm run verify:full` before merge.

## 1. Baseline and characterization (no production code)

- [x] 1.1 Record the baseline in this file: `apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx` 879 lines; 16 `useState`, 5 `useRef`, 13 `useMemo`, 20 `useCallback`, 2 `useEffect`, 1 `useLayoutEffect`, 1 `eslint-disable`; test counts `ApplicationEditorPage.spec.tsx` 17, `customAppDefinition.spec.tsx` 26, `quickAppDefinition.spec.tsx` 32, `schemaAppDefinition.spec.tsx` 22 (measured at proposal time; re-measure and correct if `development` moved). **Re-measured on `fa09217c7`: unchanged — 879 lines, 16/5/13/20/2/1/1, and 17 + 26 + 32 + 22 = 97 tests passing.**
- [x] 1.2 Create the git-ignored `apps/chat/out-tsc/tsconfig.typecheck.json` from design D9 (`extends: "../tsconfig.spec.json"`, `include` `../src/**/*.ts` and `../src/**/*.tsx`, `references: []`, `noEmit`, `composite: false`, `declaration: false`, `declarationMap: false`, `emitDeclarationOnly: false`). Prove it: add `apps/chat/src/zz-probe.spec.tsx` containing `export const probe: number = 'a';`, run `TSC`, confirm a TS2322 on `src/zz-probe.spec.tsx`, delete the probe, run `TSC` again and record the clean baseline (note any pre-existing errors outside touched files). **Done: the probe printed `src/zz-probe.spec.tsx(1,14): error TS2322`; after deleting it `TSC` prints nothing (0 pre-existing errors).**
- [x] 1.3 Add `apps/chat/src/pages/ApplicationEditor/tests/ApplicationFormEditor.spec.tsx` (design D8). It renders `ApplicationFormEditor` directly through `renderWithLeaveGuard` (`apps/chat/src/hooks/unsaved-changes/tests/render-with-leave-guard.tsx`) inside `Routes` with a Catalog route, with a `buildDefinition(overrides)` fake built with `defineApplicationEditor` (`apps/chat/src/utils/application-editor.ts`). It mocks `context/AppConfigContext` (with the catalog-creation-state helpers), `context/NotificationContext`, `context/auth/UserContext`, `context/DeploymentsContext` (mutable `items` for rerenders), `hooks/useOperationNotification`, `components/DialFileManagerModal/DialFileManagerModal` and `components/ResourceSavePanelContainer/ResourceSavePanelContainer` (records props, renders a `dialog` stub). The deployments mock is a small `useSyncExternalStore` store, so updating `items` re-renders the editor the way the real context does. `EntityEditor` renders its own `status` region, so the busy region is taken as the last `status` in the document. Cases, one `it` each:
  1. editing a Setup field after a failed submit clears that field's error and keeps the other field's error;
  2. a Setup calling `onChange` then `onFieldBlur` in one handler shows the error for the new value;
  3. `loadSetup` is called once for the edited id and not again after the deployments list updates and the editor re-renders;
  4. while `loadSetup` is pending the `status` region holds `loadingOverlay` and the editor wrapper is `inert`; after it resolves the same node is empty; while `update` is pending it holds `savingOverlay`;
  5. a rejected edit-mode `update` without an API message raises `saveFailed` with the trace id as `requestId` and stays on the page;
  6. a `MetadataFirst` create resolving without an `id` raises the thrown error's own message (`Created application has no id`, not `createFailed`; see design "Open Questions") and stays in create mode;
  7. after a `MetadataFirst` create switched to edit mode, Cancel reaches the Catalog without the unsaved-changes dialog; in a second render of the same flow, Save opens the Save panel;
  8. with a `savePanel` definition in create mode and creation denied after mount (`setCatalogCreationState`), Create raises `CatalogI18nKeys.CreationDenied` and no Save panel renders;
  9. with `needsConfirmation` returning `true`, cancelling the popup closes it and calls neither `create` nor the panel;
  10. a Setup calling `onPreviewReset` remounts the `Preview` (mount counter in the fake `Preview`);
  11. a rejected `startPreview` keeps the editor visible, renders no preview, and Save is enabled again;
  12. opening the Save panel for an own edited app (`isMy: true`) passes `currentFolderPath`, `iconUrl` from `resolveIconUrl`, `hasUploadedIcon: true` for an icon in the user's bucket, `dependencyValues` from `getDependencyValues` and `currentVersion`.
- [x] 1.4 Record the `GUARD_SPECS` test counts (17 + 26 + 32 + 22 + 12 expected). This is the frozen baseline for every later slice. **Recorded: `ApplicationFormEditor.spec.tsx` 12, `ApplicationEditorPage.spec.tsx` 17, `customAppDefinition.spec.tsx` 26, `quickAppDefinition.spec.tsx` 32, `schemaAppDefinition.spec.tsx` 22 = 109, all passing on the unchanged component. A mutation check (stale value in `handleSetupFieldBlur`, `deployment` added to the load effect deps, a no-op `handlePreviewReset`) failed cases 2, 3 and 10 as intended.**
- Verification: `VITEST GUARD_SPECS` — all pass against the unchanged component; `TSC`; `LINT` on the new spec. Commit `test(chat): pin ApplicationFormEditor behaviour before splitting it`.

## 2. Name conflict (G6)

- [x] 2.1 Create `apps/chat/src/hooks/application-editor/useApplicationNameConflict.ts`. It owns `conflictedIdentity`, `isNameConflicted`, `metadataErrors`, `handleNameBlur` and `handleVersionBlur`, verbatim. Params: `metadata` (`values`, `visibleErrorCodes`, `markTouched`), `t`. Returns `{ metadataErrors, setConflictedIdentity, handleNameBlur, handleVersionBlur }`. Call it at `conflictedIdentity`'s position; `persist` uses the returned setter.
- [x] 2.2 Add `apps/chat/src/hooks/application-editor/tests/useApplicationNameConflict.spec.ts`: no conflict shows only translated validation errors; a recorded conflict shows its message on Name; it disappears when the trimmed name or version changes and returns when they match again; an existing Name validation error wins over the conflict; the blur handlers mark Name and Version touched.
- Verification: `VITEST src/hooks/application-editor/tests/useApplicationNameConflict.spec.ts GUARD_SPECS` (counts as in 1.4), `TSC`, `LINT` on the touched files. Commit `chore(chat): extract useApplicationNameConflict from ApplicationFormEditor`.
- Result: hook spec 5; `GUARD_SPECS` 12 + 17 + 26 + 32 + 22 = 109, unedited; `TSC` and `LINT` clean. `setConflictedIdentity` (a stable setter) joined `persist`'s dependency array (design D4). Component 851 lines, hook 95.

## 3. Description refinement (G5)

- [x] 3.1 Create `apps/chat/src/hooks/application-editor/useApplicationDescriptionRefinement.tsx` with `onRefineDescription`, `refinementLabels`, `descriptionRefinement` and `renderRefinableDescription`, verbatim. Params: `metadata` (`values.description`, `setValues`), `isSaving`, `appId`, `descriptionLabel` (`metadataFormLabels.description.label`). Returns `{ descriptionRefinement, renderRefinableDescription }`. Call it at `useTextRefinementCallback`'s position.
- [x] 3.2 Add `apps/chat/src/hooks/application-editor/tests/useApplicationDescriptionRefinement.spec.tsx`: no render function when refinement is unavailable; a render function wrapping the textarea when available; the refinement is disabled while saving; its value follows `metadata.values.description`.
- Verification: `VITEST src/hooks/application-editor/tests/useApplicationDescriptionRefinement.spec.tsx GUARD_SPECS`, `TSC`, `LINT`. Commit `chore(chat): extract useApplicationDescriptionRefinement from ApplicationFormEditor`.
- Result: hook spec 4; `GUARD_SPECS` 109, unedited; `TSC` and `LINT` clean. The only moved-line change is `label={descriptionLabel}` for `metadataFormLabels.description.label` (the param this task names). Component 825 lines, hook 73.

## 4. Preview (G11, E2)

- [x] 4.1 Create `apps/chat/src/hooks/application-editor/useApplicationPreview.ts`. It owns `isPreviewing`, `previewResetKey`, `handlePreviewReset`, `handleExitPreview`, `previewButtonsRef`, `registerPreviewButton`, `wasPreviewingRef` with the focus-return effect, and `handlePreviewStart`, verbatim. Params: `setupRef`, `metadata` (`values`), `setIsSaving`. Call it at `handlePreviewReset`'s position (after `useBuilderLeaveGuard`, design D2). `isSaving` stays in the component.
- [x] 4.2 Add `apps/chat/src/hooks/application-editor/tests/useApplicationPreview.spec.ts`: start with no `startPreview` is a no-op; a resolved start sets `isSaving` true then false and enters preview; a rejected start leaves preview off and clears `isSaving`; exit focuses the registered button that has client rects, else the first; an unregistered (cleaned-up) button is not focused; the reset key increments; the handlers are stable.
- Verification: `VITEST src/hooks/application-editor/tests/useApplicationPreview.spec.ts GUARD_SPECS` — the quick app preview and focus-return cases pass unedited; `TSC`; `LINT`. Commit `chore(chat): extract useApplicationPreview from ApplicationFormEditor`.
- Result: hook spec 8; `GUARD_SPECS` 109, unedited; `TSC` and `LINT` clean. `setIsSaving` and `setupRef` (stable params) joined `handlePreviewStart`'s dependency array (design D4). Component 777 lines, hook 119.

## 5. Metadata form (G1)

- [x] 5.1 Create `apps/chat/src/hooks/application-editor/useApplicationMetadataForm.ts`. It owns `wasCreatedThisSession` (with its block comment), the `useEditedApplication` call, `metadataInitialValues`, `metadataValidationOptions` and `useMetadataForm` with the frozen `reseedKey`, verbatim, plus `markCreatedThisSession` (`useCallback(() => setWasCreatedThisSession(true), [])`, design D4). Params: `appId`, `isEditMode`, `defaultMetadata`, `metadataValidation`. Returns `{ metadata, deployment, isResolving, wasCreatedThisSession, markCreatedThisSession }`. Call it at `wasCreatedThisSession`'s position; `switchToCreatedApp` calls `markCreatedThisSession()` instead of the setter.
- [x] 5.2 Add `apps/chat/src/hooks/application-editor/tests/useApplicationMetadataForm.spec.ts` (mocking `useEditedApplication`): create mode seeds the defaults; a resolved deployment reseeds once; after `markCreatedThisSession` a later deployment does not reseed; the stored-version rule applies only in edit mode; `markCreatedThisSession` is stable.
- Verification: `VITEST src/hooks/application-editor/tests/useApplicationMetadataForm.spec.ts GUARD_SPECS` — the #9169 reseed-freeze and reseed-once quick app cases pass unedited; `TSC`; `LINT`. Commit `chore(chat): extract useApplicationMetadataForm from ApplicationFormEditor`.
- Result: hook spec 5; `GUARD_SPECS` 109, unedited; `TSC` and `LINT` clean. Moved-line changes: `definition.defaultMetadata`/`definition.metadataValidation` read as the `defaultMetadata`/`metadataValidation` params this task names (memo deps follow), and `switchToCreatedApp` calls `markCreatedThisSession()`, which joined its dependency array (design D4). Component 757 lines, hook 89.

## 6. Setup state (G2, E0, E1)

- [x] 6.1 Create `apps/chat/src/hooks/application-editor/useApplicationSetupState.ts`. In this order it owns: `setup`, `setupBaseline` (with its comment), `latestSetupRef`, `setupErrors`, `isLoadingSetup`, `isSetupReady`, `isEmbeddedEditorLoaded`, `deploymentRef` with the `useLayoutEffect`, the `loadSetup` effect with its `eslint-disable-next-line react-hooks/exhaustive-deps` and comment unchanged (design D5), `handleSetupChange`, `handleSetupInitialize`, `isSetupEditorDirty`, `isSetupDirty`, `handleSetupFieldBlur`, and `rebaselineSetup` (`useCallback(() => setSetupBaseline(latestSetupRef.current), [])`). Params: `definition`, `appId`, `isEditMode`, `deployment`, `navigate`, `returnUrl`, `showErrorNotification`, `t`. Returns the values listed in design D1. Call it right after `useApplicationMetadataForm` (design D2). `switchToCreatedApp` calls `rebaselineSetup()`; `handleSubmit` uses the returned `setSetupErrors`.
- [x] 6.2 Confirm the component now contains no `useEffect`, no `useLayoutEffect` and no `eslint-disable` (E2 moved in slice 4, E0 and E1 here).
- [x] 6.3 Add `apps/chat/src/hooks/application-editor/tests/useApplicationSetupState.spec.ts`: create mode starts from `defaultSetup` and is not loading; edit mode with `loadSetup` loads once, sets value and baseline, and is clean; a rerender with a new `deployment` does not reload; a failed load notifies `loadFailed` and navigates with `replace: true`; an unmount before resolve applies nothing; a change clears only the patched keys' errors and marks dirty; reverting is clean; `handleSetupInitialize` moves the baseline; field blur validates the latest value; `rebaselineSetup` makes the current value clean; `handleSetupChange` and `rebaselineSetup` are stable.
- Verification: `VITEST src/hooks/application-editor/tests/useApplicationSetupState.spec.ts GUARD_SPECS` — the custom and schema leave-guard, load-failure and `onInitialize` cases pass unedited; `TSC`; `LINT`. Commit `chore(chat): extract useApplicationSetupState from ApplicationFormEditor`.
- Result: hook spec 11; `GUARD_SPECS` 109, unedited; `TSC` and `LINT` clean. The component has 0 `useEffect`, 0 `useLayoutEffect`, 0 `eslint-disable`. Moved-line change: `switchToCreatedApp` calls `rebaselineSetup()` instead of `setSetupBaseline(latestSetupRef.current)`; `rebaselineSetup` joined its dependency array and `setSetupErrors` joined `handleSubmit`'s (design D4). The hook exports the `SetupErrors` alias (the component keeps its copy until slice 9 moves `handleSubmit`). Component 682 lines, hook 212.

## 7. Persist (G8)

Depends on slices 2, 5 and 6.

- [x] 7.1 Create `apps/chat/src/hooks/application-editor/useApplicationPersist.ts` with `switchToCreatedApp`, `isCreationBlocked` and `persist`, verbatim (comments included), taking the params listed in design D1. Stable params join the dependency arrays where read (design D4). Returns `{ persist, isCreationBlocked }`. `handleCancel` stays in the component. Call it after `handleCancel`.
- [x] 7.2 Add `apps/chat/src/hooks/application-editor/tests/useApplicationPersist.spec.ts`: blocked creation (denied and unavailable) notifies and calls nothing; edit mode with `update` calls it, refetches, allows navigation, navigates and notifies `Edited`; edit mode without `update` saves through the Setup handle and stays silent when it rejects; `AllAtOnce` create notifies `Created`; `MetadataFirst` create marks the session, re-baselines, replaces the id query param and refetches; a missing id raises the thrown `Created application has no id` message; a 409 create and a duplicate-identity code record the trimmed conflict and notify; other errors use the API message or the `createFailed`/`saveFailed` fallback with the trace id; `isSaving` is reset in every path.
- Verification: `VITEST src/hooks/application-editor/tests/useApplicationPersist.spec.ts GUARD_SPECS`, `TSC`, `LINT`. Commit `chore(chat): extract useApplicationPersist from ApplicationFormEditor`.
- Result: hook spec 14; `GUARD_SPECS` 109, unedited; `TSC` and `LINT` clean. `setIsSaving` and `setupRef` (stable params) joined `persist`'s dependency array (design D4); the moved bodies are otherwise verbatim. Component 563 lines; hook **255 lines, over the 250 target**: 133 moved lines plus the 23-member `Params` interface with its docs, its destructuring and the imports (design "Risks"). Recorded, not trimmed.

## 8. Save panel (G9)

Depends on slice 7.

- [x] 8.1 Create `apps/chat/src/hooks/application-editor/useApplicationSavePanel.ts` with `isSavePanelFlow` (and its block comment), `isSavePanelOpen`, `savePanelDependencyValues`, `savedVersion`, `saveAdapter` (and its comment), `openSavePanel`, `handleSavePanelClose`, `currentFolderPath`, the `useUser` read, `hasUploadedIcon`, `savePanelIconUrl` and `handleSavePanelSaved`, verbatim. Params as in design D1. The `applicationsApi`/`publishApiClient` imports move with `openSavePanel`; `listApplicationFolders` stays in the component, which renders the panel. The lazy `ResourceSavePanelContainer` and its mount condition stay in the component.
- [x] 8.2 Add `apps/chat/src/hooks/application-editor/tests/useApplicationSavePanel.spec.ts` (mocking the `@epam/ai-dial-chat-hooks` adapter factories): `isSavePanelFlow` for create `AllAtOnce`, create `MetadataFirst`, own edit, shared edit, and edit after a create this session; create mode builds a create-only adapter whose `createIn` passes `folderPath`; edit with `update` builds the host adapter; edit without `update` builds the embedded adapter; the saved handler refetches, closes, allows navigation and navigates; the derived folder path, icon URL and uploaded-icon flag.
- Verification: `VITEST src/hooks/application-editor/tests/useApplicationSavePanel.spec.ts GUARD_SPECS` — the custom, quick and schema Save-panel cases pass unedited; `TSC`; `LINT`. Commit `chore(chat): extract useApplicationSavePanel from ApplicationFormEditor`.
- Result: hook spec 12; `GUARD_SPECS` 109, unedited; `TSC` and `LINT` clean. `setupRef` (a stable param) joined `openSavePanel`'s dependency array (design D4); the moved bodies are otherwise verbatim. Component 481 lines, hook 238.

## 9. Submit and confirmation (G10)

Depends on slices 6–8.

- [x] 9.1 Create `apps/chat/src/hooks/application-editor/useApplicationSubmit.ts` with `proceedWithSave`, `handleSubmit`, `isConfirmOpen`, `handleConfirm` and `handleConfirmClose`, verbatim. Params: `definition`, `metadata` (`attemptSubmit`), `setup`, `setSetupErrors`, `isSavePanelFlow`, `isCreationBlocked`, `openSavePanel`, `persist`, `t`. Call it after `useApplicationSavePanel`.
- [x] 9.2 Add `apps/chat/src/hooks/application-editor/tests/useApplicationSubmit.spec.ts`: a failed `attemptSubmit` stops; Setup errors are set and stop; a valid submit clears Setup errors; `needsConfirmation` opens the popup and confirm proceeds; close does not proceed; the panel flow opens the panel unless creation is blocked; otherwise `persist` runs.
- Verification: `VITEST src/hooks/application-editor/tests/useApplicationSubmit.spec.ts GUARD_SPECS`, `TSC`, `LINT`. Commit `chore(chat): extract useApplicationSubmit from ApplicationFormEditor`.
- Result: hook spec 7; `GUARD_SPECS` 109, unedited; `TSC` and `LINT` clean. Moved verbatim; `isConfirmOpen` is declared first in the hook. The component's `SetupErrors` alias is dropped and the hook imports the one `useApplicationSetupState` exports. Component 457 lines, hook 98.

## 10. Close

- [ ] 10.1 Record the final numbers against the targets: component lines (target under 480), `useState` (≤ 2), `useRef` (1), `useEffect`/`useLayoutEffect` (0), `eslint-disable` (0); each hook's lines (target under 250) and JSDoc; total `exhaustive-deps` suppressions across component and hooks (1). A hook over target is recorded with its measured size and the reason (moved lines plus `Params`), not trimmed.
- [ ] 10.2 Confirm the five `GUARD_SPECS` are unedited since slice 1 (`git diff <slice-1-sha> -- apps/chat/src/pages/ApplicationEditor/tests`) and their counts match 1.4. Run `VITEST src/pages/ApplicationEditor src/hooks/application-editor` once.
- [ ] 10.3 Check the hook call order in `ApplicationFormEditor` against design D2.
- [ ] 10.4 Run `TSC` (no error in a touched file) and `LINT` on `apps/chat/src/pages/ApplicationEditor/ApplicationFormEditor.tsx` and every new file.
- [ ] 10.5 From `C:\tmp\f13`, run `npm run validate:specs`, `npm run validate:docs` and `npm run validate:lib-duplicates`. No doc cites the component's internals, so no doc edit is expected; confirm with the `dial-docs` skill.
- [ ] 10.6 `npm run verify:full` runs in CI or the main checkout before merge (Nx is unreliable in this worktree); record that here.

## 11. Follow-ups (out of scope; record, do not implement)

- [ ] 11.1 Replace the `loadSetup` effect's `exhaustive-deps` suppression with a ref-based read (design D5).
- [ ] 11.2 Save-panel lost-permission: the panel's `createIn` does not re-check the creation decision (design "Open Questions"). Decided: kept in this refactor; fix it in its own `fix` change.
- [ ] 11.3 F17 (`server-api-container-hooks`): move `applicationsApi`, `publishApiClient` and `listApplicationFolders` behind the container-hook convention.
- [ ] 11.4 A metadata-first create whose result has no `id` notifies the untranslated `Created application has no id` instead of `messageKeys.createFailed` (design "Open Questions"); fix it in its own change.
