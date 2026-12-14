import { useEffect, useRef, useState } from 'react';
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
 * load identity changes: `loadKey` when given, otherwise the identity of
 * `loadHtml`. The latest `loadHtml` is the one called, so a new function with
 * the same key does not reload. A result that arrives after unmount or after
 * the identity changed is dropped.
 * @param loadHtml - resolves the HTML text, or `null` when there is none to preview
 * @param loadKey - names what is loaded; while it stays equal, a new `loadHtml` does not reload
 */
export const useLoadedHtml = (
  loadHtml: () => Promise<string | null>,
  loadKey?: string,
): LoadedHtml => {
  const [loaded, setLoaded] = useState<LoadedHtml>(LOADING);
  const loadHtmlRef = useRef(loadHtml);
  useEffect(() => {
    loadHtmlRef.current = loadHtml;
  }, [loadHtml]);
  const loadIdentity = loadKey ?? loadHtml;

  useEffect(() => {
    let isCurrent = true;
    setLoaded(LOADING);
    const load = async (): Promise<void> => {
      let next: LoadedHtml;
      try {
        const html = await loadHtmlRef.current();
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
  }, [loadIdentity]);

  return loaded;
};
