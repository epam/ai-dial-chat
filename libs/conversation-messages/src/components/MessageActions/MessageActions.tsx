import {
  buildCssVars,
  CopyIconButton,
  mergeClasses,
  MessageRating,
  MessageRole,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  GhostIconButton,
  LiveRegion,
  LiveRegionElement,
} from '@epam/ai-dial-ui-kit';
import {
  IconMarkdown,
  IconPencilMinus,
  IconRefresh,
  IconThumbDown,
  IconThumbDownFilled,
  IconThumbUp,
  IconThumbUpFilled,
  IconTrashX,
} from '@tabler/icons-react';
import { FC, useCallback, useEffect, useRef, useState } from 'react';
import type { MessageActionsProps } from '../../models/message-actions';
import styles from './MessageActions.module.scss';

const COPIED_RESET_MS = 2000;

/** Context-sensitive action bar — shows copy/edit/delete for user messages and regenerate/copy/like/dislike for assistant messages. */
export const MessageActions: FC<MessageActionsProps> = ({
  role = MessageRole.User,
  onEdit,
  onEditHover,
  onDelete,
  onRegenerate,
  onCopy,
  onCopyMarkdown,
  onLike,
  onDislike,
  activeRating,
  isAlwaysVisible,
  leadingContent,
  trailingContent,
  isDisabled = false,
  className,
  labels,
  colors,
}) => {
  const { tooltips, ariaLabels } = labels ?? {};
  const [copied, setCopied] = useState<'copy' | 'markdown' | null>(null);
  const [copyStatus, setCopyStatus] = useState('');
  const copiedResetTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);

  /*
   * A pending "Copied" reset must not outlive the toolbar: a setState from a
   * stale timer after unmount fires after jsdom teardown in tests
   * ("window is not defined") and is wasted work in the browser.
   */
  useEffect(() => () => clearTimeout(copiedResetTimerRef.current), []);

  const scheduleCopiedReset = useCallback(() => {
    clearTimeout(copiedResetTimerRef.current);
    copiedResetTimerRef.current = setTimeout(
      () => setCopied(null),
      COPIED_RESET_MS,
    );
  }, []);

  const hasAnyAction =
    onEdit != null ||
    onDelete != null ||
    onRegenerate != null ||
    onCopy != null ||
    onCopyMarkdown != null ||
    onLike != null ||
    onDislike != null ||
    leadingContent != null ||
    trailingContent != null;

  const cssVars = buildCssVars({
    '--ma-active-rating-text': colors?.activeRatingText,
  });

  const handleCopy = useCallback(() => {
    onCopy?.();
    setCopied('copy');
    setCopyStatus(
      role === MessageRole.User
        ? (ariaLabels?.copiedMessageStatus ?? 'Message copied to clipboard')
        : (ariaLabels?.copiedStatus ?? 'Copied to clipboard'),
    );
    scheduleCopiedReset();
  }, [
    onCopy,
    role,
    ariaLabels?.copiedStatus,
    ariaLabels?.copiedMessageStatus,
    scheduleCopiedReset,
  ]);

  const handleCopyMarkdown = useCallback(() => {
    onCopyMarkdown?.();
    setCopied('markdown');
    setCopyStatus(
      ariaLabels?.copiedMarkdownStatus ?? 'Copied as Markdown to clipboard',
    );
    scheduleCopiedReset();
  }, [onCopyMarkdown, ariaLabels?.copiedMarkdownStatus, scheduleCopiedReset]);

  /*
   * No handler and no leading or trailing content means a read-only message:
   * an empty toolbar with a live region nothing ever populates is dead DOM,
   * so render nothing at all.
   */
  if (!hasAnyAction) {
    return null;
  }

  return (
    <div
      role="toolbar"
      aria-label={ariaLabels?.actionsGroup ?? 'Message actions'}
      style={cssVars}
      className={mergeClasses(
        'flex items-center gap-1',
        /*
         * `invisible`, not `opacity-0`: a transparent button still takes the
         * pointer and keyboard focus, so a hidden toolbar showed its tooltips
         * (#9803). Hidden buttons take neither, and are not announced.
         */
        !isAlwaysVisible && 'invisible group-hover:visible',
        className,
      )}
    >
      {leadingContent}
      <LiveRegion visuallyHidden as={LiveRegionElement.Span}>
        {copyStatus}
      </LiveRegion>
      {role === MessageRole.User ? (
        <>
          {onCopy && (
            <CopyIconButton
              iconSize={DIAL_ICON_SIZE.SM}
              onClick={handleCopy}
              size={ElementSize.Small}
              isCopied={copied === 'copy'}
              copyLabel={tooltips?.copyMessage ?? 'Copy message'}
              copiedLabel={tooltips?.copied ?? 'Copied!'}
              ariaLabel={ariaLabels?.copyMessage ?? 'Copy message'}
              isDisabled={isDisabled}
            />
          )}
          {onEdit && (
            <GhostIconButton
              icon={
                <IconPencilMinus
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              }
              size={ElementSize.Small}
              aria-label={ariaLabels?.editMessage ?? 'Edit message'}
              tooltipProps={{ tooltip: tooltips?.edit ?? 'Edit' }}
              onClick={onEdit}
              onMouseEnter={onEditHover}
              onFocus={onEditHover}
              disabled={isDisabled}
            />
          )}
          {onDelete && (
            <GhostIconButton
              icon={
                <IconTrashX
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              }
              size={ElementSize.Small}
              aria-label={ariaLabels?.deleteMessage ?? 'Delete message'}
              tooltipProps={{ tooltip: tooltips?.delete ?? 'Delete' }}
              onClick={onDelete}
              disabled={isDisabled}
            />
          )}
        </>
      ) : (
        <>
          {onRegenerate && (
            <GhostIconButton
              icon={
                <IconRefresh
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              }
              size={ElementSize.Small}
              aria-label={
                ariaLabels?.regenerateResponse ?? 'Regenerate response'
              }
              tooltipProps={{ tooltip: tooltips?.regenerate ?? 'Regenerate' }}
              onClick={onRegenerate}
              disabled={isDisabled}
            />
          )}
          {onCopy && (
            <CopyIconButton
              iconSize={DIAL_ICON_SIZE.SM}
              onClick={handleCopy}
              size={ElementSize.Small}
              isCopied={copied === 'copy'}
              copyLabel={tooltips?.copy ?? 'Copy'}
              copiedLabel={tooltips?.copied ?? 'Copied!'}
              ariaLabel={ariaLabels?.copyResponse ?? 'Copy response'}
              isDisabled={isDisabled}
            />
          )}
          {onCopyMarkdown && (
            <CopyIconButton
              iconSize={DIAL_ICON_SIZE.SM}
              onClick={handleCopyMarkdown}
              size={ElementSize.Small}
              isCopied={copied === 'markdown'}
              iconCopy={
                <IconMarkdown
                  size={DIAL_ICON_SIZE.SM}
                  aria-hidden
                  stroke={DIAL_KIT_ICON_STROKE}
                />
              }
              copyLabel={tooltips?.copyMarkdown ?? 'Copy as Markdown'}
              copiedLabel={tooltips?.copiedMarkdown ?? 'Copied!'}
              ariaLabel={ariaLabels?.copyAsMarkdown ?? 'Copy as markdown'}
              isDisabled={isDisabled}
            />
          )}

          {onLike && (
            <GhostIconButton
              icon={
                activeRating === MessageRating.Like ? (
                  <IconThumbUpFilled
                    className={styles.activeRating}
                    size={DIAL_ICON_SIZE.SM}
                    aria-hidden
                  />
                ) : (
                  <IconThumbUp
                    size={DIAL_ICON_SIZE.SM}
                    aria-hidden
                    stroke={DIAL_KIT_ICON_STROKE}
                  />
                )
              }
              size={ElementSize.Small}
              aria-label={ariaLabels?.likeResponse ?? 'Like response'}
              aria-pressed={activeRating === MessageRating.Like}
              tooltipProps={{ tooltip: tooltips?.like ?? 'Like' }}
              onClick={onLike}
              disabled={isDisabled}
            />
          )}
          {onDislike && (
            <GhostIconButton
              icon={
                activeRating === MessageRating.Dislike ? (
                  <IconThumbDownFilled
                    className={styles.activeRating}
                    size={DIAL_ICON_SIZE.SM}
                    aria-hidden
                  />
                ) : (
                  <IconThumbDown
                    size={DIAL_ICON_SIZE.SM}
                    aria-hidden
                    stroke={DIAL_KIT_ICON_STROKE}
                  />
                )
              }
              size={ElementSize.Small}
              aria-label={ariaLabels?.dislikeResponse ?? 'Dislike response'}
              aria-pressed={activeRating === MessageRating.Dislike}
              tooltipProps={{ tooltip: tooltips?.dislike ?? 'Dislike' }}
              onClick={onDislike}
              disabled={isDisabled}
            />
          )}
        </>
      )}
      {trailingContent}
    </div>
  );
};
