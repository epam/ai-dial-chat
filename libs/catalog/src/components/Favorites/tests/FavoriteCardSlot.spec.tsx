import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CATALOG_CLASS } from '../../../constants/public-class-names';
import type { CatalogFavoriteCardRenderProps } from '../../../models/card-props';
import type { CatalogItem } from '../../../models/catalog-item';
import { FavoriteCardSlot } from '../FavoriteCardSlot';

const item: CatalogItem = {
  id: 'agent-1',
  type: CatalogEntityType.Agent,
  name: 'Research Agent',
  version: '1.0',
  description: '',
  topics: [],
  folder: [],
  lastUsed: '',
};

/** A host card that exposes what it received as accessible controls and text. */
const HostCard = ({
  item: cardItem,
  isSelected,
  isStarred,
  isLeaving,
  isFavoriteVisible,
  onToggleFavorite,
  onClick,
}: CatalogFavoriteCardRenderProps) => (
  <article aria-label={`Host ${cardItem.name}`}>
    {onClick && (
      <button type="button" onClick={onClick}>
        Open
      </button>
    )}
    {onToggleFavorite && (
      <button
        type="button"
        aria-pressed={isStarred}
        onClick={() => onToggleFavorite(!isStarred)}
      >
        Star
      </button>
    )}
    <span>{`selected:${isSelected}`}</span>
    <span>{`leaving:${isLeaving}`}</span>
    <span>{`starVisible:${isFavoriteVisible}`}</span>
    <span className="inner-animated">inner</span>
  </article>
);

const renderFavoriteCard = (props: CatalogFavoriteCardRenderProps) => (
  <HostCard {...props} />
);

const renderSlot = (
  props: Partial<Parameters<typeof FavoriteCardSlot>[0]> = {},
) => {
  const onToggleFavorite = vi.fn();
  const onItemClick = vi.fn();
  render(
    <FavoriteCardSlot
      item={item}
      renderFavoriteCard={renderFavoriteCard}
      onToggleFavorite={onToggleFavorite}
      onItemClick={onItemClick}
      {...props}
    />,
  );
  return { onToggleFavorite, onItemClick };
};

const getCell = () =>
  // eslint-disable-next-line testing-library/no-node-access
  screen.getByLabelText('Host Research Agent').parentElement as HTMLElement;

describe('FavoriteCardSlot', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('draws the host card inside a cell that carries the strip hooks', () => {
    renderSlot();

    const cell = getCell();
    expect(cell.dataset.cardId).toBe('agent-1');
    expect(cell.classList).toContain(CATALOG_CLASS.favoriteCard);
  });

  it('passes the selected state to the host card', () => {
    renderSlot({ isSelected: true });

    expect(screen.getByText('selected:true')).toBeTruthy();
  });

  it('opens the item through onClick', async () => {
    const { onItemClick } = renderSlot();

    await userEvent.click(screen.getByRole('button', { name: 'Open' }));

    expect(onItemClick).toHaveBeenCalledWith(item);
  });

  it('gives the card no onClick when the strip has no click handler', () => {
    renderSlot({ onItemClick: undefined });

    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
  });

  it('offers no star when the visibility rule hides it', () => {
    renderSlot({ isFavoriteVisible: () => false });

    expect(screen.queryByRole('button', { name: 'Star' })).toBeNull();
    expect(screen.getByText('starVisible:false')).toBeTruthy();
  });

  it('reports the unstar only after the cell fades out', async () => {
    const { onToggleFavorite } = renderSlot();

    await userEvent.click(screen.getByRole('button', { name: 'Star' }));

    expect(screen.getByText('leaving:true')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Star' }).getAttribute('aria-pressed'),
    ).toBe('false');
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    expect(getCell().className).toMatch(/cardLeaving/);
    expect(onToggleFavorite).not.toHaveBeenCalled();

    fireEvent.animationEnd(getCell());

    expect(onToggleFavorite).toHaveBeenCalledWith('agent-1', false);
  });

  it('ignores an animation that ends inside the host card', async () => {
    const { onToggleFavorite } = renderSlot();

    await userEvent.click(screen.getByRole('button', { name: 'Star' }));
    fireEvent.animationEnd(screen.getByText('inner'));

    expect(onToggleFavorite).not.toHaveBeenCalled();
  });

  it('reports a star at once', () => {
    const onToggleFavorite = vi.fn();
    const renderStarCard = ({
      onToggleFavorite: toggle,
    }: CatalogFavoriteCardRenderProps) => (
      <button type="button" onClick={() => toggle?.(true)}>
        Add star
      </button>
    );
    render(
      <FavoriteCardSlot
        item={item}
        renderFavoriteCard={renderStarCard}
        onToggleFavorite={onToggleFavorite}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Add star' }));

    expect(onToggleFavorite).toHaveBeenCalledWith('agent-1', true);
  });
});
