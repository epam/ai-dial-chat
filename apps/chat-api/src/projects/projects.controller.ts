import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Logger,
  Param,
  Post,
  Put,
  Req,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBody,
  ApiConsumes,
  ApiExtraModels,
  ApiHeader,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import { FeatureGuard } from '../app-config/feature-flags/feature.guard';
import { RequireFeature } from '../app-config/feature-flags/require-feature.decorator';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import {
  applyHtmlPreviewHeaders,
  getHtmlPreviewCspOptions,
  isHtmlContentType,
} from '../common/utils/html-preview-headers';
import { runUntilRequestClose } from '../common/utils/request-abort';
import {
  SSE_DRAIN_TIMEOUT_MS,
  SSE_KEEPALIVE_PAYLOAD,
  SseDrainResult,
} from '../common/utils/sse';
import {
  applyXmlSandboxHeaders,
  isActiveXmlContentType,
} from '../common/utils/svg-content-security-policy';
import type { EnvironmentVariables } from '../config/environment.config';
import { SSE_KEEPALIVE_INTERVAL_MS } from '../conversations/streaming/conversation-completions.responder';
import {
  createSseSink,
  isResponseEnded,
  onResponseClose,
  pipeResponseBody,
  setResponseHeader,
  type HttpRequest,
  type HttpResponse,
  type UploadedMemoryFile,
  UploadedMemoryFiles,
} from '../http';
import {
  SseSubscriptionKind,
  trackSseSubscription,
} from '../telemetry/runtime-metrics';
import { ProjectArtifactsListService } from './artifacts/projects-artifacts-list.service';
import { PROJECT_INSTRUCTIONS_MAX_LENGTH } from './constants/project-context.constants';
import {
  type ProjectDownload,
  ProjectsDownloadService,
} from './download/projects-download.service';
import { CreateProjectResponseDto } from './dto/create-project-response.dto';
import { CreateProjectDto } from './dto/create-project.dto';
import { ListProjectsResponseDto } from './dto/list-projects-response.dto';
import { ProjectArtifactListResponseDto } from './dto/project-artifact-list-response.dto';
import { ProjectCreateErrorDto } from './dto/project-create-error.dto';
import { ProjectDetailsDto } from './dto/project-details.dto';
import {
  PROJECT_ID_PARAM,
  ProjectArtifactParamDto,
  ProjectFileParamDto,
  ProjectIdParamDto,
} from './dto/project-id-param.dto';
import { ProjectWatchEventDto } from './dto/project-watch-event.dto';
import {
  UpdateProjectDto,
  UpdateProjectResponseDto,
} from './dto/update-project.dto';
import { WatchProjectsBodyDto } from './dto/watch-projects.dto';
import {
  ProjectContextUploadInterceptor,
  toUploadedContextFiles,
} from './project-context-upload.interceptor';
import { ProjectsService, requireProjectId } from './projects.service';
import { ProjectsUpdateService } from './update/projects-update.service';
import { ProjectsWatchService } from './watch/projects-watch.service';

/** Request header name of a conditional write's ETag, as Express lower-cases it. */
const IF_MATCH_HEADER = 'if-match';

/** Swagger metadata of the required `If-Match` header on conditional writes. */
const IF_MATCH_HEADER_DOC = {
  name: 'If-Match',
  required: true,
  description:
    'The single `contentVersion` of the project the caller read from `GET /api/v1/projects/:id` (not its `etag`, which every project conversation write changes). A stale value yields 409 project-changed; a missing one, `*` or a comma-separated list, 428.',
};

/** Swagger description of `403` on the owner-only delete. */
const OWNER_ONLY_FORBIDDEN =
  "The projectsEnabled feature is not enabled for this user, the project is not in the caller's own bucket, or DIAL Core denied access";

/** Swagger description of `403` on a save, which an editor may make without renaming. */
const SAVE_FORBIDDEN =
  'The projectsEnabled feature is not enabled for this user; the caller may not write to the project (`canEdit: false`); a caller other than the owner changed the name; or DIAL Core denied access';

@ApiTags('projects')
@Controller({ path: 'projects', version: '1' })
@UseGuards(FeatureGuard)
@RequireFeature(FeatureKey.ProjectsEnabled)
export class ProjectsController {
  private readonly logger = new Logger(ProjectsController.name);

