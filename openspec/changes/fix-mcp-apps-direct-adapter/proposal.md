# Proposal

## Why

An application that serves its own chat completions **and** exposes an MCP endpoint (`features.mcp`) gets an MCP App mounted under every assistant reply, including a plain "hi" ([issue #10222](https://github.com/epam/ai-dial-chat/issues/10222)). The chat then calls the app's UI tool with `{}`; a tool with a required argument answers with a validation error, which the widget shows. Temporary diagnostic logs on a real deployment of such an application (its UI tool, the one with the `ui://` resource, is `Query_Data`, with `required: ["query"]`) confirmed the cause:

- the "hi" reply has no `custom_content.state` and no tool call, yet `findMcpAppForMessage` returns the direct tool through its no-evidence fallback (`libs/mcp-apps/src/utils/mcp-app.ts`, `findMcpAppForMessage`);
- `resolveMcpAppToolResult` then re-calls that tool with `{}`, although its `inputSchema` declares `query` as required;
- the same happens on every streaming update before the final `state` arrives;
- once the final message carries `state.tool_messages` with a finished `Query_Data` call, the direct tool matches by evidence and is re-called with the real arguments, which works.

The fallback dates from the first MCP Apps design (archived `2026-09-30-mcp-apps-support`, D9/D10), which assumed that an application with `features.mcp` is its MCP App. That is not true for an application whose chat completions come from its own agent. Direct is also the only kind whose logic still sits in the generic matching file instead of an adapter folder, so this change moves it there.

## What Changes

- **Direct adapter folder.** Move the Direct-specific rules out of `libs/mcp-apps/src/utils/mcp-app.ts` into `libs/mcp-apps/src/adapters/direct/`, next to the quick-app and DIAL loop adapters. The generic file keeps no kind-specific rule.
- **No mount without evidence (BREAKING for apps that relied on the fallback).** Remove the no-evidence Direct fallback: a direct tool is mounted only for a message that carries a finished call of that tool, like every other kind. An app that never records its calls in the message loses its widget; no such live app is known (see Non-goals).
- **No empty input in place of missing arguments.** A direct match is re-called live only with the arguments its call really recorded (not display-derived). Without them the app keeps the seed, as a DIAL loop match already does.
- **Required-argument guard.** `GET /api/v1/toolsets/mcp-apps/tools` also returns each tool's required argument names (`inputSchema.required`). Direct discovery carries them on the tool ref, and a direct match is never re-called when one of them is missing from the arguments.
- **TEMPORARY hybrid quick app (behavior change for that case).** A quick app that was given `features.mcp` (archived design D9) records its own tools in `state` as `<AppName>_<tool>`. Today it shows its widget under every reply through the fallback. After this change it shows it only for a reply with a finished call, matched through a second direct ref named `sanitizeToolName("<app display name>_<tool>")`. The rule lives in its own file in the Direct discovery folder with a TEMPORARY comment and imports `sanitizeToolName` from the package root, as quick-app discovery already does; no quick-app file changes. The name-prefix assumption has not been checked on a live hybrid app; the smoke check covers it when one is available.
- **Behavior matrix test and smoke checklist.** One scenario test runs every kind (quick app, DIAL loop, direct, direct hybrid) from matching through the live re-call with a fake `callTool`, for four messages: no tool call, a call still running, a finished call, and missing required arguments. The spec gets a QA-readable manual checklist for the same cases.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `mcp-app-trigger`: per-message matching loses the direct fallback; the live re-call of a direct match needs recorded arguments and the required ones; direct discovery adds the hybrid alias; the adapter requirement names Direct as the one non-temporary adapter; a fixed behavior matrix per app kind.
- `mcp-app-proxy-api`: the MCP App tool listing also returns each tool's required argument names.

## Problem, solution, non-goals

**Problem.** A direct tool mounts and is called with `{}` under every assistant message of an application that has its own agent.

**Solution.** Treat a direct tool like every other kind: evidence first, recorded arguments only, required arguments present. Keep the rules in Direct adapter folders.

**Non-goals.**

- Issue #10222 also expects a canvas whose tool result cannot be resolved (a failed transport call: network, JSON-RPC error) to show an error or not mount, instead of loading forever. That stays as it is and is recorded as a follow-up; this change does not close that part of the issue.
- The sandbox error ("Timed out waiting for sandbox proxy iframe to be ready") stays visible as it is: it is the fastest diagnosis of a missing sandbox.
- A direct application whose agent records calls under names that differ from its MCP tool names shows no widget. The issue mentions a UI tool name different from the one observed here; if a deployment really differs, showing its widget would need a name mapping the app does not publish.
- An app whose every reply is its MCP App but that never records its calls loses the widget. No live example is known; if one appears, it gets its own TEMPORARY file in the Direct adapter, like the hybrid.
- The quick-app prefix discovery also matches unrelated `X_y` call names (a public toolset `Query` for a call `Query_Data`), which costs one extra `tools/list` request. Recorded as a follow-up.
- The live re-call of D10 repeats a heavy tool call the agent already made (42 s on the observed deployment). Recorded as a follow-up.

## Alternatives considered

- **Keep the fallback, only skip the call when required arguments are missing.** Fixes the error text but still mounts a canvas under every "hi" of an app whose tool has no required argument. Rejected.
- **Per-deployment flag "this app is its MCP App".** Needs a Core field or host-side knowledge of deployments. Core changes are out of scope, and an env mapping is fragile. Rejected.
- **Prefix-tolerant matching for every direct tool.** A guess for all apps. Rejected in favor of an exact alias built from the deployment's own display name, in its own removable file.

## Acceptance criteria

- On an application with `features.mcp: true` whose UI tool requires an argument, sending "hi" shows no MCP App box under the reply, and the browser's Network tab shows no `POST …/mcp-app-tool-call` request.
- On the same application, a question that makes its agent call the UI tool shows the MCP App box after the reply finishes, filled with that call's data; no box appears while the reply streams.
- Quick-app (without `features.mcp`) and DIAL loop widgets behave as before: shown only after a finished call, quick app re-called with real arguments, loop seeded from its stage without a re-call.
- The behavior matrix test passes for all four kinds and four message types.

## Impact

- `libs/mcp-apps`: new `src/adapters/direct/`, `src/utils/mcp-app.ts` (fallback and Direct gate removed), `src/models/mcp-apps.ts` (optional required-argument field on `McpAppToolRef`), tests and README.
- `libs/chat-hooks`: `src/mcp-apps/adapters/direct/` (required arguments, hybrid alias file), README. The lib still learns everything through `McpAppsApiClient` and the deployment and toolsets the host already passes; no host knowledge enters it.
- `apps/chat-api`: `McpAppToolSummaryDto` gains optional `requiredArguments`, filled from `inputSchema.required`; OpenAPI regenerated; `libs/chat-api-client` regenerated.
- Docs and rules: `docs/mcp-apps.md` (Direct row, hybrid row, matching and re-call sections), `.claude/rules/mcp-apps-adapters.md` (Direct folder, which files are TEMPORARY, the test command).
- i18n: no new user-visible strings.
- Rollback: revert the commit. The API field is optional and additive, so an older frontend ignores it and a newer frontend without it skips the guard.
- Order with the open change `mcp-app-adapters-dial-loop`: it adds and modifies requirements this change edits. It is implemented but not archived; it must be archived before this one.
