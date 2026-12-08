# Tasks

**Slicing strategy: vertical, risk-first inside the first slice.**

- **Slice 1** proves the highest-risk part: the safety rules that decide what reaches users. It runs one path end to end, from the Core record through the BFF to the details DTO and the generated client.
- **Slice 2** widens the same normalizer to the model catalog.
- **Slice 3** builds the Chat Connect entries on the generated contract.
- Each slice lands its own tests and docs. **Slice 4** holds integration checks only.

Before working in `apps/chat-api/**`, read `apps/chat-api/AGENTS.md`. Before touching `libs/chat-hooks`, read `.claude/rules/libs.md`.

Keep relative imports extensionless. Never hand-edit `libs/chat-api-client/src/generated/**`. Do not touch `libs/catalog`.

Out of scope, kept as follow-ups: the Models Garden companion change, a `dial:widget` for routes in Core, and an `EndpointOption.description` in `libs/catalog`.

## 1. BFF normalizer and model details contract

- [x] 1.1 Write the adversarial unit tests first, from the `model-custom-routes` scenarios, in `apps/chat-api/src/deployments/utils/tests/model-custom-routes.util.spec.ts`. Cover:
  - **valid input:** the realtime and OpenRouter example;
  - **path:** query kept; absolute, protocol-relative, backslash, relative, traversal (raw and `%2E%2E`), `.` segment, fragment, whitespace and newline paths dropped; 2048-character limit;
  - **name and description:** locale-map filtering, missing or invalid name, invalid description omitted;
  - **method:** case-insensitive normalization, unknown and `HEAD` dropped;
  - **requestExample:** omitted on body-less methods, non-object or oversized examples omitted;
  - **leaks:** a pasted Core route's `upstreams`, `key` and `userRoles` never forwarded;
  - **limits:** first-wins dedupe on method plus path, 20-entry cap, non-array or empty input yields `undefined`.

  Verify with `npm run test:file -- apps/chat-api/src/deployments/utils/tests/model-custom-routes.util.spec.ts`; it fails red before 1.2.
- [x] 1.2 Implement `mapModelCustomRoutes` in `apps/chat-api/src/deployments/utils/model-custom-routes.util.ts` (design Decision 1):
  - build each entry with only the five known keys;
  - never log values;
  - add `mapModelCatalogProperties` to the same file, composing `mapCatalogProperties` from `deployment-mapper.util.ts` with `customRoutes`; it lives there rather than in `deployment-mapper.util.ts` to avoid an import cycle; keep `mapCatalogProperties` unchanged;
  - add composition cases (routes only, strings only, both, neither, `provider`-only) to the same spec file.

  Verify with `npm run test:file -- apps/chat-api/src/deployments/utils/tests/model-custom-routes.util.spec.ts`.
- [x] 1.3 Add the response DTOs in `apps/chat-api/src/deployments/dto/deployment-details.dto.ts` (design Decision 2):
  - the `ModelCustomRouteMethod` string enum, with `enumName`;
  - `ModelCustomRouteDto`, with `oneOf` `LocalizedText` for `name` and `description`, and a free-form object for `requestExample`;
  - `ModelCatalogPropertiesWithRoutesDto extends ModelCatalogPropertiesDto`.

  Type `ModelDetailsDto.catalogProperties` with the subclass; leave `ApplicationDetailsDto` and `ToolsetDetailsDto` on `ModelCatalogPropertiesDto`. Verify that `npm exec nx build chat-api` compiles.
- [x] 1.4 In the model branch of `apps/chat-api/src/deployments/details/deployments-details.service.ts`, use `mapModelCatalogProperties(raw.catalog_properties)`; the application and toolset branches keep `mapCatalogProperties`. The raw-record debug log passes through `redactModelCustomRoutes`, so a pasted key never reaches a log line, as the spec requires. Add cases to `apps/chat-api/src/deployments/details/tests/deployments-details.details.spec.ts`:
  - routes-only model keeps `catalogProperties`;
  - a pasted `key` is absent from the body;
  - an application or toolset with `customRoutes` returns only its strings.

  Verify with `npm run test:file -- apps/chat-api/src/deployments/details/tests/deployments-details.details.spec.ts`.
- [x] 1.5 Extend `apps/chat-api/src/openapi/tests/supported-interfaces-response.schema.spec.ts`, following its existing schema assertions, to assert:
  - `ModelDetailsDto.catalogProperties` references `ModelCatalogPropertiesWithRoutesDto`, whose `customRoutes` items have the five properties, the method enum and the `oneOf` names;
  - the application and toolset branches do not reference it;
  - `getDeploymentDetails` keeps its operation ID and path.

  Verify with `npm run test:file -- apps/chat-api/src/openapi/tests/supported-interfaces-response.schema.spec.ts`.
