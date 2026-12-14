/** Outcome of `classifyMarkdownImageUrl`. */
export enum MarkdownImageUrlVerdict {
  /** Same-origin, or cross-origin and accepted by the host policy. */
  Allowed = 'allowed',
  /** A fetchable cross-origin `http(s)` URL the host policy does not accept. */
  Blocked = 'blocked',
  /** Empty, unparsable or not `http(s)`: the browser would never fetch it as an image. */
  Unfetchable = 'unfetchable',
}
