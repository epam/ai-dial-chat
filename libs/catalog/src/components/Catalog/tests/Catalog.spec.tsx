import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { CATALOG_CLASS } from '../../../constants/public-class-names';
import type {
  CatalogCardRenderProps,
  CatalogFavoriteCardRenderProps,
} from '../../../models/card-props';
import type { CatalogItem } from '../../../models/catalog-item';
import type { ToolbarProps } from '../../../models/toolbar-props';
import { CatalogFolderRootKind } from '../../../types/catalog-folders';
import { CatalogSortKey } from '../../../types/sort';
import {
  CredentialStatus,
  CredentialsLevel,
} from '../../../types/toolset-auth';
import { CatalogViewMode } from '../../../types/view-mode';
import { getTopicOptions } from '../../../utils/catalog-filter';
import { buildCatalogTabs } from '../../../utils/catalog-tabs';
import { Catalog } from '../Catalog';

const PERSONAL_FOLDER = { root: CatalogFolderRootKind.Personal, path: [] };

const listViewScrollToTop = vi.hoisted(() => vi.fn());

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  DIAL_KIT_ICON_STROKE: 1.5,
  DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
  Spinner: ({ ariaLabel }: { ariaLabel?: string }) => (
    <div role="status" aria-label={ariaLabel} />
  ),
  CardShell: ({ children }: { children?: React.ReactNode }) => (
    <article>{children}</article>
  ),
  Skeleton: () => <div data-testid="skeleton" />,
  SkeletonListRow: () => <div data-testid="skeleton" />,
  SkeletonShimmer: ({ children }: { children?: React.ReactNode }) => (
    <div aria-busy="true">{children}</div>
  ),
  SkeletonTone: { Sunken: 'sunken', Base: 'base' },
  SkeletonVariant: { Circular: 'circular', Text: 'text' },
  SKELETON_BAR_CLASS_NAME: 'bar',
  SKELETON_BAR_HEIGHT: 20,
  SKELETON_BAR_WIDTHS: ['70%', '45%', '60%', '85%', '50%'],
  SKELETON_SHORT_BAR_WIDTH: 120,
  SKELETON_CIRCLE_SIZE_CARD: 48,
  FabButton: ({
    icon,
    onClick,
    'aria-label': ariaLabel,
  }: {
    icon?: React.ReactNode;
    onClick?: () => void;
    'aria-label'?: string;
  }) => (
    <button aria-label={ariaLabel} onClick={onClick}>
      {icon}
    </button>
  ),
  EllipsisTooltip: ({
    text,
    className,
  }: {
    text: unknown;
    className?: string;
  }) => <span className={className}>{text as string}</span>,
  Tabs: ({
    tabs,
    activeTabId,
    onTabChange,
  }: {
    tabs: { id: string; label: React.ReactNode }[];
    activeTabId: string;
    onTabChange: (id: string) => void;
  }) => (
    <div role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          role="tab"
          aria-selected={tab.id === activeTabId}
          onClick={() => onTabChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  ),
  Dropdown: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  CloseButton: ({ onClick }: { onClick: () => void }) => (
    <button aria-label="Close" onClick={onClick} />
  ),
  PrimaryButton: ({
    label,
    onClick,
  }: {
    label: string;
    onClick?: () => void;
  }) => <button onClick={onClick}>{label}</button>,
  Button: ({ label, onClick }: { label: string; onClick?: () => void }) => (
    <button onClick={onClick}>{label}</button>
  ),
  ButtonDropdown: ({ label }: { label: string }) => (
    <button aria-haspopup="menu">{label}</button>
  ),
  ButtonVariant: { Primary: 'primary', Secondary: 'secondary' },
  ButtonAppearance: { Solid: 'solid' },
  NoDataContent: ({
    title,
    description,
    action,
  }: {
    title: React.ReactNode;
    description?: React.ReactNode;
    action?: React.ReactNode;
  }) => (
    <div>
      <span>{title}</span>
      <span>{description}</span>
      {action}
    </div>
  ),
}));
vi.mock('@tabler/icons-react', () => ({
  IconPlus: () => <svg />,
  IconChevronDown: () => <svg />,
  IconArrowNarrowUp: () => <svg />,
}));
vi.mock('../../Toolbar/Toolbar', () => ({
  Toolbar: ({
    title,
    query,
    onQueryChange,
    filters = new Set(),
    onFiltersChange,
    filterValues = new Set(),
    onFolderSelectionChange,
    onViewModeChange,
    onViewModeIntent,
    sortKey,
    sortOptions = [],
    onSortChange,
    searchInputRef,
    totalCount,
  }: {
    searchInputRef?: React.Ref<HTMLInputElement>;
    totalCount?: number;
    title?: string;
    query: string;
    onQueryChange: (q: string) => void;
    filters?: Set<string>;
    onFiltersChange?: (filters: Set<string>) => void;
    filterValues?: Set<string>;
    onFolderSelectionChange?: (selection: {
      root?: string;
      path: string[];
    }) => void;
    onViewModeChange?: (mode: CatalogViewMode) => void;
    onViewModeIntent?: () => void;
    sortKey?: string;
    sortOptions?: { value: string; label: string }[];
    onSortChange?: (sortKey: string) => void;
  }) => (
    <div>
      <span>{title ?? 'Browse'}</span>
      <span>{`totalCount:${String(totalCount)}`}</span>
      <span>{`sortKey:${sortKey}`}</span>
      <input
        ref={searchInputRef}
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        placeholder="search"
      />
      {Array.from(filterValues).map((value) => (
        <button
          key={value}
          onClick={() => {
            const next = new Set(filters);
            if (next.has(value)) {
              next.delete(value);
            } else {
              next.add(value);
            }
            onFiltersChange?.(next);
          }}
        >
          {value}
        </button>
      ))}
      <button
        onClick={() =>
          onFolderSelectionChange?.({ root: 'personal', path: [] })
        }
      >
        Personal folder
      </button>
      {/* Mirrors TitleRow: the toggle's wrapper reports view-mode intent. */}
      <div
        className="contents"
        role="presentation"
        onPointerEnter={onViewModeIntent}
        onFocus={onViewModeIntent}
      >
        <button onClick={() => onViewModeChange?.(CatalogViewMode.Cards)}>
          List view
        </button>
        <button onClick={() => onViewModeChange?.(CatalogViewMode.Grid)}>
          Grid view
        </button>
      </div>
      {sortOptions.map((option) => (
        <button key={option.value} onClick={() => onSortChange?.(option.value)}>
          Sort {option.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock('../../CardGrid/CardGrid', () => ({
  CardGrid: ({
    items,
    onItemClick,
    selectedItemId,
    titles,
    renderCard,
    cardHeight,
  }: {
    items: CatalogItem[];
    onItemClick: (item: CatalogItem) => void;
    selectedItemId?: string;
    titles?: { noResultsTitle?: string; noResultsDescription?: string };
    renderCard?: (props: CatalogCardRenderProps) => React.ReactNode;
    cardHeight?: number;
  }) => (
    <div role="grid" aria-label="catalog grid">
      {items.length} items
      {cardHeight != null && <span>{`cardHeight:${cardHeight}`}</span>}
      {renderCard &&
        items.map((item) => (
          <div key={item.id}>
            {renderCard({
              item,
              query: '',
              isSelected: item.id === selectedItemId,
              isReadonly: false,
              onClick: () => onItemClick(item),
              isStarred: item.isStarred === true,
              isFavoriteVisible: true,
            })}
          </div>
        ))}
      {items.length === 0 && (
        <p>
          {titles?.noResultsTitle} {titles?.noResultsDescription}
        </p>
      )}
      {!renderCard &&
        items.map((item) => (
          <button
            key={item.id}
            onClick={() => onItemClick(item)}
            aria-pressed={item.id === selectedItemId}
          >
            {item.name}
          </button>
        ))}
    </div>
  ),
}));
vi.mock('../../Favorites/Favorites', () => ({
  Favorites: ({
    title,
    items,
    onItemClick,
    selectedItemId,
    isEnterAnimationEnabled,
    renderFavoriteCard,
  }: {
    title?: string;
    items: CatalogItem[];
    onItemClick?: (item: CatalogItem) => void;
    selectedItemId?: string;
    isEnterAnimationEnabled?: boolean;
    renderFavoriteCard?: (
      props: CatalogFavoriteCardRenderProps,
    ) => React.ReactNode;
  }) => (
    <div>
      <span>{title ?? 'Your Favorites'}</span>
      <span>{`favoritesEnter:${String(isEnterAnimationEnabled)}`}</span>
      {renderFavoriteCard &&
        items.map((item) => (
          <React.Fragment key={item.id}>
            {renderFavoriteCard({
              item,
              isSelected: item.id === selectedItemId,
              isStarred: true,
              isLeaving: false,
              isFavoriteVisible: true,
              onClick: onItemClick ? () => onItemClick(item) : undefined,
            })}
          </React.Fragment>
        ))}
      {!renderFavoriteCard &&
        items.map((item) => (
          <button
            key={item.id}
            onClick={() => onItemClick?.(item)}
            aria-pressed={item.id === selectedItemId}
          >
            fav-{item.name}
          </button>
        ))}
    </div>
  ),
}));
vi.mock('../../ListView/ListView', () => ({
  ListView: ({
    ref,
    items,
    onItemClick,
    onRowsScroll,
  }: {
    ref?: React.Ref<{ scrollToTop: () => void }>;
    items: CatalogItem[];
    onItemClick?: (item: CatalogItem) => void;
    onRowsScroll?: (top: number) => void;
  }) => {
    React.useImperativeHandle(ref, () => ({
      scrollToTop: listViewScrollToTop,
    }));
    return (
      <div role="grid" aria-label="catalog list">
        {items.map((item) => (
          <button key={item.id} onClick={() => onItemClick?.(item)}>
            row-{item.name}
          </button>
        ))}
        <button onClick={() => onRowsScroll?.(400)}>Scroll rows</button>
      </div>
    );
  },
}));
vi.mock('../../Details/DetailsPanel', () => ({
  DetailsPanel: ({
    item,
    isOpen,
    isPrimaryActionVisible,
    shareOverlay,
    isDetailsLoading,
    onDownload,
    isDownloadVisible,
    onRevokeShare,
    isRevokeShareVisible,
    isUnpublishDirect,
    onLogin,
    onLogout,
    onRepair,
    onClose,
    renderDetailsIdentity,
    renderAboutFooter,
  }: {
    item: CatalogItem;
    renderDetailsIdentity?: (props: { item: CatalogItem }) => React.ReactNode;
    renderAboutFooter?: (props: { item: CatalogItem }) => React.ReactNode;
    isOpen?: boolean;
    isPrimaryActionVisible?: (item: CatalogItem) => boolean;
    shareOverlay?: (item: CatalogItem, onClose: () => void) => React.ReactNode;
    isDetailsLoading?: boolean;
    onDownload?: (item: CatalogItem) => void;
    isDownloadVisible?: (item: CatalogItem) => boolean;
    onRevokeShare?: (item: CatalogItem) => void;
    isRevokeShareVisible?: (item: CatalogItem) => boolean;
    isUnpublishDirect?: (item: CatalogItem, folderPath: string[]) => boolean;
    onLogin?: (
      item: CatalogItem,
      params: { level: CredentialsLevel },
    ) => Promise<void>;
    onLogout?: (
      item: CatalogItem,
      params: { level: CredentialsLevel },
    ) => Promise<void>;
    onRepair?: (item: CatalogItem) => Promise<void>;
    onClose?: () => void;
  }) => (
    <div>
      <span>{item.name}</span>
      <span>{String(isPrimaryActionVisible?.(item))}</span>
      {isUnpublishDirect && (
        <span>{`unpublishDirect:${String(isUnpublishDirect(item, ['Org']))}`}</span>
      )}
      {onClose && <button onClick={onClose}>ClosePanel</button>}
      {onDownload && (isDownloadVisible?.(item) ?? true) && (
        <button onClick={() => onDownload(item)}>DownloadTrigger</button>
      )}
      {onRevokeShare && (isRevokeShareVisible?.(item) ?? true) && (
        <button onClick={() => onRevokeShare(item)}>RevokeShareTrigger</button>
      )}
      {onLogin && (
        <button onClick={() => onLogin(item, { level: CredentialsLevel.User })}>
          LoginTrigger
        </button>
      )}
      {onLogout && (
        <button
          onClick={() => onLogout(item, { level: CredentialsLevel.User })}
        >
          LogoutTrigger
        </button>
      )}
      {onRepair && (
        <button onClick={() => onRepair(item).catch(() => undefined)}>
          RepairTrigger
        </button>
      )}
      {shareOverlay?.(item, () => undefined)}
      {renderDetailsIdentity?.({ item })}
      {renderAboutFooter?.({ item })}
      <span>{`details:${JSON.stringify(item.details ?? null)}`}</span>
      <span>{`isDetailsLoading:${String(isDetailsLoading)}`}</span>
      <span>{`isOpen:${String(isOpen)}`}</span>
      <span>{`userStatus:${item.credentials?.userStatus ?? 'none'}`}</span>
      <span>{`globalStatus:${item.credentials?.globalStatus ?? 'none'}`}</span>
    </div>
  ),
}));

const makeItem = (
  id: string,
  name: string,
  overrides: Partial<CatalogItem> = {},
): CatalogItem => ({
  id,
  type: CatalogEntityType.Model,
  name,
  version: '1.0',
  description: 'desc',
  topics: ['Free'],
  folder: ['EPAM'],
  lastUsed: '',
  ...overrides,
});

describe('Catalog', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'requestIdleCallback',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelIdleCallback', vi.fn());
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
  });

  it('renders page title', () => {
    render(<Catalog items={[]} favorites={[]} />);
    expect(screen.getByText('Catalog')).toBeTruthy();
  });

  it('renders custom page title', () => {
    render(
      <Catalog
        items={[]}
        favorites={[]}
        titles={{ pageTitle: 'My Catalog' }}
      />,
    );
    expect(screen.getByText('My Catalog')).toBeTruthy();
  });

  it('renders Create button', () => {
    render(<Catalog items={[]} favorites={[]} />);
    expect(screen.getByRole('button', { name: 'Create' })).toBeTruthy();
  });

  it('defaults to the grid view', () => {
    render(<Catalog items={[]} favorites={[]} />);
    expect(screen.getByLabelText('catalog grid')).toBeTruthy();
    expect(screen.queryByLabelText('catalog list')).toBeNull();
  });

  it('starts in the list view when initialViewMode is Cards', () => {
    render(
      <Catalog
        items={[]}
        favorites={[]}
        initialViewMode={CatalogViewMode.Cards}
      />,
    );
    expect(screen.getByLabelText('catalog list')).toBeTruthy();
  });

  it('mounts the list view when the toolbar switches to Cards', async () => {
    render(<Catalog items={[]} favorites={[]} />);
    expect(screen.queryByLabelText('catalog list')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'List view' }));

    expect(screen.getByLabelText('catalog list')).toBeTruthy();
  });

  it('starts in the grid view when initialViewMode is Grid', () => {
    render(
      <Catalog
        items={[]}
        favorites={[]}
        initialViewMode={CatalogViewMode.Grid}
      />,
    );
    expect(screen.queryByLabelText('catalog list')).toBeNull();
  });

  it('does not mount the hidden table during page load', () => {
    render(<Catalog items={[makeItem('1', 'Claude')]} favorites={[]} />);
    expect(screen.queryByLabelText('catalog list')).toBeNull();
    expect(window.requestIdleCallback).not.toHaveBeenCalled();
  });

  it('prepares the hidden table on view-toggle hover and reuses it on the first list click', async () => {
    render(<Catalog items={[makeItem('1', 'Claude')]} favorites={[]} />);
    expect(screen.queryByLabelText('catalog list')).toBeNull();

    await userEvent.hover(screen.getByRole('button', { name: 'List view' }));
    const list = screen.getByLabelText('catalog list');
    /*
     * The mock grid has no view wrapper of its own; assert that preparation
     * cannot expose its controls before the user selects the list.
     */
    // eslint-disable-next-line testing-library/no-node-access
    const preparedWrapper = list.closest('[inert]');
    expect(preparedWrapper?.className).toContain('invisible');
    expect(preparedWrapper?.className).toContain('h-0');
    expect(screen.getByLabelText('catalog grid')).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'List view' }));
    expect(screen.getByLabelText('catalog list')).toBe(list);
    // eslint-disable-next-line testing-library/no-node-access
    expect(list.closest('[inert]')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Grid view' }));
    // eslint-disable-next-line testing-library/no-node-access
    expect(list.closest('[inert]')?.className).toContain('hidden');
  });

  it('prepares the hidden table when focus reaches the view toggle', () => {
    render(<Catalog items={[makeItem('1', 'Claude')]} favorites={[]} />);
    act(() => {
      screen.getByRole('button', { name: 'List view' }).focus();
    });
    // eslint-disable-next-line testing-library/no-node-access
    const wrapper = screen.getByLabelText('catalog list').closest('[inert]');
    expect(wrapper?.className).toContain('invisible');
  });

  it('does not prepare an empty or loading table on intent', async () => {
    const { rerender } = render(<Catalog items={[]} favorites={[]} />);
    await userEvent.hover(screen.getByRole('button', { name: 'List view' }));
    expect(screen.queryByLabelText('catalog list')).toBeNull();

    rerender(
      <Catalog items={[makeItem('1', 'Claude')]} favorites={[]} isLoading />,
    );
    /*
     * Loading replaces the toolbar's content area; the toggle may or may not
     * be present, so only assert that nothing was prepared.
     */
    expect(screen.queryByLabelText('catalog list')).toBeNull();
  });

  it('keeps the prepared table collapsed if the results become empty', async () => {
    const { rerender } = render(
      <Catalog items={[makeItem('1', 'Claude')]} favorites={[]} />,
    );
    await userEvent.hover(screen.getByRole('button', { name: 'List view' }));
    rerender(<Catalog items={[]} favorites={[]} />);
    // eslint-disable-next-line testing-library/no-node-access
    const wrapper = screen.getByLabelText('catalog list').closest('[inert]');
    expect(wrapper?.className).toContain('h-0');
    expect(wrapper?.className).not.toContain('h-full');
  });

  it('caps the browse content column by default', () => {
    render(<Catalog items={[makeItem('1', 'Claude')]} favorites={[]} />);
    /*
     * The cap sits on the unlabeled results slot around the padded results,
     * which has no accessible role or text to query.
     */
    const content = screen.getByRole('grid').parentElement?.parentElement; // eslint-disable-line testing-library/no-node-access
    const slot = content?.parentElement; // eslint-disable-line testing-library/no-node-access
    expect(slot?.className).toContain('max-w-[1180px]');
    expect(slot?.className).toContain('mx-auto');
  });

  it('drops the content column cap when isFullWidth is set', () => {
    render(
      <Catalog items={[makeItem('1', 'Claude')]} favorites={[]} isFullWidth />,
    );
    /*
     * Same unlabeled results slot; the centered cap is gone while the padded
     * results inside it keep their side padding.
     */
    // eslint-disable-next-line testing-library/no-node-access
    const content = screen.getByRole('grid').parentElement?.parentElement;
    // eslint-disable-next-line testing-library/no-node-access
    const slot = content?.parentElement;
    expect(slot?.className).not.toContain('max-w-[1180px]');
    expect(slot?.className).not.toContain('mx-auto');
    expect(content?.className).toContain('px-8');
  });

  it('calls onCreateClick when Create is clicked', async () => {
    const onCreateClick = vi.fn();
    render(<Catalog items={[]} favorites={[]} onCreateClick={onCreateClick} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(onCreateClick).toHaveBeenCalledOnce();
  });

  it('renders CatalogFavorites when favorites are provided', () => {
    const fav = {
      id: 'f1',
      type: CatalogEntityType.Model,
      name: 'Claude',
      version: '1',
      lastUsed: 'now',
      description: '',
      folder: [],
      topics: [],
    };
    render(<Catalog items={[]} favorites={[fav]} />);
    expect(screen.getByText('Your favorites')).toBeTruthy();
  });

  it('draws the favorites with renderFavoriteCard when it is given', async () => {
    const fav = {
      id: 'f1',
      type: CatalogEntityType.Agent,
      name: 'Research Agent',
      version: '1',
      lastUsed: 'now',
      description: '',
      folder: [],
      topics: [],
    };
    const onCardClick = vi.fn();
    const renderFavoriteCard = ({
      item,
      onClick,
    }: CatalogFavoriteCardRenderProps) => (
      <button type="button" onClick={onClick}>
        {`host-${item.name}`}
      </button>
    );
    render(
      <Catalog
        items={[]}
        favorites={[fav]}
        onCardClick={onCardClick}
        renderFavoriteCard={renderFavoriteCard}
      />,
    );

    expect(screen.queryByText('fav-Research Agent')).toBeNull();
    await userEvent.click(
      screen.getByRole('button', { name: 'host-Research Agent' }),
    );
    expect(onCardClick).toHaveBeenCalledWith(fav);
  });

  it('does not render CatalogFavorites when favorites is empty', () => {
    render(<Catalog items={[]} favorites={[]} />);
    expect(screen.queryByText('Your favorites')).toBeNull();
  });

  it('does not render CatalogFavorites when every favorite is hidden', () => {
    const hiddenFav = {
      id: 'f1',
      type: CatalogEntityType.Model,
      name: 'Claude',
      version: '1',
      lastUsed: 'now',
      description: '',
      folder: [],
      topics: [],
      isHidden: true,
    };
    render(<Catalog items={[]} favorites={[hiddenFav]} />);
    expect(screen.queryByText('Your favorites')).toBeNull();
  });

  it('applies horizontal and vertical padding to the empty state in the default grid view', () => {
    render(<Catalog items={[]} favorites={[]} />);
    const grid = screen.getByRole('grid', { name: 'catalog grid' });
    /*
     * Layout wrapper divs carry no role/label of their own; asserting their
     * padding classes is a CSS-level check with no semantic query available.
     */
    // eslint-disable-next-line testing-library/no-node-access
    const wrapper = grid.parentElement?.parentElement;
    expect(wrapper?.className).toContain('px-8');
    expect(wrapper?.className).toContain('py-6');
  });

  it('renders items in the card grid', () => {
    render(<Catalog items={[makeItem('1', 'Claude')]} favorites={[]} />);
    expect(
      screen.getByRole('grid', { name: 'catalog grid' }).textContent,
    ).toContain('1 items');
  });

  it('applies topic filters to rendered items', async () => {
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { topics: ['Free'] }),
          makeItem('2', 'Gemini', { topics: ['Paid'] }),
        ]}
        favorites={[]}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Free' }));

    expect(
      screen.getByRole('grid', { name: 'catalog grid' }).textContent,
    ).toContain('1 items');
  });

  it('narrows the rendered items to the picked folder', async () => {
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { isMyApp: true }),
          makeItem('2', 'Gemini', { isMyApp: false }),
        ]}
        favorites={[]}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Personal folder' }),
    );

    expect(
      screen.getByRole('grid', { name: 'catalog grid' }).textContent,
    ).toContain('1 items');
  });

  it('passes primary action visibility predicate to the details panel', async () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        isPrimaryActionVisible={(item) => item.id === '1'}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(screen.getByText('true')).toBeTruthy();
  });

  it('passes shareOverlay through to the details panel', async () => {
    const shareOverlay = vi.fn(() => <span>share overlay content</span>);
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        shareOverlay={shareOverlay}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(shareOverlay).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1', name: 'Claude' }),
      expect.any(Function),
    );
    expect(screen.getByText('share overlay content')).toBeTruthy();
  });

  it('passes renderDetailsIdentity and renderAboutFooter through to the details panel', async () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        renderDetailsIdentity={({ item }) => <span>identity:{item.id}</span>}
        renderAboutFooter={({ item }) => <span>footer:{item.id}</span>}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(screen.getByText('identity:1')).toBeTruthy();
    expect(screen.getByText('footer:1')).toBeTruthy();
  });

  it('calls onFetchDetails when the details panel opens', async () => {
    const onFetchDetails = vi.fn().mockResolvedValue(undefined);
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(onFetchDetails).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1' }),
    );
  });

  it('retries the post-login details refetch until it reports signed-in', async () => {
    const item = makeItem('1', 'GitHub');
    const signedOut = {
      credentials: { userStatus: CredentialStatus.SignedOut },
    };
    const signedIn = { credentials: { userStatus: CredentialStatus.SignedIn } };
    const onFetchDetails = vi
      .fn()
      .mockResolvedValueOnce(signedOut) // initial panel open
      .mockResolvedValueOnce(signedOut) // 1st post-login attempt: still stale
      .mockResolvedValueOnce(signedIn); // 2nd post-login attempt: caught up
    const onLogin = vi.fn().mockResolvedValue(undefined);
    render(
      <Catalog
        items={[item]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        onLogin={onLogin}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    await userEvent.click(screen.getByRole('button', { name: 'LoginTrigger' }));

    expect(onLogin).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), {
      level: CredentialsLevel.User,
    });
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(3));
    expect(screen.getByText('userStatus:SIGNED_IN')).toBeTruthy();
  });

  it('stops retrying the post-logout details refetch once it reports signed-out', async () => {
    const item = makeItem('1', 'GitHub');
    const signedIn = { credentials: { userStatus: CredentialStatus.SignedIn } };
    const signedOut = {
      credentials: { userStatus: CredentialStatus.SignedOut },
    };
    const onFetchDetails = vi
      .fn()
      .mockResolvedValueOnce(signedIn) // initial panel open
      .mockResolvedValueOnce(signedOut); // post-logout attempt: already caught up
    const onLogout = vi.fn().mockResolvedValue(undefined);
    render(
      <Catalog
        items={[item]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        onLogout={onLogout}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    await userEvent.click(
      screen.getByRole('button', { name: 'LogoutTrigger' }),
    );

    expect(onLogout).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1' }),
      { level: CredentialsLevel.User },
    );
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(2));
    expect(screen.getByText('userStatus:SIGNED_OUT')).toBeTruthy();
    // No further retries once signed-out is confirmed on the first attempt.
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
    expect(onFetchDetails).toHaveBeenCalledTimes(2);
  });

  it('refetches the details after a repair until no level reads as signed in', async () => {
    const item = makeItem('1', 'GitHub');
    const signedIn = { credentials: { userStatus: CredentialStatus.SignedIn } };
    const signedOut = {
      credentials: { userStatus: CredentialStatus.SignedOut },
    };
    const onFetchDetails = vi
      .fn()
      .mockResolvedValueOnce(signedIn)
      .mockResolvedValueOnce(signedOut);
    const onRepair = vi.fn().mockResolvedValue(undefined);
    render(
      <Catalog
        items={[item]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        onRepair={onRepair}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    await userEvent.click(
      screen.getByRole('button', { name: 'RepairTrigger' }),
    );

    expect(onRepair).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(2));
    expect(screen.getByText('userStatus:SIGNED_OUT')).toBeTruthy();
  });

  it('keeps refetching the details after a repair while the global level still reads as signed in', async () => {
    const item = makeItem('1', 'GitHub');
    const globalSignedIn = {
      credentials: {
        userStatus: CredentialStatus.SignedOut,
        globalStatus: CredentialStatus.SignedIn,
      },
    };
    const allSignedOut = {
      credentials: {
        userStatus: CredentialStatus.SignedOut,
        globalStatus: CredentialStatus.SignedOut,
      },
    };
    const onFetchDetails = vi
      .fn()
      .mockResolvedValueOnce(globalSignedIn) // initial panel open
      .mockResolvedValueOnce(globalSignedIn) // first post-repair attempt: stale
      .mockResolvedValueOnce(allSignedOut); // second attempt: caught up
    const onRepair = vi.fn().mockResolvedValue(undefined);
    render(
      <Catalog
        items={[item]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        onRepair={onRepair}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    await userEvent.click(
      screen.getByRole('button', { name: 'RepairTrigger' }),
    );

    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(3));
    expect(screen.getByText('globalStatus:SIGNED_OUT')).toBeTruthy();
  });

  it('does not refetch the details after a failed repair', async () => {
    const item = makeItem('1', 'GitHub');
    const onFetchDetails = vi.fn().mockResolvedValue({
      credentials: { userStatus: CredentialStatus.SignedIn },
    });
    const onRepair = vi.fn().mockRejectedValue(new Error('repair failed'));
    render(
      <Catalog
        items={[item]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        onRepair={onRepair}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    await userEvent.click(
      screen.getByRole('button', { name: 'RepairTrigger' }),
    );

    await waitFor(() => expect(onRepair).toHaveBeenCalledOnce());
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)));
    expect(onFetchDetails).toHaveBeenCalledOnce();
  });

  it('forwards isUnpublishDirect to the details panel', async () => {
    const isUnpublishDirect = vi.fn().mockReturnValue(true);
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        isUnpublishDirect={isUnpublishDirect}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(screen.getByText('unpublishDirect:true')).toBeTruthy();
    expect(isUnpublishDirect).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1' }),
      ['Org'],
    );
  });

  it('forwards onDownload and isDownloadVisible to the details panel', async () => {
    const onDownload = vi.fn();
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        onDownload={onDownload}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'DownloadTrigger' }),
    );

    expect(onDownload).toHaveBeenCalledWith(
      expect.objectContaining({ id: '1' }),
    );
  });

  it('lets isRevokeShareVisible hide the revoke action in the details panel', async () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        onRevokeShare={vi.fn()}
        isRevokeShareVisible={() => false}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(
      screen.queryByRole('button', { name: 'RevokeShareTrigger' }),
    ).toBeNull();
  });

  it('lets isDownloadVisible hide the download action in the details panel', async () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        onDownload={vi.fn()}
        isDownloadVisible={() => false}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(
      screen.queryByRole('button', { name: 'DownloadTrigger' }),
    ).toBeNull();
  });

  it('renders fetched details, overriding static item.details, once resolved', async () => {
    const fetched = { overview: { sections: [] } };
    let resolveFetch: (value: typeof fetched) => void = () => undefined;
    const onFetchDetails = vi.fn(
      () =>
        new Promise<typeof fetched>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', {
            details: { pricing: { prices: [] } },
          }),
        ]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));
    expect(screen.getByText('isDetailsLoading:true')).toBeTruthy();

    resolveFetch(fetched);
    await screen.findByText(`details:${JSON.stringify(fetched)}`);
    expect(screen.getByText('isDetailsLoading:false')).toBeTruthy();
  });

  it('applies only the second response when the same item is closed and reopened while a request is pending', async () => {
    vi.useFakeTimers();
    const first = { overview: { sections: [{ title: 'First', specs: [] }] } };
    const second = { overview: { sections: [{ title: 'Second', specs: [] }] } };
    let resolveFirst: (value: typeof first) => void = () => undefined;
    let resolveSecond: (value: typeof second) => void = () => undefined;
    const onFetchDetails = vi
      .fn()
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveFirst = resolve)),
      )
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveSecond = resolve)),
      );

    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Claude' }));
    act(() => vi.advanceTimersByTime(20));
    expect(onFetchDetails).toHaveBeenCalledOnce();
    expect(screen.getByText('isOpen:true')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'ClosePanel' }));
    expect(screen.getByText('isOpen:false')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Claude' }));
    expect(onFetchDetails).toHaveBeenCalledTimes(2);

    /* The previous close animation must not clear the reopened panel. */
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByText('isDetailsLoading:true')).toBeTruthy();
    expect(screen.getByText('isOpen:true')).toBeTruthy();

    await act(async () => resolveSecond(second));
    expect(screen.getByText(`details:${JSON.stringify(second)}`)).toBeTruthy();
    expect(screen.getByText('isDetailsLoading:false')).toBeTruthy();

    /* A stale response must not overwrite the newer response. */
    await act(async () => resolveFirst(first));
    expect(screen.getByText(`details:${JSON.stringify(second)}`)).toBeTruthy();
    expect(screen.queryByText(`details:${JSON.stringify(first)}`)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'ClosePanel' }));
    act(() => vi.advanceTimersByTime(300));
    expect(screen.queryByRole('button', { name: 'ClosePanel' })).toBeNull();
  });

  it('applies no state and keeps the panel closed when a response arrives after close', async () => {
    let resolveFetch: (value: { overview: { sections: [] } }) => void = () =>
      undefined;
    const onFetchDetails = vi.fn(
      () =>
        new Promise<{ overview: { sections: [] } }>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    await userEvent.click(screen.getByRole('button', { name: 'ClosePanel' }));
    resolveFetch({ overview: { sections: [] } });

    /* handleCloseDetails clears selectedItem/fetchedDetails/isDetailsLoading after a 300ms exit delay. */
    await act(() => new Promise((resolve) => setTimeout(resolve, 350)));

    expect(screen.queryByText('Claude', { selector: 'span' })).toBeNull();
  });

  it('discards the first response when switching to a different item mid-flight', async () => {
    const itemAResult = { overview: { sections: [{ title: 'A', specs: [] }] } };
    const itemBResult = { overview: { sections: [{ title: 'B', specs: [] }] } };
    let resolveA: (value: typeof itemAResult) => void = () => undefined;
    let resolveB: (value: typeof itemBResult) => void = () => undefined;
    const onFetchDetails = vi
      .fn()
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveA = resolve)),
      )
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveB = resolve)),
      );

    render(
      <Catalog
        items={[makeItem('1', 'Claude'), makeItem('2', 'Gemini')]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    await userEvent.click(screen.getByRole('button', { name: 'Gemini' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(2));

    /* Stale response for Claude resolves after Gemini's fetch has started. */
    resolveA(itemAResult);
    resolveB(itemBResult);

    await screen.findByText(`details:${JSON.stringify(itemBResult)}`);
    expect(
      screen.queryByText(`details:${JSON.stringify(itemAResult)}`),
    ).toBeNull();
  });

  it('keeps already fetched details readable while a post-login retry refetches them', async () => {
    const item = makeItem('1', 'GitHub');
    const cachedTabs = { tools: { tools: [{ name: 'search' }] } };
    const cached = {
      ...cachedTabs,
      credentials: { userStatus: CredentialStatus.SignedOut },
    };
    let resolveRetry: (value: unknown) => void = () => undefined;
    const onFetchDetails = vi
      .fn()
      .mockResolvedValueOnce(cached)
      .mockImplementationOnce(
        () => new Promise((resolve) => (resolveRetry = resolve)),
      );
    const onLogin = vi.fn().mockResolvedValue(undefined);

    render(
      <Catalog
        items={[item]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        onLogin={onLogin}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    await screen.findByText(`details:${JSON.stringify(cachedTabs)}`);

    await userEvent.click(screen.getByRole('button', { name: 'LoginTrigger' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(2));

    expect(screen.getByText('isDetailsLoading:false')).toBeTruthy();
    expect(
      screen.getByText(`details:${JSON.stringify(cachedTabs)}`),
    ).toBeTruthy();

    await act(async () => {
      resolveRetry({
        ...cached,
        credentials: { userStatus: CredentialStatus.SignedIn },
      });
    });
  });

  it('bails out of the post-login retry loop when the panel closes between attempts', async () => {
    const item = makeItem('1', 'GitHub');
    const signedOut = {
      credentials: { userStatus: CredentialStatus.SignedOut },
    };
    const onFetchDetails = vi.fn().mockResolvedValue(signedOut);
    const onLogin = vi.fn().mockResolvedValue(undefined);

    render(
      <Catalog
        items={[item]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        onLogin={onLogin}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'GitHub' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    await userEvent.click(screen.getByRole('button', { name: 'LoginTrigger' }));
    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(2));

    await userEvent.click(screen.getByRole('button', { name: 'ClosePanel' }));

    /* Retries would otherwise continue every 300ms up to POST_AUTH_REFRESH_ATTEMPTS. */
    await act(() => new Promise((resolve) => setTimeout(resolve, 700)));

    expect(onFetchDetails).toHaveBeenCalledTimes(2);
  });

  it('falls back to static item.details when onFetchDetails resolves undefined', async () => {
    const staticDetails = { pricing: { prices: [] } };
    const onFetchDetails = vi.fn().mockResolvedValue(undefined);

    render(
      <Catalog
        items={[makeItem('1', 'Claude', { details: staticDetails })]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(
      await screen.findByText(`details:${JSON.stringify(staticDetails)}`),
    ).toBeTruthy();
  });

  it('does not fetch details or show a loading state when onFetchDetails is absent', async () => {
    render(<Catalog items={[makeItem('1', 'Claude')]} favorites={[]} />);

    await userEvent.click(screen.getByRole('button', { name: 'Claude' }));

    expect(screen.getByText('isDetailsLoading:false')).toBeTruthy();
    expect(screen.getByText('details:null')).toBeTruthy();
  });

  it('opens the details panel automatically for initialDetailsItemId', () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude'), makeItem('2', 'Gemini')]}
        favorites={[]}
        initialDetailsItemId="2"
      />,
    );

    expect(screen.getByText('Gemini', { selector: 'span' })).toBeTruthy();
  });

  it('does nothing when initialDetailsItemId matches no item', () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        initialDetailsItemId="missing"
      />,
    );

    expect(screen.queryByText('Claude', { selector: 'span' })).toBeNull();
  });

  it('reopens the details panel when initialDetailsItemId reappears after being cleared', async () => {
    const onFetchDetails = vi.fn().mockResolvedValue(undefined);
    const items = [makeItem('1', 'Claude')];
    const { rerender } = render(
      <Catalog
        items={items}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        initialDetailsItemId="1"
      />,
    );

    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    rerender(
      <Catalog
        items={items}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        initialDetailsItemId={undefined}
      />,
    );
    rerender(
      <Catalog
        items={items}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        initialDetailsItemId="1"
      />,
    );

    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledTimes(2));
  });

  it('does not reopen the details panel for the same initialDetailsItemId across an items identity change', async () => {
    const onFetchDetails = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        initialDetailsItemId="1"
      />,
    );

    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());

    rerender(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        onFetchDetails={onFetchDetails}
        initialDetailsItemId="1"
      />,
    );

    await waitFor(() => expect(onFetchDetails).toHaveBeenCalledOnce());
  });

  it('defaults to recently-updated sort and empty filters when uncontrolled', () => {
    render(<Catalog items={[]} favorites={[]} />);
    expect(screen.getByText('sortKey:recently-updated')).toBeTruthy();
  });

  it('uses the controlled sortKey prop instead of internal default', () => {
    render(
      <Catalog items={[]} favorites={[]} sortKey={CatalogSortKey.Newest} />,
    );
    expect(screen.getByText('sortKey:newest')).toBeTruthy();
  });

  it('calls onSortChange when the sort option changes', async () => {
    const onSortChange = vi.fn();
    render(<Catalog items={[]} favorites={[]} onSortChange={onSortChange} />);

    await userEvent.click(screen.getByRole('button', { name: 'Sort Newest' }));

    expect(onSortChange).toHaveBeenCalledWith(CatalogSortKey.Newest);
  });

  it('uses the controlled filterTopics prop instead of internal state', () => {
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { topics: ['Free'] }),
          makeItem('2', 'Gemini', { topics: ['Paid'] }),
        ]}
        favorites={[]}
        filterTopics={new Set(['Paid'])}
      />,
    );

    expect(
      screen.getByRole('grid', { name: 'catalog grid' }).textContent,
    ).toContain('1 items');
  });

  it('calls onFilterTopicsChange when a topic filter is applied', async () => {
    const onFilterTopicsChange = vi.fn();
    render(
      <Catalog
        items={[makeItem('1', 'Claude', { topics: ['Free'] })]}
        favorites={[]}
        onFilterTopicsChange={onFilterTopicsChange}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Free' }));

    expect(onFilterTopicsChange).toHaveBeenCalledWith(new Set(['Free']));
  });

  it('uses the controlled folderSelection prop instead of internal state', () => {
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { isMyApp: true }),
          makeItem('2', 'Gemini', { isMyApp: false }),
        ]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
      />,
    );

    expect(
      screen.getByRole('grid', { name: 'catalog grid' }).textContent,
    ).toContain('1 items');
  });

  it('calls onFolderSelectionChange when a folder is picked', async () => {
    const onFolderSelectionChange = vi.fn();
    render(
      <Catalog
        items={[]}
        favorites={[]}
        onFolderSelectionChange={onFolderSelectionChange}
      />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Personal folder' }),
    );

    expect(onFolderSelectionChange).toHaveBeenCalledWith({
      root: CatalogFolderRootKind.Personal,
      path: [],
    });
  });

  it('defaults the active tab to the first tab when uncontrolled', () => {
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { type: CatalogEntityType.Model }),
          makeItem('2', 'My Prompt', { type: CatalogEntityType.Prompt }),
        ]}
        favorites={[]}
      />,
    );

    expect(
      screen
        .getByRole('tab', { name: /Models/i })
        .getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('uses the controlled activeTab prop instead of internal state', () => {
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { type: CatalogEntityType.Model }),
          makeItem('2', 'My Prompt', { type: CatalogEntityType.Prompt }),
        ]}
        favorites={[]}
        activeTab={CatalogEntityType.Prompt}
      />,
    );

    expect(
      screen
        .getByRole('tab', { name: /Prompts/i })
        .getAttribute('aria-selected'),
    ).toBe('true');
  });

  it('renders the controlled tabs prop instead of tabs derived from items, keeping the grid limited to items', () => {
    const wideTabs = buildCatalogTabs([
      makeItem('1', 'Claude', { type: CatalogEntityType.Agent }),
      makeItem('2', 'GPT', { type: CatalogEntityType.Model }),
      makeItem('3', 'My Prompt', { type: CatalogEntityType.Prompt }),
    ]);

    render(
      <Catalog
        items={[makeItem('1', 'Claude', { type: CatalogEntityType.Agent })]}
        tabs={wideTabs}
        favorites={[]}
        activeTab={CatalogEntityType.Agent}
      />,
    );

    expect(screen.getByRole('tab', { name: /Models/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Agents/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Prompts/i })).toBeTruthy();
    expect(
      screen.getByRole('grid', { name: 'catalog grid' }).textContent,
    ).toContain('1 items');
  });

  describe('tab membership', () => {
    const membershipItems = [
      makeItem('model', 'GPT', { type: CatalogEntityType.Model }),
      makeItem('dual', 'Dual app', {
        type: CatalogEntityType.Agent,
        catalogTabs: [CatalogEntityType.Agent, CatalogEntityType.Toolset],
      }),
      makeItem('mcp', 'MCP app', {
        type: CatalogEntityType.Agent,
        catalogTabs: [CatalogEntityType.Toolset],
      }),
    ];

    it('lists a membership-only Toolsets item outside the Agents tab', () => {
      render(
        <Catalog
          items={membershipItems}
          favorites={[]}
          activeTab={CatalogEntityType.Agent}
        />,
      );

      expect(screen.getByRole('button', { name: 'Dual app' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'MCP app' })).toBeNull();
      expect(screen.getByRole('tab', { name: /Toolsets/i })).toBeTruthy();
    });

    it('shows Toolsets members, including applications, under the Toolsets tab', () => {
      render(
        <Catalog
          items={membershipItems}
          favorites={[]}
          activeTab={CatalogEntityType.Toolset}
        />,
      );

      expect(screen.getByRole('button', { name: 'Dual app' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'MCP app' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'GPT' })).toBeNull();
    });

    it('opens the same item details from the Toolsets tab', async () => {
      render(
        <Catalog
          items={membershipItems}
          favorites={[]}
          activeTab={CatalogEntityType.Toolset}
        />,
      );

      await userEvent.click(screen.getByRole('button', { name: 'Dual app' }));

      expect(screen.getByText('Dual app', { selector: 'span' })).toBeTruthy();
    });
  });

  it('renders the controlled topicOptions prop instead of options derived from items', () => {
    const wideTopicOptions = getTopicOptions([
      makeItem('1', 'Claude', { topics: ['Free'] }),
      makeItem('2', 'GPT', { topics: ['Paid'] }),
    ]);

    render(
      <Catalog
        items={[makeItem('1', 'Claude', { topics: ['Free'] })]}
        topicOptions={wideTopicOptions}
        favorites={[]}
      />,
    );

    expect(screen.getByRole('button', { name: 'Free' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Paid' })).toBeTruthy();
  });

  it('falls back to deriving tabs and Topics options from items when tabs/topicOptions are omitted', () => {
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', {
            type: CatalogEntityType.Agent,
            topics: ['Free'],
          }),
          makeItem('2', 'My Prompt', { type: CatalogEntityType.Prompt }),
        ]}
        favorites={[]}
      />,
    );

    expect(screen.getByRole('tab', { name: /Agents/i })).toBeTruthy();
    expect(screen.getByRole('tab', { name: /Prompts/i })).toBeTruthy();
    expect(screen.queryByRole('tab', { name: /Models/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Free' })).toBeTruthy();
  });

  it('renders no tab row when every item shares one entity type', () => {
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { type: CatalogEntityType.Agent }),
          makeItem('2', 'GPT', { type: CatalogEntityType.Agent }),
        ]}
        favorites={[]}
      />,
    );

    expect(screen.queryByRole('tablist')).toBeNull();
    expect(
      screen.getByRole('grid', { name: 'catalog grid' }).textContent,
    ).toContain('2 items');
  });

  it('renders no tab row when items are empty', () => {
    render(<Catalog items={[]} favorites={[]} />);

    expect(screen.queryByRole('tablist')).toBeNull();
  });

  describe('renderCard', () => {
    const cardItems = [makeItem('1', 'Claude'), makeItem('2', 'Gemini')];

    it('renders the supplied card for every listed item in place of the built-in one', () => {
      render(
        <Catalog
          items={cardItems}
          favorites={[]}
          renderCard={({ item }) => <span>host-card-{item.name}</span>}
        />,
      );

      expect(screen.getByText('host-card-Claude')).toBeTruthy();
      expect(screen.getByText('host-card-Gemini')).toBeTruthy();
    });

    it('keeps the built-in cards when renderCard is not passed', () => {
      render(<Catalog items={cardItems} favorites={[]} />);

      expect(screen.getByRole('button', { name: 'Claude' })).toBeTruthy();
    });

    it('opens the item details when the supplied card calls onClick', async () => {
      const user = userEvent.setup();
      const onCardClick = vi.fn();
      render(
        <Catalog
          items={cardItems}
          favorites={[]}
          onCardClick={onCardClick}
          renderCard={({ item, onClick }) => (
            <button onClick={onClick}>open-{item.name}</button>
          )}
        />,
      );

      await user.click(screen.getByRole('button', { name: 'open-Gemini' }));

      expect(onCardClick).toHaveBeenCalledWith(cardItems[1]);
    });

    it('forwards cardHeight to the grid', () => {
      render(<Catalog items={cardItems} favorites={[]} cardHeight={180} />);

      expect(screen.getByText('cardHeight:180')).toBeTruthy();
    });

    it('leaves cardHeight unset by default', () => {
      render(<Catalog items={cardItems} favorites={[]} />);

      expect(screen.queryByText(/cardHeight:/)).toBeNull();
    });
  });

  describe('renderToolbar', () => {
    const toolbarItems = [
      makeItem('1', 'Claude', { topics: ['Free'] }),
      makeItem('2', 'Gemini', { topics: ['Paid'] }),
    ];

    it('renders the built-in toolbar when renderToolbar is not passed', () => {
      render(<Catalog items={toolbarItems} favorites={[]} />);

      expect(screen.getByPlaceholderText('search')).toBeTruthy();
    });

    it('renders the supplied node in place of the built-in toolbar', () => {
      render(
        <Catalog
          items={toolbarItems}
          favorites={[]}
          renderToolbar={() => <div>Host toolbar</div>}
        />,
      );

      expect(screen.getByText('Host toolbar')).toBeTruthy();
      expect(screen.queryByPlaceholderText('search')).toBeNull();
    });

    it('hands the slot the toolbar props, with totalCount following the listing', () => {
      const renderToolbar = vi.fn(
        ({ totalCount, filterValues }: ToolbarProps) => (
          <span>{`count:${totalCount} topics:${[...(filterValues ?? [])].sort().join(',')}`}</span>
        ),
      );
      render(
        <Catalog
          items={toolbarItems}
          favorites={[]}
          renderToolbar={renderToolbar}
        />,
      );

      expect(screen.getByText('count:2 topics:Free,Paid')).toBeTruthy();
    });

    it('lets the slot drive the search query', async () => {
      const user = userEvent.setup();
      render(
        <Catalog
          items={toolbarItems}
          favorites={[]}
          renderToolbar={({ query, onQueryChange }) => (
            <input
              aria-label="host search"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
            />
          )}
        />,
      );

      await user.type(screen.getByLabelText('host search'), 'Gem');

      const grid = screen.getByRole('grid', { name: 'catalog grid' });
      expect(grid.textContent).toContain('1 items');
    });

    it('lets the slot drive the topic filter', async () => {
      const user = userEvent.setup();
      render(
        <Catalog
          items={toolbarItems}
          favorites={[]}
          renderToolbar={({ filters, onFiltersChange }) => (
            <button
              onClick={() =>
                onFiltersChange?.(new Set([...(filters ?? []), 'Paid']))
              }
            >
              Host filter
            </button>
          )}
        />,
      );

      await user.click(screen.getByText('Host filter'));

      const grid = screen.getByRole('grid', { name: 'catalog grid' });
      expect(grid.textContent).toContain('1 items');
    });

    it('passes the search input ref so scroll-to-top can focus the host input', () => {
      render(
        <Catalog
          items={toolbarItems}
          favorites={[]}
          renderToolbar={({ searchInputRef }) => (
            <input aria-label="host search" ref={searchInputRef} />
          )}
        />,
      );

      expect(screen.getByLabelText('host search')).toBeTruthy();
    });

    it('re-renders the slot with the new view mode after the slot changes it', async () => {
      const user = userEvent.setup();
      render(
        <Catalog
          items={toolbarItems}
          favorites={[]}
          renderToolbar={({ viewMode, onViewModeChange }) => (
            <button onClick={() => onViewModeChange(CatalogViewMode.Cards)}>
              {`mode:${viewMode}`}
            </button>
          )}
        />,
      );

      await user.click(screen.getByText(`mode:${CatalogViewMode.Grid}`));

      expect(screen.getByText(`mode:${CatalogViewMode.Cards}`)).toBeTruthy();
    });
  });

  it('renders the default empty state (CardGrid) when renderEmptyState is not passed', () => {
    render(<Catalog items={[]} favorites={[]} />);

    expect(screen.getByLabelText('catalog grid')).toBeTruthy();
  });

  it('falls back to the default empty state (CardGrid) when renderEmptyState returns null', () => {
    render(<Catalog items={[]} favorites={[]} renderEmptyState={() => null} />);

    expect(screen.getByLabelText('catalog grid')).toBeTruthy();
  });

  it('falls back to the default empty state (CardGrid) when renderEmptyState returns undefined', () => {
    render(
      <Catalog items={[]} favorites={[]} renderEmptyState={() => undefined} />,
    );

    expect(screen.getByLabelText('catalog grid')).toBeTruthy();
  });

  it('renders the custom empty state instead of the default when it resolves a node', () => {
    render(
      <Catalog
        items={[]}
        favorites={[]}
        renderEmptyState={() => <span>Nothing here yet</span>}
      />,
    );

    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    expect(screen.queryByLabelText('catalog grid')).toBeNull();
    expect(screen.queryByText('No items')).toBeNull();
  });

  it('names the active tab in the empty-state title and description', () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude', { type: CatalogEntityType.Model })]}
        favorites={[]}
        activeTab={CatalogEntityType.Agent}
        titles={{
          emptyTitle: (tab) => `No ${tab} yet`,
          emptyDescription: (tab) => `${tab} will appear here.`,
        }}
      />,
    );

    expect(
      screen.getByText(
        `No ${CatalogEntityType.Agent} yet ${CatalogEntityType.Agent} will appear here.`,
      ),
    ).toBeTruthy();
  });

  it('passes the active tab to the no-results title', async () => {
    const noResultsTitle = vi.fn(
      (query: string, tab: string) => `No ${tab} found for ${query}`,
    );
    render(
      <Catalog
        items={[makeItem('1', 'Claude', { type: CatalogEntityType.Model })]}
        favorites={[]}
        titles={{ noResultsTitle }}
      />,
    );

    await userEvent.type(screen.getByPlaceholderText('search'), 'zzz');

    expect(noResultsTitle).toHaveBeenLastCalledWith(
      'zzz',
      CatalogEntityType.Model,
    );
  });

  it('renders the personal empty state with a Create button when the Personal folder has nothing to show', () => {
    const onCreateClick = vi.fn();
    render(
      <Catalog
        items={[makeItem('1', 'Claude', { type: CatalogEntityType.Agent })]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
        hidePageTitle
        onCreateClick={onCreateClick}
        titles={{
          myAppsEmptyTitle: (tab) => `No personal ${tab} yet`,
          myAppsEmptyDescription: 'Create your first one.',
        }}
      />,
    );

    expect(
      screen.getByText(`No personal ${CatalogEntityType.Agent} yet`),
    ).toBeTruthy();
    expect(screen.getByText('Create your first one.')).toBeTruthy();
    expect(screen.queryByLabelText('catalog grid')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Create' })).toHaveLength(2);
  });

  it('omits the Create button from the personal empty state in a read-only catalog', () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
        isReadonly
      />,
    );

    expect(screen.getByText('No personal items yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create' })).toBeNull();
  });

  it("runs the active tab's lone create option from the personal empty state", async () => {
    const onCreateToolset = vi.fn();
    const onCreateClick = vi.fn();
    render(
      <Catalog
        items={[makeItem('1', 'Tools', { type: CatalogEntityType.Toolset })]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
        hidePageTitle
        onCreateClick={onCreateClick}
        createMenuByTab={{
          [CatalogEntityType.Toolset]: {
            options: [
              {
                key: 'toolset',
                label: 'Create toolset',
                onClick: onCreateToolset,
              },
            ],
          },
        }}
      />,
    );

    const [, emptyStateCreate] = screen.getAllByRole('button', {
      name: 'Create',
    });
    await userEvent.click(emptyStateCreate);

    expect(onCreateToolset).toHaveBeenCalledOnce();
    expect(onCreateClick).not.toHaveBeenCalled();
  });

  it('runs the lone option directly even when the header has a full create menu', async () => {
    const onCreatePrompt = vi.fn();
    render(
      <Catalog
        items={[makeItem('1', 'Prompt', { type: CatalogEntityType.Prompt })]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
        hidePageTitle
        createOptions={[
          { key: 'prompt', label: 'Prompt', onClick: vi.fn() },
          { key: 'toolset', label: 'Toolset', onClick: vi.fn() },
        ]}
        createMenuByTab={{
          [CatalogEntityType.Prompt]: {
            options: [
              { key: 'prompt', label: 'Prompt', onClick: onCreatePrompt },
            ],
          },
        }}
      />,
    );

    const [, emptyStateCreate] = screen.getAllByRole('button', {
      name: 'Create',
    });
    await userEvent.click(emptyStateCreate);

    expect(onCreatePrompt).toHaveBeenCalledOnce();
  });

  it('keeps the default empty state on a tab without a create menu', () => {
    render(
      <Catalog
        items={[makeItem('1', 'Claude', { type: CatalogEntityType.Model })]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
        hidePageTitle
        onCreateClick={vi.fn()}
        createMenuByTab={{
          [CatalogEntityType.Toolset]: {
            options: [{ key: 'toolset', label: 'Create toolset' }],
          },
        }}
      />,
    );

    expect(screen.queryByText('No personal items yet')).toBeNull();
    expect(screen.getByLabelText('catalog grid')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Create' })).toHaveLength(1);
  });

  it('keeps the default empty state outside the Personal folder', () => {
    render(<Catalog items={[]} favorites={[]} />);

    expect(screen.queryByText('No personal items yet')).toBeNull();
    expect(screen.getByLabelText('catalog grid')).toBeTruthy();
  });

  it('prefers renderEmptyState over the personal empty state', () => {
    render(
      <Catalog
        items={[]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
        renderEmptyState={() => <span>Nothing here yet</span>}
      />,
    );

    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    expect(screen.queryByText('No personal items yet')).toBeNull();
  });

  it('does not invoke renderEmptyState when the result set is non-empty', () => {
    const renderEmptyState = vi.fn(() => <span>Nothing here yet</span>);
    render(
      <Catalog
        items={[makeItem('1', 'Claude')]}
        favorites={[]}
        renderEmptyState={renderEmptyState}
      />,
    );

    expect(renderEmptyState).not.toHaveBeenCalled();
  });

  it('does not invoke renderEmptyState while loading, even with an empty result set', () => {
    const renderEmptyState = vi.fn(() => <span>Nothing here yet</span>);
    render(
      <Catalog
        items={[]}
        favorites={[]}
        isLoading
        renderEmptyState={renderEmptyState}
      />,
    );

    expect(renderEmptyState).not.toHaveBeenCalled();
  });

  it('renders exactly one instance of the custom empty state when switching view mode', async () => {
    render(
      <Catalog
        items={[]}
        favorites={[]}
        renderEmptyState={() => <span>Nothing here yet</span>}
      />,
    );

    expect(screen.getAllByText('Nothing here yet')).toHaveLength(1);

    await userEvent.click(screen.getByRole('button', { name: 'List view' }));

    expect(screen.getAllByText('Nothing here yet')).toHaveLength(1);
  });

  it('keeps rendering toolbar and page chrome while the custom empty state is shown', () => {
    render(
      <Catalog
        items={[]}
        favorites={[]}
        renderEmptyState={() => <span>Nothing here yet</span>}
      />,
    );

    expect(screen.getByText('Nothing here yet')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Catalog' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create' })).toBeTruthy();
    expect(screen.getByPlaceholderText('search')).toBeTruthy();
  });

  it('passes the internally-managed query, activeTab, topic filters, and folder to renderEmptyState', async () => {
    const renderEmptyState = vi.fn(() => <span>Nothing here yet</span>);
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', {
            type: CatalogEntityType.Model,
            topics: ['Free'],
          }),
        ]}
        favorites={[]}
        renderEmptyState={renderEmptyState}
      />,
    );

    await userEvent.type(screen.getByPlaceholderText('search'), 'Gemini');
    await userEvent.click(screen.getByRole('button', { name: 'Free' }));
    await userEvent.click(
      screen.getByRole('button', { name: 'Personal folder' }),
    );

    await waitFor(() =>
      expect(renderEmptyState).toHaveBeenLastCalledWith({
        query: 'Gemini',
        activeTab: CatalogEntityType.Model,
        hasTopicFilters: true,
        folderSelection: PERSONAL_FOLDER,
      }),
    );
  });

  it('passes the externally-controlled activeTab, filterTopics, and folderSelection to renderEmptyState', () => {
    const renderEmptyState = vi.fn(() => <span>Nothing here yet</span>);
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { type: CatalogEntityType.Model }),
          makeItem('2', 'My Prompt', { type: CatalogEntityType.Prompt }),
        ]}
        favorites={[]}
        activeTab={CatalogEntityType.Prompt}
        filterTopics={new Set(['Paid'])}
        folderSelection={PERSONAL_FOLDER}
        renderEmptyState={renderEmptyState}
      />,
    );

    expect(renderEmptyState).toHaveBeenCalledWith({
      query: '',
      activeTab: CatalogEntityType.Prompt,
      hasTopicFilters: true,
      folderSelection: PERSONAL_FOLDER,
    });
  });

  it('reports an empty activeTab in the context when there is no active tab', () => {
    const renderEmptyState = vi.fn(() => <span>Nothing here yet</span>);
    render(
      <Catalog items={[]} favorites={[]} renderEmptyState={renderEmptyState} />,
    );

    expect(renderEmptyState).toHaveBeenCalledWith(
      expect.objectContaining({ activeTab: '' }),
    );
  });

  it('stops rendering the custom empty state once the result set becomes non-empty', () => {
    const items = [makeItem('1', 'Claude', { topics: ['Free'] })];
    const { rerender } = render(
      <Catalog
        items={[]}
        favorites={[]}
        renderEmptyState={() => <span>Nothing here yet</span>}
      />,
    );
    expect(screen.getByText('Nothing here yet')).toBeTruthy();

    rerender(
      <Catalog
        items={items}
        favorites={[]}
        renderEmptyState={() => <span>Nothing here yet</span>}
      />,
    );

    expect(screen.queryByText('Nothing here yet')).toBeNull();
    expect(
      screen.getByRole('grid', { name: 'catalog grid' }).textContent,
    ).toContain('1 items');
  });

  it('calls onActiveTabChange with the clicked tab id', async () => {
    const onActiveTabChange = vi.fn();
    render(
      <Catalog
        items={[
          makeItem('1', 'Claude', { type: CatalogEntityType.Model }),
          makeItem('2', 'My Prompt', { type: CatalogEntityType.Prompt }),
        ]}
        favorites={[]}
        onActiveTabChange={onActiveTabChange}
      />,
    );

    await userEvent.click(screen.getByRole('tab', { name: /Prompts/i }));

    expect(onActiveTabChange).toHaveBeenCalledWith(CatalogEntityType.Prompt);
  });
});

