import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CatalogViewMode } from '../../../../types/view-mode';
import { ListMountState, useCatalogViewMode } from '../useCatalogViewMode';

const render = (initialViewMode: CatalogViewMode, canPrepareList: boolean) =>
  renderHook(
    (props: { canPrepareList: boolean }) =>
      useCatalogViewMode({ initialViewMode, ...props }),
    { initialProps: { canPrepareList } },
  );

describe('useCatalogViewMode', () => {
  it('starts in grid view with the list unmounted', () => {
    const { result } = render(CatalogViewMode.Grid, true);

    expect(result.current.viewMode).toBe(CatalogViewMode.Grid);
    expect(result.current.listMountState).toBe(ListMountState.Unmounted);
  });

  it('starts with the list shown when the initial view is the list', () => {
    const { result } = render(CatalogViewMode.Cards, false);

    expect(result.current.listMountState).toBe(ListMountState.Shown);
  });

  it('prepares the list on intent only when there is a list to prepare', () => {
    const { result, rerender } = render(CatalogViewMode.Grid, false);

    act(() => result.current.handleViewModeIntent());
    expect(result.current.listMountState).toBe(ListMountState.Unmounted);

    rerender({ canPrepareList: true });
    act(() => result.current.handleViewModeIntent());
    expect(result.current.listMountState).toBe(ListMountState.Prepared);
  });

  it('shows the list on the first switch and keeps it mounted after switching back', () => {
    const { result } = render(CatalogViewMode.Grid, true);

    act(() => result.current.handleViewModeChange(CatalogViewMode.Cards));
    expect(result.current.viewMode).toBe(CatalogViewMode.Cards);
    expect(result.current.listMountState).toBe(ListMountState.Shown);

    act(() => result.current.handleViewModeChange(CatalogViewMode.Grid));
    expect(result.current.viewMode).toBe(CatalogViewMode.Grid);
    expect(result.current.listMountState).toBe(ListMountState.Shown);
  });

  it('does not downgrade a shown list on a later intent', () => {
    const { result } = render(CatalogViewMode.Cards, true);

    act(() => result.current.handleViewModeIntent());

    expect(result.current.listMountState).toBe(ListMountState.Shown);
  });
});
