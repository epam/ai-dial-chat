import { AttachmentGroup } from '@epam/ai-dial-attachment-input';
import {
  AttachmentType,
  buildCssVars,
  DeploymentIcon,
  MDMessageViewer,
  mergeClasses,
  MessageRole,
  ResponseFormat,
} from '@epam/ai-dial-chat-shared';
import { NeutralButton } from '@epam/ai-dial-ui-kit';
import { FC, useMemo } from 'react';
import { CONVERSATION_MESSAGES_CLASS } from '../../constants/public-class-names';
import { useInlineStartIndent } from '../../hooks/useInlineStartIndent/useInlineStartIndent';
import type { AssistantMessageBubbleProps } from '../../models/message-bubble';
import { copySelectionWithoutStyles } from '../../utils/clipboard';
import { MessageActions } from '../MessageActions/MessageActions';
import { MessageTimestamp } from '../MessageTimestamp/MessageTimestamp';
import styles from './MessageBubble.module.scss';

/*
 * Indents the first markdown block's first line past the overlaid
 * `beforeContent` slot. Scoped through the `cm-bubble-markdown` wrapper class
 * (see its use site) so the indent never lands on host-supplied slot content.
 */
const FIRST_LINE_INDENT_CLASS_NAME =
  '[&>.cm-bubble-markdown>div>*:first-child]:indent-[var(--cm-bubble-first-line-indent,0px)]';

