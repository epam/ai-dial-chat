/** Outcome of `classifyMarkdownImageUrl`. */
export enum MarkdownImageUrlVerdict {
  /** An `http(s)` URL the image policy accepts. */
  Allowed = 'allowed',
  /** A fetchable `http(s)` URL the image policy does not accept, same-origin or not. */
  Blocked = 'blocked',
  /** Empty, unparsable or not `http(s)`: the browser would never fetch it as an image. */
  Unfetchable = 'unfetchable',
}
