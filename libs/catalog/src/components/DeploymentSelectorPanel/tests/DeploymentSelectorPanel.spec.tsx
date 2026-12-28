import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentProps } from 'react';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { CatalogItem } from '../../../models/catalog-item';
import { DeploymentSelectorLayout } from '../../../types/deployment-selector-layout';
import { scrollChildIntoContainerView } from '../../../utils/scroll-window';
import { DeploymentSelectorPanel } from '../DeploymentSelectorPanel';

const breakpoint = vi.hoisted(() => ({ isPhone: false }));
vi.mock('@epam/ai-dial-chat-shared', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-chat-shared')>()),
  useIsPhone: () => breakpoint.isPhone,
}));
vi.mock('../../../utils/scroll-window', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/scroll-window')>()),
  scrollChildIntoContainerView: vi.fn(),
}));

const makeItem = (id: string, type: CatalogEntityType): CatalogItem => ({
  id,
  type,
  name: id,
  version: '',
  lastUsed: '',
  description: '',
  folder: [],
  topics: [],
});

const renderPanel = (
  favorites: CatalogItem[],
  props?: Partial<ComponentProps<typeof DeploymentSelectorPanel>>,
) =>
  render(
    <DeploymentSelectorPanel
      favorites={favorites}
      onSelect={vi.fn()}
      onToggleFavorite={vi.fn()}
      onClose={vi.fn()}
      {...props}
    />,
  );

