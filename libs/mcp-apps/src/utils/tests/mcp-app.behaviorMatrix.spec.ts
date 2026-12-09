import type { Message } from '@epam/ai-dial-chat-shared';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it, vi } from 'vitest';
import {
  ADAPTER_CASES,
  DIRECT_TOOL,
  makeAssistantMessage,
} from '../../adapters/tests/adapter-fixtures';
import type { McpAppToolRef } from '../../models/mcp-apps';
import { McpAppToolDiscovery } from '../../types/mcp-apps';
import {
  findMcpAppForMessage,
  resolveMcpAppToolCallSeed,
  resolveMcpAppToolResult,
} from '../mcp-app';

const liveResult: CallToolResult = {
  content: [{ type: 'text', text: 'live' }],
};

/**
 * Builds a message whose `state` holds one tool call, finished or not.
 * @param name - the recorded tool-call name
 * @param args - the recorded arguments
 * @param isFinished - whether the call has a result
 */
const stateMessage = (
  name: string,
  args: Record<string, unknown>,
  isFinished: boolean,
): Message =>
  makeAssistantMessage({
    state: {
      tool_messages: [
        { type: 'ai', tool_calls: [{ id: 'call_1', name, args }] },
        ...(isFinished
          ? [{ type: 'tool', tool_call_id: 'call_1', content: 'ok' }]
          : []),
      ],
    },
  });

/**
 * Builds a message whose `state` holds a finished call followed by a running call of the same tool.
 * @param name - the recorded tool-call name
 * @param finishedArgs - arguments of the finished call
 * @param runningArgs - arguments of the running call
 */
const finishedThenRunningMessage = (
  name: string,
  finishedArgs: Record<string, unknown>,
  runningArgs: Record<string, unknown>,
): Message =>
  makeAssistantMessage({
    state: {
      tool_messages: [
        {
          type: 'ai',
          tool_calls: [{ id: 'call_1', name, args: finishedArgs }],
        },
        { type: 'tool', tool_call_id: 'call_1', content: 'ok' },
        {
          type: 'ai',
          tool_calls: [{ id: 'call_2', name, args: runningArgs }],
        },
      ],
    },
  });

/**
 * Returns the adapter case of a discovery kind.
 * @param discovery - the discovery kind the case covers
 */
const caseOf = (discovery: McpAppToolDiscovery) => {
  const adapter = ADAPTER_CASES.find((item) => item.discovery === discovery);
  if (adapter == null) throw new Error(`No adapter case for ${discovery}`);
  return adapter;
};

const quickApp = caseOf(McpAppToolDiscovery.Indirect);
const dialLoop = caseOf(McpAppToolDiscovery.Configured);
const directTool: McpAppToolRef = {
  ...DIRECT_TOOL,
  toolName: 'search_items',
  mcpToolName: 'search_items',
  requiredArguments: ['query'],
};
const hybridTool: McpAppToolRef = {
  ...directTool,
  toolName: 'App_Name_search_items',
};

const runningLoopStage = {
  index: 1,
  name: 'show_entity_card',
  status: null,
  content: '**Request**\n\n- `id`: dial-rag',
};

interface Cell {
  /** The message type of this column. */
  column: string;
  message: Message;
  /** Whether the row's tool must be matched, so the app mounts. */
  isMounted: boolean;
  /** Arguments of the live call, or `undefined` when no call is made. */
  liveArgs?: Record<string, unknown>;
  /** Arguments the seed must carry, when the cell checks the seed. */
  seedArgs?: Record<string, unknown>;
}

interface Row {
  kind: string;
  tools: McpAppToolRef[];
  /** The tool a matching message must mount. */
  tool: McpAppToolRef;
  cells: Cell[];
}

