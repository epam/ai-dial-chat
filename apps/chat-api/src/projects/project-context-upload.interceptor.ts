import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Observable } from 'rxjs';
import { DIAL_ENTITY_NAME_MAX_BYTES } from '../common/validators/dial-entity-name.validator';
import type { EnvironmentVariables } from '../config/environment.config';
import {
  parseProjectContextUploadFromContext,
  type UploadedMemoryFile,
} from '../http';
import {
  DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
  DEFAULT_PROJECT_CONTEXT_MAX_FILES,
  DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
} from './constants/project-context.constants';
import type { UploadedContextFile } from './create/projects-create.service';
import { ProjectCreateErrorCode } from './types/project-create-error-code.enum';
import {
  projectBadRequest,
  projectPayloadTooLarge,
} from './utils/project-create-error.util';

/** Multipart field the context file parts are sent under. */
export const PROJECT_CONTEXT_FILES_FIELD = 'files';

/*
 * `name`, `description`, `instructions`, `fileNames`, with headroom for the
 * ValidationPipe to name an unknown field instead of the parser cutting it off.
 */
const MAX_TEXT_FIELDS = 16;
const DEFAULT_FIELD_MAX_BYTES = 1024 * 1024;

/**
 * Parses the multipart body of `POST /api/v1/projects` into memory, scoped
 * to that one route. The parser (in `http/`) aborts mid-stream at the
 * per-file and count limits; this interceptor supplies the limits and turns
 * those aborts into the same typed `file-too-large` / `too-many-files`
 * errors `ProjectsCreateService` throws, so a client sees one contract
 * whichever layer rejects. The service re-checks every limit against the
 * received bytes.
 */
@Injectable()
export class ProjectContextUploadInterceptor implements NestInterceptor {
  constructor(
    private readonly configService: ConfigService<EnvironmentVariables>,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const maxFileBytes =
      this.configService.get<number>('PROJECT_CONTEXT_FILE_MAX_BYTES') ??
      DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES;
    const maxFiles =
      this.configService.get<number>('PROJECT_CONTEXT_MAX_FILES') ??
      DEFAULT_PROJECT_CONTEXT_MAX_FILES;
    const maxTotalBytes =
      this.configService.get<number>('PROJECT_CONTEXT_TOTAL_MAX_BYTES') ??
      DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES;

    await parseProjectContextUploadFromContext(context, {
      fieldName: PROJECT_CONTEXT_FILES_FIELD,
      maxFileBytes,
      maxFiles,
      maxTotalBytes,
      /* Compact JSON: valid names need no escaping, plus quotes, commas and brackets. */
      fieldSize: Math.max(
        DEFAULT_FIELD_MAX_BYTES,
        1 + maxFiles * (DIAL_ENTITY_NAME_MAX_BYTES + 3),
      ),
      maxTextFields: MAX_TEXT_FIELDS,
      errors: {
        totalTooLarge: (limit) =>
          projectPayloadTooLarge(
            ProjectCreateErrorCode.CapacityExceeded,
            `Context files exceed the limit of ${limit} bytes`,
          ),
        fileTooLarge: (limit) =>
          projectPayloadTooLarge(
            ProjectCreateErrorCode.FileTooLarge,
            `A context file exceeds the per-file limit of ${limit} bytes`,
          ),
        tooManyFiles: (limit) =>
          projectBadRequest(
            ProjectCreateErrorCode.TooManyFiles,
            `A project may have at most ${limit} context files`,
          ),
      },
    });
    return next.handle();
  }
}

/** Maps the ordered memory parts the HTTP edge parsed onto the context files the services take. */
export const toUploadedContextFiles = (
  files: UploadedMemoryFile[] | undefined,
): UploadedContextFile[] => (files ?? []).map(({ buffer }) => ({ buffer }));
