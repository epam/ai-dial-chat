# catalog-connect-action Specification

## Purpose

A Connect tab in the catalog details panel exposing MCP endpoint details for toolsets and MCP-capable applications, and OpenAI-compatible generation endpoint details (Chat Completions / Responses) for models and applications that support them.

## Requirements

### Requirement: `libs/catalog` renders Connect as a details-panel tab

`libs/catalog`'s `DetailsPanel` (`Details/DetailsPanel.tsx`) SHALL render a `Connect` tab in the item details tab row (alongside `About`/`Overview`/`Pricing`/`Limits`/`Tools`), driven purely by data: the tab appears whenever `item.details?.api` is "connectable" per `hasConnectableApi(api)`, positioned last in the tab row regardless of the item's `type` and regardless of which other tabs are present.

`hasConnectableApi(api)` SHALL return `true` when `api?.resource?.endpointUrl != null` OR `api?.endpoints` is a non-empty array, and `false` otherwise. A resource identifier alone (a model's or application's `resource.modelId` with no `endpointUrl` and no `endpoints`) has nothing to connect to, so it gets no `Connect` tab. The rule is expressed in data, not in `item.type`, so the lib stays type-agnostic; the app decides which items carry a connectable `api`.

There is no standalone `Connect` button or popover component. `Details/Header/ConnectButton/` and any app-level `ConnectPopoverContainer` SHALL NOT exist; Connect is reached exclusively by selecting the tab.

Selecting the `Connect` tab SHALL render `ApiDetails` (`Details/ApiDetails.tsx`) with `api={item.details.api}`. `ApiDetails` SHALL render, in order, whichever of the following sections the data provides:
- A `Resource` section (`TableView`) when `api.resource?.modelId` is set.
- A single copyable endpoint code block (`MarkdownCodeBlock`, `hideDownload`) when `api.resource?.endpointUrl` is set and `api.endpoints` is empty.
- An `Endpoint` section driving one `MarkdownCodeBlock` per selected endpoint, plus that endpoint's own code snippets, when `api.endpoints` is non-empty.
- A legacy top-level `Code snippet` section when `api.endpoints` is empty and `api.snippets` is non-empty.
- `Request example` and `Response schema` sections when `api.requestExample` / `api.responseSchema` are set.

Endpoint choices are keyed by their position in `api.endpoints`, never by URL, so two entries with the same URL (for example GET and POST on one path) stay separately selectable. A selector (`InlineSelect`) is rendered in a code block's header **only when there is more than one option** to switch between — more than one entry in `api.endpoints`, or more than one snippet language. With exactly one option the header shows that option's plain label instead, because a single-option select's chevron reads as a broken collapse toggle.

None of these sections render a download action; every `MarkdownCodeBlock` instance passes `hideDownload`.

`ItemDetailsTexts` SHALL gain `tabConnectLabel?: string` (default `'Connect'`) for the tab label, plus the existing `ApiDetails` label props (`apiResourceSectionLabel`, `apiSnippetSectionLabel`, `apiModelIdLabel`, `apiEndpointLabel`, `apiEndpointSectionLabel`, `apiRequestExampleLabel`, `apiResponseSchemaLabel`, `copyCodeAriaLabel`). Every one of these SHALL be forwarded by `DetailsPanel` to `ApiDetails` — a label the panel declares but never forwards leaves the section heading on its hardcoded English default.

`libs/catalog` SHALL NOT import or reference any DIAL Core URL, environment/config value, generated API client, or app-owned MCP-support rule — `item.details.api` is the only integration point the lib consumes for this feature; the app decides what data (if any) to populate it with.

**Feature flag:** Not gated.

**RTL impact:** Sections use `text-start`/logical spacing consistent with the rest of the details panel; no directional icons.

**i18n impact:** `tabConnectLabel` default `'Connect'` is a lib-level default string; the consuming app supplies the localized value through `texts.tabConnectLabel`, reusing the shared `Connect` button/tab key rather than a feature-scoped key.

**Accessibility:** The tab follows the same `Tabs` keyboard/ARIA behavior as every other details tab (`role="tab"`/`aria-selected` provided by `Tabs`). The copy action on each code block announces its "copied" feedback via `MarkdownCodeBlock`'s existing `aria-live="polite"` region; the button's own label stays stable.

#### Scenario: Connect tab renders last when an endpoint URL is present

