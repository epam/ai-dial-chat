import {
  HttpException,
  HttpStatus,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { HttpRequest } from '../../http';

const STREAMED_UPLOAD_CONTENT_TYPE = 'application/octet-stream';
const DECIMAL_INTEGER_PATTERN = /^\d+$/;

/**
 * Validates the headers of a raw-body upload before any body byte is read
 * and returns the declared size: `415` for a request type other than
 * `application/octet-stream` (any other type could be consumed by a body
 * parser), `411` without a decimal `Content-Length` (chunked bodies have no
 * size to forward to DIAL Core), `413` above `maxBytes`.
 */
export const readStreamedUploadSize = (
  req: HttpRequest,
  maxBytes: number,
): number => {
  const mediaType = (req.headers['content-type'] ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (mediaType !== STREAMED_UPLOAD_CONTENT_TYPE) {
    throw new UnsupportedMediaTypeException(
      `Content-Type must be ${STREAMED_UPLOAD_CONTENT_TYPE}`,
    );
  }

  const contentLength = req.headers['content-length'];
  if (
    req.headers['transfer-encoding'] != null ||
    contentLength == null ||
    !DECIMAL_INTEGER_PATTERN.test(contentLength)
  ) {
    throw new HttpException(
      'Content-Length is required',
      HttpStatus.LENGTH_REQUIRED,
    );
  }

  const size = Number(contentLength);
  if (size > maxBytes) {
    throw new PayloadTooLargeException('File too large');
  }
  return size;
};
