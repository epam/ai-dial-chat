import * as chatHooks from '@epam/ai-dial-chat-hooks';
import { McpDeploymentKind } from '@epam/ai-dial-mcp-apps';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { toolsetsApi } from '../../../server-api/api-client';
import { mcpAppsApiClient } from '../../../server-api/mcp-apps';
import { publishApiClient } from '../../../server-api/publish.api';
import {
  getToolset,
  listToolsetFolders,
  loginToolset,
  logoutToolset,
  updateToolset,
} from '../../../server-api/toolsets';
import { useToolsetEditorRequests } from '../useToolsetEditorRequests';

vi.mock('@epam/ai-dial-chat-hooks', () => ({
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

describe('useToolsetEditorRequests', () => {
  it('passes the toolset requests through unchanged', () => {
    const { result, rerender } = renderHook(() => useToolsetEditorRequests());
    const first = result.current;
    rerender();

    expect(result.current).toBe(first);
    expect(first).toMatchObject({
      getToolset,
      updateToolset,
      loginToolset,
      logoutToolset,
      listToolsetFolders,
    });
  });

  it('creates through the generated client body', () => {
    const { result } = renderHook(() => useToolsetEditorRequests());
    const body = { name: 'Search', createOnly: true } as never;

    result.current.createToolset(body);

    expect(toolsetsApi.createToolset).toHaveBeenCalledWith({
      createToolsetBodyDto: body,
    });
  });

  it('builds the Save-panel adapters over the app clients', () => {
    const { result } = renderHook(() => useToolsetEditorRequests());
    const body = { name: 'Search' } as never;

    expect(result.current.createCreateAdapter(body)).toBe('create-adapter');
    expect(chatHooks.createToolsetCreateAdapter).toHaveBeenCalledWith({
      toolsetsApi,
      body,
      publishClient: publishApiClient,
    });
    expect(result.current.createSaveAdapter('toolset-1', body)).toBe(
      'save-adapter',
    );
    expect(chatHooks.createToolsetSaveAdapter).toHaveBeenCalledWith({
      toolsetsApi,
      toolsetId: 'toolset-1',
      body,
      publishClient: publishApiClient,
    });
  });

  it('lists the MCP tool names of a toolset deployment', () => {
    const { result } = renderHook(() => useToolsetEditorRequests());

    result.current.listToolNames('toolset-1');

    expect(mcpAppsApiClient.listToolNames).toHaveBeenCalledWith(
      'toolset-1',
      McpDeploymentKind.Toolset,
    );
  });
});
