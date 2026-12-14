import { partitionInlineHtmlWidgets } from '@epam/ai-dial-chat-hooks/attachments';
import { type DisplayAttachment, MessageRole } from '@epam/ai-dial-chat-shared';
import { useCallback, useMemo, useState } from 'react';

interface UseInlineHtmlWidgetsParams {
  /** Whether the `inlineHtmlWidgets` feature is on; the conversation view reads the flag and passes it down. */
  isFeatureOn: boolean;
  /** Role of the message the attachments belong to; only assistant messages show widgets. */
  role: MessageRole;
  /** Whether the message is still streaming; widgets wait for the finished message. */
  isStreaming: boolean;
  /** Whether the host can open an attachment in the canvas, which a widget's "Open in canvas" needs. */
  canOpenInCanvas: boolean;
  /** The message's attachments left for the bubble after the visualizer partition. */
  attachments: DisplayAttachment[];
}

/**
 * The inline HTML widgets of one message: which of its attachments render as
 * widgets, the attachments left for the bubble's tray, and the callback a
 * widget uses to hand its attachment back to the tray when it cannot render
 * it. Widgets exist only while the `inlineHtmlWidgets` feature is on and the
 * message is a finished assistant message; otherwise `bubbleAttachments` is
 * `attachments` itself.
 * @param params - the feature state, the message's role and streaming state, canvas support and attachments
 */
export const useInlineHtmlWidgets = ({
  isFeatureOn,
  role,
  isStreaming,
  canOpenInCanvas,
  attachments,
}: UseInlineHtmlWidgetsParams) => {
  const [unavailableIds, setUnavailableIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const isEnabled =
    isFeatureOn &&
    canOpenInCanvas &&
    !isStreaming &&
    role === MessageRole.Assistant;

  const widgets = useMemo(() => {
    if (!isEnabled) return [];
    return partitionInlineHtmlWidgets(attachments).widgets.filter(
      (widget) => !unavailableIds.has(widget.id),
    );
  }, [isEnabled, attachments, unavailableIds]);

  const bubbleAttachments = useMemo(() => {
    if (widgets.length === 0) return attachments;
    const widgetSet = new Set(widgets);
    return attachments.filter((attachment) => !widgetSet.has(attachment));
  }, [attachments, widgets]);

  const handleWidgetUnavailable = useCallback((attachmentId: string) => {
    setUnavailableIds((previous) =>
      previous.has(attachmentId)
        ? previous
        : new Set(previous).add(attachmentId),
    );
  }, []);

  return { widgets, bubbleAttachments, handleWidgetUnavailable };
};
