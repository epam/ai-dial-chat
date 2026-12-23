import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  HTML_PREVIEW_FRAME_RENDER_MESSAGE,
  HTML_PREVIEW_FRAME_SIZE_MESSAGE,
} from '../../constants/html-preview';

/** Limits applied to the content height the preview frame reports. */
export interface HtmlPreviewFrameSizeLimits {
  /** Smallest frame height in pixels; also the height before the first accepted size message. */
  minHeight: number;
  /** Largest frame height: a number of pixels, or a CSS length such as `'50dvh'` that the browser resolves. */
  maxHeight: number | string;
}

/** Options for `useHtmlPreviewFrame`. */
export interface UseHtmlPreviewFrameOptions {
  /** Ref of the iframe that loads the bootstrap document. */
  iframeRef: RefObject<HTMLIFrameElement | null>;
  /** HTML text posted to the bootstrap document once its frame loads. No message is posted while it is `undefined`. */
  html: string | undefined;
  /** When set, the bootstrap is asked to report the content height and the hook tracks it. Omit it to post a plain render message and add no listener. */
  sizeLimits?: HtmlPreviewFrameSizeLimits;
}

/** Result of `useHtmlPreviewFrame`. */
export interface UseHtmlPreviewFrameResult {
  /** Posts the HTML to the iframe's window once per window; call it from the iframe's `onLoad`. */
  postRenderMessage: () => void;
  /** Inline style for the frame while size reporting is on (`height` plus `maxHeight` for a CSS-length limit); `undefined` when it is off. */
  frameStyle: CSSProperties | undefined;
}

/**
 * Drives the handshake with the HTML-preview bootstrap document: posts the
 * render message after the iframe loads and, when `sizeLimits` is given,
 * tracks the content height the bootstrap reports.
 *
 * A size message is accepted only from the iframe's own window, only with
 * `type` equal to `HTML_PREVIEW_FRAME_SIZE_MESSAGE` and only with a finite
 * positive `height`; anything else is ignored. The height is raised to
 * `minHeight`. A numeric `maxHeight` is applied here; a CSS-length
 * `maxHeight` is returned as `frameStyle.maxHeight` and left to the browser,
 * which resolves units such as `dvh` against the live viewport. Until the
 * first accepted message the height is `minHeight`.
 *
 * @param options - iframe ref, HTML to post and optional size limits
 */
export const useHtmlPreviewFrame = ({
  iframeRef,
  html,
  sizeLimits,
}: UseHtmlPreviewFrameOptions): UseHtmlPreviewFrameResult => {
  /*
   * Keyed on the window, not the content: a remounted iframe is posted to
   * again, while the `load` the bootstrap fires after replacing itself is not.
   */
  const postedFrameWindowRef = useRef<Window | null>(null);
  const isSizeReportingOn = sizeLimits != null;
  const minHeight = sizeLimits?.minHeight;
  const maxHeight = sizeLimits?.maxHeight;
  const [reportedHeight, setReportedHeight] = useState<number | undefined>(
    undefined,
  );
  /*
   * New HTML starts from `minHeight`. The reset happens in the render that
   * sees the new HTML, not in an effect: a deferred effect could run after
   * the new document's first size message and wipe it.
   */
  const [sizedHtml, setSizedHtml] = useState(html);
  if (sizedHtml !== html) {
    setSizedHtml(html);
    setReportedHeight(undefined);
  }

  const postRenderMessage = useCallback(() => {
    const frameWindow = iframeRef.current?.contentWindow;
    if (
      frameWindow == null ||
      frameWindow === postedFrameWindowRef.current ||
      html == null
    ) {
      return;
    }
    postedFrameWindowRef.current = frameWindow;
    /*
     * The bootstrap's origin is opaque (sandboxed), so `'*'` is the only
     * matching target.
     */
    frameWindow.postMessage(
      {
        type: HTML_PREVIEW_FRAME_RENDER_MESSAGE,
        html,
        ...(isSizeReportingOn ? { reportSize: true } : {}),
      },
      '*',
    );
  }, [iframeRef, html, isSizeReportingOn]);

  useEffect(() => {
    if (!isSizeReportingOn) return;
    const handleMessage = (event: MessageEvent): void => {
      const frameWindow = iframeRef.current?.contentWindow;
      if (frameWindow == null || event.source !== frameWindow) return;
      const data: unknown = event.data;
      if (data == null || typeof data !== 'object') return;
      const { type, height } = data as { type?: unknown; height?: unknown };
      if (type !== HTML_PREVIEW_FRAME_SIZE_MESSAGE) return;
      if (
        typeof height !== 'number' ||
        !Number.isFinite(height) ||
        height <= 0
      ) {
        return;
      }
      setReportedHeight(Math.ceil(height));
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [iframeRef, isSizeReportingOn]);

  if (minHeight == null || maxHeight == null) {
    return { postRenderMessage, frameStyle: undefined };
  }
  let height = Math.max(reportedHeight ?? minHeight, minHeight);
  if (typeof maxHeight === 'number') {
    height = Math.min(height, Math.max(maxHeight, minHeight));
  }
  return {
    postRenderMessage,
    frameStyle: {
      height,
      ...(typeof maxHeight === 'string' ? { maxHeight } : {}),
    },
  };
};
