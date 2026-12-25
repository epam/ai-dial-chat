import { ConversationKind, FilterTab } from '@epam/ai-dial-chat-shared';
import {
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advancePastSkeletonMinDuration,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
  getSkeletonRevealClassName,
} from '../../../../../../tools/testing/skeleton.mjs';
import { CONVERSATION_PANEL_CLASS } from '../../../constants/public-class-names';
import type { ConversationGroupLimit } from '../../../models/conversation-list';
import { ConversationItem } from '../../../models/panel-props';
import type {
  PinnedProjectGroup,
  PinnedProjects,
} from '../../../models/pinned-projects';
import { ConversationTypeFilter } from '../../../types/conversation-kind';
import { ConversationRowVariant } from '../../../types/conversation-row-variant';
import footerStyles from '../../GroupFooter/GroupFooter.module.scss';
import { ConversationList } from '../ConversationList';

/* The visible row range the mocked virtual list reports; `null` reports nothing. */
const renderedRange = vi.hoisted(() => ({
  current: null as { startIndex: number; stopIndex: number } | null,
}));

/* Records one entry per ConversationRow body render (its title renders once). */
const rowRenderLog = vi.hoisted((): string[] => []);

vi.mock('@epam/ai-dial-ui-kit', async () => ({
  /* The real live region: a hand-rolled stub would hide its always-mounted markup. */
  ...(await vi
    .importActual<typeof import('@epam/ai-dial-ui-kit')>('@epam/ai-dial-ui-kit')
    .then(
      ({
        LiveRegion,
        LiveRegionElement,
        LiveRegionPoliteness,
        Skeleton,
        SkeletonListRows,
        SkeletonShimmer,
        SkeletonTone,
        SkeletonVariant,
        SKELETON_BAR_CLASS_NAME,
        SKELETON_BAR_HEIGHT,
        SKELETON_BAR_WIDTHS,
        SKELETON_CIRCLE_SIZE_LIST,
        useSkeletonTiming,
      }) => ({
        LiveRegion,
        LiveRegionElement,
        LiveRegionPoliteness,
        /*
         * The real skeleton set and timing hook, so the show delay, the minimum
         * display time and the reveal class are exercised, not restated.
         */
        Skeleton,
        SkeletonListRows,
        SkeletonShimmer,
        SkeletonTone,
        SkeletonVariant,
        SKELETON_BAR_CLASS_NAME,
        SKELETON_BAR_HEIGHT,
        SKELETON_BAR_WIDTHS,
        SKELETON_CIRCLE_SIZE_LIST,
        useSkeletonTiming,
      }),
    )),
  DIAL_KIT_ICON_STROKE: 1.5,
  mergeClasses: (...args: (string | undefined | false | null)[]) =>
    args.filter(Boolean).join(' '),
  DIAL_ICON_SIZE: { SM: 16, LG: 24 },
  /* The kit link button; its icon is left out so the accessible name is the label alone. */
  LinkButton: ({
    onClick,
    label,
    className,
    'aria-expanded': ariaExpanded,
    'aria-controls': ariaControls,
  }: {
    onClick: () => void;
    label: string;
    className?: string;
    'aria-expanded'?: boolean;
    'aria-controls'?: string;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className={className}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
    >
      {label}
    </button>
  ),
  GhostButton: ({
    onClick,
    label,
    'aria-current': ariaCurrent,
  }: {
    onClick: () => void;
    label: string;
    'aria-current'?: React.AriaAttributes['aria-current'];
  }) => (
    <button onClick={onClick} aria-current={ariaCurrent}>
      {label}
    </button>
  ),
  DialRoundedButton: ({
    onClick,
    label,
    selected,
  }: {
    onClick: () => void;
    label: string;
    selected?: boolean;
  }) => (
    <button onClick={onClick} aria-selected={selected} role="tab">
      {label}
    </button>
  ),
  Tag: ({
    onClick,
    label,
    selected,
  }: {
    onClick: () => void;
    label: string;
    selected?: boolean;
  }) => (
    <button onClick={onClick} aria-pressed={selected}>
      {label}
    </button>
  ),
  FilterChips: <T extends string>({
    items,
    value,
    onChange,
    'aria-label': ariaLabel,
    chipClassName,
  }: {
    items: { value: T; label: string }[];
    value: T;
    onChange: (value: T) => void;
    'aria-label'?: string;
    chipClassName?: string;
  }) => (
    <div role="group" aria-label={ariaLabel}>
      {items.map((item) => (
        <button
          key={item.value}
          aria-pressed={item.value === value}
          className={chipClassName}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  ),
  TagAppearance: { Outlined: 'outlined', Selectable: 'selectable' },
  EllipsisTooltip: ({ text }: { text: string }) => <span>{text}</span>,
  ElementSize: { Small: 'small', Standard: 'standard', Large: 'large' },
  Dropdown: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  GhostIconButton: React.forwardRef<
    HTMLButtonElement,
    {
      'aria-label'?: string;
      'aria-expanded'?: boolean;
      'aria-controls'?: string;
      onClick?: () => void;
    }
  >(
    (
      {
        'aria-label': ariaLabel,
        'aria-expanded': ariaExpanded,
        'aria-controls': ariaControls,
        onClick,
      },
      ref,
    ) => (
      <button
        ref={ref}
        aria-label={ariaLabel}
        aria-expanded={ariaExpanded}
        aria-controls={ariaControls}
        onClick={onClick}
      />
    ),
  ),
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  Button: ({
    onClick,
    label,
    href,
    className,
    'aria-current': ariaCurrent,
    'aria-label': ariaLabel,
  }: {
    onClick?: React.MouseEventHandler;
    label?: React.ReactNode;
    href?: string;
    className?: string;
    'aria-current'?: React.AriaAttributes['aria-current'];
    'aria-label'?: string;
  }) =>
    href !== undefined ? (
      <a
        href={href}
        onClick={onClick}
        className={className}
        aria-current={ariaCurrent}
        aria-label={ariaLabel}
      >
        {label}
      </a>
    ) : (
      <button
        onClick={onClick}
        className={className}
        aria-current={ariaCurrent}
        aria-label={ariaLabel}
      >
        {label}
      </button>
    ),
  Highlight: ({ text }: { text: string }) => {
    rowRenderLog.push(text);
    return <span>{text}</span>;
  },
}));

vi.mock('@epam/ai-dial-chat-shared', () => ({
  FilterTab: {
    All: 'all',
    Pinned: 'pinned',
    MyChats: 'my-chats',
    Shared: 'shared',
    Organization: 'organization',
  },
  ConversationKind: { Chat: 'chat', Task: 'task' },
  DeploymentIcon: () => null,
  mergeClasses: (...args: (string | undefined | false | null)[]) =>
    args.filter(Boolean).join(' '),
  buildCssVars: (values: Record<string, string | undefined>) => values,
  Highlight: ({ text }: { text: string }) => <span>{text}</span>,
}));

vi.mock('@epam/ai-dial-sidebar', () => ({
  PanelEmpty: ({
    label,
    description,
  }: {
    label: string;
    description?: string;
  }) => (
    <div>
      {label}
      {description && <p>{description}</p>}
    </div>
  ),
  PanelNoResults: ({
    label,
    description,
  }: {
    label: string;
    description?: string;
  }) => (
    <div>
      {label}
      {description && <p>{description}</p>}
    </div>
  ),
  SidebarOrientation: { Left: 'left', Right: 'right' },
  /*
   * The real panel puts `styles.headerClassName` on its header bar and
   * `styles.headerActionsClassName` on the cluster holding `rightActions`.
   * The stand-in keeps that nesting and gives both boxes a role and name, so
   * a class landing on the wrong one fails without reaching into the DOM.
   */
  SidebarPanel: ({
    children,
    isOpen,
    ariaLabel,
    rightActions,
    styles,
  }: {
    children: React.ReactNode;
    isOpen?: boolean;
    ariaLabel: string;
    rightActions?: React.ReactNode;
    styles?: {
      headerClassName?: string;
      headerActionsClassName?: string;
    };
  }) => (
    <aside role="complementary" aria-label={ariaLabel} aria-hidden={!isOpen}>
      <div
        role="group"
        aria-label="panel header"
        className={styles?.headerClassName}
      >
        {rightActions && (
          <div
            role="group"
            aria-label="panel header actions"
            className={styles?.headerActionsClassName}
          >
            {rightActions}
          </div>
        )}
      </div>
      {children}
    </aside>
  ),
}));

const scrollToRow = vi.hoisted(() => vi.fn());

vi.mock('react-window', () => ({
  List: ({
    rowComponent: RowComponent,
    rowCount,
    rowProps,
    role,
    onRowsRendered,
    listRef,
  }: {
    listRef?: { current: unknown };
    rowComponent: React.ComponentType<Record<string, unknown>>;
    rowCount: number;
    rowProps: Record<string, unknown>;
    role?: string;
    onRowsRendered?: (
      visibleRows: { startIndex: number; stopIndex: number },
      allRows: { startIndex: number; stopIndex: number },
    ) => void;
    [key: string]: unknown;
  }) => {
    if (listRef) listRef.current = { scrollToRow };
    /* Reports the test's viewport, plus every row as overscan. */
    React.useEffect(() => {
      if (!renderedRange.current) return;
      onRowsRendered?.(renderedRange.current, {
        startIndex: 0,
        stopIndex: rowCount - 1,
      });
    });
    return (
      <div role={role}>
        {Array.from({ length: rowCount }, (_, index) => (
          <RowComponent
            key={index}
            index={index}
            style={{}}
            ariaAttributes={{}}
            {...rowProps}
          />
        ))}
      </div>
    );
  },
}));

vi.mock('@tabler/icons-react', () => ({
  ...new Proxy(
    {
      IconPlus: () => <span>plus-icon</span>,
      IconChevronDown: () => <span>chevron-down</span>,
      IconChevronUp: () => <span>chevron-up</span>,
      IconChevronRight: () => <span>chevron-right</span>,
      IconCaretDownFilled: () => <span>caret-down-filled</span>,
      IconCaretRightFilled: () => <span>caret-right-filled</span>,
      IconMessageCircle: () => <span>message-circle</span>,
      IconSearchOff: () => <span>search-off</span>,
      IconBriefcase: () => <span aria-hidden="true" />,
      IconDotsVertical: () => <span aria-hidden="true" />,
    },
    {
      get: (target, key: string) =>
        target[key as keyof typeof target] ??
        (() => <span>{`${key}-icon`}</span>),
    },
  ),
}));

const LABELS = {
  emptyLabel: 'No conversations yet',
  noResultsLabel: 'No results found',
};

const BASE_PROPS = {
  onSelectConversation: vi.fn(),
  labels: LABELS,
};

const items: ConversationItem[] = [
  { id: 'c1', title: 'First chat', source: FilterTab.MyChats },
  { id: 'c2', title: 'Second chat', source: FilterTab.MyChats },
  { id: 'c3', title: 'Third chat', source: FilterTab.Shared },
  { id: 'c4', title: 'Pinned chat', isPinned: true, source: FilterTab.MyChats },
  { id: 'c5', title: 'Shared chat', source: FilterTab.Shared },
  { id: 'c6', title: 'Org chat', source: FilterTab.Organization },
];

/** The row (`li`) holding the button with the given accessible name. */
const getRow = (name: string): HTMLElement => {
  const row = screen
    .getAllByRole('listitem')
    .find((item) => within(item).queryByRole('button', { name }) != null);
  if (!row) throw new Error(`No row named "${name}"`);
  return row;
};

describe('ConversationList', () => {
  it('retains an opened search match when its title changes, until the query changes', () => {
    const props = {
      ...BASE_PROPS,
      activeConversationId: 'c1',
      preserveActiveSearchResult: true,
      searchQuery: 'First',
    };
    const { rerender } = render(
      <ConversationList {...props} conversations={items} />,
    );
    const renamed = items.map((item) =>
      item.id === 'c1' ? { ...item, title: 'Current name' } : item,
    );
    rerender(<ConversationList {...props} conversations={renamed} />);
    expect(screen.getByRole('button', { name: 'Current name' })).toBeTruthy();
    rerender(
      <ConversationList
        {...props}
        conversations={renamed}
        searchQuery="First c"
      />,
    );
    expect(screen.queryByRole('button', { name: 'Current name' })).toBeNull();
    expect(screen.getAllByText('No results found').length).toBeGreaterThan(0);
  });

  it('does not retain a deleted result or bypass source filters after a title update', () => {
    const props = {
      ...BASE_PROPS,
      activeConversationId: 'c1',
      preserveActiveSearchResult: true,
      searchQuery: 'First',
    };
    const { rerender } = render(
      <ConversationList {...props} conversations={items} />,
    );
    const renamed = items.map((item) =>
      item.id === 'c1' ? { ...item, title: 'Current name' } : item,
    );
    rerender(
      <ConversationList
        {...props}
        conversations={renamed}
        activeFilter={FilterTab.Shared}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Current name' })).toBeNull();
    rerender(
      <ConversationList
        {...props}
        conversations={renamed.filter(({ id }) => id !== 'c1')}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Current name' })).toBeNull();
  });

  it('keeps the existing search behavior unless retention is enabled', () => {
    const props = {
      ...BASE_PROPS,
      activeConversationId: 'c1',
      searchQuery: 'First',
    };
    const { rerender } = render(
      <ConversationList {...props} conversations={items} />,
    );
    rerender(
      <ConversationList
        {...props}
        conversations={items.map((item) => ({ ...item, title: 'Renamed' }))}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Renamed' })).toBeNull();
  });

  it('shows a pending search state without hiding already matching rows', () => {
    const props = {
      ...BASE_PROPS,
      conversations: items,
      isUpdatingTitles: true,
      labels: { ...LABELS, updatingTitlesLabel: 'Updating names' },
    };
    const { rerender } = render(
      <ConversationList {...props} searchQuery="First" />,
    );
    expect(screen.getByRole('button', { name: 'First chat' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Updating names');
    rerender(<ConversationList {...props} searchQuery="New title" />);
    expect(screen.queryByText('No results found')).toBeNull();
    expect(screen.getAllByText('Updating names').length).toBeGreaterThan(0);
    rerender(
      <ConversationList
        {...props}
        searchQuery="New title"
        isUpdatingTitles={false}
      />,
    );
    expect(screen.getAllByText('No results found').length).toBeGreaterThan(0);
  });

  it('keeps the list valid by making each group header a list item', () => {
    render(<ConversationList {...BASE_PROPS} conversations={items} />);

    for (const heading of ['Pinned', 'My chats', 'Shared', 'Organization']) {
      const header = screen
        .getAllByRole('listitem')
        .find((item) => within(item).queryByText(heading) != null);
      expect(header).toBeTruthy();
    }
  });

  it('renders every group', () => {
    render(<ConversationList {...BASE_PROPS} conversations={items} />);

    ['Pinned', 'My chats', 'Shared', 'Organization'].forEach((heading) => {
      expect(screen.getByText(heading)).toBeTruthy();
    });
  });

  it('gives group headers the secondary color class only over Indicator rows', () => {
    const { rerender } = render(
      <ConversationList {...BASE_PROPS} conversations={items} />,
    );
    /* The icon mocks put their names into the header's, so match the label. */
    const getHeader = () =>
      screen
        .getAllByRole('button')
        .find((button) => within(button).queryByText('Pinned') != null);
    expect(getHeader()?.className).not.toMatch(/groupHeaderIndicator/);

    rerender(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        rowVariant={ConversationRowVariant.Indicator}
      />,
    );

    expect(getHeader()?.className).toMatch(/groupHeaderIndicator/);
  });

  it('stamps the list root with the public list class', () => {
    render(<ConversationList {...BASE_PROPS} conversations={items} />);

    /*
     * The root has no role; it is found as the parent of its own live region,
     * which is always its first child.
     */
    /* eslint-disable testing-library/no-node-access -- see above */
    const root = screen.getByRole('status').parentElement;
    /* eslint-enable testing-library/no-node-access */

    expect(root?.classList).toContain(CONVERSATION_PANEL_CLASS.list);
  });

  it('puts the typography class and font family on the list root', () => {
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        styles={{
          typography: { fontClassName: 'dial-small-text', fontFamily: 'Inter' },
        }}
      />,
    );

    /* eslint-disable testing-library/no-node-access -- the root is found as in the public-class test above */
    const root = screen.getByRole('status').parentElement;
    /* eslint-enable testing-library/no-node-access */

    expect(root?.classList).toContain('dial-small-text');
  });

  it('shows only tasks, or only chats, for the type filter', () => {
    const mixed: ConversationItem[] = [
      { id: 't1', title: 'Daily digest', kind: ConversationKind.Task },
      { id: 'c1', title: 'Plain chat' },
    ];
    const { rerender } = render(
      <ConversationList
        {...BASE_PROPS}
        conversations={mixed}
        activeTypeFilter={ConversationTypeFilter.Task}
      />,
    );

    expect(screen.getByRole('button', { name: 'Daily digest' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Plain chat' })).toBeNull();

    rerender(
      <ConversationList
        {...BASE_PROPS}
        conversations={mixed}
        activeTypeFilter={ConversationTypeFilter.Chat}
      />,
    );

    expect(screen.getByRole('button', { name: 'Plain chat' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Daily digest' })).toBeNull();
  });

  it('applies the controlled filter', () => {
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        activeFilter={FilterTab.Shared}
      />,
    );

    expect(screen.getByRole('button', { name: 'Third chat' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Shared chat' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'First chat' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Org chat' })).toBeNull();
  });

  it('applies the controlled search and reports no results', () => {
    const { rerender } = render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        searchQuery="shared"
      />,
    );

    expect(screen.getByRole('button', { name: 'Shared chat' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'First chat' })).toBeNull();

    rerender(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        searchQuery="zzz"
      />,
    );

    expect(screen.getAllByText('No results found').length).toBeGreaterThan(0);
  });

  describe('empty and no-results states', () => {
    const personalOnly = items.filter(
      (item) => item.source === FilterTab.MyChats,
    );
    const labels = {
      ...LABELS,
      noResultsDescription:
        'Try a different search term or check your filters.',
      sharedEmptyDescription: 'Chats other people share with you show up here.',
    };

    it('reports no results when a filter matches nothing', () => {
      render(
        <ConversationList
          {...BASE_PROPS}
          labels={labels}
          conversations={personalOnly}
          activeTypeFilter={ConversationTypeFilter.Task}
        />,
      );

      expect(screen.getByRole('status').textContent).toBe('No results found');
      expect(
        screen.getByText('Try a different search term or check your filters.'),
      ).toBeTruthy();
    });

    it('reports no results with the shared description under the Shared filter', () => {
      render(
        <ConversationList
          {...BASE_PROPS}
          labels={labels}
          conversations={personalOnly}
          activeFilter={FilterTab.Shared}
        />,
      );

      expect(screen.getByRole('status').textContent).toBe('No results found');
      expect(
        screen.getByText('Chats other people share with you show up here.'),
      ).toBeTruthy();
    });

    it('keeps the search description for a search under the Shared filter', () => {
      render(
        <ConversationList
          {...BASE_PROPS}
          labels={labels}
          conversations={personalOnly}
          activeFilter={FilterTab.Shared}
          searchQuery="zzz"
        />,
      );

      expect(
        screen.getByText('Try a different search term or check your filters.'),
      ).toBeTruthy();
      expect(
        screen.queryByText('Chats other people share with you show up here.'),
      ).toBeNull();
    });

    describe('per-tab empty labels', () => {
      const tabLabels = {
        ...labels,
        tabEmptyLabels: {
          [FilterTab.Shared]: {
            label: 'No shared chats yet',
            description: 'Shared chats will show up here.',
          },
          [FilterTab.Organization]: { description: 'Org chats show up here.' },
        },
      };

      it('uses the tab label and description when the tab alone matches nothing', () => {
        render(
          <ConversationList
            {...BASE_PROPS}
            labels={tabLabels}
            conversations={personalOnly}
            activeFilter={FilterTab.Shared}
          />,
        );

        expect(screen.getByRole('status').textContent).toBe(
          'No shared chats yet',
        );
        expect(
          screen.getByText('Shared chats will show up here.'),
        ).toBeTruthy();
        expect(
          screen.queryByText('Chats other people share with you show up here.'),
        ).toBeNull();
      });

      it('falls back to the generic label for a field the tab leaves out', () => {
        render(
          <ConversationList
            {...BASE_PROPS}
            labels={tabLabels}
            conversations={personalOnly}
            activeFilter={FilterTab.Organization}
          />,
        );

        expect(screen.getByRole('status').textContent).toBe('No results found');
        expect(screen.getByText('Org chats show up here.')).toBeTruthy();
      });

      it('keeps the generic text for a search under the tab', () => {
        render(
          <ConversationList
            {...BASE_PROPS}
            labels={tabLabels}
            conversations={personalOnly}
            activeFilter={FilterTab.Shared}
            searchQuery="zzz"
          />,
        );

        expect(screen.getByRole('status').textContent).toBe('No results found');
        expect(
          screen.getByText(
            'Try a different search term or check your filters.',
          ),
        ).toBeTruthy();
      });

      it('keeps the generic text when a type filter narrows the tab too', () => {
        render(
          <ConversationList
            {...BASE_PROPS}
            labels={tabLabels}
            conversations={personalOnly}
            activeFilter={FilterTab.Shared}
            activeTypeFilter={ConversationTypeFilter.Task}
          />,
        );

        expect(screen.getByRole('status').textContent).toBe('No results found');
      });

      it('ignores tab labels on the All tab', () => {
        render(
          <ConversationList
            {...BASE_PROPS}
            labels={tabLabels}
            conversations={[]}
          />,
        );

        expect(screen.getByRole('status').textContent).toBe(
          'No conversations yet',
        );
      });
    });

    it('reports no results when a filter is set and there are no conversations at all', () => {
      render(
        <ConversationList
          {...BASE_PROPS}
          conversations={[]}
          activeFilter={FilterTab.Shared}
        />,
      );

      expect(screen.getByRole('status').textContent).toBe('No results found');
    });
  });

  it('drops hidden sources before grouping', () => {
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        hiddenSources={[FilterTab.Organization]}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Org chat' })).toBeNull();
    expect(screen.queryByText('Organization')).toBeNull();
  });

  it('shows the empty state and announces it', () => {
    render(<ConversationList {...BASE_PROPS} conversations={[]} />);

    expect(screen.getAllByText('No conversations yet').length).toBeGreaterThan(
      0,
    );
    expect(screen.getByRole('status').textContent).toBe('No conversations yet');
  });

  describe('loading skeleton timing', () => {
    const LOADING_LABEL = 'Loading conversations';
    const EMPTY_LABEL = 'No conversations yet';

    /* The empty text is drawn and also announced by the list's status region. */
    const queryEmptyState = () => screen.queryAllByText(EMPTY_LABEL)[0] ?? null;
    const queryFirstRow = () =>
      screen.queryByRole('button', { name: 'First chat' });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('holds the empty state behind the skeleton until it has met its minimum time', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () =>
          render(
            <ConversationList {...BASE_PROPS} conversations={[]} isLoading />,
          ),
        settle: ({ rerender }) =>
          rerender(<ConversationList {...BASE_PROPS} conversations={[]} />),
        loadingLabel: LOADING_LABEL,
        crossfade: true,
        querySettled: queryEmptyState,
      });
      expect(screen.getByRole('status').textContent).toBe(EMPTY_LABEL);
    });

    it('hides the loaded rows behind the skeleton until it has met its minimum time', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () =>
          render(
            <ConversationList
              {...BASE_PROPS}
              conversations={items}
              isLoading
            />,
          ),
        settle: ({ rerender }) =>
          rerender(<ConversationList {...BASE_PROPS} conversations={items} />),
        loadingLabel: LOADING_LABEL,
        crossfade: true,
        querySettled: queryFirstRow,
      });
    });

    it('announces nothing for a load that ends within the show delay', () => {
      vi.useFakeTimers();

      expectFastLoadWithoutSkeleton({
        renderLoading: () =>
          render(
            <ConversationList
              {...BASE_PROPS}
              conversations={items}
              isLoading
            />,
          ),
        settle: ({ rerender }) =>
          rerender(<ConversationList {...BASE_PROPS} conversations={items} />),
        loadingLabel: LOADING_LABEL,
        querySettled: queryFirstRow,
      });
      expect(screen.getByRole('status').textContent).toBe('');
    });

    it('fades the state that replaces the skeleton in, whether it is the list or an empty state', () => {
      vi.useFakeTimers();
      const { rerender } = render(
        <ConversationList {...BASE_PROPS} conversations={[]} isLoading />,
      );
      advancePastSkeletonDelay();
      rerender(<ConversationList {...BASE_PROPS} conversations={[]} />);
      advancePastSkeletonMinDuration();
      const emptyMessage = screen.getAllByText(EMPTY_LABEL).at(-1);

      const revealClassName = getSkeletonRevealClassName();
      expect(revealClassName).toBeTruthy();

      // eslint-disable-next-line testing-library/no-node-access
      const wrapper = emptyMessage?.closest(`[class*="${revealClassName}"]`);
      expect(wrapper).toBeTruthy();
    });
  });

  it('marks the active conversation as the current page', () => {
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        activeConversationId="c2"
      />,
    );

    expect(
      screen
        .getByRole('button', { name: 'Second chat' })
        .getAttribute('aria-current'),
    ).toBe('page');
  });

  it('collapses a group when its header is toggled', () => {
    render(<ConversationList {...BASE_PROPS} conversations={items} />);

    fireEvent.click(screen.getByText('Organization'));

    expect(screen.queryByRole('button', { name: 'Org chat' })).toBeNull();
  });

  it('reports a drop onto the pinned group', () => {
    const onMoveConversation = vi.fn();
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        onMoveConversation={onMoveConversation}
      />,
    );

    const dragged = getRow('First chat');
    const target = getRow('Pinned chat');

    fireEvent.dragStart(dragged);
    fireEvent.drop(target);

    /*
     * The insertion point (`afterId`) comes from the cursor position, which
     * jsdom does not provide; `utils/tests/drag.spec.ts` covers it.
     */
    expect(onMoveConversation).toHaveBeenCalledWith(
      expect.objectContaining({
        draggedId: 'c1',
        targetGroupKey: FilterTab.Pinned,
      }),
    );
  });

  it('ignores a drop onto a group that is not allowed', () => {
    const onMoveConversation = vi.fn();
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        onMoveConversation={onMoveConversation}
      />,
    );

    const dragged = getRow('First chat');
    const target = getRow('Shared chat');

    fireEvent.dragStart(dragged);
    fireEvent.drop(target);

    expect(onMoveConversation).not.toHaveBeenCalled();
  });

  it('forwards the host draft text, typography and color to the row', () => {
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items.map((item) =>
          item.id === 'c2' ? { ...item, hasDraft: true } : item,
        )}
        labels={{ ...BASE_PROPS.labels, draftLabel: '(brouillon)' }}
        styles={{
          colors: { draftLabel: 'rgb(1, 2, 3)' },
          typography: { draftLabelClassName: 'dial-tiny-text' },
        }}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Second chat (brouillon)' }),
    ).toBeTruthy();
    expect(
      screen.getByText('(brouillon)').classList.contains('dial-tiny-text'),
    ).toBe(true);
    expect(
      screen
        .getByRole('status')
        .parentElement?.style.getPropertyValue('--cp-draft-label'),
    ).toBe('rgb(1, 2, 3)');
  });

  it('re-renders only the row whose draft flag changes', () => {
    const getActions = vi.fn(() => []);
    const props = { ...BASE_PROPS, getActions };
    const { rerender } = render(
      <ConversationList {...props} conversations={items} />,
    );
    rowRenderLog.length = 0;
    const marked = items.map((item) =>
      item.id === 'c2' ? { ...item, hasDraft: true } : item,
    );

    rerender(<ConversationList {...props} conversations={marked} />);

    expect([...rowRenderLog]).toEqual(['Second chat']);
  });

  it('re-renders only the two affected rows when the active conversation changes', () => {
    const getActions = vi.fn(() => []);
    const { rerender } = render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        activeConversationId="c1"
        getActions={getActions}
      />,
    );
    rowRenderLog.length = 0;
    getActions.mockClear();

    rerender(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        activeConversationId="c2"
        getActions={getActions}
      />,
    );

    expect([...rowRenderLog].sort()).toEqual(['First chat', 'Second chat']);
    expect(getActions).not.toHaveBeenCalled();
  });
});

/*
 * Virtual rows for `items`: 0 Pinned header, 1 c4, 2 My chats header, 3 c1,
 * 4 c2, 5 Shared header, 6 c3, 7 c5, 8 Organization header, 9 c6.
 */
describe('ConversationList — visible conversation IDs', () => {
  afterEach(() => {
    renderedRange.current = null;
  });

  it('reports only conversations in the visible range, without headers or overscan rows', () => {
    renderedRange.current = { startIndex: 0, stopIndex: 4 };
    const onVisibleConversationIdsChange = vi.fn();
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        onVisibleConversationIdsChange={onVisibleConversationIdsChange}
      />,
    );
    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([
      'c4',
      'c1',
      'c2',
    ]);
  });

  it('does not notify again while the visible sequence is unchanged', () => {
    renderedRange.current = { startIndex: 0, stopIndex: 4 };
    const onVisibleConversationIdsChange = vi.fn();
    const props = {
      ...BASE_PROPS,
      conversations: items,
      onVisibleConversationIdsChange,
    };
    const { rerender } = render(<ConversationList {...props} />);
    /* A fresh array re-renders the memoized list, as a scroll re-renders the virtualizer. */
    renderedRange.current = { startIndex: 1, stopIndex: 5 };
    rerender(<ConversationList {...props} conversations={[...items]} />);
    rerender(<ConversationList {...props} conversations={[...items]} />);
    expect(onVisibleConversationIdsChange).toHaveBeenCalledOnce();
  });

  it('reports a new sequence when the viewport scrolls', () => {
    renderedRange.current = { startIndex: 0, stopIndex: 4 };
    const onVisibleConversationIdsChange = vi.fn();
    const props = {
      ...BASE_PROPS,
      conversations: items,
      onVisibleConversationIdsChange,
    };
    const { rerender } = render(<ConversationList {...props} />);
    renderedRange.current = { startIndex: 5, stopIndex: 9 };
    rerender(<ConversationList {...props} conversations={[...items]} />);
    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([
      'c3',
      'c5',
      'c6',
    ]);
  });

  it('reports the rows that move into an unchanged range when a group collapses', () => {
    renderedRange.current = { startIndex: 0, stopIndex: 4 };
    const onVisibleConversationIdsChange = vi.fn();
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        onVisibleConversationIdsChange={onVisibleConversationIdsChange}
      />,
    );
    fireEvent.click(screen.getByText('My chats'));
    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([
      'c4',
      'c3',
    ]);
  });

  it('reports a duplicated conversation ID once', () => {
    renderedRange.current = { startIndex: 0, stopIndex: 3 };
    const onVisibleConversationIdsChange = vi.fn();
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={[items[0], items[0], items[1]]}
        onVisibleConversationIdsChange={onVisibleConversationIdsChange}
      />,
    );
    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([
      'c1',
      'c2',
    ]);
  });

  it.each([
    { name: 'the list is empty', props: { conversations: [] } },
    { name: 'the list is loading', props: { isLoading: true } },
    { name: 'a search has no visible match', props: { searchQuery: 'zzz' } },
  ])('reports no visible conversations when $name', ({ props }) => {
    renderedRange.current = { startIndex: 0, stopIndex: 4 };
    const onVisibleConversationIdsChange = vi.fn();
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        onVisibleConversationIdsChange={onVisibleConversationIdsChange}
        {...props}
      />,
    );
    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([]);
  });

  it('clears the report when a search hides every visible row, then restores it', () => {
    renderedRange.current = { startIndex: 0, stopIndex: 4 };
    const onVisibleConversationIdsChange = vi.fn();
    const props = {
      ...BASE_PROPS,
      conversations: items,
      onVisibleConversationIdsChange,
    };
    const { rerender } = render(<ConversationList {...props} />);
    rerender(<ConversationList {...props} searchQuery="zzz" />);
    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([]);
    rerender(<ConversationList {...props} searchQuery="" />);
    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([
      'c4',
      'c1',
      'c2',
    ]);
  });

  it('reports the same IDs inside a right-to-left document', () => {
    renderedRange.current = { startIndex: 0, stopIndex: 4 };
    const onVisibleConversationIdsChange = vi.fn();
    render(
      <div dir="rtl">
        <ConversationList
          {...BASE_PROPS}
          conversations={items}
          isUpdatingTitles
          onVisibleConversationIdsChange={onVisibleConversationIdsChange}
        />
      </div>,
    );
    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([
      'c4',
      'c1',
      'c2',
    ]);
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');
    expect(screen.getByRole('status').textContent).toBe(
      'Updating conversation names',
    );
  });
});

