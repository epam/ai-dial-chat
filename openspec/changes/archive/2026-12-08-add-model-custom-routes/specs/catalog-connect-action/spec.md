## MODIFIED Requirements

### Requirement: `apps/chat` supplies Connect API data for toolsets and MCP-capable applications

`onFetchDetails` of `useCatalogItemDetails` (`libs/chat-hooks/src/catalog/useCatalogItemDetails.ts`) SHALL resolve the item's MCP resource kind with `resolveMcpResourceKind(item.type, item.supportsMcp)` and, when it is not `null`, override the fetched `api` field with `buildConnectApi(dialCoreExternalUrl ?? '', item.id, kind)`. The kind is:
- `McpResourceKind.Toolset` when the item's `type` is `CatalogEntityType.Toolset`,
- `McpResourceKind.Application` when the item's `type` is `CatalogEntityType.Agent` AND its `supportsMcp` field is `true`,
- `null` otherwise.

`apps/chat` supplies the inputs: `useCatalogItems` (`apps/chat/src/hooks/useCatalogItems/useCatalogItems.ts`) passes `dialCoreExternalUrl`, memoized host-translated `deploymentConnectLabels` and `activeLocale` (its active i18n `language`) into `useCatalogItemDetails`, and `CatalogView` only forwards the resulting `onFetchDetails` to `Catalog`; it has no `handleFetchDetails` of its own. `activeLocale` is an optional string option of `useCatalogItemDetails`; it is a dependency of `onFetchDetails`, so a language change produces a new callback and refetched details resolve route names in the new language.

The kind selects the URL shape: toolsets get `/v1/toolset/{id}/mcp`, MCP-capable applications get `/v1/deployments/{id}/mcp`. The two are not interchangeable — building an application's endpoint from the toolset shape yields a URL DIAL Core does not serve.

For every other item whose resolved entity type is `MODEL` or `AGENT`, `onFetchDetails` SHALL additionally call `buildDeploymentConnectApi(dialCoreExternalUrl ?? '', item.id, { hasChatCompletion, hasResponsesApi, hasAnthropicMessages }, deploymentConnectLabels, customRoutes)` (see the requirement below) using that item's mapped `capabilities.hasChatCompletion`/`capabilities.hasResponsesApi`/`capabilities.hasAnthropicMessages`, and use the result in place of `mapEntityDetailsToCatalogDetails`'s `api` whenever it is non-`undefined` (i.e. whenever at least one of the three flags is `true` or at least one custom route yields an entry). For a `MODEL`, `customRoutes` is the model entity details' custom routes, each with its `LocalizedText` name resolved to a label by `resolveLocalizedText(name, activeLocale ?? 'en', 'en')` (`libs/chat-hooks/src/shared/locale.ts`); an `AGENT` passes none. This makes Models and non-MCP Applications that support Chat Completions, Responses and/or Anthropic Messages, and Models that declare custom routes, satisfy the Connect tab's gate via `endpoints`, even though they carry no `resource.endpointUrl`.

A toolset never falls back to the mapped `api`: `resolveMcpResourceKind` always returns `McpResourceKind.Toolset` for it, so the `buildConnectApi` override always applies. Only a `MODEL`/`AGENT` item with no MCP kind where none of the three generation-API flags is `true` and no custom route yields an entry keeps `api` as returned by `mapEntityDetailsToCatalogDetails` (backend-provided endpoint/snippet data for Agents in general, `{ modelId }` for Models with no generation-API flag and no custom route).

Unlike a UI-triggered popover, this override is unconditional: it runs regardless of whether the DIAL Core external URL is configured. When `dialCoreExternalUrl` is not configured, `buildConnectApi` is called with an empty base URL and the endpoint renders as a base-relative path (no absolute host).

`buildConnectApi` SHALL return a `CatalogItemApiDetails` with:
- `resource.endpointUrl` set to the URL built by the kind's builder (`buildToolsetMcpUrl` for `Toolset`, `buildApplicationMcpUrl` for `Application`).
- `snippets` containing a single `CodeLanguage.Curl` entry that POSTs a `tools/list` JSON-RPC request to that URL with an `Api-Key` placeholder header.

**Feature flag:** Not gated.

**RTL impact:** Data-only mapping; retain the generic renderer's logical layout. **i18n impact:** Host-translated generation-API option labels are passed through; administrator-authored custom route names are resolved for the host-supplied `activeLocale`; code sample syntax is not localized. No new i18n key is added.

#### Scenario: Model with only custom routes gets a Connect tab

