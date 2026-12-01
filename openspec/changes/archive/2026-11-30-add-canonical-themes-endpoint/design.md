# Design: add-canonical-themes-endpoint

## Context

See `proposal.md` (Why / Problem) for motivation and `specs/themes-catalog-api/spec.md` for the contract. This section records only the current state that shapes the approach.

- `ThemeService.getThemes()` (`apps/chat-api/src/themes/theme.service.ts`) fetches `<THEMES_CONFIG_URL>/config.json` with an `AbortController` timeout, maps failures to `NotFoundException` / `BadGatewayException` / `ServiceUnavailableException`, and caches the parsed JSON under `themes:config`. It sets no explicit TTL, so the cache entry uses the app-cache default of 5 min (`apps/chat-api/src/app/cache.config.ts`). The store is created with `useClone: false`, so **cached values are shared references**: a normalizer that mutated its input would corrupt the legacy response.
- `ThemeController` (`apps/chat-api/src/themes/theme.controller.ts`) is unversioned (`@Controller('themes')`). The handler names `getThemes` and `getThemeIcon` are the operationIds (`operationIdFactory` returns the method key, `apps/chat-api/src/openapi/openapi.config.ts`).
- `CelebrationsController` (`apps/chat-api/src/celebrations/celebrations.controller.ts`) is the closest versioned, public, themes-host-backed controller. Its tests enable URI versioning in the test app (`apps/chat-api/src/celebrations/tests/celebrations.controller.spec.ts`).
- On the frontend, `ThemeContext` loads with `get<ThemeConfiguration>(ApiEndpoints.THEMES)` from `apps/chat/src/server-api/base.ts`. `cacheThemeColors` (`apps/chat/src/utils/theme-preload.ts`) is typed with the shared `Theme`, which requires `'app-logo'`. `apps/chat/src/server-api/celebrations.api.ts` is the wrapper model. Contexts already import generated DTO types directly (for example `apps/chat/src/context/DeploymentsContext.tsx`).

## Goals / Non-Goals

**Goals:**

- A pure, separately tested C1 → C2 normalizer. Controller and service stay thin, per `apps/chat-api/AGENTS.md` §3–§4.
- Leave the legacy code paths' observable behaviour, and their test files, unchanged.
- DTOs that part 2 can extend with optional fields without renaming anything.

**Non-Goals:**

- No single-flight for concurrent cache misses. The legacy endpoint has none either, and adding it would change legacy timing.
- No request-level validation DTO, because the endpoint takes no input.
- No change to `@epam/ai-dial-chat-shared` theme types, or to any hand-authored lib.

## Decisions

### D1. Separate versioned controller, not a `@Version('1')` handler on `ThemeController`

Add `ThemeCatalogController` in `apps/chat-api/src/themes/theme-catalog.controller.ts`, declared with `@Public()`, `@ApiTags('themes')` and `@Controller({ path: 'themes', version: '1' })`. It has one handler, `getThemeCatalog()`, which carries `@Get()`, `@Header('Cache-Control', 'public, max-age=300')`, `@ApiOperation`, and `@ApiResponse` for 200 (`type: ThemeCatalogDto`), 404, 502 and 503. The handler returns `this.themeService.getThemeCatalog()` as a plain value (no `@Res()`), so interceptors and serialization behave as for any JSON endpoint.

- *Why*: the legacy controller file stays unchanged, so "legacy endpoints unchanged" can be checked with `git diff`. The `themes` tag keeps the operation on the generated `ThemesApi`. A class-level version is what AGENTS.md §2 prefers.
- *Alternative*: a `@Version('1')` method on `ThemeController`. Rejected: it edits the legacy controller and mixes unversioned and versioned handlers in one class.
- *Authorization*: public, like the legacy endpoint and `/api/v1/celebrations`. The response carries only theme data that the legacy endpoint already exposes to anonymous callers, and reads no session. `@Public()` keeps the global `SessionGuard` from blocking the login page, which renders with the theme favicon.

### D2. One upstream loader, two projections

Inside `ThemeService`, move the body of today's `getThemes()` unchanged into `private async loadConfigDocument(): Promise<unknown>`: the cache lookup, the fetch, the timeout, the error mapping, the logs and `cacheManager.set('themes:config', data)`.

- `getThemes()` becomes `return (await this.loadConfigDocument()) as ThemeConfigResponseDto;`. Its signature, errors, logs and cache key are unchanged.
- `getThemeCatalog(): Promise<ThemeCatalogDto>` calls the loader and then the normalizer. If the normalizer reports a structural failure, it logs a `warn` and throws `BadGatewayException('Theme configuration has an invalid structure')`.
- *Why*: this was the user's decision, "share `themes:config`". One fetch serves both endpoints, the two can never disagree, and only one LRU slot is used. A loader error rethrows the exact legacy exception types and messages, so the canonical endpoint gets the same 404/502/503 mapping.
- *Alternative*: a second key `themes:v1:catalog`. Rejected by the user (drift window, extra slot).

### D3. Pure normalizer with per-document memo

Add `apps/chat-api/src/themes/theme-catalog.normalizer.ts`, which exports:

