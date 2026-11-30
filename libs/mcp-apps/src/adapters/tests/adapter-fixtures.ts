import {
  MessageRole,
  StageStatus,
  type Message,
  type Stage,
} from '@epam/ai-dial-chat-shared';
import type { McpAppToolCall, McpAppToolRef } from '../../models/mcp-apps';
import { McpAppToolDiscovery, McpDeploymentKind } from '../../types/mcp-apps';
import { extractDialLoopToolCalls } from '../dial-loop/dial-loop-tool-calls';
import { extractQuickAppToolCalls } from '../quick-app/quick-app-tool-calls';

/** An assistant message carrying the given `custom_content`. */
export const makeAssistantMessage = (customContent?: object): Message =>
  ({
    role: MessageRole.Assistant,
    content: '',
    custom_content: customContent,
  }) as unknown as Message;

/** A sample message of one kind of app and the tool calls its adapter must recover from it. */
export interface AdapterSample {
  /** What the sample represents. */
  description: string;
  /** The message as the agent reports it. */
  message: Message;
  /** Names of the tool calls that have a result. */
  finishedNames: string[];
}

/** Everything the conformance suite needs to know about one tool-call adapter. */
export interface AdapterCase {
  /** Adapter name, used in test titles. */
  name: string;
  /** The discovery kind whose tools read this adapter. */
  discovery: McpAppToolDiscovery;
  /** The adapter's tool-call extractor. */
  extract: (message: Message) => McpAppToolCall[];
  /** Samples the adapter must recognize. */
  samples: AdapterSample[];
  /** A discovered tool that the samples must match. */
  tool: McpAppToolRef;
}

const baseTool: McpAppToolRef = {
  toolsetId: 'toolsets/public/example/Entity%20Lookup__1.0.0',
  resourceUri: 'ui://entity-card/index.html',
  toolName: 'show_entity_card',
  mcpToolName: 'show_entity_card',
  kind: McpDeploymentKind.Toolset,
  discovery: McpAppToolDiscovery.Direct,
};

const loopStage: Stage = {
  index: 1,
  name: 'show_entity_card (0.05s, Start: 12:45:41)',
  status: StageStatus.Completed,
  content:
    '**Request**\n\n- `id`: dial-rag\n\n**Response**\n\n```\n{"entity":{"name":"DIAL RAG"}}\n```',
};

/** A tool the deployment itself exposes (a loop or app with `features.mcp`). It deliberately shares its name with the DIAL loop's tool. */
export const DIRECT_TOOL: McpAppToolRef = {
  ...baseTool,
  toolsetId: 'applications/example/loop__1.0.0',
  kind: McpDeploymentKind.Application,
  discovery: McpAppToolDiscovery.Direct,
};

/** Add one entry here for every new tool-call adapter, with samples taken from the agent's real output with names replaced by neutral ones. */
export const ADAPTER_CASES: AdapterCase[] = [
  {
    name: 'quick app',
    discovery: McpAppToolDiscovery.Indirect,
    extract: extractQuickAppToolCalls,
    tool: {
      ...baseTool,
      toolName: 'Entity_Lookup_show_entity_card',
      discovery: McpAppToolDiscovery.Indirect,
    },
    samples: [
      {
        description: 'OpenAI-style tool_execution_history',
        finishedNames: ['Entity_Lookup_show_entity_card'],
        message: makeAssistantMessage({
          state: {
            tool_execution_history: [
              {
                role: 'assistant',
                tool_calls: [
                  {
                    id: 'call_1',
                    type: 'function',
                    function: {
                      name: 'Entity_Lookup_show_entity_card',
                      arguments: '{"id":"real-id"}',
                    },
                  },
                ],
              },
              { role: 'tool', tool_call_id: 'call_1', content: 'ok' },
            ],
          },
        }),
      },
      {
        description: 'LangChain-style tool_messages',
        finishedNames: ['Entity_Lookup_show_entity_card'],
        message: makeAssistantMessage({
          state: {
            tool_messages: [
              {
                type: 'ai',
                tool_calls: [
                  {
                    id: 'call_1',
                    name: 'Entity_Lookup_show_entity_card',
                    args: { id: 'real-id' },
                  },
                ],
              },
              { type: 'tool', tool_call_id: 'call_1', content: 'ok' },
            ],
          },
        }),
      },
    ],
  },
  {
    name: 'DIAL loop',
    discovery: McpAppToolDiscovery.Configured,
    extract: extractDialLoopToolCalls,
    tool: {
      ...baseTool,
      toolsetId: 'toolsets/public/example/Entity%20Lookup__2.0.0',
      discovery: McpAppToolDiscovery.Configured,
    },
    samples: [
      {
        description: 'a finished tool stage',
        finishedNames: ['show_entity_card'],
        message: makeAssistantMessage({ stages: [loopStage] }),
      },
    ],
  },
];

/** Messages with missing or empty tool-call data that no adapter may choke on. */
export const MALFORMED_MESSAGES: Array<{
  description: string;
  message: Message;
}> = [
  { description: 'no custom_content', message: makeAssistantMessage() },
  { description: 'empty custom_content', message: makeAssistantMessage({}) },
  {
    description: 'null state',
    message: makeAssistantMessage({ state: null }),
  },
  {
    description: 'empty state',
    message: makeAssistantMessage({ state: {} }),
  },
  {
    description: 'no stages',
    message: makeAssistantMessage({ stages: [] }),
  },
  {
    description: 'a stage without content',
    message: makeAssistantMessage({
      stages: [{ index: 0, name: 'Staging', status: null }],
    }),
  },
  {
    description: 'a running tool stage without a response',
    message: makeAssistantMessage({
      stages: [
        {
          index: 0,
          name: 'show_entity_card',
          status: null,
          content: '**Request**\n\n- `id`: x',
        },
      ],
    }),
  },
];
