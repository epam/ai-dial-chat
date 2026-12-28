import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advancePastSkeletonMinDuration,
  advanceSkeletonTime,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
  getSkeletonRevealClassName,
} from '../../../../../../tools/testing/skeleton.mjs';
import { SCHEDULED_TASKS_CLASS } from '../../../constants/public-class-names';
import type { ScheduledTaskItem } from '../../../models/scheduled-task-item';
import { ScheduledTasksProps } from '../../../models/scheduled-tasks-props';
import { ScheduledTasksSortKey } from '../../../types/scheduled-tasks-sort-key';
import { ScheduledTasks } from '../ScheduledTasks';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-ui-kit')>()),
  Search: ({
    value,
    onChange,
    placeholder,
    clearLabel,
    'aria-label': ariaLabel,
  }: {
    value?: string;
    onChange?: (v?: string) => void;
    placeholder?: string;
    clearLabel?: string;
    'aria-label'?: string;
  }) => (
    <>
      <input
        value={value}
        placeholder={placeholder}
        aria-label={ariaLabel}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {value && (
        <button aria-label={clearLabel} onClick={() => onChange?.(undefined)} />
      )}
    </>
  ),
  GhostButton: ({
    label,
    onClick,
  }: {
    label: string;
    onClick?: () => void;
  }) => <button onClick={onClick}>{label}</button>,
  PrimaryButton: ({
    label,
    onClick,
  }: {
    label: string;
    onClick: () => void;
  }) => <button onClick={onClick}>{label}</button>,
  NeutralButton: ({
    label,
    onClick,
    'aria-label': ariaLabel,
  }: {
    label: string;
    onClick?: () => void;
    'aria-label'?: string;
  }) => (
    <button aria-label={ariaLabel} onClick={onClick}>
      {label}
    </button>
  ),
  FolderPath: ({ segments }: { segments: string[] }) => (
    <>{segments.join(' / ')}</>
  ),
  Highlight: ({ text }: { text: string }) => <>{text}</>,
  CardShell: ({
    children,
    ...rest
  }: { children: ReactNode } & Record<string, unknown>) => (
    <article {...rest}>{children}</article>
  ),
  DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
  Spinner: ({ ariaLabel }: { ariaLabel?: string }) => (
    <div role="progressbar" aria-label={ariaLabel} />
  ),
  /*
   * ButtonDropdown is deliberately NOT mocked: the sort menu's checked-state
   * semantics are the thing under test, and a stub would assert nothing.
   */
  IconButton: ({
    icon,
    ...rest
  }: { icon: ReactNode } & Record<string, unknown>) => (
    <button {...rest}>{icon}</button>
  ),
  EllipsisTooltip: ({
    text,
    className,
  }: {
    text: ReactNode;
    className?: string;
  }) => <span className={className}>{text}</span>,
  NoDataContent: ({
    title,
    description,
    icon,
  }: {
    title: string;
    description?: string;
    icon?: ReactNode;
  }) => (
    <div>
      {icon ?? <span>default illustration</span>}
      <span>{title}</span>
      {description != null && <span>{description}</span>}
    </div>
  ),
  ButtonVariant: { Primary: 'primary', Neutral: 'neutral' },
  ButtonAppearance: { Ghost: 'ghost', Solid: 'solid' },
}));

vi.mock('@tabler/icons-react', () => ({
  IconArrowsSort: () => <svg />,
  IconCalendarTime: () => <svg />,
  IconCheck: () => <svg />,
  IconChevronDown: () => <svg />,
  IconChevronUp: () => <svg />,
  IconChevronRight: () => <svg />,
  IconDotsVertical: () => <svg />,
  IconEdit: () => <svg />,
  IconFolder: () => <svg />,
  IconLogout: () => <svg />,
  IconPlayerPlay: () => <svg />,
  IconPlus: () => <svg />,
  IconTrash: () => <svg />,
}));

const buildItem = (
  overrides?: Partial<ScheduledTaskItem>,
): ScheduledTaskItem => ({
  id: 'sched_1',
  displayName: 'Competitor Updates',
  scheduleLabel: 'Every Monday 12:00',
  ...overrides,
});

