import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARD_HEIGHT, CARD_ROW_GAP } from '../../../constants/virtual-grid';
import type { CatalogCardRenderProps } from '../../../models/card-props';
import type { CatalogItem } from '../../../models/catalog-item';
import { CardGrid } from '../CardGrid';

vi.mock('../Card', () => ({
  Card: ({ item }: { item: CatalogItem }) => <div>builtin-{item.name}</div>,
}));

const buildItem = (id: string): CatalogItem => ({
  id,
  type: CatalogEntityType.Model,
  name: id,
  version: '1',
  description: '',
  lastUsed: '',
  folder: [],
  topics: [],
});

const items = [buildItem('alpha'), buildItem('beta')];

describe('CardGrid', () => {
  it('renders the built-in card for every item when renderCard is not passed', () => {
    render(<CardGrid items={items} />);

    expect(screen.getByText('builtin-alpha')).toBeTruthy();
    expect(screen.getByText('builtin-beta')).toBeTruthy();
  });

  describe('renderCard', () => {
    it('renders its result in place of the built-in card for every item', () => {
      render(
        <CardGrid
          items={items}
          renderCard={({ item }) => <div>host-{item.name}</div>}
        />,
      );

      expect(screen.getByText('host-alpha')).toBeTruthy();
      expect(screen.getByText('host-beta')).toBeTruthy();
      expect(screen.queryByText('builtin-alpha')).toBeNull();
    });

    it('hands each card its favorite state and a toggle bound to the item', async () => {
      const onToggleFavorite = vi.fn();
      const renderCard = ({
        item,
        isStarred,
        onToggleFavorite: toggle,
      }: CatalogCardRenderProps) => (
        <button
          type="button"
          aria-pressed={isStarred}
          onClick={() => toggle?.(!isStarred)}
        >
          star-{item.name}
        </button>
      );
      render(
        <CardGrid
          items={[{ ...buildItem('alpha'), isStarred: true }]}
          onItemClick={vi.fn()}
          onToggleFavorite={onToggleFavorite}
          renderCard={renderCard}
        />,
      );

      const star = screen.getByRole('button', { name: 'star-alpha' });
      expect(star.getAttribute('aria-pressed')).toBe('true');
      await userEvent.click(star);

      expect(onToggleFavorite).toHaveBeenCalledWith('alpha', false);
    });

    it('offers no toggle when the favorites rule hides the star', () => {
      const renderCard = vi.fn(({ item }: CatalogCardRenderProps) => (
        <div>host-{item.name}</div>
      ));
      render(
        <CardGrid
          items={items}
          onItemClick={vi.fn()}
          onToggleFavorite={vi.fn()}
          isFavoriteVisible={(item) => item.id !== 'beta'}
          renderCard={renderCard}
        />,
      );

      expect(renderCard).toHaveBeenCalledWith(
        expect.objectContaining({
          item: items[0],
          isFavoriteVisible: true,
          onToggleFavorite: expect.any(Function),
        }),
      );
      expect(renderCard).toHaveBeenCalledWith(
        expect.objectContaining({
          item: items[1],
          isFavoriteVisible: false,
          onToggleFavorite: undefined,
        }),
      );
    });

    it('hands each card its item, the query, selection, read-only flag and active tab', () => {
      const renderCard = vi.fn(({ item }: CatalogCardRenderProps) => (
        <div>host-{item.name}</div>
      ));
      render(
        <CardGrid
          items={items}
          onItemClick={vi.fn()}
          query="al"
          selectedItemId="beta"
          isReadonly
          activeTab={CatalogEntityType.Model}
          renderCard={renderCard}
        />,
      );

      expect(renderCard).toHaveBeenCalledWith({
        item: items[0],
        query: 'al',
        isSelected: false,
        isReadonly: true,
        activeTab: CatalogEntityType.Model,
        onClick: expect.any(Function),
        isStarred: false,
        isFavoriteVisible: false,
        onToggleFavorite: undefined,
      });
      expect(renderCard).toHaveBeenCalledWith(
        expect.objectContaining({ item: items[1], isSelected: true }),
      );
    });

    it('opens the item through onItemClick when the card calls onClick', async () => {
      const onItemClick = vi.fn();
      render(
        <CardGrid
          items={items}
          onItemClick={onItemClick}
          renderCard={({ item, onClick }) => (
            <button onClick={onClick}>open-{item.name}</button>
          )}
        />,
      );

      await userEvent.click(screen.getByRole('button', { name: 'open-beta' }));

      expect(onItemClick).toHaveBeenCalledWith(items[1]);
    });

    it('gives the card no onClick when the grid has no click handler', () => {
      const renderCard = vi.fn(({ item }: CatalogCardRenderProps) => (
        <div>host-{item.name}</div>
      ));
      render(<CardGrid items={items} renderCard={renderCard} />);

      expect(renderCard.mock.calls[0][0].onClick).toBeUndefined();
    });
  });

  describe('loading', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      /* jsdom has no layout; the virtualizer needs a measured container and scroll viewport. */
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(
        1100,
      );
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(
        768,
      );
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('keeps the loading region mounted before announcing and hides stale cards', () => {
      const { rerender } = render(<CardGrid items={items} isLoading={false} />);
      const region = screen.getByRole('status');
      rerender(<CardGrid items={items} isLoading />);

      expect(region.textContent).toBe('');
      expect(screen.queryByText('builtin-alpha')).toBeNull();
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      expect(screen.getByText('Loading…')).toBe(region);
    });

    it('mounts no loading region when the host leaves isLoading unset', () => {
      render(<CardGrid items={items} />);

      expect(screen.queryByRole('status')).toBeNull();
    });

    it('reveals a fast response without announcing loading', () => {
      const { rerender } = render(<CardGrid items={[]} isLoading />);
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
      rerender(<CardGrid items={items} />);

      expect(screen.queryByText('Loading…')).toBeNull();
      expect(screen.getByText('builtin-alpha')).toBeTruthy();
    });

    it('waits for the shown skeleton minimum duration before revealing cards', () => {
      const { rerender } = render(<CardGrid items={[]} isLoading />);
      act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
      rerender(<CardGrid items={items} />);

      act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
      expect(screen.queryByText('builtin-alpha')).toBeNull();
      act(() => vi.advanceTimersByTime(1));
      expect(screen.getByText('builtin-alpha')).toBeTruthy();
      expect(screen.queryByText('Loading…')).toBeNull();
    });
  });

  describe('cardHeight', () => {
    /*
     * The row's inline height is the only trace of the allotted size, so this
     * asserts a style attribute rather than a semantic query.
     */
    const getRowHeight = (name: string): string | undefined =>
      // eslint-disable-next-line testing-library/no-node-access
      screen.getByText(name).closest<HTMLElement>('div.absolute')?.style.height;

    it('allots the default card height plus the row gap to each row', () => {
      render(<CardGrid items={items} />);

      expect(getRowHeight('builtin-alpha')).toBe(
        `${CARD_HEIGHT + CARD_ROW_GAP}px`,
      );
    });

    it('allots a given card height plus the row gap to each row', () => {
      render(<CardGrid items={items} cardHeight={180} />);

      expect(getRowHeight('builtin-alpha')).toBe(`${180 + CARD_ROW_GAP}px`);
    });
  });
});
