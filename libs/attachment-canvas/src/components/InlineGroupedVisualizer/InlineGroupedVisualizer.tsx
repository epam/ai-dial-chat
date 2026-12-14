import { buildCssVars, InlinePreviewFrame } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  GhostIconButton,
} from '@epam/ai-dial-ui-kit';
import { IconArrowsMaximize } from '@tabler/icons-react';
import { type FC, memo, useMemo } from 'react';
import type { GroupedVisualizerCanvasContent } from '../../models/attachment-canvas';
import { VisualizerCanvasRenderer } from '../VisualizerCanvasRenderer/VisualizerCanvasRenderer';
import styles from './InlineGroupedVisualizer.module.scss';

/** Color overrides for `InlineGroupedVisualizer`, applied as CSS custom properties. */
export interface InlineGroupedVisualizerColors {
  /** Background of the frame. Defaults to `--bg-layer-base`. */
  background?: string;
  /** Border color of the frame and the header's bottom edge. Defaults to `--stroke-tertiary`. */
  border?: string;
  /** Text color of the header title. Defaults to `--text-primary`. */
  titleText?: string;
}

/** Props for the `InlineGroupedVisualizer` component. */
export interface InlineGroupedVisualizerProps {
  /** Grouped visualizer content to render. The same object should be handed to the canvas when `onExpand` fires. */
  content: GroupedVisualizerCanvasContent;
  /** Height of the iframe area in pixels, already resolved by the host from the registry entry's `height`/`mobileHeight`. */
  height: number;
  /** Called when the user activates the expand-to-canvas button. */
  onExpand: () => void;
  /** Accessible label for the expand-to-canvas button. */
  expandAriaLabel: string;
  /** Accessible name for the header's actions group. Defaults to `'Visualizer actions'`. */
  actionsGroupAriaLabel?: string;
  /** `title` attribute set on the visualizer iframe, naming it for assistive tech. Forwarded to `VisualizerCanvasRenderer`, which defaults it to the content's trimmed `visualizerName`. */
  frameTitle?: string;
  /** Text shown alongside the spinner while the handshake and data delivery are pending. Omitted by default (spinner only). */
  loadingLabel?: string;
  /** Message shown when the visualizer fails to receive its data. Defaults to `'Failed to load visualizer'`. */
  errorLabel?: string;
  /** CSS class applied to the header title. Defaults to `'dial-small-semi-text'`. */
  titleClassName?: string;
  /** Renders the frame without its border, rounded corners, background, and header divider. Defaults to `false`. */
  isBorderless?: boolean;
  /** Hides the header title text while keeping the header actions. Defaults to `false`. */
  isTitleHidden?: boolean;
  /** Color overrides applied as CSS custom properties. */
  colors?: InlineGroupedVisualizerColors;
  /** Called with the message text when the visualizer iframe posts `SEND_MESSAGE`. Forwarded to `VisualizerCanvasRenderer` as `onSendMessage`; when omitted, those messages are ignored. */
  onVisualizerSendMessage?: (content: string) => void;
}

const InlineGroupedVisualizerBase: FC<InlineGroupedVisualizerProps> = ({
  content,
  height,
  onExpand,
  expandAriaLabel,
  actionsGroupAriaLabel = 'Visualizer actions',
  frameTitle,
  loadingLabel,
  errorLabel,
  titleClassName = 'dial-small-semi-text',
  isBorderless = false,
  isTitleHidden = false,
  colors,
  onVisualizerSendMessage,
}) => {
  /* `visualizerName` is an opaque postMessage namespace, so it can legitimately
   * be whitespace; the frame drops a blank title instead of drawing an empty
   * heading, and the renderer names the iframe from the trimmed value. */
  const title = isTitleHidden ? undefined : content.visualizerName;
  const cssVars = useMemo(
    () =>
      buildCssVars({
        '--igv-bg': colors?.background,
        '--igv-border': colors?.border,
        '--igv-title-text': colors?.titleText,
      }),
    [colors?.background, colors?.border, colors?.titleText],
  );
  const labels = useMemo(
    () => ({ actionsLabel: actionsGroupAriaLabel }),
    [actionsGroupAriaLabel],
  );
  const bodyStyle = useMemo(() => ({ height: `${height}px` }), [height]);

  return (
    <InlinePreviewFrame
      className={styles.frame}
      style={cssVars}
      title={title}
      titleClassName={titleClassName}
      isBorderless={isBorderless}
      labels={labels}
      bodyStyle={bodyStyle}
      actions={
        <GhostIconButton
          icon={
            <IconArrowsMaximize
              size={DIAL_ICON_SIZE.SM}
              stroke={DIAL_KIT_ICON_STROKE}
              aria-hidden
            />
          }
          aria-label={expandAriaLabel}
          size={ElementSize.Small}
          onClick={onExpand}
        />
      }
    >
      {/* The accessible name lives on the connector-created iframe, which the
       * renderer titles — see its `frameTitle` prop. */}
      <VisualizerCanvasRenderer
        content={content}
        loadingLabel={loadingLabel}
        errorLabel={errorLabel}
        frameTitle={frameTitle}
        onSendMessage={onVisualizerSendMessage}
      />
    </InlinePreviewFrame>
  );
};

/** Renders a message's grouped visualizer inline in a framed container with an expand-to-canvas control. */
export const InlineGroupedVisualizer = memo(InlineGroupedVisualizerBase);