- [x] 1.6 Regenerate the client and check it:
  1. Run `npm run openapi`, then `npm run openapi:check`.
  2. Run `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`.
  3. Confirm `libs/chat-api-client/src/generated/src/models/index.ts` exports `ModelCustomRouteDto`, `ModelCustomRouteMethod` and `ModelCatalogPropertiesWithRoutesDto`, with no hand edits.

  Add a case to `apps/chat/src/server-api/tests/api-client.spec.ts` showing that the normal `DeploymentsApi.getDeploymentDetails` keeps `modelDetails.catalogProperties.customRoutes` intact. Verify with `npm run test:file -- apps/chat/src/server-api/tests/api-client.spec.ts`.
- [x] 1.7 Document the contract:
  - In `apps/chat-api/README.md`, cover the details `customRoutes` field, the validation rules, and the recommended `catalogSchemas` fragment from the `model-custom-routes` spec, with item `additionalProperties: false`, paths relative to the DIAL Core external URL, and no secrets in paths.
  - In `libs/chat-api-client/README.md`, list the new generated DTOs.

  Verify with `npm run validate:docs`.
- [x] 1.8 Run `npm run verify:changed` once for the slice.

## 2. Model catalog projection

Depends on 1.2, 1.3 and 1.6.

- [x] 2.1 In `apps/chat-api/src/models/catalog/model-catalog.service.ts` (`toCatalogEntry`), use `mapModelCatalogProperties`, and type `catalog_properties` in `apps/chat-api/src/models/dto/model-catalog-response.dto.ts` with `ModelCatalogPropertiesWithRoutesDto`. Add the spec's "Custom routes are normalized into catalog_properties" case, a routes-only entry and the unchanged hidden-model and cache behavior to `apps/chat-api/src/models/tests/catalog/model-catalog.service.spec.ts`. Verify with `npm run test:file -- apps/chat-api/src/models/tests/catalog/model-catalog.service.spec.ts`.
- [x] 2.2 Extend the supertest coverage in `apps/chat-api/src/models/tests/catalog/model-catalog.controller.spec.ts`:
  - list and detail bodies carry the same normalized `customRoutes`;
  - no `sk-secret` appears in a body;
  - `Cache-Control: private, max-age=300` is unchanged.

  Verify with `npm run test:file -- apps/chat-api/src/models/tests/catalog/model-catalog.controller.spec.ts`.
- [x] 2.3 Extend `apps/chat-api/src/openapi/tests/supported-interfaces-response.schema.spec.ts` for both model-catalog schemas. Rerun `npm run openapi` and `npm run openapi:check`, and add a normal `ModelsApi.listModelCatalog` / `getModelCatalogEntry` round-trip case to `apps/chat/src/server-api/tests/api-client.spec.ts`. Verify with `npm run test:file -- apps/chat-api/src/openapi/tests/supported-interfaces-response.schema.spec.ts apps/chat/src/server-api/tests/api-client.spec.ts`.
- [x] 2.4 Update the model-catalog section of `apps/chat-api/README.md` (the allowlist now includes `customRoutes`) and the `/api/v1/model-catalog` rows in `docs/architecture.md`. Verify with `npm run validate:docs`.
- [x] 2.5 Run `npm run verify:changed` once for the slice.

## 3. Chat Connect entries

Depends on 1.6. `libs/chat-hooks` receives only resolved values: the `dialCoreExternalUrl` string and an `activeLocale` string.

- [x] 3.1 In `libs/chat-hooks/src/catalog/entity-details.ts`:
  - add the `DeploymentCustomRouteMethod` string enum and `ModelCustomRoute`;
  - add `customRoutes?: ModelCustomRoute[]` to the model entity data, not to `ModelSpecification`, with JSDoc on every new export.

  In `libs/chat-hooks/src/catalog/map-entity-details-to-catalog.ts`, map routes from `modelDetails.catalogProperties.customRoutes`, keeping known methods only. Compute `hasSpecification` without `customRoutes`. Add these cases to `libs/chat-hooks/src/catalog/tests/map-entity-details-to-catalog.spec.ts`:
  - routes carried through;
  - unknown method dropped;
  - routes alone produce no Specification section and no Overview row.

  Verify with `npm run test:file -- libs/chat-hooks/src/catalog/tests/map-entity-details-to-catalog.spec.ts`.
- [x] 3.2 In `libs/chat-hooks/src/catalog/deployment-endpoint-url.ts` (design Decision 3):
  - export `DeploymentCustomRoute` and `buildCustomRouteUrl` (which returns `undefined` for an unsafe path), with the method and path guards in the internal `libs/chat-hooks/src/catalog/custom-route.ts`;
  - generalize the private `buildCurlSnippet` with an optional method and body, keeping existing snippets byte-identical;
  - add the optional fifth `customRoutes` argument to `buildDeploymentConnectApi`;
  - skip unsafe paths and duplicate URLs;
  - return `undefined` only when no flag and no usable route remain.

  Exports flow through `libs/chat-hooks/src/index.ts`.