/** Assistant-authored message bubble, start-aligned with markdown content and optional message form buttons. */
export const AssistantMessageBubble: FC<AssistantMessageBubbleProps> = ({
  text,
  contentRef,
  styles: bubbleStyles,
  actions,
  hasAlwaysVisibleActions,
  timestamp,
  locale,
  isStreaming,
  attachments,
  beforeContent,
  responseFormat,
  afterContent,
  hasThinkingPlaceholder = true,
  buttons,
  starters,
  onSelectStarter,
  isStarterSelectionDisabled = false,
  onSelectButton,
  form,
  isButtonSelectionDisabled = false,
  deploymentIconUrl,
  deploymentDisplayName,
  markdownComponents,
  markdownClassNames,
  markdownUrlTransform,
  onAttachmentClick,
  onDownloadAll,
  isAttachmentDownloadable,
  onAttachmentRetry,
  codeBlockTheme,
  tableOnOpenInCanvas,
  labels,
  selectedAttachmentId,
}) => {
  const {
    colors,
    typography,
    className,
    bubbleClassName,
    timestampClassName,
    attachmentGroupStyles,
  } = bubbleStyles ?? {};
  const timestampNode =
    timestamp != null ? (
      <MessageTimestamp
        timestamp={timestamp}
        locale={locale}
        className={timestampClassName}
      />
    ) : undefined;
  const {
    attachmentClickLabel,
    attachmentDownloadLabel,
    attachmentRetryLabel,
    attachmentOpenInNewTabLabel,
    attachmentImageLoadingLabel,
    buttonsAriaLabel = 'Form buttons',
    startersAriaLabel = 'Quick reply buttons',
    thinkingLabel,
    codeBlockCopyLabel,
    codeBlockCopiedLabel,
    codeBlockDownloadLabel,
    tableCopyLabel,
    tableCopiedLabel,
    tableDownloadCsvLabel,
    tableOpenInCanvasLabel,
    tableDownloadFilename,
    tableScrollRegionAriaLabel,
    mathScrollRegionAriaLabel,
    assistantMessageAriaLabel = 'Assistant message',
    deploymentIconFallbackLabel = 'AI',
  } = labels ?? {};
  const tableActionLabels = useMemo(
    () => ({
      copyLabel: tableCopyLabel,
      copiedLabel: tableCopiedLabel,
      downloadCsvLabel: tableDownloadCsvLabel,
      openInCanvasLabel: tableOpenInCanvasLabel,
    }),
    [
      tableCopyLabel,
      tableCopiedLabel,
      tableDownloadCsvLabel,
      tableOpenInCanvasLabel,
    ],
  );
  const visibleAttachments = isStreaming
    ? (attachments ?? []).filter((a) => a.type !== AttachmentType.Audio)
    : (attachments ?? []);
  /*
   * Whitespace-only content (e.g. `\n\n` streamed before the stages) renders
   * nothing, but an empty text container would still take a column gap and
   * push the content below it out of line with the deployment icon.
   */
  const hasText = !!text?.trim();
  const isTextRegionEmpty = !hasText && !hasThinkingPlaceholder;
  const { slotRef, firstLineIndent } = useInlineStartIndent(
    beforeContent != null && hasText,
  );
  const cssVars = buildCssVars({
    '--cm-bubble-text': colors?.text,
    '--cm-buttons-divider': colors?.buttonsDivider,
    '--cm-starters-divider': colors?.startersDivider,
    '--cm-timestamp-text': colors?.timestampText,
    '--cm-bubble-first-line-indent': firstLineIndent,
  });

  const textClass = mergeClasses(styles.text, typography?.fontClassName);

  const hasDeploymentIcon = !!(deploymentIconUrl || deploymentDisplayName);

  return (
    <div
      role="group"
      aria-label={assistantMessageAriaLabel}
      style={cssVars}
      onCopy={copySelectionWithoutStyles}
      className={mergeClasses(
        'group/message flex w-full items-start gap-3',
        className,
      )}
    >
      {hasDeploymentIcon && (
        <DeploymentIcon
          src={deploymentIconUrl}
          size={28}
          initialsName={deploymentDisplayName || deploymentIconFallbackLabel}
          labels={{
            tooltip: deploymentDisplayName ?? deploymentIconFallbackLabel,
          }}
        />
      )}
      <div className="flex w-full max-w-full min-w-0 flex-col items-start gap-5">
        <div
          className={mergeClasses(
            'flex w-full max-w-full min-w-0 flex-col items-start gap-4',
            bubbleClassName,
          )}
        >
          {/*
           * The slot overlays the text's first line from inside the text
           * container — absolutely positioned at the inline-start edge, the
           * first markdown block's first line indented past it via
           * `--cm-bubble-first-line-indent` (the measured slot width plus a
           * gap) — so the text word-flows after it, the conversation input's
           * inline-start slot behaviour. Markdown's first block cannot host
           * the slot inline (it is react-markdown output), and this bubble is
           * full-width, so the out-of-flow overlay costs nothing here. In
           * flow whenever there is no text: on its own line when the message
           * is empty, or above the streaming placeholder while the first
           * token has not arrived yet.
           */}
          {beforeContent != null && !hasText && (
            <div className="min-w-0">{beforeContent}</div>
          )}
          {/*
           * The live region mounts with the stream, before its first token,
           * and stays the same node until the text settles: a region created
           * in the same commit as its text is read late or not at all. With
           * nothing to show yet (no text, no placeholder) it is taken out of
           * flow, so it adds no column gap and `afterContent` stays level
           * with the avatar.
           */}
          {(hasText || isStreaming) && (
            <div
              aria-live="polite"
              aria-atomic="false"
              className={mergeClasses(
                textClass,
                isTextRegionEmpty ? 'absolute' : 'relative',
                'max-w-full min-w-0 text-start',
                /*
                 * `text-indent` inherits, so the indent targets the markdown
                 * container's first block child (a leading list indents its
                 * every item's first line — accepted edge) rather than the
                 * text container, where it would reach every block. The
                 * `cm-bubble-markdown` wrapper class scopes the selector to
                 * the markdown container alone: the slot's overlay div is
                 * also a direct child of the text container, and
                 * host-supplied slot content of any element type must never
                 * receive the indent.
                 */
                beforeContent != null &&
                  hasText &&
                  FIRST_LINE_INDENT_CLASS_NAME,
                CONVERSATION_MESSAGES_CLASS.assistantContent,
              )}
            >
              {beforeContent != null && hasText && (
                <div ref={slotRef} className="absolute inset-s-0 top-0">
                  {beforeContent}
                </div>
              )}
              {/*
               * The plain marker class (not a CSS-module hash) keeps the
               * indent selector above a static string Tailwind can generate.
               * `overflow-wrap` inherits, so one class here breaks an
               * unbreakable token in every markdown element — including ones
               * whose per-element class (or a host override) carries none.
               */}
              {!isTextRegionEmpty && (
                <div
                  ref={contentRef}
                  className="cm-bubble-markdown max-w-full min-w-0 wrap-anywhere"
                >
                  <MDMessageViewer
                    content={text ?? ''}
                    isPlainText={responseFormat === ResponseFormat.PlainText}
                    isStreaming={isStreaming}
                    thinkingLabel={thinkingLabel}
                    components={markdownComponents}
                    classNames={markdownClassNames}
                    urlTransform={markdownUrlTransform}
                    codeBlockCopyLabel={codeBlockCopyLabel}
                    codeBlockCopiedLabel={codeBlockCopiedLabel}
                    codeBlockDownloadLabel={codeBlockDownloadLabel}
                    codeBlockTheme={codeBlockTheme}
                    tableActionLabels={tableActionLabels}
                    tableDownloadFilename={tableDownloadFilename}
                    tableOnOpenInCanvas={tableOnOpenInCanvas}
                    tableScrollRegionAriaLabel={tableScrollRegionAriaLabel}
                    mathScrollRegionAriaLabel={mathScrollRegionAriaLabel}
                  />
                </div>
              )}
            </div>
          )}
          <AttachmentGroup
            attachments={visibleAttachments}
            onAttachmentClick={
              onAttachmentClick
                ? (id) => {
                    const attachment = attachments?.find((a) => a.id === id);
                    if (attachment) onAttachmentClick(attachment);
                  }
                : undefined
            }
            onDownloadAll={onDownloadAll}
            isAttachmentDownloadable={isAttachmentDownloadable}
            onRetry={onAttachmentRetry}
            labels={{
              clickLabel: attachmentClickLabel,
              downloadLabel: attachmentDownloadLabel,
              retryLabel: attachmentRetryLabel,
              openInNewTabLabel: attachmentOpenInNewTabLabel,
              loadingLabel: attachmentImageLoadingLabel,
            }}
            styles={attachmentGroupStyles}
            selectedAttachmentId={selectedAttachmentId}
          />
          {afterContent}
          {form && !isStreaming && <div className="w-full pt-2">{form}</div>}
          <MessageActions
            {...actions}
            isAlwaysVisible={hasAlwaysVisibleActions}
            trailingContent={
              timestampNode != null ? (
                <>
                  {actions?.trailingContent}
                  {timestampNode}
                </>
              ) : (
                actions?.trailingContent
              )
            }
            role={MessageRole.Assistant}
          />
        </div>
        {buttons && buttons.length > 0 && onSelectButton && (
          <div
            role="list"
            aria-label={buttonsAriaLabel}
            className={mergeClasses(
              'flex w-full flex-wrap gap-2 border-t pt-5',
              styles.buttonsDivider,
            )}
          >
            {buttons.map((button, index) => (
              <div key={index} role="listitem" className="min-w-[40px]">
                <NeutralButton
                  label={button.title}
                  className="min-w-[40px]"
                  disabled={isButtonSelectionDisabled}
                  onClick={() => onSelectButton(button)}
                />
              </div>
            ))}
          </div>
        )}
        {starters && starters.length > 0 && onSelectStarter && (
          <div
            role="list"
            aria-label={startersAriaLabel}
            className={mergeClasses(
              'flex w-full flex-wrap gap-2 border-t pt-5',
              styles.startersDivider,
            )}
          >
            {starters.map((starter, index) => (
              <div key={index} role="listitem" className="min-w-[40px]">
                <NeutralButton
                  label={starter.title}
                  className="min-w-[40px]"
                  disabled={isStarterSelectionDisabled}
                  onClick={() => onSelectStarter(starter)}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
