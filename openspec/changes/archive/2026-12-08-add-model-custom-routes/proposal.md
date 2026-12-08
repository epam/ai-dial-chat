# Proposal

## Why

DIAL Core lets an administrator expose a model through extra paths. Examples are a global route such as `/openai/realtime` (a WebSocket to a realtime upstream) and an OpenRouter-style `/v1/chat/completions`. Nothing records which model such a route serves, so Chat's catalog Connect tab and Models Garden show only the built-in Chat Completions, Responses and Anthropic Messages endpoints. Administrators need a way to declare, per model, the additional paths a user can call, so both surfaces can show them.

Core's route configuration cannot be referenced for this. Routes are admin resources that hold upstream keys, users cannot list them, and their `paths` are regular expressions (`/v1/vector_store(/[^/]+)*$`), so no concrete URL can be derived from a route name.

## What Changes

- **Declaration (no Core code change).** Introduce `catalog_properties.customRoutes` on models: a list of `{ name, method, path, description?, requestExample? }`. `name` and `description` are `LocalizedText`. `method` is one of `GET`, `POST`, `PUT`, `PATCH`, `DELETE` or `WEBSOCKET`. `path` is relative to the DIAL Core external URL and may carry a query. `requestExample` is a JSON object. Core already stores and serves it: catalog-property validation is lenient, and the catalog meta-schema (`config/src/main/resources/catalog-schemas/schema.json` in ai-dial-core) allows arrays of objects. A recommended catalog-schema fragment is documented for administrators.
- **BFF projection.** Normalize `customRoutes` once in a dedicated `apps/chat-api/src/deployments/utils/` module, composed with `mapCatalogProperties` from `deployment-mapper.util.ts`, and expose it as `catalog_properties.customRoutes` on both model-catalog routes and as `modelDetails.catalogProperties.customRoutes` on deployment details. Only models carry it; applications and toolsets do not read it. Invalid entries, unknown fields, absolute or traversing paths and over-limit entries are dropped. `catalogProperties` is kept when custom routes are its only content.
- **Contract.** Add Swagger DTOs for a custom route and a model-only catalog-properties type, and regenerate `@epam/ai-dial-chat-api-client`. Operation IDs, paths, auth and caches are unchanged.
- **Chat Connect.** `libs/chat-hooks` maps the routes into model entity details. `useCatalogItemDetails` resolves their localized names with a new optional host-supplied `activeLocale`. `buildDeploymentConnectApi` gains an optional argument of resolved custom routes, appended after the built-in entries:
  - an HTTP route gets a cURL snippet with its method, the `Api-Key` placeholder and, when an example is given, a JSON body;
  - a `WEBSOCKET` route gets a `ws://`/`wss://` URL and no snippet.
  
  A model whose only connectable entries are custom routes still gets a Connect tab. `libs/catalog` is unchanged.
- **Docs.** Update `apps/chat-api/README.md` (contract and schema fragment), `libs/chat-hooks/README.md`, `libs/chat-api-client/README.md` where it lists model DTOs, and the model-catalog summary in `docs/architecture.md`.

## Alternatives considered

| Option                                                                      | Verdict                                                                                                                                                                                                                                                           |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reference a Core route by name (`customRoutes: ["openrouter"]`)             | Rejected. Users cannot read routes, `paths` are regexes with no concrete URL, and resolving them would need an admin-privileged BFF call that could leak upstream configuration.                                                                                  |
| Allow absolute URLs                                                         | Rejected. Every snippet sends the caller's DIAL key, so a catalog entry could direct users' keys to another host. Paths stay relative to the host-supplied Core base.                                                                                             |
| Add `routes` to Core's model config (Core change)                           | Rejected for now. It is a cross-team change that mixes routing with display. `catalog_properties` exists precisely for curated display metadata and needs no Core release.                                                                                        |
| Forward raw `catalog_properties`                                            | Rejected. It breaks the existing allowlist contract: the model catalog shows models the caller cannot use, and an administrator could paste a Core route (with `upstreams[].key`) into it.                                                                        |
| **Explicit Core-relative paths in curated `catalog_properties` (picked)**   | Additive, no Core change, and bounded disclosure: the BFF forwards only the five known fields after validation.                                                                                                                                                   |

## Non-goals

