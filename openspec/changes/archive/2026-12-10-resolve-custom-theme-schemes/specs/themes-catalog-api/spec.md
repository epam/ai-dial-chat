## MODIFIED Requirements

### Requirement: Catalog response DTO shape

`ThemeCatalogDto` SHALL contain `themes` (an array of `ThemeCatalogThemeDto`) and `images` (a `ThemeCatalogImagesDto`), and MAY contain the optional catalog metadata `schemaVersion` (integer), `revision` (string), `defaultThemeId` (string), `systemThemeIds` (`ThemeCatalogSystemThemeIdsDto` with required `light` and `dark`) and `assets` (a map from asset ID to `ThemeCatalogAssetDto` with `mediaType`, `bytes` and `sha256`). `ThemeCatalogThemeDto` SHALL require `id`, `displayName` and `colors` (a string-to-string map), and SHALL allow an optional `appLogo`, `colorScheme` (string enum `ThemeColorScheme`: `light` | `dark`), `branding` (`ThemeCatalogBrandingDto` with optional `logoAssetId`, `faviconAssetId` and `welcomeIconAssetId`) and `celebrationPacks` (a map from event ID to `ThemeCatalogPackRefDto` with `packId` and `version`). Every `ThemeCatalogImagesDto` field SHALL be optional. These DTOs SHALL be Swagger-annotated classes, so later fields can be added as optional properties. An optional field the upstream document does not supply, or that fails validation, SHALL be absent from the response rather than `null`.

#### Scenario: Generated types match the wire
- **WHEN** a response is compared with the generated `ThemeCatalogDto` type
- **THEN** every wire field name equals a generated field name, and no generated field is kebab-case

#### Scenario: A theme without app-logo
- **WHEN** an upstream theme has no `app-logo`
- **THEN** its `ThemeCatalogThemeDto` has no `appLogo` property, and the response is still `200`

#### Scenario: A legacy catalog has no metadata fields
- **WHEN** upstream has only `themes` and `images`
- **THEN** the response has no `schemaVersion`, `revision`, `defaultThemeId`, `systemThemeIds` or `assets`, no theme has `colorScheme`, `branding` or `celebrationPacks`, and `themes` and `images` equal what the endpoint returned for the same document before this change

#### Scenario: Example response for an extended catalog
- **WHEN** upstream is `{ "schemaVersion": 1, "revision": "2026-12-10.1", "defaultThemeId": "light", "systemThemeIds": { "light": "light", "dark": "acme-night" }, "themes": [ { "id": "light", "displayName": "Light", "colors": { "bg-layer-0": "#FCFCFC" }, "colorScheme": "light" }, { "id": "acme-night", "displayName": "Acme Night", "colors": { "bg-layer-0": "#0C101D" }, "colorScheme": "dark", "branding": { "logoAssetId": "acme-logo-3f9a1c2b7d4e5f60" }, "celebrationPacks": { "new-year": { "packId": "new-year-default", "version": "1.5.1" } } } ], "images": { "chat-logo-light": "chat-logo-light.svg" }, "assets": { "acme-logo-3f9a1c2b7d4e5f60": { "path": "brands/acme/1.0.0/logo.3f9a1c2b7d4e5f60.svg", "mediaType": "image/svg+xml", "bytes": 6287, "sha256": "3f9a1c2b7d4e5f60…(64 hex)" } } }`
- **THEN** the body is `{ "schemaVersion": 1, "revision": "2026-12-10.1", "defaultThemeId": "light", "systemThemeIds": { "light": "light", "dark": "acme-night" }, "themes": [ { "id": "light", "displayName": "Light", "colors": { "bg-layer-0": "#FCFCFC" }, "colorScheme": "light" }, { "id": "acme-night", "displayName": "Acme Night", "colors": { "bg-layer-0": "#0C101D" }, "colorScheme": "dark", "branding": { "logoAssetId": "acme-logo-3f9a1c2b7d4e5f60" }, "celebrationPacks": { "new-year": { "packId": "new-year-default", "version": "1.5.1" } } } ], "images": { "chatLogoLight": "chat-logo-light.svg" }, "assets": { "acme-logo-3f9a1c2b7d4e5f60": { "mediaType": "image/svg+xml", "bytes": 6287, "sha256": "3f9a1c2b7d4e5f60…(64 hex)" } } }`, with no `path` anywhere

