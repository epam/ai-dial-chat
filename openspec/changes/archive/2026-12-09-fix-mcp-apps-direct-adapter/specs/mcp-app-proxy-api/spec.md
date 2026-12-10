# Spec Delta

## MODIFIED Requirements

### Requirement: `McpAppController` lists a deployment's MCP tools

`McpAppController` SHALL also expose two `tools/list` routes, both taking `ListMcpAppToolsQueryDto` query params — `deploymentId` (`@IsString`, `@MaxLength(2048)`, `@IsSafeDeploymentId`) and `kind` (`McpDeploymentKindDto`) — as query params rather than a path segment, so an application id is not split by Express and does not collide with `ToolsetsController`'s `:toolsetName` route:

- `GET /api/v1/toolsets/mcp-apps/tools` (operationId `listMcpAppTools`) — returns `ListMcpAppToolsResponseDto { tools }`, only the tools that declare `_meta.ui.resourceUri`. Each entry carries `toolName`, `resourceUri` and, **added for issue 10222**, `requiredArguments`: the string names from the tool's `inputSchema.required`, omitted when the tool declares no `inputSchema.required` array. Non-string entries are dropped.
- `GET /api/v1/toolsets/mcp-apps/tool-names` (operationId `listMcpToolNames`) — returns `ListMcpToolNamesResponseDto { toolNames }`, every tool name unfiltered (used by the toolset editor's "Allowed tools" picker).

Both document `400` (invalid `deploymentId` or `kind`), `401`, `404` (deployment not found), `502` (Core answered the proxied `tools/list` with a JSON-RPC error or a `5xx`), and `503` (Core unreachable, timed out, or answered with an unparsable body). The frontend calls them through `listAppTools` and `listToolNames` in `libs/chat-hooks/src/mcp-apps/mcp-apps-api-client.ts`.

#### Scenario: Only MCP Apps-capable tools are listed

- **WHEN** a deployment's `tools/list` returns one tool with `_meta.ui.resourceUri` and one without
- **THEN** `GET /api/v1/toolsets/mcp-apps/tools` returns only the first tool
- **AND** `GET /api/v1/toolsets/mcp-apps/tool-names` returns both tool names

#### Scenario: Required argument names are listed with each tool

- **WHEN** a UI tool's `inputSchema` is `{ "type": "object", "properties": { "query": {} }, "required": ["query"] }`
- **THEN** its entry in `GET /api/v1/toolsets/mcp-apps/tools` has `requiredArguments: ["query"]`

#### Scenario: A tool without required arguments has none listed

- **WHEN** a UI tool's `inputSchema` has no `required` array, or the tool has no `inputSchema`
- **THEN** its entry has no `requiredArguments` field
