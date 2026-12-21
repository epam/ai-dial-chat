import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import { ResourceIdResponseDto } from '../common/dto/resource-folder.dto';
import { runUntilRequestClose } from '../common/utils/request-abort';
import {
  applyXmlSandboxHeaders,
  isActiveXmlContentType,
} from '../common/utils/svg-content-security-policy';
import {
  isResponseEnded,
  MemoryFilesUploadInterceptor,
  MemoryFileUploadInterceptor,
  UploadedMemoryFile,
  onResponseClose,
  pipeResponseBody,
  setResponseHeader,
  UploadedMemoryFiles,
  type HttpResponse,
  type UploadedDiskFile,
  type HttpRequest,
} from '../http';
import { CreateSkillDto } from './dto/create-skill.dto';
import { ApiIfMatchHeader, IF_MATCH_HEADER } from './dto/skill-file-path.dto';
import {
  SkillFileListQueryDto,
  SkillListQueryDto,
} from './dto/skill-list-query.dto';
import {
  SkillCatalogListResponseDto,
  SkillFileListResponseDto,
  SkillListResponseDto,
  SkillMetadataItemDto,
} from './dto/skill-metadata.dto';
import {
  DeleteSkillDto,
  DeleteSkillFileDto,
  MoveSkillDto,
  SkillFileDeleteResponseDto,
  CreateSkillGroupingFolderDto,
  SkillGroupingFolderDto,
  SkillGroupingFolderResponseDto,
  SkillOperationResultDto,
} from './dto/skill-mutation.dto';
import {
  SkillFileResourceQueryDto,
  SkillResourceQueryDto,
} from './dto/skill-resource-query.dto';
import {
  SkillFileUploadResponseDto,
  SkillImportResponseDto,
  SkillUploadResponseDto,
} from './dto/skill-upload-response.dto';
import { UpdateSkillDto } from './dto/update-skill.dto';
import { UploadSkillFileDto } from './dto/upload-skill-file.dto';
import { SkillArchiveUploadInterceptor } from './import/skill-archive-upload.interceptor';
import { SkillsService } from './skills.service';
import {
  toUploadedSkillFile,
  toUploadedSkillFiles,
} from './upload/uploaded-file.mapper';

@ApiTags('skills')
@Controller({ path: 'skills', version: '1' })
export class SkillsController {
  constructor(private readonly skillsService: SkillsService) {}

  @Get('catalog')
  @ApiOperation({
    operationId: 'listCatalogSkills',
    summary: 'List personal, shared, and organisation skills',
    description:
      'Returns all catalog-visible skills in one response. Organisation skills are always marked read-only.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillCatalogListResponseDto })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 502,
    description:
      'DIAL Core returned an error, or an invalid listing page (a repeated page token)',
  })
  @ApiResponse({ status: 503, description: 'DIAL Core is unavailable' })
  listCatalogSkills(
    @Req() req: HttpRequest,
  ): Promise<SkillCatalogListResponseDto> {
    const { at, bucket } = req.user as SessionUser;
    return this.skillsService.listCatalogSkills(bucket, at);
  }

