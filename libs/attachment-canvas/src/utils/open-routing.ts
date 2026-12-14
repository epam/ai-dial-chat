import type {
  CustomVisualizer,
  DisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import { parseMimeType } from '@epam/ai-dial-chat-shared';
import {
  EXTENSION_RESOLVERS,
  MIME_TYPE_RESOLVERS,
} from '../constants/open-routing';
import { AttachmentContentType } from '../types/attachment-canvas';
import { OpenResolverName } from '../types/open-resolver';
import { getOoxmlFileType } from './content';
import { findVisualizerForMime } from './visualizer';

/** Returns the type a file attachment opens as when it is known before the content loads — `Visualizer` for a custom visualizer, `Pdf` when it routes to the PDF resolver — otherwise `undefined`, following the same MIME-then-extension precedence as `useOpenAttachmentCanvas`. The canvas draws its loading skeleton in that shape. */
export const getLoadingContentType = (
  attachment: DisplayAttachment,
  customVisualizers: CustomVisualizer[],
): AttachmentContentType | undefined => {
  const contentType = parseMimeType(attachment.contentType).baseType;
  if (findVisualizerForMime(contentType, customVisualizers) != null) {
    return AttachmentContentType.Visualizer;
  }
  if (getOoxmlFileType('', contentType) != null) return undefined;

  const mimeTypeResolver = MIME_TYPE_RESOLVERS[contentType];
  if (mimeTypeResolver != null) {
    return mimeTypeResolver === OpenResolverName.Pdf
      ? AttachmentContentType.Pdf
      : undefined;
  }

  const fileName = attachment.name ?? '';
  if (getOoxmlFileType(fileName) != null) return undefined;
  const dotIdx = fileName.lastIndexOf('.');
  const ext = dotIdx !== -1 ? fileName.slice(dotIdx + 1).toLowerCase() : '';
  return EXTENSION_RESOLVERS[ext] === OpenResolverName.Pdf
    ? AttachmentContentType.Pdf
    : undefined;
};