describe('Catalog — creation gating', () => {
  const toolset: CatalogItem = {
    id: 't1',
    type: CatalogEntityType.Toolset,
    name: 'Tools',
    version: '1',
    lastUsed: 'now',
    description: '',
    folder: [],
    topics: [],
  };

  it('renders no focusable Create control anywhere when hideCreateButton is set', () => {
    render(
      <Catalog
        items={[toolset]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
        hideCreateButton
        createOptions={[{ key: 'toolset', label: 'Toolset', onClick: vi.fn() }]}
        createMenuByTab={{
          [CatalogEntityType.Toolset]: {
            options: [{ key: 'toolset', label: 'Toolset', onClick: vi.fn() }],
          },
        }}
      />,
    );

    expect(screen.queryAllByRole('button', { name: 'Create' })).toEqual([]);
    expect(screen.getByText('No personal items yet')).toBeTruthy();
  });

  it("drops the empty-state Create of a tab whose type cannot be created, keeping the header's", () => {
    render(
      <Catalog
        items={[{ ...toolset, type: CatalogEntityType.Skill }]}
        favorites={[]}
        folderSelection={PERSONAL_FOLDER}
        hidePageTitle
        createOptions={[{ key: 'prompt', label: 'Prompt', onClick: vi.fn() }]}
        createMenuByTab={{
          [CatalogEntityType.Skill]: { options: [] },
          [CatalogEntityType.Prompt]: {
            options: [{ key: 'prompt', label: 'Prompt', onClick: vi.fn() }],
          },
        }}
      />,
    );

    expect(screen.getByText('No personal items yet')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Create' })).toHaveLength(1);
    expect(screen.queryByText('Skill')).toBeNull();
  });
});

describe('Catalog — read-only', () => {
  const favorite: CatalogItem = {
    id: 'f1',
    type: CatalogEntityType.Model,
    name: 'Claude',
    version: '1',
    lastUsed: 'now',
    description: '',
    folder: [],
    topics: [],
  };

  it('withholds the Create button and the favorites strip when isReadonly is set', () => {
    render(<Catalog items={[]} favorites={[favorite]} isReadonly />);

    expect(screen.queryByRole('button', { name: 'Create' })).toBeNull();
    expect(screen.queryByText('Your favorites')).toBeNull();
  });

  it('still renders the page title when the Create button is withheld', () => {
    render(<Catalog items={[]} favorites={[]} isReadonly />);

    expect(screen.getByRole('heading', { name: 'Catalog' })).toBeTruthy();
  });
});

describe('Catalog — page title row', () => {
  it('keeps the heading and the Create button for a non-empty title', () => {
    render(<Catalog items={[]} favorites={[]} onCreateClick={vi.fn()} />);

    expect(
      screen.getByRole('heading', { level: 1, name: 'Catalog' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create' })).toBeTruthy();
  });

  it('renders no heading for an empty title and keeps Create at the row end', () => {
    render(
      <Catalog
        items={[]}
        favorites={[]}
        titles={{ pageTitle: '' }}
        onCreateClick={vi.fn()}
      />,
    );

    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    const createButton = screen.getByRole('button', { name: 'Create' });
    // Layout lives on the wrapper's class; no Testing Library query reports it.
    // eslint-disable-next-line testing-library/no-node-access
    const createWrapper = createButton.parentElement as HTMLElement;
    expect(createWrapper.className).toContain('ms-auto');
  });
});

describe('Catalog — public class names', () => {
  /*
   * A lost public class fails silently: the build passes, types pass, lint
   * passes, and a host's stylesheet simply stops applying. The set is the
   * catalog's layout skeleton, so each piece is asserted from something that
   * has a role or text of its own.
   */
  it('stamps the catalog root', () => {
    render(<Catalog items={[]} favorites={[]} />);

    /*
     * The root is the `section` the catalog names itself with. The toolbar,
     * the cards and the list view are stubbed out in this file, so each of
     * their classes is asserted in that component's own spec instead.
     */
    expect(screen.getByRole('region', { name: 'Catalog' }).classList).toContain(
      CATALOG_CLASS.root,
    );
  });
});

describe('Catalog — scroll to top', () => {
  const CLIENT_HEIGHT = 600;
  let pendingFrames: FrameRequestCallback[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    pendingFrames = [];
    vi.stubGlobal(
      'requestIdleCallback',
      vi.fn(() => 1),
    );
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      pendingFrames.push(callback);
      return pendingFrames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      } as unknown as MediaQueryList),
    );
  });

  /* Not afterEach: the unmount that follows each test still cancels idle work. */
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const flushFrames = () => {
    act(() => {
      const frames = pendingFrames;
      pendingFrames = [];
      frames.forEach((frame) => frame(0));
    });
  };

  /*
   * The scroll body has no role of its own, so it is reached from the search
   * field it contains; jsdom has no layout, so its geometry is stubbed here.
   */
  const getScrollBody = () => {
    const search = screen.getByPlaceholderText('search');
    // eslint-disable-next-line testing-library/no-node-access -- see above
    const scrollBody = search.closest('.overflow-y-auto') as HTMLElement;
    Object.defineProperty(scrollBody, 'clientHeight', {
      configurable: true,
      value: CLIENT_HEIGHT,
    });
    const scrollTo = vi.fn();
    scrollBody.scrollTo = scrollTo as unknown as typeof scrollBody.scrollTo;
    return { scrollBody, scrollTo };
  };

  const scrollBodyTo = (scrollBody: HTMLElement, top: number) => {
    scrollBody.scrollTop = top;
    fireEvent.scroll(scrollBody);
    flushFrames();
  };

  const items = [makeItem('1', 'Claude'), makeItem('2', 'GPT')];

  it('does not offer the button at the top of the catalog', () => {
    render(<Catalog items={items} favorites={[]} />);
    const { scrollBody } = getScrollBody();

    scrollBodyTo(scrollBody, 0);

    expect(screen.queryByRole('button', { name: 'Scroll to top' })).toBeNull();
  });

  it('offers the button once scrolled down by one screen', () => {
    render(<Catalog items={items} favorites={[]} />);
    const { scrollBody } = getScrollBody();

    scrollBodyTo(scrollBody, CLIENT_HEIGHT);

    expect(screen.getByRole('button', { name: 'Scroll to top' })).toBeTruthy();
  });

  it('scrolls back to the top and focuses search when clicked', async () => {
    render(<Catalog items={items} favorites={[]} />);
    const { scrollBody, scrollTo } = getScrollBody();
    scrollBodyTo(scrollBody, CLIENT_HEIGHT);

    await userEvent.click(
      screen.getByRole('button', { name: 'Scroll to top' }),
    );

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    // Focus is a document-level fact; no Testing Library query reports it.
    // eslint-disable-next-line testing-library/no-node-access
    expect(document.activeElement).toBe(screen.getByPlaceholderText('search'));
    expect(listViewScrollToTop).not.toHaveBeenCalled();
  });

  it('names the button with the host label', () => {
    render(
      <Catalog
        items={items}
        favorites={[]}
        titles={{ scrollToTopLabel: 'Nach oben' }}
      />,
    );
    const { scrollBody } = getScrollBody();

    scrollBodyTo(scrollBody, CLIENT_HEIGHT);

    expect(screen.getByRole('button', { name: 'Nach oben' })).toBeTruthy();
  });

  it('counts the list rows offset in list view', async () => {
    render(
      <Catalog
        items={items}
        favorites={[]}
        initialViewMode={CatalogViewMode.Cards}
      />,
    );
    const { scrollBody } = getScrollBody();
    scrollBodyTo(scrollBody, 200);

    await userEvent.click(screen.getByRole('button', { name: 'Scroll rows' }));
    flushFrames();

    expect(screen.getByRole('button', { name: 'Scroll to top' })).toBeTruthy();
  });

  it('resets the page and the list rows and focuses search with Enter', async () => {
    render(
      <Catalog
        items={items}
        favorites={[]}
        initialViewMode={CatalogViewMode.Cards}
      />,
    );
    const { scrollBody, scrollTo } = getScrollBody();
    scrollBodyTo(scrollBody, CLIENT_HEIGHT);

    screen.getByRole('button', { name: 'Scroll to top' }).focus();
    await userEvent.keyboard('{Enter}');

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
    expect(listViewScrollToTop).toHaveBeenCalledOnce();
    // Focus is a document-level fact; no Testing Library query reports it.
    // eslint-disable-next-line testing-library/no-node-access
    expect(document.activeElement).toBe(screen.getByPlaceholderText('search'));
  });

  it('does not offer the button while loading', () => {
    render(<Catalog items={items} favorites={[]} isLoading />);

    expect(screen.queryByRole('button', { name: 'Scroll to top' })).toBeNull();
  });

  it('announces loading with the English default after the skeleton delay', () => {
    vi.useFakeTimers();
    render(<Catalog items={items} favorites={[]} isLoading />);

    expect(screen.getByRole('status').textContent).toBe('');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByRole('status').textContent).toBe('Loading catalog');
    vi.useRealTimers();
  });

  it('announces loading with titles.loadingLabel after the skeleton delay', () => {
    vi.useFakeTimers();
    render(
      <Catalog
        items={items}
        favorites={[]}
        isLoading
        titles={{ loadingLabel: 'Chargement…' }}
      />,
    );

    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByRole('status').textContent).toBe('Chargement…');
    vi.useRealTimers();
  });
});

