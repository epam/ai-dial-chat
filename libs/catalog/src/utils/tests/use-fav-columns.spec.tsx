import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useFavColumns } from '../use-fav-columns';

describe('useFavColumns', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fits 360 px cards in the width of the container element', () => {
    const element = document.createElement('section');
    vi.spyOn(element, 'clientWidth', 'get').mockReturnValue(1520);

    const { result } = renderHook(() => useFavColumns({ current: element }));

    expect(result.current).toBe(4);
  });

  it('drops to fewer columns in a narrower container', () => {
    const element = document.createElement('section');
    vi.spyOn(element, 'clientWidth', 'get').mockReturnValue(1100);

    const { result } = renderHook(() => useFavColumns({ current: element }));

    expect(result.current).toBe(2);
  });

  it.each([
    [1280, 4],
    [1024, 4],
    [800, 2],
    [640, 2],
    [360, 1],
  ])(
    'keeps the window breakpoints without a container (%i px → %i)',
    (windowWidth, columns) => {
      vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(windowWidth);

      const { result } = renderHook(() => useFavColumns());

      expect(result.current).toBe(columns);
    },
  );
});
