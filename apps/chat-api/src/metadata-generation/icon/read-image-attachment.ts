import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import { isDialResourceId } from '../../common/validators/dial-resource-id.validator';
import { DialClientService } from '../../dial/dial-client.service';
import { encodeDialFilePath } from '../../files/dial-resource-path.util';

export const ICON_IMAGE_MAX_BYTES = 1024 * 1024;

const MAX_ATTACHMENTS_READ = 3;

export enum IconImageType {
  Png = 'png',
  Jpeg = 'jpg',
}

export interface IconImage {
  bytes: Uint8Array;
  type: IconImageType;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SIGNATURE = [0xff, 0xd8, 0xff];
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * Names the image type whose signature the bytes start with. The declared
 * content type of an attachment is never trusted.
 * @param bytes - candidate image bytes
 */
const detectImageType = (bytes: Uint8Array): IconImageType | undefined => {
  const startsWith = (signature: number[]) =>
    bytes.length >= signature.length &&
    signature.every((byte, index) => bytes[index] === byte);
  if (startsWith(PNG_SIGNATURE)) return IconImageType.Png;
  if (startsWith(JPEG_SIGNATURE)) return IconImageType.Jpeg;
  return undefined;
};

/**
 * Parses a DIAL file reference of the exact form `files/<bucket>/<path>`,
 * with percent-encoded segments as DIAL Core returns them. The shape is
 * checked by the shared {@link isDialResourceId}; on top of it a segment may
 * not hide a `/` in its encoding, so the parsed path has the same segments as
 * the reference. Absolute URLs and anything else are not read.
 * @param url - attachment `url` from the model reply
 * @returns plain (decoded) bucket and path, or `undefined`
 */
export const parseFileReference = (
  url: string,
): { bucket: string; path: string } | undefined => {
  if (!url.startsWith('files/') || !isDialResourceId(url)) return undefined;
  const [, bucket, ...segments] = url.split('/').map(safeDecodeURIComponent);
  if (!bucket || segments.length === 0) return undefined;
  if ([bucket, ...segments].some((segment) => segment.includes('/')))
    return undefined;
  return { bucket, path: segments.join('/') };
};

/**
 * Reads a response stream up to the icon size cap.
 * @param stream - response body
 * @returns the bytes, or `undefined` when the body is larger than the cap
 */
const readCapped = async (
  stream: ReadableStream<Uint8Array>,
): Promise<Uint8Array | undefined> => {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > ICON_IMAGE_MAX_BYTES) {
        await reader.cancel();
        return undefined;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks);
};

/**
 * Downloads a DIAL file with the caller's token. Any failure is "nothing
 * usable", so the caller moves on to the next attachment or the SVG text.
 * @param dialClient - shared DIAL Core client
 * @param reference - parsed `files/<bucket>/<path>` reference
 * @param token - caller's bearer token
 * @param signal - cancels the download
 */
const downloadReference = async (
  dialClient: DialClientService,
  reference: { bucket: string; path: string },
  token: string,
  signal: AbortSignal,
): Promise<Uint8Array | undefined> => {
  try {
    const { error, response } = (await dialClient.client.downloadFile(
      reference.bucket,
      encodeDialFilePath(reference.path),
      {
        headers: getBearerAuthHeaders(token),
        parseAs: 'stream',
        signal,
      },
    )) as { error?: unknown; response: Response };
    if (error != null || !response.ok || !response.body) return undefined;
    return await readCapped(response.body);
  } catch {
    return undefined;
  }
};

/**
 * Decodes inline base64 attachment data within the size cap.
 * @param data - attachment `data`
 */
const decodeInline = (data: string): Uint8Array | undefined => {
  const compact = data.replace(/\s+/g, '');
  if ((compact.length * 3) / 4 > ICON_IMAGE_MAX_BYTES + 3) return undefined;
  if (!BASE64.test(compact)) return undefined;
  const bytes = Buffer.from(compact, 'base64');
  return bytes.length > ICON_IMAGE_MAX_BYTES ? undefined : bytes;
};

/**
 * Picks the first PNG or JPEG attachment of an image model's reply, given as
 * inline base64 data or as a DIAL file reference read with the caller's
 * credentials. This is the one place `custom_content` is read, so its shape is
 * checked at runtime. An absolute URL is never fetched, a file reference must
 * be `files/<bucket>/<path>` without `.` or `..` segments, and only bytes that
 * carry a PNG or JPEG signature and fit in 1 MB are accepted.
 * @param message - first choice message of the model reply
 * @param dialClient - shared DIAL Core client for file references
 * @param token - caller's bearer token
 * @param signal - cancels downloads
 * @returns the image, or `undefined` when nothing usable came back
 */
export const readImageAttachment = async (
  message: unknown,
  dialClient: DialClientService,
  token: string,
  signal: AbortSignal,
): Promise<IconImage | undefined> => {
  const customContent =
    typeof message === 'object' && message !== null
      ? (message as { custom_content?: unknown }).custom_content
      : undefined;
  const attachments =
    typeof customContent === 'object' && customContent !== null
      ? (customContent as { attachments?: unknown }).attachments
      : undefined;
  if (!Array.isArray(attachments)) return undefined;

  for (const attachment of attachments.slice(0, MAX_ATTACHMENTS_READ)) {
    if (typeof attachment !== 'object' || attachment === null) continue;
    const { data, url } = attachment as { data?: unknown; url?: unknown };
    let bytes: Uint8Array | undefined;
    if (typeof data === 'string' && url === undefined) {
      bytes = decodeInline(data);
    } else if (typeof url === 'string' && data === undefined) {
      const reference = parseFileReference(url);
      if (reference)
        bytes = await downloadReference(dialClient, reference, token, signal);
    }
    const type = bytes && detectImageType(bytes);
    if (bytes && type) return { bytes, type };
  }
  return undefined;
};