  constructor(
    private readonly projectsService: ProjectsService,
    private readonly downloadService: ProjectsDownloadService,
    private readonly updateService: ProjectsUpdateService,
    private readonly watchService: ProjectsWatchService,
    private readonly artifactsListService: ProjectArtifactsListService,
    private readonly configService: ConfigService<EnvironmentVariables, true>,
  ) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'listProjects',
    summary: 'List projects',
    description:
      "Returns every DIAL project visible to the session user: the user's own bucket, " +
      'the public (organization) bucket, and projects shared with the user, merged and ' +
      'de-duplicated by id. The BFF follows DIAL Core paging itself, so the list is complete ' +
      'up to a per-source page cap. A failing source is omitted; the request fails only ' +
      'when both bucket listings fail.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the project list',
    type: ListProjectsResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The projectsEnabled feature is not enabled for this user, or DIAL Core denied access',
  })
  listProjects(@Req() req: HttpRequest): Promise<ListProjectsResponseDto> {
    const { at, bucket } = req.user as SessionUser;
    return this.projectsService.listProjects(bucket, at);
  }

  @Post('watch')
  @HttpCode(200)
  @ApiProduces('text/event-stream')
  @ApiExtraModels(ProjectWatchEventDto)
  @ApiOperation({
    operationId: 'watchProjects',
    summary: 'Follow changes to listed projects via SSE',
    description:
      'Opens one DIAL Core resource subscription for the given project ids and streams ' +
      'project-level changes as SSE: each `data:` line is a `ProjectWatchEventDto`. Events of ' +
      'files inside a project are dropped, and a `: keepalive` comment is sent every 15 seconds. ' +
      'The stream lasts until the client disconnects or DIAL Core ends it.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'SSE stream of `ProjectWatchEventDto` events',
    content: { 'text/event-stream': { schema: { type: 'string' } } },
  })
  @ApiResponse({
    status: 400,
    description:
      'The ids are missing, too many, duplicated or not project ids, or DIAL Core does not support project subscriptions',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The projectsEnabled feature is not enabled for this user, or DIAL Core denied READ on one of the projects',
  })
  async watchProjects(
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
    @Body() { ids }: WatchProjectsBodyDto,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    const finishSubscription = trackSseSubscription(
      SseSubscriptionKind.ProjectsWatch,
    );
    const sink = createSseSink(res);
    const abortController = new AbortController();
    const handleClose = () => abortController.abort();
    const offClose = sink.onClose(handleClose);

    let keepaliveTimer: ReturnType<typeof setInterval> | undefined;
    try {
      const events = await this.watchService.watchProjects(
        ids,
        at,
        abortController.signal,
      );
      if (abortController.signal.aborted) {
        await events.return(undefined);
        return;
      }

      sink.start();
      keepaliveTimer = setInterval(() => {
        sink.write(SSE_KEEPALIVE_PAYLOAD);
      }, SSE_KEEPALIVE_INTERVAL_MS);

      try {
        for await (const event of events) {
          const { needsDrain } = sink.write(
            `data: ${JSON.stringify(event)}\n\n`,
          );
          if (!needsDrain) continue;
          const outcome = await sink.waitForDrain(
            abortController.signal,
            SSE_DRAIN_TIMEOUT_MS,
          );
          if (outcome !== SseDrainResult.Drained) break;
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          this.logger.warn(
            `Project watch stream failed (${err instanceof Error ? err.name : 'unknown error'})`,
          );
        }
      } finally {
        /*
         * Leaving the loop early runs the generator's cleanup, which
         * cancels the DIAL Core subscription.
         */
        abortController.abort();
        sink.finish(false);
      }
    } finally {
      if (keepaliveTimer != null) clearInterval(keepaliveTimer);
      offClose();
      finishSubscription();
    }
  }

  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'getProject',
    summary: 'Get a project',
    description:
      "Returns one project's name, description, instructions, context files with their sizes, " +
      'and the ETag of the version they were read from. The BFF reads the project archive from ' +
      'DIAL Core, because project metadata carries no file sizes. `canEdit` is true for the owner ' +
      'and for a recipient the project is shared with with WRITE; `canManage` (rename, delete, share, ' +
      "publish) is true only for a project in the caller's own bucket.",
  })
  @ApiParam(PROJECT_ID_PARAM)
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Successfully retrieved the project',
    type: ProjectDetailsDto,
  })
  @ApiResponse({ status: 400, description: 'The project id is invalid' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The projectsEnabled feature is not enabled for this user, or DIAL Core denied access',
  })
  @ApiResponse({ status: 404, description: 'The project does not exist' })
  @ApiResponse({
    status: 413,
    description:
      'The project archive exceeds the read limit (project-too-large)',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error or an invalid archive',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  getProject(
    @Param() { id }: ProjectIdParamDto,
    @Req() req: HttpRequest,
  ): Promise<ProjectDetailsDto> {
    const { at, bucket } = req.user as SessionUser;
    return runUntilRequestClose(req, (signal) =>
      this.projectsService.getProject(id, bucket, at, signal),
    );
  }

  @Put(':id')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(ProjectContextUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', example: 'Q4 launch' },
        description: {
          type: 'string',
          example: 'Bundles the Q4 support tickets and survey results.',
        },
        instructions: {
          type: 'string',
          maxLength: PROJECT_INSTRUCTIONS_MAX_LENGTH,
          description:
            'Maximum length is set by projectInstructionsMaxLength (default 32000 Unicode code points).',
          example: '## Approach\nExplain your reasoning step by step.',
        },
        fileNames: { type: 'string', example: '["retro.pdf"]' },
        removedFileNames: { type: 'string', example: '["survey.xlsx"]' },
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiOperation({
    operationId: 'updateProject',
    summary: 'Save a project edit',
    description:
      'Saves the name, description, instructions and context of a project in one conditional DIAL Core write: ' +
      'the BFF rebuilds PROJECT.md, keeps every stored context file not listed in `removedFileNames`, adds the ' +
      '`files` parts, carries the stored conversations over, and writes the whole project conditioned on the ' +
      "fresh snapshot's ETag, retrying a concurrent conversation write while `If-Match` still names the " +
      '`contentVersion`. A different name then moves the project in its ' +
      "folder and keeps the caller's pin. The owner and a recipient the project is shared with with WRITE " +
      'may save; only the owner may rename. ' +
      'Every domain rejection carries a ProjectCreateErrorCode.',
  })
  @ApiParam(PROJECT_ID_PARAM)
  @ApiHeader(IF_MATCH_HEADER_DOC)
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'The project was saved, and moved when renamed',
    type: UpdateProjectResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid id, name, file names, file type or file count, or unknown-file / duplicate-file-name',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: SAVE_FORBIDDEN })
  @ApiResponse({ status: 404, description: 'The project does not exist' })
  @ApiResponse({
    status: 409,
    description:
      'The project changed since it was read, or a rename could not complete after the content was saved under the old name (project-changed); or the new name is taken (name-taken)',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({
    status: 413,
    description:
      'A file or the context in total is too large (file-too-large, capacity-exceeded), or the project or its stored PROJECT.md exceeds the read limit (project-too-large)',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({
    status: 428,
    description:
      'If-Match is missing, `*` or a list of tags (if-match-required)',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  updateProject(
    @Param() { id }: ProjectIdParamDto,
    @UploadedMemoryFiles() files: UploadedMemoryFile[] | undefined,
    @Body() body: UpdateProjectDto,
    @Req() req: HttpRequest,
  ): Promise<UpdateProjectResponseDto> {
    const { at, bucket } = req.user as SessionUser;
    const ifMatch = req.headers[IF_MATCH_HEADER];
    return runUntilRequestClose(req, (signal) =>
      this.updateService.updateProject(
        requireProjectId(id),
        body,
        toUploadedContextFiles(files),
        ifMatch,
        bucket,
        at,
        signal,
      ),
    );
  }

  @Delete(':id')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'deleteProject',
    summary: 'Delete a project',
    description:
      'Deletes the project, its conversations included, only if its content is still the `contentVersion` named ' +
      "by `If-Match`, then removes it from the caller's pins. Only a project in the caller's own bucket can be deleted.",
  })
  @ApiParam(PROJECT_ID_PARAM)
  @ApiHeader(IF_MATCH_HEADER_DOC)
  @ApiDialCoreErrors()
  @ApiResponse({ status: 204, description: 'The project was deleted' })
  @ApiResponse({ status: 400, description: 'The project id is invalid' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({ status: 403, description: OWNER_ONLY_FORBIDDEN })
  @ApiResponse({ status: 404, description: 'The project does not exist' })
  @ApiResponse({
    status: 409,
    description: 'The project changed since it was read (project-changed)',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({
    status: 428,
    description:
      'If-Match is missing, `*` or a list of tags (if-match-required)',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  deleteProject(
    @Param() { id }: ProjectIdParamDto,
    @Req() req: HttpRequest,
  ): Promise<void> {
    const { at, bucket } = req.user as SessionUser;
    const ifMatch = req.headers[IF_MATCH_HEADER];
    return this.projectsService.deleteProject(id, ifMatch, bucket, at);
  }

  @Get(':id/archive')
  @ApiProduces('application/zip')
  @ApiOperation({
    operationId: 'downloadProject',
    summary: 'Download a project as a ZIP archive',
    description:
      "Streams DIAL Core's archive of the whole project (`PROJECT.md` and `context/`) as an attachment.",
  })
  @ApiParam(PROJECT_ID_PARAM)
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Streamed application/zip archive',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({ status: 400, description: 'The project id is invalid' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The projectsEnabled feature is not enabled for this user, or DIAL Core denied access',
  })
  @ApiResponse({ status: 404, description: 'The project does not exist' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async downloadProject(
    @Param() { id }: ProjectIdParamDto,
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const { at, bucket } = req.user as SessionUser;
    await this.streamDownload(res, () =>
      this.downloadService.downloadProject(requireProjectId(id), at, bucket),
    );
  }

  @Get(':id/files/:fileName')
  @ApiProduces('application/octet-stream')
  @ApiOperation({
    operationId: 'downloadProjectFile',
    summary: 'Download one context file of a project',
    description:
      'Streams one file directly under the project `context/` folder as an attachment with `X-Content-Type-Options: nosniff`. A `text/html` file is served `inline` with the sandboxed HTML-preview `Content-Security-Policy` instead, so the attachment preview can render it at an opaque origin.',
  })
  @ApiParam(PROJECT_ID_PARAM)
  @ApiParam({
    name: 'fileName',
    description: 'Name of a file directly under the project `context/` folder.',
    example: 'tickets.csv',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Streamed file content',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({
    status: 400,
    description: 'The project id or the file name is invalid',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The projectsEnabled feature is not enabled for this user, or DIAL Core denied access',
  })
  @ApiResponse({
    status: 404,
    description: 'The project or the file does not exist',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async downloadProjectFile(
    @Param() { id, fileName }: ProjectFileParamDto,
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const { at, bucket } = req.user as SessionUser;
    await this.streamDownload(res, () =>
      this.downloadService.downloadContextFile(
        requireProjectId(id),
        fileName,
        at,
        bucket,
      ),
    );
  }

  @Get(':id/artifacts')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    operationId: 'listProjectArtifacts',
    summary: "List a project's outputs",
    description:
      "Lists visible files at every depth under the project `artifacts/` folder, where the agents of the project's chats save their outputs, newest first. Files containing a dot-prefixed path segment are excluded. Each name is the file basename; path retains the full artifact-relative location, such as `run-1/report.pdf`, for identity and downloads. Any reader of the project may call it.",
  })
  @ApiParam(PROJECT_ID_PARAM)
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description:
      'The visible outputs; an absent artifacts folder or a folder with only hidden files lists none',
    type: ProjectArtifactListResponseDto,
  })
  @ApiResponse({ status: 400, description: 'The project id is invalid' })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The projectsEnabled feature is not enabled for this user, or DIAL Core denied access',
  })
  @ApiResponse({ status: 404, description: 'The project does not exist' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  listProjectArtifacts(
    @Param() { id }: ProjectIdParamDto,
    @Req() req: HttpRequest,
  ): Promise<ProjectArtifactListResponseDto> {
    const { at, bucket } = req.user as SessionUser;
    return this.artifactsListService.listArtifacts(
      requireProjectId(id),
      at,
      bucket,
    );
  }

  @Get(':id/artifacts/:fileName')
  @ApiProduces('application/octet-stream')
  @ApiOperation({
    operationId: 'downloadProjectArtifact',
    summary: 'Download one output of a project',
    description:
      'Streams one file under the project `artifacts/` folder, a direct child or a nested path, as an attachment named after its last path segment, with `X-Content-Type-Options: nosniff`. A `text/html` output is served `inline` with the sandboxed HTML-preview `Content-Security-Policy` instead, so the attachment preview can render it at an opaque origin. Any reader of the project may call it.',
  })
  @ApiParam(PROJECT_ID_PARAM)
  @ApiParam({
    name: 'fileName',
    description:
      'Path relative to the project `artifacts/` folder, URL-encoded into one path segment.',
    example: 'run-1%2Fdata.csv',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Streamed file content',
    schema: { type: 'string', format: 'binary' },
  })
  @ApiResponse({
    status: 400,
    description: 'The project id or the file name is invalid',
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The projectsEnabled feature is not enabled for this user, or DIAL Core denied access',
  })
  @ApiResponse({
    status: 404,
    description: 'The project or the file does not exist',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async downloadProjectArtifact(
    @Param() { id, fileName }: ProjectArtifactParamDto,
    @Req() req: HttpRequest,
    @Res() res: HttpResponse,
  ): Promise<void> {
    const { at, bucket } = req.user as SessionUser;
    await this.streamDownload(res, () =>
      this.downloadService.downloadArtifact(
        requireProjectId(id),
        fileName,
        at,
        bucket,
      ),
    );
  }

  /*
   * Pipes a Core download to the client, as `SkillsController.downloadSkill`
   * does. The 'close' listener is registered before the await so a
   * disconnect while Core is still answering is not missed.
   */
  private async streamDownload(
    res: HttpResponse,
    start: () => Promise<ProjectDownload>,
  ): Promise<void> {
    let clientDisconnected = false;
    onResponseClose(res, () => {
      clientDisconnected = true;
    });

    const { stream, headers, abortOnDisconnect } = await start();
    if (clientDisconnected) {
      abortOnDisconnect();
      return;
    }

    for (const [key, value] of Object.entries(headers)) {
      setResponseHeader(res, key, value);
    }
    /*
     * An HTML context file or output renders in the attachment-preview
     * iframe, sandboxed by its own CSP, rather than downloading.
     */
    if (isHtmlContentType(headers['content-type'])) {
      applyHtmlPreviewHeaders(
        res,
        this.configService.get('ALLOWED_IFRAME_ORIGINS', { infer: true }) ?? [],
        getHtmlPreviewCspOptions(this.configService),
      );
    }
    if (isActiveXmlContentType(headers['content-type'])) {
      applyXmlSandboxHeaders(res);
    }
    onResponseClose(res, () => {
      if (!isResponseEnded(res)) abortOnDisconnect();
    });

    await pipeResponseBody(res, stream);
  }

  @Post()
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(ProjectContextUploadInterceptor)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['name'],
      properties: {
        name: { type: 'string', example: 'Q4 launch' },
        description: {
          type: 'string',
          example: 'Bundles the Q4 support tickets and survey results.',
        },
        instructions: {
          type: 'string',
          maxLength: PROJECT_INSTRUCTIONS_MAX_LENGTH,
          description:
            'Maximum length is set by projectInstructionsMaxLength (default 32000 Unicode code points).',
          example: '## Approach\nExplain your reasoning step by step.',
        },
        fileNames: {
          type: 'string',
          example: '["tickets.csv","survey.xlsx"]',
        },
        files: {
          type: 'array',
          items: { type: 'string', format: 'binary' },
        },
      },
    },
  })
  @ApiOperation({
    operationId: 'createProject',
    summary: 'Create a project',
    description:
      "Creates a project at the root of the session user's bucket in one atomic, create-only DIAL Core call. " +
      'The BFF writes PROJECT.md (YAML frontmatter with name and description, instructions as the body) and ' +
      'each context file under context/. Name, file names, types, per-file size, total size and file count are ' +
      'validated first; every domain rejection carries a ProjectCreateErrorCode.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 201,
    description: 'The project was created',
    type: CreateProjectResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Invalid name, file names, file type or file count, or an invalid or unknown field',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({ status: 401, description: 'Not authenticated' })
  @ApiResponse({
    status: 403,
    description:
      'The projectsEnabled feature is not enabled for this user, or DIAL Core denied access',
  })
  @ApiResponse({
    status: 409,
    description: 'A project with this name already exists (code name-taken)',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({
    status: 413,
    description:
      'A context file or the context files in total are too large (file-too-large, capacity-exceeded)',
    type: ProjectCreateErrorDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  createProject(
    @UploadedMemoryFiles() files: UploadedMemoryFile[] | undefined,
    @Body() body: CreateProjectDto,
    @Req() req: HttpRequest,
  ): Promise<CreateProjectResponseDto> {
    const { at, bucket } = req.user as SessionUser;
    return runUntilRequestClose(req, (signal) =>
      this.projectsService.createProject(
        bucket,
        body,
        toUploadedContextFiles(files),
        at,
        signal,
      ),
    );
  }
}