- **WHEN** a `MODEL` item has no generation-API flag set and its details carry one valid `POST` custom route named `{ "en": "OpenRouter", "de": "OpenRouter (DE)" }`, and the host passes `activeLocale: 'de'`
- **THEN** `onFetchDetails` sets `api` to the `buildDeploymentConnectApi` result, whose only endpoint is labelled `OpenRouter (DE)`

#### Scenario: Agent custom routes are not passed

- **WHEN** an `AGENT` item has no generation-API flag set
- **THEN** `onFetchDetails` passes no custom routes and keeps `api` as returned by `mapEntityDetailsToCatalogDetails`

#### Scenario: Toolset gets a Connect endpoint regardless of type-specific backend data

- **WHEN** an item has `type: CatalogEntityType.Toolset`
- **THEN** `onFetchDetails` sets `api` to `buildConnectApi(dialCoreExternalUrl ?? '', item.id, McpResourceKind.Toolset)`, replacing whatever `api` the backend-mapped details produced, and the endpoint URL uses the `/v1/toolset/` shape

#### Scenario: MCP-capable application gets a deployments Connect endpoint

- **WHEN** an item has `type: CatalogEntityType.Agent` and `supportsMcp: true`
- **THEN** `onFetchDetails` sets `api` to `buildConnectApi(dialCoreExternalUrl ?? '', item.id, McpResourceKind.Application)`, and the endpoint URL uses the `/v1/deployments/` shape rather than the toolset one

#### Scenario: Non-MCP application with no generation-API support keeps its backend-provided api data

- **WHEN** an item has `type: CatalogEntityType.Agent`, `supportsMcp: false` (or `undefined`), and its mapped `capabilities.hasChatCompletion`/`hasResponsesApi`/`hasAnthropicMessages` are all falsy
- **THEN** `onFetchDetails` leaves `api` as returned by `mapEntityDetailsToCatalogDetails`

#### Scenario: Non-MCP model or application with Chat Completions support gets a generation-API Connect endpoint

- **WHEN** an item has `type: CatalogEntityType.Model` (or `type: CatalogEntityType.Agent` with `supportsMcp: false`), and its mapped `capabilities.hasChatCompletion` is `true`
- **THEN** `onFetchDetails` sets `api` to `buildDeploymentConnectApi(dialCoreExternalUrl ?? '', item.id, { hasChatCompletion: true, hasResponsesApi })`, whose `endpoints` includes a `Chat Completions` entry built from `buildChatCompletionsUrl`

#### Scenario: Model or application with Responses API support gets a generation-API Connect endpoint

- **WHEN** an item's mapped `capabilities.hasResponsesApi` is `true`
- **THEN** the resulting `api.endpoints` includes a `Responses` entry built from `buildResponsesUrl`, in addition to any `Chat Completions` entry

#### Scenario: Connect endpoint is still built when the external URL is not configured

- **WHEN** `config.dialCoreExternalUrl` is `null` and an item has `type: CatalogEntityType.Toolset`
- **THEN** `onFetchDetails` still sets `api` via `buildConnectApi('', item.id, McpResourceKind.Toolset)`, producing a base-relative endpoint URL rather than omitting the Connect tab

#### Scenario: Copying the endpoint URL