  @Get()
  @ApiOperation({
    operationId: 'listSkills',
    summary: 'List skills and grouping folders',
    description:
      'Proxies DIAL Core listSkillMetadata to list the grouping folders and skills at or under the given path.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillListResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid bucket, path, or limit' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Grouping folder not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  listSkills(
    @Query() query: SkillListQueryDto,
    @Req() req: HttpRequest,
  ): Promise<SkillListResponseDto> {
    const { at } = req.user as SessionUser;
    return this.skillsService.listSkills(
      query.bucket,
      query.path ?? '',
      { token: query.token, limit: query.limit, recursive: query.recursive },
      at,
    );
  }

  @Get('files')
  @ApiOperation({
    operationId: 'listSkillFiles',
    summary: 'List files inside a skill',
    description: 'Proxies DIAL Core listSkillFileMetadata.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillFileListResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid bucket, path, or limit' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Skill not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  listSkillFiles(
    @Query() query: SkillFileListQueryDto,
    @Req() req: HttpRequest,
  ): Promise<SkillFileListResponseDto> {
    const { at } = req.user as SessionUser;
    return this.skillsService.listSkillFiles(
      query.bucket,
      query.path ?? '',
      query.filePath,
      { token: query.token, limit: query.limit, recursive: query.recursive },
      at,
    );
  }

  @Get('metadata')
  @ApiOperation({
    operationId: 'getSkillMetadata',
    summary: "Get one skill's own authoritative metadata",
    description:
      'Proxies DIAL Core listSkillMetadata for a single skill resource and returns its provenance (author, timestamps, permissions) without ownership fields — GET /api/v1/skills cannot serve this because its response is items-shaped.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillMetadataItemDto })
  @ApiResponse({
    status: 400,
    description:
      'Invalid bucket/path, or the path resolves to a grouping folder',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Skill not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  getSkillMetadata(
    @Query() query: SkillResourceQueryDto,
    @Req() req: HttpRequest,
  ): Promise<SkillMetadataItemDto> {
    const { at } = req.user as SessionUser;
    return this.skillsService.getSkillMetadata(query.bucket, query.path, at);
  }

  @Get('download')
  @ApiProduces('application/zip')
  @ApiOperation({
    operationId: 'downloadSkill',
    summary: 'Download a whole skill as a ZIP archive',
    description:
      'Proxies DIAL Core downloadSkillFolder and streams the response. Returns 400 when the path resolves to a grouping folder instead of a skill.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Streamed application/zip archive',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid path, or the path is a grouping folder',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Skill not found' })
  @ApiResponse({ status: 405, description: 'Method not allowed' })
  @ApiResponse({ status: 422, description: 'Unprocessable entity' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async downloadSkill(
    @Query() query: SkillResourceQueryDto,
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const { at, bucket } = req.user as SessionUser;
    /*
     * Registered before the await so a client disconnect that happens while
     * skillsService.downloadSkill() is still resolving isn't missed — the
     * 'close' listener attached after an await can fire too late to catch a
     * disconnect that already occurred during that wait.
     */
    let clientDisconnected = false;
    onResponseClose(res, () => {
      clientDisconnected = true;
    });

    const { stream, headers, abortOnDisconnect } =
      await this.skillsService.downloadSkill(
        query.bucket,
        query.path,
        at,
        bucket,
      );

    if (clientDisconnected) {
      abortOnDisconnect();
      return;
    }

    for (const [key, value] of Object.entries(headers)) {
      setResponseHeader(res, key, value);
    }

    onResponseClose(res, () => {
      if (!isResponseEnded(res)) {
        abortOnDisconnect();
      }
    });

    await pipeResponseBody(res, stream);
  }

  @Get('files/download')
  @ApiProduces('application/octet-stream')
  @ApiOperation({
    operationId: 'downloadSkillFile',
    summary: 'Download one file from a skill',
    description:
      'Proxies DIAL Core downloadSkillFile and streams the response.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Streamed binary file content',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'File or skill not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async downloadSkillFile(
    @Query() query: SkillFileResourceQueryDto,
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const { at, bucket } = req.user as SessionUser;
    /*
     * Registered before the await so a client disconnect that happens while
     * skillsService.downloadSkillFile() is still resolving isn't missed —
     * see downloadSkill() above for the full rationale.
     */
    let clientDisconnected = false;
    onResponseClose(res, () => {
      clientDisconnected = true;
    });

    const { stream, headers, abortOnDisconnect } =
      await this.skillsService.downloadSkillFile(
        query.bucket,
        query.path,
        query.filePath,
        at,
        bucket,
      );

    if (clientDisconnected) {
      abortOnDisconnect();
      return;
    }

    for (const [key, value] of Object.entries(headers)) {
      setResponseHeader(res, key, value);
    }

    if (isActiveXmlContentType(headers['content-type'])) {
      applyXmlSandboxHeaders(res);
    }

    onResponseClose(res, () => {
      if (!isResponseEnded(res)) {
        abortOnDisconnect();
      }
    });

    await pipeResponseBody(res, stream);
  }

  @Post()
  @HttpCode(201)
  @UseInterceptors(MemoryFilesUploadInterceptor())
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['bucket', 'path', 'skillManifest', 'filePaths'],
      properties: {
        bucket: { type: 'string', example: 'my-bucket' },
        path: { type: 'string', example: 'team-a/docs-helper' },
        skillManifest: {
          type: 'string',
          example:
            '---\nname: docs-helper\ndescription: Explains our docs\n---\n\n...',
        },
        filePaths: {
          type: 'string',
          example: '["scripts/run.sh","assets/icon.png"]',
        },
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiOperation({
    operationId: 'createSkill',
    summary: 'Create a new skill atomically',
    description:
      'Validates skillManifest/filePaths/files (path safety, reserved markers, duplicates, limits), builds one multipart part per file, and sends If-None-Match: * to DIAL Core uploadSkillFolder — no ZIP is ever constructed or forwarded.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 201, type: SkillUploadResponseDto })
  @ApiResponse({
    status: 400,
    description:
      'Invalid bucket/path, malformed filePaths, unsafe/reserved/duplicate supporting path, or DIAL Core rejected the manifest',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 409,
    description: 'A skill already exists at this path',
  })
  @ApiResponse({
    status: 413,
    description: 'A file or the total content is too large',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  createSkill(
    @UploadedMemoryFiles() files: UploadedMemoryFile[] | undefined,
    @Body() body: CreateSkillDto,
    @Req() req: HttpRequest,
  ): Promise<SkillUploadResponseDto> {
    const { at } = req.user as SessionUser;
    return runUntilRequestClose(req, (signal) =>
      this.skillsService.createSkill(
        body.bucket,
        body.path,
        body.skillManifest,
        body.filePaths,
        toUploadedSkillFiles(files),
        at,
        signal,
      ),
    );
  }

  @Post('import')
  @HttpCode(201)
  @UseInterceptors(SkillArchiveUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  @ApiOperation({
    operationId: 'importSkillArchive',
    summary:
      'Create a new skill from an uploaded ZIP archive or a standalone SKILL.md',
    description:
      "Accepts either a whole-skill ZIP archive or a standalone file named exactly (case-sensitive) SKILL.md in the file field, safely extracts and validates it server-side (container/structure validity, path safety, encrypted/symlink rejection, incremental decompression limits, manifest UTF-8/frontmatter checks), then creates the skill atomically via the same If-None-Match: * uploadSkillFolder call createSkill uses. The two forms are told apart by the field's exact filename, never by its declared content type. Uses the authenticated user's own bucket; a client-supplied bucket is never trusted.",
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 201, type: SkillImportResponseDto })
  @ApiResponse({
    status: 400,
    description:
      'Missing file, unsupported file type (neither a valid ZIP nor a file named exactly SKILL.md), non-ZIP or corrupted archive, missing/ambiguous manifest, unsafe path, or invalid manifest content',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 409,
    description: 'A skill already exists at this path',
  })
  @ApiResponse({
    status: 413,
    description:
      'The archive, a decompressed file, the total decompressed content, or a standalone SKILL.md exceeds a configured limit',
  })
  @ApiResponse({
    status: 422,
    description:
      'Archive is structurally invalid: too many entries, more than one skill, duplicate paths, or an encrypted/symlink/unsupported entry (standalone SKILL.md uploads never produce this status)',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  importSkillArchive(
    @UploadedFile() file: UploadedDiskFile | undefined,
    @Req() req: HttpRequest,
  ): Promise<SkillImportResponseDto> {
    if (file == null) {
      throw new BadRequestException('file is required');
    }
    const { at, bucket } = req.user as SessionUser;
    return runUntilRequestClose(req, (signal) =>
      this.skillsService.importSkillArchive(
        bucket,
        file.originalName,
        file.path,
        at,
        signal,
      ),
    );
  }

  @Put()
  @HttpCode(200)
  @UseInterceptors(MemoryFilesUploadInterceptor())
  @ApiConsumes('multipart/form-data')
  @ApiIfMatchHeader({ required: true })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['bucket', 'path', 'skillManifest', 'filePaths'],
      properties: {
        bucket: { type: 'string', example: 'my-bucket' },
        path: { type: 'string', example: 'team-a/docs-helper' },
        skillManifest: {
          type: 'string',
          example:
            '---\nname: docs-helper\ndescription: Explains our docs\n---\n\n...',
        },
        filePaths: {
          type: 'string',
          example: '["scripts/run.sh","assets/icon.png"]',
        },
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiOperation({
    operationId: 'updateSkill',
    summary: 'Update an existing skill, requiring a concrete If-Match',
    description:
      'Validates skillManifest/filePaths/files, builds one multipart part per file, and forwards the required If-Match to DIAL Core uploadSkillFolder — no ZIP is ever constructed or forwarded.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillUploadResponseDto })
  @ApiResponse({
    status: 400,
    description:
      'Invalid bucket/path, malformed filePaths, unsafe/reserved/duplicate supporting path, or DIAL Core rejected the manifest',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Skill not found' })
  @ApiResponse({
    status: 412,
    description: 'If-Match precondition failed — stale edit',
  })
  @ApiResponse({
    status: 413,
    description: 'A file or the total content is too large',
  })
  @ApiResponse({
    status: 428,
    description: 'If-Match header is required for update',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  updateSkill(
    @UploadedMemoryFiles() files: UploadedMemoryFile[] | undefined,
    @Body() body: UpdateSkillDto,
    @Req() req: HttpRequest,
  ): Promise<SkillUploadResponseDto> {
    const ifMatch = req.headers[IF_MATCH_HEADER];
    if (ifMatch == null) {
      throw new HttpException(
        'If-Match header is required',
        HttpStatus.PRECONDITION_REQUIRED,
      );
    }
    const { at } = req.user as SessionUser;
    return runUntilRequestClose(req, (signal) =>
      this.skillsService.updateSkill(
        body.bucket,
        body.path,
        body.skillManifest,
        body.filePaths,
        toUploadedSkillFiles(files),
        ifMatch,
        at,
        signal,
      ),
    );
  }

  @Put('files')
  @HttpCode(200)
  @UseInterceptors(MemoryFileUploadInterceptor('file'))
  @ApiConsumes('multipart/form-data')
  @ApiIfMatchHeader()
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'bucket', 'path', 'filePath'],
      properties: {
        file: { type: 'string', format: 'binary' },
        bucket: { type: 'string' },
        path: { type: 'string' },
        filePath: { type: 'string' },
      },
    },
  })
  @ApiOperation({
    operationId: 'uploadSkillFile',
    summary: 'Add or replace one file in a skill',
    description: 'Proxies DIAL Core uploadSkillFile.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillFileUploadResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid bucket/path/filePath, or unsafe/reserved filePath',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Skill not found' })
  @ApiResponse({ status: 405, description: 'Method not allowed' })
  @ApiResponse({ status: 412, description: 'If-Match precondition failed' })
  @ApiResponse({ status: 413, description: 'Upload payload too large' })
  @ApiResponse({ status: 422, description: 'Core resource validation failure' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  uploadSkillFile(
    @UploadedMemoryFile() file: UploadedMemoryFile | undefined,
    @Body() body: UploadSkillFileDto,
    @Req() req: HttpRequest,
  ): Promise<SkillFileUploadResponseDto> {
    if (file == null) {
      throw new BadRequestException('file is required');
    }
    const { at } = req.user as SessionUser;
    const ifMatch = req.headers[IF_MATCH_HEADER];
    return runUntilRequestClose(req, (signal) =>
      this.skillsService.uploadSkillFile(
        body.bucket,
        body.path,
        body.filePath,
        toUploadedSkillFile(file),
        at,
        ifMatch,
        signal,
      ),
    );
  }

  @Delete()
  @ApiIfMatchHeader()
  @ApiOperation({
    operationId: 'deleteSkill',
    summary: 'Delete a whole skill',
    description: 'Proxies DIAL Core deleteSkillFolder.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillOperationResultDto })
  @ApiResponse({ status: 400, description: 'Invalid bucket or path' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Skill not found' })
  @ApiResponse({ status: 412, description: 'If-Match precondition failed' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  deleteSkill(
    @Query() query: DeleteSkillDto,
    @Req() req: HttpRequest,
  ): Promise<SkillOperationResultDto> {
    const { at } = req.user as SessionUser;
    const ifMatch = req.headers[IF_MATCH_HEADER];
    return this.skillsService.deleteSkill(
      query.bucket,
      query.path,
      at,
      ifMatch,
    );
  }

  @Delete('files')
  @ApiIfMatchHeader()
  @ApiOperation({
    operationId: 'deleteSkillFile',
    summary: 'Delete one file from a skill',
    description:
      'Proxies DIAL Core deleteSkillFile. Rejects deleting SKILL.md.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillFileDeleteResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid bucket/path/filePath, or filePath is SKILL.md',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'File or skill not found' })
  @ApiResponse({ status: 412, description: 'If-Match precondition failed' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  deleteSkillFile(
    @Query() query: DeleteSkillFileDto,
    @Req() req: HttpRequest,
  ): Promise<SkillFileDeleteResponseDto> {
    const { at } = req.user as SessionUser;
    const ifMatch = req.headers[IF_MATCH_HEADER];
    return this.skillsService.deleteSkillFile(
      query.bucket,
      query.path,
      query.filePath,
      at,
      ifMatch,
    );
  }

  @Post('grouping-folders')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'createSkillGroupingFolder',
    summary: 'Create a grouping folder',
    description:
      'Proxies DIAL Core createSkillGroupingFolder. Accepts no conditional request headers — the verified SDK schema declares none for this operation.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 201, type: SkillGroupingFolderResponseDto })
  @ApiResponse({
    status: 400,
    description:
      'Invalid bucket/path, or the folder already exists (collision)',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  createSkillGroupingFolder(
    @Query() query: CreateSkillGroupingFolderDto,
    @Req() req: HttpRequest,
  ): Promise<SkillGroupingFolderResponseDto> {
    const { at } = req.user as SessionUser;
    return this.skillsService.createSkillGroupingFolder(
      query.bucket,
      query.path,
      at,
    );
  }

  @Delete('grouping-folders')
  @ApiIfMatchHeader()
  @ApiOperation({
    operationId: 'deleteSkillGroupingFolder',
    summary: 'Delete an empty grouping folder',
    description: 'Proxies DIAL Core deleteSkillGroupingFolder.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: SkillOperationResultDto })
  @ApiResponse({ status: 400, description: 'Invalid bucket or path' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Grouping folder not found' })
  @ApiResponse({ status: 409, description: 'Grouping folder is not empty' })
  @ApiResponse({ status: 412, description: 'If-Match precondition failed' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  deleteSkillGroupingFolder(
    @Query() query: SkillGroupingFolderDto,
    @Req() req: HttpRequest,
  ): Promise<SkillOperationResultDto> {
    const { at } = req.user as SessionUser;
    const ifMatch = req.headers[IF_MATCH_HEADER];
    return this.skillsService.deleteSkillGroupingFolder(
      query.bucket,
      query.path,
      at,
      ifMatch,
    );
  }

  @Post('move')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'moveSkill',
    summary: 'Move a skill into another folder',
    description:
      "Moves a skill in the caller's own bucket into the given folder, never overwriting an existing skill. Resolves with the skill's new id.",
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: ResourceIdResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid path or folder path' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Skill not found' })
  @ApiResponse({
    status: 409,
    description: 'A skill with this name already exists in the folder',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  moveSkill(
    @Body() body: MoveSkillDto,
    @Req() req: HttpRequest,
  ): Promise<ResourceIdResponseDto> {
    const { at, bucket } = req.user as SessionUser;
    return this.skillsService.moveSkill(bucket, body.path, body.folderPath, at);
  }
}
