import type { DialToolsetDto } from '@epam/ai-dial-chat-api-client';
import * as chatHooks from '@epam/ai-dial-chat-hooks/catalog';
import { ToolsetAuthStatus } from '@epam/ai-dial-chat-hooks/oauth';
import { McpDeploymentKind } from '@epam/ai-dial-mcp-apps';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toolsetsApi } from '../../../server-api/api-client';
import { mcpAppsApiClient } from '../../../server-api/mcp-apps';
import { publishApiClient } from '../../../server-api/publish.api';
import { getToolset } from '../../../server-api/toolsets';
import { toolsetDtoToForm } from '../../../utils/toolsets';
import {
  buildToolsetCreateAdapter,
  buildToolsetSaveAdapter,
  createToolset,
  fetchToolsetAuthSettings,
  listToolsetToolNames,
} from '../toolset-requests';

vi.mock('@epam/ai-dial-chat-hooks/catalog', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-chat-hooks/catalog')
  >()),
  createToolsetCreateAdapter: vi.fn(() => 'create-adapter'),
  createToolsetSaveAdapter: vi.fn(() => 'save-adapter'),
}));
vi.mock('../../../server-api/api-client', () => ({
  toolsetsApi: { createToolset: vi.fn() },
}));
vi.mock('../../../server-api/mcp-apps', () => ({
  mcpAppsApiClient: { listToolNames: vi.fn() },
}));
vi.mock('../../../server-api/publish.api', () => ({
  publishApiClient: { publishCatalogEntity: vi.fn() },
}));
vi.mock('../../../server-api/toolsets', () => ({
  getToolset: vi.fn(),
  listToolsetFolders: vi.fn(),
  loginToolset: vi.fn(),
  logoutToolset: vi.fn(),
  updateToolset: vi.fn(),
}));

describe('toolset requests', () => {
  it('creates through the generated client body', () => {
    const body = { name: 'Search', createOnly: true } as never;

    createToolset(body);

    expect(toolsetsApi.createToolset).toHaveBeenCalledWith({
      createToolsetBodyDto: body,
    });
  });

  it('builds the Save-panel adapters over the app clients', () => {
    const body = { name: 'Search' } as never;

    expect(buildToolsetCreateAdapter(body)).toBe('create-adapter');
    expect(chatHooks.createToolsetCreateAdapter).toHaveBeenCalledWith({
      toolsetsApi,
      body,
      publishClient: publishApiClient,
    });
    expect(buildToolsetSaveAdapter('toolset-1', body)).toBe('save-adapter');
    expect(chatHooks.createToolsetSaveAdapter).toHaveBeenCalledWith({
      toolsetsApi,
      toolsetId: 'toolset-1',
      body,
      publishClient: publishApiClient,
    });
  });

  it('lists the MCP tool names of a toolset deployment', () => {
    listToolsetToolNames('toolset-1');

    expect(mcpAppsApiClient.listToolNames).toHaveBeenCalledWith(
      'toolset-1',
      McpDeploymentKind.Toolset,
    );
  });
});

describe('fetchToolsetAuthSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('fetches the toolset and maps its authSettings the same way toolsetDtoToForm does', async () => {
    const dto: DialToolsetDto = {
      id: 'toolsets/b/newly-created',
      toolset: 'toolsets/b/newly-created',
      displayName: 'My toolset',
      endpoint: 'https://my-toolset.example.com/mcp',
      authSettings: {
        authenticationType: 'OAUTH',
        dynamicallyRegistered: true,
        clientId: 'dcr-client-id',
        authorizationEndpoint: 'https://auth.example.com/authorize',
      },
    };
    vi.mocked(getToolset).mockResolvedValue(dto);

    const auth = await fetchToolsetAuthSettings('toolsets/b/newly-created');

    expect(getToolset).toHaveBeenCalledWith('toolsets/b/newly-created');
    expect(auth).toEqual(toolsetDtoToForm(dto, dto.toolset).auth);
    expect(auth.clientId).toBe('dcr-client-id');
    expect(auth.authorizationEndpoint).toBe(
      'https://auth.example.com/authorize',
    );
  });

  it('reads the login status at the level the toolset id resolves to', async () => {
    vi.mocked(getToolset).mockResolvedValue({
      id: 'toolsets/b/newly-created',
      toolset: 'toolsets/b/newly-created',
      authSettings: {
        authenticationType: 'OAUTH',
        globalAuthStatus: ToolsetAuthStatus.SignedIn,
      },
    });

    const auth = await fetchToolsetAuthSettings('toolsets/b/newly-created');

    expect(auth.isLoggedIn).toBe(true);
  });

  it('propagates a fetch failure to the caller', async () => {
    vi.mocked(getToolset).mockRejectedValue(new Error('fail'));

    await expect(
      fetchToolsetAuthSettings('toolsets/b/newly-created'),
    ).rejects.toThrow('fail');
  });
});
