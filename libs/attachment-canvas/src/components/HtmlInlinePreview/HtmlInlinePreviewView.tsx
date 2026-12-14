import {
  type InlinePreviewFrameColors,
  InlinePreviewFrame,
  mergeClasses,
} from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  GhostIconButton,
  useSkeletonTiming,
} from '@epam/ai-dial-ui-kit';
import { IconArrowsMaximize, IconDownload } from '@tabler/icons-react';
import { type FC, memo, useRef } from 'react';
import { useHtmlPreviewFrame } from '../../hooks/useHtmlPreviewFrame/useHtmlPreviewFrame';
import {
  CanvasSkeletonKind,
  HtmlLoadStatus,
} from '../../types/attachment-canvas';
import { CanvasLoadingSkeleton } from '../CanvasLoadingSkeleton/CanvasLoadingSkeleton';

/** Strings of `HtmlInlinePreview`, each with an English default. */
export interface HtmlInlinePreviewLabels {
  /** Accessible name of the header's actions group. Defaults to `'HTML content actions'`. */
  actionsLabel?: string;
  /** Accessible name of the open-in-canvas button. Defaults to `'Open in canvas'`. */
  openInCanvasLabel?: string;
  /** Accessible name of the download button. Defaults to `'Download'`. */
  downloadLabel?: string;
  /** Title of the iframe when `title` is empty. Defaults to `'HTML content'`. */
  frameTitle?: string;
  /** Message shown and announced when the HTML text cannot be loaded. Defaults to `'Failed to load HTML content'`. */
  loadErrorLabel?: string;
  /** Message announced while the HTML text loads. Defaults to `'Loading'`. */
  loadingLabel?: string;
  /** Message shown and announced in place of the HTML while it is open in the canvas. Defaults to `'Opened in canvas'`. */
  openedInCanvasLabel?: string;
}

/** Color overrides of `HtmlInlinePreview`, the same fields and `--ipf-*` variables as the shared frame. */
export type HtmlInlinePreviewColors = InlinePreviewFrameColors;

/** Props for the `HtmlInlinePreview` component. */
export interface HtmlInlinePreviewProps {
  /** Resolves the HTML text, or `null` when the attachment has nothing to preview inline. Called once per mount, and again when `loadKey` changes; without `loadKey` it is called again whenever its identity changes, so memoize it. */
  loadHtml: () => Promise<string | null>;
  /** Names what `loadHtml` loads. While it stays equal, a new `loadHtml` function does not reload the HTML or remount the iframe; when it changes, the HTML loads again. Defaults to none: the load is keyed on the identity of `loadHtml`. */
  loadKey?: string;
  /** URL of the HTML-preview bootstrap document the iframe loads. The host must serve it with the HTML-preview Content-Security-Policy. */
  bootstrapUrl: string;
  /** Called when the user activates the open-in-canvas button. */
  onOpenInCanvas: () => void;
  /** Called when the user activates the download button. */
  onDownload: () => void;
  /** Called once when `loadHtml` resolves `null`; the component then renders nothing, so the host can show the attachment another way. */
  onUnavailable?: () => void;
  /** Attachment title, shown in the header and used as the iframe title. */
  title?: string;
  /** Replaces the iframe with the opened-in-canvas message while `true`. Defaults to `false`. */
  isOpenedInCanvas?: boolean;
  /** Strings of the preview, each with an English default. */
  labels?: HtmlInlinePreviewLabels;
  /** Color overrides applied as `--ipf-*` CSS custom properties. */
  colors?: HtmlInlinePreviewColors;
  /** CSS class of the header title. Defaults to `'dial-small-semi-text'`. */
  titleClassName?: string;
  /** CSS class of the opened-in-canvas and error messages. Defaults to `'dial-body-text'`. */
  messageClassName?: string;
  /** Smallest body height in pixels, also its height before the content reports one. Defaults to `100`. */
  minHeight?: number;
  /** Largest body height: a number of pixels or a CSS length. Content taller than this scrolls inside the iframe. Defaults to `'50dvh'`. */
  maxHeight?: number | string;
}