- **WHEN** `item.details?.api?.resource?.endpointUrl` is set
- **THEN** the `Connect` tab renders as the last tab, after `About`/`Overview`/`Pricing`/`Limits`/`Tools` (whichever of those are also present for that item)

#### Scenario: Connect tab renders last when a non-empty endpoint list is present

- **WHEN** `item.details?.api?.resource?.endpointUrl` is absent but `item.details?.api?.endpoints` has one or more entries
- **THEN** the `Connect` tab renders as the last tab, exactly as it would with an `endpointUrl`

#### Scenario: Connect tab is absent when api data is not supplied

- **WHEN** `item.details?.api` is `undefined`
- **THEN** no `Connect` tab renders for that item

#### Scenario: Connect tab is absent for a model or application with no connectable endpoint

- **WHEN** `item.details.api` holds only `resource.modelId`, with no `resource.endpointUrl` and an absent or empty `endpoints` array
- **THEN** no `Connect` tab renders for that item, and selecting the tab is impossible

#### Scenario: Single endpoint renders one copyable code block

- **WHEN** `api.resource.endpointUrl` is set and `api.endpoints` is empty or absent
- **THEN** `ApiDetails` renders one `MarkdownCodeBlock` containing that URL, with no endpoint selector

#### Scenario: Multiple endpoints render a selector

- **WHEN** `api.endpoints` has more than one entry
- **THEN** `ApiDetails` renders an inline-select trigger; selecting a different endpoint swaps the displayed URL and that endpoint's own snippets

#### Scenario: Endpoints that share a URL stay separately selectable

- **WHEN** `api.endpoints` holds `Upload file` and `List files`, both with URL `https://dial.example.com/v1/files` and different snippets
- **THEN** selecting `List files` shows its own snippet, and the selector names `List files` as the current choice

#### Scenario: A single endpoint renders a plain title, not a selector

- **WHEN** `api.endpoints` has exactly one entry
- **THEN** the code block header shows that endpoint's label as plain text and no inline-select trigger is rendered

#### Scenario: A single snippet language renders a plain title, not a selector

- **WHEN** a snippet section has exactly one language (for example the toolset/application cURL snippet)
- **THEN** the code block header shows that language's display name (e.g. `cURL`) as plain text and no inline-select trigger is rendered

#### Scenario: Label defaults to "Connect" when no text override is supplied

- **WHEN** `texts.tabConnectLabel` is not supplied
- **THEN** the tab label renders as `'Connect'`

---

### Requirement: `apps/chat` supplies Connect API data for toolsets and MCP-capable applications

`onFetchDetails` of `useCatalogItemDetails` (`libs/chat-hooks/src/catalog/useCatalogItemDetails.ts`) SHALL resolve the item's MCP resource kind with `resolveMcpResourceKind(item.type, item.supportsMcp)` and, when it is not `null`, override the fetched `api` field with `buildConnectApi(dialCoreExternalUrl ?? '', item.id, kind)`. The kind is:
- `McpResourceKind.Toolset` when the item's `type` is `CatalogEntityType.Toolset`,
- `McpResourceKind.Application` when the item's `type` is `CatalogEntityType.Agent` AND its `supportsMcp` field is `true`,
- `null` otherwise.

`apps/chat` supplies the inputs: `useCatalogItems` (`apps/chat/src/hooks/useCatalogItems/useCatalogItems.ts`) passes `dialCoreExternalUrl`, memoized host-translated `deploymentConnectLabels`, `activeLocale` (its active i18n `language`) and `primaryLocale` (`PRIMARY_LOCALE` from `apps/chat/src/utils/locale.ts`) into `useCatalogItemDetails`, and `CatalogView` only forwards the resulting `onFetchDetails` to `Catalog`; it has no `handleFetchDetails` of its own. `activeLocale` and `primaryLocale` are optional string options of `useCatalogItemDetails` and dependencies of `onFetchDetails`, so a language change produces a new callback and refetched details resolve route names in the new language. The lib hardcodes no locale.

The kind selects the URL shape: toolsets get `/v1/toolset/{id}/mcp`, MCP-capable applications get `/v1/deployments/{id}/mcp`. The two are not interchangeable — building an application's endpoint from the toolset shape yields a URL DIAL Core does not serve.