const directCells = (name: string): Cell[] => [
  { column: 'no call', message: makeAssistantMessage(), isMounted: false },
  {
    column: 'call without result',
    message: stateMessage(name, { query: 'a' }, false),
    isMounted: false,
  },
  {
    column: 'finished call',
    message: stateMessage(name, { query: 'a' }, true),
    isMounted: true,
    liveArgs: { query: 'a' },
  },
  {
    column: 'finished call followed by a running call of the same tool',
    message: finishedThenRunningMessage(name, { query: 'a' }, { query: 'b' }),
    isMounted: true,
    liveArgs: { query: 'a' },
    seedArgs: { query: 'a' },
  },
  {
    column: 'finished call missing a required argument',
    message: stateMessage(name, {}, true),
    isMounted: true,
  },
];

const ROWS: Row[] = [
  {
    kind: 'quick app',
    tools: [quickApp.tool],
    tool: quickApp.tool,
    cells: [
      { column: 'no call', message: makeAssistantMessage(), isMounted: false },
      {
        column: 'call without result',
        message: stateMessage(quickApp.tool.toolName, { id: 'real-id' }, false),
        isMounted: false,
      },
      {
        column: 'finished call',
        message: quickApp.samples[1].message,
        isMounted: true,
        liveArgs: { id: 'real-id' },
      },
      {
        column: 'finished call followed by a running call of the same tool',
        message: finishedThenRunningMessage(
          quickApp.tool.toolName,
          { id: 'real-id' },
          { id: 'other-id' },
        ),
        isMounted: true,
        liveArgs: { id: 'real-id' },
        seedArgs: { id: 'real-id' },
      },
    ],
  },
  {
    kind: 'DIAL loop',
    tools: [dialLoop.tool],
    tool: dialLoop.tool,
    cells: [
      { column: 'no call', message: makeAssistantMessage(), isMounted: false },
      {
        column: 'call without result',
        message: makeAssistantMessage({ stages: [runningLoopStage] }),
        isMounted: false,
      },
      {
        column: 'finished call',
        message: dialLoop.samples[0].message,
        isMounted: true,
      },
      {
        column: 'finished call followed by a running call of the same tool',
        message: makeAssistantMessage({
          stages: [
            ...((dialLoop.samples[0].message.custom_content?.stages as
              object[] | undefined) ?? []),
            {
              ...runningLoopStage,
              index: 2,
              content: '**Request**\n\n- `id`: other',
            },
          ],
        }),
        isMounted: true,
        seedArgs: { id: 'dial-rag' },
      },
    ],
  },
  {
    kind: 'direct',
    tools: [directTool],
    tool: directTool,
    cells: directCells(directTool.toolName),
  },
  {
    kind: 'direct hybrid quick app',
    tools: [directTool, hybridTool],
    tool: hybridTool,
    cells: directCells(hybridTool.toolName),
  },
];

describe('MCP App behavior matrix', () => {
  describe.each(ROWS)('$kind', ({ tools, tool, cells }) => {
    it.each(cells)(
      '$column: mounts $isMounted, live call arguments $liveArgs',
      async ({ message, isMounted, liveArgs, seedArgs }) => {
        const callTool = vi.fn().mockResolvedValue(liveResult);

        const match = findMcpAppForMessage(message, tools);

        expect(match).toBe(isMounted ? tool : undefined);
        if (match == null) return;
        const seed = resolveMcpAppToolCallSeed(
          message,
          match.toolName,
          match.discovery,
        );
        if (seedArgs != null) {
          expect(seed?.toolInput).toEqual(seedArgs);
          expect(seed?.toolResult).toBeDefined();
        }
        const result = await resolveMcpAppToolResult(match, seed, callTool);

        if (liveArgs == null) {
          expect(callTool).not.toHaveBeenCalled();
          expect(result).toBe(seed?.toolResult);
          return;
        }
        expect(callTool).toHaveBeenCalledOnce();
        expect(callTool).toHaveBeenCalledWith(
          match.toolsetId,
          match.mcpToolName,
          liveArgs,
          match.kind,
        );
        expect(result).toBe(liveResult);
      },
    );
  });
});