- [x] 3.3 Write unit tests for 3.2 in `libs/chat-hooks/src/catalog/tests/deployment-endpoint-url.spec.ts`, covering every scenario of the "Model custom routes become Connect endpoints" requirement and "Custom routes alone keep the result defined":
  - HTTP with and without a body, `ws://` and `wss://`, base-relative;
  - unsafe and colliding routes;
  - hostile values that round-trip through shell parsing and `JSON.parse`;
  - unchanged existing three- and four-argument outputs.

  Verify with `npm run test:file -- libs/chat-hooks/src/catalog/tests/deployment-endpoint-url.spec.ts`.
- [x] 3.4 Add the optional `activeLocale` option to `libs/chat-hooks/src/catalog/useCatalogItemDetails.ts`, as an `onFetchDetails` dependency. For `MODEL` details, resolve route names with `resolveLocalizedText(name, activeLocale ?? 'en', 'en')` and pass them to `buildDeploymentConnectApi`; agents pass none. Add these cases to `libs/chat-hooks/src/catalog/tests/useCatalogItemDetails.spec.ts`:
  - a route-only model gets endpoints;
  - the localized label follows `activeLocale`;
  - an agent is unchanged;
  - the MCP override is unchanged;
  - a locale change yields a new callback.

  Verify with `npm run test:file -- libs/chat-hooks/src/catalog/tests/useCatalogItemDetails.spec.ts`.
- [x] 3.5 Pass `activeLocale: language` from `apps/chat/src/hooks/useCatalogItems/useCatalogItems.ts` into `useCatalogItemDetails`, and assert the wiring in `apps/chat/src/hooks/useCatalogItems/tests/useCatalogItems.spec.ts`. No new i18n key is needed: route names are administrator-authored. Verify with `npm run test:file -- apps/chat/src/hooks/useCatalogItems/tests/useCatalogItems.spec.ts`.
- [x] 3.6 Add a rendering regression to `libs/catalog/src/components/Details/tests/ApiDetails.spec.tsx`, without changing `libs/catalog` source. Feed it the `CatalogItemApiDetails` produced by 3.2 for:
  - a mixed model (Chat Completions plus an `OpenRouter` route plus a `Realtime` WebSocket route);
  - a single-route model.

  Using role and label queries, assert:
  - selecting `OpenRouter` swaps the URL and the cURL snippet;
  - `Realtime` shows only the URL block;
  - a single route shows a plain title and no selector;
  - copying announces through the existing live region;
  - the `dir="rtl"` render keeps URLs and code unchanged.

  Verify with `npm run test:file -- libs/catalog/src/components/Details/tests/ApiDetails.spec.tsx`.
- [x] 3.7 Architecture guard for `libs/chat-hooks`. Confirm with `rg` that the touched files contain no hardcoded `/api` path, no `server-api` or app-context import, no i18n, env, session or feature-flag read, and no new generated-client import beyond the existing detail DTO types. Confirm `libs/catalog` has no source diff (`git diff --stat -- libs/catalog/src` lists only spec files).
- [x] 3.8 Document `buildDeploymentConnectApi`'s fifth argument, `DeploymentCustomRoute`, `DeploymentCustomRouteMethod`, `ModelCustomRoute`, `buildCustomRouteUrl` and the `activeLocale` option in `libs/chat-hooks/README.md`, with compiling examples. Verify with `npm run validate:docs`.
- [x] 3.9 Run `npm run verify:changed` once for the slice.

## 4. Integration checks

- [x] 4.1 Run `npm run validate:specs` and `npm run spec:impact`; both report no failure for this change's specs.
- [x] 4.2 Run the five-axis review with the `code-review-and-quality` skill on the branch diff, and fix its blocking findings.
- [x] 4.3 Run `npm run verify:full` once; it passes. Run with `NX_LOAD_DOT_ENV_FILES=false`, because a local `apps/chat-api/.env.local` breaks 13 unrelated app-config specs. Its `format:check` step flags only 21 untracked, git-excluded local notes; every tracked and changed file passes Prettier. `test:full` was then run on its own: 90/90 projects passed.

## Workflow follow-up

- Open the Models Garden companion change in `ai-dial-models-garden`. It reads `catalog_properties.customRoutes` from both routes, validates them client-side with the same rules, and shows them in Connect.
- Ask the DIAL docs owners to add the `catalogSchemas` fragment to the catalog-schemas administration page.
- Archive this change with `/opsx:archive` after review and merge.
