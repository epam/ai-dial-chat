import { startTransition, useCallback, useState } from 'react';
import { CatalogViewMode } from '../../../types/view-mode';

/** Whether the list view's table is mounted, and if so whether it is only prepared (hidden) or shown. */
export enum ListMountState {
  Unmounted = 'unmounted',
  Prepared = 'prepared',
  Shown = 'shown',
}

interface UseCatalogViewModeParams {
  initialViewMode: CatalogViewMode;
  /** True once results are shown and non-empty, so there is a list worth preparing. */
  canPrepareList: boolean;
}

/**
 * Grid/list view mode, with the list table mounted lazily: prepared when the
 * user reaches for the toggle, shown on the first switch to the list, and
 * kept mounted afterwards so switching back and forth is instant.
 */
export const useCatalogViewMode = ({
  initialViewMode,
  canPrepareList,
}: UseCatalogViewModeParams) => {
  const [viewMode, setViewMode] = useState<CatalogViewMode>(initialViewMode);
  const [listMountState, setListMountState] = useState(
    initialViewMode === CatalogViewMode.Cards
      ? ListMountState.Shown
      : ListMountState.Unmounted,
  );

  /*
   * Mount the hidden list table when the user reaches for the view toggle,
   * so the first list-view click can reveal an existing instance. Preparing
   * it during idle time right after load mounted AG Grid inside the page-load
   * window: on /catalog that was a ~1 s long task and most of the page's
   * Total Blocking Time, paid by every visitor whether or not they ever
   * opened the list. The transition lets the click itself take priority.
   */
  const handleViewModeIntent = useCallback(() => {
    if (!canPrepareList) return;
    startTransition(() => {
      setListMountState((state) =>
        state === ListMountState.Unmounted ? ListMountState.Prepared : state,
      );
    });
  }, [canPrepareList]);

  const handleViewModeChange = useCallback((mode: CatalogViewMode) => {
    if (mode === CatalogViewMode.Cards) setListMountState(ListMountState.Shown);
    setViewMode(mode);
  }, []);

  return {
    viewMode,
    listMountState,
    handleViewModeIntent,
    handleViewModeChange,
  };
};
