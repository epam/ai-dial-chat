import {
  AttachmentCanvasContainer,
  AttachmentContentType,
  useAttachmentCanvas,
  type AttachmentCanvasContainerProps,
} from '@epam/ai-dial-attachment-canvas';
import { useMarkdownImagePolicy } from '@epam/ai-dial-chat-shared';
import { memo, useEffect, type FC } from 'react';
import { useMcpAppHostAdapter } from '../../hooks/attachment/useMcpAppHostAdapter';
import {
  isBlockedImageSource,
  isCanvasImageUrlAllowed,
} from '../../utils/attachment-display-resolvers';

type Props = Omit<AttachmentCanvasContainerProps, 'mcpAppHostContext'>;

/** Attachment canvas container that feeds an open MCP App the live host context, so theme and locale changes reach it, and closes an image whose origin the policy no longer allows. */
const McpAppCanvasContainer: FC<Props> = (props) => {
  const { hostContext } = useMcpAppHostAdapter('fullscreen');
  const { content, closeCanvas } = useAttachmentCanvas();
  const { isImageAllowed } = useMarkdownImagePolicy();
  /* The open content is rechecked on every policy change, so a revocation stops the image, its retries and its header download. */
  const isRevokedImage =
    (content.type === AttachmentContentType.Image &&
      !isCanvasImageUrlAllowed(content.url, isImageAllowed)) ||
    (content.type === AttachmentContentType.GroupedVisualizer &&
      content.attachments.some(({ mimeType, url }) =>
        isBlockedImageSource({ type: mimeType, url }, isImageAllowed),
      ));

  useEffect(() => {
    if (isRevokedImage) closeCanvas();
  }, [isRevokedImage, closeCanvas]);

  if (isRevokedImage) return null;

  return (
    <AttachmentCanvasContainer {...props} mcpAppHostContext={hostContext} />
  );
};

export default memo(McpAppCanvasContainer);
