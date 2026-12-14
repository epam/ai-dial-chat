import { MarkdownImageUrlVerdict } from '../types/markdown-image';

const FETCHABLE_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Classifies a Markdown image URL, already rewritten by the host and
 * react-markdown's protocol allowlist: same-origin `http(s)` is always
 * allowed, cross-origin `http(s)` only when `isExternalImageAllowed` accepts
 * it. Only a cross-origin URL the policy rejects is `Blocked`; anything the
 * browser would not fetch is `Unfetchable`. Outside a browser every non-empty
 * URL is `Blocked`, because there is no page origin to compare against.
 */
export const classifyMarkdownImageUrl = (
  url: string,
  isExternalImageAllowed: (url: URL) => boolean,
): MarkdownImageUrlVerdict => {
  if (url === '') return MarkdownImageUrlVerdict.Unfetchable;
  if (typeof window === 'undefined') return MarkdownImageUrlVerdict.Blocked;

  let parsed: URL;
  try {
    /* Resolving against the page normalises `//host`, `/\host`, case and
     * whitespace exactly the way the browser will when it fetches. */
    parsed = new URL(url, window.location.href);
  } catch {
    return MarkdownImageUrlVerdict.Unfetchable;
  }

  if (!FETCHABLE_PROTOCOLS.has(parsed.protocol)) {
    return MarkdownImageUrlVerdict.Unfetchable;
  }

  const pageOrigin = window.location.origin;
  /* An opaque page origin (`'null'`) matches nothing, so it never counts as same-origin. */
  if (pageOrigin !== 'null' && parsed.origin === pageOrigin) {
    return MarkdownImageUrlVerdict.Allowed;
  }

  return isExternalImageAllowed(parsed)
    ? MarkdownImageUrlVerdict.Allowed
    : MarkdownImageUrlVerdict.Blocked;
};
