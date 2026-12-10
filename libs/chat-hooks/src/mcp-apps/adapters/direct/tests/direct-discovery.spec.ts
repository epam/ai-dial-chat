import { McpAppToolDiscovery, McpDeploymentKind } from '@epam/ai-dial-mcp-apps';
import { describe, expect, it, vi } from 'vitest';
import { discoverDirectTools } from '../direct-discovery';

const target = {
  id: 'applications/example/app',
  type: 'application',
  hasMcp: true,
} as const;

describe('discoverDirectTools', () => {
  it('copies the required argument names onto the direct ref', async () => {
    const client = {
      listAppTools: vi.fn().mockResolvedValue([
        {
          toolName: 'query_data',
          resourceUri: 'ui://widget/1',
          requiredArguments: ['query'],
        },
      ]),
    };

    expect(await discoverDirectTools(client, target)).toEqual([
      {
        toolsetId: target.id,
        resourceUri: 'ui://widget/1',
        toolName: 'query_data',
        mcpToolName: 'query_data',
        kind: McpDeploymentKind.Application,
        discovery: McpAppToolDiscovery.Direct,
        requiredArguments: ['query'],
      },
    ]);
  });

  it('leaves the field off a ref whose listing has none', async () => {
    const client = {
      listAppTools: vi
        .fn()
        .mockResolvedValue([{ toolName: 'a', resourceUri: 'ui://widget/1' }]),
    };

    const [ref] = await discoverDirectTools(client, target);

    expect('requiredArguments' in ref).toBe(false);
  });
});
