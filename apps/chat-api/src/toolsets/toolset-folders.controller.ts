import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import {
  ListResourceFoldersQueryDto,
  ResourceFoldersResponseDto,
} from '../common/dto/resource-folder.dto';
import { ToolsetsService } from './toolsets.service';

/*
 * Lives outside `/toolsets/<segment>` so no literal segment competes with
 * `GET /toolsets/:toolsetName`: a toolset named `folders` stays readable, and
 * the bootstrap route-conflict policy reports no shadow. Tagged `toolsets` so
 * the generated client keeps `listToolsetFolders` on `ToolsetsApi`.
 */
@ApiTags('toolsets')
@Controller({ path: 'toolset-folders', version: '1' })
export class ToolsetFoldersController {
  constructor(private readonly toolsetsService: ToolsetsService) {}

  @Get()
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
    @Req() req: Request,
    @Query() query: ListResourceFoldersQueryDto,
  ): Promise<ResourceFoldersResponseDto> {
    const { at } = req.user as SessionUser;
    return this.toolsetsService.listToolsetFolders(at, query.path ?? '');
  }
}
