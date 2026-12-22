import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, resolve, sep } from 'node:path';
import {
  BadRequestException,
  type CallHandler,
  createParamDecorator,
  type ExecutionContext,
  PayloadTooLargeException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import multer, { diskStorage, MulterError } from 'multer';
import { finalize, type Observable } from 'rxjs';
import type { UploadedDiskFile as UploadedDiskFilePart } from '../../uploaded-file';

export type UploadedDiskFile = UploadedDiskFilePart;

export interface DiskFileUploadOptions {
  /** Largest accepted `file` part, in bytes. */
  maxBytes: number;
  /** Message of the `413` returned when the part exceeds {@link maxBytes}. */
  tooLargeMessage: string;
}

const mapMulterError = (error: unknown, tooLargeMessage: string): unknown => {
  if (error instanceof MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return new PayloadTooLargeException(tooLargeMessage);
    }
    return new BadRequestException(error.message);
  }

  return error;
};

/**
 * multer's diskStorage generates `file.path` from a random filename under
 * `tmpdir()` — never from the original upload's name — but `basename()`
 * strips any directory component before the path is rejoined with the
 * trusted temp dir, so the deletion provably cannot escape it regardless.
 */
const removeUploadedFile = (file: { path?: string } | undefined): void => {
  if (file?.path == null) return;
  const resolvedTempDir = resolve(tmpdir());
  const fileName = basename(file.path);
  if (fileName.length === 0) return;
  const resolvedPath = resolve(resolvedTempDir, fileName);
  const isWithinTempDir =
    resolvedPath === resolvedTempDir ||
    resolvedPath.startsWith(`${resolvedTempDir}${sep}`);
  if (!isWithinTempDir) return;
  void rm(resolvedPath, { force: true }).catch(() => undefined);
};

const parseDiskUpload = (
  request: Request,
  response: Response,
  options: DiskFileUploadOptions,
): Promise<void> =>
  new Promise((promiseResolve, reject) => {
    multer({
      storage: diskStorage({ destination: tmpdir() }),
      limits: { fileSize: options.maxBytes, files: 1 },
    }).single('file')(request, response, (error: unknown) => {
      if (error != null) {
        reject(mapMulterError(error, options.tooLargeMessage));
        return;
      }
      promiseResolve();
    });
  });

/**
 * Stages the single multipart `file` part to a temporary file under
 * `tmpdir()` instead of holding it in memory, and deletes that file once the
 * request finishes — on success, on a handler error, and when multer rejects
 * the request.
 */
export const interceptDiskFileUpload = async (
  context: ExecutionContext,
  next: CallHandler,
  options: DiskFileUploadOptions,
): Promise<Observable<unknown>> => {
  const http = context.switchToHttp();
  const request = http.getRequest<Request>();
  const response = http.getResponse<Response>();

  try {
    await parseDiskUpload(request, response, options);
  } catch (err) {
    removeUploadedFile(request.file);
    throw err;
  }

  const staged = request.file;
  return next.handle().pipe(finalize(() => removeUploadedFile(staged)));
};

/** The staged disk part, or undefined when the request carries none. */
export const UploadedDiskFile = createParamDecorator(
  (
    _data: unknown,
    context: ExecutionContext,
  ): UploadedDiskFilePart | undefined => {
    const file = context.switchToHttp().getRequest<Request>().file;
    if (!file) return undefined;
    return {
      fieldName: file.fieldname,
      originalName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
      path: file.path,
    };
  },
);