- **WHEN** the user clicks the copy action on the Connect tab's endpoint code block for a toolset item with id `toolsets/public/search-tool`
- **THEN** the clipboard receives `{dialCoreExternalUrl}/v1/toolset/toolsets/public/search-tool/mcp` (per the URL-helper requirement's encoding rules), or the base-relative equivalent when the external URL is not configured

#### Scenario: Messages-only model details retain Connect data

- **WHEN** a model detail payload has `features.anthropicMessages`: true and no positive OpenAI capability
- **THEN** its fetched API data contains a Messages endpoint and snippet rather than a resource identifier alone

#### Scenario: Missing capability object remains legacy-compatible

- **WHEN** a legacy detail payload has no API capabilities or no features object
- **THEN** the details fetch succeeds and uses the existing backend API fallback without inventing a Messages entry

### Requirement: Generation-API (Chat Completions / Responses) endpoint URL helper

`libs/chat-hooks/src/catalog/deployment-endpoint-url.ts` SHALL provide a URL-building utility, separate from the MCP endpoint helper above, for the OpenAI-compatible and Anthropic Messages generation endpoints DIAL Core exposes uniformly for models and applications. It is kept as its own module because the two share only the trailing-slash and segment-encoding primitives, not the URL shapes or the support flags that gate them. The utility SHALL:

- Expose `buildChatCompletionsUrl(baseUrl, id)` returning `` `${trimmedBaseUrl}/openai/deployments/${encodedId}/chat/completions` ``, where `encodedId` is built by the same decode-then-encode-per-segment rule as the MCP helper (each `/`-separated segment is defensively decoded, then re-encoded with `encodeURIComponent`, preserving `/` as a structural separator and avoiding double-encoding an already-percent-encoded segment).
- Expose `buildResponsesUrl(baseUrl)` returning `` `${trimmedBaseUrl}/openai/v1/responses` `` — this endpoint is not deployment-scoped in its path; the target deployment id is instead carried in the `model` field of the JSON request body.
- Expose `buildAnthropicMessagesUrl(baseUrl)` returning the supplied base plus `/anthropic/v1/messages`, with the existing trailing-slash normalization and no deployment ID or OpenAI api-version query parameter.
- Expose `buildDeploymentConnectApi(baseUrl, id, { hasChatCompletion, hasResponsesApi, hasAnthropicMessages }, labels?, customRoutes?)` returning a `CatalogItemApiDetails` whose `resource.modelId` is the display form of `id` — decoded per `/`-separated segment (`decodeDeploymentPathForDisplay`), so `applications/public/qa%202.0` reads `applications/public/qa 2.0` — and whose `endpoints` array contains, in order:
  - a `Chat Completions` entry (`buildChatCompletionsUrl` result, with a single `CodeLanguage.Curl` snippet POSTing a `messages` body to that URL with an `?api-version=<api-version>` query placeholder) when `hasChatCompletion` is `true`;
  - a `Responses` entry (`buildResponsesUrl` result, with a single `CodeLanguage.Curl` snippet POSTing a JSON body containing `"model": id` and an `input` field) when `hasResponsesApi` is `true`;
  - an `Anthropic Messages` entry (`buildAnthropicMessagesUrl` result, with a single cURL snippet containing `model: id`, positive `max_tokens` and user `messages`, plus `Content-Type: application/json`, a placeholder DIAL `Api-Key` and `anthropic-version: 2023-06-01`) when `hasAnthropicMessages` is `true`;
  - one entry per usable custom route, in the given order, after the built-in entries (see "Model custom routes become Connect endpoints").
- Build every snippet's JSON body with `JSON.stringify` and shell-quote the URL, each header and the body, so the deployment ID reaches `curl` as inert arguments in every example.
- Return `undefined` from `buildDeploymentConnectApi` when all three flags are falsy and no custom route yields an entry, so the caller falls back to the backend-provided `api` data instead of an empty `endpoints` array.

**Feature flag:** Not gated. **RTL impact:** None (URL string, not rendered UI). **i18n impact:** The optional `DeploymentConnectLabels` argument supplies host-translated API names with English defaults; custom route labels arrive already resolved; code sample syntax is not localized. Existing calls without Messages support, labels or custom routes retain their behavior.

#### Scenario: Chat Completions endpoint shape

- **WHEN** `buildChatCompletionsUrl(baseUrl, id)` is called
- **THEN** the result matches `` `${trimmedBaseUrl}/openai/deployments/${encodedId}/chat/completions` ``

#### Scenario: Responses endpoint is not deployment-scoped in the URL

- **WHEN** `buildResponsesUrl(baseUrl)` is called
- **THEN** the result matches `` `${trimmedBaseUrl}/openai/v1/responses` ``, with no deployment id in the path

#### Scenario: Both endpoints included when both flags are true

- **WHEN** `buildDeploymentConnectApi(baseUrl, id, { hasChatCompletion: true, hasResponsesApi: true })` is called
- **THEN** the result's `endpoints` contains exactly two entries, `Chat Completions` then `Responses`, and `resource.modelId` equals `id` decoded per segment (identical to `id` when it holds no percent-encoded characters)

#### Scenario: No endpoints built when neither flag is true

- **WHEN** `buildDeploymentConnectApi(baseUrl, id, { hasChatCompletion: false, hasResponsesApi: false })` is called
- **THEN** the result is `undefined`

#### Scenario: A deployment id with reserved characters is encoded once, not twice

- **WHEN** `buildChatCompletionsUrl(baseUrl, 'applications/public/qa 2.0 with presales 19.08__0.0.3')` is called
- **THEN** the space in each segment is encoded as a single `%20`, not `%2520`, and the `/` separators between segments are preserved

#### Scenario: Three supported APIs produce three independently gated entries

- **WHEN** all three support flags are true
- **THEN** endpoints contains Chat Completions, Responses and Anthropic Messages in that order

#### Scenario: Messages-only support produces one usable entry

- **WHEN** `hasAnthropicMessages` is true and both OpenAI flags are absent or false
- **THEN** the result has exactly one Anthropic Messages endpoint and its request snippet

#### Scenario: Messages do not enable OpenAI entries

- **WHEN** only `hasAnthropicMessages` is true
- **THEN** neither a Chat Completions entry nor a Responses entry appears

#### Scenario: External Core base and request deployment ID are used separately

- **WHEN** the builder receives base https://dial.example.com/ and selected ID custom-deployment
- **THEN** the Messages endpoint is https://dial.example.com/anthropic/v1/messages and its JSON body model is custom-deployment

#### Scenario: Base-relative behavior is preserved

- **WHEN** Messages support is true and the host supplies no external Core base
- **THEN** the endpoint is /anthropic/v1/messages and Connect remains present as with existing base-relative entries

#### Scenario: Every snippet safely round-trips the selected ID

- **WHEN** an ID or URL contains quotes, apostrophes, backslashes, spaces or percent-encoded characters
- **THEN** each copied Chat Completions, Responses and Messages snippet is syntactically valid shell and JSON, and its URL and decoded request model carry the original selected ID without interpreting it as shell code

#### Scenario: Custom routes alone keep the result defined

- **WHEN** `buildDeploymentConnectApi(baseUrl, id, {}, undefined, [{ label: 'OpenRouter', method: 'POST', path: '/v1/chat/completions' }])` is called
- **THEN** the result is defined, `resource.modelId` is the display form of `id`, and `endpoints` holds exactly the OpenRouter entry

## ADDED Requirements

### Requirement: Model custom routes become Connect endpoints

Each custom route passed to `buildDeploymentConnectApi` (`{ label, method, path, requestExample? }`) SHALL yield one `EndpointOption` labelled `label`, after the built-in entries in the given order. Its URL is the trimmed base plus `path`; for `WEBSOCKET` the base scheme `http:`/`https:` becomes `ws:`/`wss:`. A route whose path breaks the `model-custom-routes` path rule, or whose URL equals an earlier entry's URL, SHALL be skipped.

#### Scenario: HTTP route gets a cURL snippet with its method and example

- **WHEN** the base is `https://dial.example.com/` and a route is `{ label: 'OpenRouter', method: 'POST', path: '/v1/chat/completions', requestExample: { model: 'gpt-4o', messages: [{ role: 'user', content: 'Hello' }] } }`
- **THEN** its entry URL is `https://dial.example.com/v1/chat/completions`
- **AND** its single cURL snippet is `curl -X POST` with the shell-quoted URL, `-H 'Api-Key: <key>'`, `-H 'Content-Type: application/json'` and `-d` with the shell-quoted `JSON.stringify` of the example

#### Scenario: HTTP route without an example sends no body

- **WHEN** a route is `{ label: 'Status', method: 'GET', path: '/v1/status?verbose=true' }`
- **THEN** its cURL snippet uses `-X GET`, the URL with its query, and the `Api-Key` placeholder, with no `Content-Type` header and no `-d` argument

#### Scenario: WebSocket route shows a ws URL and no snippet

- **WHEN** the base is `https://dial.example.com` and a route is `{ label: 'Realtime', method: 'WEBSOCKET', path: '/openai/realtime?deployment=gpt-4o' }`
- **THEN** its entry URL is `wss://dial.example.com/openai/realtime?deployment=gpt-4o`, and it has no snippets, so Connect shows only the copyable URL for it
- **AND** with base `http://localhost:8080` the URL is `ws://localhost:8080/openai/realtime?deployment=gpt-4o`

#### Scenario: Base-relative custom routes

- **WHEN** the host supplies no external Core base
- **THEN** an HTTP route's URL and a WebSocket route's URL are both its `path` unchanged

#### Scenario: Unsafe or colliding routes are skipped

- **WHEN** the routes include `path: '//evil.example/v1'`, `path: 'https://evil.example'`, `path: '/a/../b'`, a `POST` and a `GET` route both with `path: '/v1/chat/completions'`, and a route with `path: '/openai/v1/responses'` while `hasResponsesApi` is `true`
- **THEN** the first three are skipped, only the first `/v1/chat/completions` route yields an entry, and the `/openai/v1/responses` route is skipped because the built-in Responses entry already has that URL
- **AND** every entry URL is unique, so `ApiDetails` keeps one selectable item per URL

#### Scenario: Hostile route values stay inert

- **WHEN** a route's path contains `'`, `$(id)`, `"` and percent-encoded characters, and its example contains quotes, backslashes and newlines
- **THEN** the copied cURL snippet is valid shell whose URL and body arguments are single inert arguments, and the body parses back to the original example

#### Scenario: Selecting a custom route swaps endpoint and snippet

- **WHEN** a model's Connect tab lists Chat Completions and an `OpenRouter` custom route and the user selects `OpenRouter` with keyboard or touch
- **THEN** the displayed URL and the copyable snippet are both the custom route's values, copying is announced through the existing polite live region, and the layout keeps its logical (RTL-safe) spacing with LTR URL and code content on mobile, tablet and desktop
