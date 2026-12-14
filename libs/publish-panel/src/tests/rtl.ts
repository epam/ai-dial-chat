/**
 * Matches a physical-direction utility class (`ml-2`, `text-left`, `border-r`,
 * …) anywhere in a class list, so an RTL guard can assert that only logical
 * classes (`ms-*`, `text-start`, …) are rendered.
 */
export const PHYSICAL_DIRECTION_CLASS =
  /(^|\s)(ml|mr|pl|pr|left|right|text-left|text-right|border-l|border-r|rounded-l|rounded-r)(-|\s|$)/;