describe('DeploymentSelectorPanel', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    breakpoint.isPhone = false;
    vi.useRealTimers();
  });

  describe('DeploymentSelectorPanel — long version', () => {
    const longVersionItem = {
      ...makeItem('model-1', CatalogEntityType.Model),
      version: 'With Google Search Grounding',
    };

    it('gives the version the row width the name leaves instead of a fixed fraction of it', () => {
      renderPanel([longVersionItem]);

      const version = screen.getByText('With Google Search Grounding');
      /*
       * Asserting CSS-level layout (not text/role) has no semantic query
       * equivalent — this repo's spec conventions carve out this exact case.
       */
      expect(version.className).not.toContain('max-w-');
      expect(version.className).not.toContain('truncate');
    });

    it('wraps the version onto its own line rather than truncating it to a hover-only tooltip', () => {
      renderPanel([longVersionItem]);

      const version = screen.getByText('With Google Search Grounding');
      expect(version.className).toContain('wrap-break-word');
      /*
       * The wrap rule lives on the name+version wrapper, which the version text
       * node is the only stable handle on.
       */
      expect(version.parentElement?.className).toContain('flex-wrap');
    });

    it('keeps the whole version in the row so it is readable without hovering', () => {
      renderPanel([longVersionItem]);

      expect(
        screen.getByRole('menuitemradio', {
          name: /model-1 With Google Search Grounding/,
        }),
      ).toBeTruthy();
    });

    it('renders no version element when the item has an empty version', () => {
      renderPanel([makeItem('model-1', CatalogEntityType.Model)]);

      /*
       * Absence of the version element is only observable through the class that
       * styles it, since an empty version has no text to query by.
       */
      // eslint-disable-next-line testing-library/no-node-access
      expect(document.querySelector('.dial-tiny-text')).toBeNull();
    });
  });

  it('shows a favorited Application in the list', () => {
    renderPanel([makeItem('app-1', CatalogEntityType.Agent)]);

    expect(screen.getByRole('menuitemradio', { name: /app-1/ })).toBeTruthy();
  });

  it('shows a favorited Model in the list', () => {
    renderPanel([makeItem('model-1', CatalogEntityType.Model)]);

    expect(screen.getByRole('menuitemradio', { name: /model-1/ })).toBeTruthy();
  });

  it('shows a favorited Agent in the list', () => {
    renderPanel([makeItem('agent-1', CatalogEntityType.Agent)]);

    expect(screen.getByRole('menuitemradio', { name: /agent-1/ })).toBeTruthy();
  });

  it.each([CatalogEntityType.Toolset, CatalogEntityType.Skill])(
    'excludes a favorited %s from the list',
    (type) => {
      renderPanel([makeItem('non-talkable-1', type)]);

      expect(
        screen.queryByRole('menuitemradio', { name: /non-talkable-1/ }),
      ).toBeNull();
    },
  );

  it('excludes a favorited application listed only under Toolsets', () => {
    renderPanel([
      {
        ...makeItem('mcp-app', CatalogEntityType.Agent),
        catalogTabs: [CatalogEntityType.Toolset],
      },
    ]);

    expect(screen.queryByRole('menuitemradio', { name: /mcp-app/ })).toBeNull();
  });

  it('shows a favorited application listed under both Agents and Toolsets', () => {
    renderPanel([
      {
        ...makeItem('dual-app', CatalogEntityType.Agent),
        catalogTabs: [CatalogEntityType.Agent, CatalogEntityType.Toolset],
      },
    ]);

    expect(
      screen.getByRole('menuitemradio', { name: /dual-app/ }),
    ).toBeTruthy();
  });

  it('shows Models and Applications together', () => {
    renderPanel([
      makeItem('model-1', CatalogEntityType.Model),
      makeItem('app-1', CatalogEntityType.Agent),
      makeItem('toolset-1', CatalogEntityType.Toolset),
    ]);

    expect(screen.getByRole('menuitemradio', { name: /model-1/ })).toBeTruthy();
    expect(screen.getByRole('menuitemradio', { name: /app-1/ })).toBeTruthy();
    expect(
      screen.queryByRole('menuitemradio', { name: /toolset-1/ }),
    ).toBeNull();
  });

  describe('currently-selected (not favorited) model', () => {
    const selectedItem = makeItem('claude-opus', CatalogEntityType.Model);

    it('shows a "Currently selected" section when the selected model is not a favorite', () => {
      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)], {
        selectedId: 'claude-opus',
        selectedItem,
      });

      expect(screen.getByText('Currently selected')).toBeTruthy();
      expect(
        screen.getByRole('menuitemradio', { name: /claude-opus/ }),
      ).toBeTruthy();
    });

    it('shows a favorited selected model in its own section, not in Favorites', () => {
      renderPanel([selectedItem, makeItem('gpt-4o', CatalogEntityType.Model)], {
        selectedId: 'claude-opus',
        selectedItem,
      });

      expect(screen.getByText('Currently selected')).toBeTruthy();
      const groups = screen.getAllByRole('group');
      expect(groups[0].textContent).toContain('claude-opus');
      expect(groups[1].textContent).not.toContain('claude-opus');
      expect(
        screen.getAllByRole('menuitemradio', { name: /claude-opus/ }),
      ).toHaveLength(1);
      expect(
        screen.getAllByRole('button', { name: 'Remove from favorites' }),
      ).toHaveLength(2);
    });

    it('shows nothing extra when there is no selected item', () => {
      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)]);

      expect(screen.queryByText('Currently selected')).toBeNull();
    });

    it('hides the currently-selected row when it does not match the search query', async () => {
      const user = userEvent.setup();
      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)], {
        selectedId: 'claude-opus',
        selectedItem,
      });

      await user.type(
        screen.getByRole('textbox', { name: 'Search models, agents\u2026' }),
        'gpt',
      );

      expect(screen.queryByText('Currently selected')).toBeNull();
    });

    it('adds the currently-selected item to favorites when its star is clicked', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ delay: null });
      const onToggleFavorite = vi.fn();
      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)], {
        selectedId: 'claude-opus',
        selectedItem,
        onToggleFavorite,
      });

      await user.click(
        screen.getByRole('button', { name: 'Add to favorites' }),
      );

      await waitFor(() =>
        expect(onToggleFavorite).toHaveBeenCalledWith('claude-opus', true),
      );
    });

    it('selects the currently-selected row and closes the panel when clicked', async () => {
      const user = userEvent.setup();
      const onSelect = vi.fn();
      const onClose = vi.fn();
      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)], {
        selectedId: 'claude-opus',
        selectedItem,
        onSelect,
        onClose,
      });

      await user.click(
        screen.getByRole('menuitemradio', { name: /claude-opus/ }),
      );

      expect(onSelect).toHaveBeenCalledWith('claude-opus');
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  it('shows a Favorites heading above the favorites list', () => {
    renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)]);

    expect(screen.getByText('Favorites')).toBeTruthy();
  });

  describe('operator-default pinning', () => {
    it('shows the pinned default before favorites when another deployment is selected', () => {
      const pinnedItem = makeItem('default-model', CatalogEntityType.Model);

      renderPanel([makeItem('favorite-model', CatalogEntityType.Model)], {
        pinnedItem,
        selectedId: 'conversation-model',
        selectedItem: makeItem('conversation-model', CatalogEntityType.Model),
      });

      const rows = screen.getAllByRole('menuitemradio', {
        name: /default-model|favorite-model/,
      });
      expect(rows[0].textContent).toContain('default-model');
      expect(rows[1].textContent).toContain('favorite-model');
    });

    it('hides a pinned default and favorites tagged as hidden entities', () => {
      renderPanel(
        [
          {
            ...makeItem('hidden-favorite', CatalogEntityType.Model),
            isHidden: true,
          },
          makeItem('visible-favorite', CatalogEntityType.Model),
        ],
        {
          pinnedItem: {
            ...makeItem('hidden-default', CatalogEntityType.Model),
            isHidden: true,
          },
        },
      );

      expect(
        screen.queryByRole('menuitemradio', { name: /hidden-/ }),
      ).toBeNull();
      expect(
        screen.getByRole('menuitemradio', { name: /visible-favorite/ }),
      ).toBeTruthy();
    });

    it('shows a hidden currently-selected model as unavailable: disabled and without a favorite toggle', async () => {
      const onSelect = vi.fn();
      renderPanel([], {
        selectedId: 'hidden-model',
        selectedItem: {
          ...makeItem('hidden-model', CatalogEntityType.Model),
          isHidden: true,
        },
        onSelect,
      });

      const row = screen.getByRole('menuitemradio', { name: /hidden-model/ });
      expect(row).toHaveProperty('disabled', true);
      expect(row.textContent).toContain('Unavailable');
      expect(
        screen.queryByRole('button', { name: 'Add to favorites' }),
      ).toBeNull();

      await userEvent.click(row);
      expect(onSelect).not.toHaveBeenCalled();
    });

    it('does not render the pinned default twice when it is already a favorite', () => {
      const pinnedItem = makeItem('default-model', CatalogEntityType.Model);

      renderPanel([pinnedItem], { pinnedItem });

      expect(
        screen.getAllByRole('menuitemradio', { name: /default-model/ }),
      ).toHaveLength(1);
    });

    it('allows adding a non-favorite pinned default to favorites', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ delay: null });
      const onToggleFavorite = vi.fn();

      renderPanel([], {
        pinnedItem: makeItem('default-model', CatalogEntityType.Model),
        onToggleFavorite,
      });

      await user.click(
        screen.getByRole('button', { name: 'Add to favorites' }),
      );

      await waitFor(() =>
        expect(onToggleFavorite).toHaveBeenCalledWith('default-model', true),
      );
    });
  });

  describe('removing a favorite plays its exit animation before committing', () => {
    it('does not call onToggleFavorite synchronously on click', async () => {
      const user = userEvent.setup();
      const onToggleFavorite = vi.fn();
      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)], {
        onToggleFavorite,
      });

      await user.click(
        screen.getByRole('button', { name: 'Remove from favorites' }),
      );

      expect(onToggleFavorite).not.toHaveBeenCalled();
      expect(
        screen.getByRole('menuitemradio', { name: /gpt-4o/ }),
      ).toBeTruthy();
    });

    it('calls onToggleFavorite with false once the exit animation finishes', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ delay: null });
      const onToggleFavorite = vi.fn();
      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)], {
        onToggleFavorite,
      });

      await user.click(
        screen.getByRole('button', { name: 'Remove from favorites' }),
      );

      await waitFor(() =>
        expect(onToggleFavorite).toHaveBeenCalledWith('gpt-4o', false),
      );
    });
  });

  describe('DeploymentSelectorPanel — focus on open', () => {
    it('focuses the search field so a keyboard user lands inside the panel', () => {
      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)]);

      const search = screen.getByRole('textbox', {
        name: 'Search models, agents\u2026',
      });
      expect(search.matches(':focus')).toBe(true);
    });

    it('leaves focus alone on phones, where the panel opens in a bottom sheet', () => {
      breakpoint.isPhone = true;

      renderPanel([makeItem('gpt-4o', CatalogEntityType.Model)]);

      const search = screen.getByRole('textbox', {
        name: 'Search models, agents\u2026',
      });
      expect(search.matches(':focus')).toBe(false);
    });
  });

  it('restores a host-controlled query and reports clearing it', async () => {
    const user = userEvent.setup();
    const onSearchQueryChange = vi.fn();
    renderPanel(
      [
        makeItem('gpt-4o', CatalogEntityType.Model),
        makeItem('claude', CatalogEntityType.Model),
      ],
      { searchQuery: 'gpt', onSearchQueryChange },
    );

    expect(screen.getByRole<HTMLInputElement>('textbox').value).toBe('gpt');
    expect(screen.getByRole('menuitemradio', { name: /gpt.*4o/ })).toBeTruthy();
    expect(screen.queryByRole('menuitemradio', { name: 'claude' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(onSearchQueryChange).toHaveBeenCalledWith('');
  });

  describe('DeploymentSelectorPanel — extra options', () => {
    const modes = [
      { id: 'default-agent', label: 'Default agent' },
      { id: 'last-used-agent', label: 'Last used agent' },
    ];

    it('renders the extra rows above the catalog sections', () => {
      renderPanel([makeItem('model-1', CatalogEntityType.Model)], {
        extraOptions: modes,
      });

      const rows = screen
        .getAllByRole('menuitemradio')
        .map((row) => row.textContent);

      expect(rows[0]).toContain('Default agent');
      expect(rows[1]).toContain('Last used agent');
      expect(rows[2]).toContain('model-1');
    });

    it('marks the chosen extra row as the selected one', () => {
      renderPanel([], { extraOptions: modes, selectedId: 'last-used-agent' });

      expect(
        screen
          .getByRole('menuitemradio', { name: 'Last used agent' })
          .getAttribute('aria-checked'),
      ).toBe('true');
    });

    it('reports the extra row id and closes when one is picked', async () => {
      const onSelect = vi.fn();
      const onClose = vi.fn();
      renderPanel([], { extraOptions: modes, onSelect, onClose });

      await userEvent.click(
        screen.getByRole('menuitemradio', { name: 'Default agent' }),
      );

      expect(onSelect).toHaveBeenCalledWith('default-agent');
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('filters the extra rows by the search query', async () => {
      renderPanel([], { extraOptions: modes });

      await userEvent.type(
        screen.getByRole('textbox', { name: 'Search models, agents…' }),
        'Last',
      );

      await waitFor(() =>
        expect(
          screen.queryByRole('menuitemradio', { name: /Default agent/ }),
        ).toBeNull(),
      );
      expect(
        screen.getByRole('menuitemradio', { name: /Last used agent/ }),
      ).toBeTruthy();
    });

    it('gives an extra row no favourite toggle', () => {
      renderPanel([], { extraOptions: modes });

      expect(screen.queryByRole('button', { name: /favorites/i })).toBeNull();
    });
  });

  describe('DeploymentSelectorPanel — flat layout', () => {
    const renderFlat = (
      favorites: CatalogItem[],
      props?: Partial<ComponentProps<typeof DeploymentSelectorPanel>>,
    ) =>
      renderPanel(favorites, {
        layout: DeploymentSelectorLayout.Flat,
        ...props,
      });

    const rowNames = () =>
      screen.getAllByRole('menuitemradio').map((row) => row.textContent);

    it('renders one list without section headings', () => {
      renderFlat([makeItem('gpt-4o', CatalogEntityType.Model)], {
        selectedId: 'claude-opus',
        selectedItem: makeItem('claude-opus', CatalogEntityType.Model),
      });

      expect(screen.queryByText('Currently selected')).toBeNull();
      expect(screen.queryByText('Favorites')).toBeNull();
      expect(screen.getAllByRole('group')).toHaveLength(1);
    });

    it('orders the pinned row, then a non-favorite selection, then favorites', () => {
      renderFlat([makeItem('favorite-model', CatalogEntityType.Model)], {
        pinnedItem: makeItem('default-model', CatalogEntityType.Model),
        selectedId: 'conversation-model',
        selectedItem: makeItem('conversation-model', CatalogEntityType.Model),
      });

      expect(rowNames()).toEqual([
        expect.stringContaining('default-model'),
        expect.stringContaining('conversation-model'),
        expect.stringContaining('favorite-model'),
      ]);
    });

    it('keeps a favorited selection in its favorites position without repeating it', () => {
      const selectedItem = makeItem('claude-opus', CatalogEntityType.Model);
      renderFlat([makeItem('gpt-4o', CatalogEntityType.Model), selectedItem], {
        selectedId: 'claude-opus',
        selectedItem,
      });

      expect(rowNames()).toEqual([
        expect.stringContaining('gpt-4o'),
        expect.stringContaining('claude-opus'),
      ]);
    });

    it('shows the empty hint when only the selection is listed', () => {
      renderFlat([], {
        selectedId: 'claude-opus',
        selectedItem: makeItem('claude-opus', CatalogEntityType.Model),
      });

      expect(
        screen.getByText('Star a model or agent to pin it here.'),
      ).toBeTruthy();
    });

    it('hides the empty hint when a pinned row is listed', () => {
      renderFlat([], {
        pinnedItem: makeItem('default-model', CatalogEntityType.Model),
      });

      expect(
        screen.queryByText('Star a model or agent to pin it here.'),
      ).toBeNull();
    });
  });

  describe('DeploymentSelectorPanel — pinned favorite toggle', () => {
    it('omits the star on the pinned row when canFavoritePinnedItem is false', () => {
      renderPanel([makeItem('favorite-model', CatalogEntityType.Model)], {
        pinnedItem: makeItem('default-model', CatalogEntityType.Model),
        canFavoritePinnedItem: false,
      });

      expect(screen.getAllByRole('button', { name: /favorites/ })).toHaveLength(
        1,
      );
      expect(
        screen.getByRole('button', { name: 'Remove from favorites' }),
      ).toBeTruthy();
    });

    it('gives the pinned row a star by default', () => {
      renderPanel([], {
        pinnedItem: makeItem('default-model', CatalogEntityType.Model),
      });

      expect(
        screen.getByRole('button', { name: 'Add to favorites' }),
      ).toBeTruthy();
    });
  });

  describe('DeploymentSelectorPanel — selectable items', () => {
    const isAgent = (item: CatalogItem) =>
      item.type === CatalogEntityType.Agent;

    it('lists only the items isSelectableItem accepts', () => {
      renderPanel(
        [
          makeItem('model-1', CatalogEntityType.Model),
          makeItem('agent-1', CatalogEntityType.Agent),
        ],
        { isSelectableItem: isAgent },
      );

      expect(
        screen.getByRole('menuitemradio', { name: /agent-1/ }),
      ).toBeTruthy();
      expect(
        screen.queryByRole('menuitemradio', { name: /model-1/ }),
      ).toBeNull();
    });

    it('does not surface a selection isSelectableItem rejects', () => {
      renderPanel([], {
        isSelectableItem: isAgent,
        selectedId: 'model-1',
        selectedItem: makeItem('model-1', CatalogEntityType.Model),
      });

      expect(screen.queryByText('Currently selected')).toBeNull();
    });
  });

  describe('DeploymentSelectorPanel — colors', () => {
    it('sets the color overrides as CSS custom properties on the root', () => {
      const { container } = renderPanel([], {
        colors: { surface: '#111111', starFilled: '#222222' },
      });

      /*
       * CSS-variable assertion on the unlabeled root `<div>`: no role or text
       * reaches it and no semantic query exposes inline styles.
       */
      // eslint-disable-next-line testing-library/no-node-access
      const root = container.firstElementChild as HTMLElement;
      expect(root.style.getPropertyValue('--ds-surface')).toBe('#111111');
      expect(root.style.getPropertyValue('--ds-star-filled')).toBe('#222222');
    });
  });
});

describe('DeploymentSelectorPanel — loading', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('holds the empty hint back and announces loading only after the delay', () => {
    renderPanel([], { isLoading: true });
    const region = screen.getAllByRole('status')[0];

    expect(region.textContent).toBe('');
    expect(
      screen.queryByText('Star a model or agent to pin it here.'),
    ).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByText('Loading models…')).toBe(region);
  });

  it('keeps the search field and the catalog button usable during the delay', () => {
    renderPanel([], { isLoading: true });

    expect(screen.getByPlaceholderText('Search models, agents…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Catalog' })).toHaveProperty(
      'disabled',
      false,
    );
  });

  it('announces labels.loadingLabel through the persistent panel region', () => {
    renderPanel([], {
      isLoading: true,
      labels: { loadingLabel: 'Chargement…' },
    });
    const region = screen.getAllByRole('status')[0];
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByText('Chargement…')).toBe(region);
  });

  it('renders a fast response without announcing a skeleton', () => {
    const model = makeItem('model-1', CatalogEntityType.Model);
    const options = {
      onSelect: vi.fn(),
      onToggleFavorite: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <DeploymentSelectorPanel {...options} favorites={[]} isLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
    rerender(<DeploymentSelectorPanel {...options} favorites={[model]} />);

    expect(screen.queryByText('Loading models…')).toBeNull();
    expect(screen.getByRole('menuitemradio', { name: /model-1/ })).toBeTruthy();
  });

  it('holds loaded favorites back until the shown skeleton minimum duration ends', () => {
    const model = makeItem('model-1', CatalogEntityType.Model);
    const options = {
      onSelect: vi.fn(),
      onToggleFavorite: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <DeploymentSelectorPanel {...options} favorites={[]} isLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<DeploymentSelectorPanel {...options} favorites={[model]} />);

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByRole('menuitemradio', { name: /model-1/ })).toBeNull();
    expect(screen.getByText('Loading models…')).toBeTruthy();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('menuitemradio', { name: /model-1/ })).toBeTruthy();
    expect(screen.queryByText('Loading models…')).toBeNull();
  });

  it('crossfades: the leaving skeleton stays over the arrived rows for the reveal, then goes', () => {
    /* The kit shimmer marks the skeleton `aria-busy`; it has no role or text of its own. */
    const getBusyRegion = () =>
      // eslint-disable-next-line testing-library/no-node-access
      document.querySelector('[aria-busy="true"]');
    const model = makeItem('model-1', CatalogEntityType.Model);
    const options = {
      onSelect: vi.fn(),
      onToggleFavorite: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <DeploymentSelectorPanel {...options} favorites={[]} isLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<DeploymentSelectorPanel {...options} favorites={[model]} />);
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    expect(screen.getByRole('menuitemradio', { name: /model-1/ })).toBeTruthy();
    expect(getBusyRegion()).toBeTruthy();
    expect(screen.queryByText('Loading models…')).toBeNull();

    act(() => vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS));

    expect(getBusyRegion()).toBeNull();
    expect(screen.getByRole('menuitemradio', { name: /model-1/ })).toBeTruthy();
  });

  it('does not show the empty hint during the minimum skeleton duration', () => {
    const options = {
      onSelect: vi.fn(),
      onToggleFavorite: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <DeploymentSelectorPanel {...options} favorites={[]} isLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<DeploymentSelectorPanel {...options} favorites={[]} />);

    expect(
      screen.queryByText('Star a model or agent to pin it here.'),
    ).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(
      screen.getByText('Star a model or agent to pin it here.'),
    ).toBeTruthy();
  });

  it('renders the favorites directly when the panel is already loaded', () => {
    renderPanel([makeItem('model-1', CatalogEntityType.Model)]);

    expect(screen.getByText('model-1')).toBeTruthy();
    expect(screen.queryByText('Loading models…')).toBeNull();
  });

  it('scrolls the selected row into view once the rows replace the skeleton', () => {
    vi.mocked(scrollChildIntoContainerView).mockClear();
    const favorites = [
      makeItem('model-1', CatalogEntityType.Model),
      makeItem('model-2', CatalogEntityType.Model),
    ];
    const options = {
      favorites,
      selectedId: 'model-2',
      layout: DeploymentSelectorLayout.Flat,
      onSelect: vi.fn(),
      onToggleFavorite: vi.fn(),
      onClose: vi.fn(),
    };
    const { rerender } = render(
      <DeploymentSelectorPanel {...options} isLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<DeploymentSelectorPanel {...options} />);

    expect(scrollChildIntoContainerView).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    const selectedRow = screen
      .getByRole('menuitemradio', { name: /model-2/ })
      // eslint-disable-next-line testing-library/no-node-access -- the scroll target is the row's `li`, which has role="none"
      .closest('li');
    expect(scrollChildIntoContainerView).toHaveBeenCalledOnce();
    expect(scrollChildIntoContainerView).toHaveBeenCalledWith(
      expect.any(HTMLElement),
      selectedRow,
    );
  });
});