const baseLabels: ScheduledTasksProps['labels'] = {
  title: 'Scheduled tasks',
  subtitle: 'Automate recurring tasks with scheduled runs.',
  createButtonLabel: 'New task',
  searchPlaceholder: 'Search scheduled tasks...',
  searchAriaLabel: 'Search scheduled tasks by name',
  clearSearchLabel: 'Clear scheduled tasks search',
  sortLabel: 'Sort',
  sortOptions: [
    { value: ScheduledTasksSortKey.FirstToRun, label: 'First to run' },
    { value: ScheduledTasksSortKey.LastToRun, label: 'Last to run' },
  ],
  emptyStateLabel: 'No scheduled tasks yet',
  noResultsLabel: 'No results',
  errorLabel: 'Something went wrong',
  retryLabel: 'Retry',
  loadingMoreLabel: 'Loading more scheduled tasks…',
};

let onCreateClickMock: (() => void) | undefined = vi.fn();

/* The element itself, so a skeleton test can `rerender` it with loading finished. */
const buildScheduledTasks = (overrides?: Partial<ScheduledTasksProps>) => (
  <ScheduledTasks
    labels={baseLabels}
    onCreateClick={onCreateClickMock}
    searchQuery=""
    onSearchQueryChange={vi.fn()}
    sortKey={ScheduledTasksSortKey.FirstToRun}
    onSortChange={vi.fn()}
    items={[]}
    {...overrides}
  />
);

const renderScheduledTasks = (overrides?: Partial<ScheduledTasksProps>) =>
  render(buildScheduledTasks(overrides));

