# Tasks

Slicing strategy: **contract-first, then vertical**. Group 1 fixes the C2 contract (DTOs plus the pure normalizer) against the `celebration-pack-contracts` table. Group 2 delivers the endpoint end to end through the BFF and the generated client, with legacy parity proven. Group 3 moves the one consumer (`ThemeContext`) onto it. Each group lands its own tests and docs. Group 4 holds integration checks only.

Backend tests live under `apps/chat-api/src/themes/tests/` (see `apps/chat-api/AGENTS.md` §1 and §11). Frontend tests live in the existing `tests/` subfolders. Relative imports are extensionless.

## 1. C2 contract: DTOs and normalizer (backend, no route yet)

- [x] 1.1 Create `apps/chat-api/src/themes/dto/theme-catalog.dto.ts` with `ThemeCatalogDto`, `ThemeCatalogThemeDto` and `ThemeCatalogImagesDto`, following design D4: `@ApiProperty` / `@ApiPropertyOptional` with examples on every field, `colors` as `additionalProperties: { type: 'string' }`, `appLogo` and all six image fields optional. Leave `apps/chat-api/src/openapi/openapi-response.dto.ts` untouched. **Verification:** `npm exec nx lint chat-api` and `npm exec nx build chat-api` pass.
- [x] 1.2 Create `apps/chat-api/src/themes/theme-catalog.normalizer.ts` following design D3. It exports the `ThemeCatalogNormalizationFailure` string enum, the `ThemeCatalogNormalization` result type and `normalizeThemeCatalog(document: unknown)`. `IMAGE_KEY_MAP` drives the `images` allowlist; theme fields are allowlisted explicitly in `normalizeTheme`. The function never mutates its input. It records value-free `dropped` labels, keeps the first of any duplicate ids and preserves theme order. **Verification:** task 1.3 passes.
- [x] 1.3 Add unit tests in `apps/chat-api/src/themes/tests/theme-catalog.normalizer.spec.ts`, with the full legacy fixture in `apps/chat-api/src/themes/tests/fixtures/theme-config.legacy.json` (every allowlisted key plus `model-garden-logo-light`, `model-garden-logo-dark`, `model-garden-favicon`, an `admin-*` image, `topicColors`, `authColors`, and the C1 fields `schemaVersion`, `defaultThemeId`, `colorScheme` and `branding`). Cover:
  - every theme and image mapping row (`it.each`); colors keys unchanged; order kept
  - every dropped key
  - malformed theme, duplicate id, non-string colour, non-object colours, non-string or empty image value, missing images, empty `themes`
  - `RootNotObject` and `ThemesNotArray` failures
  - the input still deep-equals a deep-frozen snapshot after the call

  **Verification:** `npm run test:file -- apps/chat-api/src/themes/tests/theme-catalog.normalizer.spec.ts`.

## 2. Canonical endpoint through BFF and generated client

- [x] 2.1 In `apps/chat-api/src/themes/theme.service.ts`, move the body of `getThemes()` unchanged into `private loadConfigDocument(): Promise<unknown>`: cache key `themes:config`, timeout, error mapping and logs. `getThemes()` then returns the loader result cast to `ThemeConfigResponseDto`. **Verification:** `npm run test:file -- apps/chat-api/src/themes/tests/theme.service.spec.ts` passes with its existing file unmodified.
- [x] 2.2 Add `getThemeCatalog(): Promise<ThemeCatalogDto>` to `ThemeService`. It loads the document, normalizes it through a `WeakMap` memo keyed by the document reference, logs one `warn` listing `dropped` per document, and throws `BadGatewayException('Theme configuration has an invalid structure')` on a structural failure (design D2/D3). **Verification:** task 2.3 passes.
- [x] 2.3 Add a `describe('getThemeCatalog')` block to `apps/chat-api/src/themes/tests/theme.service.spec.ts`, leaving the legacy blocks untouched. It covers the normalized result, propagated 404/502/503, 502 on a structural failure, exactly one `fetch` across `getThemes()` followed by `getThemeCatalog()`, and one `warn` across repeated calls on the same cached document. **Verification:** `npm run test:file -- apps/chat-api/src/themes/tests/theme.service.spec.ts`.
- [x] 2.4 Create `apps/chat-api/src/themes/theme-catalog.controller.ts` following design D1: `@Public()`, `@ApiTags('themes')`, `@Controller({ path: 'themes', version: '1' })`, and a handler named `getThemeCatalog` with `@Get()`, `@Header('Cache-Control', 'public, max-age=300')`, `@ApiOperation`, and `@ApiResponse` for 200 (`type: ThemeCatalogDto`), 404, 502 and 503. Register it in `apps/chat-api/src/themes/themes.module.ts` as `controllers: [ThemeController, ThemeCatalogController]`, with no `exports`. Leave `apps/chat-api/src/themes/theme.controller.ts` unchanged. **Verification:** `git diff --exit-code apps/chat-api/src/themes/theme.controller.ts`, and task 2.5 passes.
- [x] 2.5 Add supertest integration tests in `apps/chat-api/src/themes/tests/theme-catalog.controller.spec.ts`: the real `ThemesModule` controllers, URI versioning enabled as in `apps/chat-api/src/celebrations/tests/celebrations.controller.spec.ts`, and `fetch` mocked. Cover:
  - `GET /api/v1/themes` returns 200 with the normalized body and `Cache-Control: public, max-age=300`
  - 404, 502 (upstream 500 and `{ "themes": {} }`) and 503 (timeout and refused connection) bodies
  - access without a session under the global `SessionGuard`
  - `GET /api/v1/themes/icon` returns 404
  - legacy parity: `GET /api/themes` deep-equals `theme-config.legacy.json` with the same `Cache-Control`, both before and after a catalog call

  **Verification:** `npm run test:file -- apps/chat-api/src/themes/tests/theme-catalog.controller.spec.ts`, and `npm run test:file -- apps/chat-api/src/themes/tests/theme.controller.spec.ts` still passes unmodified.
