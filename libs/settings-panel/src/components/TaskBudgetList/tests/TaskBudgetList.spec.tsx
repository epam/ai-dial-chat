/* eslint-disable testing-library/no-node-access, testing-library/no-container --
   the icons are aria-hidden SVGs and the layout checks target classes, neither has an accessible role to query by */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '../../../../../../tools/testing/skeleton.mjs';
import type { BudgetOption } from '../../../models/budget-assignments-props';
import type {
  TaskBudgetListProps,
  TaskBudgetRow,
} from '../../../models/task-budget-list-props';
import { TaskBudgetList } from '../TaskBudgetList';

const tint = { background: '#111', foreground: '#eee' };
const personal: BudgetOption = {
  id: 'ORG/personal',
  title: 'Personal',
  costObject: 'ORG',
  iconTint: tint,
};
const team: BudgetOption = {
  id: 'PRJ/team-a',
  title: 'Team A',
  costObject: 'PRJ',
  iconTint: tint,
};

const makeTask = (
  id: string,
  name: string,
  value: string | null,
): TaskBudgetRow => ({
  id,
  name,
  value,
  taskHref: `https://chat.example.com/scheduled-tasks/${id}`,
});

const tasks = [
  makeTask('t1', 'Weekly Report', null),
  makeTask('t2', 'Customer Feedback Summary', 'ORG/personal'),
  makeTask('t3', 'Dependency Scan', 'PRJ/team-a'),
  makeTask('t4', 'Digest', null),
];

const buildProps = (
  overrides: Partial<TaskBudgetListProps> = {},
): TaskBudgetListProps => ({
  options: [personal, team],
  defaultBudget: team,
  tasks,
  onTaskChange: vi.fn(),
  onResetToDefault: vi.fn(),
  onBack: vi.fn(),
  onRetry: vi.fn(),
  ...overrides,
});

const renderList = (overrides: Partial<TaskBudgetListProps> = {}) => {
  const props = buildProps(overrides);
  return { props, ...render(<TaskBudgetList {...props} />) };
};

