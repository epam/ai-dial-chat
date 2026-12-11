import type { CreateToolsetBodyDto } from '@epam/ai-dial-chat-api-client';
import {
  createToolsetCreateAdapter,
  createToolsetSaveAdapter,
} from '@epam/ai-dial-chat-hooks';
import { McpDeploymentKind } from '@epam/ai-dial-mcp-apps';
import { toolsetsApi } from '../../server-api/api-client';
import { mcpAppsApiClient } from '../../server-api/mcp-apps';
import { publishApiClient } from '../../server-api/publish.api';
import {
  getToolset,
  listToolsetFolders,
  loginToolset,
  logoutToolset,
  updateToolset,
} from '../../server-api/toolsets';

type CreateAdapterOptions = Parameters<typeof createToolsetCreateAdapter>[0];

/** The toolset editor page's requests, bound to this app's clients. */
export interface ToolsetEditorRequests {
  /** Reads the edited toolset. */
  getToolset: typeof getToolset;
  /** Creates a toolset in the Personal root, outside the Save panel (Log In of a new toolset). */
  createToolset: (
    body: CreateToolsetBodyDto,
  ) => ReturnType<typeof toolsetsApi.createToolset>;
  /** Saves a toolset in place (shared, or a Log In draft of an existing one). */
  updateToolset: typeof updateToolset;
  /** Builds the Save-panel adapter that creates a new toolset. */
  createCreateAdapter: (
    body: CreateAdapterOptions['body'],
  ) => ReturnType<typeof createToolsetCreateAdapter>;
  /** Builds the Save-panel adapter that saves the user's own toolset. */
  createSaveAdapter: (
    toolsetId: string,
    body: CreateAdapterOptions['body'],
  ) => ReturnType<typeof createToolsetSaveAdapter>;
  /** Logs the user in to a toolset. */
  loginToolset: typeof loginToolset;
  /** Logs the user out of a toolset. */
  logoutToolset: typeof logoutToolset;
  /** Lists the user's Personal toolset folders for the Save panel. */
  listToolsetFolders: typeof listToolsetFolders;
  /** Lists the MCP tool names a toolset exposes. */
  listToolNames: (
    toolsetId: string,
  ) => ReturnType<typeof mcpAppsApiClient.listToolNames>;
}

/* Stateless, so built once rather than per render. */
const TOOLSET_EDITOR_REQUESTS: ToolsetEditorRequests = {
  getToolset,
  createToolset: (body) =>
    toolsetsApi.createToolset({ createToolsetBodyDto: body }),
  updateToolset,
  createCreateAdapter: (body) =>
    createToolsetCreateAdapter({
      toolsetsApi,
      body,
      publishClient: publishApiClient,
    }),
  createSaveAdapter: (toolsetId, body) =>
    createToolsetSaveAdapter({
      toolsetsApi,
      toolsetId,
      body,
      publishClient: publishApiClient,
    }),
  loginToolset,
  logoutToolset,
  listToolsetFolders,
  listToolNames: (toolsetId) =>
    mcpAppsApiClient.listToolNames(toolsetId, McpDeploymentKind.Toolset),
};

/**
 * The toolset editor page's reads, writes, login/logout, Save-panel adapters
 * and MCP tool listing, bound to the app's clients, so the page never imports
 * `server-api`. The returned object is stable.
 */
export const useToolsetEditorRequests = (): ToolsetEditorRequests =>
  TOOLSET_EDITOR_REQUESTS;
