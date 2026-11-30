import {
  MessageRole,
  StageStatus,
  type Message,
  type Stage,
} from '@epam/ai-dial-chat-shared';
import { describe, expect, it } from 'vitest';
import type { McpAppToolRef } from '../../models/mcp-apps';
import { McpAppToolDiscovery, McpDeploymentKind } from '../../types/mcp-apps';
import { findMcpAppForMessage, resolveMcpAppToolCallSeed } from '../mcp-app';

const configuredTool: McpAppToolRef = {
  toolsetId: 'toolsets/public/example/Entity%20Lookup__2.0.0',
  resourceUri: 'ui://entity-card/index.html',
  toolName: 'show_entity_card',
  mcpToolName: 'show_entity_card',
  kind: McpDeploymentKind.Toolset,
  discovery: McpAppToolDiscovery.Configured,
};

const indirectTool: McpAppToolRef = {
  ...configuredTool,
  toolsetId: 'toolsets/public/example/Entity%20Lookup__1.0.1',
  toolName: 'Entity_Lookup_show_entity_card',
  discovery: McpAppToolDiscovery.Indirect,
};

const toolStage: Stage = {
  index: 1,
  name: 'show_entity_card (0.05s, Start: 12:45:41)',
  status: StageStatus.Completed,
  content:
    '**Request**\n\n- `id`: dial-rag\n\n**Response**\n\n```\n{"entity":{"name":"DIAL RAG"}}\n```',
};

const stateWithPrefixedCall = {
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
    { role: 'tool', tool_call_id: 'call_1', content: 'state result' },
  ],
};

const makeMessage = (content: { stages?: Stage[]; state?: object }): Message =>
  ({
    role: MessageRole.Assistant,
    content: '',
    custom_content: content,
  }) as unknown as Message;

describe('match stability for a message with two sources of tool calls', () => {
  const tools = [indirectTool, configuredTool];

  it('matches the configured tool while only stages exist', () => {
    expect(
      findMcpAppForMessage(makeMessage({ stages: [toolStage] }), tools),
    ).toBe(configuredTool);
  });

  it('keeps the configured tool when the reply later gains state with prefixed calls', () => {
    const streaming = makeMessage({ stages: [toolStage] });
    const finished = makeMessage({
      stages: [toolStage],
      state: stateWithPrefixedCall,
    });

    expect(findMcpAppForMessage(streaming, tools)).toBe(configuredTool);
    expect(findMcpAppForMessage(finished, tools)).toBe(configuredTool);
  });

  it('does not depend on the order of the discovered tools', () => {
    const finished = makeMessage({
      stages: [toolStage],
      state: stateWithPrefixedCall,
    });

    expect(findMcpAppForMessage(finished, [configuredTool, indirectTool])).toBe(
      configuredTool,
    );
  });

  it('seeds the configured tool from the stage, not from state', () => {
    const finished = makeMessage({
      stages: [toolStage],
      state: stateWithPrefixedCall,
    });

    expect(
      resolveMcpAppToolCallSeed(
        finished,
        configuredTool.toolName,
        McpAppToolDiscovery.Configured,
      ),
    ).toMatchObject({
      toolInput: { id: 'dial-rag' },
      isDisplayDerived: true,
    });
  });

  it('seeds the indirect tool from state, not from stages', () => {
    const finished = makeMessage({
      stages: [toolStage],
      state: stateWithPrefixedCall,
    });

    expect(
      resolveMcpAppToolCallSeed(
        finished,
        indirectTool.toolName,
        McpAppToolDiscovery.Indirect,
      ),
    ).toEqual({
      toolInput: { id: 'real-id' },
      toolResult: { content: [{ type: 'text', text: 'state result' }] },
    });
  });

  it('matches the indirect tool for a quick-app message whose stages look like tool calls', () => {
    const stageNamedLikeTheCall: Stage = {
      ...toolStage,
      name: 'Entity_Lookup_show_entity_card (0.05s, Start: 12:45:41)',
    };

    expect(
      findMcpAppForMessage(
        makeMessage({
          stages: [stageNamedLikeTheCall],
          state: stateWithPrefixedCall,
        }),
        [indirectTool],
      ),
    ).toBe(indirectTool);
  });

  it('matches the indirect tool for a message that has state but no stages', () => {
    expect(
      findMcpAppForMessage(
        makeMessage({ state: stateWithPrefixedCall }),
        tools,
      ),
    ).toBe(indirectTool);
  });

  it('does not match the configured tool from state calls alone', () => {
    expect(
      findMcpAppForMessage(makeMessage({ state: stateWithPrefixedCall }), [
        configuredTool,
      ]),
    ).toBeUndefined();
  });
});