```ts
export enum ThemeCatalogNormalizationFailure { RootNotObject = 'root-not-object', ThemesNotArray = 'themes-not-array' }
export type ThemeCatalogNormalization =
  | { ok: true; catalog: ThemeCatalogDto; dropped: string[] }
  | { ok: false; failure: ThemeCatalogNormalizationFailure };
export const normalizeThemeCatalog = (document: unknown): ThemeCatalogNormalization;
```

- `IMAGE_KEY_MAP` (six homogeneous string rows) drives the `images` allowlist. Theme fields are allowlisted explicitly in `normalizeTheme` (`id`, `displayName`, `colors`, `app-logo` → `appLogo`), because each part-2 theme field (`colorScheme` enum, `branding` object, `celebrationPacks` map) needs its own validator and would not fit a rename table. Every key not named is ignored, which implements the Model Garden, `admin-*`, `topicColors` and `authColors` rows and the "new C1 fields" row without listing them.
- The normalizer only builds new plain objects (copying `colors` entry by entry) and never writes to its input. That keeps the shared cached reference intact (see Context).
- The `dropped` entries are human-readable labels such as `themes[1]: missing id` or `images.chat-favicon: not a string`. They contain no upstream values, so logs cannot carry injected content.
- `ThemeService` keeps a `WeakMap<object, ThemeCatalogNormalization>` keyed by the cached document reference. Normalization, and its `warn` log listing `dropped`, therefore runs once per fetched document instead of once per request. This is memoization by identity, not a second cache entry: it expires together with `themes:config`, which satisfies the spec's "no own key" rule.
- *Alternative*: class-transformer `plainToInstance` plus class-validator on the upstream document. Rejected: the "drop bad entries, serve the rest" policy needs per-entry recovery, which whole-object validation does not give, and the decorators would mix C1 and C2 spellings.

### D4. DTOs in the domain, not `src/openapi/`

Add `apps/chat-api/src/themes/dto/theme-catalog.dto.ts` with `ThemeCatalogDto`, `ThemeCatalogThemeDto` and `ThemeCatalogImagesDto`, using `@ApiProperty` / `@ApiPropertyOptional` with examples. `colors` uses `type: 'object', additionalProperties: { type: 'string' }`, as the legacy `ThemeDto` does. All six image fields are optional, and `appLogo` is optional.

- *Why*: C2 is a canonical contract owned by the themes domain (`celebration-pack-contracts` C2 owner row). AGENTS.md §5 reserves `src/openapi/` for DTOs that document proxied upstream shapes, which is the legacy `ThemeConfigResponseDto`, and that file stays untouched.
- *Part-2 readiness*: new metadata is added as optional properties on these classes plus rows in the D3 maps. No current field changes type or name.

### D5. Generated client and app wrapper

- Run `npm run openapi` (spec → SDK → postprocess → `check-client.mjs`). This adds `getThemeCatalog` / `getThemeCatalogRaw` to `libs/chat-api-client/src/generated/src/apis/ThemesApi.ts`, adds the three models, and updates `libs/chat-api-client/openapi.json`. Nothing is hand-edited.
- `apps/chat/src/server-api/api-client.ts` adds `export const themesApi = new ThemesApi(config);`, next to `celebrationsApi`.
- New `apps/chat/src/server-api/themes.api.ts` exports `getThemeCatalog(signal?)`, which returns `themesApi.getThemeCatalog({ signal })`. It uses the normal method, not Raw: the body is JSON-typed and no headers need to be read.
- `ApiEndpoints.THEMES` is removed from `apps/chat/src/server-api/base.ts`, together with its assertion in `apps/chat/src/server-api/tests/base.spec.ts`, because no caller is left. `THEME_ICON` stays, because `getIconPath` and `useFavicon` still build `/api/themes/icon` URLs.
- *Generated-client gap*: none. The CSRF middleware is a no-op on GET. The unauthorized middleware cannot fire, because the endpoint is public. The boot-prefetch fetch wrapper does not prefetch themes.

### D6. ThemeContext migration

The changes in `apps/chat/src/context/ThemeContext.tsx`:

- `config` state becomes `ThemeCatalogDto | null`, a type import from `@epam/ai-dial-chat-api-client`. The fetch becomes `await getThemeCatalog()` from `../server-api/themes.api`. The `cancelled` flag and the `try/catch/finally` stay. No `AbortController` is added: that would change only the network trace under StrictMode, and a late-result guard already exists.
- `images['chat-logo-dark' | 'chat-logo-light' | 'chat-favicon']` become `images.chatLogoDark | chatLogoLight | chatFavicon`.
- `ThemeContextType.themes` becomes `ThemeCatalogThemeDto[] | undefined`. `useThemeOptions` reads only `id` / `displayName` and needs no code change.
- `cacheThemeColors` narrows its parameter to `readonly Pick<ThemeCatalogThemeDto, 'id' | 'colors'>[]`, typed from the generated DTO rather than a separate app-local interface. Its only caller, `ThemeContext`, already holds `ThemeCatalogThemeDto[]`, so a second hand-written shape of the same two fields would only drift. The preload suites pass plain `{ id, colors }` objects and keep compiling.
- The comments that say "until `/api/themes` answers" in `apps/chat/public/theme-init.js` and `theme-preload.ts` are updated to `/api/v1/themes`. No code in them changes.
- Memoization is unchanged: the context value stays in `useMemo`, and `setTheme`, `applyResolvedTheme` and `updateTheme` stay in `useCallback`.
- Loading, empty and error states are unchanged. While loading, `isLoading` is `true` and the cached palette is painted. On error, `console.error` runs, the built-in palette stays and `isLoading` becomes `false`. With an empty `themes`, no colours are applied and `light` resolves. No new UI is added, so there is no a11y, i18n or RTL surface.

