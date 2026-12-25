import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import { type HttpRequest } from '../http';
import { CreatePromptFolderDto } from './dto/create-prompt-folder.dto';
import { CreatePromptDto } from './dto/create-prompt.dto';
import { GetPromptQueryDto } from './dto/get-prompt-query.dto';
import { MovePromptDto } from './dto/move-prompt.dto';
import { PromptFolderResponseDto } from './dto/prompt-folder-response.dto';
import { PromptListResponseDto } from './dto/prompt-list-response.dto';
import { PromptResponseDto } from './dto/prompt-response.dto';
import { PublicPromptListResponseDto } from './dto/public-prompt-list-response.dto';
import { RenamePromptFolderDto } from './dto/rename-prompt-folder.dto';
import { RequiredPromptPathDto } from './dto/required-prompt-path.dto';
import { UpdatePromptDto } from './dto/update-prompt.dto';
import { PromptService } from './prompt.service';
import { parsePromptId } from './utils/prompt-mapper.util';

/*
 * `GetPromptQueryDto.id` already passed `PROMPT_ID_PREFIX_PATTERN` and
 * `@IsDialResourceId()` validation, so `parsePromptId` only fails here in the
 * case of a bug in either check; this throws rather than silently falling
 * back to avoid ever routing a request at the wrong bucket.
 */
const resolvePromptId = (id: string): { bucket: string; path: string } => {
  const resolved = parsePromptId(id);
  if (resolved == null) {
    throw new BadRequestException('id must be a full prompt resource path');
  }
  return resolved;
};

@ApiTags('prompts')
@Controller({ path: 'prompts', version: '1' })
export class PromptController {
  constructor(private readonly promptService: PromptService) {}

  /* ------------------------------------------------------------------ */
  /* Personal prompts                                                     */
  /* ------------------------------------------------------------------ */