/** Props of `HtmlInlinePreviewView`: the preview's props with the load outcome supplied instead of `loadHtml`. */
export interface HtmlInlinePreviewViewProps extends Omit<
  HtmlInlinePreviewProps,
  'loadHtml' | 'loadKey' | 'onUnavailable'
> {
  /** Where loading the HTML text stands. */
  status: HtmlLoadStatus;
  /** The loaded HTML text, once `status` is `Ready`. */
  html: string | undefined;
}

const HtmlInlinePreviewViewBase: FC<HtmlInlinePreviewViewProps> = ({
  status,
  html,
  bootstrapUrl,
  onOpenInCanvas,
  onDownload,
  title,
  isOpenedInCanvas = false,
  labels,
  colors,
  titleClassName,
  messageClassName,
  minHeight = 100,
  maxHeight = '50dvh',
}) => {
  const {
    actionsLabel = 'HTML content actions',
    openInCanvasLabel = 'Open in canvas',
    downloadLabel = 'Download',
    frameTitle = 'HTML content',
    loadErrorLabel = 'Failed to load HTML content',
    loadingLabel = 'Loading',
    openedInCanvasLabel = 'Opened in canvas',
  } = labels ?? {};
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const { postRenderMessage, frameStyle } = useHtmlPreviewFrame({
    iframeRef,
    html,
    sizeLimits: { minHeight, maxHeight },
  });
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(status === HtmlLoadStatus.Loading, {
    crossfade: true,
  });

  const frameLabels = {
    actionsLabel,
    openedInCanvasLabel,
    errorLabel: loadErrorLabel,
    loadingLabel,
  };
  const bodyStyle = { minHeight };
  const skeletonSlotStyle = { height: minHeight };
  const trimmedTitle = title?.trim() ?? '';

  return (
    <InlinePreviewFrame
      title={title}
      titleClassName={titleClassName}
      messageClassName={messageClassName}
      colors={colors}
      labels={frameLabels}
      bodyStyle={bodyStyle}
      isOpenedInCanvas={isOpenedInCanvas}
      isLoading={showSkeleton}
      isError={showContent && status === HtmlLoadStatus.Error}
      actions={
        <>
          <GhostIconButton
            icon={
              <IconArrowsMaximize
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
              />
            }
            aria-label={openInCanvasLabel}
            size={ElementSize.Small}
            onClick={onOpenInCanvas}
          />
          <GhostIconButton
            icon={
              <IconDownload
                size={DIAL_ICON_SIZE.SM}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
              />
            }
            aria-label={downloadLabel}
            size={ElementSize.Small}
            onClick={onDownload}
          />
        </>
      }
    >
      {showPlaceholder && (
        <div style={skeletonSlotStyle}>
          <CanvasLoadingSkeleton
            kind={CanvasSkeletonKind.Media}
            className={mergeClasses('h-full', placeholderClassName)}
          />
        </div>
      )}
      {showContent && status === HtmlLoadStatus.Ready && (
        /* Only `allow-scripts`: no `allow-same-origin`, so the document gets an opaque origin and cannot reach this page. The HTML arrives by postMessage; the iframe never loads a file URL. */
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- onLoad is a resource event, not a mouse/keyboard listener
        <iframe
          ref={iframeRef}
          title={trimmedTitle === '' ? frameTitle : trimmedTitle}
          src={bootstrapUrl}
          sandbox="allow-scripts"
          className={mergeClasses('block w-full border-none', contentClassName)}
          style={frameStyle}
          onLoad={postRenderMessage}
        />
      )}
    </InlinePreviewFrame>
  );
};

/** Draws an inline HTML preview for a known load outcome; `HtmlInlinePreview` supplies the outcome from `loadHtml`. */
export const HtmlInlinePreviewView = memo(HtmlInlinePreviewViewBase);
