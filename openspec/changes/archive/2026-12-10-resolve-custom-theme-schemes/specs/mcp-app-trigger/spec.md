## MODIFIED Requirements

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

#### Scenario: A direct match without real arguments is not called

- **WHEN** `openMcpAppCanvas` is called for a `discovery: 'direct'` match whose `toolCall` is `undefined` or marked display-derived
- **THEN** `resolveMcpAppToolResult` does not call `callTool` and the canvas is seeded with `toolCall?.toolResult`

---

#### Scenario: A custom dark theme reaches the View as dark
- **WHEN** the resolved theme is `acme-night` with `colorScheme: "dark"` and `config.mcpAppTheme` is unset
- **THEN** the host context `theme` delivered in `ui/initialize` is `dark`, not `acme-night`

#### Scenario: The admin override still wins
- **WHEN** `config.mcpAppTheme` is `light` and the resolved scheme is `dark`
- **THEN** the host context `theme` is `light`
