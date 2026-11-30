import type { Message } from '@epam/ai-dial-chat-shared';
import type { McpAppToolCall } from '../models/mcp-apps';
import { McpAppToolDiscovery } from '../types/mcp-apps';
import { extractDialLoopToolCalls } from './dial-loop/dial-loop-tool-calls';
import { extractQuickAppToolCalls } from './quick-app/quick-app-tool-calls';

/**
 * Tool-call adapters, one per kind of app, in priority order. Each reads the
 * shape its agent reports and yields nothing for a message that does not carry
 * it. For a tool of unknown or direct kind the first adapter that yields calls
 * wins, so a quick app's structured `state` is never mixed with, or overridden
 * by, text recovered from stages. To drop a kind, delete its folder and its
 * line here, and its case in `extractToolCallsForDiscovery`.
 */
export const TOOL_CALL_ADAPTERS: ReadonlyArray<
  (message: Message) => McpAppToolCall[]
> = [extractQuickAppToolCalls, extractDialLoopToolCalls];

/**
 * Returns the tool calls of the first adapter that recovers any from one message.
 * @param message - assistant message
 */
export const extractMessageToolCalls = (message: Message): McpAppToolCall[] => {
  for (const extract of TOOL_CALL_ADAPTERS) {
    const calls = extract(message);
    if (calls.length > 0) return calls;
  }
  return [];
};

/**
 * Returns the tool calls to match and seed a tool of the given discovery kind:
 * an `Indirect` (quick-app) tool reads only `state`, a `Configured` (DIAL loop)
 * tool reads only stages, and any other kind takes the first adapter that
 * finds calls. Binding the source to the tool's kind keeps the chosen tool
 * stable when a message later gains a second source, such as a loop reply that
 * ends with `state`.
 * @param message - assistant message
 * @param discovery - how the matched tool was discovered; omit for the first adapter that finds calls
 */
export const extractToolCallsForDiscovery = (
  message: Message,
  discovery?: McpAppToolDiscovery,
): McpAppToolCall[] => {
  switch (discovery) {
    case McpAppToolDiscovery.Indirect:
      return extractQuickAppToolCalls(message);
    case McpAppToolDiscovery.Configured:
      return extractDialLoopToolCalls(message);
    case McpAppToolDiscovery.Direct:
    case undefined:
      return extractMessageToolCalls(message);
    default: {
      const unhandled: never = discovery;
      return unhandled;
    }
  }
};
