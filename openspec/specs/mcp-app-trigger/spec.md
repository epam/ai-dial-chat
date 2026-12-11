# mcp-app-trigger Specification

## Purpose

Defines how the chat discovers MCP App tools per deployment, matches assistant messages to them, renders an inline app preview in the message body, and opens the full canvas only from that preview's expand button, including the per-conversation response cache and the seeding of tool-call input and results.

## Requirements

### Requirement: Real MCP App tools are discovered per-deployment via `tools/list`, keyed by tool name

**Revised** (supersedes the original `Stage.mcp_app` design — see `design.md` D5, third revision). DIAL Core does not attach a UI resource reference to individual stages/tool-call results; the UI resource is a property of the **tool's declaration**, returned by the MCP `tools/list` method as `_meta.ui.resourceUri`. `libs/chat-hooks`'s `useMcpAppTools(client, deployment, messages, toolsets)` SHALL, whenever `deployment.features.mcp === true` and `deployment.type` is `'toolset'` or `'application'`, call `client.listAppTools` (`createMcpAppsApiClient`, backed by `apps/chat-api`'s `GET /api/v1/toolsets/mcp-apps/tools`) and keep the full list of matching tools as `McpAppToolRef[]`, each `{ toolsetId: string; resourceUri: string; toolName: string; mcpToolName: string; kind: McpDeploymentKind; discovery: McpAppToolDiscovery }`.

`McpAppToolRef.kind` mirrors `deployment.type` at discovery time (`'toolset'` for a toolset deployment, `'application'` for an application). It is passed through `client.callTool` and forwarded as `McpAppToolCallRequestDto.kind` to `apps/chat-api`, which uses it to select the correct Core MCP proxy prefix for `tools/list`/`tools/call` (`/v1/toolset/{id}/mcp` vs `/v1/deployments/{id}/mcp` — see `design.md` D4).

**Added** (tasks.md item 14.6). `McpAppToolRef.discovery` SHALL be `'direct'` for every tool this requirement's direct-discovery source yields — `kind` only says which MCP proxy route to use, not whether the active deployment IS the MCP server; a directly-discovered `kind: 'toolset'` deployment is exactly as self-hosting as a directly-discovered `kind: 'application'` one, since in both cases the host is talking to it directly with no name-prefix guessing involved. The indirect-discovery source below SHALL always set `discovery: 'indirect'`. `findMcpAppForMessage`'s self-hosted-fallback and `resolveMcpAppToolResult`'s live-call gate key off `discovery`, not `kind`.

`libs/chat-shared`'s `Stage` interface SHALL NOT carry an `mcp_app` field — there is no per-stage UI resource reference in the actual DIAL Core contract, so no such field is populated or read anywhere in the codebase.

#### Scenario: Deployment without MCP support yields no tool refs

- **WHEN** `deployment.features.mcp` is not `true`
- **THEN** the direct-discovery source yields no tool refs and issues no request

#### Scenario: Deployment with MCP support and UI-capable tools yields their refs

- **WHEN** `deployment.features.mcp === true` and Core's `tools/list` response includes a tool with `_meta.ui.resourceUri: 'ui://widget/1'`
- **THEN** `useMcpAppTools` returns an array including `{ toolsetId, resourceUri: 'ui://widget/1', toolName: <that tool's name> }`

---

### Requirement: Tool discovery also resolves a toolset an MCP-incapable application delegates to internally, via the tool-call naming convention (`design.md` D9)

**Added** — a quick/custom application (`deployment.type === 'application'`, `deployment.features.mcp` not `true`) can internally call a separate, MCP-capable toolset without Core exposing that link on the application's own deployment metadata (`DeploymentItemDto`/`ApplicationDetailsDto`, including `applicationProperties`). `useMcpAppTools(client, deployment, messages, toolsets)` (`toolsets` from `useDeployments()`'s already-loaded catalog, passed by `ConversationView`) SHALL additionally:

1. Call `libs/mcp-apps/src/utils/mcp-app.ts`'s `collectToolCallNames(messages)` to collect every real tool-call name seen so far in the conversation (per `design.md` D8's `resolveToolCalls`).
2. For each toolset in `toolsets` whose `displayName` (falling back to `id`) is a string such that `` sanitizeToolName(`${displayName}_`) `` prefixes one of those collected names (the orchestrator sanitizes `${toolsetName}_${toolName}` before sending it to the LLM, so a toolset named `Entity MCP Server` is called as `Entity_MCP_Server_show_entity_card`; see the sanitization note below), and that has not already been queried this session, call `client.listAppTools(toolset.id, 'toolset')` against that toolset's real, bucket-qualified id (not the bare display name, which does not resolve on Core). When a public toolset (`id` starts with `toolsets/public/`) and another toolset share the same sanitized display name, only the public one is queried (two toolsets of the same visibility with that name are both queried): a private copy cannot have `forward_auth_token`, so a call to it reaches the MCP server without the user's identity. This is a temporary heuristic, replaced together with the one in the sanitization note below. A failed `listAppTools` call is **not retried**: the toolset id is recorded as queried before the request goes out, so a failure leaves that toolset's app hidden until the deployment changes or the page reloads. The effect re-runs whenever `messages` changes (for example as a response streams in), so clearing the id on failure would re-send the request on each of those updates for a persistent error such as `403` or `404`. Accepted for now as a known limitation; a bounded retry (once, after a short jittered delay, as the live tool re-call does) is the candidate fix and belongs with the replacement of this heuristic.
3. For each returned tool, set `McpAppToolRef.mcpToolName` to the tool's real, unprefixed name (as returned by `client.listAppTools`) and `McpAppToolRef.toolName` to `` sanitizeToolName(`${toolset.displayName ?? toolset.id}_${toolName}`) `` — the former is what `resolveMcpAppToolResult`'s live re-call passes to `callTool` (the mounted app only recognizes its own real name), the latter is what `findMcpAppForMessage`/`resolveMcpAppToolCallSeed`'s name-matching (`design.md` D8) compares against the message's tool-call name. Passing the re-prefixed `toolName` to the app instead of `mcpToolName` was a confirmed bug (design.md D9): the app is addressed by its real name, and a correlation-name mismatch silently starves it of data.

