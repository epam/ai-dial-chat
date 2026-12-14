# MCP Apps

An **MCP App** is an interactive UI that an MCP tool ships alongside its result. The tool declares a `ui://` resource; DIAL Chat fetches that HTML, mounts it in a sandboxed iframe under the assistant message that called the tool, and lets the app talk back to the host — call more tools, open links, switch between an inline preview and a full-width canvas.

DIAL Chat implements the host side of the MCP Apps protocol on top of [`@mcp-ui/client`](https://github.com/MCP-UI-Org/mcp-ui). This page is the map: what runs where, how a message becomes a mounted app, and what an operator has to deploy. The normative detail lives in the specs linked from each section.

## Moving parts

| Part                                                                         | Role                                                                                                                                                                                           |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`apps/chat-api`](../apps/chat-api/README.md#mcp-apps-configuration)         | BFF. Lists a deployment's MCP tools, proxies the `ui://` resource fetch and app-initiated `tools/call` to DIAL Core, publishes the sandbox URL and host identity through client config.        |
| [`apps/mcp-app-sandbox`](../apps/mcp-app-sandbox/README.md)                  | Standalone NestJS app on a **separate origin**. Serves the double-iframe sandbox-proxy page that isolates untrusted tool HTML from the chat origin.                                            |
| [`@epam/ai-dial-mcp-apps`](../libs/mcp-apps/README.md)                       | Host-agnostic core: matching a message to a tool, resolving the seed data, the shared response cache, and the inline preview (`McpAppInlinePreview`).                                          |
| [`@epam/ai-dial-chat-hooks/mcp-apps`](../libs/chat-hooks/README.md#mcp-apps) | DIAL-Core-backed glue: `createMcpAppsApiClient`, tool discovery (`useMcpAppTools`), the host adapter and host context, and `useOpenMcpAppCanvas` for the full-width surface.                   |
| [`@epam/ai-dial-attachment-canvas`](../libs/attachment-canvas/README.md)     | `McpAppCanvasRenderer`: owns the `AppBridge`, mounts `AppFrame`, and handles the JSON-RPC requests the app sends.                                                                              |
| `apps/chat`                                                                  | Wires it together. `ConversationView` discovers tools and owns the cache and canvas; `ConversationMessageItem` renders the inline preview; `useMcpAppHostAdapter` fills theme, locale, config. |

The libs stay host-agnostic: theme, locale, the configured API client and the sandbox URL all arrive through an injected `McpAppHostAdapter`. Only `apps/chat` reads app contexts and i18n.

## From tool call to mounted app

```mermaid
sequenceDiagram
    participant UI as apps/chat
    participant BFF as chat-api
    participant Core as DIAL Core
    participant SB as mcp-app-sandbox (other origin)
    participant App as Tool UI (inner iframe)

    UI->>BFF: GET /api/v1/toolsets/mcp-apps/tools?deploymentId&kind
    BFF->>Core: tools/list (MCP proxy)
    Core-->>BFF: tools with _meta.ui.resourceUri
    BFF-->>UI: McpAppToolRef[]
    Note over UI: assistant message streams in,<br/>findMcpAppForMessage matches it
    UI->>BFF: GET /api/v1/toolsets/{id}/mcp-app-resource?resourceUri=ui://…
    BFF->>Core: GET /v1/deployments/{id}/mcp/resources?uri=…
    Core-->>BFF: HTML (raw passthrough)
    BFF-->>UI: HTML
    UI->>SB: AppFrame loads sandbox page
    SB->>App: inner iframe with the tool HTML
    App->>UI: ui/initialize (via relay)
    UI-->>App: hostContext + hostInfo + seed (toolInput / toolResult)
    App->>UI: tools/call
    UI->>BFF: POST /api/v1/toolsets/{id}/mcp-app-tool-call
    BFF->>Core: tools/call (MCP proxy)
    Core-->>BFF: result
    BFF-->>UI: { result }
    UI-->>App: JSON-RPC response
```

### 1. Discovery

The UI resource is a property of the **tool declaration**, not of a stage or tool-call result: DIAL Core returns it from `tools/list` as `_meta.ui.resourceUri`. `useMcpAppTools(client, deployment, messages, toolsets, deploymentDetails)` collects the tools that declare one, from three sources. Each source is a separate adapter — see [Temporary adapters](#temporary-adapters):

- **Direct.** The active deployment has `features.mcp === true` and is a toolset or an application. Its own `tools/list` is queried. These refs carry `discovery: 'direct'` and the tool's `requiredArguments`, so a live re-call is skipped when the recorded arguments miss one of them.
- **Indirect.** An application without MCP support may call an MCP-capable toolset internally. Core does not expose that link, so the hook guesses it from tool-call names already seen in the conversation: the orchestrator calls a toolset's tool as ``sanitizeToolName(`${toolsetDisplayName}_${toolName}`)``, so a call named `Entity_MCP_Server_show_entity_card` points at the toolset `Entity MCP Server`. Each matching toolset is queried once per session. These refs carry `discovery: 'indirect'`.
- **DIAL loop.** A DIAL loop application also has `features.mcp === true`, but its own `tools/list` holds only loop-management tools (`run`, `get_run`, …), never the UI tools of the toolsets it uses. Those toolsets are named in the application's `applicationProperties.toolsets`, so for an application whose `applicationTypeSchemaId` ends in `dial-loop` the hook queries each configured toolset, once a message carries a tool call reported as a stage. These refs carry `discovery: 'configured'` and the tool's real name as `toolName`. The deployment details are used only when they belong to the conversation's deployment: when the globally selected deployment differs from it, the details are ignored and loop widgets are not shown. This is by design: details of another deployment cannot describe the conversation's toolsets.

Every ref keeps two names. `toolName` is the name as it appears in the message (prefixed for indirect discovery) and is used for matching. `mcpToolName` is the tool's real name and is what a live re-call sends — the app only recognizes its own name.

> The name-prefix match is a temporary heuristic. It will be replaced once the orchestrator reports which toolset a call belongs to.
>
> When a public toolset and another toolset share a display name, only the public one is queried; two copies of the same visibility are both queried. A private copy cannot have `forward_auth_token`, so a call to it reaches the MCP server without the user's identity. This is the same temporary heuristic.

`kind` (`'toolset'` or `'application'`) on a ref only selects the Core MCP proxy route — `/v1/toolset/{id}/mcp` or `/v1/deployments/{id}/mcp`. A wrong prefix is a `404` from Core.

Spec: [`mcp-app-trigger`](../openspec/specs/mcp-app-trigger/spec.md).

### 2. Matching a message

`findMcpAppForMessage(message, mcpAppTools)` runs per assistant message:

1. A discovered tool whose `toolName` was called this turn and has already returned a result wins. A call still running does not match. Each tool reads the calls of its own adapter: an `indirect` tool reads `custom_content.state`, a `configured` (DIAL loop) tool reads the stages, and a `direct` tool takes the first adapter that finds calls. When several tools match, the kinds are tried in a fixed order — `direct`, `configured`, `indirect` — so a DIAL loop reply that ends with `state` holding prefixed tool calls keeps the tool it already showed instead of switching to a quick-app guess.
2. Otherwise nothing: there is no guess while the message streams. A message shows the app only once its tool call has finished, so the app never mounts on an answer that does not call the tool.

Tool-call data is read by the tool-call adapters. A quick app records it in `message.custom_content.state`, which the SSE chunk merge copies verbatim, in one of two shapes: `tool_messages` (LangChain-style) or `tool_execution_history` (OpenAI chat-completion style). A DIAL loop records it only as a stage named `<tool> (<n>s, Start: <time>)` with Markdown content: a `**Request**` bullet list of arguments, then a `**Response**` code block with the result. `resolveMcpAppToolCallSeed` turns the **last finished** call of the matched tool — a retry beats an earlier failure, and a later call that is still running does not replace a finished one, the same rule matching uses — into the seed `{ toolInput, toolResult }` the app is mounted with.

### 3. Rendering: inline preview first, canvas on demand

Each matched message renders `McpAppInlinePreview` below its stages (and below a grouped visualizer, if any). It is a bordered box sized to the app's content, with a header that shows no title — only two actions: reload and expand (tool and app names are technical identifiers, so they are not shown).

The full-width canvas **never opens by itself**. It is reached only through the expand button, or when the app requests `fullscreen`. While a message's canvas is open, its inline preview keeps the header buttons but shows an "opened in canvas" placeholder instead of the app, so the same app is never mounted twice.

The box, header, placeholder and error message are drawn by `InlinePreviewFrame` from `@epam/ai-dial-chat-shared`, the same chrome `InlineGroupedVisualizer` uses. `McpAppInlinePreview` supplies the reload and expand actions and the app as the frame's body, and maps its `--mcpapp-*` variables onto the frame's `--ipf-*` ones, so its public props, class names and variables are unchanged.

| App request                                                                                  | Inline preview                                                                       | Canvas                                                                                     |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `ui/request-display-mode: fullscreen`                                                        | Opens the canvas, answers `fullscreen`                                               | Stays, answers `fullscreen`                                                                |
| `ui/request-display-mode: inline`                                                            | Stays, answers `inline`                                                              | Closes the canvas, answers `inline`                                                        |
| `ui/request-display-mode: pip`                                                               | Stays, answers `inline`                                                              | Stays, answers `fullscreen`                                                                |
| `ui/open-link`                                                                               | `http(s)` opens in a new tab (`noopener,noreferrer`); any other scheme is refused    | same                                                                                       |
| `tools/call`                                                                                 | Forwarded to the BFF; a failure is a JSON-RPC error to the app, not a renderer error | same                                                                                       |
| `ui/notifications/size-changed` / upstream `host-context-changed` with `containerDimensions` | Resizes the iframe                                                                   | Ignored — the canvas always fills the panel and sends live `containerDimensions` on resize |

Specs: [`mcp-app-canvas`](../openspec/specs/mcp-app-canvas/spec.md), [`mcp-app-trigger`](../openspec/specs/mcp-app-trigger/spec.md).

### 4. Seeding and the live re-call

Before mounting, `resolveMcpAppToolResult` decides which tool result the app gets:

- For a `direct` match, or an `indirect` match with real arguments from a tool call in `custom_content.state`, it **calls the tool again live** with the seed's real arguments and hands the app the fresh `CallToolResult`. The transcript's text result is often not what the app's UI expects.
- Arguments are replayed only when they are the real ones. A seed marked `isDisplayDerived` — arguments recovered from a DIAL loop stage's display Markdown, which can differ from what the tool received (escaped underscores, decoded `%20`) — never supplies them, whatever the discovery kind: neither a `direct` nor an `indirect` match is then re-called. This follows where the data came from, not which adapter found the tool.
- A `configured` (DIAL loop) match **never re-calls**. The app is seeded from the stage's `**Response**` block instead, passed as both text `content` and, when the text is a JSON object, `structuredContent`.
- A match with no seed, or whose seed has no arguments, is not re-called; it passes the transcript result through unchanged. A `direct` match is never called with `{}` as a stand-in.
- If the live call throws, it is retried once after a short randomized delay (500–1000 ms), so a transient connection drop — typical when many cards re-mount together after a page reload — does not cost the card its data. If the retry throws too, it falls back to the transcript result.

The app receives `toolInput` and `toolResult` once per mount, because the MCP Apps spec sends `ui/notifications/tool-input` at most once per view and an app that gets it again drops its result and shows its loading state. `useMcpAppInlinePreview` therefore reloads only when the seed's data (`computeMcpAppSeedKey`), the match, the sandbox URL or the cache key changes, or the user reloads. A message update with the same data, such as a like or a streamed chunk, does not remount the app or re-send its input.

### 5. Host context

Both surfaces build the `McpUiHostContext` sent on `ui/initialize` with `useMcpAppHostContext`:

| Field                   | Value                                                                                                                                                            |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `theme`                 | `light` or `dark`: `MCP_APP_THEME` when it is one of those, otherwise the resolved scheme of the user's theme (a custom theme's `colorScheme`); never a theme ID |
| `locale`                | Active i18n language                                                                                                                                             |
| `timeZone`              | Browser's IANA time zone                                                                                                                                         |
| `userAgent`             | `MCP_APP_USER_AGENT` when set, otherwise `navigator.userAgent`                                                                                                   |
| `platform`              | `'web'`                                                                                                                                                          |
| `displayMode`           | `'inline'` for the preview, `'fullscreen'` for the canvas                                                                                                        |
| `availableDisplayModes` | `['inline', 'fullscreen']`                                                                                                                                       |
| `styles.variables`      | The standard MCP UI CSS variables (`--color-background-primary`, …) read from `<html>`'s computed style                                                          |
| `styleExtensions`       | Custom style variables (`--button-*`), read from `<html>`'s computed style                                                                                       |
| `containerDimensions`   | Measured at init, then updated live (canvas only)                                                                                                                |

`hostInfo` — the host's identity, separate from the context — is `{ name: MCP_APP_HOST_NAME ?? 'ai-dial-chat', version: <app version> }`.

The MCP UI CSS variables are mapped from the chat's own design tokens in `apps/chat/src/styles.scss`, so a mounted app picks up the current theme.

The canvas keeps the `hostContext` it was opened with, so `apps/chat/src/components/McpAppCanvasContainer/McpAppCanvasContainer.tsx` passes the live `'fullscreen'` host context to `AttachmentCanvasContainer` as `mcpAppHostContext`. A theme or locale change then reaches an app that is already open in the canvas as `ui/notifications/host-context-changed`, the same way the inline preview gets it, without remounting the iframe; a change that lands while the app is still loading is replayed once it initializes.

`styleExtensions` is a custom field outside the MCP Apps standard: `styles.variables` accepts only the standard names, so the chat sends additional variables beside it, as `{ variables: { '--button-radius': …, … } }`. It carries the button corner radii (`--button-radius`, `--button-radius-small`), the primary button gradient (`--button-primary-gradient-start`/`-end`, plus `-hover-` and `-active-` stops) and the primary button label colour (`--button-primary-text`). Each is read from the chat's `--mcp-ext-<name>` variable in `apps/chat/src/styles/mcp-app-ui-vars.scss`. An app that does not know the field ignores it.

## Caching

| Layer             | Where                             | Key                                                      | TTL    | Notes                                                                                                                       |
| ----------------- | --------------------------------- | -------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------- |
| Resource HTML     | `chat-api`                        | `mcp-apps:resource:${toolsetId}:${resourceUri}`          | 30 s   | `ui://` resources are treated as static. Shared across users: a hit skips the access check for up to the TTL.               |
| Resource + result | Browser, `useMcpAppResponseCache` | `${conversationId}:${mcpAppCanvasKey(index)}` + seed key | 15 min | Shared by the inline preview and the canvas, so expanding or collapsing never re-fetches. Concurrent loads share one fetch. |
| Tool calls        | —                                 | —                                                        | —      | Never cached: a `tools/call` may have side effects.                                                                         |

The browser cache is **seed-aware**: an entry is only served for the seed (`computeMcpAppSeedKey`) it was written for, so an entry written without a seed is a miss once a real seed exists. Reload on either surface invalidates the entry.

## BFF endpoints

All under `McpAppController` (`apps/chat-api/src/toolsets/mcp-app.controller.ts`):

| Endpoint                                                          | Purpose                                                                                                                                                                     |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/toolsets/mcp-apps/tools?deploymentId&kind`           | Tools that declare `_meta.ui.resourceUri`, each with `toolName`, `resourceUri` and, when the tool's `inputSchema.required` is an array, `requiredArguments` (string names). |
| `GET /api/v1/toolsets/mcp-apps/tool-names?deploymentId&kind`      | Every tool name, unfiltered (used by the toolset editor's "Allowed tools" picker).                                                                                          |
| `GET /api/v1/toolsets/{toolsetName}/mcp-app-resource?resourceUri` | Raw passthrough of Core's resource endpoint — body, `Content-Type` and CSP headers forwarded as-is. `resourceUri` must be `ui://`.                                          |
| `POST /api/v1/toolsets/{toolsetName}/mcp-app-tool-call`           | Forwards `{ toolName, arguments, kind }` as a `tools/call`. `toolName` is checked against the session's real `tools/list` — an unlisted name is `403`.                      |

These reuse the toolset's existing access check; no new grant is introduced. Core rate limits come back as `429` with `Retry-After`. Request `arguments` are never logged. Full contract: [`mcp-app-proxy-api`](../openspec/specs/mcp-app-proxy-api/spec.md).

## Isolation

Tool HTML is untrusted. It runs two iframes deep:

1. **Outer iframe** — created by `@mcp-ui/client`'s `AppFrame`, pointed at `apps/mcp-app-sandbox` on a **different origin** from the chat.
2. **Inner iframe** — created by the sandbox page itself, holding the tool HTML. Messages are relayed between the host and the inner iframe over `postMessage`.

Both iframes use `sandbox="allow-scripts allow-same-origin allow-forms"`. `allow-same-origin` grants the **sandbox's** origin, not the chat's, so chat cookies, storage and DOM stay out of reach. That is why the sandbox must never share an origin with `apps/chat`.

The sandbox page:

- checks `Origin` (or, without it, `Referer`) against `MCP_APP_SANDBOX_ALLOWED_HOST_ORIGINS` and returns `403` otherwise — an empty list rejects everything. Entries are normalized to their origin (`https://chat.example.com/` is read as `https://chat.example.com`);
- sends a fixed, deliberately **permissive** CSP (`default-src *` with inline and eval) because it cannot know what an app loads — isolation comes from the origin split and from `frame-ancestors` locked to the validated host;
- is served `Cache-Control: no-store`, since the page embeds the validated host origin.

Spec: [`mcp-app-sandbox-proxy`](../openspec/specs/mcp-app-sandbox-proxy/spec.md).

## Deploying

1. Deploy `apps/mcp-app-sandbox` (image `ai-dial-chat-mcp-app-sandbox`) on its own host or port, with `MCP_APP_SANDBOX_ALLOWED_HOST_ORIGINS` set to the chat's origin. See the [sandbox README](../apps/mcp-app-sandbox/README.md).
2. Point `MCP_APP_SANDBOX_URL` in `chat-api` at that deployment.
3. Optionally set `MCP_APP_THEME`, `MCP_APP_USER_AGENT` and `MCP_APP_HOST_NAME`. See [MCP Apps configuration](../apps/chat-api/README.md#mcp-apps-configuration).

There is no feature flag. MCP Apps appear whenever a sandbox URL is configured and the active deployment exposes at least one tool with a UI resource. Without `MCP_APP_SANDBOX_URL` nothing renders — not even a placeholder.

## Temporary adapters

DIAL Core does not yet report MCP Apps tool calls or the toolset a call belongs to, so each kind of app needs a small adapter. An adapter has two halves: a **tool-call** half in `libs/mcp-apps/src/adapters/<kind>/` that reads tool calls out of a message, and a **discovery** half in `libs/chat-hooks/src/mcp-apps/adapters/<kind>/` that finds the UI tools. The generic code (`findMcpAppForMessage`, seeding, the live re-call, rendering) knows no heuristic and does not change when an adapter is replaced.

| Adapter                                                        | Applies to                                                             | Assumption it depends on                                                                                                                                                   | Remove when                                                             |
| -------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Direct                                                         | A deployment with `features.mcp` that is itself the MCP server         | `tools/list` of the deployment lists its UI tools; a mounted tool is re-called only with the recorded arguments of a finished call                                         | Not temporary; stays for toolsets and MCP-server apps                   |
| Direct, self-prefixed quick app (`self-prefixed-quick-app.ts`) | An application of type `application` that also declares `features.mcp` | The app records its own tools in `state` as `<display name>_<tool>` (`sanitizeToolName`, one alias per distinct display name; none when a known toolset has the same name) | Core reports which deployment's tool a call belongs to                  |
| Quick app                                                      | A quick app that calls toolsets internally                             | Calls are recorded in `state` as `<ToolsetName>_<tool>` (`sanitizeToolName`), and the toolset is the one whose name prefixes the call                                      | Core reports the toolset id on a tool call                              |
| DIAL loop                                                      | An application whose schema id ends in `dial-loop`                     | Tool calls appear as stages with the `**Request**`/`**Response**` Markdown, and the toolsets are in `applicationProperties.toolsets`                                       | Core or the loop exposes tool calls and the toolsets' UI tools natively |

Adding a kind: write its tool-call extractor, add its case to `extractToolCallsForDiscovery` in `libs/mcp-apps/src/adapters/tool-calls.ts` (and its place in the match order in `findMcpAppForMessage`), write its discovery function, call it from `useMcpAppTools`, and add an entry with samples to `ADAPTER_CASES` (`libs/mcp-apps/src/adapters/tests/adapter-fixtures.ts`) so the conformance suite covers it. Removing a kind: delete its two folders and those call sites. Applicability is decided by discovery: a tool reads only the calls of its own adapter, so a call matters only if discovery produced a tool of that kind with that name.

Limits of the DIAL loop adapter: the stage text is display Markdown, not a contract, so the seed's `toolInput` is informational only and never replayed; request values that are not valid JSON stay strings, with Markdown escapes removed; the result is whatever the stage prints, so a tool whose `structuredContent` differs from its printed text is seeded with the printed JSON; and when two configured toolsets expose a tool with the same name, the first one wins.

## Known limitations

- **Popups are blocked.** Neither iframe's `sandbox` attribute includes `allow-popups`, and `@mcp-ui/client` (7.1.1) hardcodes the outer one. An app's own `window.open` fails; use `ui/open-link` instead. The CSP's `allow-popups` token does not change this.
- **No per-tool permissions or CSP.** DIAL Core returns no permissions payload, and the sandbox has no per-request CSP override.
- **Indirect discovery is a name heuristic** (see [Discovery](#1-discovery)); a toolset whose sanitized display name does not prefix the tool-call name is not found.
- **A failed indirect discovery is not retried.** The toolset is marked as queried before the request, so after a failure its app stays hidden until the deployment changes or the page reloads. Clearing the mark on failure would re-send the request on every `messages` change (for example while a response streams) for a persistent error. Reviewed together with the name heuristic above.
- **The `initialize` handshake fallback can re-send a `tools/call`.** When Core answers `400`/`404` the BFF runs the MCP session handshake and sends the call once more. It works around Core not yet supporting MCP sessions for apps natively, and is to be revisited when it does.
- **Only two orchestrator state shapes** (`tool_messages`, `tool_execution_history`) and the DIAL loop stage Markdown are understood for seeding. None is a DIAL Core or MCP Apps guarantee.