- [x] 2.6 Regenerate the client with `npm run openapi`, then run `npm run openapi:check`. Inspect `libs/chat-api-client/src/generated/src/apis/ThemesApi.ts`: it must contain `getThemeCatalog(...): Promise<ThemeCatalogDto>` and `getThemeCatalogRaw`, and the generated `ThemeCatalog*Dto` models must have no `any` and no kebab-case fields. Commit `libs/chat-api-client/openapi.json` and the generated files without hand edits. **Verification:** `npm run openapi:check`, `npm exec nx build chat-api-client -- --skip-nx-cache` and `npm exec nx lint chat-api-client` pass.
- [x] 2.7 Document the endpoint. In `apps/chat-api/README.md`, add `GET /api/v1/themes` with errors 404/502/503 to the endpoint table, next to the unchanged `/api/themes` row, and correct the "infrastructure endpoints (health, themes)" wording so it names only the legacy `/api/themes` as unversioned. In `docs/architecture.md`, add the endpoint to the chat-api controller and endpoint tables, and keep the `/api/themes` rows marked as the legacy passthrough. **Verification:** `npm run validate:docs`.
- [x] 2.8 Close the backend slice. **Verification:** `npm exec nx test chat-api`, `npm exec nx lint chat-api`, `npm exec nx build chat-api` and `npm run verify:changed` pass.
  - Note (2026-11-28): build, lint, typecheck and every new/changed themes suite pass. `nx test chat-api` and therefore `verify:changed` report 211 failures in 8 `app-config`/`config` suites that this change does not touch; they reproduce identically on clean HEAD (`fffdb71fa`, stashed run) and pass in isolation, so they are pre-existing and environment/order dependent.

## 3. Move ThemeContext onto the app-owned wrapper

- [x] 3.1 In `apps/chat/src/server-api/api-client.ts`, import `ThemesApi` and export `themesApi = new ThemesApi(config)`. Create `apps/chat/src/server-api/themes.api.ts` with `getThemeCatalog(signal?: AbortSignal): Promise<ThemeCatalogDto>`, which delegates to `themesApi.getThemeCatalog({ signal })` (normal method, not Raw), modelled on `apps/chat/src/server-api/celebrations.api.ts`. **Verification:** task 3.2 passes.
- [x] 3.2 Add `apps/chat/src/server-api/tests/themes.api.spec.ts`. It covers passing the signal through, resolving to the DTO unchanged, and rejecting when the generated method rejects (503). **Verification:** `npm run test:file -- apps/chat/src/server-api/tests/themes.api.spec.ts`.
- [x] 3.3 In `apps/chat/src/utils/theme-preload.ts`, replace the `Theme` parameter type of `cacheThemeColors` with `readonly Pick<ThemeCatalogThemeDto, 'id' | 'colors'>[]` from the generated client (design D6). Update the "until `/api/themes` answers" comments there and in `apps/chat/public/theme-init.js` to `/api/v1/themes`, without changing any code. **Verification:** `npm run test:file -- apps/chat/src/utils/tests/theme-preload.spec.ts`.
- [x] 3.4 Migrate `apps/chat/src/context/ThemeContext.tsx` following design D6:
  - `config: ThemeCatalogDto | null`, loaded with `getThemeCatalog()` from `../server-api/themes.api`; keep the cancelled flag and `finally`
  - logo and favicon read from `images.chatLogoDark`, `chatLogoLight` and `chatFavicon`
  - `ThemeContextType.themes` typed `ThemeCatalogThemeDto[] | undefined`
  - `useMemo` and `useCallback` unchanged
  - remove the `ApiEndpoints` and `get` imports

  **Verification:** task 3.5 passes, and `npm exec nx run chat:typecheck` passes with no change to `useThemeOptions`.