For every other item whose resolved entity type is `MODEL` or `AGENT`, `onFetchDetails` SHALL additionally call `buildDeploymentConnectApi(dialCoreExternalUrl ?? '', item.id, { hasChatCompletion, hasResponsesApi, hasAnthropicMessages }, deploymentConnectLabels, customRoutes)` (see the requirement below) using that item's mapped `capabilities.hasChatCompletion`/`capabilities.hasResponsesApi`/`capabilities.hasAnthropicMessages`, and use the result in place of `mapEntityDetailsToCatalogDetails`'s `api` whenever it is non-`undefined` (i.e. whenever at least one of the three flags is `true` or at least one custom route yields an entry). For a `MODEL`, `customRoutes` is the model entity details' custom routes, each with its `LocalizedText` name resolved to a label by `resolveLocalizedText(name, activeLocale ?? '', primaryLocale ?? '')` (`libs/chat-hooks/src/shared/locale.ts`), so without host locales the route's first name is used; an `AGENT` passes none. This makes Models and non-MCP Applications that support Chat Completions, Responses and/or Anthropic Messages, and Models that declare custom routes, satisfy the Connect tab's gate via `endpoints`, even though they carry no `resource.endpointUrl`.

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

---

### Requirement: MCP endpoint URL helper

`libs/chat-hooks/src/catalog/mcp-endpoint-url.ts` SHALL provide a URL-building utility, exported from `@epam/ai-dial-chat-hooks`, that composes an MCP endpoint URL from a DIAL Core external base URL and an entity id. It is host-agnostic — the base URL is always passed in, never read from configuration here — so any DIAL-Core-backed host can reuse it. The utility SHALL:

- Trim exactly one trailing `/` from the base URL, if present.
- Split the entity id on `/` and encode each segment independently: decode the segment defensively first (ignoring decode failures, keeping the raw segment), then re-encode with `encodeURIComponent` — matching the segment-handling behavior of `apps/chat-api/src/common/utils/encode-dial-path.ts`. This means:
  - A literal `%2F` already present inside one segment (i.e., not a `/` path separator) is preserved rather than being treated as introducing an extra path segment.
  - A segment already containing an encoded character (e.g. `%20` for a space) is not double-encoded.
- Expose `buildToolsetMcpUrl(baseUrl, id)` returning `` `${trimmedBaseUrl}/v1/toolset/${encodedId}/mcp` `` and `buildApplicationMcpUrl(baseUrl, id)` returning `` `${trimmedBaseUrl}/v1/deployments/${encodedId}/mcp` ``, both built on the one shared segment-encoder.
- Expose a `McpResourceKind` string enum from that same module (members `Toolset = 'toolset'` and `Application = 'application'`) and `resolveMcpResourceKind(type, supportsMcp)` returning the kind for a catalog item or `null` when the item exposes no MCP endpoint.
- Expose `buildConnectApi(baseUrl, id, kind)` returning a `CatalogItemApiDetails` (per the requirement above) built from the URL builder the kind maps to, selected through a `Record<McpResourceKind, …>` lookup so adding a kind is a compile-time change. `kind` is required — there is no default, so a new call site cannot silently inherit the toolset shape. The catalog details panel is not the only consumer: the toolset editor renders the same endpoint through these builders, which is exactly why the shape must be chosen explicitly.

**Feature flag:** Not gated. **RTL impact:** None (URL string, not rendered UI). **i18n impact:** None.

#### Scenario: Trailing slash is trimmed from the base URL

- **WHEN** `buildToolsetMcpUrl('https://dial.example.com/', 'toolsets/public/search-tool')` is called
- **THEN** the result does not contain a double slash between the base URL and `/v1/toolset/`

#### Scenario: Path segments are encoded independently

- **WHEN** `buildApplicationMcpUrl('https://dial.example.com', 'applications/public/my app')` is called
- **THEN** the space in the last segment is encoded (e.g. `%20`) without affecting the `/` separators between segments

#### Scenario: Already-encoded space is not double-encoded

- **WHEN** an id segment already contains `%20`
- **THEN** the output contains a single `%20` for that character, not `%2520`

#### Scenario: Literal %2F inside a segment is preserved

- **WHEN** an id segment contains a literal `%2F` (not intended as a path separator)
- **THEN** the output for that segment still contains `%2F` and is not further split into an extra path segment

#### Scenario: Toolset URL shape

- **WHEN** `buildToolsetMcpUrl(baseUrl, id)` is called
- **THEN** the result matches `` `${trimmedBaseUrl}/v1/toolset/${encodedId}/mcp` ``

#### Scenario: Application URL shape

