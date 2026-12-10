# Spec: themes-catalog-api

## Purpose

The canonical, versioned theme catalog: `GET /api/v1/themes` normalizes the themes host's legacy kebab-case `config.json` into a typed camelCase catalog (C2 of `celebration-pack-contracts`). The chat app consumes it only through an app-owned `server-api` wrapper.

---

## Requirements

### Requirement: Canonical theme catalog endpoint

`apps/chat-api` SHALL serve `GET /api/v1/themes` from the `apps/chat-api/src/themes` domain. The endpoint is public (`@Public()`) and URI-versioned, accepts no body, path or query parameters, and reads no session. It SHALL respond `200` with a `ThemeCatalogDto` JSON body and `Cache-Control: public, max-age=300`.

#### Scenario: Catalog served without a session
- **WHEN** a client without a session cookie sends `GET /api/v1/themes` with no body, and the themes host serves a valid `config.json`
- **THEN** the response is `200` with a `ThemeCatalogDto` body and `Cache-Control: public, max-age=300`

#### Scenario: Example response for the inspected legacy catalog
- **WHEN** upstream serves themes `light` and `dark`, where `dark` has `"app-logo": "logo-dark.svg"`, and the images `chat-logo-light.svg`, `chat-logo-dark.svg`, `chat-favicon.png`, `default-addon.svg`, `default-model.svg` and `favicon.png` under their kebab-case keys
- **THEN** the body is `{ "themes": [ { "id": "light", "displayName": "Light", "colors": { "bg-layer-0": "#FCFCFC" } }, { "id": "dark", "displayName": "Dark", "colors": { "bg-layer-0": "#090D13" }, "appLogo": "logo-dark.svg" } ], "images": { "chatLogoLight": "chat-logo-light.svg", "chatLogoDark": "chat-logo-dark.svg", "chatFavicon": "chat-favicon.png", "defaultAddon": "default-addon.svg", "defaultModel": "default-model.svg", "favicon": "favicon.png" } }`

#### Scenario: Unversioned path is the legacy endpoint
- **WHEN** a client calls `GET /api/themes`
- **THEN** the legacy handler serves it with the upstream document unchanged, not the canonical catalog

#### Scenario: Unknown query parameter
- **WHEN** a client calls `GET /api/v1/themes?foo=bar`
- **THEN** the response is the same `200` catalog, because the endpoint binds no query DTO

### Requirement: Generated client operation

The OpenAPI operation for `GET /api/v1/themes` SHALL have operationId `getThemeCatalog` under the `themes` tag. No request DTO is needed. The response DTO is `ThemeCatalogDto`. The regenerated `libs/chat-api-client` SHALL expose it as `ThemesApi.getThemeCatalog`, and frontend callers SHALL use that normal method, not `getThemeCatalogRaw`. Swagger SHALL declare `200` (typed), `404`, `502` and `503`.

#### Scenario: Generated method is typed
- **WHEN** the client is regenerated with the repository OpenAPI scripts
- **THEN** `ThemesApi.getThemeCatalog` resolves to `ThemeCatalogDto`, and the generated models contain no `any`

#### Scenario: Swagger declares every status
- **WHEN** the OpenAPI document is generated
- **THEN** the operation `getThemeCatalog` declares `200` with schema `ThemeCatalogDto`, plus `404`, `502` and `503`

### Requirement: Catalog response DTO shape

`ThemeCatalogDto` SHALL contain `themes` (an array of `ThemeCatalogThemeDto`) and `images` (a `ThemeCatalogImagesDto`). `ThemeCatalogThemeDto` SHALL require `id`, `displayName` and `colors` (a string-to-string map), and SHALL allow an optional `appLogo`. Every `ThemeCatalogImagesDto` field SHALL be optional. These DTOs SHALL be Swagger-annotated classes, so later fields can be added as optional properties.

#### Scenario: Generated types match the wire
- **WHEN** a response is compared with the generated `ThemeCatalogDto` type
- **THEN** every wire field name equals a generated field name, and no generated field is kebab-case

#### Scenario: A theme without app-logo
- **WHEN** an upstream theme has no `app-logo`
- **THEN** its `ThemeCatalogThemeDto` has no `appLogo` property, and the response is still `200`

### Requirement: Theme fields are normalized by an allowlist

For each upstream theme the catalog SHALL emit only `id`, `displayName` and `colors` under the same names, plus `app-logo` renamed to `appLogo`. `colors` keys SHALL keep their spelling, because they are CSS custom-property names. Values SHALL be copied unchanged, and the order of upstream themes SHALL be kept.

