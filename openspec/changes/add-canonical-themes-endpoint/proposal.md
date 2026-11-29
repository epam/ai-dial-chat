# Proposal: add-canonical-themes-endpoint

S5 (#9224), part 1. It covers the scope moved from S2 in [the #9224 comment](https://github.com/epam/ai-dial-chat/issues/9224#issuecomment-6710160147), except the celebration-pack bindings. Part 2 adds the new catalog metadata and those bindings; first paint for custom defaults follows as part 3.

## Why

The chat client reads the themes host's `config.json` verbatim through the unversioned passthrough `GET /api/themes`: `ThemeController.getThemes` (`apps/chat-api/src/themes/theme.controller.ts:60`) calls `ThemeService.getThemes` (`apps/chat-api/src/themes/theme.service.ts:82`). `ThemeContext` calls it with the legacy `base.ts` helper and reads kebab-case keys (`apps/chat/src/context/ThemeContext.tsx:92`, `images['chat-logo-dark']`, `images['chat-favicon']`). Because of this, the themes host's spelling leaks into app code. The endpoint has no typed, versioned contract, and it serves keys that belong to other applications (Model Garden, admin). It also bypasses the generated client that `openspec/config.yaml` makes the default for business endpoints. `celebration-pack-contracts` already defines the canonical C2 shape (`ThemeCatalogDto`, `getThemeCatalog`) and its legacy normalization table, and defers delivery to S5. Part 2 of S5 adds `colorScheme`, `defaultThemeId`, system mappings, branding and pack bindings. It needs this typed endpoint to grow into.

## Problem

- No versioned, typed theme endpoint exists. The generated `ThemesApi` exposes only `getThemes` (`ThemeConfigResponseDto`, kebab-case keys) and `getThemeIcon`. The app does not instantiate `ThemesApi` at all (`apps/chat/src/server-api/api-client.ts`).
- `ThemeContext` depends on the upstream file format and on a legacy helper path.
- The legacy response must stay byte-for-byte compatible for existing readers, so its shape cannot be fixed in place.

## Solution

- Add `GET /api/v1/themes` (operationId `getThemeCatalog`, response `ThemeCatalogDto`) in `apps/chat-api/src/themes/`. A new versioned `ThemeCatalogController` (`@Controller({ path: 'themes', version: '1' })`) serves it, following the versioned-controller pattern of `apps/chat-api/src/celebrations/celebrations.controller.ts`. The legacy `ThemeController` file stays untouched.
- `ThemeService.getThemeCatalog()` reads the same cached upstream document as `getThemes()` (key `themes:config`, app-cache TTL of 5 min), then applies a pure normalizer. The normalizer applies the `celebration-pack-contracts` table: allowlisted camelCase renames, `colors` keys unchanged, and the Model Garden, admin, `topicColors` and `authColors` keys dropped. It drops malformed entries and serves the rest; it returns `502` only when the document root or `themes` has the wrong type.
- Upstream errors map exactly as in legacy: `404` / `502` / `503`, with `Cache-Control: public, max-age=300`.
- Regenerate `libs/chat-api-client` with `npm run openapi`. Add an app-owned wrapper `apps/chat/src/server-api/themes.api.ts` (modelled on `apps/chat/src/server-api/celebrations.api.ts`) over `themesApi.getThemeCatalog`.
- Move `ThemeContext` onto the wrapper and the camelCase fields. Its observable behaviour stays the same: same theme resolution, logo and favicon selection, failure fallback, and `isLoading`.

## What Changes

- **New endpoint** `GET /api/v1/themes`: public (`@Public()`), takes no parameters, returns `ThemeCatalogDto`. Its errors are `404`, `502` and `503`.
- **New DTOs** in `apps/chat-api/src/themes/dto/theme-catalog.dto.ts`: `ThemeCatalogDto`, `ThemeCatalogThemeDto`, `ThemeCatalogImagesDto`. Every field carries `@ApiProperty` metadata, and the DTOs are shaped so part 2 can add optional fields.
- **New normalizer** `apps/chat-api/src/themes/theme-catalog.normalizer.ts`, covered by a contract test for every mapping row.
- **`ThemeService`**: the upstream fetch moves into a shared private loader. `getThemes()` keeps its return value, cache key, errors and logs.
- **`ThemesModule`** also registers `ThemeCatalogController`.
- **Generated client**: `ThemesApi.getThemeCatalog` / `getThemeCatalogRaw` and the new model types, regenerated, never hand-edited.
- **App**: adds a `themesApi` singleton in `api-client.ts` and the `themes.api.ts` wrapper. `ThemeContext` moves onto them. `cacheThemeColors` in `apps/chat/src/utils/theme-preload.ts` narrows its parameter to `{ id, colors }`. `ApiEndpoints.THEMES` is removed because it has no remaining caller; `THEME_ICON` stays.
- **Not breaking**: `GET /api/themes` and `GET /api/themes/icon` keep the same handlers, responses, headers and validation.

## Non-goals

- New catalog metadata (`schemaVersion`, `revision`, `defaultThemeId`, `systemThemeIds`, `assets`, `colorScheme`, `branding`, `celebrationPacks`). C1 may already carry these fields; this change drops them until part 2 declares and validates them.
- Any change to theme resolution, the picker, first-paint (`apps/chat/public/theme-init.js`) or celebration scheme selection.
- Changing or removing the `Theme` / `ThemeConfiguration` / `ThemeImages` types in `@epam/ai-dial-chat-shared`. They stay published unchanged and no longer have an app caller.
- Deprecating or removing `/api/themes`. Serving stale data when the themes host is down. ETag support.

## Alternatives considered

- **Mutate `/api/themes` into camelCase** (rejected): this breaks the legacy byte-for-byte invariant (`celebration-pack-contracts` "Legacy theme endpoints stay compatible") and every external reader.
- **Normalize in the app wrapper over legacy `getThemes`** (rejected): the client would keep downloading other applications' keys, no typed C2 contract would exist, and the BFF would not own the normalization as `celebration-pack-contracts` requires.
- **`@Version('1')` handler on the existing `ThemeController`** (rejected): it works, but it edits the legacy controller and mixes versioned and unversioned handlers in one class. A separate controller keeps the legacy file unchanged.
- **Separate cache key `themes:v1:catalog`** (rejected, user decision): the two entries could drift for up to 5 min and would take two slots in the 100-entry LRU. Normalization is cheap.
- **Serve the last good catalog when the themes host is down / strict 502 on any schema violation** (rejected, user decision): the first adds behaviour the legacy endpoint lacks; with the second, one bad theme would blank all theming.

## Capabilities

### New Capabilities

- `themes-catalog-api`: the canonical versioned `GET /api/v1/themes` endpoint, its DTOs, the C1 → C2 normalization and its error and cache behaviour. It also covers the app-owned `server-api` wrapper. Part 2 extends this capability with the new metadata.

### Modified Capabilities

- `themes-module`: `ThemesModule` also registers `ThemeCatalogController`. The legacy routes and the existing specs must keep passing unchanged.
- `theme-selection`: the stored preference is restored once the catalog from `GET /api/v1/themes` (through the `themes.api.ts` wrapper) has resolved, instead of `GET /api/themes`.
- `celebration-pack-contracts`: the "Normalized BFF DTOs" requirement now records the theme catalog endpoint as delivered by `themes-catalog-api` instead of deferred. It also states that new C1 camelCase fields are dropped until a DTO declares and validates them.

## Acceptance criteria

- `GET /api/v1/themes` returns `ThemeCatalogDto` with every mapping row applied. Model Garden, admin, `topicColors` and `authColors` keys are absent from it, and legacy `GET /api/themes` still returns them for the same upstream document.
- Upstream 404 / non-OK / timeout produce 404 / 502 / 503 on both endpoints. A malformed root or `themes` produces 502 only on the canonical endpoint.
- One upstream fetch feeds both endpoints within the cache TTL.
- `npm run openapi:check` passes, and `ThemesApi.getThemeCatalog` returns `ThemeCatalogDto`, with no `any`.
- `ThemeContext` loads through `themes.api.ts`. The existing `ThemeContext`, `useThemeOptions` and `theme-preload` suites pass, adapted only for the mock target and the camelCase fields.
- The existing `theme.controller.spec.ts` and `theme.service.spec.ts` pass without edits to their legacy assertions.
- `npm run validate:docs` and `npm run validate:specs` pass.

## Impact

- **Backend**: `apps/chat-api/src/themes/` gets a new controller, DTO file and normalizer, and changes to the service internals and the module. `apps/chat-api/src/openapi/` legacy DTOs are unchanged.
- **Generated client**: `libs/chat-api-client` is regenerated (additive).
- **App**: `apps/chat/src/server-api/{api-client.ts,themes.api.ts,base.ts}`, `apps/chat/src/context/ThemeContext.tsx`, `apps/chat/src/utils/theme-preload.ts` and their tests. Comment references to `/api/themes` in `theme-init.js` and `theme-preload.ts` are updated.
- **Libs**: no hand-authored lib changes. `@epam/ai-dial-chat-shared` theme types stay as they are, so no isolation concern: transport knowledge stays in `apps/chat/src/server-api`.
- **Global provider**: `ThemeProvider` is global, but its public `ThemeContextType` keeps its fields. Only `themes` changes element type, from the shared `Theme` to the generated `ThemeCatalogThemeDto`. Its only list consumer, `useThemeOptions`, reads `id` / `displayName`. No new context.
- **Docs**: `docs/theme-customization.md`, `docs/architecture.md` (endpoint tables, `ApiEndpoints` table, theming flow) and `apps/chat-api/README.md` (endpoint table).
- **i18n**: no new user-visible strings.
- **Rollback**: revert the commit. `/api/themes` was never changed, so restoring `ThemeContext`'s `get(ApiEndpoints.THEMES)` call fully restores today's behaviour. The new endpoint has no other callers.