- Core changes: model-level routes, checking that a path matches a configured route, or reporting live availability. Connect reports declarations, not permission to invoke; Core remains the authority at request time.
- The Models Garden implementation. That is a companion change in `ai-dial-models-garden`, which consumes the same `catalog_properties.customRoutes` from `GET /api/v1/models/{id}` (raw Core passthrough) and `GET /api/v1/model-catalog` (this projection).
- Showing `description` in Chat's Connect tab. `EndpointOption` in `libs/catalog` has no description field, and this change leaves `libs/catalog` untouched. The BFF still forwards `description` for Models Garden.
- Python or JavaScript snippets for custom routes, and any WebSocket snippet.
- Custom routes on applications and toolsets. Applications already have Core routes, listed by name in Overview.
- Changing the `GET /api/v1/models` and `GET /api/v1/models/{modelName}` passthrough bodies.

## Acceptance criteria

- A model whose Core `catalog_properties.customRoutes` holds valid entries shows them in Chat's Connect tab, after any built-in endpoints, each with its resolved name and URL. An HTTP route has a cURL snippet using its method; a WebSocket route has a `ws(s)://` URL and no snippet.
- Both model-catalog routes and the model branch of deployment details expose the same normalized `customRoutes`. Applications and toolsets never carry it.
- An absolute URL, a protocol-relative path, a `..` segment, a fragment, whitespace, an unknown method, a missing name and any unknown field never reach a response. Limits on entry count and example size hold.
- A model with only custom routes and no other catalog property keeps `catalogProperties` and gets no empty Overview Specification section.
- Swagger and the regenerated client describe the additive fields; generated files are never hand-edited.
- Snippets are valid shell and JSON for hostile names, paths and examples.
- `npm run validate:docs`, `npm run validate:specs`, the OpenAPI check and the affected tests pass.

## Capabilities

### New Capabilities

- `model-custom-routes`: the `catalog_properties.customRoutes` declaration format for models and the BFF's single normalization and validation contract for it.

### Modified Capabilities

- `model-catalog`: the catalog-properties allowlist on the list endpoint also carries normalized `customRoutes`, and keeps `catalog_properties` when custom routes are its only content.
- `deployment-details-api`: `modelDetails.catalogProperties` gains `customRoutes` through a model-only DTO, with a changed omit-when-empty rule.
- `catalog-item-details-fetch`: the shared catalog-properties requirement gains the model-only `customRoutes` exception, and custom routes alone do not create Overview Specification rows.
- `catalog-connect-action`: the generation-API helper appends custom routes and no longer returns `undefined` when custom routes exist. The `apps/chat` supply rule passes model custom routes and the active locale.

## Impact

- **Backend.** Follow the existing defensive projection in `apps/chat-api/src/deployments/utils/deployment-mapper.util.ts` (`mapCatalogProperties`, `mapSupportedInterfaces`). Its callers are `apps/chat-api/src/models/catalog/model-catalog.service.ts` (`toCatalogEntry`) and the model branch of `apps/chat-api/src/deployments/details/deployments-details.service.ts`. The DTOs live in `apps/chat-api/src/deployments/dto/deployment-details.dto.ts` and `apps/chat-api/src/models/dto/model-catalog-response.dto.ts`. There is no new endpoint, cache or environment variable; the existing five-minute catalog cache and the 60-second user-scoped details cache carry the new field.
- **SDK.** `libs/chat-api-client` changes only through `npm run openapi` and regeneration. `apps/chat/src/server-api/deployments.ts` keeps the normal `DeploymentsApi.getDeploymentDetails` method.
- **Libs.** The change touches `libs/chat-hooks` (shared lib) and not `libs/catalog`:
  - Changed files: `libs/chat-hooks/src/catalog/entity-details.ts`, `map-entity-details-to-catalog.ts`, `deployment-endpoint-url.ts` and `useCatalogItemDetails.ts`.
  - Host knowledge stays at the edge. `apps/chat/src/hooks/useCatalogItems/useCatalogItems.ts` already passes `dialCoreExternalUrl` and will pass `activeLocale: language`. The lib receives only the resolved base URL and locale string and never reads i18n, config or the session.
  - `libs/catalog` keeps receiving resolved `CatalogItemApiDetails`.
- **i18n.** No new keys. Route names and descriptions are administrator-authored `LocalizedText`, resolved per locale; methods and code are not translated.
- **State.** Detail-fetch state stays in `useCatalogItemDetails`; endpoint selection stays in `ApiDetails`. No new context, request, persistence, feature flag or telemetry.
- **Cross-repo.** Administrators add the schema fragment to their `catalogSchemas` configuration. Models Garden ships its own companion change. ai-dial-core is unchanged.

## Compatibility and rollback

All wire fields and helper parameters are optional additions. Existing three- and four-argument `buildDeploymentConnectApi` calls behave as before. Generated `ModelDetailsDto.catalogProperties` becomes a structural superset. Clients that ignore `customRoutes` are unaffected. Rolling back removes the field and the Connect entries without touching Core configuration: Core keeps storing the property, and it is simply no longer forwarded.
