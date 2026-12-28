# @epam/ai-dial-chat-api-client

Generated OpenAPI client for the AI DIAL Chat API.

## Overview

`@epam/ai-dial-chat-api-client` is a fully generated TypeScript client for the AI DIAL Chat backend API. It is produced automatically from `apps/chat-api`'s OpenAPI document using the repository's `npm run openapi` script, which means all request/response DTOs, service method signatures, and endpoint paths stay in sync with the server contract without any manual effort. The package exposes typed API classes and DTO interfaces that can be imported in application-level code for making API calls. Because this client is generated, you must never edit its source files by hand — any change to the API contract goes through the NestJS controllers and DTOs, followed by a regeneration step. To keep other hand-authored libraries free of app-specific transport knowledge, only application adapters (`apps/chat/src/server-api`) import from this package; feature libs stay unaware of the REST layer.

Handler names in `apps/chat-api` become the generated method names through the
`operationIdFactory`, so a controller method called `listModels` surfaces here as
`listModels`. Name backend handlers accordingly.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-chat-api-client": "*"
  }
}
```

The Nx project is named `chat-api-client`, so Nx targets use that name:

```sh
npm exec nx build chat-api-client
npm exec nx lint chat-api-client
```

## Regenerating the client

```sh
npm run openapi        # emit the OpenAPI document and regenerate the client
npm run openapi:check  # fail if a generated API or model file contains `any`
```

Run both after any backend endpoint change, then build and lint the client and
commit the regenerated output. Nothing in CI regenerates the client or diffs it
against the backend, so a skipped regeneration leaves the client stale with
every check green. `npm run openapi:spec` and `npm run openapi:sdk`
run the two halves individually.

## Usage

```ts
import { ModelsApi, Configuration } from '@epam/ai-dial-chat-api-client';

const api = new ModelsApi(new Configuration({ basePath: '' }));
const models = await api.listModels();
```

The generated code targets the Fetch API. All exported types and API classes come
from the generated source under `src/generated/` — refer to the Swagger UI at
`/api/docs` (development builds) or the emitted OpenAPI document for the full
list of endpoints and types.

### Supported API discovery

The normal `DeploymentsApi.getDeploymentDetails({ deployment })` response carries optional `modelDetails.features.anthropicMessages` (and the application detail equivalent) derived from Core's `interface_configs`, including Messages-only deployments. `chatCompletion` and `responsesApi` come only from Core's explicit feature booleans, never from a declaration. This is discovery metadata, not a conversation-generation transport switch.

`ModelsApi.listModelCatalog()` and `ModelsApi.getModelCatalogEntry({ modelName })` return optional `supportedInterfaces?: string[]` on catalog entries. The BFF wire field and generated DTO both use `supportedInterfaces`. Normal client methods preserve the JSON object without case conversion. Canonical names are `openaiChatCompletions`, `openaiEmbeddings`, `openaiResponses` and `anthropicMessages`. Missing declarations use only legacy OpenAI flags when available; absent metadata remains optional and an explicit empty declaration remains empty. Raw interface defaults/headers are excluded. These normal methods need no `Raw` access, new singleton or extra request.

### Model custom routes

`DeploymentsApi.getDeploymentDetails({ deployment })` types `modelDetails.catalogProperties` as `ModelCatalogPropertiesWithRoutesDto`, which adds optional `customRoutes?: ModelCustomRouteDto[]` to the four `ModelCatalogPropertiesDto` strings. A `ModelCustomRouteDto` has `name` and optional `description` (`string` or a locale-to-string map: `ModelCustomRouteDtoName` / `ModelCustomRouteDtoDescription`), `method` (`ModelCustomRouteMethod`: `GET`, `POST`, `PUT`, `PATCH`, `DELETE` or `WEBSOCKET`), `path` (relative to the DIAL Core external URL) and optional `requestExample`. `ModelsApi.listModelCatalog()` and `ModelsApi.getModelCatalogEntry({ modelName })` type `catalogProperties` the same way (the wire name stays `catalog_properties`). The BFF has already validated every entry; application and toolset details keep `ModelCatalogPropertiesDto` and never carry routes. See the "Model custom routes" section of the `apps/chat-api` README for the rules.

### Scheduled-task operations

`scheduledTasksApi.startScheduledTask({ scheduleId })` is the generated normal
method for the bodyless manual-run POST and resolves a `ScheduledTaskRunDto`
after HTTP 202. `scheduledTasksApi.getScheduledTaskRun({ scheduleId, runId })`
returns the same camelCase run DTO for a single status read. The optional
`resultStage` field contains the server's narrow credentials-stage projection.
Here `scheduledTasksApi` is a configured `ScheduledTasksApi` instance.
Applications use these methods through their configured app-level API adapter;
feature libraries do not construct this client.

### Custom Core API operations

`customApiApi.getCustomApiOperationRaw({ id })` and the normal
`customApiApi.getCustomApiOperation({ id })` call the disabled-by-default
`/api/v1/custom-api/:operationId` bridge (see
`apps/chat-api/README.md#custom-core-api-operations`);
`postCustomApiOperation`, `putCustomApiOperation` and
`deleteCustomApiOperation` call an operation configured with that method, the
first two with an optional opaque JSON body. No method takes query
parameters: each deployment allowlists its own names per operation, which
OpenAPI cannot declare, so a caller that passes them builds the request URL
itself on the configured `fetchApi` — a documented generator gap.

`CustomApiResponseDto.data` is documented as a free-form object
(`{ [key: string]: unknown }`, since OpenAPI has no "any JSON value"
primitive) but the real runtime value may just as well be an array, string,
number, boolean, or null — the operation is opaque to this generated client by
design. **Do not treat `data`'s generated type as the real shape.** The app
adapter (`apps/chat/src/server-api/custom-api.api.ts`) decodes the whole
envelope as `unknown` using `getCustomApiOperationRaw` and the response's own
`.raw.json()`, rather than trusting `CustomApiResponseDto`'s generated typing;
follow that pattern rather than calling the normal `getCustomApiOperation`
method directly when you need the true unknown boundary.

## Notes

- This library has no hand-authored source and no peer dependencies beyond `tslib`.
- Do not import this package from hand-authored `libs/*` libraries. Consume it through app-level adapters such as `apps/chat/src/server-api`.
- `src/generated/README.md` is emitted by the OpenAPI generator; it is not maintained by hand.
- **`resetsAt` on limit stats.** `LimitStatsDto` carries an optional `resetsAt` (the exclusive
  end of a stat's current calendar period). The `@epam/ai-dial-typescript-sdk` version pinned in
  `apps/chat-api/package.json` (`0.4.0-dev.9`) types it too, as `CostItemLimitStats.resetsAt` and
  `ItemLimitStats.resetsAt`. The BFF still returns
  `result.data as unknown as UserLimitStatsResponseDto` from
  `apps/chat-api/src/deployments/details/deployments-details.service.ts`, so the payload reaches
  this client unchanged. The hand-authored DTO in `apps/chat-api/src/openapi/openapi-response.dto.ts`
  stays authoritative for the BFF's published contract.