- [x] 3.5 Update `apps/chat/src/context/tests/ThemeContext.spec.tsx`: mock `getThemeCatalog` from `../../server-api/themes.api` instead of `serverApi.get`, and use camelCase fixtures, keeping every existing assertion. Add tests for: the wrapper is called once and `ApiEndpoints`/`/api/themes` is never requested; a rejected catalog keeps the built-in palette and sets `isLoading` to `false`; a late result after unmount applies nothing; a catalog without `chatFavicon` yields `currentThemeFavicon === undefined`; a custom resolved theme uses `chatLogoLight`. **Verification:** `npm run test:file -- apps/chat/src/context/tests/ThemeContext.spec.tsx`, and `npm run test:file -- apps/chat/src/hooks/theme` still passes unmodified.
- [x] 3.6 Remove `ApiEndpoints.THEMES` from `apps/chat/src/server-api/base.ts` and its assertion from `apps/chat/src/server-api/tests/base.spec.ts`, keeping `THEME_ICON`. Confirm no caller remains with `grep -rn "ApiEndpoints.THEMES\b" apps/chat/src`. **Verification:** `npm run test:file -- apps/chat/src/server-api/tests/base.spec.ts`.
- [x] 3.7 Update the frontend docs. In `docs/theme-customization.md`, the client now loads the canonical camelCase catalog from `/api/v1/themes`, `/api/themes` stays as the legacy passthrough, the icon proxy is unchanged, and the mapping summary links to `celebration-pack-contracts`. In `docs/architecture.md`, remove the `THEMES` row from the `ApiEndpoints` table and change the theming-flow text and diagram label from `GET /api/themes` to `GET /api/v1/themes`. **Verification:** `npm run validate:docs`.
- [x] 3.8 Close the frontend slice. **Verification:** `npm exec nx test chat`, `npm exec nx lint chat` and `npm run verify:changed` pass, and `npm run build:quiet` passes because the app bundle imports a new generated API class.
  - Note (2026-11-28): `nx test chat` (318 files / 4731 tests), `nx lint chat`, `chat:typecheck` and `build:quiet` pass. `verify:changed` fails only on the pre-existing `chat-api:test` failures recorded under 2.8.

## 4. Integration checks

- [x] 4.1 Confirm the legacy invariant over the whole change. `git diff origin/development -- apps/chat-api/src/themes/theme.controller.ts apps/chat-api/src/themes/tests/theme.controller.spec.ts apps/chat-api/src/openapi/openapi-response.dto.ts` must be empty, and the `getThemes`/`getThemeIcon` operations in `libs/chat-api-client/openapi.json` must be unchanged apart from new sibling entries. **Verification:** the empty diff, plus `git diff origin/development -- libs/chat-api-client/openapi.json` showing additions only for `getThemeCatalog` and the `ThemeCatalog*Dto` schemas.
- [x] 4.2 Run the spec gates: `openspec validate add-canonical-themes-endpoint --strict`, `npm run validate:specs` and `npm run spec:impact` (advisory; confirm that `themes-module`, `theme-selection` and `celebration-pack-contracts` are covered by this change's deltas). **Verification:** the first two exit 0.
- [x] 4.3 Run the full verification once. **Verification:** `npm run verify:full` passes.
  - Note (2026-11-28): `typecheck:full` and `lint:check` pass; every changed file passes Prettier. `verify:full` is red for three reasons outside this change: `format:check` flags 27 git-ignored local files (`celebrations-prompts/`, `refactoring*.md`, `docs/conversation-storage/`…); `attachment-canvas-consumer-fixture:pack-lib` fails with npm `ETARGET` for `@epam/ai-dial-react-pdf-highlighter@0.4.0`; `chat-api:test` has the pre-existing failures recorded under 2.8. All other 83 test tasks pass.

## Workflow follow-up

- Run the five-axis review (`code-review-and-quality`) before merge.
- Part 2 of S5 (#9224), a separate change, adds `schemaVersion`, `revision`, `defaultThemeId`, `systemThemeIds`, `assets`, `colorScheme`, `branding` and `celebrationPacks` as optional `ThemeCatalog*Dto` fields with mapping rows in the normalizer.
- Archive this change with `/opsx:archive` after merge, which syncs the delta specs into `openspec/specs/`.
