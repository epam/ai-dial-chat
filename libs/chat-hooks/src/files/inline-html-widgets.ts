import {
  isInlineHtmlWidgetMime,
  type DisplayAttachment,
} from '@epam/ai-dial-chat-shared';

/** A message's display attachments split into inline HTML widgets and everything else. */
export interface InlineHtmlWidgetPartition {
  /** Attachments marked as inline HTML widgets, in their original order. */
  widgets: DisplayAttachment[];
  /** All other attachments, in their original order. */
  rest: DisplayAttachment[];
}

/**
 * Splits display attachments into inline HTML widgets (type
 * `text/html;profile=dial-inline`) and the rest. An attachment with neither a
 * `url` nor `data`, such as a reference-only one, is never a widget. Knows
 * nothing about feature flags or message state; the caller decides whether to
 * use the result.
 * @param attachments - a message's display attachments
 */
export const partitionInlineHtmlWidgets = (
  attachments: DisplayAttachment[],
): InlineHtmlWidgetPartition => {
  const widgets: DisplayAttachment[] = [];
  const rest: DisplayAttachment[] = [];
  for (const attachment of attachments) {
    const hasSource = attachment.url != null || attachment.data != null;
    if (hasSource && isInlineHtmlWidgetMime(attachment.contentType)) {
      widgets.push(attachment);
    } else {
      rest.push(attachment);
    }
  }
  return { widgets, rest };
};
