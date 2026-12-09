# Design

## Context

See `proposal.md` (Why) and the delta specs for the contract. Observed state that shapes the approach:

**DIAL Core (ai-dial-core `origin/development`, 6def1fc71)**

- Global routes (`routes.<name>`) are matched on their own `paths`, which are plain strings or regexes. Application routes are called at `/v1/deployments/{id}/route/<path>`. Models have no routes.
- `catalog_properties` is validated against the deployment's `catalogSchemas` entry, leniently: additional properties are allowed. The catalog meta-schema (`config/src/main/resources/catalog-schemas/schema.json`) allows arrays of objects, `$ref`, `required` and `additionalProperties: false` on items. Its `dial:widget` enum has no endpoint widget.
- Core returns `catalog_properties` to every caller that can see the model. `CatalogPropertiesLinkRewriter` rewrites only exact matches of copied file URLs, so route paths are unaffected.

**BFF**

- `mapCatalogProperties` in `apps/chat-api/src/deployments/utils/deployment-mapper.util.ts` is a four-string allowlist. Three callers share it:
  - `toCatalogEntry` in `apps/chat-api/src/models/catalog/model-catalog.service.ts`;
  - the model, application and toolset branches in `apps/chat-api/src/deployments/details/deployments-details.service.ts`.
- `GET /api/v1/models` and `/api/v1/models/{modelName}` forward Core bodies unchanged.

**Chat frontend**

- `buildDeploymentConnectApi` in `libs/chat-hooks/src/catalog/deployment-endpoint-url.ts` emits `EndpointOption`s with a POST-only private `buildCurlSnippet`.
- `ApiDetails` in `libs/catalog/src/components/Details/ApiDetails.tsx` keys the endpoint `InlineSelect` items by `url` (`key: e.url`, `selectedKey: activeEndpoint.url`). It renders no snippet block when an endpoint's `snippets` list is empty.
- `useCatalogItemDetails` receives no locale today. `resolveLocalizedText` in `libs/chat-hooks/src/shared/locale.ts` already resolves Core `LocalizedText`. `useCatalogItems` holds the active `language`.

## Goals / Non-Goals

**Goals:**

- One BFF normalizer is the only place that decides which declarations are safe to forward. Both model-catalog routes and the model details branch use it.
- The Connect builder stays a pure, locale-free function. Localization is resolved by the hook from a host-supplied string.
- `libs/catalog` and its public API stay untouched.

**Non-Goals:**

- Sharing the validator code between `apps/chat-api` and `libs/chat-hooks`.
- Any new request, cache, context or feature flag.

## Decisions

### 1. A dedicated normalizer next to the existing allowlist

Add `mapModelCustomRoutes(raw: unknown): ModelCustomRouteDto[] | undefined` in a new `apps/chat-api/src/deployments/utils/model-custom-routes.util.ts`. The same file holds `mapModelCatalogProperties(raw)`, which composes `mapCatalogProperties(raw)` with `customRoutes`. It lives there rather than in `deployment-mapper.util.ts` to keep the import one-way, with no cycle. `mapCatalogProperties` itself stays untouched for applications and toolsets.

`deployment-mapper.util.ts` is already 432 lines. Keeping the route rules in their own file keeps the function easy to read and test against the `model-custom-routes` scenarios.

The normalizer:

- works on `unknown`, reusing the module's `isRecord` style;
- builds each output object from scratch with only the five known keys, never by spreading the input;
- applies the order and limits from the spec: validate, dedupe on `method` plus `path`, then cap at 20;
- logs nothing itself. A dropped field may hold a pasted upstream key, so the model branch's existing raw-record `debug` log passes the record through `redactModelCustomRoutes`, which replaces the declared routes with their validated form (see `apps/chat-api/AGENTS.md` on logging).

Path check, in order:

