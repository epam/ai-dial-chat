import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Observable } from 'rxjs';
import type { EnvironmentVariables } from '../../config/environment.config';
import { interceptDiskFileUpload } from '../../http';

const DEFAULT_SKILL_ARCHIVE_UPLOAD_MAX_BYTES = 20_971_520;

/**
 * Disk-stages the ZIP uploaded to `POST /api/v1/skills/import` (`openspec/changes/archive/2026-08-20-add-skill-archive-import/design.md`
 * D7, `add-skill-archive-import`), modeled on
 * `apps/chat-api/src/files/archive-upload.interceptor.ts` but scoped to this
 * one route only — the Skills domain's other multipart config (`SkillsModule`)
 * stays in memory for the discrete-multipart create/update endpoints, which is
 * sized for individual file parts, not a compressed archive.
 */
@Injectable()
export class SkillArchiveUploadInterceptor implements NestInterceptor {
  constructor(
    private readonly configService: ConfigService<EnvironmentVariables>,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    return interceptDiskFileUpload(context, next, {
      maxBytes:
        this.configService.get<number>('SKILL_ARCHIVE_UPLOAD_MAX_BYTES') ??
        DEFAULT_SKILL_ARCHIVE_UPLOAD_MAX_BYTES,
      tooLargeMessage: 'Archive payload too large',
    });
  }
}
