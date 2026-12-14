import { matchesAllowedOrigin } from '../utils/overlay-origin';

/** Options for {@link fetchPdfPreviewBlob}. */
export interface FetchPdfPreviewOptions {
  /**
   * Normalized cross-origin hosts (`https://host[:port]` or
   * `https://*.host[:port]`) that may receive the browser's cookies.
   */
  allowedOrigins: string[];
}

/*
 * Cookies go cross-origin only to an http(s) URL on another origin that the
 * allowlist names. Everything else, including same-origin, relative and
 * `blob:` URLs, keeps the default same-origin cookie scope.
 */
const isAllowedExternalUrl = (
  url: string,
  allowedOrigins: string[],
): boolean => {
  const target = new URL(url, window.location.href);
  return (
    (target.protocol === 'https:' || target.protocol === 'http:') &&
    target.origin !== window.location.origin &&
    matchesAllowedOrigin(target.origin, allowedOrigins)
  );
};

/**
 * Fetches a PDF document for preview. Browser cookies are sent cross-origin
 * only when the URL's origin is in `allowedOrigins`, and such a request
 * refuses redirects. Throws `HTTP <status>` on a non-OK response.
 */
export const fetchPdfPreviewBlob = async (
  url: string,
  { allowedOrigins }: FetchPdfPreviewOptions,
): Promise<Blob> => {
  /*
   * Fetch cannot validate each redirect destination before sending cookies.
   * Credentialed cross-origin requests must return the document directly.
   */
  const response = await fetch(
    url,
    isAllowedExternalUrl(url, allowedOrigins)
      ? { credentials: 'include', redirect: 'error' }
      : { credentials: 'same-origin' },
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.blob();
};
