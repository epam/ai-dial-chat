import { type RefObject, useLayoutEffect, useState } from 'react';
import {
  FAVORITE_CARD_GAP,
  FAVORITE_CARD_MIN_WIDTH,
} from '../constants/virtual-grid';
import { getColumnCountForMinWidth } from './card-grid';

const getFavColumns = (width: number): number =>
  getColumnCountForMinWidth(width, FAVORITE_CARD_MIN_WIDTH, FAVORITE_CARD_GAP);

/* The original window breakpoints, kept for callers that pass no container. */
const getWindowFavColumns = (width: number): number => {
  if (width >= 1024) return 4;
  if (width >= 640) return 2;
  return 1;
};

/**
 * Returns the column count for the Favorites grid. With `containerRef`: as
 * many cards of at least 360 px (`FAVORITE_CARD_MIN_WIDTH`), 20 px apart, as
 * fit in the width of its element, never fewer than one. Without it: the
 * window breakpoints, ≥1024 px → 4, ≥640 px → 2, else 1.
 */
export const useFavColumns = (
  containerRef?: RefObject<HTMLElement | null>,
): number => {
  const [width, setWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 0,
  );

  /* Measured before paint, so the first frame already has its columns. */
  useLayoutEffect(() => {
    const element = containerRef?.current;
    if (element == null) {
      const handleResize = () => setWidth(window.innerWidth);
      handleResize();
      window.addEventListener('resize', handleResize);
      return () => window.removeEventListener('resize', handleResize);
    }

    const update = () => {
      /* A hidden strip has no width; keep the last columns until it shows. */
      if (element.clientWidth > 0) setWidth(element.clientWidth);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [containerRef]);

  return containerRef == null
    ? getWindowFavColumns(width)
    : getFavColumns(width);
};
