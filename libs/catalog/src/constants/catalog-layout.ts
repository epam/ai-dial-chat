/**
 * Inline padding of the details panel's sections: 24px unless the host sets
 * `--cat-details-padding-inline` (for example on `.dial-catalog-details-panel`
 * in a media query). The library never sets the variable.
 */
export const DETAILS_PADDING_INLINE_CLASS =
  'px-[var(--cat-details-padding-inline,1.5rem)]';
