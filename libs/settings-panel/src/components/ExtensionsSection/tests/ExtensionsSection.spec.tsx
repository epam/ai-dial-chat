import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  ExtensionServiceItem,
  ExtensionsLabels,
} from '../../../models/extensions-props';
import { ExtensionsSection } from '../ExtensionsSection';
import styles from '../ExtensionsSection.module.scss';

const labels: ExtensionsLabels = {
  tableAriaLabel: 'Extensions',
  nameColumnLabel: 'Name',
  descriptionColumnLabel: 'Description',
  actionsColumnLabel: 'Actions',
};

const makeRow = (
  overrides?: Partial<ExtensionServiceItem>,
): ExtensionServiceItem => ({
  id: 'dial-native',
  displayName: 'DIAL Scheduler',
  description: 'Connect the scheduler to run tasks on a timetable.',
  isWarningVisible: false,
  action: <button type="button">Log in</button>,
  ...overrides,
});

const renderSection = (rows?: ExtensionServiceItem[]) =>
  render(<ExtensionsSection rows={rows ?? [makeRow()]} labels={labels} />);

describe('ExtensionsSection', () => {
  it('renders the table with its accessible name', () => {
    renderSection();

    expect(screen.getByRole('table', { name: 'Extensions' })).toBeTruthy();
  });

  it('renders the Name and Description column headers', () => {
    renderSection();

    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeTruthy();
    expect(
      screen.getByRole('columnheader', { name: 'Description' }),
    ).toBeTruthy();
  });

  it('renders the Actions column header as screen-reader-only text', () => {
    renderSection();

    const actionsHeader = screen.getByRole('columnheader', {
      name: 'Actions',
    });
    expect(actionsHeader.textContent).toBe('Actions');
    expect(screen.getByText('Actions', { selector: '.sr-only' })).toBeTruthy();
  });

  it('renders each service display name, description, and trailing action', () => {
    renderSection();

    expect(screen.getByText('DIAL Scheduler')).toBeTruthy();
    expect(
      screen.getByText('Connect the scheduler to run tasks on a timetable.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();
  });

  it('renders the decorative warning glyph only when the service is disconnected', () => {
    /*
     * The glyph is aria-hidden decoration (no semantic query reaches it),
     * so its presence is asserted at the CSS-class level.
     */
    const { container, rerender } = renderSection();

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    expect(container.querySelector(`.${styles.warningBadge}`)).toBeNull();

    rerender(
      <ExtensionsSection
        rows={[makeRow({ isWarningVisible: true })]}
        labels={labels}
      />,
    );

    /*
     * The glyph is decoration (the row's action carries the state), so its
     * presence is asserted at the CSS level — no semantic query applies.
     */
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    expect(container.querySelector(`.${styles.warningBadge}`)).toBeTruthy();
  });

  it('applies the host-pinned avatar colour when one is supplied', () => {
    /*
     * CSS-level assertion: the pinned palette pair lands on the aria-hidden
     * avatar badge's classes — no semantic query reaches a colour class.
     */

    const { container } = renderSection([
      makeRow({
        avatarColor: {
          background: 'bg-violet-1',
          foreground: 'text-violet-2',
        },
      }),
    ]);

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    expect(container.querySelector('.bg-violet-1')).toBeTruthy();
  });

  it('replaces the trailing action with the limited-access badge when its label is supplied', () => {
    renderSection([
      makeRow({
        isWarningVisible: true,
        limitedAccessLabel: 'Limited access',
        limitedAccessTooltipTitle: 'Limited access.',
        limitedAccessTooltipDescription:
          'Contact your administrator for more details.',
      }),
    ]);

    expect(screen.getByText('Limited access')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Log in' })).toBeNull();
  });

  it('shows the limited-access explanation without hover and associates it with the badge', () => {
    renderSection([
      makeRow({
        isWarningVisible: true,
        limitedAccessLabel: 'Limited access',
        limitedAccessTooltipTitle: 'Limited access.',
        limitedAccessTooltipDescription:
          'Contact your administrator for more details.',
      }),
    ]);

    /*
     * The badge is not a control. Its explanation must be visible without
     * hover so sighted keyboard and touch users can read it too.
     */
    const description = screen.getByText(
      'Contact your administrator for more details.',
    );
    expect(description.className).not.toContain('sr-only');
    /*
     * ARIA wiring has no semantic query — the badge is matched by walking up
     * from its label text to the element that carries the attribute.
     */
    /* eslint-disable testing-library/no-node-access */
    const badge = screen
      .getByText('Limited access')
      .closest('[aria-describedby]');
    expect(badge?.getAttribute('aria-describedby')).toBe(description.id);
    /* eslint-enable testing-library/no-node-access */
  });

  it('renders multiple rows in display order', () => {
    renderSection([
      makeRow({ id: 'first', displayName: 'First service' }),
      makeRow({ id: 'second', displayName: 'Second service' }),
    ]);

    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(3); // header + two service rows
    expect(screen.getByText('First service')).toBeTruthy();
    expect(screen.getByText('Second service')).toBeTruthy();
  });

  describe('while loading', () => {
    /* aria-busy has no semantic query; the shimmer is the only busy element. */
    const getBusyRegions = () =>
      // eslint-disable-next-line testing-library/no-node-access
      document.querySelectorAll('[aria-busy="true"]');
    const getAnnouncements = () =>
      screen.getAllByRole('status').map((region) => region.textContent);

    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('keeps the header and shows one busy region with the label once the delay has passed', () => {
      render(
        <ExtensionsSection
          rows={[makeRow()]}
          labels={{ ...labels, loadingLabel: 'Loading services' }}
          isLoading
        />,
      );
      const initialRegion = screen.getByRole('status');

      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      expect(screen.getByRole('columnheader', { name: 'Name' })).toBeTruthy();
      expect(
        screen.getByRole('columnheader', { name: 'Description' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('columnheader', { name: 'Actions' }),
      ).toBeTruthy();
      expect(getBusyRegions()).toHaveLength(1);
      expect(screen.getByRole('status')).toBe(initialRegion);
      expect(initialRegion.textContent).toBe('Loading services');
      expect(screen.queryByText('DIAL Scheduler')).toBeNull();
      expect(screen.queryByRole('img', { name: /loading/i })).toBeNull();
    });

    it('announces the English default label when none is given', () => {
      render(<ExtensionsSection rows={[]} labels={labels} isLoading />);

      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      expect(getAnnouncements()).toContain('Loading extensions');
    });

    it('draws and announces nothing for a load that ends within the delay', () => {
      const { rerender } = render(
        <ExtensionsSection rows={[makeRow()]} labels={labels} isLoading />,
      );
      expect(getAnnouncements()).not.toContain('Loading extensions');

      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS / 4);
      });
      rerender(<ExtensionsSection rows={[makeRow()]} labels={labels} />);
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS + SKELETON_MIN_DURATION_MS);
      });

      expect(getBusyRegions()).toHaveLength(0);
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.getByText('DIAL Scheduler')).toBeTruthy();
    });

    it('crossfades: the service row arrives under the leaving skeleton after its minimum time, which then goes', () => {
      const { rerender } = render(
        <ExtensionsSection rows={[makeRow()]} labels={labels} isLoading />,
      );
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      rerender(<ExtensionsSection rows={[makeRow()]} labels={labels} />);

      act(() => {
        vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
      });
      expect(screen.queryByText('DIAL Scheduler')).toBeNull();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(screen.getByText('DIAL Scheduler')).toBeTruthy();
      expect(getBusyRegions()).toHaveLength(1);
      expect(getAnnouncements()).not.toContain('Loading extensions');

      act(() => {
        vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS);
      });
      expect(getBusyRegions()).toHaveLength(0);
      /* The reveal wrapper is presentational, so the row group still owns the row. */
      expect(
        within(screen.getByRole('rowgroup')).getAllByRole('row'),
      ).toHaveLength(1);
    });
  });
});