describe('TaskBudgetList', () => {
  beforeAll(() => {
    globalThis.IntersectionObserver ??= class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
      takeRecords = () => [];
    } as unknown as typeof IntersectionObserver;
    globalThis.ResizeObserver ??= class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('header', () => {
    it('shows the title, a named back control and the changed counter', async () => {
      const { props } = renderList();

      expect(
        screen.getByRole('heading', { name: 'Budget for each task' }),
      ).toBeTruthy();
      expect(screen.getByText('2/4 changed')).toBeTruthy();
      await userEvent.click(
        screen.getByRole('button', { name: 'Back to budget assignments' }),
      );
      expect(props.onBack).toHaveBeenCalledOnce();
    });

    it('counts tasks off Default against all rows', () => {
      renderList({ tasks: [makeTask('a', 'A', 'PRJ/team-a')] });

      expect(screen.getByText('1/1 changed')).toBeTruthy();
    });

    it('keeps the counter in a region that is mounted before it has text', () => {
      const { rerender, props } = renderList({ tasks: [], isLoading: false });
      const region = screen.getAllByRole('status')[0];
      expect(region.textContent).toBe('');

      rerender(<TaskBudgetList {...props} tasks={tasks} />);

      expect(screen.getAllByRole('status')).toContain(region);
      expect(region.textContent).toBe('2/4 changed');
    });

    it('resets every task through the action, which is disabled while none is changed', async () => {
      const { props, rerender } = renderList();

      await userEvent.click(
        screen.getByRole('button', { name: 'Reset to default' }),
      );
      expect(props.onResetToDefault).toHaveBeenCalledOnce();

      rerender(
        <TaskBudgetList
          {...props}
          tasks={tasks.map((task) => ({ ...task, value: null }))}
        />,
      );
      expect(screen.getByText('0/4 changed')).toBeTruthy();
      expect(
        (
          screen.getByRole('button', {
            name: 'Reset to default',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });
  });

  describe('rows', () => {
    it('shows one row per task in order with the task name on one line', () => {
      renderList();

      const rows = screen.getAllByRole('listitem');
      expect(rows).toHaveLength(4);
      expect(within(rows[0]).getByText('Weekly Report')).toBeTruthy();
      expect(
        within(rows[0])
          .getByText('Weekly Report')
          .classList.contains('wrap-break-word'),
      ).toBe(false);
    });

    it('names each selector by the task name and shows Default with the tasks default budget', () => {
      renderList();

      const first = screen.getByRole('combobox', { name: /Weekly Report/ });
      expect(first.getAttribute('aria-label')).toContain(
        'Default (Team A PRJ)',
      );
      expect(
        screen
          .getByRole('combobox', { name: /Customer Feedback Summary/ })
          .getAttribute('aria-label'),
      ).toContain('Personal ORG');
    });

    it('lists Default first, then the budgets in the given order', async () => {
      renderList();

      await userEvent.click(
        screen.getByRole('combobox', { name: /Weekly Report/ }),
      );

      const options = await screen.findAllByRole('option');
      expect(options.map((option) => option.textContent)).toEqual([
        'Default (Team A PRJ)',
        'Personal ORG',
        'Team A PRJ',
      ]);
    });

    it('reads Default without a name when no default budget resolves', async () => {
      renderList({ defaultBudget: undefined });

      await userEvent.click(
        screen.getByRole('combobox', { name: /Weekly Report/ }),
      );

      expect(
        (await screen.findAllByRole('option')).map(
          (option) => option.textContent,
        )[0],
      ).toBe('Default');
    });

    it('reports a budget pick and a return to Default', async () => {
      const { props } = renderList();

      await userEvent.click(
        screen.getByRole('combobox', { name: /Weekly Report/ }),
      );
      await userEvent.click(
        await screen.findByRole('option', { name: /^Personal/ }),
      );
      expect(props.onTaskChange).toHaveBeenLastCalledWith('t1', 'ORG/personal');

      await userEvent.click(
        screen.getByRole('combobox', { name: /Customer Feedback Summary/ }),
      );
      await userEvent.click(
        await screen.findByRole('option', { name: /^Default/ }),
      );
      expect(props.onTaskChange).toHaveBeenLastCalledWith('t2', null);
    });

    it('shows a budget the user no longer holds as its raw id', () => {
      renderList({ tasks: [makeTask('t1', 'Old Task', 'PRJ/old')] });

      expect(
        screen
          .getByRole('combobox', { name: /Old Task/ })
          .getAttribute('aria-label'),
      ).toContain('PRJ/old');
    });
  });

  describe('open-in-new-tab link', () => {
    it('is a link named by the task that opens its URL in a new tab safely', () => {
      renderList();

      const link = screen.getByRole('link', {
        name: 'Open Weekly Report in a new tab',
      });
      expect(link.getAttribute('href')).toBe(
        'https://chat.example.com/scheduled-tasks/t1',
      );
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toContain('noopener');
      expect(link.getAttribute('rel')).toContain('noreferrer');
    });

    it('is reachable with Tab after the header controls and before the selector of its row', async () => {
      renderList();

      await userEvent.tab();
      await userEvent.tab();
      await userEvent.tab();
      const link = screen.getByRole('link', {
        name: 'Open Weekly Report in a new tab',
      });
      expect(document.activeElement).toBe(link);

      await userEvent.tab();
      expect(document.activeElement).toBe(
        screen.getByRole('combobox', { name: /Weekly Report/ }),
      );
    });

    it('is hidden until the row is hovered or holds focus on desktop, and always shown on a phone', () => {
      renderList();

      const link = screen.getByRole('link', {
        name: 'Open Weekly Report in a new tab',
      });
      expect(link.classList.contains('desktop:opacity-0')).toBe(true);
      expect(link.classList.contains('desktop:group-hover:opacity-100')).toBe(
        true,
      );
      expect(
        link.classList.contains('desktop:group-focus-within:opacity-100'),
      ).toBe(true);
      expect(
        screen.getAllByRole('listitem')[0].classList.contains('group'),
      ).toBe(true);
    });
  });

  describe('loading', () => {
    const queryRows = () => screen.queryAllByRole('listitem')[0] ?? null;

    it('keeps the header real, hides the counter and reset and draws a row skeleton announced by the loading label', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () => renderList({ tasks: [], isLoading: true }),
        settle: ({ rerender, props }) =>
          rerender(
            <TaskBudgetList {...props} tasks={tasks} isLoading={false} />,
          ),
        loadingLabel: 'Loading scheduled tasks',
        querySettled: queryRows,
      });
      expect(screen.getByText('2/4 changed')).toBeTruthy();
    });

    it('shows the title and back control while loading but not the counter or reset action', () => {
      renderList({ tasks: [], isLoading: true });

      expect(
        screen.getByRole('heading', { name: 'Budget for each task' }),
      ).toBeTruthy();
      expect(
        screen.getByRole('button', { name: 'Back to budget assignments' }),
      ).toBeTruthy();
      expect(screen.queryByText(/changed/)).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Reset to default' }),
      ).toBeNull();
    });

    it('shows neither the empty text nor the error while loading', () => {
      renderList({ tasks: [], isLoading: true, hasError: true });

      expect(screen.queryByText('No scheduled tasks to assign.')).toBeNull();
      expect(screen.queryByText('Could not load scheduled tasks.')).toBeNull();
    });

    it('draws no skeleton when the answer arrives within the delay', () => {
      vi.useFakeTimers();

      expectFastLoadWithoutSkeleton({
        renderLoading: () => renderList({ tasks: [], isLoading: true }),
        settle: ({ rerender, props }) =>
          rerender(
            <TaskBudgetList {...props} tasks={tasks} isLoading={false} />,
          ),
        loadingLabel: 'Loading scheduled tasks',
        querySettled: queryRows,
      });
    });
  });

  describe('error and empty states', () => {
    it('shows the error with a Retry button that asks again, and no counter', async () => {
      const { props } = renderList({ hasError: true, tasks: [] });

      expect(
        screen.getAllByText('Could not load scheduled tasks.'),
      ).toHaveLength(2);
      expect(screen.queryByText(/changed/)).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(props.onRetry).toHaveBeenCalledOnce();
    });

    it('shows the empty text when no task is left', () => {
      renderList({ tasks: [] });

      expect(screen.getAllByText('No scheduled tasks to assign.')).toHaveLength(
        2,
      );
      expect(
        screen.queryByRole('button', { name: 'Reset to default' }),
      ).toBeNull();
    });

    it('mounts the live region while loading, before any text, so the error is announced', () => {
      renderList({ tasks: [], isLoading: true });

      const empty = screen
        .getAllByRole('status')
        .filter((region) => region.textContent === '');
      expect(empty.length).toBeGreaterThan(0);
    });

    it('announces the error and the empty text through the same live region node', () => {
      const { rerender, props } = renderList({ tasks });
      const region = screen
        .getAllByRole('status')
        .find((node) => !/changed/.test(node.textContent ?? ''));
      expect(region?.textContent).toBe('');

      rerender(<TaskBudgetList {...props} tasks={[]} hasError />);
      expect(region?.isConnected).toBe(true);
      expect(region?.textContent).toBe('Could not load scheduled tasks.');

      rerender(<TaskBudgetList {...props} tasks={[]} />);
      expect(region?.isConnected).toBe(true);
      expect(region?.textContent).toBe('No scheduled tasks to assign.');

      rerender(<TaskBudgetList {...props} tasks={tasks} />);
      expect(region?.textContent).toBe('');
    });

    it('hides the visible error and empty text from assistive technology so it is read once', () => {
      renderList({ hasError: true, tasks: [] });

      const visible = screen
        .getAllByText('Could not load scheduled tasks.')
        .find((node) => node.closest('[aria-hidden="true"]'));
      expect(visible).toBeTruthy();
    });
  });

  it('takes its texts from labels', () => {
    renderList({
      labels: {
        title: 'Budget je Aufgabe',
        back: 'Zurueck',
        changedCount: (changed, total) => `${changed} von ${total}`,
        resetToDefault: 'Zuruecksetzen',
        openTask: (name) => `${name} oeffnen`,
        defaultOptionPrefix: 'Standard (',
        defaultOptionSuffix: ')',
      },
    });

    expect(
      screen.getByRole('heading', { name: 'Budget je Aufgabe' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Zurueck' })).toBeTruthy();
    expect(screen.getByText('2 von 4')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Zuruecksetzen' })).toBeTruthy();
    expect(
      screen.getByRole('link', { name: 'Weekly Report oeffnen' }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole('combobox', { name: /Weekly Report/ })
        .getAttribute('aria-label'),
    ).toContain('Standard (Team A PRJ)');
  });

  it('applies colors as CSS custom properties', () => {
    const { container } = renderList({
      styles: {
        colors: {
          titleColor: '#123456',
          rowDivider: '#abcdef',
          selectorOpenBackground: '#fedcba',
        },
      },
    });

    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue('--sp-task-budget-title')).toBe(
      '#123456',
    );
    expect(root.style.getPropertyValue('--sp-task-budget-divider')).toBe(
      '#abcdef',
    );
    expect(root.style.getPropertyValue('--sp-budget-select-open')).toBe(
      '#fedcba',
    );
  });

  describe('right-to-left and layout', () => {
    it('mirrors the back arrow and leaves the open-in-new-tab and reset icons alone', () => {
      const { container } = renderList();

      expect(
        container
          .querySelector('.tabler-icon-arrow-left')
          ?.getAttribute('class'),
      ).toContain('rtl:scale-x-[-1]');
      expect(
        container
          .querySelector('.tabler-icon-external-link')
          ?.getAttribute('class'),
      ).not.toContain('scale-x');
      expect(
        container.querySelector('.tabler-icon-restore')?.getAttribute('class'),
      ).not.toContain('scale-x');
    });

    it('uses logical classes only in its own markup, with the reset action at the end edge', () => {
      const { container } = renderList();

      const own = Array.from(container.querySelectorAll('li, ul, section, h3'))
        .map((node) => node.getAttribute('class') ?? '')
        .join(' ');
      expect(own).not.toMatch(
        /(^|\s)(ml|mr|pl|pr|left|right|text-left|text-right)-/,
      );
      expect(
        screen
          .getByRole('button', { name: 'Reset to default' })
          .classList.contains('ms-auto'),
      ).toBe(true);
    });

    it('stacks the name above the selector on a phone and side by side on desktop', () => {
      renderList();

      const row = screen.getAllByRole('listitem')[0];
      expect(row.classList.contains('flex-col')).toBe(true);
      expect(row.classList.contains('desktop:flex-row')).toBe(true);
      expect(row.classList.contains('desktop:gap-4')).toBe(true);
    });
  });

  describe('read-only mode', () => {
    it('shows every task value as text with no selector and no reset action', () => {
      renderList({ isReadOnly: true });

      expect(screen.queryByRole('combobox')).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Reset to default' }),
      ).toBeNull();
      const rows = screen.getAllByRole('listitem');
      expect(within(rows[0]).getByText(/Default \(/)).toBeTruthy();
      expect(within(rows[1]).getByText('Personal')).toBeTruthy();
      expect(within(rows[2]).getByText('Team A')).toBeTruthy();
    });

    it('shows a budget that is not held as its raw id', () => {
      renderList({
        isReadOnly: true,
        tasks: [makeTask('t1', 'Old', 'PRJ/old')],
      });

      expect(screen.getByText('PRJ/old')).toBeTruthy();
    });

    it('keeps the counter and the open-in-new-tab links', () => {
      renderList({ isReadOnly: true });

      expect(screen.getByText('2/4 changed')).toBeTruthy();
      expect(
        screen.getByRole('link', {
          name: 'Open Weekly Report in a new tab',
        }),
      ).toBeTruthy();
    });
  });

  describe('banner', () => {
    it('renders the host banner after the header and before the rows', () => {
      renderList({ isReadOnly: true, banner: <p>Limited access</p> });

      const banner = screen.getByText('Limited access');
      const heading = screen.getByRole('heading', {
        name: 'Budget for each task',
      });
      const firstRow = screen.getAllByRole('listitem')[0];
      expect(
        heading.compareDocumentPosition(banner) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        banner.compareDocumentPosition(firstRow) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });
});
