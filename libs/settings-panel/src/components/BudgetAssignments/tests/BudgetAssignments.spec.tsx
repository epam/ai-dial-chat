/* eslint-disable testing-library/no-node-access, testing-library/no-container --
   the icons are aria-hidden SVGs and the layout checks target classes, neither has an accessible role to query by */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '../../../../../../tools/testing/skeleton.mjs';
import { BUDGET_ASSIGNMENTS_CLASS } from '../../../constants/public-class-names';
import type {
  BudgetAssignmentsProps,
  BudgetOption,
} from '../../../models/budget-assignments-props';
import { BudgetAssignments } from '../BudgetAssignments';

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

const renderAssignments = (props: Partial<BudgetAssignmentsProps> = {}) => {
  const handlers = {
    onChatsChange: vi.fn(),
    onScheduledTasksChange: vi.fn(),
    onOpenTaskList: vi.fn(),
  };
  const view = render(
    <BudgetAssignments
      options={[personal, team]}
      chats={{ value: 'PRJ/team-a' }}
      scheduledTasks={{
        value: 'ORG/personal',
        isChangeForEachTaskVisible: true,
      }}
      {...handlers}
      {...props}
    />,
  );
  return { ...view, ...handlers };
};

const getRow = (name: string) => screen.getByRole('group', { name });

