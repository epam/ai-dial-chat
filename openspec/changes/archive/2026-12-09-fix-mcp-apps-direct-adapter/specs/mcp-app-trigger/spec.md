# Spec Delta

## MODIFIED Requirements

### Requirement: Real MCP App tools are discovered per-deployment via `tools/list`, keyed by tool name

**Revised** (supersedes the original `Stage.mcp_app` design — see `design.md` D5, third revision). DIAL Core does not attach a UI resource reference to individual stages/tool-call results; the UI resource is a property of the **tool's declaration**, returned by the MCP `tools/list` method as `_meta.ui.resourceUri`. `libs/chat-hooks`'s `useMcpAppTools(client, deployment, messages, toolsets)` SHALL, whenever `deployment.features.mcp === true` and `deployment.type` is `'toolset'` or `'application'`, call `client.listAppTools` (`createMcpAppsApiClient`, backed by `apps/chat-api`'s `GET /api/v1/toolsets/mcp-apps/tools`) and keep the full list of matching tools as `McpAppToolRef[]`, each `{ toolsetId: string; resourceUri: string; toolName: string; mcpToolName: string; kind: McpDeploymentKind; discovery: McpAppToolDiscovery; requiredArguments?: string[] }`.

`McpAppToolRef.kind` mirrors `deployment.type` at discovery time (`'toolset'` for a toolset deployment, `'application'` for an application). It is passed through `client.callTool` and forwarded as `McpAppToolCallRequestDto.kind` to `apps/chat-api`, which uses it to select the correct Core MCP proxy prefix for `tools/list`/`tools/call` (`/v1/toolset/{id}/mcp` vs `/v1/deployments/{id}/mcp` — see `design.md` D4).

**Added** (tasks.md item 14.6). `McpAppToolRef.discovery` SHALL be `'direct'` for every tool this requirement's direct-discovery source yields — `kind` only says which MCP proxy route to use, not whether the active deployment IS the MCP server. The indirect-discovery source below SHALL always set `discovery: 'indirect'`. `resolveMcpAppToolResult`'s live-call gate keys off `discovery`, not `kind`.

**Added** (issue 10222). A direct ref SHALL also carry the tool's required argument names, as listed by the tool's `inputSchema.required`, when the listing provides them. Refs of other discovery kinds do not need them.

`libs/chat-shared`'s `Stage` interface SHALL NOT carry an `mcp_app` field — there is no per-stage UI resource reference in the actual DIAL Core contract, so no such field is populated or read anywhere in the codebase.

#### Scenario: Deployment without MCP support yields no tool refs

- **WHEN** `deployment.features.mcp` is not `true`
- **THEN** the direct-discovery source yields no tool refs and issues no request

#### Scenario: Deployment with MCP support and UI-capable tools yields their refs

- **WHEN** `deployment.features.mcp === true` and Core's `tools/list` response includes a tool with `_meta.ui.resourceUri: 'ui://widget/1'`
- **THEN** `useMcpAppTools` returns an array including `{ toolsetId, resourceUri: 'ui://widget/1', toolName: <that tool's name> }`

#### Scenario: A direct ref carries the tool's required arguments

- **WHEN** the deployment's `tools/list` lists a UI tool whose `inputSchema.required` is `['query']`
- **THEN** its direct ref carries the required argument names `['query']`

---

### Requirement: `useOpenMcpAppCanvas` hook opens the canvas for a discovered tool's UI resource

**Revised twice** (supersedes the `Stage`-keyed signature, and the earlier no-cache/`displayMode: 'inline'` version — see `design.md` D5 third revision, D11, D12). `libs/chat-hooks/src/mcp-apps/useOpenMcpAppCanvas/useOpenMcpAppCanvas.ts`'s `useOpenMcpAppCanvas(cache, hostAdapter, labels, onBeforeOpen?)` SHALL accept a shared `McpAppResponseCache` (see the response-cache requirement below), an `McpAppHostAdapter` (supplying `sandboxUrl`, `hostContext`, `hostInfo`, `fetchResourceHtml`, and `callTool`), `UseOpenMcpAppCanvasLabels` (`forbiddenErrorLabel`, `loadErrorLabel`), and an optional `onBeforeOpen` callback, and expose `openMcpAppCanvas(match: McpAppToolRef, canvasKey?: string, toolCall?: McpAppToolCallSeed, forceReload = false): Promise<boolean>`, following the `openCanvas`/`AttachmentCanvasContext` pattern already used by `useOpenAttachmentCanvas`.

The `hostContext` comes from the adapter, which `ConversationView` builds with the app's `useMcpAppHostAdapter('fullscreen')` on top of the shared `useMcpAppHostContext('fullscreen', …)` (see below) — **not** `'inline'`; the canvas is the full-width, take-over-the-panel presentation, and `'inline'` is reserved for the message-body preview (previous requirement).

Steps:

1. Return `false` immediately if `hostAdapter.sandboxUrl` is `null` (the app adapter passes `config.mcpAppSandboxUrl` from `AppConfigContext` once config is ready, see `mcp-app-sandbox-proxy`) — no sandbox proxy deployed/configured means this feature cannot render safely, same "absence isn't failure" posture as `mcp_apps.domain_override`.
2. Call `onBeforeOpen?.()` synchronously, then `openCanvasLoading(title, canvasKey)`. The hook has no opinion on other panels: `ConversationView` passes `closeSourcesPanel` as `onBeforeOpen` (the canvas and the sources panel replace each other, as for every other canvas trigger in the `canvas` capability; the navigation sidebar is left as the user set it).

**Revised** (tasks.md item 18.2): `title` is `match.mcpToolName` — the matched tool's real name — not the fixed `AttachmentCanvasI18nKeys.McpAppTitle` string used previously. The panel header now shows which tool the mounted app corresponds to instead of a generic "MCP App" label (the inline preview's own header strip shows no title, see the requirement above). `UseOpenMcpAppCanvasLabels`/`McpAppCanvasLabels` no longer carries a `title` field — it was the sole reader of that translation key, which is removed. **Further revised**: once the mounted app completes its `ui/initialize` handshake (`McpAppCanvasRenderer`'s `onAppInfo`, see `mcp-app-canvas`), `AttachmentCanvas` prepends the app's declared name/version before `fileName` in the panel title, app name (inherits the panel title's own size), app version (`dial-caption-text text-secondary`, smaller), a small vertical divider (not a text character, `text-secondary`), then `fileName` (same size as the app name).
3. Compute `seedKey = computeMcpAppSeedKey(toolCall)`. The fresh fetch is `fetchResourceHtml(match.toolsetId, match.resourceUri)` and `resolveMcpAppToolResult(match, toolCall, callTool)` (D10's live-re-call workaround) run in parallel. When `canvasKey` is set and `forceReload` is not, it goes through `cache.getOrFetch(canvasKey, seedKey, fetchFresh)`, which returns a fresh cache hit, joins an in-flight fetch for the same key and seed (e.g. the inline preview still loading), or runs the fetch and stores the result. Otherwise it fetches directly and, when `canvasKey` is set, writes the result with `cache.set(canvasKey, {html, toolResult}, seedKey)`.

**Revised four times** (issue 10222 for the direct branch; tasks.md items 14.3, 14.6, and 14.7, fixing missing initial data first for a self-hosted app such as a quick app that is itself the MCP server, then for a quick app only discoverable *indirectly*). `resolveMcpAppToolResult` calls live whenever **either** condition holds:
- `match.discovery === 'direct'` and the Direct adapter allows the re-call (see the Direct re-call requirement below): the seed carries real, not display-derived, arguments and they include every argument the tool lists as required. The call passes exactly those arguments. A direct match that the Direct adapter does not allow is not re-called and keeps `seed?.toolResult`; or
- `seed?.toolInput != null` — a `discovery: 'indirect'` match whose `toolName` was matched against a *real* tool call actually seen in `custom_content.state` (the per-message-matching requirement's name-match branch), so the exact `toolsetId`/args to re-call are confirmed, not guessed.

It returns `seed?.toolResult` unresolved for a `'configured'` match, an indirect match with no seed (a case `findMcpAppForMessage` no longer produces) and a direct match the Direct adapter does not allow, and retries an attempted live call once, after a randomized delay of 500–1000 ms, if it throws; it falls back to `seed?.toolResult` only when the retry throws too.
4. On success, build an `McpAppCanvasContent` with `html`, `sandboxUrl` (from the adapter), `toolInput: toolCall?.toolInput`, `toolResult` (from step 3), `hostContext` (the `'fullscreen'` `McpUiHostContext` above), `hostInfo`, `onToolCall` bound to `hostAdapter.callTool(match.toolsetId, name, args, match.kind)` (the app's adapter forwards it to `mcpAppsApiClient` from `apps/chat/src/server-api/mcp-apps.ts`, which POSTs to the tool-call-forwarding endpoint), `onRequestDisplayMode` bound to a callback that closes the canvas (`closeCanvas()`) and answers `'inline'` when the requested mode is `'inline'`, and answers `'fullscreen'` (keeping the canvas) otherwise — see the display-mode requirement in `mcp-app-canvas` — and `onReload` bound to a closure that invalidates the cache entry (`cache.invalidate(canvasKey)`) and re-invokes `openMcpAppCanvas` with `forceReload: true`. Call `openCanvas(content, title, canvasKey)` and return `true`.
5. On failure (the fetch or tool resolution throws), keep the canvas open and call `openCanvas` with an `ErrorCanvasContent` (`errorType: AttachmentErrorType.Forbidden` with `labels.forbiddenErrorLabel` when the error is an `McpAppResourceFetchError` with status `403`, otherwise `AttachmentErrorType.LoadFailed` with `labels.loadErrorLabel`), titled `match.mcpToolName`, and return `false`. It does not call `closeCanvas()`.

`useMcpAppHostContext(displayMode: 'inline' | 'fullscreen', params: McpAppHostContextParams)` (`libs/chat-hooks/src/mcp-apps/useMcpAppHostContext/useMcpAppHostContext.ts`) is the single source of the `McpUiHostContext` (imported from `@mcp-ui/client`) both the canvas and the inline preview build from. It reads no app context itself: `theme`, `mcpAppTheme`, `locale`, `mcpAppUserAgent`, and optional `availableDisplayModes` arrive through `params`, which `apps/chat/src/hooks/attachment/useMcpAppHostAdapter.ts` fills from `AppConfigContext`, `ThemeContext`, and `i18n`. It is populated as follows — this is the UI context delivered to the View during `ui/initialize`:
   - `theme`: `mcpAppTheme ?? theme` (the app passes `config.mcpAppTheme` and `ThemeContext`'s `currentTheme`) — admin override when set, otherwise the user's active theme.
   - `locale`: `i18n.language` — the active BCP 47 locale tag.
   - `timeZone`: `Intl.DateTimeFormat().resolvedOptions().timeZone` — the user's IANA timezone.
   - `userAgent`: `mcpAppUserAgent ?? navigator.userAgent` — admin-configurable host identifier (`MCP_APP_USER_AGENT` env var, from `AppConfigContext.config.mcpAppUserAgent`); **further revised** (`design.md` D21): falls back to the browser's own `navigator.userAgent` when unset, not a fixed `'ai-dial-chat'` string.
   - `platform`: `'web'` — static platform type.
   - `displayMode`: the caller-supplied `'inline'` or `'fullscreen'` — `'fullscreen'` for `useOpenMcpAppCanvas`, `'inline'` for `useMcpAppInlinePreview`.
   - `availableDisplayModes`: the display modes the host can switch the app between via `ui/request-display-mode` — defaults to `['inline', 'fullscreen']` (the compact inline preview and the full-width canvas), host-overridable through `McpAppHostContextParams.availableDisplayModes`. A well-behaved app checks this before requesting a mode switch.
   - `styles.variables`: built by reading each name in the hook's local `MCP_UI_CSS_VAR_KEYS` list (the standardized `McpUiStyleVariableKey` names) from `getComputedStyle(document.documentElement)` (calling `getPropertyValue(key).trim()`) and omitting keys whose resolved value is the empty string. The app SHALL define CSS variables with the exact `McpUiStyleVariableKey` names (e.g. `--color-background-primary`, `--color-text-primary`, …) mapped from its own design-token system in a global stylesheet, so that this read produces a complete set of theme values for the hosted View. `McpUiStyleVariableKey` is the union type of all standardized MCP UI CSS variable names (backgrounds, text, borders, rings, typography, border-radius/width, shadows); the value is typed from `McpUiHostContext['styles']['variables']`.
   - `styleExtensions`: a custom field outside the MCP Apps standard, `{ variables: Record<string, string> }`, because `styles.variables` accepts only the standardized names. Built by reading the hook's local `MCP_APP_STYLE_EXTENSION_NAMES` (`button-radius`, `button-radius-small`, the `button-primary-gradient-*` stops for rest, hover and active, and `button-primary-text`) from `getComputedStyle(document.documentElement)` as `--mcp-ext-<name>` and sending each non-empty value under `--<name>`. The app defines the `--mcp-ext-*` variables in `apps/chat/src/styles/mcp-app-ui-vars.scss`. An app that does not know the field ignores it.

**Added** (`design.md` D21): `apps/chat/src/hooks/attachment/useMcpAppHostAdapter.ts` passes `{ name: config.mcpAppHostName ?? 'ai-dial-chat', version: config.appVersion ?? undefined }` as the fifth `hostInfo` argument (`mcpAppHostName` is the client config value of the `MCP_APP_HOST_NAME` env var, `null` when unset) to `@epam/ai-dial-chat-hooks/mcp-apps`'s `useMcpAppHostAdapter` — this is the host's own identity, distinct from `hostContext`, delivered during the same `ui/initialize` handshake (the second positional argument to `@mcp-ui/client`'s `AppBridge` constructor). It flows through `McpAppHostAdapter.hostInfo` → `McpAppCanvasContent.hostInfo` (both the canvas's and the inline preview's built content) → `McpAppCanvasRenderer`/`useMcpAppBridge`, which falls back to a generic `{ name: 'MCP-UI Host', version: '1.0.0' }` identity when a caller omits it (see `mcp-app-canvas`).

For the canvas specifically (`displayMode: 'fullscreen'`), `McpAppCanvasRenderer` additionally watches its own root element with a `ResizeObserver` and merges the live pixel size into `hostContext.containerDimensions` before it reaches `AppRenderer` — every resize of the canvas panel sends a live `ui/notifications/host-context-changed` message to the mounted app — and forces its iframe to `100%`/`100%` width/height via CSS so it fills the panel instead of sizing to the app's own reported content size (which is reserved for the inline preview). See `design.md` D12.

`ConversationView.tsx` SHALL create one `McpAppResponseCache` (`useMcpAppResponseCache(conversation.id)`) and pass it, with `useMcpAppHostAdapter('fullscreen')`, the translated labels, and the panel-closing `onBeforeOpen`, to `useOpenMcpAppCanvas`, and pass `openMcpAppCanvas` as the `onOpenApp` prop to `ConversationMessageItem`, which uses it (per the trigger requirement above) to build the inline preview's expand-button `onClick` handler. Nothing calls it automatically (see the no-auto-open requirement above).

**Memoization:** `openMcpAppCanvas` SHALL be wrapped in `useCallback`, matching `useOpenAttachmentCanvas`'s existing hooks.

**i18n:** the hook calls no `t()`; `ConversationView` passes `forbiddenErrorLabel: t(AttachmentCanvasI18nKeys.McpAppForbiddenErrorLabel)` and `loadErrorLabel: t(AttachmentCanvasI18nKeys.McpAppLoadErrorLabel)`, and `ConversationMessageItem` passes `McpAppLoadErrorLabel` to the inline preview too. `AttachmentCanvasI18nKeys.ExpandAppLabel` (`en.json` value: `"Expand app"`) labels the inline preview's expand button; the canvas title is `match.mcpToolName` (there is no `McpAppTitle` key); the shared `ButtonsI18nKeys.Reload` (`"Reload"`) labels both the inline preview's and the canvas's reload actions.

#### Scenario: Successful resolution opens the canvas

- **WHEN** `openMcpAppCanvas` is called for a valid `McpAppToolRef`, `hostAdapter.sandboxUrl` is set, and the cache misses and `fetchResourceHtml` succeeds
- **THEN** `AttachmentCanvasContext.content` becomes an `McpAppCanvasContent` with the fetched `html`, the adapter's `sandboxUrl`, and `hostContext.displayMode: 'fullscreen'`
- **AND** the function resolves to `true`

#### Scenario: A confirmed indirect match still calls live

- **WHEN** `match.discovery` is `'indirect'` and `toolCall.toolInput` is not `null`/`undefined` (i.e. `findMcpAppForMessage` matched this tool by a real, finished call name in `custom_content.state`)
- **THEN** `resolveMcpAppToolResult` calls `callTool(match.toolsetId, match.mcpToolName, toolCall.toolInput, match.kind)` instead of returning `toolCall.toolResult` unresolved

#### Scenario: A cache hit skips the fetch and live re-call

- **WHEN** `openMcpAppCanvas` is called with a `canvasKey` and `toolCall` whose `computeMcpAppSeedKey` matches a still-fresh (under 15 minutes old) cache entry for that key, and `forceReload` is not set
- **THEN** the cached `html`/`toolResult` are reused, and neither `fetchResourceHtml` nor `resolveMcpAppToolResult` is called

#### Scenario: Resource fetch failure shows an error state in the still-open canvas

- **WHEN** `fetchResourceHtml` rejects (network error, or an `McpAppResourceFetchError` for a non-OK status)
- **THEN** the canvas stays open and its content becomes an `ErrorCanvasContent` (`errorType: Forbidden` for an HTTP `403`, `LoadFailed` otherwise), with a `label` override so the message reads "Failed to load MCP App" / the MCP-App-specific permission message rather than the generic per-file wording
- **AND** the function resolves to `false`

#### Scenario: No sandbox proxy configured is a no-op

- **WHEN** `openMcpAppCanvas` is called for a valid `McpAppToolRef` but `hostAdapter.sandboxUrl` is `null`
- **THEN** no panel state changes, no fetch is issued
- **AND** the function resolves to `false`

#### Scenario: A direct match without real arguments is not called

- **WHEN** `openMcpAppCanvas` is called for a `discovery: 'direct'` match whose `toolCall` is `undefined` or marked display-derived
- **THEN** `resolveMcpAppToolResult` does not call `callTool` and the canvas is seeded with `toolCall?.toolResult`

---

### Requirement: A stage-reported tool call seeds the app from its printed response and is never re-called live

For a DIAL loop, a tool call is recovered from a stage whose content starts with a `**Request**` section (a bulleted list of `` `key`: value `` lines), optionally followed by a `**Response**` code block, with the tool's name being the stage name without its trailing ` (<seconds>s, Start: <time>)`. A stage with no `**Request**` section SHALL NOT be treated as a tool call, and a stage whose status is `failed` SHALL have no result. Request values that are valid JSON keep their type; other values are strings with Markdown escapes removed. The seed SHALL be `toolInput` from the request values and `toolResult` whose text `content` is the response block, plus `structuredContent` when the block parses as a JSON object. A `discovery: 'configured'` match SHALL NOT trigger a live re-call of the tool, because the stage text is display Markdown (escaped characters, decoded percent-escapes) and replaying it can address a different resource; the mounted app SHALL be seeded from the stage response instead. The stage text is not a contract, so `toolInput` is informational only: the seed SHALL be marked as display-derived, and a display-derived seed SHALL never supply arguments for a live re-call of any match, whatever its discovery kind. A `discovery: 'direct'` or `discovery: 'indirect'` match with a display-derived seed SHALL NOT be re-called; it keeps the seed's `toolResult`.

#### Scenario: Stage request and response seed the app

- **WHEN** a stage named `show_entity_card (0.04s, Start: 12:45:41)` has content with request bullets `` - `id`: dial-rag `` and `` - `limit`: 3 `` and a response block `{"entity":{"name":"DIAL RAG"}}`
- **THEN** the seed has `toolInput` `{ id: 'dial-rag', limit: 3 }` and a `toolResult` whose text is the response and whose `structuredContent` is `{ entity: { name: 'DIAL RAG' } }`

#### Scenario: Markdown escapes are removed from string request values

- **WHEN** a request bullet reads `` - `id`: Entity Card\_\_1.0.0 ``
- **THEN** the seed's `toolInput.id` is `Entity Card__1.0.0`

#### Scenario: A configured match never calls the tool

- **WHEN** `resolveMcpAppToolResult` receives a `discovery: 'configured'` match and a seed
- **THEN** it does not call `callTool` and returns the seed's `toolResult`

#### Scenario: A direct match never replays display-derived arguments

- **WHEN** `resolveMcpAppToolResult` receives a `discovery: 'direct'` match and a seed marked display-derived with `toolInput` `{ id: 'a' }`
- **THEN** it does not call `callTool`, neither with `{ id: 'a' }` nor with `{}`, and returns the seed's `toolResult`

#### Scenario: An indirect match with display-derived arguments is not re-called

- **WHEN** `resolveMcpAppToolResult` receives a `discovery: 'indirect'` match and a display-derived seed
- **THEN** it does not call `callTool` and returns the seed's `toolResult`

#### Scenario: A non-tool stage is ignored

- **WHEN** a stage such as `Staging (1.86s, Start: 12:45:28)` has content without a `**Request**` section
- **THEN** it is not reported as a tool call

---

### Requirement: Each kind of tool reads its own adapter, and the match order is fixed

Each kind of app that reports tool calls differently SHALL have its own adapter, with a tool-call half (reads a message) and a discovery half (finds the UI tools). The generic matching, seeding, live re-call and rendering SHALL contain no kind-specific heuristic, so an adapter can be replaced or removed without changing them. A discovered tool SHALL be matched and seeded only from the tool calls of the adapter of its own discovery kind: an `'indirect'` (quick-app) tool from `custom_content.state`, a `'configured'` (DIAL loop) tool from `custom_content.stages`. A `'direct'` tool takes the first adapter that finds any tool call, quick-app `state` before DIAL loop stages. When several tools match one message, `'direct'` SHALL be preferred, then `'configured'`, then `'indirect'`, whatever the order of the discovered tools. A message that gains a second source of tool calls while it streams, for example a DIAL loop reply that ends with `custom_content.state` holding prefixed tool calls, SHALL therefore keep the tool it already matched, and a quick app's `state` SHALL never be replaced or mixed with text recovered from stages. The quick-app and DIAL loop adapters are temporary. The Direct adapter is not: the deployment really is the MCP server it lists. Its tool-call side holds the rule for re-calling a direct match, not an extractor, because a direct tool reads calls through the other adapters as stated above. A temporary rule inside the Direct adapter, such as the hybrid quick-app alias, SHALL live in its own file. Every adapter, and every temporary file in one, SHALL be documented, with the assumption it relies on and the condition for removing it, in `docs/mcp-apps.md`.

#### Scenario: A loop reply keeps its tool when state arrives at the end

- **WHEN** a message has a finished stage-reported call to `show_entity_card`, the discovered tools include a `'configured'` tool `show_entity_card` and an `'indirect'` tool `Entity_Lookup_show_entity_card`, and the message then also gains `custom_content.state` with a finished call to `Entity_Lookup_show_entity_card`
- **THEN** `findMcpAppForMessage` returns the `'configured'` tool both before and after the state arrives, whatever the order of the discovered tools

#### Scenario: Each tool is seeded from its own adapter

- **WHEN** a message has both a stage-reported call and a `state` call
- **THEN** the seed of the `'configured'` tool is built from the stage (display-derived arguments), and the seed of the `'indirect'` tool is built from `state` (real arguments)

#### Scenario: A quick-app message whose stages look like tool calls still matches through state

- **WHEN** a message has `custom_content.state` with a finished call and stages that also look like tool calls, and only an `'indirect'` tool is discovered
- **THEN** `findMcpAppForMessage` returns the `'indirect'` tool

#### Scenario: A state-only loop message still matches the indirect tool

- **WHEN** a message has `custom_content.state` with a finished call and no stages, and an `'indirect'` tool matches its name
- **THEN** `findMcpAppForMessage` returns the `'indirect'` tool

#### Scenario: A configured tool is not matched from state calls

- **WHEN** a message has only `custom_content.state` calls and only a `'configured'` tool is discovered
- **THEN** `findMcpAppForMessage` returns `undefined`

#### Scenario: A direct tool reads calls through the first adapter that finds any

- **WHEN** a message has `custom_content.state` with a finished call named `search_items`, and only a `'direct'` tool `search_items` is discovered
- **THEN** `findMcpAppForMessage` returns the `'direct'` tool


---

## REMOVED Requirements

### Requirement: Each assistant message is matched against the discovered tools at the message level, not via `Stage`

**Reason**: Its scenario "Message with no tool-call data still matches a self-hosted MCP App" is the defect of issue 10222: a direct tool was mounted, and called with empty input, under every reply of an application that serves its own chat completions. A MODIFIED block cannot drop a scenario, so the requirement is replaced as a whole.
**Migration**: See "Each assistant message is matched only by a finished call of a discovered tool" under ADDED Requirements; every other scenario carries over unchanged.

---

## ADDED Requirements

### Requirement: Each assistant message is matched only by a finished call of a discovered tool

Replaces the requirement "Each assistant message is matched against the discovered tools at the message level, not via `Stage`" (history: supersedes stage-based correlation — see `design.md` D5, third revision — the always-fallback bug fixed as tasks.md item 14.1/14.2, and the direct fallback removed for issue 10222). `libs/mcp-apps/src/utils/mcp-app.ts`'s `findMcpAppForMessage(message, mcpAppTools)` SHALL:

1. Return `undefined` immediately if `mcpAppTools` is empty or `message.role` is not `MessageRole.Assistant`.
2. For each discovery kind in a fixed order (`'direct'`, then `'configured'`, then `'indirect'`) that has at least one discovered tool, collect the set of tool names actually called this turn from the tool calls that kind's adapter recovers from the message (see the adapter requirement below): `custom_content.state` (`tool_messages` or `tool_execution_history`) for an `'indirect'` (quick-app) tool, a stage-reported call for a `'configured'` (DIAL loop) tool, and the first adapter that finds any call for a `'direct'` tool.
3. Return the first discovered tool, within the first kind in that order that has one, whose `toolName` is the name of a call that already has a result. A call without a result is still running; it never matches.
4. Otherwise, return `undefined`. There is no streaming-time guess and no kind is matched without a finished call: a message that has not yet reported a finished call to a discovered tool — still streaming or settled, whatever the tool's discovery kind — never shows the trigger, even though the deployment supports MCP Apps in general.

**Fixed bugs**: the former fallback applied unconditionally, so once any MCP-capable tool was discovered for the conversation, every settled assistant message showed the inline preview forever. A later revision limited it to streaming messages, but then every answer in a conversation that had already used a tool mounted the app while it streamed, whether or not it ever called that tool (issue 9518). A last fallback kept returning a `'direct'` tool for a message with no evidence, assuming the deployment's own reply is its MCP App; an application that serves its own chat completions and also exposes MCP got the app mounted, and called with empty input, under every reply (issue 10222). No fallback remains.

#### Scenario: Assistant message with a matched real tool call

- **WHEN** `message.custom_content.state.tool_messages` (or, equivalently, `state.tool_execution_history`) includes a finished call to a tool named `refresh_data`, and `mcpAppTools` contains an entry with `toolName: 'refresh_data'`
- **THEN** `findMcpAppForMessage` returns that entry

#### Scenario: Message with no tool-call data and only indirectly-discovered tools shows no preview

- **WHEN** `message.custom_content.state` is `undefined` and every entry of `mcpAppTools` has `discovery: 'indirect'`
- **THEN** `findMcpAppForMessage` returns `undefined`

#### Scenario: A call without a result yet shows no preview

- **WHEN** `message.custom_content.state` lists a call to a discovered tool but no result for it, for example while the answer is still streaming
- **THEN** `findMcpAppForMessage` returns `undefined`, so a later answer in a conversation that already used the tool does not mount the app before its own call has finished

#### Scenario: Message with no tool-call data shows no preview for a direct tool

- **WHEN** `message.custom_content.state` is `undefined`, the message has no stage-reported tool call, and `mcpAppTools` contains only an entry with `discovery: 'direct'` (whatever its `kind`)
- **THEN** `findMcpAppForMessage` returns `undefined`

#### Scenario: A finished call of a direct tool matches

- **WHEN** `message.custom_content.state.tool_messages` holds a finished call named `Query_Data`, and `mcpAppTools` contains a `discovery: 'direct'` entry with `toolName: 'Query_Data'`
- **THEN** `findMcpAppForMessage` returns that entry

#### Scenario: Non-assistant message never matches

- **WHEN** `message.role` is `MessageRole.User` or `MessageRole.System`
- **THEN** `findMcpAppForMessage` returns `undefined` regardless of `mcpAppTools` or `custom_content`

#### Scenario: A finished stage-reported tool call of a configured toolset matches

- **WHEN** the application is a DIAL loop, `message.custom_content.stages` has a stage named `show_entity_card (0.04s, Start: 12:45:41)` whose content holds a `**Request**` section and a `**Response**` code block, and `mcpAppTools` contains an entry with `discovery: 'configured'` and `toolName: 'show_entity_card'`
- **THEN** `findMcpAppForMessage` returns that entry

#### Scenario: A stage-reported call without a response shows no preview

- **WHEN** the stage has a `**Request**` section but no `**Response**` block yet, or its status is `failed`
- **THEN** `findMcpAppForMessage` returns `undefined`

---

### Requirement: A direct match is re-called live only with real arguments that include every required one

The rule that decides whether a `discovery: 'direct'` match is re-called live SHALL live in the Direct adapter, not in the generic matching and seeding code, like the rules of the other kinds. A direct match SHALL be re-called only when its seed carries the arguments its call recorded (not display-derived) and those arguments contain every name the tool ref lists as required. The re-call SHALL pass exactly those arguments. The chat SHALL never substitute empty input for arguments it does not have; a recorded call whose arguments are empty is replayed as recorded, and then only when the tool lists no required argument. Otherwise the match is not re-called and keeps the seed's `toolResult`. A ref that lists no required arguments, because the listing did not provide them or the tool declares none, SHALL pass the required check. Only the presence of the required names is checked, not their types or the rest of the input schema. A tool error returned by an allowed re-call (`isError: true`) SHALL be passed to the app as its tool result, unchanged.

#### Scenario: A direct match with real arguments is re-called with them

- **WHEN** a direct match's seed has real `toolInput` `{ query: 'GDP for the United States for last 3 years' }` and the ref lists `['query']` as required
- **THEN** `callTool` is called once with exactly that input

#### Scenario: A direct match missing a required argument is not re-called

- **WHEN** a direct match's seed has real `toolInput` `{}` and the ref lists `['query']` as required
- **THEN** `callTool` is not called and the seed's `toolResult` is returned

#### Scenario: A recorded call with empty arguments is replayed only when nothing is required

- **WHEN** a direct match's seed has real `toolInput` `{}` and the ref lists no required arguments
- **THEN** `callTool` is called once with `{}`

#### Scenario: A direct match with no seed is not re-called

- **WHEN** a direct match has no seed
- **THEN** `callTool` is not called and the result is `undefined`

#### Scenario: A tool error from an allowed re-call reaches the app

- **WHEN** an allowed direct re-call resolves to a result with `isError: true`
- **THEN** that result is the app's tool result

---

### Requirement: TEMPORARY — a quick app that also declares `features.mcp` matches its own name-prefixed tool calls

A quick app can be given `features.mcp` so that direct discovery finds its UI tools (archived `2026-09-30-mcp-apps-support` design, D9). Such an app records its own tools in `custom_content.state` as `<app display name>_<tool>` after QuickApps' tool-name sanitization, so the calls never equal the tool's real name. For every UI tool of a deployment of type `'application'`, the discovered tools SHALL also include a second ref whose `toolName` is the sanitized `<deployment display name>_<tool>` and whose `mcpToolName` is the tool's real name, with the same `toolsetId`, `resourceUri`, `kind`, `discovery: 'direct'` and required arguments. When the display name is localized, one such ref SHALL be added per distinct name. No such ref SHALL be added when its name equals the plain tool name, or when a toolset the host knows has the same sanitized display name as the application, because a call with that prefix may belong to that toolset. A deployment of type `'toolset'` gets no such ref, and a change of the host's toolsets SHALL NOT repeat any tool listing or clear tools already discovered. The behavior of this case changes: before, the app's widget was mounted under every reply through the removed fallback; now it is mounted only for a reply with a finished call. The rule lives in its own file inside the Direct adapter and is documented in `docs/mcp-apps.md` as temporary, with the condition for removing it: Core reports which tool of which deployment a call belongs to.

#### Scenario: A name-prefixed call of the app's own tool matches

- **WHEN** an application named `Cloud Explorer` lists a UI tool `search_items`, and a message's `state` holds a finished call named `Cloud_Explorer_search_items`
- **THEN** `findMcpAppForMessage` returns the ref with `toolName: 'Cloud_Explorer_search_items'` and `mcpToolName: 'search_items'`, and a live re-call uses `search_items`

#### Scenario: A plain call still matches the plain ref

- **WHEN** the same application's message holds a finished call named `search_items`
- **THEN** `findMcpAppForMessage` returns the ref with `toolName: 'search_items'`

#### Scenario: A localized display name adds one ref per distinct name

- **WHEN** the application's display name is `{ en: 'Cloud Explorer', fr: 'Explorateur', de: 'Cloud Explorer' }` and it lists a UI tool `search_items`
- **THEN** the discovered tools are the plain ref, a ref named `Cloud_Explorer_search_items` and a ref named `Explorateur_search_items`, and no duplicate

#### Scenario: No prefixed ref when a known toolset has the same name

- **WHEN** the host knows a toolset whose display name is `Cloud Explorer`, and the active application is also named `Cloud Explorer`
- **THEN** the discovered tools are only the plain ref for the application's tools

#### Scenario: A toolset deployment gets no prefixed ref

- **WHEN** the active deployment is a toolset with a UI tool `search_items`
- **THEN** the discovered tools are only the ref named `search_items`

---

### Requirement: Every app kind keeps the same behavior for the same kind of message

The repository SHALL keep one scenario test that runs each app kind — quick app (`'indirect'`), DIAL loop (`'configured'`), direct application, and the direct hybrid quick app — from discovered tools through matching, seeding and the live re-call, with a fake `callTool`, on samples shaped like each agent's real output with neutral names. For every kind it SHALL check: a reply with no tool call mounts nothing and calls nothing; a reply whose call has no result yet mounts nothing; a reply with a finished call mounts the tool, and re-calls it with the real arguments for quick app and direct, and not at all for DIAL loop; for direct, a call missing a required argument mounts the tool and does not re-call it. A change that alters any cell SHALL update the test and this requirement together.

The manual smoke check below SHALL be run before merging a change to MCP App matching, seeding or discovery. Every check needs `MCP_APP_SANDBOX_URL` set for the chat and the deployment it names enabled in DIAL Core.

#### Scenario: Smoke — a plain greeting shows no app, for every kind

- **WHEN** a tester selects, in turn, a quick app that calls an MCP App toolset, a DIAL loop application with an MCP App toolset in its `toolsets`, and an application with `features.mcp: true` whose UI tool requires an argument, and sends `hi` to each
- **THEN** no MCP App box appears under any reply, and the browser's Network tab shows no `POST …/mcp-app-tool-call` request

#### Scenario: Smoke — a question that uses the tool shows the app after the reply finishes

- **WHEN** the tester asks each of them a question that makes it call its UI tool
- **THEN** no MCP App box appears while the reply streams, and once the reply finishes an MCP App box appears under it showing that call's data, not an error such as `Field required`

#### Scenario: Smoke — a quick app with `features.mcp` shows its app only after its own call

- **WHEN** a quick app whose deployment has `features.mcp: true` in DIAL Core is available, and the tester sends it `hi` and then a question that makes it call its own UI tool
- **THEN** no MCP App box appears under the `hi` reply, and an MCP App box with that call's data appears under the second reply once it finishes; if no box appears, the tester records the tool-call name the app wrote in the message (`custom_content.state`) for the follow-up

#### Scenario: Smoke — a missing sandbox is still reported

- **WHEN** the tester repeats the previous check with `MCP_APP_SANDBOX_URL` pointing at an address where no sandbox answers
- **THEN** the MCP App box shows `Failed to load MCP App` with `Timed out waiting for sandbox proxy iframe to be ready`