describe('ConversationList — pinned projects', () => {
  const makeProject = (
    overrides: Partial<PinnedProjectGroup> = {},
  ): PinnedProjectGroup => ({
    id: 'p1',
    name: 'Support',
    href: '/projects/p1',
    conversations: [
      { id: 'n1', title: 'Weekly summary', href: '/projects/p1/n1' },
      { id: 'n2', title: 'Billing reply', href: '/projects/p1/n2' },
      { id: 'n3', title: 'Older chat', href: '/projects/p1/n3' },
    ],
    groupLimit: { limit: 2, isLimited: true, onToggle: vi.fn() },
    ...overrides,
  });

  const tenChats = Array.from({ length: 10 }, (_, index) => ({
    id: `n${index + 1}`,
    title: `Nested ${index + 1}`,
  }));

  const pinned: ConversationItem = {
    id: 'c4',
    title: 'Pinned chat',
    isPinned: true,
    source: FilterTab.MyChats,
  };

  const renderList = (
    pinnedProjects: Partial<PinnedProjects> & {
      projects: PinnedProjectGroup[];
    },
    props: Partial<React.ComponentProps<typeof ConversationList>> = {},
  ) => {
    const callbacks = {
      onSelectProject: vi.fn(),
      onSelectConversation: vi.fn(),
    };
    const onSelectConversation = vi.fn();
    const onMoveConversation = vi.fn();
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={[pinned]}
        onSelectConversation={onSelectConversation}
        onMoveConversation={onMoveConversation}
        rowVariant={ConversationRowVariant.Indicator}
        pinnedProjects={{ ...callbacks, ...pinnedProjects }}
        {...props}
      />,
    );
    return { ...callbacks, onSelectConversation, onMoveConversation };
  };

  /** The `li` whose text includes `text`. */
  const getListItem = (text: string): HTMLElement => {
    const row = screen
      .getAllByRole('listitem')
      .find(
        (item) =>
          item.tagName === 'LI' && within(item).queryByText(text) != null,
      );
    if (!row) throw new Error(`No list item with "${text}"`);
    return row;
  };

  it('uses the regular group footer and shadow to expand and collapse the full project list without navigation', () => {
    const onSelectProject = vi.fn();
    const Host = () => {
      const [isLimited, setIsLimited] = React.useState(true);
      return (
        <ConversationList
          {...BASE_PROPS}
          conversations={Array.from({ length: 4 }, (_, index) => ({
            id: `regular-${index}`,
            title: `Regular ${index}`,
            source: FilterTab.MyChats,
          }))}
          rowVariant={ConversationRowVariant.Indicator}
          groupLimits={{
            [FilterTab.MyChats]: {
              limit: 2,
              isLimited: true,
              onToggle: vi.fn(),
            },
          }}
          pinnedProjects={{
            projects: [
              makeProject({
                conversations: Array.from({ length: 4 }, (_, index) => ({
                  id: `nested-${index}`,
                  title: `Nested ${index}`,
                })),
                groupLimit: {
                  limit: 2,
                  isLimited,
                  onToggle: () => setIsLimited((current) => !current),
                },
              }),
            ],
            onSelectConversation: vi.fn(),
            onSelectProject,
          }}
        />
      );
    };
    const { container: listRoot } = render(<Host />);
    const more = within(getListItem('Show more')).getByRole('button', {
      name: 'Show more',
    });
    expect(more.classList.contains(footerStyles.toggle)).toBe(true);
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Nested 3')).toBeNull();
    /* Decorative fade layers have no accessible role; their shared CSS class proves both footers use the same shadow. */
    // eslint-disable-next-line testing-library/no-node-access, testing-library/no-container
    const fades = listRoot.getElementsByClassName(footerStyles.fade);
    expect(fades).toHaveLength(2);

    fireEvent.click(more, { detail: 0 });

    expect(screen.getByText('Nested 3')).toBeTruthy();
    const less = screen.getByRole('button', { name: 'Show less' });
    expect(less.getAttribute('aria-expanded')).toBe('true');
    expect(less.matches(':focus')).toBe(true);
    expect(fades).toHaveLength(1);
    fireEvent.click(less, { detail: 0 });
    expect(screen.queryByText('Nested 3')).toBeNull();
    expect(fades).toHaveLength(2);
    expect(onSelectProject).not.toHaveBeenCalled();
  });

  it('draws nested chats as Indicator rows unless the Avatar variant is set', () => {
    const { rerender } = render(
      <ConversationList
        {...BASE_PROPS}
        conversations={[pinned]}
        onSelectConversation={vi.fn()}
        onMoveConversation={vi.fn()}
        rowVariant={ConversationRowVariant.Indicator}
        pinnedProjects={{
          projects: [makeProject({ groupLimit: undefined })],
          onSelectProject: vi.fn(),
          onSelectConversation: vi.fn(),
        }}
      />,
    );
    /* The mocked kit link keeps its class, which is all the variant leaves on a row here. */
    const getNestedButton = () =>
      within(getListItem('Weekly summary')).getByRole('link');
    expect(getNestedButton().className).toMatch(/itemIndicator/);

    rerender(
      <ConversationList
        {...BASE_PROPS}
        conversations={[pinned]}
        onSelectConversation={vi.fn()}
        onMoveConversation={vi.fn()}
        rowVariant={ConversationRowVariant.Indicator}
        pinnedProjects={{
          projects: [makeProject({ groupLimit: undefined })],
          conversationRowVariant: ConversationRowVariant.Avatar,
          onSelectProject: vi.fn(),
          onSelectConversation: vi.fn(),
        }}
      />,
    );
    expect(getNestedButton().className).not.toMatch(/itemIndicator/);
  });

  it('offers project actions only on the project row, not on Show more', () => {
    const onActionMenuOpen = vi.fn();
    const project = makeProject();
    const { onSelectProject } = renderList({
      projects: [project],
      getActions: () => [{ key: 'unpin', label: 'Unpin' }],
      onActionMenuOpen,
    });

    expect(
      within(getListItem('Support')).getByRole('button', {
        name: 'More actions',
      }),
    ).toBeTruthy();
    expect(
      within(getListItem('Show more')).queryByRole('button', {
        name: 'More actions',
      }),
    ).toBeNull();
    const seeAll = screen.getByRole('button', {
      name: 'Show more',
    });
    fireEvent.mouseOver(seeAll);
    fireEvent.focus(seeAll);
    expect(
      within(getListItem('Show more')).getAllByRole('button'),
    ).toHaveLength(1);
    fireEvent.click(seeAll);
    expect(project.groupLimit?.onToggle).toHaveBeenCalledOnce();
    expect(onSelectProject).not.toHaveBeenCalled();
    expect(onActionMenuOpen).not.toHaveBeenCalled();
  });

  it('renders ten nested rows and a Show more row with their levels and positions', () => {
    renderList({
      projects: [
        makeProject({
          conversations: [...tenChats, { id: 'n11', title: 'Older chat' }],
          groupLimit: { limit: 10, isLimited: true, onToggle: vi.fn() },
        }),
      ],
    });

    expect(getListItem('Support').getAttribute('aria-level')).toBe('1');
    tenChats.forEach((chat, index) => {
      const row = getListItem(chat.title);
      expect(row.getAttribute('aria-level')).toBe('2');
      expect(row.getAttribute('aria-posinset')).toBe(String(index + 1));
      expect(row.getAttribute('aria-setsize')).toBe('11');
    });
    const seeAll = getListItem('Show more');
    expect(seeAll.getAttribute('aria-level')).toBe('2');
    expect(seeAll.getAttribute('aria-posinset')).toBe('11');
    expect(seeAll.getAttribute('aria-setsize')).toBe('11');
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
  });

  it('renders the project rows before the pinned conversations', () => {
    renderList({ projects: [makeProject()] });

    const titles = screen
      .getAllByRole('listitem')
      .map((item) => item.textContent ?? '');
    const projectIndex = titles.findIndex((text) => text.includes('Support'));
    const pinnedIndex = titles.findIndex((text) =>
      text.includes('Pinned chat'),
    );
    expect(titles[0]).toContain('Pinned');
    expect(projectIndex).toBeGreaterThan(0);
    expect(pinnedIndex).toBeGreaterThan(projectIndex);
  });

  describe('first load of the project trees', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const PINNED_LOADING = 'Loading pinned projects';
    const renderLoadingTrees = (isLoading: boolean) => (
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        rowVariant={ConversationRowVariant.Indicator}
        pinnedProjects={{
          onSelectProject: vi.fn(),
          onSelectConversation: vi.fn(),
          projects: isLoading ? [] : [makeProject()],
          isLoading,
          loadingCount: 2,
        }}
      />
    );

    it('shows the loaded conversations at once and holds only the Pinned section for the trees', () => {
      vi.useFakeTimers();
      const { rerender } = render(renderLoadingTrees(true));

      expect(screen.getByText('First chat')).toBeTruthy();
      expect(screen.getByText('Pinned')).toBeTruthy();
      expect(screen.queryByText('Support')).toBeNull();
      expect(
        screen.getAllByRole('status').map((region) => region.textContent),
      ).not.toContain(PINNED_LOADING);

      advancePastSkeletonDelay();
      expect(
        screen.getAllByRole('status').map((region) => region.textContent),
      ).toContain(PINNED_LOADING);
      expect(screen.getByText('First chat')).toBeTruthy();

      rerender(renderLoadingTrees(false));
      advancePastSkeletonMinDuration();

      expect(screen.getByText('Support')).toBeTruthy();
      expect(
        screen.getAllByRole('status').map((region) => region.textContent),
      ).not.toContain(PINNED_LOADING);
    });

    it('keeps the Pinned section while its trees load even with no pinned conversation, so the list is not empty', () => {
      render(
        <ConversationList
          {...BASE_PROPS}
          conversations={[]}
          pinnedProjects={{
            onSelectProject: vi.fn(),
            onSelectConversation: vi.fn(),
            projects: [],
            isLoading: true,
          }}
        />,
      );

      expect(screen.getByText('Pinned')).toBeTruthy();
      expect(screen.queryByText(LABELS.emptyLabel)).toBeNull();
    });
  });

  describe('collapsing a project', () => {
    it('renders only the project row of a collapsed project and keeps the rows after it', () => {
      renderList({
        projects: [makeProject({ isExpanded: false })],
        onToggleProject: vi.fn(),
      });

      expect(getListItem('Support')).toBeTruthy();
      expect(screen.queryByText('Weekly summary')).toBeNull();
      expect(screen.queryByText('Billing reply')).toBeNull();
      expect(screen.queryByText('Show more')).toBeNull();
      expect(getListItem('Pinned chat')).toBeTruthy();
    });

    it('renders the nested rows of a project whose isExpanded is not set', () => {
      renderList({
        projects: [makeProject()],
        onToggleProject: vi.fn(),
      });

      expect(screen.getByText('Weekly summary')).toBeTruthy();
      expect(screen.getByText('Show more')).toBeTruthy();
    });

    it('collapses only the project whose isExpanded is false', () => {
      renderList({
        projects: [
          makeProject({ isExpanded: false }),
          makeProject({
            id: 'p2',
            name: 'Sales',
            conversations: [{ id: 'm1', title: 'Quarterly numbers' }],
          }),
        ],
        onToggleProject: vi.fn(),
      });

      expect(screen.queryByText('Weekly summary')).toBeNull();
      expect(screen.getByText('Quarterly numbers')).toBeTruthy();
    });

    it('reports the toggled project id and does not open it', () => {
      const { onSelectProject, onSelectConversation } = renderList({
        projects: [makeProject()],
        onToggleProject: vi.fn(),
      });

      fireEvent.click(
        within(getListItem('Support')).getByRole('button', {
          name: 'Collapse project',
        }),
      );

      expect(onSelectProject).not.toHaveBeenCalled();
      expect(onSelectConversation).not.toHaveBeenCalled();
    });

    it('passes the toggle callback the project id and the state it asks for', () => {
      const onToggleProject = vi.fn();
      renderList({
        projects: [makeProject({ isExpanded: false })],
        onToggleProject,
      });

      fireEvent.click(
        within(getListItem('Support')).getByRole('button', {
          name: 'Expand project',
        }),
      );

      expect(onToggleProject).toHaveBeenCalledWith('p1', true);
    });

    it('uses the host labels for the chevron', () => {
      renderList(
        { projects: [makeProject()], onToggleProject: vi.fn() },
        {
          labels: {
            ...LABELS,
            collapseProjectLabel: 'Hide project chats',
          },
        },
      );

      expect(
        within(getListItem('Support')).getByRole('button', {
          name: 'Hide project chats',
        }),
      ).toBeTruthy();
    });

    it('renders no chevron without a toggle callback', () => {
      renderList({ projects: [makeProject({ isExpanded: false })] });

      expect(
        screen.queryByRole('button', { name: 'Expand project' }),
      ).toBeNull();
      expect(screen.queryByText('Weekly summary')).toBeNull();
    });

    it('shows a chat that matches the search inside a collapsed project without calling the toggle', () => {
      const onToggleProject = vi.fn();
      renderList(
        {
          projects: [makeProject({ isExpanded: false })],
          onToggleProject,
        },
        { searchQuery: 'billing' },
      );

      expect(screen.getByText('Billing reply')).toBeTruthy();
      expect(screen.queryByText('Weekly summary')).toBeNull();
      expect(
        within(getListItem('Support')).getByRole('button', {
          name: 'Collapse project',
        }),
      ).toBeTruthy();
      expect(onToggleProject).not.toHaveBeenCalled();
    });

    it('asks to collapse a project that the search shows open', () => {
      const onToggleProject = vi.fn();
      renderList(
        {
          projects: [makeProject({ isExpanded: false })],
          onToggleProject,
        },
        { searchQuery: 'billing' },
      );

      fireEvent.click(
        within(getListItem('Support')).getByRole('button', {
          name: 'Collapse project',
        }),
      );

      expect(onToggleProject).toHaveBeenCalledWith('p1', false);
    });

    it('scrolls to the active chat again when its project is expanded after being collapsed', () => {
      scrollToRow.mockClear();
      const props = {
        ...BASE_PROPS,
        conversations: [pinned],
        rowVariant: ConversationRowVariant.Indicator,
        activeConversationId: 'n2',
      };
      const makeProjects = (isExpanded: boolean): PinnedProjects => ({
        projects: [makeProject({ isExpanded })],
        onSelectProject: vi.fn(),
        onSelectConversation: vi.fn(),
      });
      const { rerender } = render(
        <ConversationList {...props} pinnedProjects={makeProjects(true)} />,
      );
      expect(scrollToRow).toHaveBeenCalledOnce();

      rerender(
        <ConversationList {...props} pinnedProjects={makeProjects(false)} />,
      );
      expect(scrollToRow).toHaveBeenCalledOnce();
      expect(screen.queryByText('Billing reply')).toBeNull();

      rerender(
        <ConversationList {...props} pinnedProjects={makeProjects(true)} />,
      );
      expect(screen.getByText('Billing reply')).toBeTruthy();
      expect(scrollToRow).toHaveBeenCalledTimes(2);
    });

    it('keeps a project collapsed when only its name matches the search', () => {
      renderList(
        {
          projects: [makeProject({ isExpanded: false })],
          onToggleProject: vi.fn(),
        },
        { searchQuery: 'support' },
      );

      expect(getListItem('Support')).toBeTruthy();
      expect(screen.queryByText('Weekly summary')).toBeNull();
      expect(screen.queryByText('Billing reply')).toBeNull();
    });

    it('collapses the project again once the search is cleared', () => {
      const props = {
        ...BASE_PROPS,
        conversations: [pinned],
        rowVariant: ConversationRowVariant.Indicator,
        pinnedProjects: {
          projects: [makeProject({ isExpanded: false })],
          onSelectProject: vi.fn(),
          onSelectConversation: vi.fn(),
          onToggleProject: vi.fn(),
        },
      };
      const { rerender } = render(
        <ConversationList {...props} searchQuery="billing" />,
      );
      expect(screen.getByText('Billing reply')).toBeTruthy();

      rerender(<ConversationList {...props} searchQuery="" />);

      expect(screen.queryByText('Billing reply')).toBeNull();
    });
  });

  it('renders the full project without a footer when no preview limit is supplied', () => {
    renderList({ projects: [makeProject({ groupLimit: undefined })] });

    expect(screen.queryByText('Show more')).toBeNull();
    expect(getListItem('Billing reply').getAttribute('aria-setsize')).toBe('3');
  });

  it('renders only the project row for a project with no chats', () => {
    renderList({
      projects: [makeProject({ conversations: [], groupLimit: undefined })],
    });

    expect(getListItem('Support')).toBeTruthy();
    expect(
      screen
        .getAllByRole('listitem')
        .filter((item) => item.getAttribute('aria-level') === '2'),
    ).toHaveLength(0);
  });

  it('calls the project callbacks and never the list selection for nested rows', () => {
    const calls: string[] = [];
    const { onSelectConversation } = renderList({
      projects: [
        makeProject({
          groupLimit: {
            limit: 2,
            isLimited: true,
            onToggle: () => calls.push('toggle:p1'),
          },
        }),
      ],
      onSelectProject: (id) => calls.push(`project:${id}`),
      onSelectConversation: (id, projectId) =>
        calls.push(`chat:${id}:${projectId}`),
    });

    fireEvent.click(screen.getByRole('link', { name: 'Support' }));
    fireEvent.click(screen.getByRole('link', { name: 'Billing reply' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));

    expect(calls).toEqual(['project:p1', 'chat:n2:p1', 'toggle:p1']);
    expect(onSelectConversation).not.toHaveBeenCalled();
  });

  it('marks the active project and the active nested chat as the current page', () => {
    renderList(
      { projects: [makeProject()], activeProjectId: 'p1' },
      { activeConversationId: 'n2' },
    );

    expect(
      screen
        .getByRole('link', { name: 'Support' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen
        .getByRole('link', { name: 'Billing reply' })
        .getAttribute('aria-current'),
    ).toBe('page');
  });

  it('keeps only the matching chats and no Show more row on a chat search', () => {
    renderList({ projects: [makeProject()] }, { searchQuery: 'billing' });

    expect(getListItem('Support')).toBeTruthy();
    expect(screen.getByText('Billing reply')).toBeTruthy();
    expect(screen.queryByText('Weekly summary')).toBeNull();
    expect(screen.queryByText('Show more')).toBeNull();
  });

  it('keeps every listed chat and hides the preview footer on a project name search', () => {
    renderList({ projects: [makeProject()] }, { searchQuery: 'supp' });

    expect(screen.getByText('Weekly summary')).toBeTruthy();
    expect(screen.getByText('Billing reply')).toBeTruthy();
    expect(screen.getByText('Older chat')).toBeTruthy();
    expect(screen.queryByText('Show more')).toBeNull();
  });

  it('hides every project under the Task type filter', () => {
    renderList(
      { projects: [makeProject()] },
      {
        conversations: [{ ...pinned, kind: ConversationKind.Task }],
        activeTypeFilter: ConversationTypeFilter.Task,
      },
    );

    expect(screen.queryByText('Support')).toBeNull();
    expect(screen.getByText('Pinned chat')).toBeTruthy();
  });

  it('does not treat a list of only project rows as empty', () => {
    renderList({ projects: [makeProject()] }, { conversations: [] });

    expect(screen.queryByText('No conversations yet')).toBeNull();
    expect(screen.getByText('Pinned')).toBeTruthy();
    expect(getListItem('Support')).toBeTruthy();
  });

  it('hides the project rows when the Pinned section collapses', () => {
    renderList({ projects: [makeProject()] });

    fireEvent.click(screen.getByText('Pinned'));

    expect(screen.queryByText('Support')).toBeNull();
    expect(screen.queryByText('Billing reply')).toBeNull();
  });

  it('makes no project row draggable and starts no move from one', () => {
    const { onMoveConversation } = renderList({ projects: [makeProject()] });

    for (const text of ['Support', 'Billing reply', 'Show more']) {
      expect(getListItem(text).getAttribute('draggable')).toBeNull();
    }
    fireEvent.dragStart(getListItem('Billing reply'));
    fireEvent.drop(getListItem('Pinned chat'));
    fireEvent.drop(getListItem('Support'));

    expect(onMoveConversation).not.toHaveBeenCalled();
  });

  it('indents nested rows and draws the guide line with logical classes only', () => {
    renderList({ projects: [makeProject()] });

    const first = getListItem('Weekly summary');
    const seeAll = getListItem('Show more');
    expect(first.className).toContain('ps-7');
    expect(first.className).toMatch(/guideLine/);
    expect(first.className).toMatch(/guideLineFirst/);
    expect(seeAll.className).toMatch(/guideLineLast/);
    for (const row of [first, getListItem('Billing reply'), seeAll]) {
      expect(row.className).not.toMatch(/\b(pl|pr|ml|mr|left|right)-/);
    }
  });

  it('renders the same rows as before without pinned projects', () => {
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={items}
        rowVariant={ConversationRowVariant.Indicator}
      />,
    );

    expect(
      screen
        .getAllByRole('listitem')
        .filter((item) => item.hasAttribute('aria-level')),
    ).toHaveLength(0);
    expect(screen.queryByText('Show more')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(10);
  });
});

describe('ConversationList — group limits', () => {
  const myChats: ConversationItem[] = Array.from({ length: 5 }, (_, index) => ({
    id: `m${index + 1}`,
    title: `Mine ${index + 1}`,
    source: FilterTab.MyChats,
  }));
  const shared: ConversationItem[] = Array.from({ length: 5 }, (_, index) => ({
    id: `s${index + 1}`,
    title: `Shared ${index + 1}`,
    source: FilterTab.Shared,
  }));
  const onToggle = vi.fn();
  const limited: ConversationGroupLimit = {
    limit: 3,
    isLimited: true,
    onToggle,
  };

  afterEach(() => {
    renderedRange.current = null;
  });

  const renderList = (
    props: Partial<React.ComponentProps<typeof ConversationList>> = {},
  ) =>
    render(
      <ConversationList
        {...BASE_PROPS}
        conversations={[...myChats, ...shared]}
        groupLimits={{ [FilterTab.MyChats]: limited }}
        {...props}
      />,
    );

  const chatTitles = (prefix: string): string[] =>
    screen
      .queryAllByRole('button')
      .map((button) => button.textContent ?? '')
      .filter((text) => text.startsWith(prefix));

  it('shows only the first chats of a limited group and leaves the other groups whole', () => {
    renderList();

    expect(chatTitles('Mine')).toEqual(['Mine 1', 'Mine 2', 'Mine 3']);
    expect(chatTitles('Shared')).toHaveLength(5);
  });

  it('renders the Show more button right after the last visible chat of the group', () => {
    renderList();

    const rows = screen.getAllByRole('listitem');
    const footerIndex = rows.findIndex(
      (row) => within(row).queryByText('Show more') != null,
    );
    const lastChatIndex = rows.findIndex(
      (row) => within(row).queryByText('Mine 3') != null,
    );
    expect(footerIndex).toBe(lastChatIndex + 1);
    expect(within(rows[footerIndex + 1]).getByText('Shared')).toBeTruthy();
  });

  it("calls the limit's onToggle when the button is activated", () => {
    onToggle.mockClear();
    renderList();

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));

    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('points the button at the list through aria-controls', () => {
    renderList();

    expect(
      screen
        .getByRole('button', { name: 'Show more' })
        .getAttribute('aria-controls'),
    ).toBeTruthy();
  });

  it('takes the button text from the labels', () => {
    renderList({
      labels: {
        ...BASE_PROPS.labels,
        showMoreLabel: 'More chats',
        showLessLabel: 'Fewer chats',
      },
    });

    expect(screen.getByRole('button', { name: 'More chats' })).toBeTruthy();
  });

  it('shows every chat, and still the footer, once the host lifts the limit', () => {
    renderList({
      groupLimits: {
        [FilterTab.MyChats]: { limit: 3, isLimited: false, onToggle },
      },
    });

    expect(chatTitles('Mine')).toHaveLength(5);
    expect(
      screen
        .getByRole('button', { name: 'Show less' })
        .getAttribute('aria-expanded'),
    ).toBe('true');
  });

  it('renders no footer for a group within its limit', () => {
    renderList({ conversations: [...myChats.slice(0, 3), ...shared] });

    expect(chatTitles('Mine')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /Show/ })).toBeNull();
  });

  it('renders no footer without a group limit', () => {
    renderList({ groupLimits: undefined });

    expect(chatTitles('Mine')).toHaveLength(5);
    expect(screen.queryByRole('button', { name: /Show/ })).toBeNull();
  });

  it('searches the hidden chats too and shows no footer while a search is typed', () => {
    renderList({ searchQuery: 'Mine 5' });

    expect(screen.getByRole('button', { name: 'Mine 5' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Show/ })).toBeNull();
  });

  it('returns to the limit when the search is cleared', () => {
    const { rerender } = renderList({ searchQuery: 'Mine' });
    expect(chatTitles('Mine')).toHaveLength(5);

    rerender(
      <ConversationList
        {...BASE_PROPS}
        conversations={[...myChats, ...shared]}
        groupLimits={{ [FilterTab.MyChats]: limited }}
        searchQuery=""
      />,
    );

    expect(chatTitles('Mine')).toEqual(['Mine 1', 'Mine 2', 'Mine 3']);
  });

  it('keeps the open chat visible when it is past the limit', () => {
    renderList({ activeConversationId: 'm5' });

    expect(chatTitles('Mine')).toEqual([
      'Mine 1',
      'Mine 2',
      'Mine 3',
      'Mine 5',
    ]);
    expect(
      screen
        .getByRole('button', { name: 'Mine 5' })
        .getAttribute('aria-current'),
    ).toBe('page');
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
  });

  it('hides the footer along with the group when its header collapses it', () => {
    renderList();

    fireEvent.click(screen.getByText('My chats'));

    expect(chatTitles('Mine')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Show/ })).toBeNull();
  });

  it('does not report the footer as a visible conversation', () => {
    renderedRange.current = { startIndex: 0, stopIndex: 4 };
    const onVisibleConversationIdsChange = vi.fn();
    renderList({ onVisibleConversationIdsChange });

    expect(onVisibleConversationIdsChange).toHaveBeenLastCalledWith([
      'm1',
      'm2',
      'm3',
    ]);
  });

  it('leaves the other rows untouched when the open chat moves between visible chats', () => {
    const props = {
      ...BASE_PROPS,
      conversations: [...myChats, ...shared],
      groupLimits: { [FilterTab.MyChats]: limited },
    };
    const { rerender } = render(
      <ConversationList {...props} activeConversationId="m1" />,
    );
    rowRenderLog.length = 0;

    rerender(<ConversationList {...props} activeConversationId="m2" />);

    expect([...rowRenderLog].sort()).toEqual(['Mine 1', 'Mine 2']);
  });

  describe('keyboard focus on the footer control', () => {
    // eslint-disable-next-line testing-library/no-node-access -- focus placement has no role-based query
    const focusedElement = () => document.activeElement;

    /** A host that toggles the limit from its footer, as the real one does. */
    const ToggleHost = () => {
      const [isLimited, setIsLimited] = React.useState(true);
      const groupLimits = React.useMemo(
        () => ({
          [FilterTab.MyChats]: {
            limit: 3,
            isLimited,
            onToggle: () => setIsLimited((value) => !value),
          },
        }),
        [isLimited],
      );
      return (
        <ConversationList
          {...BASE_PROPS}
          conversations={[...myChats, ...shared]}
          groupLimits={groupLimits}
        />
      );
    };

    it('keeps focus on the footer control after a keyboard Show more, though its row moves', () => {
      render(<ToggleHost />);
      const showMore = screen.getByRole('button', { name: 'Show more' });
      showMore.focus();

      /* A keyboard or assistive-technology activation reports a click with no detail. */
      fireEvent.click(showMore, { detail: 0 });

      expect(chatTitles('Mine')).toHaveLength(5);
      expect(focusedElement()).toBe(
        screen.getByRole('button', { name: 'Show less' }),
      );
    });

    it('keeps focus on the footer control after a keyboard Show less', () => {
      render(<ToggleHost />);
      fireEvent.click(screen.getByRole('button', { name: 'Show more' }), {
        detail: 0,
      });
      const showLess = screen.getByRole('button', { name: 'Show less' });
      showLess.focus();

      fireEvent.click(showLess, { detail: 0 });

      expect(chatTitles('Mine')).toHaveLength(3);
      expect(focusedElement()).toBe(
        screen.getByRole('button', { name: 'Show more' }),
      );
    });

    /** A host whose state change renders a macrotask late, as an async persistence write does. */
    const DeferredHost = () => {
      const [isLimited, setIsLimited] = React.useState(true);
      const groupLimits = React.useMemo(
        () => ({
          [FilterTab.MyChats]: {
            limit: 3,
            isLimited,
            onToggle: () => {
              setTimeout(() => setIsLimited((value) => !value), 30);
            },
          },
        }),
        [isLimited],
      );
      return (
        <ConversationList
          {...BASE_PROPS}
          conversations={[...myChats, ...shared]}
          groupLimits={groupLimits}
        />
      );
    };

    it('keeps focus on the footer control when the host flips the limit later', async () => {
      render(<DeferredHost />);
      const showMore = screen.getByRole('button', { name: 'Show more' });
      showMore.focus();

      fireEvent.click(showMore, { detail: 0 });
      const showLess = await screen.findByRole('button', { name: 'Show less' });

      expect(focusedElement()).toBe(showLess);
    });

    it('drops the pending focus once the user touches the list with a pointer', async () => {
      render(<DeferredHost />);

      fireEvent.click(screen.getByRole('button', { name: 'Show more' }), {
        detail: 0,
      });
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Mine 1' }));
      await screen.findByRole('button', { name: 'Show less' });

      expect(focusedElement()).toBe(document.body);
    });

    it('does not move focus after a pointer click', () => {
      render(<ToggleHost />);

      fireEvent.click(screen.getByRole('button', { name: 'Show more' }), {
        detail: 1,
      });

      expect(focusedElement()).toBe(document.body);
    });
  });

  describe('fade over the last chat', () => {
    /* The fade is decorative (aria-hidden), so it has no role-based query. */
    const fade = (container: HTMLElement) =>
      // eslint-disable-next-line testing-library/no-node-access
      container.querySelector('.bottom-full');

    it('fades the last chat above the button while the group is cut', () => {
      const { container } = renderList();

      expect(fade(container)).not.toBeNull();
    });

    it('does not fade the open chat when it closes the shown chats', () => {
      const { container } = renderList({ activeConversationId: 'm5' });

      expect(chatTitles('Mine')).toEqual([
        'Mine 1',
        'Mine 2',
        'Mine 3',
        'Mine 5',
      ]);
      expect(fade(container)).toBeNull();
    });

    it('fades again once the open chat is not the last one shown', () => {
      const { container } = renderList({ activeConversationId: 'm2' });

      expect(fade(container)).not.toBeNull();
    });
  });

  describe('a chat dropped past the limit', () => {
    const pinned: ConversationItem[] = Array.from(
      { length: 5 },
      (_, index) => ({
        id: `p${index + 1}`,
        title: `Pin ${index + 1}`,
        isPinned: true,
        source: FilterTab.MyChats,
      }),
    );
    const mine: ConversationItem = {
      id: 'x1',
      title: 'Loose chat',
      source: FilterTab.MyChats,
    };

    /** A host that pins the dropped chat after `afterId`, as the real one does. */
    const DropHost = () => {
      const [conversations, setConversations] = React.useState([
        ...pinned,
        mine,
      ]);
      const groupLimits = React.useMemo(
        () => ({
          [FilterTab.Pinned]: { limit: 3, isLimited: true, onToggle: vi.fn() },
        }),
        [],
      );
      return (
        <ConversationList
          {...BASE_PROPS}
          conversations={conversations}
          groupLimits={groupLimits}
          onMoveConversation={({ draggedId, afterId }) =>
            setConversations((prev) => {
              const dragged = prev.find(({ id }) => id === draggedId);
              if (!dragged) return prev;
              const rest = prev.filter(({ id }) => id !== draggedId);
              const at = rest.findIndex(({ id }) => id === afterId) + 1;
              return [
                ...rest.slice(0, at),
                { ...dragged, isPinned: true },
                ...rest.slice(at),
              ];
            })
          }
        />
      );
    };

    it('stays visible after it lands at the limit instead of vanishing', () => {
      render(<DropHost />);

      fireEvent.dragStart(getRow('Loose chat'));
      /* jsdom's drop event carries no `clientY` and rows have no layout, so a positive one stands for the bottom half: the chat lands after "Pin 3". */
      const drop = createEvent.drop(getRow('Pin 3'));
      Object.defineProperty(drop, 'clientY', { value: 10 });
      fireEvent(getRow('Pin 3'), drop);

      expect(
        screen.getAllByRole('button').map((button) => button.textContent),
      ).toEqual([
        'caret-down-filledPinned',
        'Pin 1',
        'Pin 2',
        'Pin 3',
        'Loose chat',
        'Show more',
      ]);
    });
  });

  it('limits the pinned chats without cutting the pinned project trees', () => {
    const pinnedChats: ConversationItem[] = Array.from(
      { length: 4 },
      (_, index) => ({
        id: `p${index + 1}`,
        title: `Pinned ${index + 1}`,
        isPinned: true,
        source: FilterTab.MyChats,
      }),
    );
    renderList({
      conversations: pinnedChats,
      groupLimits: {
        [FilterTab.Pinned]: { limit: 2, isLimited: true, onToggle },
      },
      pinnedProjects: {
        projects: [
          {
            id: 'proj',
            name: 'Support',
            conversations: [
              { id: 'n1', title: 'Nested 1' },
              { id: 'n2', title: 'Nested 2' },
              { id: 'n3', title: 'Nested 3' },
            ],
          },
        ],
        onSelectProject: vi.fn(),
        onSelectConversation: vi.fn(),
      },
    });

    expect(chatTitles('Pinned')).toEqual(['Pinned 1', 'Pinned 2']);
    expect(chatTitles('Nested')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy();
  });

  it('limits the groups the host names and no others', () => {
    renderList({ groupLimits: { [FilterTab.Shared]: limited } });

    expect(chatTitles('Mine')).toHaveLength(5);
    expect(chatTitles('Shared')).toEqual(['Shared 1', 'Shared 2', 'Shared 3']);
    expect(screen.getAllByRole('button', { name: 'Show more' })).toHaveLength(
      1,
    );
  });
});