### D7. Tests

| Suite | Covers |
| --- | --- |
| `apps/chat-api/src/themes/tests/theme-catalog.normalizer.spec.ts` (new) | Each mapping row (`it.each` over both maps); colours keys preserved; order preserved; each dropped key (Model Garden ×3, `admin-*`, other image key, `topicColors`, `authColors`, new C1 fields); malformed theme / duplicate id / non-string colour / non-object colours / non-string image / missing images; root-not-object and themes-not-array failures; **input deep-equals its pre-call snapshot** (no mutation) |
| `apps/chat-api/src/themes/tests/theme.service.spec.ts` (new `describe('getThemeCatalog')` block; legacy blocks untouched) | Normalized result; 404/502/503 propagated; 502 on structural failure; one `fetch` for `getThemes()` followed by `getThemeCatalog()`; memo means one `warn` for repeated calls on the same document |
| `apps/chat-api/src/themes/tests/theme-catalog.controller.spec.ts` (new, supertest, URI versioning on, `ThemesModule` real controllers with mocked `fetch`) | `GET /api/v1/themes` 200 body and `Cache-Control`; 404/502/503; public under the global `SessionGuard`; no `/api/v1/themes/icon`; **legacy parity**: for a full legacy fixture (`tests/fixtures/theme-config.legacy.json` with every key, including Model Garden, admin, `topicColors` and `authColors`), `GET /api/themes` deep-equals the fixture with the same `Cache-Control`, before and after a catalog call |
| `apps/chat-api/src/themes/tests/theme.controller.spec.ts` | Unchanged; must stay green |
| `apps/chat/src/server-api/tests/themes.api.spec.ts` (new) | Delegates with signal; rejects on error |
| `apps/chat/src/context/tests/ThemeContext.spec.tsx` | The mock target changes from `serverApi.get` to `themes.api.getThemeCatalog`; fixtures change to camelCase; same assertions; plus "never requests `/api/themes`" |
| `apps/chat/src/hooks/theme`, `apps/chat/src/utils/tests/theme-preload.spec.ts` | Must stay green with only type-level fixture changes |
| Generated client | `npm run openapi:check`; `nx build` / `lint chat-api-client`; inspect `ThemesApi.ts` for `getThemeCatalog(): Promise<ThemeCatalogDto>` |

## Risks / Trade-offs

- [Normalizer mutates the shared cached object, which breaks legacy bytes] → The normalizer is pure by construction, a no-mutation test runs on a frozen deep copy (`structuredClone` + recursive `Object.freeze`), and the controller parity test calls the legacy endpoint after the catalog call.
- [Per-request warning spam for a persistently malformed catalog] → The WeakMap memo logs once per fetched document, which is at most once per 5-min TTL.
- [Catalog drops a key a future Chat feature needs] → This is intended: the `images` allowlist forces a mapping row plus a DTO field plus regeneration (`celebration-pack-contracts`).
- [The canonical endpoint returns 502 where legacy returned 200 for a structurally broken document] → Accepted, by user decision. The client treats it like any load failure (built-in palette), which equals today's outcome, because the legacy client could not use such a document either.
- [Generated `ThemeCatalogThemeDto` replaces the shared `Theme` in `ThemeContextType`] → Only `useThemeOptions` reads `themes`. The shared types stay exported, so external hosts are unaffected.
- [The two Swagger operations under the `themes` tag could confuse SDK users] → `@ApiOperation` descriptions name `getThemeCatalog` as canonical and `getThemes` as the legacy passthrough.

## Migration Plan

1. Backend: DTOs, normalizer and tests; then the service loader refactor (the legacy suite must stay green); then the controller, the module registration and the controller tests.
2. `npm run openapi` and commit the regenerated client and `openapi.json`.
3. App: `themesApi`, `themes.api.ts`, and the `ThemeContext` / `theme-preload` migration; remove `ApiEndpoints.THEMES`.
4. Docs: `docs/theme-customization.md`, `docs/architecture.md` (endpoint tables, `ApiEndpoints` table, theming flow diagram text) and `apps/chat-api/README.md` (endpoint table) in the same commit as the code they describe.

Deploy order does not matter, because BFF and SPA ship together. **Rollback**: revert the change. Because `/api/themes` never changed, the reverted SPA works against any BFF version, and the new endpoint has no other consumer.

## Open Questions

None. Caching, upstream-failure behaviour, malformed-catalog policy and the `ThemeContext` typing were decided with the user before the artifacts were written.