**Sanitization note (temporary heuristic).** `sanitizeToolName` in `libs/mcp-apps/src/utils/mcp-app.ts` reproduces QuickApps' `sanitize_toolname` (`epam/ai-dial-quickapps-backend`, `src/quickapp/common/utils.py`): each run of characters outside `[a-zA-Z0-9_-]` becomes a single `_`, a name that does not start with a letter or `_` gets a leading `_`, and the result is cut to 64 characters. The host receives no toolset id on a tool call (`custom_content.state` carries only the sanitized function name), so this guess is the only correlation available. It SHALL be replaced once MCP Apps are fully supported and the orchestrator reports which toolset a call belongs to.

This indirect source only ever adds entries alongside the direct source above; a toolset/application that already declares `features.mcp` is discovered exactly as before, with `mcpToolName === toolName`.

#### Scenario: Application without its own MCP support resolves an internally-delegated toolset by name

- **WHEN** `deployment.features.mcp` is not `true`, a message's real tool-call data names a call `weather_get_weather`, and `toolsets` includes a toolset with `displayName: 'weather'`, `id: 'toolsets/{bucket}/weather__0.0.1'`
- **THEN** `useMcpAppTools` calls `client.listAppTools('toolsets/{bucket}/weather__0.0.1', 'toolset')` and, if it returns a tool `{ toolName: 'get_weather', resourceUri: 'ui://weather/mcp-app.html' }`, includes `{ toolsetId: 'toolsets/{bucket}/weather__0.0.1', resourceUri: 'ui://weather/mcp-app.html', toolName: 'weather_get_weather', mcpToolName: 'get_weather' }` in the result

#### Scenario: A toolset whose display name contains spaces is matched by its sanitized tool-call name

- **WHEN** `deployment.features.mcp` is not `true`, a message's real tool-call data names a call `Entity_MCP_Server_show_entity_card`, and `toolsets` includes a toolset with `displayName: 'Entity MCP Server'`
- **THEN** `useMcpAppTools` calls `client.listAppTools` for that toolset and, if it returns a tool `show_entity_card`, includes it with `toolName: 'Entity_MCP_Server_show_entity_card'` and `mcpToolName: 'show_entity_card'`

#### Scenario: The live re-call receives the tool's real name, not the correlation name

- **WHEN** `resolveMcpAppToolResult` live-calls for a `McpAppToolRef` discovered indirectly, with `toolName: 'weather_get_weather'` and `mcpToolName: 'get_weather'`
- **THEN** the `callTool` invocation uses `mcpToolName: 'get_weather'` — the mounted app only recognizes its own real name (the correlation name is never sent to the app; `McpAppCanvasContent` carries no tool-name field at all, see `mcp-app-canvas`)

#### Scenario: A public toolset wins over a private toolset with the same display name

- **WHEN** a message's real tool-call data names a call `Entity_MCP_Server_show_entity_card`, and `toolsets` includes a private `toolsets/{bucket}/Entity%20MCP%20Server__1.0.0` and a public `toolsets/public/Entity%20MCP%20Server__1.0.0`, both with `displayName: 'Entity MCP Server'`
- **THEN** `useMcpAppTools` calls `client.listAppTools` only for the public toolset id, and the resulting ref has that `toolsetId`

#### Scenario: No toolset name prefixes a collected tool-call name

- **WHEN** no toolset's `displayName` prefixes any tool-call name collected from `messages`
- **THEN** `useMcpAppTools` issues no additional `client.listAppTools` requests beyond the direct-discovery source

#### Scenario: A toolset already queried this session is not re-queried

- **WHEN** the same toolset id was already resolved via indirect discovery for this deployment
- **THEN** a subsequent render with new messages does not re-issue `client.listAppTools` for that same toolset id

---

### Requirement: Each assistant message is matched against the discovered tools at the message level, not via `Stage`

**Revised twice more** (supersedes stage-based correlation — see `design.md` D5, third revision — and the always-fallback bug fixed as tasks.md item 14.1/14.2). `libs/mcp-apps/src/utils/mcp-app.ts`'s `findMcpAppForMessage(message, mcpAppTools)` SHALL:

