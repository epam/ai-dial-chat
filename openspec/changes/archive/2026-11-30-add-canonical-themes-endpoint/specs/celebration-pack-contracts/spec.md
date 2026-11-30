# Spec Delta

## MODIFIED Requirements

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
| new C1 camelCase fields | same name | Pass through only once `ThemeCatalogDto` declares and the BFF validates them (S5 part 2); until then dropped from C2 |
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
- **WHEN** C1 contains `defaultThemeId` and a theme with `colorScheme`, and `ThemeCatalogDto` does not yet declare them
- **THEN** `GET /api/v1/themes` omits both, and the remaining catalog is served unchanged