describe('BudgetAssignments', () => {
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

  it('shows the Assignments heading and both rows with their selectors named by the row label', () => {
    renderAssignments();

    expect(screen.getByRole('heading', { name: 'Assignments' })).toBeTruthy();
    const chats = within(getRow('Chats')).getByRole('combobox');
    const tasks = within(getRow('Scheduled tasks')).getByRole('combobox');
    expect(chats.getAttribute('aria-label')).toContain('Chats');
    expect(chats.getAttribute('aria-label')).toContain('Team A');
    expect(tasks.getAttribute('aria-label')).toContain('Scheduled tasks');
    expect(tasks.getAttribute('aria-label')).toContain('Personal');
  });

  it('renders no Scheduled tasks row when the host gives none', () => {
    renderAssignments({ scheduledTasks: undefined });

    expect(screen.getByRole('group', { name: 'Chats' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Scheduled tasks' })).toBeNull();
  });

  it('reports the budget picked in each selector', async () => {
    const { onChatsChange, onScheduledTasksChange } = renderAssignments();

    await userEvent.click(within(getRow('Chats')).getByRole('combobox'));
    await userEvent.click(
      await screen.findByRole('option', { name: /Personal/ }),
    );
    expect(onChatsChange).toHaveBeenCalledExactlyOnceWith('ORG/personal');

    await userEvent.click(
      within(getRow('Scheduled tasks')).getByRole('combobox'),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: /Team A/ }),
    );
    expect(onScheduledTasksChange).toHaveBeenCalledExactlyOnceWith(
      'PRJ/team-a',
    );
  });

  it('offers no Default option in the rows and lists the budgets in the given order', async () => {
    renderAssignments();

    await userEvent.click(within(getRow('Chats')).getByRole('combobox'));

    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Personal ORG',
      'Team A PRJ',
    ]);
  });

  it('shows "Select budget" while nothing is picked', () => {
    renderAssignments({ chats: { value: null } });

    expect(
      (within(getRow('Chats')).getByRole('combobox') as HTMLInputElement)
        .placeholder,
    ).toBe('Select budget');
  });

  it('shows a budget the user no longer holds as its raw id', () => {
    renderAssignments({ chats: { value: 'PRJ/old' } });

    expect(
      within(getRow('Chats')).getByRole('combobox').getAttribute('aria-label'),
    ).toContain('PRJ/old');
  });

  describe('read-only rows', () => {
    it('exposes the value as text with no control', () => {
      renderAssignments({
        chats: { value: 'PRJ/team-a', isReadOnly: true },
        scheduledTasks: { value: 'ORG/personal', isReadOnly: true },
      });

      expect(screen.queryByRole('combobox')).toBeNull();
      expect(within(getRow('Chats')).getByText('Team A')).toBeTruthy();
      expect(within(getRow('Chats')).getByText('PRJ')).toBeTruthy();
      expect(
        within(getRow('Scheduled tasks')).getByText('Personal'),
      ).toBeTruthy();
    });

    it('shows a raw id with no icon for a budget that is not held', () => {
      const { container } = renderAssignments({
        chats: { value: 'PRJ/old', isReadOnly: true },
        scheduledTasks: undefined,
      });

      expect(within(getRow('Chats')).getByText('PRJ/old')).toBeTruthy();
      expect(container.querySelector('.tabler-icon-package')).toBeNull();
    });

    it('hides the link even when the host asks for it', () => {
      renderAssignments({
        scheduledTasks: {
          value: 'ORG/personal',
          isReadOnly: true,
          isChangeForEachTaskVisible: true,
        },
      });

      expect(
        screen.queryByRole('button', { name: 'Change for each task' }),
      ).toBeNull();
    });
  });

  describe('Change for each task', () => {
    it('shows as a button next to the selector and calls back', async () => {
      const { onOpenTaskList } = renderAssignments();

      await userEvent.click(
        within(getRow('Scheduled tasks')).getByRole('button', {
          name: 'Change for each task',
        }),
      );

      expect(onOpenTaskList).toHaveBeenCalledOnce();
    });

    it('is absent unless the host marks it visible, and never on the Chats row', () => {
      renderAssignments({
        scheduledTasks: {
          value: 'ORG/personal',
          isChangeForEachTaskVisible: false,
        },
      });

      expect(
        screen.queryByRole('button', { name: 'Change for each task' }),
      ).toBeNull();
    });
  });

  it('shows the caption under the Scheduled tasks row', () => {
    renderAssignments({
      scheduledTasks: {
        value: 'ORG/personal',
        isReadOnly: true,
        caption: 'Tasks follow later.',
      },
    });

    expect(
      within(getRow('Scheduled tasks')).getByText('Tasks follow later.'),
    ).toBeTruthy();
  });

  it('renders the banner above the heading', () => {
    renderAssignments({ banner: <p>Limited access</p> });

    const banner = screen.getByText('Limited access');
    const heading = screen.getByRole('heading', { name: 'Assignments' });
    expect(
      banner.compareDocumentPosition(heading) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  describe('loading', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const loadingRow = { value: 'ORG/personal', isLoading: true };
    const queryTasksSelector = () =>
      screen.queryByRole('combobox', { name: /Scheduled tasks/ });

    it('draws a placeholder announced by the loading label while the Chats row stays real', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () =>
          renderAssignments({
            scheduledTasks: { ...loadingRow, isChangeForEachTaskVisible: true },
          }),
        settle: ({ rerender, ...handlers }) =>
          rerender(
            <BudgetAssignments
              options={[personal, team]}
              chats={{ value: 'PRJ/team-a' }}
              scheduledTasks={{ value: 'ORG/personal' }}
              onChatsChange={handlers.onChatsChange}
              onScheduledTasksChange={handlers.onScheduledTasksChange}
            />,
          ),
        loadingLabel: 'Loading scheduled tasks budget',
        querySettled: queryTasksSelector,
      });
    });

    it('shows no selector, link or caption while loading', () => {
      renderAssignments({
        scheduledTasks: {
          ...loadingRow,
          isChangeForEachTaskVisible: true,
          caption: 'Hidden while loading',
        },
      });

      const row = getRow('Scheduled tasks');
      expect(within(row).queryByRole('combobox')).toBeNull();
      expect(within(row).queryByRole('button')).toBeNull();
      expect(within(row).queryByText('Hidden while loading')).toBeNull();
      expect(within(getRow('Chats')).getByRole('combobox')).toBeTruthy();
    });

    it('draws no skeleton when the answer arrives within the delay', () => {
      vi.useFakeTimers();

      expectFastLoadWithoutSkeleton({
        renderLoading: () => renderAssignments({ scheduledTasks: loadingRow }),
        settle: ({ rerender, ...handlers }) =>
          rerender(
            <BudgetAssignments
              options={[personal, team]}
              chats={{ value: 'PRJ/team-a' }}
              scheduledTasks={{ value: 'ORG/personal' }}
              onChatsChange={handlers.onChatsChange}
              onScheduledTasksChange={handlers.onScheduledTasksChange}
            />,
          ),
        loadingLabel: 'Loading scheduled tasks budget',
        querySettled: queryTasksSelector,
      });
    });
  });

  it('takes its texts from labels', () => {
    renderAssignments({
      chats: { value: null },
      labels: {
        title: 'Zuweisungen',
        chats: 'Chats DE',
        scheduledTasks: 'Aufgaben',
        selectBudget: 'Budget wählen',
      },
    });

    expect(screen.getByRole('heading', { name: 'Zuweisungen' })).toBeTruthy();
    expect(
      (
        within(screen.getByRole('group', { name: 'Chats DE' })).getByRole(
          'combobox',
        ) as HTMLInputElement
      ).placeholder,
    ).toBe('Budget wählen');
    expect(screen.getByRole('group', { name: 'Aufgaben' })).toBeTruthy();
  });

  it('applies colors as CSS custom properties and the public class names', () => {
    const { container } = renderAssignments({
      styles: { colors: { titleColor: '#123456', rowDivider: '#abcdef' } },
    });

    const root = container.firstElementChild as HTMLElement;
    expect(root.classList.contains(BUDGET_ASSIGNMENTS_CLASS.assignments)).toBe(
      true,
    );
    expect(root.style.getPropertyValue('--sp-budget-assignments-title')).toBe(
      '#123456',
    );
    expect(root.style.getPropertyValue('--sp-budget-assignments-divider')).toBe(
      '#abcdef',
    );
    expect(
      getRow('Chats').classList.contains(
        BUDGET_ASSIGNMENTS_CLASS.assignmentRow,
      ),
    ).toBe(true);
  });

  describe('layout', () => {
    it('stacks the label above the value on a phone and puts them side by side on desktop', () => {
      renderAssignments();

      const row = getRow('Chats');
      expect(row.classList.contains('flex-col')).toBe(true);
      expect(row.classList.contains('desktop:flex-row')).toBe(true);
      expect(row.classList.contains('desktop:justify-between')).toBe(true);
    });

    it('uses logical classes only', () => {
      const { container } = renderAssignments({
        chats: { value: 'PRJ/team-a', isReadOnly: true },
        scheduledTasks: {
          value: 'ORG/personal',
          isReadOnly: true,
          caption: 'A caption',
        },
      });

      const classes = Array.from(container.querySelectorAll('[class]'))
        .map((node) => node.getAttribute('class') ?? '')
        .join(' ');
      expect(classes).not.toMatch(
        /(^|\s)(ml|mr|pl|pr|left|right|text-left|text-right)-/,
      );
      expect(classes).toContain('desktop:text-end');
    });

    it('wraps a long caption instead of truncating it', () => {
      renderAssignments({
        scheduledTasks: {
          value: 'ORG/personal',
          isReadOnly: true,
          caption: 'A long caption',
        },
      });

      expect(
        screen
          .getByText('A long caption')
          .classList.contains('wrap-break-word'),
      ).toBe(true);
    });

    it('does not mirror the package icon', () => {
      const { container } = renderAssignments({
        chats: { value: 'PRJ/team-a', isReadOnly: true },
        scheduledTasks: undefined,
      });

      expect(
        container.querySelector('.tabler-icon-package')?.getAttribute('class'),
      ).not.toContain('scale-x');
    });
  });
});