### Requirement: Theme fields are normalized by an allowlist

For each upstream theme the catalog SHALL emit only `id`, `displayName`, `colors`, `colorScheme`, `branding` and `celebrationPacks` under the same names, plus `app-logo` renamed to `appLogo`. `colors` keys SHALL keep their spelling, because they are CSS custom-property names. Values that pass validation SHALL be copied unchanged, and the order of upstream themes SHALL be kept.

#### Scenario: Color token names stay kebab-case
- **WHEN** an upstream theme has `colors: { "bg-layer-0": "#FCFCFC" }`
- **THEN** the response's theme has `colors: { "bg-layer-0": "#FCFCFC" }`

#### Scenario: app-logo renamed
- **WHEN** an upstream theme has `"app-logo": "logo.svg"`
- **THEN** the response's theme has `appLogo: "logo.svg"` and no `app-logo` key

#### Scenario: Theme order kept
- **WHEN** upstream lists the themes `dark`, `light` and `acme-night` in that order
- **THEN** the response lists them in the same order

#### Scenario: colorScheme passes through
- **WHEN** an upstream theme `acme-night` has `"colorScheme": "dark"`
- **THEN** the response's `acme-night` has `colorScheme: "dark"`

### Requirement: Theme and top-level fields outside the allowlist are dropped

The catalog SHALL drop every theme field outside the allowlist (including `topicColors` and `authColors`) and every top-level field other than `themes`, `images`, `schemaVersion`, `revision`, `defaultThemeId`, `systemThemeIds` and `assets`. Legacy `GET /api/themes` SHALL keep returning every upstream field.

#### Scenario: Other-application theme fields
- **WHEN** an upstream theme has `topicColors` and `authColors`
- **THEN** neither appears in the response

#### Scenario: Extended catalog fields are not yet exposed
- **WHEN** upstream contains a top-level `brandPortal` object and a theme with `fontFamily`, neither of which the DTO declares
- **THEN** neither appears in the response, the rest of the catalog is served, and legacy `GET /api/themes` still returns both

### Requirement: Malformed values are dropped

The catalog SHALL drop any `colors` entry whose value is not a string, is longer than 128 characters, or contains a character outside letters, digits, space, `#`, `,`, `.`, `%`, `(`, `)`, `/`, `+` and `-`, or contains `url(`; it SHALL use `{}` when `colors` is not an object. It SHALL drop any `appLogo` or `images` value that is not a non-empty string, and SHALL use `{}` when `images` is missing or is not an object. The rest of the catalog SHALL be served with `200`.

#### Scenario: Non-string color value
- **WHEN** a theme has `colors: { "bg-layer-0": "#FFF", "text-primary": 12 }`
- **THEN** the response's theme has `colors: { "bg-layer-0": "#FFF" }`

#### Scenario: Color value that could break out of a declaration
- **WHEN** a theme has `colors: { "bg-layer-0": "#000; background: url(https://x.example/a.png)", "text-primary": "rgba(22, 27, 45, 0.8)" }`
- **THEN** the response's theme has `colors: { "text-primary": "rgba(22, 27, 45, 0.8)" }`, and a warning names `themes[0].colors` without the value

#### Scenario: Modern colour syntax is kept
- **WHEN** a theme has `colors: { "bg-accent": "color-mix(in oklch, #2D6CDF 80%, white)" }`
- **THEN** the value is served unchanged; whether a browser supports it is decided in the app

#### Scenario: images missing
- **WHEN** upstream has no `images` field
- **THEN** the response is `200` with `images: {}`

#### Scenario: Non-string image value
- **WHEN** upstream `images` has `"chat-favicon": 42`
- **THEN** the response's `images` has no `chatFavicon`

## ADDED Requirements

### Requirement: Catalog schema version and revision are validated

