import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  VersionHistoryStatus,
  type VersionHistoryRow,
  type VersionHistorySectionProps,
} from '../../../models/version-history';
import { VersionHistorySection } from '../VersionHistorySection';

const rows: VersionHistoryRow[] = [
  {
    id: 'a',
    version: 'beta-2',
    status: VersionHistoryStatus.NotPublished,
    folder: 'Personal / Design',
    modifiedAt: '20 Jul 2026',
    author: 'by Ivan Petrov',
  },
  {
    id: 'b',
    version: '1.0.0',
    status: VersionHistoryStatus.Published,
    folder: 'Personal / Design',
    modifiedAt: '12 Jul 2026',
    author: 'Published by Jane Doe',
  },
  {
    id: 'c',
    version: '1.1.0',
    status: VersionHistoryStatus.InReview,
  },
];

const renderSection = (props?: Partial<VersionHistorySectionProps>) =>
  render(<VersionHistorySection rows={rows} {...props} />);

const PHYSICAL_DIRECTION_CLASS =
  /(^|s)(ml|mr|pl|pr|left|right|text-left|text-right|border-l|border-r|rounded-l|rounded-r)(-|s|$)/;

const publishedRow: VersionHistoryRow = {
  id: 'a',
  version: '1.0.0',
  status: VersionHistoryStatus.Published,
  folder: 'Personal',
  modifiedAt: '12 Jul 2026',
  author: 'Published by Jane Doe',
};

describe('VersionHistorySection', () => {
  it('renders a headed list with one item per row, in the given order', () => {
    renderSection();

    expect(
      screen.getByRole('heading', { name: 'Versions history' }),
    ).toBeTruthy();
    const items = within(screen.getByRole('list')).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('beta-2'),
      expect.stringContaining('1.0.0'),
      expect.stringContaining('1.1.0'),
    ]);
  });

  it('reads the In review and Published statuses as text and draws no badge for a not published version', () => {
    renderSection();

    expect(screen.getByText('In review')).toBeTruthy();
    expect(screen.getByText('Published')).toBeTruthy();
    expect(screen.queryByText('Not published')).toBeNull();
    const [first] = screen.getAllByRole('listitem');
    expect(within(first).getByText('beta-2')).toBeTruthy();
    expect(within(first).getByText('20 Jul 2026')).toBeTruthy();
  });

  it('shows the folder, the date and the author of a row on separate parts', () => {
    renderSection();

    const [first, second] = screen.getAllByRole('listitem');
    expect(within(first).getByText('Personal / Design')).toBeTruthy();
    expect(within(first).getByText('20 Jul 2026')).toBeTruthy();
    expect(within(first).getByText('by Ivan Petrov')).toBeTruthy();
    expect(within(second).getByText('12 Jul 2026')).toBeTruthy();
    expect(within(second).getByText('Published by Jane Doe')).toBeTruthy();
  });

  it('offers no action on a row', () => {
    renderSection();

    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('shows no status for a row whose status has not loaded yet', () => {
    renderSection({ rows: [{ id: 'a', version: '1.0.0' }] });

    expect(screen.queryByText('Not published')).toBeNull();
    expect(screen.queryByText('Published')).toBeNull();
  });

  it('keeps the first line of every row at the badge height so a loaded row does not change height', () => {
    renderSection({
      rows: [
        { id: 'a', version: '1.0.0' },
        {
          id: 'b',
          version: '2.0.0',
          status: VersionHistoryStatus.NotPublished,
        },
      ],
    });

    /* The shimmer hides the list from the accessibility tree while it loads. */
    screen.getAllByRole('listitem', { hidden: true }).forEach((item) => {
      expect(item.firstElementChild?.className).toMatch(/min-h-6/);
    });
  });

  it('does not present an unknown status as Not published', () => {
    renderSection({
      rows: [
        {
          id: 'a',
          version: '1.0.0',
          status: VersionHistoryStatus.Unknown,
        },
      ],
    });

    expect(screen.queryByText('Not published')).toBeNull();
    expect(screen.getByText('Status unavailable')).toBeTruthy();
  });

  it('shows the empty state when there are no rows', () => {
    renderSection({ rows: [] });

    expect(screen.getByText('No saved versions yet.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('keeps the rows on error and retries through the host callback', () => {
    const onRetry = vi.fn();
    renderSection({ hasError: true, onRetry });

    expect(
      screen.getByText('Could not load publication statuses.'),
    ).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('takes every string from labels', () => {
    renderSection({
      labels: { heading: 'Historia', inReviewLabel: 'En revisión' },
    });

    expect(screen.getByRole('heading', { name: 'Historia' })).toBeTruthy();
    expect(screen.getByText('En revisión')).toBeTruthy();
  });

  it('renders at phone width without a fixed width on a row', () => {
    window.innerWidth = 375;
    renderSection();

    const item = screen.getAllByRole('listitem')[0];
    expect(item.getAttribute('style')).toBeNull();
  });
});

describe('VersionHistorySection — loading statuses', () => {
  const LOADING_TEXT = 'Loading publication statuses…';
  const pendingRows: VersionHistoryRow[] = rows.map(
    ({ status: _status, ...row }) => row,
  );

  const getBusyRegions = () =>
    // eslint-disable-next-line testing-library/no-node-access -- a busy container has no role of its own
    Array.from(document.querySelectorAll('[aria-busy="true"]'));
  /* The section's own region comes first; each placeholder adds an empty one of its own. */
  const getSectionRegion = () => screen.getAllByRole('status')[0];

  afterEach(() => {
    vi.useRealTimers();
  });

  it('announces the load once the placeholders are drawn, through a region mounted before its text, and outside the list', () => {
    vi.useFakeTimers();
    renderSection({ rows: pendingRows, isLoading: true });
    const region = getSectionRegion();
    expect(region.textContent).toBe('');

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    expect(getSectionRegion()).toBe(region);
    expect(region.textContent).toBe(LOADING_TEXT);
    expect(screen.getAllByText(LOADING_TEXT)).toHaveLength(1);
    screen.getAllByRole('listitem', { hidden: true }).forEach((item) => {
      expect(within(item).queryByText(LOADING_TEXT)).toBeNull();
    });
  });

  it('draws a placeholder in each status slot under one shimmer region, keeping the rows themselves', () => {
    vi.useFakeTimers();
    renderSection({ rows: pendingRows, isLoading: true });
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    expect(getBusyRegions()).toHaveLength(1);
    const items = screen.getAllByRole('listitem', { hidden: true });
    expect(within(items[0]).getByText('beta-2')).toBeTruthy();
    expect(within(items[0]).getByText('20 Jul 2026')).toBeTruthy();
  });

  it('announces nothing and draws no placeholder for statuses that arrive within the show delay', () => {
    vi.useFakeTimers();
    const { rerender } = renderSection({ rows: pendingRows, isLoading: true });
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS - 1);
    });

    rerender(<VersionHistorySection rows={rows} />);

    expect(getBusyRegions()).toHaveLength(0);
    expect(getSectionRegion().textContent).toBe('');
    expect(screen.getByText('Published')).toBeTruthy();
  });

  it('keeps drawn placeholders for their minimum time, then reveals the badges', () => {
    vi.useFakeTimers();
    const { rerender } = renderSection({ rows: pendingRows, isLoading: true });
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    rerender(<VersionHistorySection rows={rows} />);
    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
    });

    expect(screen.queryByText('Published')).toBeNull();
    expect(getSectionRegion().textContent).toBe(LOADING_TEXT);

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(screen.getByText('Published')).toBeTruthy();
    expect(screen.getByText('In review')).toBeTruthy();
    expect(getBusyRegions()).toHaveLength(0);
    expect(getSectionRegion().textContent).toBe('');
  });

  it('keeps the error back until drawn placeholders have met their minimum time', () => {
    vi.useFakeTimers();
    const { rerender } = renderSection({ rows: pendingRows, isLoading: true });
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    rerender(<VersionHistorySection rows={pendingRows} hasError />);

    expect(
      screen.queryByText('Could not load publication statuses.'),
    ).toBeNull();

    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS);
    });

    expect(
      screen.getByText('Could not load publication statuses.'),
    ).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(pendingRows.length);
  });
});

