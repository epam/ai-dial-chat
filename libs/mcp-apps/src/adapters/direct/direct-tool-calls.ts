import type { McpAppToolCallSeed, McpAppToolRef } from '../../models/mcp-apps';

/*
 * Direct adapter (tool-call side). NOT temporary: a deployment with
 * `features.mcp` is itself the MCP server, so this rule stays for toolsets and
 * MCP-server apps. It holds a rule, not an extractor: a direct tool reads tool
 * calls through the first adapter that finds any (`extractMessageToolCalls`).
 * A rule that depends on a guess about some agent belongs in its own file here,
 * with the "TEMPORARY … replace when …" comment. The discovery side lives in
 * `libs/chat-hooks/src/mcp-apps/adapters/direct`.
 */

/**
 * Whether a matched direct tool may be called live again with the seed's
 * arguments: they must be recorded by the agent, not recovered from display
 * text, and present. A recorded `{}` is replayed, since nothing is declared
 * as required.
 * @param _match - the matched direct tool
 * @param seed - the tool call recovered from the message, if any
 */
export const canReplayDirectCall = (
  _match: McpAppToolRef,
  seed: McpAppToolCallSeed | undefined,
): boolean => seed?.isDisplayDerived !== true && seed?.toolInput != null;
