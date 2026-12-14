import type {
  CreateToolsetBodyDto,
  DialToolsetDto,
} from '@epam/ai-dial-chat-api-client';
import {
  createToolsetCreateAdapter,
  createToolsetSaveAdapter,
} from '@epam/ai-dial-chat-hooks/catalog';
import { McpDeploymentKind } from '@epam/ai-dial-mcp-apps';
import type { ToolsetAuthFormData } from '@epam/ai-dial-toolset-editor';
import { toolsetsApi } from '../../server-api/api-client';
import { mcpAppsApiClient } from '../../server-api/mcp-apps';
import { publishApiClient } from '../../server-api/publish.api';
import { getToolset } from '../../server-api/toolsets';
import { toolsetAuthSettingsFromDto } from '../../utils/toolsets';

/*
 * The toolset requests the toolset editor and the app editor's iframe host
 * run, bound to the app's clients. Stateless, so a plain module rather than a
 * hook: views import these instead of `server-api`.
 */
export {
  getToolset,
  listToolsetFolders,
  loginToolset,
  logoutToolset,
  updateToolset,
} from '../../server-api/toolsets';

type ToolsetAdapterBody = Parameters<
  typeof createToolsetCreateAdapter
>[0]['body'];

/**
 * Creates a toolset in the Personal root, outside the Save panel (Log In of
 * a new toolset).
 * @param body - the toolset to create
 */
export const createToolset = (body: CreateToolsetBodyDto) =>
  toolsetsApi.createToolset({ createToolsetBodyDto: body });

/**
 * Builds the Save-panel adapter that creates a new toolset.
 * @param body - the toolset to create
 */
export const buildToolsetCreateAdapter = (body: ToolsetAdapterBody) =>
  createToolsetCreateAdapter({
    toolsetsApi,
    body,
    publishClient: publishApiClient,
  });

/**
 * Builds the Save-panel adapter that saves the user's own toolset.
 * @param toolsetId - the toolset to save
 * @param body - the toolset's new state
 */
export const buildToolsetSaveAdapter = (
  toolsetId: string,
  body: ToolsetAdapterBody,
) =>
  createToolsetSaveAdapter({
    toolsetsApi,
    toolsetId,
    body,
    publishClient: publishApiClient,
  });

/**
 * Lists the MCP tool names a toolset exposes.
 * @param toolsetId - the toolset deployment
 */
export const listToolsetToolNames = (toolsetId: string) =>
  mcpAppsApiClient.listToolNames(toolsetId, McpDeploymentKind.Toolset);

/**
 * Fetches a toolset and maps its stored `authSettings` into an auth
 * form-state patch. Shared by the OAuth `Cancelled`-result reconciliation and
 * the dynamic-client-registration login path, both of which need the server's
 * current auth config rather than stale pre-save form state.
 * @param toolsetId - the toolset to read
 */
export const fetchToolsetAuthSettings = async (
  toolsetId: string,
): Promise<ToolsetAuthFormData> => {
  const dto: DialToolsetDto = await getToolset(toolsetId);
  return toolsetAuthSettingsFromDto(dto, toolsetId);
};