- **WHEN** `buildApplicationMcpUrl(baseUrl, id)` is called
- **THEN** the result matches `` `${trimmedBaseUrl}/v1/deployments/${encodedId}/mcp` ``

#### Scenario: buildConnectApi shape follows the resource kind

- **WHEN** `buildConnectApi(baseUrl, id, McpResourceKind.Toolset)` is called
- **THEN** the result's `resource.endpointUrl` equals `buildToolsetMcpUrl(baseUrl, id)`, and `snippets` contains exactly one `CodeLanguage.Curl` entry referencing that same URL
- **WHEN** `buildConnectApi(baseUrl, id, McpResourceKind.Application)` is called
- **THEN** the result's `resource.endpointUrl` equals `buildApplicationMcpUrl(baseUrl, id)`, and the cURL snippet references that same URL

#### Scenario: resolveMcpResourceKind maps item type to URL shape

- **WHEN** `resolveMcpResourceKind` is called with `CatalogEntityType.Toolset`, with `CatalogEntityType.Agent` + `supportsMcp: true`, with `CatalogEntityType.Agent` + `supportsMcp: false`, and with `CatalogEntityType.Model`
- **THEN** it returns `McpResourceKind.Toolset`, `McpResourceKind.Application`, `null`, and `null` respectively

---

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

---

### Requirement: `CatalogItem` carries a host-neutral MCP-support flag

`CatalogItem` (`libs/catalog/src/models/catalog-item.ts`) SHALL gain an optional field `supportsMcp?: boolean`, documented as "Whether this application supports the MCP protocol; only meaningful for `Application` items." `libs/catalog` SHALL NOT interpret this field beyond exposing it — the Connect-data decision based on it lives entirely in `apps/chat` (see the requirement above).

`mapDeploymentToCatalogItem` (`libs/chat-hooks/src/catalog/map-deployment-to-catalog-item.ts`) SHALL set `supportsMcp: deployment.features?.mcp === true`. `mapToolsetToCatalogItem` SHALL NOT set `supportsMcp` (toolsets get Connect data gated on `type === Toolset` alone, not on this flag).

**Feature flag:** Not gated. **RTL impact:** None. **i18n impact:** None.

#### Scenario: Application deployment with features.mcp true maps to supportsMcp true

- **WHEN** `mapDeploymentToCatalogItem` is called with a `DeploymentItemDto` whose `features.mcp` is `true`
- **THEN** the resulting `CatalogItem.supportsMcp` is `true`

#### Scenario: Application deployment with features.mcp absent maps to supportsMcp false

- **WHEN** `mapDeploymentToCatalogItem` is called with a `DeploymentItemDto` whose `features` is `undefined` or whose `features.mcp` is absent
- **THEN** the resulting `CatalogItem.supportsMcp` is `false`

---

### Requirement: Messages connections preserve generic presentation and host ownership

Catalog SHALL render the resolved API data it receives, not interpret a model ID/provider, read host configuration, construct Core URLs, access credentials or call an API client. The host/integration boundary SHALL provide resolved endpoint values and snippets. Extending the explicitly requested existing non-rendering DIAL helper in chat-hooks SHALL NOT introduce app context, environment, session, routing or SDK-setup dependencies, nor authorize such knowledge in catalog.

For mixed API model details, selecting Anthropic Messages SHALL replace both the displayed endpoint and example with its own values. For Messages-only details, Connect SHALL remain visible and show the single endpoint's plain title instead of an unnecessary selector. Code blocks SHALL remain copy-only and SHALL announce successful copying through the existing mounted polite live region with a stable accessible copy-button label. The request example SHALL contain the selected deployment ID, required fields and a caller-owned DIAL key placeholder; no catalog/server/provider key or upstream header SHALL be included.

The detail-fetch state remains owned by `useCatalogItemDetails` in `libs/chat-hooks/src/catalog/useCatalogItemDetails.ts`; endpoint selection remains in `ApiDetails` in `libs/catalog/src/components/Details/ApiDetails.tsx`. No new context, persisted selection, network request, telemetry event or feature flag SHALL be added. Existing loading/error handling and the no-supported-endpoint hidden-tab state SHALL be preserved.

The same actions and content SHALL remain reachable through keyboard and touch on mobile, tablet and desktop detail surfaces, with WCAG 2.1 AAA as the target. RTL SHALL retain logical spacing and existing control behavior; URLs/code syntax SHALL NOT be corrupted by direction handling. Existing responsive menu/drawer boundaries SHALL remain unchanged.