1. Return `undefined` immediately if `mcpAppTools` is empty or `message.role` is not `MessageRole.Assistant`.
2. Read `message.custom_content.state` and, via `resolveToolCalls` (see the tool-call-data requirement below), collect the set of tool names actually called this turn from whichever of `tool_messages` or `tool_execution_history` is present.
3. Return the first entry of `mcpAppTools` whose `toolName` is the name of a call that already has a result, if any. A call without a result is still running; it never matches.
4. Otherwise, return the first entry of `mcpAppTools` whose `discovery` is `'direct'` (the deployment itself is the MCP server — regardless of `kind`, i.e. whether it's registered as a Toolset or an Application, see tasks.md 14.6), if any — such a deployment's own response IS its MCP App responding, and it typically never populates `custom_content.state` in the first place, so it can never satisfy step 3.
5. Otherwise, return `undefined`. There is no streaming-time guess: the signature is `findMcpAppForMessage(message, mcpAppTools)`. A message that has not yet reported a finished call to a discovered `discovery: 'indirect'` tool — still streaming or settled — never shows the trigger, even though the deployment supports MCP Apps in general.

**Fixed bugs**: step 5's former fallback applied unconditionally, so once any MCP-capable tool was discovered for the conversation, every settled assistant message showed the inline preview forever. A later revision limited it to streaming messages, but then every answer in a conversation that had already used a tool mounted the app while it streamed, whether or not it ever called that tool (issue 9518). The fallback is gone.

#### Scenario: Assistant message with a matched real tool call

- **WHEN** `message.custom_content.state.tool_messages` (or, equivalently, `state.tool_execution_history`) includes a call to a tool named `refresh_data`, and `mcpAppTools` contains an entry with `toolName: 'refresh_data'`
- **THEN** `findMcpAppForMessage` returns that entry

#### Scenario: Message with no tool-call data and only indirectly-discovered tools shows no preview

- **WHEN** `message.custom_content.state` is `undefined` and every entry of `mcpAppTools` has `discovery: 'indirect'`
- **THEN** `findMcpAppForMessage` returns `undefined`

#### Scenario: A call without a result yet shows no preview

- **WHEN** `message.custom_content.state` lists a call to a discovered `discovery: 'indirect'` tool but no result for it, for example while the answer is still streaming
- **THEN** `findMcpAppForMessage` returns `undefined`, so a later answer in a conversation that already used the tool does not mount the app before its own call has finished

#### Scenario: Message with no tool-call data still matches a self-hosted MCP App

- **WHEN** `message.custom_content.state` is `undefined` and `mcpAppTools` contains an entry with `discovery: 'direct'` (whatever its `kind`)
- **THEN** `findMcpAppForMessage` returns that `discovery: 'direct'` entry

#### Scenario: Non-assistant message never matches

- **WHEN** `message.role` is `MessageRole.User` or `MessageRole.System`
- **THEN** `findMcpAppForMessage` returns `undefined` regardless of `mcpAppTools` or `custom_content`

---

### Requirement: The message body renders an always-visible inline preview when a match is found, with a manual expand-to-canvas button

When an assistant message matches a discovered MCP App tool, the message body SHALL render an always-visible inline preview with a manual expand-to-canvas button.

**Revised four times** (supersedes the original `StageItem`-hosted action, the intermediate `MessageActions`-bar placement, the `Stage`-keyed lookup, and the unconditional-auto-open posture — see `design.md` D5, fourth revision / D11). Neither `libs/conversation-stages` (`StageItem`/`StagesPanel`/`CollapsedGroup`) nor `libs/conversation-messages` (`MessageActionsProps`/`MessageActions.tsx`) carry any MCP-Apps-related field. The component is `libs/mcp-apps/src/components/McpAppInlinePreview/McpAppInlinePreview.tsx`, rendered by `apps/chat/src/components/ConversationView/ConversationMessageItem.tsx` inside the message's `afterContent`, after the `CollapsedGroup` stages block and after the grouped visualizer block (`groupedVisualizer`, rendered as `InlineGroupedVisualizer` or an opened-in-canvas placeholder) when the message has one; without a grouped visualizer it comes directly after the stages.

`ConversationMessageItem.tsx` SHALL compute `mcpAppMatch = findMcpAppForMessage(msg, mcpAppTools)` and, when both `mcpAppMatch` and an `onOpenApp` callback are available, render `McpAppInlinePreview` with `match={mcpAppMatch}`, `toolCall={resolveMcpAppToolCallSeed(msg, mcpAppMatch.toolName)}`, the shared `cache` (`McpAppResponseCache`, see the response-cache requirement below), `cacheKey={mcpAppCanvasKey(index)}`, `hostAdapter` (from the app's `useMcpAppHostAdapter('inline')`), `onExpand={() => onOpenApp(mcpAppMatch, mcpAppKey, toolCall)}`, `isOpenedInCanvas={isMcpAppOpenedInCanvas}`, and `openedInCanvasLabel`. **Revised**: `McpAppInlinePreview` is now always rendered — `isMcpAppOpenedInCanvas` no longer swaps the whole component out for a separate placeholder box. Instead, when the message's canvas *is* currently open, the header's action buttons stay visible and only the body area shows `openedInCanvasLabel` centered in place of the mounted app, so the message and the full-width canvas never mount two live instances of the same app at once.

`McpAppInlinePreview` (backed by `useMcpAppInlinePreview`) independently fetches the resource HTML and resolves the tool result — it does not touch `AttachmentCanvas`'s panel/loading-state machinery, so it can render alongside the message instead of taking over a side panel. It renders:

- Nothing (`null`), when `hostAdapter.sandboxUrl` is `null` (no sandbox proxy configured) or `match` is absent — matching `useOpenMcpAppCanvas`'s own no-op posture in that case. This status SHALL be computed synchronously on the initial render (not only inside an effect), so an unconfigured sandbox never renders any part of the preview box, even for a single frame.
- A bordered box spanning the full available width, sized to the mounted app's actual content height (not fixed-height; the body has a `min-h-[100px]` floor so the loading spinner and the error state have a visible area before the app reports its size, and `McpAppCanvasRenderer`'s root uses the same floor, raised to `min-h-[160px]` while it shows its error state), with a header strip above the app — styled like the code block header in `libs/chat-shared`'s Markdown renderer (`MarkdownCodeBlock`: bordered `min-h-10` header with `border-b`, small `GhostIconButton`s in a `flex gap-1` group, `role="toolbar"` with an accessible name). **Revised** (Issue #10010): the header shows no title. The tool and app names are technical identifiers that mean nothing to end users, so the former `match.mcpToolName` / app-name text, its divider and the `headerText` color and `headerNameClassName` typography props are removed. The header is `justify-end` and carries only a reload button (`IconRefresh`) and an expand-to-canvas button (`IconArrowsMaximize`, calling `onExpand`). The header sits outside the app's content so it can never be overlapped by whatever the app draws. The inline preview no longer reads the app's `ui/initialize` info (`onAppInfo`).
- While `isOpenedInCanvas` is `true` (the message's canvas is currently open), the header above (its action buttons) still renders unchanged, but the body area shows `openedInCanvasLabel` centered (a visible `aria-hidden` text, `text-secondary`, paired with an always-mounted visually hidden kit `LiveRegion` that announces the same label, so the polite region exists before the canvas opens) instead of the loading spinner/error/`McpAppCanvasRenderer` below — the app is never mounted twice at once.
- A loading spinner, an error message, or the mounted `McpAppCanvasRenderer` inside that box, depending on fetch/resolve status.
- An app-initiated `ui/request-display-mode` request for `'fullscreen'` expands into the full-width canvas via the same `onExpand` callback the expand button uses; any other requested mode (including `'pip'` and `'inline'`) keeps the preview, and the app is answered with `'inline'` (see the display-mode requirement in `mcp-app-canvas`). The preview passes this mapping to `useMcpAppInlinePreview`'s optional `onRequestDisplayMode` parameter — the hook itself has no opinion on surface switching.
- `useMcpAppInlinePreview` SHALL reload and re-send data to the mounted app only when `computeMcpAppSeedKey(toolCall)`, the `match`, the sandbox URL or the cache key changes, or the user reloads. A message update that hands it a new `toolCall` object with the same data (a like or dislike, a streamed chunk) SHALL NOT unmount the app, re-send `toolInput` or change `content.toolInput`/`content.toolResult`: the MCP Apps spec sends `ui/notifications/tool-input` at most once per view, and an app that receives it again discards its result and waits for one that never arrives.

#### Scenario: Message with a matched tool shows the inline preview below its stages

- **WHEN** `findMcpAppForMessage` returns a match for a message, `onOpenApp` is supplied to `ConversationMessageItem`, and the message's canvas is not open
- **THEN** `McpAppInlinePreview` is rendered below the `CollapsedGroup` stages block (and below the grouped visualizer block when the message has one), full-width, sized to its content

#### Scenario: Message without a match shows no inline preview

- **WHEN** `findMcpAppForMessage` returns `undefined` for a message
- **THEN** no inline preview is rendered

#### Scenario: onOpenApp omitted hides the inline preview even when a match is found

- **WHEN** a message has a match but the caller does not pass `onOpenApp`
- **THEN** no inline preview is rendered

#### Scenario: No sandbox proxy configured hides the inline preview entirely, with no flash

- **WHEN** `hostAdapter.sandboxUrl` is `null` for a message with a match
- **THEN** `McpAppInlinePreview` renders nothing, from its very first render — not even a loading spinner for one frame

#### Scenario: Expanding the inline preview opens the full-width canvas

- **WHEN** the user activates the inline preview's expand button
- **THEN** `onOpenApp` is called with the message's matched tool, canvas key, and tool-call seed, opening `AttachmentCanvas`

#### Scenario: A message update does not re-send tool input to a rendered app

- **WHEN** the inline preview is `Ready` and the message is updated (for example liked), so the preview receives a new `toolCall` object with the same `toolInput`
- **THEN** the preview stays `Ready`, `content.toolInput` and `content.toolResult` keep their identity, and the tool is not called again

---

### Requirement: The canvas never opens automatically; it is reached only via the inline preview's expand button

**Reversed** (supersedes the third revision's auto-open behavior — see `design.md` D5, fourth revision / D11). `apps/chat/src/hooks/attachment/useAutoOpenMcpAppCanvas.ts` and `apps/chat/src/utils/mcp-app.ts`'s `findLastMcpAppMessage` SHALL NOT exist in the codebase — no message's MCP App canvas opens without an explicit user action. `ConversationView.tsx` SHALL NOT call any auto-open hook.

The full-width canvas (`AttachmentCanvas`) opens only when the user activates a matched message's inline preview's expand-to-canvas button (previous requirement), or its reload button while already expanded (see the response-cache requirement below).

#### Scenario: A new matched message never opens the canvas by itself

- **WHEN** the conversation's message list gains a new message for which `findMcpAppForMessage` returns a match
- **THEN** `openMcpAppCanvas` is not called for that match unless the user activates the inline preview's expand button

#### Scenario: Multiple matched messages each only ever show their own inline preview

- **WHEN** the conversation contains more than one message with a match
- **THEN** each such message renders its own inline preview; none of them opens the full-width canvas without its own explicit expand click

---

### Requirement: `useOpenMcpAppCanvas` hook opens the canvas for a discovered tool's UI resource

**Revised twice** (supersedes the `Stage`-keyed signature, and the earlier no-cache/`displayMode: 'inline'` version — see `design.md` D5 third revision, D11, D12). `libs/chat-hooks/src/mcp-apps/useOpenMcpAppCanvas/useOpenMcpAppCanvas.ts`'s `useOpenMcpAppCanvas(cache, hostAdapter, labels, onBeforeOpen?)` SHALL accept a shared `McpAppResponseCache` (see the response-cache requirement below), an `McpAppHostAdapter` (supplying `sandboxUrl`, `hostContext`, `hostInfo`, `fetchResourceHtml`, and `callTool`), `UseOpenMcpAppCanvasLabels` (`forbiddenErrorLabel`, `loadErrorLabel`), and an optional `onBeforeOpen` callback, and expose `openMcpAppCanvas(match: McpAppToolRef, canvasKey?: string, toolCall?: McpAppToolCallSeed, forceReload = false): Promise<boolean>`, following the `openCanvas`/`AttachmentCanvasContext` pattern already used by `useOpenAttachmentCanvas`.

The `hostContext` comes from the adapter, which `ConversationView` builds with the app's `useMcpAppHostAdapter('fullscreen')` on top of the shared `useMcpAppHostContext('fullscreen', …)` (see below) — **not** `'inline'`; the canvas is the full-width, take-over-the-panel presentation, and `'inline'` is reserved for the message-body preview (previous requirement).

Steps:

1. Return `false` immediately if `hostAdapter.sandboxUrl` is `null` (the app adapter passes `config.mcpAppSandboxUrl` from `AppConfigContext` once config is ready, see `mcp-app-sandbox-proxy`) — no sandbox proxy deployed/configured means this feature cannot render safely, same "absence isn't failure" posture as `mcp_apps.domain_override`.
2. Call `onBeforeOpen?.()` synchronously, then `openCanvasLoading(title, canvasKey)`. The hook has no opinion on other panels: `ConversationView` passes `closeSourcesPanel` as `onBeforeOpen` (the canvas and the sources panel replace each other, as for every other canvas trigger in the `canvas` capability; the navigation sidebar is left as the user set it).

**Revised** (tasks.md item 18.2): `title` is `match.mcpToolName` — the matched tool's real name — not the fixed `AttachmentCanvasI18nKeys.McpAppTitle` string used previously. The panel header now shows which tool the mounted app corresponds to instead of a generic "MCP App" label (the inline preview's own header strip shows no title, see the requirement above). `UseOpenMcpAppCanvasLabels`/`McpAppCanvasLabels` no longer carries a `title` field — it was the sole reader of that translation key, which is removed. **Further revised**: once the mounted app completes its `ui/initialize` handshake (`McpAppCanvasRenderer`'s `onAppInfo`, see `mcp-app-canvas`), `AttachmentCanvas` prepends the app's declared name/version before `fileName` in the panel title, app name (inherits the panel title's own size), app version (`dial-caption-text text-secondary`, smaller), a small vertical divider (not a text character, `text-secondary`), then `fileName` (same size as the app name).
3. Compute `seedKey = computeMcpAppSeedKey(toolCall)`. The fresh fetch is `fetchResourceHtml(match.toolsetId, match.resourceUri)` and `resolveMcpAppToolResult(match, toolCall, callTool)` (D10's live-re-call workaround) run in parallel. When `canvasKey` is set and `forceReload` is not, it goes through `cache.getOrFetch(canvasKey, seedKey, fetchFresh)`, which returns a fresh cache hit, joins an in-flight fetch for the same key and seed (e.g. the inline preview still loading), or runs the fetch and stores the result. Otherwise it fetches directly and, when `canvasKey` is set, writes the result with `cache.set(canvasKey, {html, toolResult}, seedKey)`.

**Revised three times** (tasks.md items 14.3, 14.6, and 14.7, fixing missing initial data first for a self-hosted app such as a quick app that is itself the MCP server, then for a quick app only discoverable *indirectly*). `resolveMcpAppToolResult` calls live whenever **either** condition holds:
- `match.discovery === 'direct'` (**not** `match.kind === 'application'` — a directly-discovered `kind: 'toolset'` deployment is just as self-hosting) — passing `seed?.toolInput ?? {}` even with no seed, because such an app is never an LLM-orchestrated tool-call turn and so never populates `custom_content.state` for `resolveMcpAppToolCallSeed` to find a seed in the first place (see the per-message-matching requirement above); or
- `seed?.toolInput != null` — a `discovery: 'indirect'` match whose `toolName` was matched against a *real* tool call actually seen in `custom_content.state` (the per-message-matching requirement's name-match branch), so the exact `toolsetId`/args to re-call are confirmed, not guessed.

It returns `seed?.toolResult` unresolved only for an indirect match with no seed, a case `findMcpAppForMessage` no longer produces, and retries an attempted live call once, after a randomized delay of 500–1000 ms, if it throws; it falls back to `seed?.toolResult` only when the retry throws too.
4. On success, build an `McpAppCanvasContent` with `html`, `sandboxUrl` (from the adapter), `toolInput: toolCall?.toolInput`, `toolResult` (from step 3), `hostContext` (the `'fullscreen'` `McpUiHostContext` above), `hostInfo`, `onToolCall` bound to `hostAdapter.callTool(match.toolsetId, name, args, match.kind)` (the app's adapter forwards it to `mcpAppsApiClient` from `apps/chat/src/server-api/mcp-apps.ts`, which POSTs to the tool-call-forwarding endpoint), `onRequestDisplayMode` bound to a callback that closes the canvas (`closeCanvas()`) and answers `'inline'` when the requested mode is `'inline'`, and answers `'fullscreen'` (keeping the canvas) otherwise — see the display-mode requirement in `mcp-app-canvas` — and `onReload` bound to a closure that invalidates the cache entry (`cache.invalidate(canvasKey)`) and re-invokes `openMcpAppCanvas` with `forceReload: true`. Call `openCanvas(content, title, canvasKey)` and return `true`.
5. On failure (the fetch or tool resolution throws), keep the canvas open and call `openCanvas` with an `ErrorCanvasContent` (`errorType: AttachmentErrorType.Forbidden` with `labels.forbiddenErrorLabel` when the error is an `McpAppResourceFetchError` with status `403`, otherwise `AttachmentErrorType.LoadFailed` with `labels.loadErrorLabel`), titled `match.mcpToolName`, and return `false`. It does not call `closeCanvas()`.

`useMcpAppHostContext(displayMode: 'inline' | 'fullscreen', params: McpAppHostContextParams)` (`libs/chat-hooks/src/mcp-apps/useMcpAppHostContext/useMcpAppHostContext.ts`) is the single source of the `McpUiHostContext` (imported from `@mcp-ui/client`) both the canvas and the inline preview build from. It reads no app context itself: `theme`, the optional resolved `colorScheme`, `mcpAppTheme`, `locale`, `mcpAppUserAgent`, and optional `availableDisplayModes` arrive through `params`, which `apps/chat/src/hooks/attachment/useMcpAppHostAdapter.ts` fills from `AppConfigContext`, `ThemeContext`, and `i18n`. It is populated as follows — this is the UI context delivered to the View during `ui/initialize`:
   - `theme`: `mcpAppTheme ?? colorScheme`, where the app passes `config.mcpAppTheme` and `ThemeContext`'s resolved `colorScheme` — admin override when set, otherwise the scheme of the user's resolved theme. A host that passes no `colorScheme` gets `dark` only for the theme ID `dark` and `light` otherwise. The value is always `light` or `dark`, never a theme ID; the hook makes no unchecked cast.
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

---

#### Scenario: A custom dark theme reaches the View as dark
- **WHEN** the resolved theme is `acme-night` with `colorScheme: "dark"` and `config.mcpAppTheme` is unset
- **THEN** the host context `theme` delivered in `ui/initialize` is `dark`, not `acme-night`

#### Scenario: The admin override still wins
- **WHEN** `config.mcpAppTheme` is `light` and the resolved scheme is `dark`
- **THEN** the host context `theme` is `light`

### Requirement: A per-conversation response cache is seed- and TTL-aware, so a settling tool-call seed always triggers exactly one fresh fetch/re-call

**Added** (`design.md` D12, plus the seed-mismatch fix and namespaced-key revision in D12's follow-ups). `libs/mcp-apps/src/hooks/useMcpAppResponseCache/useMcpAppResponseCache.ts`'s `useMcpAppResponseCache(conversationId)` SHALL hold one shared `Map<string, {html, toolResult, seedKey, cachedAt}>` across all conversations, keyed by `` `${conversationId}:${mcpAppCanvasKey}` `` rather than reset per conversation — an entry for one `conversationId` is never returned by `get` for a different `conversationId`, since the namespaced key never matches. `set` SHALL opportunistically delete any entry older than the TTL (below) on every write, bounding the shared map's size without a per-conversation reset. `ConversationView` SHALL create exactly one instance and share it between `useOpenMcpAppCanvas` and (via a required `mcpAppCache` prop on `ConversationMessageItem`) `useMcpAppInlinePreview`, so the inline preview and the canvas reuse the same fetch/live-tool-recall for a given message.

`get(key, seedKey)` SHALL return `undefined` (a miss) — never a cached entry — when: no entry exists for `key`; the stored entry's `seedKey` does not equal the requested `seedKey`; or more than 15 minutes have elapsed since the entry was written (`cachedAt`). `seedKey` SHALL be computed by `libs/mcp-apps/src/utils/mcp-app.ts`'s `computeMcpAppSeedKey(toolCall)` — `undefined` when `toolCall` itself is `undefined` (a message whose `custom_content.state` has not yet arrived), otherwise `JSON.stringify(toolCall.toolInput ?? null)`.

This exists so an entry written without a seed (`seedKey: undefined`, as for a directly discovered app that has no tool call) is never served once a real seed becomes available, which would permanently skip D10's live tool re-call. An indirect match no longer produces a seedless entry: `findMcpAppForMessage` matches it only after its call has a result.

`invalidate(key)` SHALL delete the entry (and any in-flight fetch for that key) unconditionally, used by both surfaces' reload actions. `getOrFetch(key, seedKey, fetchFn)` SHALL return the `get` hit when there is one, otherwise join an in-flight fetch for the same key and `seedKey`, or start `fetchFn`, `set` its result, and share that promise with concurrent callers until it settles.

#### Scenario: A seedless entry is not reused once the seed settles

- **WHEN** an entry for `key` was written with `seedKey: undefined` (message not yet settled), and a later call to `get(key, seedKey)` passes a defined `seedKey` (the message has since settled to a real tool call)
- **THEN** `get` returns `undefined`, so the caller re-fetches and re-resolves the tool result

#### Scenario: A matching, fresh seed is served from cache

- **WHEN** `get(key, seedKey)` is called with the same `seedKey` an entry for `key` was `set` with, less than 15 minutes ago
- **THEN** `get` returns that entry's `html`/`toolResult`

#### Scenario: An entry older than 15 minutes is treated as a miss

- **WHEN** `get(key, seedKey)` is called with a matching `seedKey`, but the entry was `set` more than 15 minutes ago
- **THEN** `get` returns `undefined`

#### Scenario: Entries are namespaced per conversation

- **WHEN** an entry was `set` for `key` under one `conversationId`, and `useMcpAppResponseCache` is later called with a different `conversationId`
- **THEN** `get(key, seedKey)` under the new `conversationId` returns `undefined`, regardless of `seedKey`, since it resolves a differently-namespaced map entry

---

### Requirement: Real tool-call input/result data seeds the mounted app from `custom_content.state`, in either of two known orchestrator shapes

**Revised** (supersedes the earlier markdown-regex-parsing workaround and the `tool_messages`-only version of this requirement — see `design.md` D8). `libs/mcp-apps/src/utils/mcp-app.ts`'s internal (non-exported) `resolveToolCalls(state)` SHALL normalize whichever of `state.tool_messages` (LangChain-style) or `state.tool_execution_history` (OpenAI chat-completion-style) is present into one internal `Map<tool_call_id, { name, args, result? }>`:

- For `tool_messages`: pair each `type: 'ai'` entry's `tool_calls[].{name,args,id}` with the matching `type: 'tool'` entry's `{tool_call_id, content}`.
- For `tool_execution_history`: pair each `role: 'assistant'` entry's `tool_calls[].{id, function: {name, arguments}}` with the matching `role: 'tool'` entry's `{tool_call_id, content}`; `function.arguments` is a JSON-encoded string and SHALL be parsed into an object (falling back to `{}` if parsing fails or the parsed value isn't an object) before use as `args`.

`resolveMcpAppToolCallSeed(message, toolName)` SHALL find the resolved pair whose `name` equals `toolName` and return `{ toolInput: <args>, toolResult: { content: [{ type: 'text', text: <result content> }] } }` — or `undefined` if `state` is absent or no pair matches. `findMcpAppForMessage` SHALL likewise collect called-tool names from `resolveToolCalls(state)` rather than reading `tool_messages` directly, so both orchestrator shapes drive tool discovery/matching identically.

**Fixed bug** (tasks.md item 14.4): when the same `toolName` was called more than once in the turn (a retry after a failed first attempt with corrected arguments — confirmed via a real "NT Weather App" conversation, first call `location: "London,UK"` → `Location not found`, retried with `location: "London"` → success), `resolveMcpAppToolCallSeed` SHALL return the **last** matching pair by call order, not the first — an earlier attempt's failure is superseded, not authoritative, and must never win over a later successful retry.

`libs/chat-shared`'s `Message.custom_content` SHALL include an optional `state?: Record<string, unknown>` field — opaque DIAL stateful-app state echoed back verbatim on the next turn. `libs/chat-shared` (`src/models/chat.ts`) also exports the `MessageState` interface and its sub-interfaces, and `libs/mcp-apps`'s `resolveToolCalls` (`src/utils/mcp-app.ts`) reads `custom_content.state` as `MessageState`: `MessageState { tool_messages?: ToolStateMessage[]; tool_execution_history?: ToolExecutionHistoryMessage[] }`, `ToolStateMessage { type: string; name?: string; tool_calls?: ToolCallRequest[]; tool_call_id?: string; content?: string }`, `ToolCallRequest { name: string; args: Record<string, unknown>; id: string }`, `ToolExecutionHistoryMessage { role: string; tool_calls?: OpenAiToolCall[]; tool_call_id?: string; content?: string }`, `OpenAiToolCall { id: string; type: string; function: { name: string; arguments: string } }`. Both fields are wire-verbatim and orchestrator-specific — a given orchestrator is expected to emit at most one (confirmed: `tool_messages` for the StatGPT agent, `tool_execution_history` for a second, unrelated app; neither is a general DIAL Core or MCP Apps spec guarantee). Both `apps/chat-api/src/conversations/utils/apply-chunk.server.ts` and `libs/chat-hooks/src/conversation/useConversationStream/apply-chunk.ts` SHALL extract `delta.custom_content.state` from SSE chunks and merge it wholesale (replace, not accumulate) into `Message.custom_content.state`, alongside the existing `stages`/`attachments`/`form_schema`/`annotations` handling.

#### Scenario: Matching tool_messages pair seeds toolInput and toolResult

- **WHEN** `message.custom_content.state.tool_messages` contains an `'ai'` entry with `tool_calls: [{ name: 'refresh_data', args: { location: 'London' }, id: 'call-1' }]` and a `'tool'` entry with `{ tool_call_id: 'call-1', content: 'ok' }`
- **THEN** `resolveMcpAppToolCallSeed(message, 'refresh_data')` returns `{ toolInput: { location: 'London' }, toolResult: { content: [{ type: 'text', text: 'ok' }] } }`

#### Scenario: Matching tool_execution_history pair seeds toolInput and toolResult, parsing the JSON arguments string

- **WHEN** `message.custom_content.state.tool_execution_history` contains a `role: 'assistant'` entry with `tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'weather_get_weather', arguments: '{"location":"Kyiv, UA"}' } }]` and a `role: 'tool'` entry with `{ tool_call_id: 'call-1', content: 'Weather in Kyiv: ...' }`
- **THEN** `resolveMcpAppToolCallSeed(message, 'weather_get_weather')` returns `{ toolInput: { location: 'Kyiv, UA' }, toolResult: { content: [{ type: 'text', text: 'Weather in Kyiv: ...' }] } }`

#### Scenario: Two calls to the same tool seed from the last (retried) call, not the first (failed) one

- **WHEN** `message.custom_content.state.tool_execution_history` contains, in order: a failed call `{ id: 'call-1', function: { name: 'weather_get_weather', arguments: '{"location":"London,UK"}' } }` paired with `{ tool_call_id: 'call-1', content: 'Error: Location not found: London,UK' }`, then a successful retry `{ id: 'call-2', function: { name: 'weather_get_weather', arguments: '{"location":"London"}' } }` paired with `{ tool_call_id: 'call-2', content: 'Weather in London: ...' }`
- **THEN** `resolveMcpAppToolCallSeed(message, 'weather_get_weather')` returns `{ toolInput: { location: 'London' }, toolResult: { content: [{ type: 'text', text: 'Weather in London: ...' }] } }` — the retried call's data, not the failed first attempt's

#### Scenario: Neither field present yields no seed

- **WHEN** `message.custom_content.state` is `undefined`
- **THEN** `resolveMcpAppToolCallSeed` returns `undefined`

#### Scenario: Chunk with a state field reaches the persisted message

- **WHEN** an SSE delta arrives with `custom_content.state.tool_messages` or `custom_content.state.tool_execution_history` populated
- **THEN** the merged `Message.custom_content.state` reflects that same data, on both the live-streaming path and the persisted/reloaded path

---

### Requirement: No feature-flag gating

The inline preview SHALL NOT be gated behind `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES` — availability is driven entirely by whether `useMcpAppTools` discovered any UI-capable tool for the active deployment (which itself depends on the upstream MCP tool declaring a UI resource) and whether a sandbox proxy is configured (`hostAdapter.sandboxUrl`, from `config.mcpAppSandboxUrl`).

**RTL impact:** none — the preview box is a normal block-level element in the message flow, direction-agnostic.

#### Scenario: Available whenever the deployment has a discovered tool and a sandbox proxy is configured, without any flag check

- **WHEN** `useMcpAppTools` returns a non-empty array for the active deployment, and `hostAdapter.sandboxUrl` is set
- **THEN** the inline preview is shown for each assistant message that `findMcpAppForMessage` matches against the discovered tools (there is no `mcpAppTools[0]` fallback), regardless of any `ENABLED_FEATURES` configuration
