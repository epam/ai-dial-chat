## MODIFIED Requirements

### Requirement: Published catalog extension is additive to the existing config.json

**[Contract]** C1 SHALL extend the existing `config.json` (top-level `themes` and `images`, inspected at `epam/ai-dial-chat-themes@22cdaddbcb00c3b69c2dc021cb3bc594ace79f8d`) only with new optional fields. Existing fields, their kebab-case spellings and their meaning SHALL stay unchanged. Legacy readers, including today's `/api/themes` passthrough (`apps/chat-api/src/themes/theme.service.ts`), SHALL keep working when they ignore the new fields. A `config.json` without any new field SHALL remain a valid v1 catalog. New top-level fields:

- `schemaVersion`: integer. Absent means a legacy catalog.
- `revision`: string, 1 to 64 characters of `[A-Za-z0-9._-]`.
- `defaultThemeId`: must name a configured theme. `systemThemeIds: { light, dark }`: both must name configured themes, must differ, and must not contradict a declared `colorScheme`. An invalid reference is dropped by the BFF and the rest of the catalog is still served. Since S5 part 2 the app resolves both as `theme-selection` defines.
- `assets`: a registry of branding assets keyed by asset ID. Each entry declares `path` (relative to the directory of `config.json`), `mediaType` (`image/svg+xml` or `image/png`), `bytes` (at most 102,400) and `sha256`, and its ID ends with the first 16 hex characters of its `sha256`. The browser reaches an asset only through `GET /api/v1/themes/assets/{assetId}`.
Packs and per-event defaults are not `config.json` fields. They live in `celebrations/index.json` (see "Published celebration index"). S2 adds nothing to `config.json`; the fields above are the S5 (#9224) theme contract.

Per-theme additions are `colorScheme` (`light` | `dark`), `branding` and `celebrationPacks`. `branding` holds `logoAssetId`, `faviconAssetId` and `welcomeIconAssetId`, each optional and each naming an `assets` entry; they replace the global `images.chat-logo-*`, `chat-favicon` and `chat-welcome-icon` for that theme. A theme's `celebrationPacks[eventId]` names a `{ packId, version }` that SHALL be listed in `celebrations/index.json`. The two files are published independently, so a binding to a pack the index does not list is ignored by the app, and selection falls through to the index default. The BFF checks only a binding's shape. Example of the additions only; existing fields are abbreviated:

```json
{
  "schemaVersion": 1,
  "revision": "2026-10-01.1",
  "defaultThemeId": "light",
  "systemThemeIds": { "light": "light", "dark": "dark" },
  "themes": [
    { "id": "light", "displayName": "Light", "colors": { "bg-layer-0": "#FCFCFC" }, "colorScheme": "light" },
    { "id": "dark", "displayName": "Dark", "colors": { "bg-layer-0": "#090D13" }, "colorScheme": "dark" },
    {
      "id": "acme-night",
      "displayName": "Acme Night",
      "colors": { "bg-layer-0": "#0C101D" },
      "colorScheme": "dark",
      "branding": { "logoAssetId": "acme-logo-3f9a1c2b7d4e5f60" },
      "celebrationPacks": { "new-year": { "packId": "acme-new-year", "version": "1.0.0" } }
    }
  ],
  "images": { "chat-logo-light": "chat-logo-light.svg", "chat-logo-dark": "chat-logo-dark.svg", "chat-favicon": "chat-favicon.png" },
  "assets": {
    "acme-logo-3f9a1c2b7d4e5f60": {
      "path": "brands/acme/1.0.0/logo.3f9a1c2b7d4e5f60.svg",
      "mediaType": "image/svg+xml",
      "bytes": 6287,
      "sha256": "3f9a1c2b7d4e5f60a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718"
    }
  }
}
```

Hashes shortened to `…(64 hex)` in these examples are full lowercase SHA-256 values in practice. Machine-checkable copies with full, internally consistent hashes are in `openspec/changes/archive/2026-10-01-define-celebration-pack-contracts-and-baseline/examples/fixtures/` and are checked by `examples/check-contract-examples.mjs` in the same directory. The `acme-night` binding to `acme-new-year@1.0.0` deliberately points to a pack the celebration index does not list, to show a reference that is dropped.

#### Scenario: A legacy catalog
- **WHEN** `config.json` has only `themes` and `images`
- **THEN** it is valid, the normalized catalog contains no packs and no new metadata, and today's theme behavior is unchanged

#### Scenario: A legacy reader meets an extended catalog
- **WHEN** a reader that knows only `themes`/`images` loads an extended `config.json`
- **THEN** its existing fields resolve exactly as before, and the reader can ignore every new field

#### Scenario: A theme brands every image
- **WHEN** `acme-night` declares `branding` with `logoAssetId`, `faviconAssetId` and `welcomeIconAssetId`, all registered in `assets`
- **THEN** the header logo, the favicon and the welcome icon of `acme-night` load from `GET /api/v1/themes/assets/{assetId}`, and other themes keep the global `images`

### Requirement: Normalized BFF DTOs

**[Contract]** C2 SHALL be canonical camelCase and SHALL be produced from validated C1 only. S2 (#9221) delivers the following public, unauthenticated endpoints in the `apps/chat-api/src/celebrations` domain, separate from themes. Each is marked `@Public()` like today's `ThemeController` (`apps/chat-api/src/themes/theme.controller.ts`), carries no privileged data, and accepts no body. The full behavior is in `celebrations-delivery-api`.

| Method and path | Request | 200 response | operationId / SDK method | Client call |
| --- | --- | --- | --- | --- |
| `GET /api/v1/celebrations` | none | `CelebrationCatalogDto` | `getCelebrationCatalog` | normal |
| `GET /api/v1/celebrations/packs/{packId}/{version}` | path params validated by `GetCelebrationPackDto` (`@Matches` allowlists from "Stable identifiers") | `CelebrationPackDto` | `getCelebrationPack` | normal |
| `GET /api/v1/celebrations/assets/{assetId}` | path param validated by `GetCelebrationAssetDto` | the asset bytes with the registered `Content-Type` | `getCelebrationAsset` | `getCelebrationAssetRaw` (Raw), because the body is not JSON-typed |

Errors:

- `400`: invalid ID format.
- `404`: unknown or unpublished pack, version or asset.
- `502`: invalid upstream status, schema, size, MIME type or hash.
- `503`: upstream timeout or unavailable.

The BFF declares no `429`, because `apps/chat-api` has no request rate limiter. Abuse is bounded by ID allowlists, registry membership checked before any upstream request, single-flight misses and immutable caching. Request rate limits belong to the ingress in front of the BFF.

Example `GET /api/v1/celebrations/packs/new-year-default/1.0.0` 200 response:

```json
{
  "packId": "new-year-default",
  "version": "1.0.0",
  "eventId": "new-year",
  "catalogRevision": "2026-11-15.1",
  "requiredCapabilities": ["lottie-light-svg-v1", "viewport-stage-v1", "static-poster-v1"],
  "assets": [
    { "assetId": "new-year-default-snowman-delivery-desktop-5b0c7e19a2d4f836", "mediaType": "application/json", "bytes": 182344, "sha256": "5b0c7e19a2d4f836…" }
  ],
  "labels": {},
  "scenes": [
    {
      "id": "snowman-delivery",
      "labelId": "snowmanDeliveryToastMessage",
      "renderer": "lottie-light-svg-v1",
      "requiredCapabilities": ["lottie-light-svg-v1", "viewport-stage-v1", "static-poster-v1"],
      "placement": { "template": "viewport-stage-v1", "fit": "contain", "align": "bottom" },
      "direction": "mirror",
      "timing": { "playbackDurationMs": 12000, "loadTimeoutMs": 2000, "readyTimeoutMs": 250, "maxLifetimeMs": 15000 },
      "posterAssetId": "new-year-default-snowman-delivery-poster-8e2d4a6c0f1b3957",
      "posterDurationMs": 4000,
      "variants": [{ "when": { "layout": "desktop" }, "animationAssetId": "new-year-default-snowman-delivery-desktop-5b0c7e19a2d4f836" }]
    }
  ]
}
```

C2 SHALL NOT contain upstream paths or URLs. The C1 asset `file`/`path` fields SHALL NOT appear in C2.

Example error: `GET /api/v1/celebrations/packs/../1.0.0` returns `400` with `{ "statusCode": 400, "message": ["packId must be a lowercase kebab-case identifier"], "error": "Bad Request" }`.

The theme catalog endpoint `GET /api/v1/themes` (`ThemeCatalogDto`, `getThemeCatalog`) is delivered by S5 (#9224) part 1 in the `apps/chat-api/src/themes` domain, which also migrates `ThemeContext`. Its endpoint shape, errors, cache and malformed-entry handling are owned by `themes-catalog-api`. Its legacy normalization (C1 → C2) stays part of this contract, SHALL be explicit, and SHALL be covered by contract tests:

| C1 field | C2 field | Rule |
| --- | --- | --- |
| `images.chat-logo-light` / `chat-logo-dark` / `chat-favicon` | `images.chatLogoLight` / `chatLogoDark` / `chatFavicon` | Rename; the value (file name usable with `/api/themes/icon`) is unchanged |
| `images.default-addon` / `default-model` / `favicon` | `images.defaultAddon` / `defaultModel` / `favicon` | Rename; still unused by the app |
| `themes[].app-logo` | `themes[].appLogo` | Rename; optional (the inspected catalog omits it); still unused by the app |
| `themes[].colors` keys | unchanged | Token names are CSS custom-property names, not JSON field names, so they are not camel-cased |
| `themes[].topicColors`, `authColors`, `images.admin-*` | dropped from C2 | Not read by Chat; they stay available through legacy `/api/themes` |
| `images.model-garden-logo-light` / `model-garden-logo-dark` / `model-garden-favicon` | dropped from C2 | Model Garden keys served from the same themes host; not read by Chat; they stay available through legacy `/api/themes` |
| any other `images` key | dropped from C2 | `images` is an allowlist. A key Chat starts reading needs a row in this table and a regenerated DTO first |
| `schemaVersion`, `revision`, `defaultThemeId`, `systemThemeIds` | same name | Validated (S5 part 2); an invalid value or reference is dropped; an unsupported `schemaVersion` drops every S5 field |
| `themes[].colorScheme`, `branding`, `celebrationPacks` | same name | Validated (S5 part 2); invalid entries dropped; a binding is shape-checked only, the app checks it against the index |
| `assets[*]` | `assets[*]` with `mediaType`, `bytes`, `sha256` | The bytes are served by `GET /api/v1/themes/assets/{assetId}` (`getThemeAsset`) after a size, hash and media-type check |
| any other new C1 camelCase field | dropped | Passes through only once `ThemeCatalogDto` declares and the BFF validates it |
| `assets[*].path`, manifest `assets[*].file` | dropped | The server resolves them; they are never exposed |

Cache (S2):

- BFF keys `celebrations:v1:index`, `celebrations:v1:manifest:<packId>:<version>` and `celebrations:v1:asset:<assetId>`.
- The index has a TTL of 60 s.
- Manifests and assets are immutable. They are held in a byte-bounded store separate from the shared 100-entry application cache (`apps/chat-api/src/app/cache.config.ts`), so large assets cannot evict unrelated entries.
- HTTP headers: index `public, max-age=60, must-revalidate` with `ETag`; manifest and asset `public, max-age=31536000, immutable`.
- Invalidation: a new index `revision` or TTL expiry for the index. Immutable resources never change in place; a new version or hash gets a new key.
- The browser HTTP cache handles revalidation. App wrappers SHALL NOT send `If-None-Match` through the generated client, which rejects a bare `304`.

#### Scenario: Kebab-case legacy logo normalized (S5)
- **WHEN** C1 `images` contains `"chat-logo-dark": "chat-logo-dark.svg"`
- **THEN** `ThemeCatalogDto.images.chatLogoDark` equals `"chat-logo-dark.svg"`, and the generated `ThemeCatalogDto` type and the wire JSON agree

#### Scenario: Traversal attempt
- **WHEN** a client requests `GET /api/v1/celebrations/assets/..%2Findex.json`
- **THEN** the BFF responds 400 and makes no upstream request

#### Scenario: Another application's images (S5)
- **WHEN** C1 `images` contains `model-garden-logo-dark`
- **THEN** `ThemeCatalogDto.images` has no Model Garden field, and legacy `GET /api/themes` still returns the key unchanged

#### Scenario: New C1 metadata before its DTO exists (S5 part 1)
- **WHEN** C1 contains a camelCase field that `ThemeCatalogDto` does not declare, such as a theme's `fontFamily`
- **THEN** `GET /api/v1/themes` omits it, and the remaining catalog is served unchanged

#### Scenario: New C1 metadata is validated (S5 part 2)
- **WHEN** C1 contains `defaultThemeId: "acme-night"` and `acme-night` with `colorScheme: "dark"`, and `acme-night` is served
- **THEN** `GET /api/v1/themes` carries both unchanged

#### Scenario: Asset paths never reach C2 (S5 part 2)
- **WHEN** C1 `assets` registers `acme-logo-3f9a1c2b7d4e5f60` with a `path`
- **THEN** `ThemeCatalogDto.assets` carries the entry without `path`, and the bytes are only reachable as `GET /api/v1/themes/assets/acme-logo-3f9a1c2b7d4e5f60`