describe('ScheduledTasks', () => {
  beforeEach(() => {
    onCreateClickMock = vi.fn();
  });

  it('renders the header and toolbar from props', () => {
    renderScheduledTasks();

    expect(
      screen.getByRole('heading', { name: 'Scheduled tasks' }),
    ).toBeTruthy();
    expect(
      screen.getByText('Automate recurring tasks with scheduled runs.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New task' })).toBeTruthy();
    expect(
      screen.getByPlaceholderText('Search scheduled tasks...'),
    ).toBeTruthy();
    expect(
      screen.getByRole('textbox', {
        name: 'Search scheduled tasks by name',
      }),
    ).toBeTruthy();
  });

  it('passes the localized clear-search label to the search control', () => {
    renderScheduledTasks({ searchQuery: 'daily' });

    expect(
      screen.getByRole('button', {
        name: 'Clear scheduled tasks search',
      }),
    ).toBeTruthy();
  });

  describe('ScheduledTasks — first-load skeleton', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /* The lib's English default, announced when the host passes no `loadingAriaLabel`. */
    const LOADING_LABEL = 'Loading scheduled tasks';
    const EMPTY_DESCRIPTION = 'Tasks will appear here';
    const emptyLabels: ScheduledTasksProps['labels'] = {
      ...baseLabels,
      emptyStateDescription: EMPTY_DESCRIPTION,
    };
    const queryLoadedCard = () => screen.queryByText('Competitor Updates');

    const countPlaceholderCards = () =>
      screen
        .queryAllByRole('article', { hidden: true })
        .filter((card) => card.getAttribute('aria-hidden') === 'true').length;

    it('shows skeletonCount placeholder cards and no other content while isLoading', () => {
      renderScheduledTasks({ isLoading: true, items: [buildItem()] });

      expect(countPlaceholderCards()).toBe(6);
      expect(screen.queryByText('Competitor Updates')).toBeNull();
      expect(screen.queryByRole('progressbar')).toBeNull();
      expect(screen.getByRole('search')).toBeTruthy();
    });

    it('announces the default label once drawn and crossfades into the loaded cards after its minimum time', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () => renderScheduledTasks({ isLoading: true }),
        settle: ({ rerender }) =>
          rerender(buildScheduledTasks({ items: [buildItem()] })),
        loadingLabel: LOADING_LABEL,
        crossfade: true,
        querySettled: queryLoadedCard,
      });
      expect(countPlaceholderCards()).toBe(0);
    });

    it('holds the empty state behind a drawn skeleton until its minimum time', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () =>
          renderScheduledTasks({ isLoading: true, labels: emptyLabels }),
        settle: ({ rerender }) =>
          rerender(buildScheduledTasks({ labels: emptyLabels })),
        loadingLabel: LOADING_LABEL,
        crossfade: true,
        querySettled: () => screen.queryByText(EMPTY_DESCRIPTION),
      });
      expect(screen.getByRole('status').textContent).toBe(
        baseLabels.emptyStateLabel,
      );
    });

    it('holds the error behind a drawn skeleton and announces the host loading label', () => {
      vi.useFakeTimers();
      const labels = { ...baseLabels, loadingAriaLabel: 'Fetching tasks' };

      expectDrawnSkeletonLifecycle({
        renderLoading: () => renderScheduledTasks({ isLoading: true, labels }),
        settle: ({ rerender }) =>
          rerender(buildScheduledTasks({ labels, error: new Error('boom') })),
        loadingLabel: 'Fetching tasks',
        crossfade: true,
        querySettled: () => screen.queryByRole('button', { name: 'Retry' }),
      });
      expect(screen.getByRole('status').textContent).toBe(
        baseLabels.errorLabel,
      );
    });

    it('draws and announces nothing for a first page that arrives within the show delay', () => {
      vi.useFakeTimers();
      const revealClassName = getSkeletonRevealClassName();

      expectFastLoadWithoutSkeleton({
        renderLoading: () => renderScheduledTasks({ isLoading: true }),
        settle: ({ rerender }) =>
          rerender(buildScheduledTasks({ items: [buildItem()] })),
        loadingLabel: LOADING_LABEL,
        querySettled: queryLoadedCard,
      });
      /* No skeleton was seen, so the cards replace the invisible placeholders without a reveal fade. */
      expect(
        // eslint-disable-next-line testing-library/no-node-access -- the reveal fade is a CSS class with no accessible equivalent
        queryLoadedCard()?.closest(`[class*="${revealClassName}"]`),
      ).toBeNull();
    });
  });

  it('shows an error message and calls onRetry when the retry action is activated', async () => {
    const onRetry = vi.fn();
    renderScheduledTasks({ error: new Error('boom'), onRetry });

    expect(screen.getAllByText('Something went wrong').length).toBeGreaterThan(
      0,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('keeps loaded cards visible and retries only a failed later page', async () => {
    const onRetryLoadMore = vi.fn();
    renderScheduledTasks({
      items: [buildItem()],
      loadMoreError: new Error('later page failed'),
      onRetryLoadMore,
      labels: {
        title: 'Scheduled tasks',
        subtitle: 'Automate recurring tasks with scheduled runs.',
        createButtonLabel: 'New task',
        searchPlaceholder: 'Search scheduled tasks...',
        searchAriaLabel: 'Search scheduled tasks by name',
        clearSearchLabel: 'Clear scheduled tasks search',
        sortLabel: 'Sort',
        sortOptions: [],
        emptyStateLabel: 'No scheduled tasks yet',
        noResultsLabel: 'No results',
        errorLabel: 'Something went wrong',
        loadMoreErrorLabel: 'Could not load more',
        retryLabel: 'Retry more',
      },
    });

    expect(screen.getByText('Competitor Updates')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Retry more' }));
    expect(onRetryLoadMore).toHaveBeenCalledOnce();
  });

  it('renders the empty state when the source item list is empty', () => {
    renderScheduledTasks({ items: [] });

    expect(
      screen.getAllByText('No scheduled tasks yet').length,
    ).toBeGreaterThan(0);
  });

  it('illustrates the empty state with the kit default illustration and its description', () => {
    renderScheduledTasks({
      items: [],
      labels: {
        ...baseLabels,
        emptyStateDescription: 'Tasks will appear here',
      },
    });

    expect(screen.getByText('default illustration')).toBeTruthy();
    expect(screen.getByText('Tasks will appear here')).toBeTruthy();
  });

  it('renders the no-results state as an empty state with its description', () => {
    renderScheduledTasks({
      items: [],
      searchQuery: 'missing',
      labels: {
        ...baseLabels,
        noResultsDescription: 'Try a different search term',
      },
    });

    expect(screen.getByText('default illustration')).toBeTruthy();
    expect(screen.getByText('Try a different search term')).toBeTruthy();
  });

  it('renders the no-results state, not the empty state, when the server returns zero matches for an active search', () => {
    renderScheduledTasks({
      items: [],
      searchQuery: 'nonexistent',
    });

    expect(screen.getAllByText('No results').length).toBeGreaterThan(0);
    expect(screen.queryByText('No scheduled tasks yet')).toBeNull();
  });

  it('does not re-filter items client-side — an item not matching searchQuery still renders', () => {
    renderScheduledTasks({
      items: [buildItem({ displayName: 'Daily summary' })],
      searchQuery: 'nonexistent',
    });

    expect(screen.getByText('Daily summary')).toBeTruthy();
  });

  it('renders cards for each matching item as a flat grid with no section heading', () => {
    renderScheduledTasks({
      items: [
        buildItem({ id: '1', displayName: 'Daily summary' }),
        buildItem({ id: '2', displayName: 'Weekly digest' }),
      ],
    });

    expect(screen.queryByRole('heading', { name: 'My tasks' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Shared' })).toBeNull();
    expect(screen.getByText('Daily summary')).toBeTruthy();
    expect(screen.getByText('Weekly digest')).toBeTruthy();
  });

  it('renders cards in the order items are received, regardless of sortKey', () => {
    renderScheduledTasks({
      items: [
        buildItem({ id: '1', displayName: 'Zeta' }),
        buildItem({ id: '2', displayName: 'Alpha' }),
      ],
      sortKey: ScheduledTasksSortKey.NameAZ,
    });

    const titles = screen
      .getAllByText(/Zeta|Alpha/)
      .map((el) => el.textContent);
    expect(titles).toEqual(['Zeta', 'Alpha']);
  });

  it('calls onCreateClick when the create button is clicked', async () => {
    onCreateClickMock = vi.fn();
    renderScheduledTasks();

    await userEvent.click(screen.getByRole('button', { name: 'New task' }));

    expect(onCreateClickMock).toHaveBeenCalledOnce();
  });

  it('renders no create button when no onCreateClick callback is provided', () => {
    onCreateClickMock = undefined;
    renderScheduledTasks();

    expect(screen.queryByRole('button', { name: 'New task' })).toBeNull();
  });

  it('renders exactly one header action button — the create action, with no disconnect/logout affordance', () => {
    renderScheduledTasks();

    /*
     * The disconnect/logout surface moved to the Settings Extensions section;
     * the header carries only the create action.
     */
    expect(screen.queryByRole('button', { name: 'Disconnect' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Log out' })).toBeNull();
    const headerButtons = screen
      .getAllByRole('button')
      .filter((button) => button.textContent === 'New task');
    expect(headerButtons).toHaveLength(1);
  });

  it('calls onSearchQueryChange when typing in the search input', async () => {
    const onSearchQueryChange = vi.fn();
    renderScheduledTasks({ onSearchQueryChange });

    await userEvent.type(
      screen.getByPlaceholderText('Search scheduled tasks...'),
      'a',
    );

    expect(onSearchQueryChange).toHaveBeenCalledWith('a');
  });

  const countSkeletonCards = () =>
    screen
      .queryAllByRole('article', { hidden: true })
      .filter((card) => card.getAttribute('aria-hidden') === 'true').length;

  it('renders exactly 6 skeleton cards below the loaded cards when isLoadingMore', () => {
    renderScheduledTasks({
      items: [buildItem()],
      hasMore: true,
      isLoadingMore: true,
    });

    expect(countSkeletonCards()).toBe(6);
  });

  it('renders a custom skeletonCount of placeholder cards', () => {
    renderScheduledTasks({
      items: [buildItem()],
      hasMore: true,
      isLoadingMore: true,
      skeletonCount: 3,
    });

    expect(countSkeletonCards()).toBe(3);
  });

  it('renders no skeleton cards when isLoadingMore is false', () => {
    renderScheduledTasks({
      items: [buildItem()],
      hasMore: true,
      isLoadingMore: false,
    });

    expect(countSkeletonCards()).toBe(0);
  });

  describe('load-more timing', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const LOADING_MORE_LABEL = 'Loading more scheduled tasks…';
    const buildLoadingMore = (isLoadingMore: boolean) =>
      buildScheduledTasks({
        items: [buildItem()],
        hasMore: true,
        isLoadingMore,
      });

    it('announces the loading-more label only once the trailing cards are drawn', () => {
      vi.useFakeTimers();
      render(buildLoadingMore(true));
      expect(screen.getByRole('status').textContent).not.toBe(
        LOADING_MORE_LABEL,
      );

      advancePastSkeletonDelay();

      expect(screen.getByRole('status').textContent).toBe(LOADING_MORE_LABEL);
    });

    it('draws and announces nothing for a page that arrives within the show delay', () => {
      vi.useFakeTimers();
      const { rerender } = render(buildLoadingMore(true));
      advanceSkeletonTime(SKELETON_DELAY_MS - 1);

      rerender(buildLoadingMore(false));
      advanceSkeletonTime(SKELETON_DELAY_MS + SKELETON_MIN_DURATION_MS);

      expect(countSkeletonCards()).toBe(0);
      expect(screen.getByRole('status').textContent).not.toBe(
        LOADING_MORE_LABEL,
      );
    });

    it('keeps drawn trailing cards for the minimum display time', () => {
      vi.useFakeTimers();
      const { rerender } = render(buildLoadingMore(true));
      advancePastSkeletonDelay();

      rerender(buildLoadingMore(false));
      advanceSkeletonTime(SKELETON_MIN_DURATION_MS - 1);
      expect(countSkeletonCards()).toBe(6);

      advanceSkeletonTime(1);
      expect(countSkeletonCards()).toBe(0);
    });
  });

  it('renders only the first-load placeholder cards when isLoading and isLoadingMore are both true', () => {
    renderScheduledTasks({
      items: [],
      isLoading: true,
      isLoadingMore: true,
    });

    expect(countSkeletonCards()).toBe(6);
  });

  describe('scroll sentinel', () => {
    const mockScrollableAncestor = () => {
      const getComputedStyleSpy = vi
        .spyOn(window, 'getComputedStyle')
        .mockImplementation(
          (el) =>
            ({
              overflow: 'visible',
              overflowY: el === document.body ? 'visible' : ('auto' as string),
            }) as CSSStyleDeclaration,
        );
      return () => getComputedStyleSpy.mockRestore();
    };

    const mockIntersecting = (isIntersecting: boolean) => {
      const rect = (top: number, bottom: number) =>
        ({ top, bottom }) as DOMRect;
      const isSentinel = (el: Element) =>
        el.tagName === 'DIV' && el.getAttribute('aria-hidden') === 'true';
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
        function (this: Element) {
          if (isSentinel(this)) {
            return isIntersecting ? rect(700, 750) : rect(900, 950);
          }
          return rect(0, 800);
        },
      );
    };

    afterEach(() => {
      vi.restoreAllMocks();
      vi.useRealTimers();
    });

    it('calls onLoadMore when the sentinel intersects the scroll container and hasMore is true', () => {
      const restoreStyle = mockScrollableAncestor();
      mockIntersecting(true);
      const onLoadMore = vi.fn();

      renderScheduledTasks({
        items: [buildItem()],
        hasMore: true,
        isLoadingMore: false,
        onLoadMore,
      });

      expect(onLoadMore).toHaveBeenCalledOnce();
      restoreStyle();
    });

    it('does not call onLoadMore when hasMore is false', () => {
      const restoreStyle = mockScrollableAncestor();
      mockIntersecting(true);
      const onLoadMore = vi.fn();

      renderScheduledTasks({
        items: [buildItem()],
        hasMore: false,
        onLoadMore,
      });

      expect(onLoadMore).not.toHaveBeenCalled();
      restoreStyle();
    });

    it('does not call onLoadMore while isLoadingMore is true', () => {
      const restoreStyle = mockScrollableAncestor();
      mockIntersecting(true);
      const onLoadMore = vi.fn();

      renderScheduledTasks({
        items: [buildItem()],
        hasMore: true,
        isLoadingMore: true,
        onLoadMore,
      });

      expect(onLoadMore).not.toHaveBeenCalled();
      restoreStyle();
    });

    it('requests the next page once the sentinel mounts after a drawn first-load skeleton', () => {
      vi.useFakeTimers();
      const restoreStyle = mockScrollableAncestor();
      mockIntersecting(true);
      const onLoadMore = vi.fn();
      const { rerender } = renderScheduledTasks({
        isLoading: true,
        hasMore: true,
        onLoadMore,
      });
      advancePastSkeletonDelay();

      rerender(
        buildScheduledTasks({
          items: [buildItem()],
          hasMore: true,
          onLoadMore,
        }),
      );
      /* The drawn skeleton is held for its minimum time, so the sentinel is not mounted yet. */
      expect(onLoadMore).not.toHaveBeenCalled();

      advancePastSkeletonMinDuration();
      advanceSkeletonTime(SKELETON_REVEAL_DURATION_MS);

      expect(onLoadMore).toHaveBeenCalledOnce();
      restoreStyle();
    });

    it('does not call onLoadMore when the sentinel is not intersecting', () => {
      const restoreStyle = mockScrollableAncestor();
      mockIntersecting(false);
      const onLoadMore = vi.fn();

      renderScheduledTasks({
        items: [buildItem()],
        hasMore: true,
        onLoadMore,
      });

      expect(onLoadMore).not.toHaveBeenCalled();
      restoreStyle();
    });
  });

  describe('card click navigation', () => {
    it('forwards onCardClick down to the rendered card', async () => {
      const onCardClick = vi.fn();
      renderScheduledTasks({ items: [buildItem()], onCardClick });

      await userEvent.click(
        screen.getByRole('button', { name: 'Competitor Updates' }),
      );

      expect(onCardClick).toHaveBeenCalledWith('sched_1');
    });
  });
  describe('sort control', () => {
    const openSortMenu = async () => {
      await userEvent.click(screen.getByRole('button', { name: 'Sort' }));
    };

    it('renders an icon-only trigger named after the sort label', () => {
      renderScheduledTasks({ sortKey: ScheduledTasksSortKey.FirstToRun });

      const trigger = screen.getByRole('button', { name: 'Sort' });
      expect(trigger.textContent).toBe('');
      expect(screen.queryByRole('button', { name: 'First to run' })).toBeNull();
    });

    it('marks the active sort option as checked and leaves the others unchecked', async () => {
      renderScheduledTasks({ sortKey: ScheduledTasksSortKey.LastToRun });
      await openSortMenu();

      expect(
        screen
          .getByRole('button', { name: 'Sort' })
          .getAttribute('aria-expanded'),
      ).toBe('true');
      const options = screen.getAllByRole('menuitemradio');

      expect(
        options.map((option) => [
          option.textContent,
          option.getAttribute('aria-checked'),
        ]),
      ).toEqual([
        ['First to run', 'false'],
        ['Last to run', 'true'],
      ]);
    });

    it('reports the chosen sort key and closes the menu', async () => {
      const onSortChange = vi.fn();
      renderScheduledTasks({ onSortChange });
      await openSortMenu();

      await userEvent.click(
        screen.getByRole('menuitemradio', { name: 'Last to run' }),
      );

      expect(onSortChange).toHaveBeenCalledWith(
        ScheduledTasksSortKey.LastToRun,
      );
      expect(screen.queryByRole('menuitemradio')).toBeNull();
    });

    it('keeps the trigger named after the sort label when the sort key matches no option', () => {
      renderScheduledTasks({
        sortKey: 'unknown-key' as ScheduledTasksSortKey,
      });

      expect(screen.getByRole('button', { name: 'Sort' })).toBeTruthy();
    });

    /*
     * jsdom lays nothing out, so `offsetParent` is always null: the same
     * signal the phone layout gives once `.sortControlHidden` hides it.
     */
    it('closes the open sort menu when a phone search focus hides the trigger', async () => {
      renderScheduledTasks();
      await openSortMenu();
      expect(screen.getAllByRole('menuitemradio')).toHaveLength(2);

      act(() => {
        screen.getByPlaceholderText('Search scheduled tasks...').focus();
      });

      await waitFor(() =>
        expect(screen.queryByRole('menuitemradio')).toBeNull(),
      );
    });

    it('draws a host glyph in place of the default one', () => {
      renderScheduledTasks({ sortIcon: <span>custom glyph</span> });

      expect(screen.getByRole('button', { name: 'Sort' }).textContent).toBe(
        'custom glyph',
      );
    });
  });

  describe('banner slot', () => {
    it('renders the banner between the toolbar and the content region when provided', () => {
      renderScheduledTasks({
        items: [buildItem({ displayName: 'Daily summary' })],
        banner: <div>Example banner</div>,
      });

      const banner = screen.getByText('Example banner');
      const searchInput = screen.getByPlaceholderText(
        'Search scheduled tasks...',
      );
      const card = screen.getByText('Daily summary');

      expect(
        searchInput.compareDocumentPosition(banner) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        banner.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it.each([undefined, null, false, true])(
      'reserves no banner gap when banner is %s',
      (banner) => {
        renderScheduledTasks({ items: [buildItem()], banner });

        /*
         * A visually empty flex child still adds a gap; inspect the sibling
         * before the status/content region because a text query cannot detect it.
         */
        // eslint-disable-next-line testing-library/no-node-access -- Verifies the absence of an empty layout wrapper.
        const beforeStatus = screen.getByRole('status').previousElementSibling;
        expect(
          beforeStatus?.contains(
            screen.getByRole('textbox', {
              name: 'Search scheduled tasks by name',
            }),
          ),
        ).toBe(true);
      },
    );

    it.each([0, 'Example banner'])('renders a %s banner', (banner) => {
      renderScheduledTasks({ items: [buildItem()], banner });

      expect(screen.getByText(String(banner))).toBeTruthy();
    });

    it('caps the banner to the card grid width so the two align horizontally', () => {
      renderScheduledTasks({
        items: [buildItem({ displayName: 'Daily summary' })],
        banner: <div>Example banner</div>,
      });

      /* eslint-disable testing-library/no-node-access -- CSS-level alignment
       * assertion: the banner wrapper and the card grid carry the same
       * maxWidth style, so a banner never renders wider than the cards below
       * it; no semantic query reaches a style attribute. */
      const bannerWrapper = screen.getByText('Example banner').parentElement;
      const cardGrid = screen
        .getByText('Daily summary')
        .closest(`.${SCHEDULED_TASKS_CLASS.cardGrid}`);
      /* eslint-enable testing-library/no-node-access */
      expect(bannerWrapper?.getAttribute('style')).toContain(
        'max-width: 1600px',
      );
      expect(cardGrid?.getAttribute('style')).toContain('max-width: 1600px');
    });

    it('renders the banner during the loading state', () => {
      renderScheduledTasks({
        isLoading: true,
        banner: <div>Example banner</div>,
      });

      expect(screen.getByText('Example banner')).toBeTruthy();
    });

    it('renders the banner during the error state', () => {
      renderScheduledTasks({
        error: new Error('boom'),
        banner: <div>Example banner</div>,
      });

      expect(screen.getByText('Example banner')).toBeTruthy();
    });

    it('renders the banner during the empty state', () => {
      renderScheduledTasks({ items: [], banner: <div>Example banner</div> });

      expect(screen.getByText('Example banner')).toBeTruthy();
    });
  });
});
