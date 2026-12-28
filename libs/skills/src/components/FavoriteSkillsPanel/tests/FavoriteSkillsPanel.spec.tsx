import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SKILLS_CLASS } from '../../../constants/public-class-names';
import type { FavoriteSkillItem } from '../../../models/favorite-skill-item';
import type { FavoriteSkillsPanelProps } from '../../../models/favorite-skills-panel-props';
import { FavoriteSkillsPanel } from '../FavoriteSkillsPanel';

const FAVORITES: FavoriteSkillItem[] = [
  { id: 'skills/bucket/alpha', name: 'Alpha' },
  { id: 'skills/bucket/beta', name: 'Beta' },
];

const renderPanel = (props?: Partial<FavoriteSkillsPanelProps>) =>
  render(
    <FavoriteSkillsPanel
      favorites={FAVORITES}
      onSelect={vi.fn()}
      onBrowse={vi.fn()}
      onToggleFavorite={vi.fn()}
      {...props}
    />,
  );

describe('FavoriteSkillsPanel — listbox mode', () => {
  it('renders the rows as options of a listbox named by the header', () => {
    renderPanel({ listboxId: 'skills-listbox', searchQuery: '' });

    const listbox = screen.getByRole('listbox', { name: 'My Collection' });
    expect(listbox.id).toBe('skills-listbox');
    expect(screen.getByRole('option', { name: 'Alpha' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Beta' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Alpha' })).toBeNull();
  });

  it('marks only the active option as selected', () => {
    const { rerender } = renderPanel({
      listboxId: 'skills-listbox',
      searchQuery: '',
    });
    const beta = screen.getByRole('option', { name: 'Beta' });

    rerender(
      <FavoriteSkillsPanel
        favorites={FAVORITES}
        onSelect={vi.fn()}
        onBrowse={vi.fn()}
        listboxId="skills-listbox"
        searchQuery=""
        activeOptionId={beta.id}
      />,
    );

    expect(beta.getAttribute('aria-selected')).toBe('true');
    expect(
      screen
        .getByRole('option', { name: 'Alpha' })
        .getAttribute('aria-selected'),
    ).toBe('false');
  });

  it('keeps the rows tabbable and the star out of the Tab sequence', () => {
    renderPanel({ listboxId: 'skills-listbox', searchQuery: '' });

    expect(
      screen.getByRole('option', { name: 'Alpha' }).getAttribute('tabindex'),
    ).toBe('0');
    screen
      .getAllByRole('button', { name: 'Remove from favorites' })
      .forEach((star) => expect(star.getAttribute('tabindex')).toBe('-1'));
  });

  it('selects a row on click', async () => {
    const onSelect = vi.fn();
    renderPanel({ listboxId: 'skills-listbox', searchQuery: '', onSelect });

    await userEvent.click(screen.getByRole('option', { name: 'Beta' }));

    expect(onSelect).toHaveBeenCalledWith(FAVORITES[1]);
  });
});

