Branch: `chore/derive-client-config-from-registry`, in the worktree `C:\tmp\client-config`.

Per-slice check:

- run Vitest for the touched specs (`apps/chat-api` with `vitest.config.mts`, `apps/chat` with `vite.config.mts`);
- run ESLint and Prettier on the touched files;
- typecheck: for `chat-api`, a probe tsconfig limited to the touched files without the app reference, which is broken in a junctioned worktree; for `apps/chat`, `tsc -b` on its spec config.

Nx is not run in the junctioned worktree.

Architecture guard: no `libs/*` file changes. The frontend change stays in `apps/chat/src/context/`. No endpoint, DTO decorator or generated-client file changes.

## 1. Baseline

- [x] 1.1 Record the baseline:
  - test counts of `client-config.mapper.spec.ts`, the `app-config.service.*` specs and `AppConfigContext.spec.tsx`;
  - their SHA-1, to prove the existing cases stay unedited;
  - `Object.keys(createDefaultClientConfig())`.

  Baseline: `src/app-config` had 1571 tests in 42 files, with 1 failing on unchanged `development`: `feature-flags/feature-guard-module.spec.ts` (`Cannot read properties of undefined (reading 'listDeployments')` while Nest resolves the module graph). It is unrelated to this change and fails the same way after it. `AppConfigContext.spec.tsx` had 90 tests. `client-config.mapper.ts` was 484 lines, `AppConfigContext.tsx` 497.

## 2. Backend: derive the mapping defaults

- [x] 2.1 Add the characterization test to `apps/chat-api/src/app-config/tests/client-config.mapper.spec.ts`. It deep-equals `createDefaultClientConfig()` against an inline copy of the current literal and checks the same key order. It must pass on the unchanged code (design D6).

  Passed on the unchanged code: 41 of 41 in the mapper spec.
- [x] 2.2 Add `config-registry/client-config-defaults.ts` with the four shared defaults (design D3). Point the four registry `defaultValue`s and the mapper fallbacks at it, and delete the mapper's local copies.
- [x] 2.3 Reorder `customVisualizers` and `applicationVisualizers` ahead of `customVariables` in `CLIENT_CONFIG_MAPPINGS` (design D2).
- [x] 2.4 Replace the `createDefaultClientConfig` literal with the derivation of design D1: `DEFINITIONS_BY_KEY`, `structuredClone` of each default, a no-op `warn`. Keep `createDefaultCelebrationDelivery` only if the characterization test shows a part is missing. The 2.1 test and every existing mapper and service spec pass unedited.

  All four `celebrationDelivery` parts together build the full object from `undefined`, so `createDefaultCelebrationDelivery` and the unused `FILE_MANAGER_ALLOWED_TABS` import were deleted. The characterization test passes unchanged.
- [x] 2.5 Update the JSDoc of `createDefaultClientConfig` and `CLIENT_CONFIG_MAPPINGS` to say the defaults come from the registry. Update the `client-config-endpoint` sentence "The empty default SHALL be added to the mapper's default config object" in its `additionalContentLocales` requirement, via this change's delta or a note in 4.2.

  The `client-config-endpoint` sentence about adding the empty default "to the mapper's default config object" stays true, because the derived object contains it. No edit is needed.

## 3. Frontend: one type and one defaults object

- [x] 3.1 Add the characterization test to `apps/chat/src/context/tests/AppConfigContext.spec.tsx`. It records `useAppConfig().config` for a response with no `config`, one with every nullable field `null`, and a fully populated one, with announcement severities and an unknown spending limits mode. It must pass on the unchanged code (design D6).

  The four cases were recorded as inline snapshots against the unchanged code (94 of 94). Snapshots sort keys, so they pin values, not order (design D5).
- [x] 3.2 Derive the config type from `ClientConfigDto` with the overrides of design D4. Settle the override list by `tsc` on `apps/chat`, so no caller changes.

  Beyond the planned overrides, `customVariables` and `modelCatalogAvailable` are omitted, because the context never exposed them. `customVisualizers` and `applicationVisualizers` keep the `@epam/ai-dial-chat-shared` types. The proposal, spec and design are updated to match.
- [x] 3.3 Introduce `DEFAULT_APP_CONFIG` and `withDefaults` (design D5). Set `INITIAL_STATE.config` to the defaults object, and reduce `toProviderState` to the merge plus the listed transforms. Delete the five local `DEFAULT_*` constants that the object now holds.

  The four optional limits have no default. They are copied explicitly after the merge, so the pre-response state gains no `undefined` keys.
- [x] 3.4 Confirm that 3.1 and every existing `AppConfigContext.spec.tsx` case pass unedited, and that `apps/chat` typechecks with no edit outside `AppConfigContext.tsx` and its spec.

  Results:
  - `src/context`: 654 of 654, with the four snapshots matching.
  - The 87 other specs that import `AppConfigContext`: 1987 of 1987.
  - `apps/chat` typecheck, through a probe `tsconfig` (`customConditions: ["@epam/source"]`, no references): 0 errors besides TS6059/TS6196 path noise. A mutation (`appVersion: 1`) was reported as TS2322, so the probe does check this file.

## 4. Close

- [x] 4.1 OpenAPI check. `npm run openapi` was not run: it is not run in a junctioned worktree. No file under `apps/chat-api/src/app-config/dto/`, no controller and no `libs/chat-api-client` file changed (`git diff --stat` is empty for them), so the document and the generated models cannot change.
- [x] 4.2 Run the full `apps/chat-api` `app-config` test folder and `apps/chat/src/context` tests. Then run `npm run validate:docs`, `npm run validate:specs` and `openspec validate derive-client-config-from-registry --strict`. Update `docs/architecture.md` only if it describes the mapper's default list (check with grep).

  Results:
  - `src/app-config`: 1571 of 1572, the only failure being the baseline `feature-guard-module` spec.
  - Backend typecheck, through a probe `tsconfig` limited to the mapper, registry, defaults module, service, shadow comparison and the mapper spec: 0 errors.
  - ESLint and Prettier are clean.
  - `docs/architecture.md` does not describe the mapper's default list.
  - `validate:docs` and `validate:specs` (0 errors) pass, and `openspec validate --strict` passes.
- [x] 4.3 Record the line counts of `client-config.mapper.ts` and `AppConfigContext.tsx` before and after, and how many places a new client-config key now touches.

  Line counts:
  - `client-config.mapper.ts`: 484 → 456.
  - `AppConfigContext.tsx`: 497 → 441.

  A new client-config key now needs: its env field, its registry entry with a `defaultValue`, its `CLIENT_CONFIG_MAPPINGS` entry, its `ClientConfigResponseDto` field, and one `DEFAULT_APP_CONFIG` line. Before, it also needed a mapper default literal and two more frontend lines.
