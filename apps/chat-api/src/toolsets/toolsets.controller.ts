import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import {
  ListResourceFoldersQueryDto,
  MoveResourceDto,
  ResourceFoldersResponseDto,
  ResourceIdResponseDto,
} from '../common/dto/resource-folder.dto';
import { ResourceNameConflictDto } from '../common/dto/resource-name-conflict.dto';
import { type HttpRequest } from '../http';
import {
  DialToolsetDto,
  DialToolsetListResponseDto,
} from '../openapi/openapi-response.dto';
import { GetToolsetDto } from './dto/get-toolset.dto';
import {
  ToolsetAuthResultDto,
  ToolsetLoginBodyDto,
  ToolsetLogoutBodyDto,
} from './dto/toolset-auth.dto';
import {
  CreateToolsetBodyDto,
  MutatedToolsetDto,
  ToolsetBodyDto,
} from './dto/toolset-body.dto';
import { ToolsetsService } from './toolsets.service';

@ApiTags('toolsets')
@Controller({ path: 'toolsets', version: '1' })
export class ToolsetsController {
  constructor(private readonly toolsetsService: ToolsetsService) {}

  @Get()
  @ApiOperation({
    summary: 'List available toolsets',
    description:
      'Returns the list of DIAL Core toolsets visible to the authenticated session user. ' +
      "Proxies GET /openai/toolsets using the caller's session access token. " +
      'Results are cached server-side for 30 seconds per user; the response ' +
      'carries no client-facing Cache-Control so a browser never serves a ' +
      'stale copy across a login/logout that already invalidated that cache.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved toolset list',
    type: DialToolsetListResponseDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: 'Caller lacks permission to list toolsets',
  })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  listToolsets(@Req() req: HttpRequest) {
    const { sub, at, bucket } = req.user as SessionUser;
    return this.toolsetsService.listToolsets(sub, at, bucket);
  }