#### Scenario: Color token names stay kebab-case
- **WHEN** an upstream theme has `colors: { "bg-layer-0": "#FCFCFC" }`
- **THEN** the response's theme has `colors: { "bg-layer-0": "#FCFCFC" }`

#### Scenario: app-logo renamed
- **WHEN** an upstream theme has `"app-logo": "logo.svg"`
- **THEN** the response's theme has `appLogo: "logo.svg"` and no `app-logo` key

#### Scenario: Theme order kept
- **WHEN** upstream lists the themes `dark`, `light` and `acme-night` in that order
- **THEN** the response lists them in the same order

### Requirement: Image keys are normalized by an allowlist

The catalog SHALL rename the upstream `images` keys `chat-logo-light`, `chat-logo-dark`, `chat-favicon`, `chat-welcome-icon`, `default-addon` and `default-model` to `chatLogoLight`, `chatLogoDark`, `chatFavicon`, `chatWelcomeIcon`, `defaultAddon` and `defaultModel`, and SHALL keep `favicon` as `favicon`. Values SHALL be copied unchanged; each one is a file name usable with `GET /api/themes/icon`.

#### Scenario: Kebab-case logo normalized
- **WHEN** upstream `images` contains `"chat-logo-dark": "chat-logo-dark.svg"`
- **THEN** the response's `images.chatLogoDark` equals `"chat-logo-dark.svg"`, and the response has no `chat-logo-dark` key

#### Scenario: Every image row renamed
- **WHEN** upstream `images` contains all seven allowlisted keys
- **THEN** the response's `images` contains exactly `chatLogoLight`, `chatLogoDark`, `chatFavicon`, `chatWelcomeIcon`, `defaultAddon`, `defaultModel` and `favicon`, each with its upstream value

### Requirement: Other applications' image keys are dropped

The catalog SHALL drop every upstream `images` key outside the allowlist. That includes `model-garden-logo-light`, `model-garden-logo-dark`, `model-garden-favicon` and every `admin-*` key. Legacy `GET /api/themes` SHALL keep returning these keys.

#### Scenario: Model Garden images
- **WHEN** upstream `images` contains `model-garden-logo-light`, `model-garden-logo-dark` and `model-garden-favicon`
- **THEN** the response's `images` has none of them, and legacy `GET /api/themes` returns all three unchanged for the same upstream document

#### Scenario: Admin images
- **WHEN** upstream `images` contains `admin-logo`
- **THEN** the response's `images` has no `admin-logo` key

### Requirement: Theme and top-level fields outside the allowlist are dropped

The catalog SHALL drop every theme field outside the allowlist (including `topicColors` and `authColors`) and every top-level field other than `themes` and `images`. This also applies to new C1 fields such as `schemaVersion`, `defaultThemeId`, `assets`, `colorScheme`, `branding` and `celebrationPacks`, until a later change declares and validates them. Legacy `GET /api/themes` SHALL keep returning them.

#### Scenario: Other-application theme fields
- **WHEN** an upstream theme has `topicColors` and `authColors`
- **THEN** neither appears in the response

#### Scenario: Extended catalog fields are not yet exposed
- **WHEN** upstream contains `schemaVersion`, `defaultThemeId` and a theme with `colorScheme: "dark"` and `branding`
- **THEN** none of these fields appears in the response, and the rest of the catalog is served as it would be for a legacy catalog

### Requirement: Malformed themes are dropped

The catalog SHALL drop any theme whose `id` or `displayName` is not a non-empty string. It SHALL also drop any theme whose `id` repeats an earlier theme's `id`. The remaining themes SHALL be served with `200`. The BFF SHALL log a warning that names each dropped theme by position or id, without logging upstream values.

#### Scenario: One broken theme
- **WHEN** upstream `themes` is `[{ "id": "light", "displayName": "Light", "colors": {} }, { "displayName": "No id" }]`
- **THEN** the response is `200` with only the `light` theme, and a warning is logged

#### Scenario: Duplicate theme id
- **WHEN** upstream lists two themes with `id: "dark"`
- **THEN** the response contains only the first, which matches how the client resolved duplicates before (`Array.prototype.find`)

#### Scenario: Empty theme list
- **WHEN** upstream `themes` is `[]`
- **THEN** the response is `200` with `themes: []`

### Requirement: Malformed values are dropped

