import {
  MessageRating,
  MessageRole,
  copyMarkdownAsRichText,
  copyToClipboard,
  type Message,
} from '@epam/ai-dial-chat-shared';
import type {
  MessageActionAriaLabels,
  MessageActionTooltips,
  MessageActionsProps,
} from '@epam/ai-dial-conversation-messages';

export interface MessageActionHandlers {
  onEdit?: (messageIndex: number) => void;
  onHoverEdit?: () => void;
  onDelete?: (messageIndex: number) => void;
  onRegenerate?: (messageIndex: number) => void;
  onRate?: (messageIndex: number, rating: MessageRating | null) => void;
  onDislike?: (messageIndex: number) => void;
}

export const buildMessageActions = (
  msg: Message,
  index: number,
  handlers: MessageActionHandlers,
  tooltips?: MessageActionTooltips,
  ariaLabels?: MessageActionAriaLabels,
  /*
   * Assistant markdown with renderer-only markup (e.g. `<cit>` elements)
   * already resolved to the text shown on screen; defaults to `msg.content`.
   */
  copyContent: string = msg.content,
): MessageActionsProps => {
  if (msg.role === MessageRole.Status) {
    return {};
  }

  if (msg.role === MessageRole.User) {
    return {
      onCopy: () => void copyToClipboard(msg.content),
      onEdit: handlers.onEdit ? () => handlers.onEdit?.(index) : void 0,
      onEditHover: handlers.onHoverEdit,
      onDelete: handlers.onDelete ? () => handlers.onDelete?.(index) : void 0,
      labels: { tooltips, ariaLabels },
    };
  }

  const onRegenerate = handlers.onRegenerate
    ? () => handlers.onRegenerate?.(index)
    : void 0;

  if (msg.wasStoppedByUser || msg.streamErrorMessage != null) {
    return { onRegenerate, labels: { tooltips, ariaLabels } };
  }

  const handleCopy = () => void copyMarkdownAsRichText(copyContent);
  const handleCopyMarkdown = () => void copyToClipboard(copyContent);

  return {
    onRegenerate,
    onCopy: handleCopy,
    onCopyMarkdown: handleCopyMarkdown,
    onLike: handlers.onRate
      ? () =>
          handlers.onRate?.(
            index,
            msg.rating === MessageRating.Like ? null : MessageRating.Like,
          )
      : void 0,
    onDislike:
      handlers.onRate || handlers.onDislike
        ? () => {
            if (msg.rating === MessageRating.Dislike) {
              handlers.onRate?.(index, null);
            } else {
              handlers.onDislike?.(index);
            }
          }
        : void 0,
    activeRating: msg.rating,
    labels: { tooltips, ariaLabels },
  };
};
