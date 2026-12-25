import {
  CARD_MIN_WIDTH,
  CARD_ROW_GAP,
  DESKTOP_BREAKPOINT,
  DESKTOP_COLUMNS,
  MOBILE_COLUMNS,
  TABLET_BREAKPOINT,
  TABLET_COLUMNS,
  XLARGE_BREAKPOINT,
  XLARGE_COLUMNS,
} from '../constants/virtual-grid';

/** Returns how many columns of at least `minItemWidth` px, `gap` px apart, fit in `containerWidth`; never fewer than one. */
export const getColumnCountForMinWidth = (
  containerWidth: number,
  minItemWidth: number,
  gap: number,
): number =>
  Math.max(1, Math.floor((containerWidth + gap) / (minItemWidth + gap)));

/** Returns the number of card columns based on the container's pixel width: as many `CARD_MIN_WIDTH` cards as fit when `isFullWidth`, fixed breakpoints otherwise. */
export const getColumnCount = (
  containerWidth: number,
  isFullWidth = false,
): number => {
  if (isFullWidth) {
    return getColumnCountForMinWidth(
      containerWidth,
      CARD_MIN_WIDTH,
      CARD_ROW_GAP,
    );
  }
  if (containerWidth >= XLARGE_BREAKPOINT) return XLARGE_COLUMNS;
  if (containerWidth >= TABLET_BREAKPOINT) return DESKTOP_COLUMNS;
  if (containerWidth >= DESKTOP_BREAKPOINT) return TABLET_COLUMNS;
  return MOBILE_COLUMNS;
};