The catalog SHALL drop any `colors` entry whose value is not a string, and SHALL use `{}` when `colors` is not an object. It SHALL drop any `appLogo` or `images` value that is not a non-empty string, and SHALL use `{}` when `images` is missing or is not an object. The rest of the catalog SHALL be served with `200`.

#### Scenario: Non-string color value
- **WHEN** a theme has `colors: { "bg-layer-0": "#FFF", "text-primary": 12 }`
- **THEN** the response's theme has `colors: { "bg-layer-0": "#FFF" }`

#### Scenario: images missing
- **WHEN** upstream has no `images` field
- **THEN** the response is `200` with `images: {}`

#### Scenario: Non-string image value
- **WHEN** upstream `images` has `"chat-favicon": 42`
- **THEN** the response's `images` has no `chatFavicon`

### Requirement: Upstream failures map as in the legacy endpoint

The endpoint SHALL map upstream failures exactly as legacy `GET /api/themes` does. An upstream `404` produces `404`. Any other non-OK status produces `502`. A timeout (`THEMES_SERVICE_TIMEOUT_MS`), an unreachable host or an unparseable body produces `503`. Error bodies SHALL use the standard Nest shape and SHALL NOT contain the upstream URL. No stale catalog SHALL be served.

#### Scenario: Themes host times out
- **WHEN** the themes host does not answer within `THEMES_SERVICE_TIMEOUT_MS`
- **THEN** `GET /api/v1/themes` responds `503` with `{ "statusCode": 503, "message": "Theme service request timed out", "error": "Service Unavailable" }`, and `GET /api/themes` responds with the same status

#### Scenario: Themes host unreachable
- **WHEN** the connection to the themes host is refused
- **THEN** `GET /api/v1/themes` responds `503` with the message `"Theme service is currently unavailable"`

#### Scenario: Upstream 404
- **WHEN** `<THEMES_CONFIG_URL>/config.json` returns `404`
- **THEN** `GET /api/v1/themes` responds `404` with `{ "statusCode": 404, "message": "Theme configuration not found", "error": "Not Found" }`

#### Scenario: Upstream 500
- **WHEN** the themes host returns `500`
- **THEN** `GET /api/v1/themes` responds `502`

### Requirement: Structurally invalid catalogs are rejected

The endpoint SHALL respond `502` when the upstream document is not a JSON object, or when its `themes` field is not an array. The legacy endpoint keeps passing such a document through unchanged.

#### Scenario: themes is not an array
- **WHEN** upstream returns `{ "themes": {}, "images": {} }`
- **THEN** `GET /api/v1/themes` responds `502`, while legacy `GET /api/themes` still returns that document unchanged with `200`

#### Scenario: Root is an array
- **WHEN** upstream returns `[]`
- **THEN** `GET /api/v1/themes` responds `502`

### Requirement: Catalog shares the legacy upstream cache

Both endpoints SHALL share one cached upstream document under the key `themes:config`. It is held for the application cache TTL (5 minutes) and is invalidated only when that TTL expires or the service restarts. The normalized catalog SHALL NOT be cached under its own key, and normalization SHALL NOT mutate the cached document. There is no ETag and no `304`.

#### Scenario: One upstream fetch feeds both endpoints
- **WHEN** `GET /api/themes` and then `GET /api/v1/themes` are called within the TTL
- **THEN** the themes host receives exactly one `config.json` request

#### Scenario: Cached document is not mutated
- **WHEN** `GET /api/v1/themes` is served from a cached document and `GET /api/themes` is called afterwards
- **THEN** the legacy response still contains every kebab-case key and every key the catalog dropped from that document

#### Scenario: Upstream change after TTL
- **WHEN** the themes host publishes a new `config.json` and the 5-minute TTL expires
- **THEN** the next request to either endpoint fetches and serves the new document

### Requirement: App-owned catalog wrapper

`apps/chat/src/server-api/themes.api.ts` SHALL export `getThemeCatalog(signal?: AbortSignal): Promise<ThemeCatalogDto>`. It SHALL call `ThemesApi.getThemeCatalog` through the shared `themesApi` instance in `apps/chat/src/server-api/api-client.ts`, and SHALL reject on any non-2xx response. App code SHALL load the catalog only through this wrapper. No hand-authored lib receives the path or the client.

#### Scenario: Wrapper delegates to the generated method
- **WHEN** `getThemeCatalog(signal)` is called
- **THEN** it calls `themesApi.getThemeCatalog` with that signal, and resolves to the DTO unchanged

#### Scenario: Error surfaces to the caller
- **WHEN** the endpoint responds `503`
- **THEN** the promise the wrapper returns rejects
