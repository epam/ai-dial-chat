import type { McpAppToolRef } from '../../models/mcp-apps';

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
 * Whether a matched direct tool may be called live again with the given
 * arguments: they must be present and contain every name in
 * `match.requiredArguments`. A recorded `{}` is replayed only when nothing is
 * required; a ref without the field has no requirement. The caller passes only
 * real arguments, never ones recovered from display text.
 * @param match - the matched direct tool
 * @param replayInput - the real arguments of the finished call, if any
 */
export const canReplayDirectCall = (
  match: McpAppToolRef,
  replayInput: Record<string, unknown> | undefined,
): boolean =>
  replayInput != null &&
  (match.requiredArguments ?? []).every((name) =>
    Object.prototype.hasOwnProperty.call(replayInput, name),
  );
