import type { MarkdownImagePolicy } from '../models/markdown-image-policy';
import { MarkdownImageUrlVerdict } from '../types/markdown-image';

const FETCHABLE_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Classifies a Markdown image URL, already rewritten by the host and
 * react-markdown's protocol allowlist: an `http(s)` URL is `Allowed` when
 * `isImageAllowed` accepts it and `Blocked` otherwise, same-origin or not;
 * anything the browser would not fetch is `Unfetchable`. Outside a browser
 * every non-empty URL is `Blocked`, because there is no page to resolve against.
 */
export const classifyMarkdownImageUrl = (
  url: string,
  isImageAllowed: MarkdownImagePolicy['isImageAllowed'],
): MarkdownImageUrlVerdict => {
  if (url === '') return MarkdownImageUrlVerdict.Unfetchable;
  if (typeof window === 'undefined') return MarkdownImageUrlVerdict.Blocked;

  let parsed: URL;
  try {
    /*
     * Resolving against the page normalises `//host`, `/\host`, `..`, case and
     * whitespace exactly the way the browser will when it fetches.
     */
    parsed = new URL(url, window.location.href);
  } catch {
    return MarkdownImageUrlVerdict.Unfetchable;
  }

  if (!FETCHABLE_PROTOCOLS.has(parsed.protocol)) {
    return MarkdownImageUrlVerdict.Unfetchable;
  }

  const pageOrigin = window.location.origin;
  /* An opaque page origin (`'null'`) matches nothing, so it never counts as same-origin. */
  const isSameOrigin = pageOrigin !== 'null' && parsed.origin === pageOrigin;

  return isImageAllowed(parsed, { isSameOrigin })
    ? MarkdownImageUrlVerdict.Allowed
    : MarkdownImageUrlVerdict.Blocked;
};
