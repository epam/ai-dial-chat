/*
 * Layout classes of the rows `Catalog` stacks in its scroll body. The
 * selector-mode loading layout (`CatalogSelectorSkeleton`) is built from the
 * same ones, so it holds every row at the loaded catalog's position.
 */

/** Root of the catalog: a column that fills its host. */
export const CATALOG_ROOT_LAYOUT_CLASS =
  'relative flex size-full min-h-0 flex-1 flex-col';

/** Scroll body under the page heading, holding Favorites, the toolbar, the tabs and the results. */
export const CATALOG_SCROLL_BODY_CLASS =
  'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto';

/**
 * Inline padding of the details panel's sections: 24px unless the host sets
 * `--cat-details-padding-inline` (for example on `.dial-catalog-details-panel`
 * in a media query). The library never sets the variable.
 */
export const DETAILS_PADDING_INLINE_CLASS =
  'px-[var(--cat-details-padding-inline,1.5rem)]';

/** Column inside the scroll body holding Favorites, the toolbar, the tabs and the results; fills the body's height so the results slot can grow. */
export const CONTENT_COLUMN_CLASS = 'flex w-full min-w-0 flex-1 flex-col';

/*
 * Tailwind's JIT cannot scan a variable, so the cap is a literal here and
 * `FULL_WIDTH_CONTENT_MAX_WIDTH` in `constants/virtual-grid.ts` — which the
 * virtualizer reads to guess the column count. Change both together.
 */
/** Width cap of the heading row and the content column when the catalog is full width: centered, at most 1600 px. */
export const FULL_WIDTH_CONTENT_CAP_CLASS = 'mx-auto max-w-[1600px]';

/** Row around the Favorites strip. */
export const FAVORITES_ROW_CLASS = 'w-full px-4 desktop:px-8';

/** Row around the toolbar. */
export const TOOLBAR_ROW_CLASS = 'w-full pt-6 desktop:px-4';

/*
 * `flex-1`, not `min-h-full`: 100% of the scroll body plus the
 * Favorites/Toolbar/Tabs above it always overflowed, so a lone result still
 * showed a scrollbar (#9325).
 */
/** Results slot, holding the results skeleton and the results; `relative` and unpadded for the crossfade. */
export const RESULTS_SLOT_CLASS = 'relative w-full flex-1';

/*
 * Tailwind's JIT cannot scan a variable, so the cap is a literal here and
 * `CONTENT_MAX_WIDTH` in `constants/virtual-grid.ts` — which the virtualizer
 * reads to guess the column count. Change both together.
 */
/** Width cap of the results slot unless the catalog is full width. */
export const RESULTS_WIDTH_CAP_CLASS = 'mx-auto max-w-[1180px]';

/** Padding of the Browse results; the skeleton and the results each carry it, so their slot stays unpadded for the crossfade. */
export const RESULTS_PADDING_CLASS = 'px-4 py-6 desktop:px-8';