/* The kit shimmer marks a loading region `aria-busy`; it has no role or text of its own. */
const getBusyRegions = () => document.querySelectorAll('[aria-busy]'); // eslint-disable-line testing-library/no-node-access

describe('Catalog loading layout', () => {
  const loadingItems = [makeItem('1', 'Claude')];

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps the page heading and toolbar visible during the skeleton delay', () => {
    render(<Catalog items={[]} favorites={[]} isLoading />);

    expect(screen.getByRole('heading', { name: 'Catalog' })).toBeTruthy();
    expect(screen.getByPlaceholderText('search')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('shows no item count and holds the tab row height during the first load', () => {
    render(<Catalog items={[]} favorites={[]} isLoading />);

    expect(screen.getByText('totalCount:undefined')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('tablist', { hidden: true })).toBeTruthy();
  });

  it('holds no tab row during the first load when the host shows a single entity type', () => {
    render(
      <Catalog items={[]} favorites={[]} isLoading isTabRowHeld={false} />,
    );

    expect(screen.queryByRole('tablist', { hidden: true })).toBeNull();
  });

  it('shows no item count and holds the tab row height for a partial first response', () => {
    render(<Catalog items={loadingItems} favorites={[]} isLoading />);

    expect(screen.getByText('totalCount:undefined')).toBeTruthy();
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(screen.getByRole('tablist', { hidden: true })).toBeTruthy();
  });

  it('shows the item count and the real tab row once the first load ends', () => {
    const mixed = [
      makeItem('1', 'Claude'),
      makeItem('2', 'Search', { type: CatalogEntityType.Agent }),
    ];
    const { rerender } = render(
      <Catalog items={[]} favorites={[]} isLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<Catalog items={mixed} favorites={[]} />);
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    expect(screen.getByText('totalCount:2')).toBeTruthy();
    expect(screen.getAllByRole('tablist', { hidden: true })).toHaveLength(1);
    expect(screen.getByRole('tablist')).toBeTruthy();
  });

  it('hides the results throughout loading and announces only after the delay', () => {
    render(<Catalog items={loadingItems} favorites={[]} isLoading />);
    const region = screen.getByRole('status');

    expect(screen.queryByText('Claude')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Loading catalog');
    expect(screen.queryByText('Claude')).toBeNull();
  });

  it('reveals a fast response without announcing a skeleton', () => {
    const { rerender } = render(
      <Catalog items={[]} favorites={[]} isLoading />,
    );
    const region = screen.getByRole('status');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
    rerender(<Catalog items={loadingItems} favorites={[]} />);

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('');
    expect(screen.getByText('Claude')).toBeTruthy();
  });

  it('keeps the shown skeleton for the minimum duration before revealing results', () => {
    const { rerender } = render(
      <Catalog items={[]} favorites={[]} isLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<Catalog items={loadingItems} favorites={[]} />);

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByText('Claude')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Loading catalog');
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText('Claude')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('crossfades the results skeleton into the results, which bring their counts', () => {
    const { rerender } = render(
      <Catalog items={[]} favorites={[]} isLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<Catalog items={loadingItems} favorites={[]} />);
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    expect(screen.getByText('Claude')).toBeTruthy();
    expect(screen.getByText('totalCount:1')).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(1);
    expect(screen.getByRole('status').textContent).toBe('');

    act(() => vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS));
    expect(getBusyRegions()).toHaveLength(0);
    expect(screen.getByText('Claude')).toBeTruthy();
  });

  it('draws the whole results skeleton as one loading region', () => {
    render(<Catalog items={[]} favorites={[]} isLoading />);
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(getBusyRegions()).toHaveLength(1);
  });

  it('defers custom empty state rendering until the minimum skeleton duration ends', () => {
    const renderEmptyState = vi.fn(() => <p>Nothing loaded</p>);
    const { rerender } = render(
      <Catalog
        items={[]}
        favorites={[]}
        isLoading
        renderEmptyState={renderEmptyState}
      />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(
      <Catalog items={[]} favorites={[]} renderEmptyState={renderEmptyState} />,
    );

    expect(renderEmptyState).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.getByText('Nothing loaded')).toBeTruthy();
  });

  it('hides the favorites heading with its placeholders during the delay', () => {
    render(<Catalog items={loadingItems} favorites={[]} isFavoritesLoading />);
    const region = screen.getByRole('status');
    // eslint-disable-next-line testing-library/no-node-access -- the timing class sits on the unlabeled section around the heading
    const section = screen.getByText('Your favorites').closest('section');

    expect(section?.className).toContain('invisible');
    expect(region.textContent).toBe('');
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(section?.className).not.toContain('invisible');
    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Loading catalog');
  });

  it('keeps the favorites skeleton for its minimum duration after favorites load', () => {
    const favorite = makeItem('f1', 'Fav One');
    const { rerender } = render(
      <Catalog items={[favorite]} favorites={[]} isFavoritesLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<Catalog items={[favorite]} favorites={[favorite]} />);

    expect(screen.queryByText('fav-Fav One')).toBeNull();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.getByText('fav-Fav One')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('skips the favorites entrance when the strip takes over from the skeleton', () => {
    const favorite = makeItem('f1', 'Fav One');
    const { rerender } = render(
      <Catalog items={[favorite]} favorites={[]} isFavoritesLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<Catalog items={[favorite]} favorites={[favorite]} />);
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    expect(screen.getByText('favoritesEnter:false')).toBeTruthy();
  });

  it('crossfades the favorites skeleton into the strip, hiding the leaving copy from assistive technology', () => {
    const favorite = makeItem('f1', 'Fav One');
    const { rerender } = render(
      <Catalog items={[favorite]} favorites={[]} isFavoritesLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    expect(getBusyRegions()).toHaveLength(1);

    rerender(<Catalog items={[favorite]} favorites={[favorite]} />);
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));

    expect(screen.getByText('fav-Fav One')).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(1);
    const [leavingHeading] = screen.getAllByText('Your favorites');
    // eslint-disable-next-line testing-library/no-node-access -- the leaving skeleton section has no role of its own
    expect(leavingHeading.closest('section')?.getAttribute('aria-hidden')).toBe(
      'true',
    );

    act(() => vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS));
    expect(getBusyRegions()).toHaveLength(0);
    expect(screen.getAllByText('Your favorites')).toHaveLength(1);
  });

  it('keeps the favorites slot mounted when favorites load inside the delay', () => {
    const favorite = makeItem('f1', 'Fav One');
    const { rerender } = render(
      <Catalog items={[favorite]} favorites={[]} isFavoritesLoading />,
    );
    /*
     * The slot wrapper has no role or name; its node identity is what proves
     * it never unmounted between the placeholder and the strip.
     */
    // eslint-disable-next-line testing-library/no-node-access
    const section = screen.getByText('Your favorites').closest('section');
    // eslint-disable-next-line testing-library/no-node-access
    const slot = section?.parentElement;
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS - 1));
    rerender(<Catalog items={[favorite]} favorites={[favorite]} />);

    expect(slot?.isConnected).toBe(true);
    expect(slot?.textContent).toContain('fav-Fav One');
    expect(screen.getByText('favoritesEnter:false')).toBeTruthy();
  });

  it('plays the favorites entrance when the first favorite is starred after loading', () => {
    const favorite = makeItem('f1', 'Fav One');
    const { rerender } = render(
      <Catalog items={[favorite]} favorites={[]} isFavoritesLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<Catalog items={[favorite]} favorites={[]} />);
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.queryByText(/^favoritesEnter:/)).toBeNull();

    rerender(<Catalog items={[favorite]} favorites={[favorite]} />);

    expect(screen.getByText('favoritesEnter:true')).toBeTruthy();
  });

  it('keeps the favorites skeleton until its minimum duration ends even if there are no favorites', () => {
    const { rerender } = render(
      <Catalog items={loadingItems} favorites={[]} isFavoritesLoading />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));
    rerender(<Catalog items={loadingItems} favorites={[]} />);

    expect(screen.getByText('Your favorites')).toBeTruthy();
    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS));
    expect(screen.queryByText('Your favorites')).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('announces simultaneous results and favorites loading only once', () => {
    render(<Catalog items={[]} favorites={[]} isLoading isFavoritesLoading />);
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByRole('status').textContent).toBe('Loading catalog');
  });

  it.each([
    { case: 'results', props: { isLoading: true } },
    { case: 'favorites', props: { isFavoritesLoading: true } },
  ])(
    'draws the $case skeleton without the show delay when isSkeletonDelayed is false',
    ({ props }) => {
      render(
        <Catalog
          items={loadingItems}
          favorites={[]}
          isSkeletonDelayed={false}
          {...props}
        />,
      );
      const region = screen.getByRole('status');
      expect(region.textContent).toBe('');

      act(() => vi.advanceTimersByTime(0));

      expect(screen.getByRole('status')).toBe(region);
      expect(region.textContent).toBe('Loading catalog');
    },
  );

  it('keeps a skeleton drawn without the show delay for its minimum duration', () => {
    const { rerender } = render(
      <Catalog items={[]} favorites={[]} isLoading isSkeletonDelayed={false} />,
    );
    act(() => vi.advanceTimersByTime(0));
    rerender(
      <Catalog items={loadingItems} favorites={[]} isSkeletonDelayed={false} />,
    );

    act(() => vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1));
    expect(screen.queryByText('Claude')).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText('Claude')).toBeTruthy();
  });

  it('omits the favorites skeleton for a read-only catalog', () => {
    render(
      <Catalog
        items={loadingItems}
        favorites={[]}
        isFavoritesLoading
        isReadonly
      />,
    );
    act(() => vi.advanceTimersByTime(SKELETON_DELAY_MS));

    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.queryByText('Your favorites')).toBeNull();
  });
});
