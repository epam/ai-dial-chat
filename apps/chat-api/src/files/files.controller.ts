import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
  Res,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
import {
  ListResourceFoldersQueryDto,
  ResourceFoldersResponseDto,
} from '../common/dto/resource-folder.dto';
import {
  applyHtmlPreviewHeaders,
  isHtmlContentType,
} from '../common/utils/html-preview-headers';
import {
  applyXmlSandboxHeaders,
  isActiveXmlContentType,
} from '../common/utils/svg-content-security-policy';
import { createHtmlPreviewCspHeader } from '../config/csp';
import type { EnvironmentVariables } from '../config/environment.config';
import {
  closeConnectionAfterResponse,
  flushResponseHeaders,
  getRequestBodyStream,
  isResponseEnded,
  onResponseClose,
  pipeResponseBody,
  removeResponseHeader,
  sendResponseBody,
  setResponseHeader,
  watchIncompleteRequestBody,
  type HttpRequest,
  type HttpResponse,
  UploadedDiskFile,
} from '../http';
import { ArchiveUploadInterceptor } from './archive-upload.interceptor';
import { CopyFilesDto, CopyFilesResponseDto } from './dto/copy-files.dto';
import {
  CreateFolderDto,
  CreateFolderResponseDto,
} from './dto/create-folder.dto';
import { DeleteFilesDto, DeleteFilesResponseDto } from './dto/delete-files.dto';
import {
  DiscardSharedDto,
  DiscardSharedResponseDto,
} from './dto/discard-shared.dto';
import { DownloadArchiveDto } from './dto/download-archive.dto';
import { DownloadFileDto } from './dto/download-file.dto';
import { FileMetadataResponseDto } from './dto/file-metadata-response.dto';
import { GetFileMetadataQueryDto } from './dto/get-file-metadata.dto';
import {
  ListFilesQueryDto,
  ListFilesResponseDto,
  ListPublicFilesQueryDto,
  ListSharedFilesQueryDto,
} from './dto/list-files.dto';
import { ListSharedByMeQueryDto } from './dto/list-shared-by-me.dto';
import { MoveFilesDto, MoveFilesResponseDto } from './dto/move-files.dto';
import { RenameFilesDto, RenameFilesResponseDto } from './dto/rename-files.dto';
import {
  RevokeAccessDto,
  RevokeAccessResponseDto,
} from './dto/revoke-access.dto';
import {
  UploadArchiveDto,
  UploadArchiveResponseDto,
} from './dto/upload-archive.dto';
import { UploadFileContentQueryDto } from './dto/upload-file-content.dto';
import { FileUploadResponseDto } from './dto/upload-file-response.dto';
import { UploadFileDto } from './dto/upload-file.dto';
import { FileUploadInterceptor } from './file-upload.interceptor';
import { FilesService } from './files.service';
import { HTML_PREVIEW_FRAME_DOCUMENT } from './html-preview-frame';
import { UploadMode } from './types/upload-mode.enum';
import { readStreamedUploadSize } from './upload/streamed-upload-request';
import {
  toStagedUploadFile,
  toUploadedArchiveFile,
} from './upload/uploaded-file.mapper';

const DEFAULT_FILE_UPLOAD_MAX_BYTES = 536_870_912;

@ApiTags('files')
@Controller({ path: 'files', version: '1' })
export class FilesController {
  constructor(
    private readonly filesService: FilesService,
    private readonly configService: ConfigService<EnvironmentVariables, true>,
  ) {}

