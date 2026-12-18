import { type RefObject, useLayoutEffect, useState } from 'react';
import {
  FAVORITE_CARD_GAP,
  FAVORITE_CARD_MIN_WIDTH,
} from '../constants/virtual-grid';
import { getColumnCountForMinWidth } from './card-grid';

const getFavColumns = (width: number): number =>
  getColumnCountForMinWidth(width, FAVORITE_CARD_MIN_WIDTH, FAVORITE_CARD_GAP);

/** Returns the column count for the Favorites grid: as many cards of at least 360 px (`FAVORITE_CARD_MIN_WIDTH`), 20 px apart, as fit in the width of `containerRef`'s element, or of the window without one. Never fewer than one. */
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

  return getFavColumns(width);
};