describe('VersionHistorySection — RTL and accessibility', () => {
  it('renders under a right-to-left ancestor', () => {
    render(
      <div dir="rtl">
        <VersionHistorySection rows={[publishedRow]} />
      </div>,
    );

    expect(screen.getByRole('list')).toBeTruthy();
    expect(screen.getByText('1.0.0')).toBeTruthy();
  });

  it('uses no physical-direction class on the section, heading, list or rows', () => {
    render(
      <VersionHistorySection
        rows={[publishedRow]}
        hasError
        onRetry={vi.fn()}
      />,
    );

    const elements = [
      screen.getByRole('region'),
      screen.getByRole('heading'),
      screen.getByRole('list'),
      screen.getByRole('listitem'),
    ];
    const offenders = elements
      .map((element) => element.getAttribute('class') ?? '')
      .filter((className) => PHYSICAL_DIRECTION_CLASS.test(className));
    expect(offenders).toEqual([]);
  });

  it('names the region by its heading and carries every status as text', () => {
    render(<VersionHistorySection rows={[publishedRow]} />);

    expect(
      screen.getByRole('region', { name: 'Versions history' }),
    ).toBeTruthy();
    expect(screen.getByText('Published')).toBeTruthy();
  });

  it('keeps a 64-character version on one line and cuts it with an ellipsis', () => {
    render(
      <VersionHistorySection
        rows={[{ ...publishedRow, version: 'a'.repeat(64) }]}
      />,
    );

    const version = screen.getByText('a'.repeat(64));
    expect(version.className).toMatch(/truncate/);
    expect(version.className).not.toMatch(/wrap-anywhere/);
  });
});
