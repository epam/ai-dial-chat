import { BadGatewayException } from '@nestjs/common';
import { BucketService } from '../../auth/bucket/bucket.service';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { generateUUID } from '../../common/utils/generate-uuid';
import { DialClientService } from '../../dial/dial-client.service';
import { toUploadBody } from '../../dial/upload-body';
import { buildDialFileUrl } from '../../files/dial-resource-path.util';

const ICON_FOLDER = 'uploads/generated-icons';

export enum IconFileType {
  Svg = 'svg',
  Png = 'png',
  Jpeg = 'jpg',
}

const CONTENT_TYPES: Record<IconFileType, string> = {
  [IconFileType.Svg]: 'image/svg+xml',
  [IconFileType.Png]: 'image/png',
  [IconFileType.Jpeg]: 'image/jpeg',
};

/**
 * Writes a generated icon with the caller's credentials as a new file in the
 * caller's own bucket, in a per-generation folder so a stored icon is never
 * overwritten and its URL never serves different bytes. The bucket is the
 * session's, or the one DIAL Core reports when the session holds none yet.
 * Any failure to resolve the bucket or write the file answers 502, and no
 * reference is returned.
 * @param dialClient - shared DIAL Core client
 * @param buckets - bucket lookup for sessions without a resolved bucket
 * @param params - caller token, session bucket, the icon bytes with type, and
 *   the signal that abandons the write on deadline or client disconnect
 * @returns the `files/<bucket>/<path>` reference an entity icon field stores
 */
export const writeIcon = async (
  dialClient: DialClientService,
  buckets: BucketService,
  params: {
    token: string;
    sessionBucket: string | undefined;
    bytes: Uint8Array | string;
    type: IconFileType;
    signal: AbortSignal;
  },
): Promise<string> => {
  const { token, sessionBucket, bytes, type, signal } = params;
  let bucket = sessionBucket;
  if (!bucket) {
    try {
      bucket = (await buckets.getUserBucket(token)).bucket;
    } catch {
      throw new BadGatewayException('Icon storage is unavailable');
    }
  }
  if (!bucket) throw new BadGatewayException('Icon storage is unavailable');

  const path = `${ICON_FOLDER}/${generateUUID()}/icon.${type}`;
  const body = new FormData();
  body.append(
    'file',
    new Blob([typeof bytes === 'string' ? bytes : Buffer.from(bytes)], {
      type: CONTENT_TYPES[type],
    }),
    path,
  );
  try {
    const { error, response } = (await dialClient.client.uploadFile(
      bucket,
      path,
      {
        headers: getBearerAuthHeaders(token),
        body: toUploadBody(body),
        signal,
      },
    )) as { error?: unknown; response: Response };
    if (error != null || !response.ok)
      throw new BadGatewayException('Icon could not be stored');
  } catch (error) {
    if (error instanceof BadGatewayException) throw error;
    throw new BadGatewayException('Icon could not be stored');
  }
  return buildDialFileUrl(bucket, path);
};