describe('DeploymentSelectorPanel — "Use with" orchestrator model submenu', () => {
  const multiModelItem: CatalogItem = {
    ...makeItem('agent-47', CatalogEntityType.Agent),
    orchestratorModelOptions: [
      { const: 'model-a', title: 'Model A' },
      { const: 'model-b', title: 'Model B' },
    ],
    selectedOrchestratorModelId: 'model-b',
  };

  it('adds a divider and chevron only to a multi-model favorite row', () => {
    renderPanel([
      multiModelItem,
      makeItem('single-model', CatalogEntityType.Model),
    ]);

    expect(screen.getByRole('button', { name: 'Use with' })).toBeTruthy();
  });

  it('does not add a chevron for a favorite with a single orchestrator model option', () => {
    renderPanel([
      {
        ...makeItem('single-option', CatalogEntityType.Agent),
        orchestratorModelOptions: [{ const: 'model-a', title: 'Model A' }],
        selectedOrchestratorModelId: 'model-a',
      },
    ]);

    expect(screen.queryByRole('button', { name: 'Use with' })).toBeNull();
  });

  it('does not offer the model submenu for an unavailable agent', () => {
    renderPanel([{ ...multiModelItem, isHidden: true }]);

    expect(screen.queryByRole('button', { name: 'Use with' })).toBeNull();
  });

  it('clicking a multi-model row runs it with its current pick', async () => {
    const user = userEvent.setup({ delay: null });
    const onSelect = vi.fn();
    renderPanel([multiModelItem], { onSelect });

    await user.click(screen.getByRole('menuitemradio', { name: /agent-47/ }));

    expect(onSelect).toHaveBeenCalledWith('agent-47');
  });

  it('the chevron opens a "Use with" submenu listing each option via EntityIdentity', async () => {
    const user = userEvent.setup({ delay: null });
    renderPanel([multiModelItem]);

    await user.click(screen.getByRole('button', { name: 'Use with' }));

    expect(await screen.findByText('Model A')).toBeTruthy();
    expect(screen.getByText('Model B')).toBeTruthy();
    expect(screen.getByText('Use with')).toBeTruthy();
    expect(
      screen
        .getAllByRole('menu')
        .some((menu) => menu.className.includes('w-80')),
    ).toBe(true);
  });

  it('opens the desktop submenu toward inline-end under RTL', async () => {
    const user = userEvent.setup({ delay: null });
    render(
      <div dir="rtl">
        <DeploymentSelectorPanel
          favorites={[multiModelItem]}
          onSelect={vi.fn()}
          onToggleFavorite={vi.fn()}
          onClose={vi.fn()}
        />
      </div>,
    );
    const trigger = screen.getByRole('button', { name: 'Use with' });
    // eslint-disable-next-line testing-library/no-node-access -- Stub the floating trigger geometry to verify physical placement under RTL.
    const anchor = trigger.parentElement;
    if (!anchor) throw new Error('Expected a Dropdown trigger wrapper');
    vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(500, 80, 32, 32),
    );

    await user.click(trigger);
    const menu = await screen.findByRole('menu', { name: 'Use with' });

    await waitFor(() => {
      const translatedX = Number.parseFloat(
        menu.style.transform.match(/translate\((-?[\d.]+)px/)?.[1] ?? 'NaN',
      );
      expect(translatedX).toBeLessThan(500);
    });
  });

  it('announces the selected model and closes both menus after a pick', async () => {
    const user = userEvent.setup({ delay: null });
    const onSelectOrchestratorModel = vi.fn();
    const onClose = vi.fn();
    renderPanel([multiModelItem], { onSelectOrchestratorModel, onClose });

    await user.click(screen.getByRole('button', { name: 'Use with' }));
    const modelB = await screen.findByRole('menuitemradio', {
      name: 'Model B',
    });
    const modelA = screen.getByRole('menuitemradio', { name: 'Model A' });
    expect(modelB.className).toContain('bg-control-accent-alpha');
    expect(modelB.getAttribute('aria-checked')).toBe('true');
    expect(modelA.getAttribute('aria-checked')).toBe('false');

    await user.click(modelA);

    expect(onSelectOrchestratorModel).toHaveBeenCalledWith(
      'agent-47',
      'model-a',
    );
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe('DeploymentSelectorPanel — "Use with" stacked view (phone)', () => {
  const multiModelItem: CatalogItem = {
    ...makeItem('agent-47', CatalogEntityType.Agent),
    orchestratorModelOptions: [
      { const: 'model-a', title: 'Model A' },
      { const: 'model-b', title: 'Model B' },
    ],
    selectedOrchestratorModelId: 'model-b',
  };

  beforeEach(() => {
    breakpoint.isPhone = true;
  });

  it('tapping the chevron opens a stacked view listing the deployment options, with a back control', async () => {
    const user = userEvent.setup({ delay: null });
    const onSelect = vi.fn();
    renderPanel([multiModelItem], { onSelect });

    await user.click(screen.getByRole('button', { name: 'Use with' }));

    expect(await screen.findByText('Model A')).toBeTruthy();
    expect(screen.getByText('Model B')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('tapping the row away from its chevron still runs the deployment with its current pick', async () => {
    const user = userEvent.setup({ delay: null });
    const onSelect = vi.fn();
    renderPanel([multiModelItem], { onSelect });

    await user.click(screen.getByRole('menuitemradio', { name: /agent-47/ }));

    expect(onSelect).toHaveBeenCalledWith('agent-47');
  });

  it('focuses Back when opened and restores focus to the originating chevron', async () => {
    const user = userEvent.setup({ delay: null });
    renderPanel([
      {
        ...multiModelItem,
        id: 'agent-first',
        name: 'Agent First',
      },
      multiModelItem,
    ]);
    const trigger = screen.getAllByRole('button', { name: 'Use with' })[1];

    await user.click(trigger);
    expect(await screen.findByText('Model A')).toBeTruthy();
    const backButton = screen.getByRole('button', { name: 'Back' });
    await waitFor(() =>
      // eslint-disable-next-line testing-library/no-node-access -- focus placement is the behavior under test.
      expect(document.activeElement).toBe(backButton),
    );

    await user.click(backButton);

    expect(screen.queryByText('Model A')).toBeNull();
    expect(
      screen.getByRole('menuitemradio', { name: /agent-47/ }),
    ).toBeTruthy();
    await waitFor(() =>
      // eslint-disable-next-line testing-library/no-node-access -- focus placement is the behavior under test.
      expect(document.activeElement).toBe(
        screen.getAllByRole('button', { name: 'Use with' })[1],
      ),
    );
  });

  it('picking a model in the stacked view calls onSelectOrchestratorModel and closes the panel', async () => {
    const user = userEvent.setup({ delay: null });
    const onSelectOrchestratorModel = vi.fn();
    const onClose = vi.fn();
    renderPanel([multiModelItem], { onSelectOrchestratorModel, onClose });

    await user.click(screen.getByRole('button', { name: 'Use with' }));
    await user.click(
      await screen.findByRole('menuitemradio', { name: 'Model A' }),
    );

    expect(onSelectOrchestratorModel).toHaveBeenCalledWith(
      'agent-47',
      'model-a',
    );
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByText('Model A')).toBeNull();
    expect(
      screen.getByRole('menuitemradio', { name: /agent-47/ }),
    ).toBeTruthy();
  });

  it('mirrors the back chevron for RTL', async () => {
    const user = userEvent.setup({ delay: null });
    renderPanel([multiModelItem]);

    await user.click(screen.getByRole('button', { name: 'Use with' }));
    const backButton = await screen.findByRole('button', { name: 'Back' });

    expect(backButton.innerHTML).toContain('rtl:scale-x-[-1]');
  });
});
