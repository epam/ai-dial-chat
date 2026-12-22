import { DESKTOP_BREAKPOINT_PX } from '@epam/ai-dial-chat-shared';
import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import {
  CARD_HEIGHT,
  CARD_ROW_GAP,
  CONTENT_MAX_WIDTH,
  FULL_WIDTH_CONTENT_MAX_WIDTH,
} from '../constants/virtual-grid';
import { getColumnCount } from './card-grid';
import { getScrollParent } from './scroll-window';

interface VirtualizerState {
  startRow: number;
  endRow: number;
  columnCount: number;
}

/** Return value of `useScrollVirtualizer`. */
export interface ScrollVirtualizerResult {
  /** Attach to the container element that wraps all rows. */
  containerRef: RefObject<HTMLDivElement | null>;
  /** Index of the first row to render (inclusive). */
  startRow: number;
  /** Index of the last row to render (exclusive). */
  endRow: number;
  /** Number of cards per row derived from the container width. */
  columnCount: number;
  /** Total number of rows for all items. */
  rowCount: number;
  /** Total pixel height of the full (un-windowed) content area. */
  totalHeight: number;
}

/** Options for `useScrollVirtualizer`. */
export interface ScrollVirtualizerOptions {
  /** Rows kept rendered beyond each edge of the viewport. Defaults to `3`. */
  overscan?: number;
  /**
   * Set when the grid renders in the full-width layout: columns are as many
   * `CARD_MIN_WIDTH` cards as fit, and the first-paint guess uses the
   * `FULL_WIDTH_CONTENT_MAX_WIDTH` cap. Defaults to `false`.
   */
  isFullWidth?: boolean;
  /** Height of one card in px; a row is this plus the row gap. Defaults to `CARD_HEIGHT`. */
  cardHeight?: number;
}

/**
 * Virtualizes a card grid driven by the nearest scrollable ancestor; returns
 * row window, column count, and total height.
 */
export const useScrollVirtualizer = (
  itemCount: number,
  {
    overscan = 3,
    isFullWidth = false,
    cardHeight = CARD_HEIGHT,
  }: ScrollVirtualizerOptions = {},
): ScrollVirtualizerResult => {
  const rowHeight = cardHeight + CARD_ROW_GAP;
  const containerRef = useRef<HTMLDivElement>(null);

  const [state, setState] = useState<VirtualizerState>(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1440;
    /*
     * Approximate the grid container width: available width minus the sidebar
     * (60 px on desktop) and 64 px horizontal padding (px-8 × 2), capped at
     * CONTENT_MAX_WIDTH, or at FULL_WIDTH_CONTENT_MAX_WIDTH when the grid spans the full width.
     */
    /*
     * The sidebar renders only from the desktop boundary up — the width is
     * single-sourced from chat-shared's breakpoint constants so the grid
     * math and the layout branches agree on the band.
     */
    const sidebarWidth = w >= DESKTOP_BREAKPOINT_PX ? 60 : 0;
    const available = Math.max(0, w - sidebarWidth);
    const approxContainer =
      Math.min(
        isFullWidth ? FULL_WIDTH_CONTENT_MAX_WIDTH : CONTENT_MAX_WIDTH,
        available,
      ) - 64;
    const cols = getColumnCount(approxContainer, isFullWidth);
    const rows = Math.ceil(itemCount / cols);
    /*
     * Size the first window from the viewport, not a fixed 12 rows: every
     * card runs the markdown pipeline on mount, and 12 rows (36 cards at 3
     * columns) put roughly twice the cards a 768 px viewport can show into
     * the first render's long task. The effect below corrects the window
     * once the real scroll viewport is measured.
     */
    const viewportRows =
      typeof window !== 'undefined'
        ? Math.ceil(window.innerHeight / rowHeight)
        : 4;
    return {
      startRow: 0,
      endRow: Math.min(rows, viewportRows + overscan),
      columnCount: cols,
    };
  });

  /* Measure before paint so loading placeholders and resolved cards use the same columns on reveal. */
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scrollEl = getScrollParent(container.parentElement);

    const update = () => {
      const containerWidth = container.clientWidth;
      const viewportHeight = scrollEl.clientHeight;
      /*
       * Catalog keeps both views mounted. A hidden grid has zero width;
       * preserve its rows and columns so revealing it does not rebuild
       * every card from a temporary single-column layout.
       */
      if (containerWidth === 0 || viewportHeight === 0) return;

      const containerRect = container.getBoundingClientRect();
      const scrollElRect = scrollEl.getBoundingClientRect();

      const cols = getColumnCount(containerWidth, isFullWidth);
      const rows = Math.ceil(itemCount / cols);

      // Pixels of the container that have scrolled above the viewport top.
      const scrolledPast = Math.max(0, scrollElRect.top - containerRect.top);
      const firstVisibleRow = Math.floor(scrolledPast / rowHeight);
      const lastVisibleRow = Math.floor(
        (scrolledPast + viewportHeight - 1) / rowHeight,
      );
      /*
       * Overscan each edge from the visible rows. Deriving the end from the
       * clamped start added the unused top overscan below the viewport too,
       * so at the top of the list the grid mounted `2 * overscan` extra rows.
       */
      const startRow = Math.max(0, firstVisibleRow - overscan);
      const endRow = Math.min(rows, lastVisibleRow + 1 + overscan);

      setState((previous) =>
        previous.startRow === startRow &&
        previous.endRow === endRow &&
        previous.columnCount === cols
          ? previous
          : { startRow, endRow, columnCount: cols },
      );
    };

    scrollEl.addEventListener('scroll', update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(container);
    ro.observe(scrollEl);
    update();

    return () => {
      scrollEl.removeEventListener('scroll', update);
      ro.disconnect();
    };
  }, [itemCount, overscan, rowHeight, isFullWidth]);

  const rowCount = Math.ceil(itemCount / state.columnCount);

  return {
    containerRef,
    startRow: state.startRow,
    endRow: state.endRow,
    columnCount: state.columnCount,
    rowCount,
    totalHeight: rowCount * rowHeight,
  };
};