The catalog SHALL emit `schemaVersion` only when it is the integer `1`, and `revision` only when it is 1 to 64 characters of `[A-Za-z0-9._-]`. When upstream declares any other `schemaVersion`, the catalog SHALL omit every metadata and per-theme field this change adds, SHALL serve `themes` and `images` as for a legacy catalog, and SHALL log a warning.

#### Scenario: Supported version
- **WHEN** upstream has `"schemaVersion": 1, "revision": "2026-12-10.1"`
- **THEN** the response has `schemaVersion: 1` and `revision: "2026-12-10.1"`

#### Scenario: Unsupported version
- **WHEN** upstream has `"schemaVersion": 2` and a theme with `"colorScheme": "dark"`
- **THEN** the response has no `schemaVersion`, no theme has `colorScheme`, and `themes` and `images` are served as for a legacy catalog

#### Scenario: Invalid revision
- **WHEN** upstream has `"revision": "a/b"`
- **THEN** the response has no `revision`, and the rest is served

### Requirement: Default and system theme references name served themes

The catalog SHALL emit `defaultThemeId` only when it equals the `id` of a theme in the normalized `themes`. It SHALL emit `systemThemeIds` only when both `light` and `dark` name normalized themes, the two differ, and neither theme declares a `colorScheme` contradicting its slot. Otherwise the field SHALL be omitted with a warning, and the rest of the catalog served.

#### Scenario: Default names a dropped theme
- **WHEN** `defaultThemeId` is `"acme-night"` and the only `acme-night` theme was dropped for a missing `displayName`
- **THEN** the response has no `defaultThemeId`

#### Scenario: Custom system pair
- **WHEN** `systemThemeIds` is `{ "light": "acme-day", "dark": "acme-night" }` and both themes are served
- **THEN** the response carries `systemThemeIds` unchanged

#### Scenario: Half-valid system pair
- **WHEN** `systemThemeIds` is `{ "light": "light", "dark": "missing" }`
- **THEN** the response has no `systemThemeIds`

#### Scenario: Slot contradicts the scheme
- **WHEN** `systemThemeIds.dark` is `"acme-day"` and `acme-day` declares `"colorScheme": "light"`
- **THEN** the response has no `systemThemeIds`

### Requirement: Invalid colour scheme values are dropped

A theme's `colorScheme` SHALL be emitted only when it is `light` or `dark`. Any other value SHALL be dropped with a warning, and the theme served without it.

#### Scenario: Unknown scheme
- **WHEN** a theme has `"colorScheme": "dim"`
- **THEN** the theme is served without `colorScheme`

### Requirement: Branding asset registry is validated and has no paths

The catalog SHALL emit an `assets` entry only when its key matches `^[a-z0-9][a-z0-9-]{0,95}$` and ends with the first 16 characters of its `sha256`, `mediaType` is `image/svg+xml` or `image/png`, `bytes` is an integer from 1 to 102400, `sha256` is 64 lowercase hex characters, and `path` is a relative path of `[A-Za-z0-9._-]` segments, at most 256 characters, with no `.` or `..` segment. The emitted entry SHALL NOT contain `path`.

#### Scenario: Valid asset
- **WHEN** upstream registers `acme-logo-3f9a1c2b7d4e5f60` with a matching hash, `image/svg+xml`, 6287 bytes and path `brands/acme/1.0.0/logo.3f9a1c2b7d4e5f60.svg`
- **THEN** `assets["acme-logo-3f9a1c2b7d4e5f60"]` is `{ "mediaType": "image/svg+xml", "bytes": 6287, "sha256": "<64 hex>" }`

#### Scenario: Traversal in a path
- **WHEN** an asset declares `"path": "../config.json"`
- **THEN** the asset is dropped and no branding can reference it

#### Scenario: Unsupported media type
- **WHEN** an asset declares `"mediaType": "text/html"`
- **THEN** the asset is dropped

#### Scenario: ID does not end with its hash
- **WHEN** an asset key is `acme-logo` with a valid `sha256`
- **THEN** the asset is dropped

