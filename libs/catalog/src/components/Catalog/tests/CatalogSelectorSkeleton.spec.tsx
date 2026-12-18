import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CatalogSelectorSkeleton } from '../CatalogSelectorSkeleton';

/* The kit shimmer marks a loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () =>
  Array.from(document.querySelectorAll('[aria-busy="true"]')); // eslint-disable-line testing-library/no-node-access

describe('CatalogSelectorSkeleton', () => {
  it('draws the results placeholders in one loading region and announces the English default', () => {
    render(<CatalogSelectorSkeleton />);

    expect(getBusyRegions()).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Loading catalog');
  });

  it('announces labels.loadingLabel', () => {
    render(
      <CatalogSelectorSkeleton labels={{ loadingLabel: 'Chargement…' }} />,
    );

    expect(screen.getByRole('status').textContent).toBe('Chargement…');
  });

  it('mounts its live region before the announcement, which waits for isLoadingAnnounced', () => {
    const { rerender } = render(
      <CatalogSelectorSkeleton isLoadingAnnounced={false} />,
    );
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');

    rerender(<CatalogSelectorSkeleton isLoadingAnnounced />);

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Loading catalog');
  });

  it('holds the toolbar and tab rows of the loaded catalog without exposing their controls', () => {
    render(<CatalogSelectorSkeleton />);

    expect(screen.queryByRole('search')).toBeNull();
    expect(screen.getByRole('search', { hidden: true })).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('tablist', { hidden: true })).toBeTruthy();
  });

  it('holds no tab row for a single-type catalog', () => {
    render(<CatalogSelectorSkeleton isTabRowHeld={false} />);

    expect(screen.getByRole('search', { hidden: true })).toBeTruthy();
    expect(screen.queryByRole('tablist', { hidden: true })).toBeNull();
  });

  it('draws no Favorites skeleton by default', () => {
    render(<CatalogSelectorSkeleton />);

    expect(screen.queryByText('Your favorites')).toBeNull();
  });

  it('draws the Favorites skeleton under its heading as a loading region of its own, announced once', () => {
    render(
      <CatalogSelectorSkeleton
        isFavoritesLoading
        labels={{ favoritesTitle: 'Mes favoris' }}
      />,
    );

    expect(screen.getByText('Mes favoris')).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(2);
    expect(
      screen
        .getAllByRole('status')
        .filter((region) => region.textContent === 'Loading catalog'),
    ).toHaveLength(1);
  });

  it('gives the timing class to every loading region', () => {
    render(
      <CatalogSelectorSkeleton
        isFavoritesLoading
        placeholderClassName="timing-class"
      />,
    );

    /* The timing class is CSS-level: it hides the placeholders during the host's delay. */
    const timedRegions = getBusyRegions().filter(
      // eslint-disable-next-line testing-library/no-node-access
      (region) => region.closest('.timing-class') != null,
    );
    expect(timedRegions).toHaveLength(2);
  });

  it('caps a full-width skeleton at the 1600 px column of the loaded catalog', () => {
    const { rerender } = render(<CatalogSelectorSkeleton isFullWidth />);
    /* The cap is a layout class with no role of its own. */
    const cappedColumn = () =>
      getBusyRegions()[0]?.closest('.max-w-\\[1600px\\]'); // eslint-disable-line testing-library/no-node-access

    expect(cappedColumn()).toBeTruthy();

    rerender(<CatalogSelectorSkeleton />);

    expect(cappedColumn()).toBeNull();
  });
});