  /* Registered before `:toolsetName` so `folders` is never read as a toolset name. */
  @Get('folders')
  @ApiOperation({
    operationId: 'listToolsetFolders',
    summary: "List the caller's toolset folders",
    description:
      "Lists the folders directly under `path` in the caller's own toolsets bucket. " +
      'A folder that does not exist yet lists as empty. Not cached.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Folders under the requested path',
    type: ResourceFoldersResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid folder path' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  listToolsetFolders(
    @Req() req: HttpRequest,
    @Query() query: ListResourceFoldersQueryDto,
  ): Promise<ResourceFoldersResponseDto> {
    const { at } = req.user as SessionUser;
    return this.toolsetsService.listToolsetFolders(at, query.path ?? '');
  }

  @Post(':toolsetName/move')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'moveToolset',
    summary: "Move a toolset to one of the caller's folders",
    description:
      "Moves a toolset in the caller's own bucket into `folderPath`, never overwriting an existing toolset. " +
      'Invalidates the toolset caches on success.',
  })
  @ApiBody({ type: MoveResourceDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Toolset moved; the response carries its new id',
    type: ResourceIdResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid toolset name or folder path',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: "The toolset is not in the caller's own bucket",
  })
  @ApiResponse({ status: 404, description: 'Toolset not found' })
  @ApiResponse({
    status: 409,
    description:
      'The target folder already holds an own toolset with the same displayed name and version (`code` `name-taken-toolset`), or a toolset with the same leaf',
    type: ResourceNameConflictDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  moveToolset(
    @Req() req: HttpRequest,
    @Param() params: GetToolsetDto,
    @Body() body: MoveResourceDto,
  ): Promise<ResourceIdResponseDto> {
    const { sub, at } = req.user as SessionUser;
    return this.toolsetsService.moveToolset(
      sub,
      at,
      params.toolsetName,
      body.folderPath,
    );
  }

  @Get(':toolsetName')
  @ApiOperation({
    summary: 'Get toolset by name',
    description:
      'Returns a single DIAL Core toolset by name for the authenticated session user. ' +
      "Proxies GET /openai/toolsets/{toolset_name} using the caller's session access token. " +
      'Results are cached server-side for 60 seconds per user per toolset; ' +
      'the response carries no client-facing Cache-Control so a browser ' +
      'never serves a stale copy across a login/logout that already ' +
      'invalidated that cache.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved toolset',
    type: DialToolsetDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid toolset name — disallowed characters',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: 'Caller lacks permission to access this toolset',
  })
  @ApiResponse({ status: 404, description: 'Toolset not found' })
  @ApiResponse({ status: 500, description: 'Internal server error' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  getToolset(@Req() req: HttpRequest, @Param() dto: GetToolsetDto) {
    const { sub, at, bucket } = req.user as SessionUser;
    return this.toolsetsService.getToolset(sub, at, bucket, dto.toolsetName);
  }

  @Post()
  @ApiOperation({
    operationId: 'createToolset',
    summary: 'Create a new toolset',
    description:
      'Creates a new toolset for the authenticated session user by proxying DIAL Core. ' +
      'Invalidates the toolset list cache on success.',
  })
  @ApiBody({ type: CreateToolsetBodyDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 201,
    description: 'Toolset created successfully',
    type: MutatedToolsetDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — missing or invalid fields',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Caller lacks permission' })
  @ApiResponse({
    status: 409,
    description:
      'Another own entity in the folder and Toolsets tab already has this name and version (`code` `name-taken-toolset`), or, without a `code`, every candidate storage path is taken',
    type: ResourceNameConflictDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  createToolset(
    @Req() req: HttpRequest,
    @Body() body: CreateToolsetBodyDto,
  ): Promise<MutatedToolsetDto> {
    const { sub, at } = req.user as SessionUser;
    return this.toolsetsService.createToolset(sub, at, body);
  }

  @Patch(':toolsetName')
  @ApiOperation({
    operationId: 'updateToolset',
    summary: 'Update a toolset',
    description:
      'Updates an existing toolset for the authenticated session user by proxying DIAL Core. ' +
      'Invalidates the relevant caches on success.',
  })
  @ApiBody({ type: ToolsetBodyDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Toolset updated successfully',
    type: MutatedToolsetDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid toolset name or body',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Caller lacks permission' })
  @ApiResponse({ status: 404, description: 'Toolset not found' })
  @ApiResponse({
    status: 409,
    description:
      'The new name and version are already held by another own entity in the same folder and Toolsets tab (`code` `name-taken-toolset`)',
    type: ResourceNameConflictDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  updateToolset(
    @Req() req: HttpRequest,
    @Param() params: GetToolsetDto,
    @Body() body: ToolsetBodyDto,
  ): Promise<MutatedToolsetDto> {
    const { sub, at } = req.user as SessionUser;
    return this.toolsetsService.updateToolset(
      sub,
      at,
      params.toolsetName,
      body,
    );
  }

  @Delete(':toolsetName')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteToolset',
    summary: 'Delete a toolset',
    description:
      'Deletes a toolset for the authenticated session user by proxying DIAL Core. ' +
      'Invalidates the relevant caches on success.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 204, description: 'Toolset deleted successfully' })
  @ApiResponse({ status: 400, description: 'Invalid toolset name' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Caller lacks permission' })
  @ApiResponse({ status: 404, description: 'Toolset not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  deleteToolset(
    @Req() req: HttpRequest,
    @Param() params: GetToolsetDto,
  ): Promise<void> {
    const { sub, at } = req.user as SessionUser;
    return this.toolsetsService.deleteToolset(sub, at, params.toolsetName);
  }

  @Post(':toolsetName/login')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'loginToolset',
    summary: 'Submit toolset credentials',
    description:
      'Submits API key or OAuth authorization-code credentials for a toolset by proxying ' +
      'DIAL Core (POST /v1/ops/toolset/signin). Credential payloads are never logged.',
  })
  @ApiBody({ type: ToolsetLoginBodyDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Credentials submitted successfully',
    type: ToolsetAuthResultDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid toolset name or body' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Caller lacks permission' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async loginToolset(
    @Req() req: HttpRequest,
    @Param() params: GetToolsetDto,
    @Body() body: ToolsetLoginBodyDto,
  ): Promise<ToolsetAuthResultDto> {
    const { sub, at } = req.user as SessionUser;
    await this.toolsetsService.loginToolset(sub, at, params.toolsetName, body);
    return { success: true };
  }

  @Post(':toolsetName/logout')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'logoutToolset',
    summary: 'Revoke toolset credentials',
    description:
      "Revokes a toolset's credentials by proxying DIAL Core (POST /v1/ops/toolset/signout). " +
      "When the request body omits `authenticationType`, the toolset's own stored " +
      'authentication type is looked up first (same lookup as `GET /api/v1/toolsets/{toolsetName}`).',
  })
  @ApiBody({ type: ToolsetLogoutBodyDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Credentials revoked successfully',
    type: ToolsetAuthResultDto,
  })
  @ApiResponse({ status: 400, description: 'Invalid toolset name or body' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Caller lacks permission' })
  @ApiResponse({
    status: 404,
    description:
      'Toolset not found (only reachable when `authenticationType` is omitted and the lookup fails)',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async logoutToolset(
    @Req() req: HttpRequest,
    @Param() params: GetToolsetDto,
    @Body() body: ToolsetLogoutBodyDto,
  ): Promise<ToolsetAuthResultDto> {
    const { sub, at, bucket } = req.user as SessionUser;
    await this.toolsetsService.logoutToolset(
      sub,
      at,
      bucket,
      params.toolsetName,
      body,
    );
    return { success: true };
  }

  @Post(':toolsetName/repair')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'repairToolset',
    summary: "Re-register a toolset's OAuth client",
    description:
      "Re-registers a toolset's dynamically registered OAuth client with its Authorization Server " +
      'by proxying DIAL Core (POST /v1/ops/toolset/{bucket}/{path}/repair). DIAL Core issues a new ' +
      "client id and clears the caller's own and the toolset's global credentials; other users sign in " +
      'again once their credentials stop working. Only a toolset ' +
      'stored in a bucket can be repaired. Invalidates the toolset caches on success.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Toolset repaired; its users must sign in again',
    type: ToolsetAuthResultDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid toolset name, or a toolset with no bucket',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Caller lacks permission' })
  @ApiResponse({ status: 404, description: 'Toolset not found' })
  @ApiResponse({
    status: 424,
    description: "The toolset's Authorization Server is unavailable",
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async repairToolset(
    @Req() req: HttpRequest,
    @Param() params: GetToolsetDto,
  ): Promise<ToolsetAuthResultDto> {
    const { sub, at } = req.user as SessionUser;
    await this.toolsetsService.repairToolset(sub, at, params.toolsetName);
    return { success: true };
  }
}
