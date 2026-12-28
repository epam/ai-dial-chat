/* eslint-disable testing-library/no-node-access, testing-library/no-container --
   the icons are aria-hidden SVGs and the layout checks target classes, neither has an accessible role to query by */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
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
      defaultBudget={team}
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
      await screen.findByRole('option', { name: 'Team A PRJ' }),
    );
    expect(onScheduledTasksChange).toHaveBeenCalledExactlyOnceWith(
      'PRJ/team-a',
    );
  });

  it('lists the Default option first, naming the Default budget, then the budgets in the given order', async () => {
    renderAssignments();

    await userEvent.click(within(getRow('Chats')).getByRole('combobox'));

    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual([
      'Default (Team A PRJ)',
      'Personal ORG',
      'Team A PRJ',
    ]);
  });

  it('reports null when the Default option is picked', async () => {
    const { onChatsChange, onScheduledTasksChange } = renderAssignments();

    await userEvent.click(within(getRow('Chats')).getByRole('combobox'));
    await userEvent.click(
      await screen.findByRole('option', { name: /Default/ }),
    );
    await userEvent.click(
      within(getRow('Scheduled tasks')).getByRole('combobox'),
    );
    await userEvent.click(
      await screen.findByRole('option', { name: /Default/ }),
    );

    expect(onChatsChange).toHaveBeenCalledExactlyOnceWith(null);
    expect(onScheduledTasksChange).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('shows the Default option while the value is null', () => {
    renderAssignments({ chats: { value: null } });

    expect(
      within(getRow('Chats')).getByRole('combobox').getAttribute('aria-label'),
    ).toContain('Default (Team A PRJ)');
  });

  it('shows the plain Default wording when no Default budget resolves', () => {
    renderAssignments({ chats: { value: null }, defaultBudget: undefined });

    const label = within(getRow('Chats'))
      .getByRole('combobox')
      .getAttribute('aria-label');
    expect(label).toContain('Default');
    expect(label).not.toContain('Team A');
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

    it('shows the Default option text for a null value', () => {
      renderAssignments({
        chats: { value: null, isReadOnly: true },
        scheduledTasks: undefined,
      });

      expect(screen.queryByRole('combobox')).toBeNull();
      expect(
        within(getRow('Chats')).getByText(/Default \(/).textContent,
      ).toContain('Default (');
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

  it('takes its texts from labels', () => {
    renderAssignments({
      chats: { value: null },
      labels: {
        title: 'Zuweisungen',
        chats: 'Chats DE',
        scheduledTasks: 'Aufgaben',
        defaultOptionPrefix: 'Standard (',
        defaultOptionSuffix: ')',
      },
    });

    expect(screen.getByRole('heading', { name: 'Zuweisungen' })).toBeTruthy();
    expect(
      within(screen.getByRole('group', { name: 'Chats DE' }))
        .getByRole('combobox')
        .getAttribute('aria-label'),
    ).toContain('Standard (Team A PRJ)');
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
      expect(row.classList.contains('desktop:gap-4')).toBe(true);
    });

    it('keeps a row at least 56px tall on desktop without vertical padding', () => {
      renderAssignments();

      const row = getRow('Chats');
      expect(row.classList.contains('desktop:min-h-14')).toBe(true);
      expect(row.classList.contains('desktop:py-0')).toBe(true);
    });

    it('uses logical classes only', () => {
      const { container } = renderAssignments({
        chats: { value: 'PRJ/team-a', isReadOnly: true },
        scheduledTasks: { value: 'ORG/personal', isReadOnly: true },
      });

      const classes = Array.from(container.querySelectorAll('[class]'))
        .map((node) => node.getAttribute('class') ?? '')
        .join(' ');
      expect(classes).not.toMatch(
        /(^|\s)(ml|mr|pl|pr|left|right|text-left|text-right)-/,
      );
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
