/** User-visible strings of a blocked Markdown image. */
export interface MarkdownImagePolicyLabels {
  /** Text shown in place of a blocked image, followed by its alt text. Defaults to `'External image blocked'`. */
  blockedImage?: string;
}

/** What the renderer knows about a Markdown image URL besides the URL itself. */
export interface MarkdownImageUrlContext {
  /** Whether the URL has the page's own origin. */
  isSameOrigin: boolean;
}

/** Decides which Markdown images may be fetched, same-origin ones included. */
export interface MarkdownImagePolicy {
  /** Returns whether an `http(s)` image URL, resolved against the page, may be fetched. */
  isImageAllowed: (url: URL, context: MarkdownImageUrlContext) => boolean;
  /** Strings of the blocked-image placeholder. */
  labels?: MarkdownImagePolicyLabels;
}
