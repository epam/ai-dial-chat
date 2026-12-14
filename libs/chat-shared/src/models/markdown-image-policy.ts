/** User-visible strings of a blocked Markdown image. */
export interface MarkdownImagePolicyLabels {
  /** Text shown in place of a blocked image, followed by its alt text. Defaults to `'External image blocked'`. */
  blockedImage?: string;
}

/** Decides which cross-origin Markdown images may be fetched; same-origin images always render. */
export interface MarkdownImagePolicy {
  /** Returns whether a cross-origin `http(s)` image URL may be fetched. Never called for same-origin URLs. */
  isExternalImageAllowed: (url: URL) => boolean;
  /** Strings of the blocked-image placeholder. */
  labels?: MarkdownImagePolicyLabels;
}
