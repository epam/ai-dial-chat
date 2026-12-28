import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Observable } from 'rxjs';
import type { EnvironmentVariables } from '../config/environment.config';
import { interceptDiskFileUpload } from '../http';

const DEFAULT_MAX_UPLOAD_BYTES = 536_870_912;

/**
 * Stages the single multipart `file` part to a temporary file under
 * `tmpdir()` instead of holding it in memory, and deletes that file once the
 * request finishes — on success, on a handler error, and when the parser
 * rejects the request. Subclasses name the size limit and its 413 message;
 * the parsing itself lives in the HTTP edge (`http/`).
 */
@Injectable()
export abstract class DiskFileUploadInterceptor implements NestInterceptor {
  /** Environment variable holding the maximum `file` part size in bytes. */
  protected abstract readonly maxBytesKey: keyof EnvironmentVariables;
  /** Message of the `413` returned when the part exceeds that size. */
  protected abstract readonly tooLargeMessage: string;

  constructor(
    private readonly configService: ConfigService<EnvironmentVariables>,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    return interceptDiskFileUpload(context, next, {
      maxBytes:
        this.configService.get<number>(this.maxBytesKey) ??
        DEFAULT_MAX_UPLOAD_BYTES,
      tooLargeMessage: this.tooLargeMessage,
    });
  }
}
