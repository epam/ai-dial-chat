# Design

## Context

The adapter split (change `mcp-app-adapters-dial-loop`, PR #10044) gave the quick app and the DIAL loop their own folders, each with a tool-call half in `libs/mcp-apps/src/adapters/<kind>/` and a discovery half in `libs/chat-hooks/src/mcp-apps/adapters/<kind>/`. Direct got only a discovery half (`libs/chat-hooks/src/mcp-apps/adapters/direct/direct-discovery.ts`). Its two rules still sit in the generic `libs/mcp-apps/src/utils/mcp-app.ts`:

- `findMcpAppForMessage` ends with `return mcpAppTools.find((tool) => tool.discovery === McpAppToolDiscovery.Direct)`, the no-evidence fallback;
- `resolveMcpAppToolResult` treats every direct match as confirmed and calls `callTool(…, replayInput ?? {}, …)`.

Temporary logs on a real application with `features: { mcp: true, chatCompletion: true }` showed, in order:

| Message | Branch | Live call |
|---|---|---|
| "hi", no `custom_content` | fallback → direct tool | `{}`, `missingRequired: ["query"]`, `isError: true` |
| question, streaming (`stages` only) | fallback on every update | `{}` again |
| question, final (`state.tool_messages`, finished `Query_Data`) | evidence → direct tool | `{ query: … }`, `structuredContent` returned |

So evidence matching already works for this app; only the fallback and the `{}` replay are wrong. The tool listing in chat-api (`apps/chat-api/src/toolsets/mcp-app.service.ts`, `listAppTools`) reads `tools/list` but returns only `toolName` and `resourceUri`; `inputSchema` is dropped.

## Goals / Non-Goals

**Goals:**

- A direct tool is mounted only on evidence, like every other kind.
- A direct tool is never called with arguments that it declares as required and that are missing; never with `{}` as a stand-in.
- All Direct-specific rules live in Direct adapter folders, so the generic file holds no kind rule and quick app / DIAL loop code is not touched.
- The hybrid quick app with `features.mcp` keeps working, through a removable TEMPORARY file.
- One test pins the behavior of every kind for the same four message types.

**Non-Goals:** see the proposal (transport-failure canvas, sandbox error, internal-name mapping, quick-app prefix false positive, D10 duplicate call).

## Decisions

### D1. Direct gets a tool-call-side adapter folder, holding the re-call rule

New `libs/mcp-apps/src/adapters/direct/direct-tool-calls.ts` exports `canReplayDirectCall(match, seed)` (name final at implementation): true when the seed has recorded, not display-derived, arguments and they contain every name in `match.requiredArguments`. A recorded `{}` passes only when nothing is required. The quick-app extractor also yields `{}` when `function.arguments` does not parse; such a call is then replayed with `{}` for a tool that requires nothing, which is what the tool would accept anyway. `resolveMcpAppToolResult` keeps its generic shape and asks the adapter for the direct case:

```ts
const isConfirmed =
  (match.discovery === McpAppToolDiscovery.Direct && canReplayDirectCall(match, seed)) ||
  (match.discovery === McpAppToolDiscovery.Indirect && replayInput != null);
// liveCall passes replayInput, never `?? {}`
```

The Indirect branch keeps its current condition, character for character, so quick-app behavior is unchanged. Configured stays excluded. Model: the quick-app and DIAL loop folders (`libs/mcp-apps/src/adapters/quick-app/quick-app-tool-calls.ts`, `libs/mcp-apps/src/adapters/dial-loop/dial-loop-tool-calls.ts`).

Direct still reads tool calls through `extractMessageToolCalls` (first adapter that finds calls), as the adapter requirement in `mcp-app-trigger` states; no extractor changes. The direct folder holds a rule, not an extractor, so it is not registered in `TOOL_CALL_ADAPTERS` and needs no `ADAPTER_CASES` entry; the matrix test (D5) covers it. The new file says the direct adapter is not temporary, as `.claude/rules/mcp-apps-adapters.md` requires. The adapter requirement added by `mcp-app-adapters-dial-loop` says every adapter is temporary and has an extractor; this change modifies it to name Direct as the non-temporary adapter whose tool-call side is a rule, with any temporary rule in its own file, and task 4.2 updates the rules file the same way.

*Alternative:* leave the rule inline in `mcp-app.ts`. Rejected: it is the last kind rule in the generic file, and the user asked that Direct fixes touch Direct code only.

### D2. The no-evidence fallback is deleted, not moved

`findMcpAppForMessage` returns `undefined` after the `MATCH_ORDER` loop. `MATCH_ORDER` and `extractToolCallsForDiscovery` are unchanged. The loop already returns a direct tool when a finished call matches it, which covers the real application. The tests that pin the old behavior are rewritten in the same task: "always matches a directly discovered tool…" in `libs/mcp-apps/src/utils/tests/mcp-app.findMcpAppForMessage.spec.ts`, "falls back to the direct tool when no call matches" in `libs/mcp-apps/src/adapters/tests/adapters.conformance.spec.ts`, and "re-calls a direct match with empty input…" in `libs/mcp-apps/src/utils/tests/mcp-app.resolveMcpAppToolResult.spec.ts`. `mcp-app.matchStability.spec.ts` has no direct case and stays as it is.

*Alternative:* move the fallback into the Direct adapter behind a condition (e.g. `features.chatCompletion !== true`). Rejected: every app you can chat with in DIAL Chat serves chat completions, so the flag does not separate the two cases, and no live app needs the fallback.

### D3. Required argument names travel from chat-api to the direct ref

- `apps/chat-api/src/toolsets/dto/mcp-app.dto.ts`: `McpAppToolSummaryDto` gains `requiredArguments?: string[]` with `@ApiPropertyOptional({ type: [String] })`, `@IsOptional()`, `@IsArray()` and `@IsString({ each: true })`, like the DTO's other fields.
- `McpAppService.listAppTools` fills it from `inputSchema.required`, keeping only strings, omitting the field when there is no array. `McpTool` gains `inputSchema?: { required?: unknown }`.
- `npm run openapi` regenerates `libs/chat-api-client` (Nx project `chat-api-client`); `McpAppToolSummary` in `libs/chat-hooks/src/mcp-apps/mcp-apps-api-client.ts` is an alias of the DTO, so it follows.
- `McpAppToolRef` (`libs/mcp-apps/src/models/mcp-apps.ts`) gains optional `requiredArguments?: string[]`. Only `discoverDirectTools` sets it. Quick-app and DIAL loop discovery receive the field from the same endpoint and ignore it; using it later is one line in their mapping.

The endpoint keeps its route, auth (session guard, as today) and status codes; the field is additive, so an older frontend ignores it and a ref without it passes the guard (fails open, matching today's behavior for that ref).

Only presence is checked. Full JSON Schema validation would need a validator in the lib for a heuristic gate and could reject calls the server accepts. Rejected.

### D4. The hybrid quick app gets an alias ref in its own TEMPORARY file

New `libs/chat-hooks/src/mcp-apps/adapters/direct/self-prefixed-quick-app.ts` (name final at implementation) exports a function that, for a deployment of type `application`, returns for each discovered direct ref a copy with `toolName: sanitizeToolName(`${displayName}_${ref.mcpToolName}`)`. It imports `sanitizeToolName` from the package root `@epam/ai-dial-mcp-apps`, exactly as `quick-app-discovery.ts` does, so no file in a quick-app folder changes and no adapter imports another adapter's folder. `useMcpAppTools` builds it in a `useMemo` over the direct refs and adds the result to its returned list; `discoverDirectTools` is not involved, so a change of the host's `toolsets` never re-runs direct discovery or resets the quick-app state. Removing the hack is deleting the file and that memo. The file carries the `TEMPORARY … replace when …` comment naming the archived D9 assumption.

`DeploymentItemDto.displayName` is `string | Record<string, string>`. The alias is built for the string, or once per distinct value of the map, because the name QuickApps used is not known here. An alias equal to the plain tool name is skipped. `useMcpAppTools` reads `deployment.displayName` and keys the names by value.

`MATCH_ORDER` tries direct tools first, so an alias would win over an indirect tool of an external toolset with the same sanitized display name. To avoid that, no alias is built when a toolset in the host's `toolsets` list (already a `useMcpAppTools` parameter) has the same sanitized display name as the application; the hook passes those names to the alias builder.

*Previously considered:* moving `sanitizeToolName` to `libs/mcp-apps/src/utils/`. Not needed, because the function is already a public export of the package; moving it would edit the quick-app folder for nothing.

Matching needs no change: the alias ref's `toolName` equals the recorded call name, `mcpToolName` is what the live call sends — the same two-name scheme quick-app discovery uses (`libs/chat-hooks/src/mcp-apps/adapters/quick-app/quick-app-discovery.ts`, `discoverQuickAppTools`).

*Alternative:* prefix-tolerant matching for every direct tool. Rejected: a guess applied to all apps, where the alias is exact.

### D5. One scenario test pins the behavior matrix

New `libs/mcp-apps/src/utils/tests/mcp-app.behaviorMatrix.spec.ts`. Rows: quick app, DIAL loop, direct, direct hybrid. Columns: no call, call without result, finished call, finished call missing a required argument (direct rows). Each cell runs `findMcpAppForMessage` → `resolveMcpAppToolCallSeed` → `resolveMcpAppToolResult` with a `vi.fn()` `callTool` and asserts mount (match or not), whether `callTool` ran and with which arguments. Samples reuse `makeAssistantMessage` and the quick-app/loop samples from `libs/mcp-apps/src/adapters/tests/adapter-fixtures.ts`; the direct sample is shaped like the logged final message (`state.tool_messages` with one finished call) with neutral names. Discovery-side behavior (required arguments, alias) is tested in `libs/chat-hooks`: `adapters/direct/tests/direct-discovery.spec.ts` for the field, `adapters/direct/tests/self-prefixed-quick-app.spec.ts` for the alias builder, and `useMcpAppTools.spec.ts` for the hook wiring, since `libs/mcp-apps` cannot import `libs/chat-hooks`: the hybrid row of the matrix uses a hand-built alias ref, so the alias builder itself is pinned there (string name, localized map with a duplicate value, toolset collision, toolset deployment).

### D6. Library isolation

Nothing host-specific enters the libs: chat-api still owns the Core call and the `inputSchema` read; `libs/chat-hooks` only reads a typed field from the configured `McpAppsApiClient`; `libs/mcp-apps` only reads a field on its own model. No new strings, no i18n keys, no UI change.

## Risks / Trade-offs

- **An app that relied on the fallback loses its widget.** Mitigation: no live case known; the hybrid quick app is kept by D4; a new case gets its own TEMPORARY file in the Direct adapter.
- **Direct app whose calls are recorded under internal names shows no widget** (the deployment named in issue #10222). Accepted; it is the issue's expected result.
- **Required check fails open** when a ref lacks the field (older chat-api, a tool with no `required`). Accepted: same as today, and the server still rejects bad arguments.
- **Alias collision.** An application whose display name prefix plus a tool name equals another tool's plain name of the same app would add a duplicate name; the worst case is the wrong UI tool of the same app, accepted for a temporary rule. A collision with an external toolset of the same name is avoided by D4.
- **Hybrid assumption unverified.** No hybrid app was observed in this investigation; the alias relies on the archived D9 description. The smoke check asks the tester to record the real call name if the widget does not appear.
- **Cache and inline preview.** The seed key is `JSON.stringify(toolInput)`. A direct match that is not re-called caches the seed's result under that key; since nothing mounts without a seed any more, the "entry written without a seed" path in `docs/mcp-apps.md` is no longer reached by a direct app, and that sentence is updated.
- **Archive order.** The delta modifies the stage-seed requirement that `mcp-app-adapters-dial-loop` adds and removes the matching requirement that change modifies. That change must be archived first.

## Follow-ups

Recorded here and as unchecked tasks in group 6, not done in this change:

- Issue #10222, expectation 3: a canvas whose live call fails in transport (network, JSON-RPC error, failed `mcp-app-tool-call`) shows an error or is not mounted, instead of waiting for a result forever. A tool error (`isError: true`) keeps reaching the app.
- Quick-app prefix discovery matches unrelated `X_y` call names (a toolset `Query` for a call `Query_Data`), costing an extra `tools/list` request.
- The D10 live re-call repeats a tool call the agent already made; on the observed deployment it took 42 s.
- The hybrid alias, once checked on a live hybrid app, or removed if Core starts reporting which deployment's tool a call belongs to.