1. The value is a string of at most 2048 characters.
2. It matches `^\/(?![\/\\])`.
3. It does not match `[\s\x00-\x1f\x7f\\#]`.
4. Every `/`-separated segment of the part before `?`, after a lenient percent-decode, is neither `.` nor `..`.

`new URL(path, 'http://placeholder')` is not used as the authority check, because URL parsing normalizes `..` and backslashes silently instead of rejecting them.

*Alternative:* widen `mapCatalogProperties` for every entity. Rejected: applications and toolsets would start forwarding a field with no meaning for them, and the shared DTO would advertise it on all three branches.

### 2. A model-only DTO subclass, LocalizedText as `oneOf`

In `apps/chat-api/src/deployments/dto/deployment-details.dto.ts`, add:

- the `ModelCustomRouteMethod` string enum, in its own `apps/chat-api/src/deployments/dto/model-custom-route-method.enum.ts` next to `deployment-api-interface.enum.ts`, emitted with `enumName`, following `ProjectSource` in `apps/chat-api/src/projects/dto/project.dto.ts`;
- `ModelCustomRouteDto`, where `name` and `description` use `oneOf: [{ type: 'string' }, { type: 'object', additionalProperties: { type: 'string' } }]` and `requestExample` uses `type: 'object', additionalProperties: true`;
- `ModelCatalogPropertiesWithRoutesDto extends ModelCatalogPropertiesDto`, adding `customRoutes?: ModelCustomRouteDto[]`.

`ModelDetailsDto.catalogProperties` and `ModelCatalogEntryDto.catalog_properties` switch to the subclass.

These are response-only DTOs. Request validation (`class-validator`) does not apply, because no endpoint accepts them; runtime safety comes from Decision 1. After the change, run `npm run openapi` and `npm run openapi:check`, then regenerate the client. Generated files are never edited by hand.

The generator emits `ModelCustomRouteMethod` as a `const` object plus a union, like `ProjectSource`. It emits `name` as a generated `oneOf` alias (string or map), like the existing `ModelPricingRateDtoIfTrue`.

*Alternative:* flatten `name` to one string in the BFF, as `applicationDetails.displayName` does with `resolveLocalizedValue`. Rejected: the BFF does not know the viewer's locale, and Models Garden reads the same model-catalog field and resolves `LocalizedText` itself.

### 3. Frontend mapping and a locale-free builder

**Entity details** (`libs/chat-hooks/src/catalog/entity-details.ts`):

- Add a `DeploymentCustomRouteMethod` string enum with the same six values. Per `.claude/rules/all-ts.md`, string enums are used instead of the generated union.
- Add `ModelCustomRoute { name: LocalizedText; method; path; requestExample? }`. It has no `description`, because nothing in Chat reads it (`.claude/rules/libs.md`, "Every declared prop must be read"); the BFF DTO keeps it for Models Garden.
- Add `customRoutes?: ModelCustomRoute[]` on the model entity data, beside `api`. It is not part of `ModelSpecification`.

**Mapper** (`map-entity-details-to-catalog.ts`):

- Copy the routes, keeping only those whose `method` is an enum member.
- Compute `hasSpecification` from the four strings instead of `catalogProperties != null`, so routes alone do not create an empty section (spec scenario).

**Builder** (`deployment-endpoint-url.ts`):

- Export `DeploymentCustomRoute { label: string; method: DeploymentCustomRouteMethod; path: string; requestExample?: Record<string, unknown> }`.
- Accept an optional fifth `customRoutes?: readonly DeploymentCustomRoute[]`.
- Add `buildCustomRouteUrl(baseUrl, route)`, which returns `undefined` for an unsafe path (the guard below), and otherwise:
  - trims the trailing slash from the base;
  - for `WEBSOCKET`, rewrites a leading `https:` to `wss:` and `http:` to `ws:`;
  - leaves an empty base as is, so the URL stays base-relative.
