import {
  isDialFileId,
  isDialProjectFileId,
  resolveExternalSourceContentType,
} from '@epam/ai-dial-chat-hooks/file-manager';
import type { AttachmentCanvasUrlResolvers } from '@epam/ai-dial-chat-hooks/file-manager-canvas';
import {
  AttachmentType,
  classifyMarkdownImageUrl,
  type DisplayAttachment,
  MarkdownImageUrlVerdict,
  type AttachmentDisplayResolvers,
  type MarkdownImagePolicy,
  type MessageAttachment,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_HTML_PREVIEW_FRAME_URL,
  resolveAbsoluteDialUrl,
  resolveAttachmentDownloadUrl,
  resolveDialFileMetadataUrl,
  resolveDialUrl,
} from './dial-file';

const stripFragmentAndQuery = (value: string): string => value.split(/[?#]/)[0];

/**
 * Returns the URL an image attachment may be loaded from, or `null` when the
 * policy refuses it or it cannot be resolved. A supported DIAL file or project
 * file keeps its root-relative BFF path once that path passes the policy; any
 * other value must be an absolute or protocol-relative URL the policy accepts
 * and is returned in its browser-normalized form.
 */
export const resolveAllowedImageUrl = (
  url: string | undefined,
  isImageAllowed: MarkdownImagePolicy['isImageAllowed'],
): string | null => {
  if (!url) return null;

  const isDialId = isDialFileId(url) || isDialProjectFileId(url);
  /* A trailing slash names a folder, which has no image to show. */
  if (isDialId && stripFragmentAndQuery(url).endsWith('/')) return null;
  const candidate = isDialId ? resolveAttachmentDownloadUrl(url) : url;
  if (candidate == null) return null;

  const verdict = classifyMarkdownImageUrl(candidate, isImageAllowed);
  if (verdict !== MarkdownImageUrlVerdict.Allowed) return null;

  if (isDialId) return candidate;
  return new URL(candidate, window.location.href).href;
};

/**
 * Builds the app resolvers wired into the shared mapper: images preview only
 * when the policy allows them, and are refused with an explicit `null`
 * otherwise; audio plays back through the DIAL file or project file download URL.
 */
export const createAttachmentDisplayResolvers = (
  isImageAllowed: MarkdownImagePolicy['isImageAllowed'],
): Omit<AttachmentDisplayResolvers, 'resolvePreviewUrl'> & {
  resolvePreviewUrl: (dto: MessageAttachment) => string | null;
} => ({
  resolvePreviewUrl: (dto) => resolveAllowedImageUrl(dto.url, isImageAllowed),
  resolvePlayUrl: (dto) => dto.url && resolveAttachmentDownloadUrl(dto.url),
});

/** App-owned DIAL-file URL resolution injected into the shared attachment-canvas content resolvers. */
export const attachmentCanvasUrlResolvers: AttachmentCanvasUrlResolvers = {
  resolveDialFileDownloadUrl: resolveAttachmentDownloadUrl,
  resolveDialUrl,
  resolveDialFileMetadataUrl,
  htmlSrcdocHostUrl: DIAL_HTML_PREVIEW_FRAME_URL,
};

/**
 * Whether an image URL a Canvas is about to show may load: a `blob:` or
 * `data:` URL is local provenance (a picked file or inline bytes), anything
 * else must pass the image policy.
 */
export const isCanvasImageUrlAllowed = (
  url: string,
  isImageAllowed: MarkdownImagePolicy['isImageAllowed'],
): boolean =>
  url.startsWith('blob:') ||
  url.startsWith('data:image/') ||
  resolveAllowedImageUrl(url, isImageAllowed) != null;

/** Check the actual image candidate before previewing a citation or a saved frame. */
export const isBlockedImageSource = (
  { type, url }: { type?: string; url: string },
  isImageAllowed: MarkdownImagePolicy['isImageAllowed'],
): boolean =>
  resolveExternalSourceContentType(type ?? '', url).startsWith('image/') &&
  resolveAllowedImageUrl(url, isImageAllowed) == null;

/**
 * Absolute URL handed to a separate visualizer frame, or `undefined` to keep
 * the attachment out of the payload. Check the final URL even for images shown as links.
 */
export const resolveGroupedVisualizerUrl = (
  attachment: DisplayAttachment,
  isImageAllowed: MarkdownImagePolicy['isImageAllowed'],
): string | undefined => {
  const url = resolveAbsoluteDialUrl(attachment);
  if (url == null) return undefined;

  const isImage =
    attachment.type === AttachmentType.Image ||
    resolveExternalSourceContentType(attachment.contentType, url).startsWith(
      'image/',
    );
  if (isImage && resolveAllowedImageUrl(url, isImageAllowed) == null) {
    return undefined;
  }
  return url;
};