### Requirement: Branding references name registered assets

A theme's `branding` SHALL keep `logoAssetId`, `faviconAssetId` and `welcomeIconAssetId` only when each names an emitted `assets` entry. A theme whose branding keeps no reference SHALL be served without `branding`. Unknown `branding` keys SHALL be dropped.

#### Scenario: Unknown asset
- **WHEN** `branding` is `{ "logoAssetId": "missing-0000000000000000" }`
- **THEN** the theme is served without `branding`

#### Scenario: One of two references valid
- **WHEN** `branding` has a registered `logoAssetId` and an unregistered `faviconAssetId`
- **THEN** the theme's `branding` has only `logoAssetId`

### Requirement: Celebration pack bindings are shape-checked

A theme's `celebrationPacks` SHALL keep an entry only when its key and `packId` match `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$` and are at most 64 characters, and `version` is strict `MAJOR.MINOR.PATCH`. At most 16 entries SHALL be kept. Whether the pack is published is not checked here; the app checks it against `GET /api/v1/celebrations`.

#### Scenario: Malformed version
- **WHEN** a binding is `{ "new-year": { "packId": "new-year-default", "version": "1.5" } }`
- **THEN** the theme is served without that binding

#### Scenario: Binding to an unpublished pack
- **WHEN** a binding names `acme-new-year@1.0.0`, which the celebration index does not list
- **THEN** the catalog still serves the binding

### Requirement: Branding asset endpoint

`GET /api/v1/themes/assets/{assetId}` SHALL be public, URI-versioned and read no session. It SHALL respond `400` for an ID that fails the asset-ID pattern and `404` for an ID the current catalog does not register, without requesting the asset upstream. For a registered ID it SHALL read the declared path under the themes host, stop at the declared size, and respond `200` with the bytes only when size, SHA-256 and media type match.

#### Scenario: Registered SVG logo
- **WHEN** a client requests a registered `image/svg+xml` asset whose bytes match
- **THEN** the response is `200` with `Content-Type: image/svg+xml`, `Cache-Control: public, max-age=31536000, immutable`, `X-Content-Type-Options: nosniff` and the shared SVG policy `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` that legacy `GET /api/themes/icon` also sends

#### Scenario: Unregistered ID
- **WHEN** a client requests `GET /api/v1/themes/assets/unknown-0123456789abcdef`
- **THEN** the response is `404` with `{ "statusCode": 404, "message": "Theme asset not found", "error": "Not Found" }`, and no asset request reaches the themes host

#### Scenario: Traversal attempt
- **WHEN** a client requests `GET /api/v1/themes/assets/..%2Fconfig.json`
- **THEN** the response is `400` and no upstream request is made

#### Scenario: Hash mismatch
- **WHEN** the themes host serves bytes whose SHA-256 differs from the registered one
- **THEN** the response is `502`, and the bytes are neither served nor cached

#### Scenario: Oversized body
- **WHEN** the themes host serves more bytes than the asset declares
- **THEN** reading stops at the declared size plus one byte and the response is `502`

#### Scenario: Themes host unavailable
- **WHEN** the asset request times out after `THEMES_SERVICE_TIMEOUT_MS`
- **THEN** the response is `503`

### Requirement: Branding asset operation and cache

The OpenAPI operation SHALL have operationId `getThemeAsset` under the `themes` tag, path parameter `assetId` validated by `GetThemeAssetDto`, and declare `200` (binary), `400`, `404`, `502` and `503`. App code SHALL load assets only through a URL built by `getThemeAssetUrl` in `apps/chat/src/server-api/themes.api.ts`. Verified bytes SHALL be cached under `themes:asset:<assetId>` for the application cache TTL; an asset ID never changes content.

#### Scenario: Generated method
- **WHEN** the client is regenerated
- **THEN** `ThemesApi.getThemeAssetRaw` exists, and no app module other than `themes.api.ts` builds a `/api/v1/themes/assets/` URL

#### Scenario: Second request within the TTL
- **WHEN** the same asset is requested twice within the application cache TTL
- **THEN** the themes host receives one asset request
