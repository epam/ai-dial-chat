import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CatalogItem } from '../../../../models/catalog-item';
import { useCatalogFavoritesStrip } from '../useCatalogFavoritesStrip';

/* The skeleton timing is the kit's concern; here it is driven directly. */
const timing = vi.hoisted(() => ({
  showPlaceholder: false,
  showContent: true,
  showSkeleton: false,
}));

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  useSkeletonTiming: () => ({
    ...timing,
    placeholderClassName: '',
    contentClassName: '',
  }),
}));

const makeItem = (id: string, flags: Partial<CatalogItem> = {}) =>
  ({
    id,
    type: CatalogEntityType.Agent,
    name: id,
    version: '1',
    lastUsed: '',
    description: '',
    topics: [],
    ...flags,
  }) as CatalogItem;

type Params = Parameters<typeof useCatalogFavoritesStrip>[0];

const render = (initial: Partial<Params>) =>
  renderHook(
    (props: Partial<Params>) =>
      useCatalogFavoritesStrip({
        favorites: [],
        isFavoritesLoading: false,
        isReadonly: false,
        skeletonDelay: undefined,
        ...props,
      }),
    { initialProps: initial },
  );

describe('useCatalogFavoritesStrip', () => {
  beforeEach(() => {
    timing.showPlaceholder = false;
    timing.showContent = true;
    timing.showSkeleton = false;
  });

  it('drops hidden favorites', () => {
    const { result } = render({
      favorites: [makeItem('a'), makeItem('b', { isHidden: true })],
    });

    expect(result.current.favorites.map((item) => item.id)).toEqual(['a']);
    expect(result.current.isFavoritesVisible).toBe(true);
  });

  it('hides the strip when there are no favorites and nothing is loading', () => {
    const { result } = render({});

    expect(result.current.isFavoritesVisible).toBe(false);
  });

  it('stays mounted and leaving after the last favorite is removed, until the exit completes', () => {
    const { result, rerender } = render({ favorites: [makeItem('a')] });

    rerender({ favorites: [] });

    expect(result.current.isFavoritesLeaving).toBe(true);
    expect(result.current.isFavoritesVisible).toBe(true);

    act(() => result.current.handleFavoritesExitComplete());

    expect(result.current.isFavoritesLeaving).toBe(false);
    expect(result.current.isFavoritesVisible).toBe(false);
  });

  it('marks a skeleton hand-off when favorites replace the placeholder', () => {
    timing.showPlaceholder = true;
    timing.showContent = false;
    const { result, rerender } = render({ isFavoritesLoading: true });
    expect(result.current.isFavoritesVisible).toBe(true);

    timing.showPlaceholder = false;
    timing.showContent = true;
    rerender({ isFavoritesLoading: false, favorites: [makeItem('a')] });

    expect(result.current.isFavoritesSkeletonHandoff).toBe(true);
  });

  it('does not mark a hand-off when the placeholder ends with no favorites', () => {
    timing.showPlaceholder = true;
    const { result, rerender } = render({ isFavoritesLoading: true });

    timing.showPlaceholder = false;
    rerender({ isFavoritesLoading: false });

    expect(result.current.isFavoritesSkeletonHandoff).toBe(false);
  });

  it('never shows the strip in a read-only catalog', () => {
    const { result } = render({
      favorites: [makeItem('a')],
      isReadonly: true,
    });

    expect(result.current.isFavoritesVisible).toBe(false);
  });
});