- Generalize the private `buildCurlSnippet` with an optional method (default `POST`) and an optional body. With no body, it omits `Content-Type` and `-d`. Existing call sites stay byte-identical.
- Skip entries whose URL is already used, because `ApiDetails` keys items by URL.
- Re-check the method and the path with guards in the internal, unexported `libs/chat-hooks/src/catalog/custom-route.ts`, which the mapper shares. The path guard requires a single leading `/` and rejects a scheme, `//`, `\`, whitespace, `#` or a dot segment. The lib can be used by hosts with another BFF, and a snippet carries the caller's key.

**Hook** (`useCatalogItemDetails`):

- Add an optional `activeLocale?: string` option, listed in the `onFetchDetails` dependencies.
- For `MODEL` entities, map `customRoutes` to `DeploymentCustomRoute`s, resolving labels with `resolveLocalizedText(name, activeLocale ?? 'en', 'en')`.

`apps/chat/src/hooks/useCatalogItems/useCatalogItems.ts` passes `activeLocale: language`. It is a primitive, so no new memoization is needed.

*Alternative:* put routes on `DeploymentGenerationApiSupport`. Rejected: that type is a set of support flags. A separate argument keeps existing three- and four-argument calls unchanged.

### 4. Library isolation

`libs/chat-hooks` receives only:

- the already-resolved `dialCoreExternalUrl` string;
- the locale string;
- the generated detail DTO it already consumes under the narrow exception in `AGENTS.md`.

It reads no config, i18n, session or app context. `libs/catalog` keeps rendering whatever `CatalogItemApiDetails` it is given; this change sends it no new field.

### 5. Presentation states

No new UI component is introduced. The existing states cover the new entries:

- **Loading and error:** owned by `useCatalogItemDetails` and the details panel, unchanged.
- **Empty:** a model without flags or routes keeps the hidden-tab rule.
- **Single entry:** a route-only model with one route shows a plain title, with no selector.
- **WebSocket:** only the copyable URL code block, because `snippets` is empty.

Copy feedback uses the existing `MarkdownCodeBlock` polite live region. Keyboard and touch use the existing `InlineSelect`. Responsive and RTL behavior are inherited. URLs and code are LTR content in a logically spaced layout.

## Risks / Trade-offs

- [The administrator stores secrets in `catalog_properties` (for example a key in a path query)] → The README fragment says paths must never carry secrets, and the strict item schema blocks pasted route objects. The BFF cannot recognize a secret inside an otherwise valid path; Core already exposes the same value to every viewer of the model.
- [The BFF validator and the lib guard drift] → Both are covered by their own adversarial tests from the same spec scenarios. The lib guard is deliberately smaller (safety only) and never accepts something the BFF rejects.
- [The declared route does not actually serve this model, or the user lacks access] → Connect reports declarations, as it already does for interfaces; Core decides at request time.
- [A generated `oneOf` alias name is awkward] → Hosts consume `ModelCustomRoute` from `@epam/ai-dial-chat-hooks`, not the generated alias.
- [Models Garden reads raw `customRoutes` from `GET /api/v1/models/{id}`] → The companion change must apply the same validation client-side. The spec documents that the user-scoped list is unfiltered.
- [The admin UI cannot edit arrays of objects nicely] → Administrators edit the JSON config, as for other catalog properties. A `dial:widget` for routes is a possible Core follow-up, not needed here.

## Migration Plan

1. Ship the BFF normalizer, DTOs and regenerated client.
2. Ship the chat-hooks mapping, builder and hook option, and the `useCatalogItems` wiring.
3. Ship the docs.

Everything is additive. With no `customRoutes` in Core, responses and Connect are byte-identical to today. Administrators opt in by adding the schema fragment and declarations to their config; ai-dial-core needs no release.

Rollback reverts the BFF projection and the chat-hooks entries. Core keeps the stored declarations, and nothing reads them. Cached catalog entries expire within five minutes and details caches within 60 seconds.

## Open Questions

- Whether Models Garden should share a published validator with the BFF instead of re-implementing it. This can be decided in the companion change; it changes neither this contract nor these tasks.
