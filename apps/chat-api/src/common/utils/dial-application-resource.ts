import { BadRequestException } from '@nestjs/common';
import { BUCKET_URL_SEGMENT_PATTERN } from '../validators/bucket-name.pattern';
import { encodeDialResourcePath } from './encode-dial-path';

export const APPLICATION_RESOURCE_PREFIX = 'applications/';

export interface DialApplicationResource {
  bucket: string;
  path: string;
}

/**
 * Splits a full DIAL application resource id (`applications/{bucket}/{path}`)
 * into the `bucket`/`path` pair the Core SDK's application operations take.
 * Returns `undefined` for a bare deployment name, which is not a resource id.
 * Only `path` is percent-encoded; the Core SDK interpolates `bucket` into the
 * URL as it stands, so a bucket with a raw `?`, `#`, space or malformed `%`
 * is refused instead of being allowed to rewrite the request.
 * @param applicationName - bare name or full `applications/{bucket}/{path}` id
 * @throws {BadRequestException} When the bucket segment is not a bucket name
 */
export const parseDialApplicationResource = (
  applicationName: string,
): DialApplicationResource | undefined => {
  if (!applicationName.startsWith(APPLICATION_RESOURCE_PREFIX)) {
    return undefined;
  }

  const resource = applicationName.slice(APPLICATION_RESOURCE_PREFIX.length);
  const [bucket, ...pathSegments] = resource.split('/');
  const path = pathSegments.join('/');
  if (!bucket || !path) {
    return undefined;
  }
  if (!BUCKET_URL_SEGMENT_PATTERN.test(bucket)) {
    throw new BadRequestException('Application id has an invalid bucket');
  }

  return { bucket, path: encodeDialResourcePath(path) };
};