  @Post()
  @HttpCode(201)
  @UseInterceptors(FileUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'bucket', 'path'],
      properties: {
        file: { type: 'string', format: 'binary' },
        bucket: { type: 'string' },
        path: { type: 'string' },
        uploadMode: {
          type: 'string',
          enum: Object.values(UploadMode),
          description:
            "Optional upload mode. 'overwrite' (default) overwrites; 'create-only' fails with 409 if file exists.",
        },
      },
    },
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 201, type: FileUploadResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid bucket or path' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 409,
    description: 'File already exists (create-only mode)',
  })
  @ApiResponse({ status: 413, description: 'Payload too large' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  uploadFile(
    @UploadedDiskFile() file: UploadedDiskFile | undefined,
    @Body() body: UploadFileDto,
    @Req() req: HttpRequest,
  ): Promise<FileUploadResponseDto> {
    if (file == null) {
      throw new BadRequestException('file is required');
    }
    const { at } = req.user as SessionUser;
    return this.filesService.uploadFile(
      body.bucket,
      body.path,
      toStagedUploadFile(file),
      at,
      body.uploadMode,
    );
  }

  @Put('content')
  @HttpCode(201)
  @ApiOperation({
    summary: 'Upload a file streamed as the raw request body',
    description:
      'Streams the request body to DIAL Core without staging it. Requires Content-Type: application/octet-stream and a Content-Length; the file MIME type goes in the contentType query parameter.',
  })
  @ApiConsumes('application/octet-stream')
  @ApiBody({ schema: { type: 'string', format: 'binary' } })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 201, type: FileUploadResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid query parameter' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({
    status: 409,
    description: 'File already exists (create-only mode)',
  })
  @ApiResponse({ status: 411, description: 'Content-Length is required' })
  @ApiResponse({
    status: 413,
    description: 'File exceeds FILE_UPLOAD_MAX_BYTES or the DIAL Core limit',
  })
  @ApiResponse({
    status: 415,
    description: 'Content-Type is not application/octet-stream',
  })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable, or the transfer stalled or timed out',
  })
  async uploadFileContent(
    @Query() query: UploadFileContentQueryDto,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: HttpResponse,
  ): Promise<FileUploadResponseDto> {
    const disconnect = watchIncompleteRequestBody(req);
    try {
      const size = readStreamedUploadSize(
        req,
        this.configService.get('FILE_UPLOAD_MAX_BYTES', { infer: true }) ??
          DEFAULT_FILE_UPLOAD_MAX_BYTES,
      );
      const { at } = req.user as SessionUser;
      return await this.filesService.uploadFileContent(
        query.bucket,
        query.path,
        {
          stream: getRequestBodyStream(req),
          size,
          mimetype: query.contentType ?? 'application/octet-stream',
        },
        at,
        query.uploadMode,
        disconnect.signal,
      );
    } catch (err) {
      closeConnectionAfterResponse(req, res);
      throw err;
    } finally {
      disconnect.dispose();
    }
  }

  @Post('upload-archive')
  @HttpCode(200)
  @UseInterceptors(ArchiveUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'bucket', 'destinationPath'],
      properties: {
        file: { type: 'string', format: 'binary' },
        bucket: { type: 'string' },
        destinationPath: { type: 'string' },
      },
    },
  })
  @ApiOperation({
    summary:
      'Upload a ZIP archive and extract its contents to a destination folder',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: UploadArchiveResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Invalid request, non-ZIP file, or empty archive',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 413,
    description: 'Archive exceeds ARCHIVE_UPLOAD_MAX_BYTES',
  })
  @ApiResponse({
    status: 422,
    description:
      'Archive exceeds ARCHIVE_UPLOAD_MAX_FILES or ARCHIVE_UPLOAD_MAX_UNCOMPRESSED_BYTES',
  })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description:
      'DIAL Core unreachable, timed out, or ARCHIVE_UPLOAD_TIMEOUT_MS exceeded',
  })
  uploadArchive(
    @UploadedDiskFile() file: UploadedDiskFile | undefined,
    @Body() body: UploadArchiveDto,
    @Req() req: HttpRequest,
  ): Promise<UploadArchiveResponseDto> {
    if (file == null) {
      throw new BadRequestException('file is required');
    }
    const { at } = req.user as SessionUser;
    return this.filesService.uploadArchive(
      body.bucket,
      body.destinationPath,
      toUploadedArchiveFile(file),
      at,
    );
  }

  @Get('list')
  @ApiOperation({
    summary: 'List files and folders',
    description:
      'Returns a page of file and folder items from DIAL Core storage, normalized for FileManager compatibility.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    type: ListFilesResponseDto,
    description: 'Paginated list of files and folders',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid bucket, path, or query parameter',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — user does not own the bucket',
  })
  @ApiResponse({ status: 404, description: 'Bucket or path not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async listFiles(
    @Query() query: ListFilesQueryDto,
    @Req() req: HttpRequest,
  ): Promise<ListFilesResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.listFiles(
      query.bucket,
      query.path,
      {
        token: query.token,
        limit: query.limit,
        recursive: query.recursive,
        permissions: query.permissions,
      },
      at,
    );
  }

  @Get('folders')
  @ApiOperation({
    operationId: 'listFileFolders',
    summary: "List the caller's file folders",
    description:
      "Lists the folders directly under `path` in the caller's own files bucket, without files and without the reserved root folders the file listing hides. " +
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
  listFileFolders(
    @Req() req: HttpRequest,
    @Query() query: ListResourceFoldersQueryDto,
  ): Promise<ResourceFoldersResponseDto> {
    const { at, bucket } = req.user as SessionUser;
    return this.filesService.listFileFolders(bucket, query.path ?? '', at);
  }

  @Get('public')
  @ApiOperation({
    summary: 'List files from the organization (public) bucket',
    description:
      'Returns files from the fixed public bucket. Permissions are always false — users cannot write to the public bucket.',
    operationId: 'listPublicFiles',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    type: ListFilesResponseDto,
    description: 'Paginated list of files from the public bucket',
  })
  @ApiResponse({ status: 400, description: 'Invalid path or query parameter' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 404, description: 'Path not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async listPublicFiles(
    @Query() query: ListPublicFilesQueryDto,
    @Req() req: HttpRequest,
  ): Promise<ListFilesResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.listPublicFiles(
      {
        path: query.path,
        token: query.token,
        limit: query.limit,
        recursive: query.recursive,
      },
      at,
    );
  }

  @Get('shared')
  @ApiOperation({
    summary: 'List files shared with the current user',
    description:
      'Proxies the DIAL Core sharing API to return files shared with the authenticated user.',
    operationId: 'listSharedFiles',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    type: ListFilesResponseDto,
    description: 'Files shared with the current user',
  })
  @ApiResponse({ status: 400, description: 'Invalid query parameter' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async listSharedFiles(
    @Query() query: ListSharedFilesQueryDto,
    @Req() req: HttpRequest,
  ): Promise<ListFilesResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.listSharedFiles(
      {
        path: query.path,
        token: query.token,
        limit: query.limit,
      },
      at,
    );
  }

  @Get('shared-by-me')
  @ApiOperation({
    summary: 'List files and folders shared by the caller with others',
    operationId: 'listSharedByMe',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: ListFilesResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid query parameters' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 429, description: 'DIAL Core rate limit exceeded' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async listSharedByMe(
    @Query() query: ListSharedByMeQueryDto,
    @Req() req: HttpRequest,
  ): Promise<ListFilesResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.listSharedByMe(query.bucket, at);
  }

  @Get('metadata')
  @ApiOperation({
    summary: 'Get file metadata',
    description:
      'Returns metadata for a single named file from DIAL Core. Path must not end with /.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    type: FileMetadataResponseDto,
    description: 'File metadata',
  })
  @ApiResponse({ status: 400, description: 'Invalid bucket or path' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'Forbidden — user lacks READ permission on the file',
  })
  @ApiResponse({ status: 404, description: 'File not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async getFileMetadata(
    @Query() query: GetFileMetadataQueryDto,
    @Req() req: HttpRequest,
  ): Promise<FileMetadataResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.getFileMetadata(query.bucket, query.path, at);
  }

  @Post('folders')
  @HttpCode(201)
  @ApiOperation({ summary: 'Create a folder' })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 201, type: CreateFolderResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid bucket, path, or name' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'Bucket or parent path not found' })
  @ApiResponse({ status: 409, description: 'Folder already exists' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  createFolder(
    @Body() body: CreateFolderDto,
    @Req() req: HttpRequest,
  ): Promise<CreateFolderResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.createFolder(
      body.bucket,
      body.parentPath ?? '',
      body.name,
      at,
    );
  }

  @Post('download-archive')
  @HttpCode(200)
  @ApiProduces('application/zip')
  @ApiOperation({ summary: 'Download files and folders as a ZIP archive' })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Streamed ZIP archive',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({ status: 400, description: 'Invalid request body' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'File or folder not found' })
  @ApiResponse({
    status: 413,
    description: 'Too many items or archive too large',
  })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async downloadArchive(
    @Body() body: DownloadArchiveDto,
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    const { stream, headers, abortOnDisconnect } =
      await this.filesService.downloadArchive(body.items, at);

    for (const [key, value] of Object.entries(headers)) {
      setResponseHeader(res, key, value);
    }
    flushResponseHeaders(res);

    onResponseClose(res, () => {
      if (!isResponseEnded(res)) {
        abortOnDisconnect();
      }
    });

    /*
     * pipeResponseBody (a pipeline, not .pipe()) so a stream error also
     * destroys the response, matching the downloadFile route below instead
     * of leaving the client connection hanging on an archive-generation
     * failure.
     */
    await pipeResponseBody(res, stream);
  }

  @Post('delete')
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete files and folders' })
  @ApiBody({ type: DeleteFilesDto })
  @ApiResponse({ status: 200, type: DeleteFilesResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid request body' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async deleteFiles(
    @Body() body: DeleteFilesDto,
    @Req() req: HttpRequest,
  ): Promise<DeleteFilesResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.deleteFiles(body.items, at);
  }

  @Post('rename')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rename files and folders' })
  @ApiBody({ type: RenameFilesDto })
  @ApiResponse({ status: 200, type: RenameFilesResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid request body' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async renameFiles(
    @Body() body: RenameFilesDto,
    @Req() req: HttpRequest,
  ): Promise<RenameFilesResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.renameFiles(body.items, at);
  }

  @Post('copy')
  @HttpCode(200)
  @ApiOperation({ summary: 'Copy files and folders' })
  @ApiBody({ type: CopyFilesDto })
  @ApiResponse({ status: 200, type: CopyFilesResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid request body' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async copyFiles(
    @Body() body: CopyFilesDto,
    @Req() req: HttpRequest,
  ): Promise<CopyFilesResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.copyFiles(body.items, at);
  }

  @Post('move')
  @HttpCode(200)
  @ApiOperation({ summary: 'Move files and folders across folders' })
  @ApiBody({ type: MoveFilesDto })
  @ApiResponse({ status: 200, type: MoveFilesResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid request body' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async moveFiles(
    @Body() body: MoveFilesDto,
    @Req() req: HttpRequest,
  ): Promise<MoveFilesResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.moveFiles(body.items, at);
  }

  @Post('revoke-access')
  @HttpCode(200)
  @ApiOperation({ summary: 'Revoke all shared access to files and folders' })
  @ApiBody({ type: RevokeAccessDto })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: RevokeAccessResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid request body' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own one or more resources',
  })
  @ApiResponse({ status: 404, description: 'A resource does not exist' })
  @ApiResponse({ status: 429, description: 'DIAL Core rate limit exceeded' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async revokeAccess(
    @Body() body: RevokeAccessDto,
    @Req() req: HttpRequest,
  ): Promise<RevokeAccessResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.revokeAccess(body.items, at);
  }

  @Post('discard-shared')
  @HttpCode(200)
  @ApiOperation({ summary: 'Discard resources shared with the caller' })
  @ApiBody({ type: DiscardSharedDto })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 200, type: DiscardSharedResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid request body' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description: 'Resource is not shared with the caller',
  })
  @ApiResponse({ status: 404, description: 'A resource does not exist' })
  @ApiResponse({ status: 429, description: 'DIAL Core rate limit exceeded' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async discardShared(
    @Body() body: DiscardSharedDto,
    @Req() req: HttpRequest,
  ): Promise<DiscardSharedResponseDto> {
    const { at } = req.user as SessionUser;
    return this.filesService.discardShared(body.items, at);
  }

  @Get('html-preview-frame')
  @ApiOperation({
    summary:
      'Bootstrap document that renders in-memory HTML under the sandboxed preview CSP',
  })
  @ApiProduces('text/html')
  @ApiResponse({
    status: 200,
    description: 'Static HTML preview bootstrap document',
    schema: { type: 'string' },
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  getHtmlPreviewFrame(@Res() res: HttpResponse): void {
    /*
     * HTML with no file URL (inline attachment `data`) cannot be previewed
     * via `/download`. The preview iframe loads this document via `src=`
     * instead of using `srcdoc`, so the HTML it is then handed over
     * `postMessage` renders under this response's own sandboxed policy
     * rather than the SPA shell's enforced one.
     */
    const allowedIframeOrigins =
      this.configService.get('ALLOWED_IFRAME_ORIGINS', { infer: true }) ?? [];
    setResponseHeader(
      res,
      'Content-Security-Policy',
      createHtmlPreviewCspHeader(allowedIframeOrigins),
    );
    removeResponseHeader(res, 'Content-Security-Policy-Report-Only');
    setResponseHeader(res, 'Cache-Control', 'no-cache');
    setResponseHeader(res, 'Content-Type', 'text/html; charset=utf-8');
    sendResponseBody(res, HTML_PREVIEW_FRAME_DOCUMENT);
  }

  @Get('download')
  @ApiProduces('application/octet-stream')
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Binary file content',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({ status: 400, description: 'Invalid bucket or path' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: 'Forbidden' })
  @ApiResponse({ status: 404, description: 'File not found' })
  @ApiResponse({ status: 502, description: 'DIAL Core returned an error' })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core unreachable or timed out',
  })
  async downloadFile(
    @Query() query: DownloadFileDto,
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    const { stream, headers } = await this.filesService.downloadFile(
      query.bucket,
      query.path,
      at,
    );

    for (const [key, value] of Object.entries(headers)) {
      setResponseHeader(res, key, value);
    }

    /*
     * HTML previews render via `src=` against this route (not `srcdoc`), so
     * this response needs its own relaxed CSP instead of inheriting the SPA
     * shell's strict/enforced policy. The `sandbox` directive baked into
     * `createHtmlPreviewCspHeader` is what makes that safe on its own — it
     * forces the response to render at an opaque origin regardless of how
     * it's loaded (the preview iframe's own `sandbox` attribute is
     * additional defense-in-depth, not the primary control).
     */
    /*
     * DIAL Core forwards `Content-Disposition: attachment` verbatim even for
     * HTML files; `applyHtmlPreviewHeaders` rewrites it to `inline`.
     */
    if (isHtmlContentType(headers['content-type'])) {
      applyHtmlPreviewHeaders(
        res,
        this.configService.get('ALLOWED_IFRAME_ORIGINS', { infer: true }) ?? [],
      );
    }

    /*
     * An SVG or XHTML file is an active document: without its own `sandbox`
     * policy a script inside an uploaded one runs on the chat origin when the
     * link is opened.
     */
    if (isActiveXmlContentType(headers['content-type'])) {
      applyXmlSandboxHeaders(res);
    }

    await pipeResponseBody(res, stream);
  }
}