#### Scenario: Selecting Messages swaps its endpoint and snippet together

- **WHEN** a user chooses Anthropic Messages from a mixed-API Connect selector
- **THEN** the displayed URL and copied request example are both the Messages values for the selected deployment

#### Scenario: Messages-only model keeps the tab and plain title

- **WHEN** a model's only resolved endpoint is Anthropic Messages
- **THEN** Connect is visible, the endpoint title is plain Anthropic Messages text and no endpoint-choice selector is rendered

#### Scenario: Copying uses the existing accessible feedback

- **WHEN** the user copies the Messages URL or snippet using its labeled copy control
- **THEN** the full value reaches the clipboard and success is announced through the existing polite live region, without adding a download action

#### Scenario: Responsive and RTL details retain equivalent actions

- **WHEN** Messages-only and mixed API details are rendered in mobile/tablet/desktop and RTL contexts
- **THEN** endpoint selection and copying remain reachable, labels are readable, and the URL/request content is unchanged

#### Scenario: No advertised supported generation API leaves no fabricated tab

- **WHEN** details have no supported generation API and only a model identifier as API data
- **THEN** Connect remains hidden under the existing generic endpoint-data gate

---

### Requirement: Generation API option labels are supplied by the host

The integration SHALL accept optional `DeploymentConnectLabels` with chatCompletions, responses and `anthropicMessages` fields, defaulting to Chat Completions, Responses and Anthropic Messages. Hosts SHALL be able to override every displayed API option through these labels. The labels SHALL be threaded through the details hook to the builder, exported as part of its public contract and not resolved through i18n inside a lib.

`apps/chat` SHALL populate the three fields through t() and enum keys `catalog.details.api.chatCompletions`, `catalog.details.api.responses` and `catalog.details.api.anthropicMessages` in `apps/chat/src/constants/i18n-keys/catalog.ts`, re-exported by `apps/chat/src/constants/translation-keys.ts`. The labels object SHALL be memoized so stable host inputs preserve the existing `onFetchDetails` callback stability.

#### Scenario: The host overrides every generation option

- **WHEN** the host supplies translated labels for all three generation APIs
- **THEN** the mixed selector and single-endpoint title use those labels rather than hardcoded English names

#### Scenario: Existing hosts keep English defaults

- **WHEN** a host calls the existing helper/hook without a labels object
- **THEN** existing OpenAI entry labels remain unchanged and Messages uses its English default when supported

---

### Requirement: Model custom routes become Connect endpoints

Each custom route passed to `buildDeploymentConnectApi` (`{ label, method, path, requestExample? }`) SHALL yield one `EndpointOption` labelled `label`, after the built-in entries in the given order. Its URL is the trimmed base plus `path`; for `WEBSOCKET` the base scheme `http:`/`https:` becomes `ws:`/`wss:`. A route whose path breaks the `model-custom-routes` path rule SHALL be skipped; routes that share a URL are all listed.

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

#### Scenario: Unsafe routes are skipped and shared URLs are kept

- **WHEN** the routes include `path: '//evil.example/v1'`, `path: 'https://evil.example'`, `path: '/a/../b'`, a path of 2049 characters, a `POST` and a `GET` route both with `path: '/v1/chat/completions'`, and a route with `path: '/openai/v1/responses'` while `hasResponsesApi` is `true`
- **THEN** the first four are skipped, and both `/v1/chat/completions` routes and the `/openai/v1/responses` route yield entries after the built-in Responses entry
- **AND** `ApiDetails` keeps every entry separately selectable, because it keys endpoint choices by position

#### Scenario: Hostile route values stay inert

- **WHEN** a route's path contains `'`, `$(id)`, `"` and percent-encoded characters, and its example contains quotes, backslashes and newlines
- **THEN** the copied cURL snippet is valid shell whose URL and body arguments are single inert arguments, and the body parses back to the original example

#### Scenario: Selecting a custom route swaps endpoint and snippet

- **WHEN** a model's Connect tab lists Chat Completions and an `OpenRouter` custom route and the user selects `OpenRouter` with keyboard or touch
- **THEN** the displayed URL and the copyable snippet are both the custom route's values, copying is announced through the existing polite live region, and the layout keeps its logical (RTL-safe) spacing with LTR URL and code content on mobile, tablet and desktop