describe('FavoriteSkillsPanel — menu mode', () => {
  it('renders the rows and Browse as menu items', () => {
    renderPanel({ isMenu: true });

    expect(screen.getByRole('menuitem', { name: 'Alpha' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Beta' })).toBeTruthy();
    expect(screen.getByRole('menuitem', { name: 'Browse' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Alpha' })).toBeNull();
  });

  it('keeps listbox mode when both isMenu and listboxId are set', () => {
    renderPanel({ isMenu: true, listboxId: 'skills-listbox', searchQuery: '' });

    expect(screen.getByRole('option', { name: 'Alpha' })).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Alpha' })).toBeNull();
  });
});

describe('FavoriteSkillsPanel — plain mode', () => {
  it('renders button rows with the star in the Tab sequence', () => {
    renderPanel();

    expect(screen.queryByRole('listbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Alpha' })).toBeTruthy();
    screen
      .getAllByRole('button', { name: 'Remove from favorites' })
      .forEach((star) => expect(star.getAttribute('tabindex')).toBeNull());
  });
});

describe('FavoriteSkillsPanel — row tooltip', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const DESCRIBED: FavoriteSkillItem[] = [
    { id: 'skills/bucket/alpha', name: 'Alpha', description: 'Alpha skill' },
  ];

  /*
   * The kit's hover listener is a native `mouseenter` on the wrapper `asChild`
   * creates; `mouseenter` does not bubble, so dispatch it on the row directly.
   */
  it('renders the description in the row tooltip when a row is hovered', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPanel({ favorites: DESCRIBED, onViewDetails: vi.fn() });

    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Alpha' }));

    expect(await screen.findByText('Alpha skill')).toBeTruthy();
  });

  it('renders no row tooltip when isRowTooltipHidden is set', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPanel({
      favorites: DESCRIBED,
      onViewDetails: vi.fn(),
      isRowTooltipHidden: true,
    });

    fireEvent.mouseEnter(screen.getByRole('button', { name: 'Alpha' }));
    await vi.advanceTimersByTimeAsync(1000);

    expect(screen.queryByText('Alpha skill')).toBeNull();
    expect(screen.queryByRole('button', { name: 'View details' })).toBeNull();
  });
});

describe('FavoriteSkillsPanel — no matches', () => {
  it('keeps the status region mounted and fills it once the search matches nothing', () => {
    const panel = (searchQuery: string) => (
      <FavoriteSkillsPanel
        favorites={FAVORITES}
        searchQuery={searchQuery}
        onSelect={vi.fn()}
        onBrowse={vi.fn()}
        onToggleFavorite={vi.fn()}
      />
    );
    const { rerender } = render(panel('al'));
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');

    rerender(panel('zzz'));

    expect(screen.getByRole('status')).toBe(status);
    expect(status.textContent).toBe('No matching skills');
  });
});

describe('FavoriteSkillsPanel — catalog skills in search mode', () => {
  const OTHERS: FavoriteSkillItem[] = [
    { id: 'skills/bucket/alchemy', name: 'Alchemy' },
    { id: 'skills/bucket/gamma', name: 'Gamma' },
  ];

  const renderSearch = (searchQuery: string) =>
    renderPanel({
      listboxId: 'skills-listbox',
      searchQuery,
      otherSkills: OTHERS,
    });

  it('lists matching catalog skills after the matching favorites', () => {
    renderSearch('al');

    expect(
      screen
        .getAllByRole('option')
        .map((option) => option.getAttribute('aria-label')),
    ).toEqual(['Alpha', 'Alchemy']);
  });

  it('finds a catalog skill that is not a favorite', () => {
    renderSearch('gam');

    expect(screen.getByRole('option', { name: 'Gamma' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Alpha' })).toBeNull();
  });

  it('shows the star only on favorite rows', () => {
    renderSearch('al');

    const stars = screen.getAllByRole('button', {
      name: 'Remove from favorites',
    });
    expect(stars).toHaveLength(1);
  });

  it('selects a catalog skill on click', async () => {
    const onSelect = vi.fn();
    renderPanel({
      listboxId: 'skills-listbox',
      searchQuery: 'gam',
      otherSkills: OTHERS,
      onSelect,
    });

    await userEvent.click(screen.getByRole('option', { name: 'Gamma' }));

    expect(onSelect).toHaveBeenCalledWith(OTHERS[1]);
  });

  it('lists every skill, favorites first, while the query is empty', () => {
    renderSearch('');

    expect(
      screen
        .getAllByRole('option')
        .map((option) => option.getAttribute('aria-label')),
    ).toEqual(['Alpha', 'Beta', 'Alchemy', 'Gamma']);
  });

  it('ignores catalog skills outside search mode', () => {
    renderPanel({ otherSkills: OTHERS });

    expect(screen.queryByRole('button', { name: 'Gamma' })).toBeNull();
  });

  it('reports no matches when neither group matches', () => {
    renderSearch('zzz');

    expect(screen.getByRole('status').textContent).toBe('No matching skills');
  });
});

describe('FavoriteSkillsPanel — public class name', () => {
  it('stamps the panel root', () => {
    renderPanel({ favorites: [], onViewDetails: vi.fn() });

    /*
     * The panel root carries no role of its own, so the assertion walks up from
     * its heading; querying *by* the class would pass with it on the wrong node.
     */
    const heading = screen.getByText('My Collection');
    // eslint-disable-next-line testing-library/no-node-access -- see above
    const root = heading.closest(`.${SKILLS_CLASS.favoritesPanel}`);
    expect(root).toBeTruthy();
  });
});
