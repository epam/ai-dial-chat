import { useEffect, useState } from 'react';
import { HtmlLoadStatus } from '../../types/attachment-canvas';

/** Result of `useLoadedHtml`. */
export interface LoadedHtml {
  /** Where the load stands. */
  status: HtmlLoadStatus;
  /** The loaded text; set only when `status` is `Ready`. */
  html: string | undefined;
}

const LOADING: LoadedHtml = { status: HtmlLoadStatus.Loading, html: undefined };

/**
 * Runs the host's HTML text resolver once per mount, and again only when the
 * resolver's identity changes. A result that arrives after unmount or after a
 * newer resolver took over is dropped.
 * @param loadHtml - resolves the HTML text, or `null` when there is none to preview
 */
export const useLoadedHtml = (
  loadHtml: () => Promise<string | null>,
): LoadedHtml => {
  const [loaded, setLoaded] = useState<LoadedHtml>(LOADING);

  useEffect(() => {
    let isCurrent = true;
    setLoaded(LOADING);
    const load = async (): Promise<void> => {
      let next: LoadedHtml;
      try {
        const html = await loadHtml();
        next =
          html == null
            ? { status: HtmlLoadStatus.Unavailable, html: undefined }
            : { status: HtmlLoadStatus.Ready, html };
      } catch {
        next = { status: HtmlLoadStatus.Error, html: undefined };
      }
      if (isCurrent) setLoaded(next);
    };
    void load();
    return () => {
      isCurrent = false;
    };
  }, [loadHtml]);

  return loaded;
};