  @Get()
  @ApiOperation({
    operationId: 'listPrompts',
    summary: 'List personal, shared, and organisation prompts',
    description:
      'Returns all catalog-visible prompts in one response. Organisation prompts are always read-only.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Prompts returned',
    type: PromptListResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  listPrompts(@Req() req: HttpRequest) {
    const { at, bucket } = req.user as SessionUser;
    return this.promptService.listPrompts(at, bucket);
  }

  @Get('item')
  @ApiOperation({
    operationId: 'getPrompt',
    summary: 'Get a personal or shared prompt',
    description:
      "Reads the exact DIAL resource `id` names, whether that is the caller's own bucket or another user's bucket for a prompt shared with the caller. DIAL Core authorises the read either way.",
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Prompt returned',
    type: PromptResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Prompt not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  getPrompt(@Req() req: HttpRequest, @Query() query: GetPromptQueryDto) {
    const { at, bucket: sessionBucket } = req.user as SessionUser;
    const { bucket, path } = resolvePromptId(query.id);
    return this.promptService.getPrompt(at, bucket, path, sessionBucket);
  }

  @Post()
  @HttpCode(201)
  @ApiOperation({
    operationId: 'createPrompt',
    summary: 'Create a personal prompt',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 201,
    description: 'Prompt created',
    type: PromptResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({
    status: 409,
    description: 'Prompt already exists at that path',
  })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  createPrompt(@Req() req: HttpRequest, @Body() dto: CreatePromptDto) {
    const { at, bucket } = req.user as SessionUser;
    return this.promptService.createPrompt(at, bucket, dto);
  }

  @Put()
  @ApiOperation({
    operationId: 'updatePrompt',
    summary: 'Update a personal or writable shared prompt',
  })
  @ApiQuery({
    name: 'id',
    required: true,
    description: 'Full prompt resource path to update',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Prompt updated',
    type: PromptResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Prompt not found' })
  @ApiResponse({ status: 409, description: 'Rename target already exists' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  updatePrompt(
    @Req() req: HttpRequest,
    @Query() query: GetPromptQueryDto,
    @Body() dto: UpdatePromptDto,
  ) {
    const { at, bucket: sessionBucket } = req.user as SessionUser;
    const { bucket, path } = resolvePromptId(query.id);
    return this.promptService.updatePrompt(
      at,
      bucket,
      path,
      dto,
      sessionBucket,
    );
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deletePrompt',
    summary: 'Delete a personal or writable shared prompt',
  })
  @ApiQuery({
    name: 'id',
    required: true,
    description: 'Full prompt resource path to delete',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 204, description: 'Prompt deleted' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Prompt not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  deletePrompt(@Req() req: HttpRequest, @Query() query: GetPromptQueryDto) {
    const { at } = req.user as SessionUser;
    const { bucket, path } = resolvePromptId(query.id);
    return this.promptService.deletePrompt(at, bucket, path);
  }

  /* ------------------------------------------------------------------ */
  /* Organisation (public) prompts                                        */
  /* ------------------------------------------------------------------ */

  @Get('public')
  @ApiOperation({
    operationId: 'listPublicPrompts',
    summary: 'List organisation prompts',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Prompts returned',
    type: PublicPromptListResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  listPublicPrompts(@Req() req: HttpRequest) {
    const { at } = req.user as SessionUser;
    return this.promptService.listPublicPrompts(at);
  }

  @Get('public/item')
  @ApiOperation({
    operationId: 'getPublicPrompt',
    summary: 'Get an organisation prompt',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Prompt returned',
    type: PromptResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Prompt not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  getPublicPrompt(
    @Req() req: HttpRequest,
    @Query() query: RequiredPromptPathDto,
  ) {
    const { at } = req.user as SessionUser;
    return this.promptService.getPublicPrompt(at, query.path);
  }

  /* ------------------------------------------------------------------ */
  /* Folders                                                              */
  /* ------------------------------------------------------------------ */

  @Post('folders')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'createPromptFolder',
    summary: 'Create a prompt folder',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 201,
    description: 'Folder created',
    type: PromptFolderResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 409, description: 'Folder already exists' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  createFolder(@Req() req: HttpRequest, @Body() dto: CreatePromptFolderDto) {
    const { at, bucket } = req.user as SessionUser;
    return this.promptService.createFolder(at, bucket, dto);
  }

  @Put('folders')
  @ApiOperation({
    operationId: 'renamePromptFolder',
    summary: 'Rename a prompt folder',
  })
  @ApiQuery({
    name: 'path',
    required: true,
    description: 'Folder path to rename',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Folder renamed',
    type: PromptFolderResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Folder not found' })
  @ApiResponse({ status: 409, description: 'Target folder already exists' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  renameFolder(
    @Req() req: HttpRequest,
    @Query() query: RequiredPromptPathDto,
    @Body() dto: RenamePromptFolderDto,
  ) {
    const { at, bucket } = req.user as SessionUser;
    return this.promptService.renameFolder(at, bucket, query.path, dto);
  }

  @Delete('folders')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deletePromptFolder',
    summary: 'Delete a prompt folder',
  })
  @ApiQuery({
    name: 'path',
    required: true,
    description: 'Folder path to delete',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 204, description: 'Folder deleted' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Folder not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  deleteFolder(@Req() req: HttpRequest, @Query() query: RequiredPromptPathDto) {
    const { at, bucket } = req.user as SessionUser;
    return this.promptService.deleteFolder(at, bucket, query.path);
  }

  @Post('move')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Move a personal or writable shared prompt to another folder',
  })
  @ApiQuery({
    name: 'id',
    required: true,
    description: 'Full prompt resource path to move',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Prompt moved',
    type: PromptResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Validation error' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 404, description: 'Prompt not found' })
  @ApiResponse({ status: 409, description: 'Target path already exists' })
  @ApiResponse({ status: 502, description: 'DIAL Core error' })
  movePrompt(
    @Req() req: HttpRequest,
    @Query() query: GetPromptQueryDto,
    @Body() dto: MovePromptDto,
  ) {
    const { at, bucket: sessionBucket } = req.user as SessionUser;
    const { bucket, path } = resolvePromptId(query.id);
    return this.promptService.movePrompt(at, bucket, path, dto, sessionBucket);
  }
}
