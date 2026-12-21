import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SKELETON_ROW_COUNT } from '../../../constants/virtual-grid';
import { CardGridSkeleton } from '../CardGridSkeleton';

const observers = new Set<() => void>();
let containerWidth = 1100;

/* CSS grid columns have no semantic representation, so these layout assertions inspect the inline style. */
const getSkeletonGrid = (container: HTMLElement): HTMLElement => {
  // eslint-disable-next-line testing-library/no-node-access
  const grid = container.querySelector<HTMLElement>(
    '[style*="grid-template-columns"]',
  );
  if (grid == null) throw new Error('Skeleton grid is missing');
  return grid;
};

const resize = (width: number) => {
  containerWidth = width;
  act(() => observers.forEach((callback) => callback()));
};

describe('CardGridSkeleton', () => {
  beforeEach(() => {
    containerWidth = 1100;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
      () => containerWidth,
    );
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(768);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly callback: () => void) {
          observers.add(callback);
        }
        observe() {
          /* The supplied callback is triggered by resize(). */
        }
        disconnect() {
          observers.delete(this.callback);
        }
      },
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    observers.clear();
  });

  // Full width: as many 372 px cards, 20 px apart, as fit.
  it.each([
    { viewport: 360, width: 328, columns: 1 },
    { viewport: 650, width: 618, columns: 1 },
    { viewport: 900, width: 868, columns: 2 },
    { viewport: 1024, width: 992, columns: 2 },
    { viewport: 1280, width: 1156, columns: 3 },
    { viewport: 1920, width: 1796, columns: 4 },
    { viewport: 1920, width: 1116, columns: 2 },
    // 1920 px with the expanded sidebar: the 1600 px column minus its padding.
    { viewport: 1920, width: 1520, columns: 3 },
  ])(
    'uses $columns columns for a $width-pixel container at a $viewport-pixel viewport',
    ({ viewport, width, columns }) => {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(viewport);
      containerWidth = width;
      const { container } = render(<CardGridSkeleton isFullWidth />);
      const grid = getSkeletonGrid(container);

      expect(grid.style.gridTemplateColumns).toBe(
        `repeat(${columns}, minmax(0, 1fr))`,
      );
      // eslint-disable-next-line testing-library/no-node-access
      expect(grid.childElementCount).toBe(columns * SKELETON_ROW_COUNT);
    },
  );

  it('updates the columns when the container resizes without a viewport change', () => {
    const { container } = render(<CardGridSkeleton />);
    const grid = getSkeletonGrid(container);

    resize(360);
    expect(grid.style.gridTemplateColumns).toBe('repeat(1, minmax(0, 1fr))');
    resize(900);
    expect(grid.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
    resize(1300);
    expect(grid.style.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
  });

  it('honors a column count supplied by the loaded grid without measuring the container', () => {
    const { container } = render(<CardGridSkeleton columnCount={2} />);
    const grid = getSkeletonGrid(container);

    expect(observers.size).toBe(0);
    resize(1300);
    expect(grid.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
  });

  it('draws every card in one loading region that takes the caller’s timing class', () => {
    const { container } = render(<CardGridSkeleton className="timing-class" />);
    /* The kit shimmer marks the loading region `aria-busy`; it has no role or text of its own. */
    // eslint-disable-next-line testing-library/no-node-access
    const regions = document.querySelectorAll('[aria-busy="true"]');

    expect(regions).toHaveLength(1);
    /* The caller's class is CSS-level: it hides the region during the caller's delay. */
    expect(regions[0].classList.contains('timing-class')).toBe(true);
    expect(regions[0].contains(getSkeletonGrid(container))).toBe(true);
  });

  it('announces the label once for the whole grid', () => {
    render(<CardGridSkeleton loadingLabel="Loading catalog" />);

    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('Loading catalog');
  });
});
