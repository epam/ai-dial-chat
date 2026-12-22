import { BadRequestException, type ExecutionContext } from '@nestjs/common';
import type { Request, Response } from 'express';
import multer, { memoryStorage, MulterError } from 'multer';

/** The domain errors the engine raises, so the edge needs no project knowledge. */
export interface ProjectContextUploadErrors {
  /** The combined size of the file parts passed `maxTotalBytes`. */
  totalTooLarge(maxTotalBytes: number): Error;
  /** One file part passed `maxFileBytes`. */
  fileTooLarge(maxFileBytes: number): Error;
  /** More than `maxFiles` file parts. */
  tooManyFiles(maxFiles: number): Error;
}

export interface ProjectContextUploadOptions {
  /** Multipart field the file parts are sent under. */
  fieldName: string;
  maxFileBytes: number;
  maxFiles: number;
  maxTotalBytes: number;
  /** Largest accepted text field, in bytes. */
  fieldSize: number;
  /** Most text fields in one request. */
  maxTextFields: number;
  errors: ProjectContextUploadErrors;
}

/** Stops retaining file parts once their combined size exceeds this request's budget. */
const createContextStorage = (
  maxTotalBytes: number,
  errors: ProjectContextUploadErrors,
): multer.StorageEngine => {
  const memory = memoryStorage();
  let totalBytes = 0;
  return {
    _removeFile: memory._removeFile.bind(memory),
    _handleFile(req, file, callback) {
      memory._handleFile(req, file, (error, info) => {
        if (error || !info) return callback(error, info);
        totalBytes += info.size ?? 0;
        if (totalBytes > maxTotalBytes) {
          return callback(errors.totalTooLarge(maxTotalBytes));
        }
        callback(null, info);
      });
    },
  };
};

const mapMulterError = (
  error: unknown,
  options: ProjectContextUploadOptions,
): unknown => {
  if (!(error instanceof MulterError)) return error;

  switch (error.code) {
    case 'LIMIT_FILE_SIZE':
      return options.errors.fileTooLarge(options.maxFileBytes);
    case 'LIMIT_FILE_COUNT':
      return options.errors.tooManyFiles(options.maxFiles);
    case 'LIMIT_UNEXPECTED_FILE':
      /* `array()` reports a part over its max count this way too. */
      return error.field === options.fieldName
        ? options.errors.tooManyFiles(options.maxFiles)
        : new BadRequestException('Unexpected file field');
    default:
      return new BadRequestException(error.message);
  }
};

/**
 * Parses project files in multipart order for @UploadedMemoryFiles().
 * The storage and its aggregate byte counter are created
 * per request, so budgets are independent across requests.
 */
export const parseProjectContextUpload = (
  request: Request,
  response: Response,
  options: ProjectContextUploadOptions,
): Promise<void> =>
  new Promise((resolve, reject) => {
    multer({
      storage: createContextStorage(options.maxTotalBytes, options.errors),
      limits: {
        fieldSize: options.fieldSize,
        fileSize: options.maxFileBytes,
        files: options.maxFiles,
        fields: options.maxTextFields,
      },
    }).array(options.fieldName, options.maxFiles)(
      request,
      response,
      (error: unknown) => {
        if (error != null) {
          reject(mapMulterError(error, options));
          return;
        }
        resolve();
      },
    );
  });

/**
 * {@link parseProjectContextUpload} for a Nest interceptor: reads the request
 * and response from the execution context, so a domain interceptor never
 * touches the Express objects.
 */
export const parseProjectContextUploadFromContext = (
  context: ExecutionContext,
  options: ProjectContextUploadOptions,
): Promise<void> => {
  const http = context.switchToHttp();
  return parseProjectContextUpload(
    http.getRequest<Request>(),
    http.getResponse<Response>(),
    options,
  );
};
