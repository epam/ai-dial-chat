import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '../../../../../../../tools/testing/skeleton.mjs';
import { createDeploymentsContextValue } from '../../../../context/tests/deployments-context-mock';
import type { TaskListView } from '../../../../types/task-budget-list';
import BudgetAssignmentsTab from '../BudgetAssignmentsTab';

const mocks = vi.hoisted(() => ({
  budgets: [] as UserBudgetDto[],
  defaultBudget: null as string | null,
  deployments: [] as { id: string; displayName: string }[],
}));

/* Resolves keys against the real en.json, so the assertions read the English copy a user sees. */
vi.mock('react-i18next', async () => {
  const { default: en } = await import('../../../../i18n/locales/en.json');
  const lookup = (key: string): unknown =>
    key
      .split('.')
      .reduce<unknown>(
        (node, part) => (node as Record<string, unknown> | undefined)?.[part],
        en,
      );
  const t = (key: string, params?: Record<string, unknown>) => {
    const template = lookup(key);
    if (typeof template !== 'string') return key;
    return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
      String(params?.[name] ?? ''),
    );
  };
  const result = { t, i18n: { language: 'en', changeLanguage: vi.fn() } };
  return { useTranslation: () => result };
});

vi.mock('../../../../context/UserBudgetsContext', () => ({
  useUserBudgetsContext: () => ({
    budgets: mocks.budgets,
    defaultBudget: mocks.defaultBudget,
  }),
}));

/* The banners have their own specs; this stub shows which one the tab asks for. */
vi.mock(
  '../../../../components/ScheduledTasksAccessBanner/ScheduledTasksAccessBanner',
  () => ({
    default: ({
      isLimitedAccess,
      loginBannerState,
    }: {
      isLimitedAccess: boolean;
      loginBannerState?: string;
    }) => (
      <div role="region" aria-label="access banner">
        {isLimitedAccess ? 'limited access' : `login ${loginBannerState}`}
      </div>
    ),
  }),
);

vi.mock('../../../../context/DeploymentsContext', () => ({
  useDeployments: () =>
    createDeploymentsContextValue({ items: mocks.deployments as never }),
}));

const personal: UserBudgetDto = {
  budget: 'ORG/personal',
  displayName: 'Personal',
  costObject: 'ORG',
  windows: {
    month: {
      used: 420,
      total: 500,
      resetsAt: '2026-12-01T00:00:00Z',
    },
  },
} as UserBudgetDto;

const unlimited: UserBudgetDto = {
  budget: 'ORG/t-17',
  costObject: 'CO-17',
  windows: {
    month: {
      used: 12,
      total: 9223372036854776000,
      resetsAt: '2026-12-01T00:00:00Z',
    },
  },
} as UserBudgetDto;

const perModel: UserBudgetDto = {
  budget: 'PRJ/models',
  displayName: 'Models',
  costObject: 'PRJ',
  slices: [
    {
      slice: 'gpt-4o',
      windows: {
        month: { used: 61, total: 300, resetsAt: '2026-12-01T00:00:00Z' },
      },
    },
    {
      slice: 'claude',
      windows: {
        month: { used: 290, total: 300, resetsAt: '2026-12-01T00:00:00Z' },
      },
    },
  ],
} as UserBudgetDto;

const noSpend = {
  ...perModel,
  budget: 'PRJ/empty',
  displayName: 'Fresh',
  slices: [],
} as UserBudgetDto;

const team: UserBudgetDto = {
  budget: 'PRJ/team-a',
  displayName: 'Team A',
  costObject: 'PRJ',
  windows: {
    month: { used: 60, total: 300, resetsAt: '2026-12-01T00:00:00Z' },
  },
} as UserBudgetDto;

const buildTaskList = (
  overrides: Partial<TaskListView> = {},
): TaskListView => ({
  isOpen: false,
  tasks: [],
  defaultBudgetId: null,
  isLoading: false,
  isReadOnly: false,
  access: {
    isLimitedAccess: false,
    loginBannerState: undefined,
    liveAnnouncement: '',
    onLogIn: undefined,
  },
  hasError: false,
  onTaskChange: vi.fn(),
  onResetToDefault: vi.fn(),
  onBack: vi.fn(),
  onRetry: vi.fn(),
  ...overrides,
});

interface RenderOptions {
  chatsValue?: string | null;
  isScheduledTasksEnabled?: boolean;
  scheduledTasksValue?: string | null;
  taskList?: TaskListView;
  basename?: string;
}

const renderTab = ({
  chatsValue = 'ORG/personal',
  isScheduledTasksEnabled = true,
  scheduledTasksValue = 'ORG/personal',
  taskList = buildTaskList(),
  basename,
}: RenderOptions = {}) => {
  const handlers = {
    onChatsChange: vi.fn(),
    onScheduledTasksChange: vi.fn(),
    onOpenTaskList: vi.fn(),
  };
  const view = render(
    <MemoryRouter
      basename={basename}
      initialEntries={basename ? [basename] : undefined}
    >
      <BudgetAssignmentsTab
        chatsValue={chatsValue}
        isScheduledTasksEnabled={isScheduledTasksEnabled}
        scheduledTasksValue={scheduledTasksValue}
        taskList={taskList}
        {...handlers}
      />
    </MemoryRouter>,
  );
  return { ...view, ...handlers };
};

const getRow = (name: string) => screen.getByRole('group', { name });

describe('BudgetAssignmentsTab', () => {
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

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T00:00:00Z'));
    mocks.budgets = [personal];
    mocks.defaultBudget = null;
    mocks.deployments = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('section order', () => {
    it('shows the Assignments section above the Budgets section', () => {
      renderTab();

      const assignments = screen.getByRole('heading', { name: 'Assignments' });
      const budgets = screen.getByRole('heading', { name: 'Budgets' });
      expect(
        assignments.compareDocumentPosition(budgets) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });

  describe('budget cards', () => {
    it('lists one read-only card per budget in Core order under the Budgets heading', () => {
      mocks.budgets = [personal, unlimited];
      renderTab();

      expect(screen.getByRole('heading', { name: 'Budgets' })).toBeTruthy();
      const list = screen.getByRole('list', { name: 'Budgets' });
      expect(
        within(list)
          .getAllByRole('article')
          .map(
            (card) =>
              within(card).getAllByText(/Personal|ORG\/t-17/)[0].textContent,
          ),
      ).toEqual(['Personal', 'ORG/t-17']);
      expect(screen.queryByRole('radio')).toBeNull();
    });

    it('shows the month figures, status, reset and projection of a finite budget', () => {
      renderTab();

      expect(screen.getByText('$420')).toBeTruthy();
      expect(screen.getByText('used of $500 this month')).toBeTruthy();
      expect(screen.getByText('84%')).toBeTruthy();
      expect(screen.getByText('Resets Dec 1')).toBeTruthy();
      expect(screen.getByText('On pace for about $504 by Dec 1')).toBeTruthy();
      expect(
        screen
          .getByRole('meter', { name: 'Personal' })
          .getAttribute('aria-valuetext'),
      ).toBe('$420 of $500 used, 84%');
    });

    it('reads the reset date from the instant, not from the date part of the string', () => {
      mocks.budgets = [
        {
          ...personal,
          windows: {
            month: {
              used: 420,
              total: 500,
              resetsAt: '2026-12-01T00:00:00+01:00',
            },
          },
        } as UserBudgetDto,
      ];
      renderTab();

      expect(screen.getByText('Resets Nov 30')).toBeTruthy();
    });

    it('names a budget without a display name by its budget id', () => {
      mocks.budgets = [unlimited];
      renderTab({ chatsValue: 'ORG/t-17' });

      expect(screen.getAllByText('ORG/t-17').length).toBeGreaterThan(0);
      expect(screen.getAllByText('CO-17').length).toBeGreaterThan(0);
    });

    it('shows only the spend for an unlimited month', () => {
      mocks.budgets = [unlimited];
      renderTab({ chatsValue: 'ORG/t-17' });

      expect(screen.getByText('$12')).toBeTruthy();
      expect(screen.getByText('spent this month')).toBeTruthy();
      expect(screen.queryByRole('meter')).toBeNull();
      expect(screen.queryByText(/On pace/)).toBeNull();
      expect(screen.queryByText(/%/)).toBeNull();
    });

    it('draws a per-model budget from its worst slice and lists every model in the tooltip', async () => {
      vi.useRealTimers();
      mocks.budgets = [perModel];
      mocks.deployments = [{ id: 'gpt-4o', displayName: 'GPT-4o' }];
      renderTab({ chatsValue: 'PRJ/models' });

      expect(screen.getByText('$290')).toBeTruthy();
      expect(screen.getByText('97%')).toBeTruthy();
      expect(screen.getByText('Resets Dec 1 · Per model')).toBeTruthy();

      screen.getByRole('button', { name: 'Limits per model' }).focus();

      expect(await screen.findByText('GPT-4o: $61 of $300')).toBeTruthy();
      expect(screen.getByText('claude: $290 of $300')).toBeTruthy();
    });

    it('shows "No spend yet" and no bar or info button for a per-model budget with no slices', () => {
      mocks.budgets = [noSpend];
      renderTab({ chatsValue: 'PRJ/empty' });

      expect(screen.getByText('No spend yet')).toBeTruthy();
      expect(screen.queryByRole('meter')).toBeNull();
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('omits the projection during the first day of the window', () => {
      vi.setSystemTime(new Date('2026-11-01T10:00:00Z'));
      renderTab();

      expect(screen.queryByText(/On pace/)).toBeNull();
    });
  });

  describe('assignments with two budgets', () => {
    beforeEach(() => {
      vi.useRealTimers();
      mocks.budgets = [personal, team];
    });

    it('shows the Assignments heading with the Chats and Scheduled tasks rows', () => {
      renderTab({
        chatsValue: 'PRJ/team-a',
        scheduledTasksValue: 'ORG/personal',
      });

      expect(screen.getByRole('heading', { name: 'Assignments' })).toBeTruthy();
      expect(
        within(getRow('Chats'))
          .getByRole('combobox')
          .getAttribute('aria-label'),
      ).toContain('Team A');
      expect(
        within(getRow('Scheduled tasks'))
          .getByRole('combobox')
          .getAttribute('aria-label'),
      ).toContain('Personal');
    });

    it('reports a Chats pick and a Scheduled tasks pick', async () => {
      const { onChatsChange, onScheduledTasksChange } = renderTab();

      await userEvent.click(within(getRow('Chats')).getByRole('combobox'));
      await userEvent.click(
        await screen.findByRole('option', { name: 'Team A PRJ' }),
      );
      expect(onChatsChange).toHaveBeenCalledExactlyOnceWith('PRJ/team-a');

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

    it('offers the Default option first, named after DIAL Core default, and reports null for it', async () => {
      mocks.defaultBudget = 'PRJ/team-a';
      const { onChatsChange } = renderTab({ chatsValue: null });

      expect(
        within(getRow('Chats'))
          .getByRole('combobox')
          .getAttribute('aria-label'),
      ).toContain('Default (Team A PRJ)');
      await userEvent.click(within(getRow('Chats')).getByRole('combobox'));
      const options = await screen.findAllByRole('option');
      expect(options.map((option) => option.textContent)).toEqual([
        'Default (Team A PRJ)',
        'Personal ORG',
        'Team A PRJ',
      ]);
      await userEvent.click(options[0]);
      expect(onChatsChange).toHaveBeenCalledExactlyOnceWith(null);
    });

    it('reads plain Default while DIAL Core has no default budget or one the user does not hold', () => {
      mocks.defaultBudget = 'PRJ/old';
      renderTab({ chatsValue: null, scheduledTasksValue: null });

      for (const name of ['Chats', 'Scheduled tasks']) {
        const label = within(getRow(name))
          .getByRole('combobox')
          .getAttribute('aria-label');
        expect(label).toContain('Default');
        expect(label).not.toContain('(');
      }
    });

    it('shows a stored Scheduled tasks default the user no longer holds as its raw id', () => {
      renderTab({ scheduledTasksValue: 'PRJ/old' });

      expect(
        within(getRow('Scheduled tasks'))
          .getByRole('combobox')
          .getAttribute('aria-label'),
      ).toContain('PRJ/old');
    });

    it('shows only the Chats row, and no banner, while the Scheduled Tasks feature is off', () => {
      renderTab({ isScheduledTasksEnabled: false });

      expect(screen.getByRole('group', { name: 'Chats' })).toBeTruthy();
      expect(
        screen.queryByRole('group', { name: 'Scheduled tasks' }),
      ).toBeNull();
    });
  });

  describe('Scheduled tasks row', () => {
    beforeEach(() => {
      vi.useRealTimers();
      mocks.budgets = [personal, team];
    });

    it('is editable and always offers "Change for each task", with no request-driven state', async () => {
      const { onOpenTaskList } = renderTab();

      const row = getRow('Scheduled tasks');
      expect(within(row).getByRole('combobox')).toBeTruthy();
      await userEvent.click(
        within(row).getByRole('button', { name: 'Change for each task' }),
      );
      expect(onOpenTaskList).toHaveBeenCalledOnce();
      expect(
        screen.queryByRole('region', { name: 'access banner' }),
      ).toBeNull();
      expect(screen.queryByRole('status')).toBeNull();
    });

    it('renders from the given values at once, without a skeleton', () => {
      renderTab({ scheduledTasksValue: 'PRJ/team-a' });

      expect(
        within(getRow('Scheduled tasks'))
          .getByRole('combobox')
          .getAttribute('aria-label'),
      ).toContain('Team A');
    });
  });

  describe('budget for each task view', () => {
    const openList = (overrides: Partial<TaskListView> = {}) =>
      buildTaskList({
        isOpen: true,
        defaultBudgetId: 'ORG/personal',
        tasks: [
          { id: 't1', name: 'Weekly Report', value: null },
          { id: 'a/b c', name: 'Customer Feedback', value: 'PRJ/team-a' },
          { id: 't3', name: 'Digest', value: null },
        ],
        ...overrides,
      });

    beforeEach(() => {
      vi.useRealTimers();
      mocks.budgets = [personal, team];
    });

    it('replaces the assignments with the view, keeping the title and the counter in English', () => {
      renderTab({ taskList: openList() });

      expect(
        screen.getByRole('heading', { name: 'Budget for each task' }),
      ).toBeTruthy();
      expect(screen.getByText('1/3 changed')).toBeTruthy();
      expect(screen.queryByRole('heading', { name: 'Assignments' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Budgets' })).toBeNull();
    });

    it('shows the Assignments view while the view is closed', () => {
      renderTab({ taskList: openList({ isOpen: false }) });

      expect(screen.getByRole('heading', { name: 'Assignments' })).toBeTruthy();
      expect(
        screen.queryByRole('heading', { name: 'Budget for each task' }),
      ).toBeNull();
    });

    it('names the Default option after the current tasks default', () => {
      renderTab({ taskList: openList({ defaultBudgetId: 'ORG/personal' }) });

      expect(
        screen
          .getByRole('combobox', { name: /Weekly Report/ })
          .getAttribute('aria-label'),
      ).toContain('Default (Personal ORG)');
    });

    it('names the Default option without a budget when none resolves', () => {
      renderTab({ taskList: openList({ defaultBudgetId: null }) });

      const label = screen
        .getByRole('combobox', { name: /Weekly Report/ })
        .getAttribute('aria-label');
      expect(label).toContain('Default');
      expect(label).not.toContain('(');
    });

    it('links every row to its task page with an absolute URL, in a new tab, encoding the id', () => {
      renderTab({ taskList: openList() });

      const link = screen.getByRole('link', {
        name: 'Open Customer Feedback in a new tab',
      });
      expect(link.getAttribute('href')).toBe(
        `${window.location.origin}/scheduled-tasks/a%2Fb%20c`,
      );
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    });

    it('keeps the router basename in the link', () => {
      renderTab({ taskList: openList(), basename: '/chat' });

      expect(
        screen
          .getByRole('link', { name: 'Open Weekly Report in a new tab' })
          .getAttribute('href'),
      ).toBe(`${window.location.origin}/chat/scheduled-tasks/t1`);
    });

    it('reports a pick, a reset and the back control', async () => {
      const taskList = openList();
      renderTab({ taskList });

      await userEvent.click(
        screen.getByRole('combobox', { name: /Weekly Report/ }),
      );
      await userEvent.click(
        await screen.findByRole('option', { name: /^Team A/ }),
      );
      expect(taskList.onTaskChange).toHaveBeenCalledExactlyOnceWith(
        't1',
        'PRJ/team-a',
      );

      await userEvent.click(
        screen.getByRole('button', { name: 'Reset to default' }),
      );
      expect(taskList.onResetToDefault).toHaveBeenCalledOnce();

      await userEvent.click(
        screen.getByRole('button', { name: 'Back to budget assignments' }),
      );
      expect(taskList.onBack).toHaveBeenCalledOnce();
    });

    it('reads 0/N changed with Reset disabled when every task is on Default', () => {
      renderTab({
        taskList: openList({
          tasks: [
            { id: 't1', name: 'Weekly Report', value: null },
            { id: 't2', name: 'Digest', value: null },
          ],
        }),
      });

      expect(screen.getByText('0/2 changed')).toBeTruthy();
      expect(
        (
          screen.getByRole('button', {
            name: 'Reset to default',
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true);
    });

    it('draws a row skeleton announced as "Loading scheduled tasks" while the list loads, then the rows', () => {
      vi.useFakeTimers();
      const loading = openList({ isLoading: true, tasks: [] });
      const loaded = openList();
      const view = (taskList: TaskListView) => (
        <MemoryRouter>
          <BudgetAssignmentsTab
            chatsValue="ORG/personal"
            isScheduledTasksEnabled
            scheduledTasksValue="ORG/personal"
            taskList={taskList}
            onChatsChange={vi.fn()}
            onScheduledTasksChange={vi.fn()}
          />
        </MemoryRouter>
      );

      expectDrawnSkeletonLifecycle({
        renderLoading: () => render(view(loading)),
        settle: ({ rerender }) => rerender(view(loaded)),
        loadingLabel: 'Loading scheduled tasks',
        querySettled: () => screen.queryAllByRole('listitem')[0] ?? null,
      });
      expect(
        screen.getByRole('heading', { name: 'Budget for each task' }),
      ).toBeTruthy();
    });

    it('draws no skeleton when the list arrives within the delay', () => {
      vi.useFakeTimers();
      const view = (taskList: TaskListView) => (
        <MemoryRouter>
          <BudgetAssignmentsTab
            chatsValue="ORG/personal"
            isScheduledTasksEnabled
            scheduledTasksValue="ORG/personal"
            taskList={taskList}
            onChatsChange={vi.fn()}
            onScheduledTasksChange={vi.fn()}
          />
        </MemoryRouter>
      );

      expectFastLoadWithoutSkeleton({
        renderLoading: () =>
          render(view(openList({ isLoading: true, tasks: [] }))),
        settle: ({ rerender }) => rerender(view(openList())),
        loadingLabel: 'Loading scheduled tasks',
        querySettled: () => screen.queryAllByRole('listitem')[0] ?? null,
      });
    });

    it('is read-only with the limited-access banner above the tasks when consent is missing', () => {
      renderTab({
        taskList: openList({
          isReadOnly: true,
          access: {
            isLimitedAccess: true,
            loginBannerState: undefined,
            liveAnnouncement: '',
            onLogIn: undefined,
          },
        }),
      });

      expect(
        screen.getByRole('region', { name: 'access banner' }).textContent,
      ).toBe('limited access');
      expect(screen.queryByRole('combobox')).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Reset to default' }),
      ).toBeNull();
      expect(
        within(screen.getAllByRole('listitem')[0]).getByText(/Default \(/),
      ).toBeTruthy();
      expect(
        within(screen.getAllByRole('listitem')[1]).getByText('Team A'),
      ).toBeTruthy();
    });

    it('is read-only with the login banner when the user must sign in', () => {
      renderTab({
        taskList: openList({
          isReadOnly: true,
          access: {
            isLimitedAccess: false,
            loginBannerState: 'shown' as never,
            liveAnnouncement: '',
            onLogIn: vi.fn(),
          },
        }),
      });

      expect(
        screen.getByRole('region', { name: 'access banner' }).textContent,
      ).toBe('login shown');
      expect(screen.queryByRole('combobox')).toBeNull();
    });

    it('announces the sign-in result through a live region that outlives the banner', () => {
      const view = (taskList: TaskListView) => (
        <MemoryRouter>
          <BudgetAssignmentsTab
            chatsValue="ORG/personal"
            isScheduledTasksEnabled
            scheduledTasksValue="ORG/personal"
            taskList={taskList}
            onChatsChange={vi.fn()}
            onScheduledTasksChange={vi.fn()}
          />
        </MemoryRouter>
      );
      const { rerender } = render(
        view(
          openList({
            isReadOnly: true,
            access: {
              isLimitedAccess: false,
              loginBannerState: 'shown' as never,
              liveAnnouncement: '',
              onLogIn: vi.fn(),
            },
          }),
        ),
      );
      /* The tab's own region is rendered before the list, whose rows keep their own regions. */
      const [region] = screen.getAllByRole('status');
      expect(region.textContent).toBe('');

      rerender(
        view(
          openList({
            isReadOnly: false,
            access: {
              isLimitedAccess: false,
              loginBannerState: undefined,
              liveAnnouncement: 'Signed in',
              onLogIn: undefined,
            },
          }),
        ),
      );

      expect(
        screen.queryByRole('region', { name: 'access banner' }),
      ).toBeNull();
      expect(screen.getAllByRole('status')[0]).toBe(region);
      expect(region.textContent).toBe('Signed in');
    });

    it('shows no banner while the view is editable', () => {
      renderTab({ taskList: openList() });

      expect(
        screen.queryByRole('region', { name: 'access banner' }),
      ).toBeNull();
      expect(
        screen.getByRole('combobox', { name: /Weekly Report/ }),
      ).toBeTruthy();
    });

    it('shows the load error with a Retry that asks again', async () => {
      const taskList = openList({ hasError: true, tasks: [] });
      renderTab({ taskList });

      expect(
        screen
          .getAllByRole('status')
          .some(
            (region) =>
              region.textContent === 'Could not load scheduled tasks.',
          ),
      ).toBe(true);
      expect(
        screen.getAllByText('Could not load scheduled tasks.'),
      ).toHaveLength(2);
      await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(taskList.onRetry).toHaveBeenCalledOnce();
    });

    it('shows the empty text when no task is left', () => {
      renderTab({ taskList: openList({ tasks: [] }) });

      expect(
        screen
          .getAllByRole('status')
          .some(
            (region) => region.textContent === 'No scheduled tasks to assign.',
          ),
      ).toBe(true);
      expect(screen.getAllByText('No scheduled tasks to assign.')).toHaveLength(
        2,
      );
    });
  });

  describe('one budget', () => {
    it('shows both rows as read-only text with no selector, link or request-driven state', () => {
      mocks.budgets = [personal];
      renderTab({
        chatsValue: null,
        scheduledTasksValue: null,
      });

      expect(screen.queryByRole('combobox')).toBeNull();
      expect(within(getRow('Chats')).getByText('Personal')).toBeTruthy();
      expect(within(getRow('Chats')).getByText('ORG')).toBeTruthy();
      expect(
        within(getRow('Scheduled tasks')).getByText('Personal'),
      ).toBeTruthy();
      expect(
        screen.queryByRole('button', { name: 'Change for each task' }),
      ).toBeNull();
    });

    it('omits the Scheduled tasks row while the feature is off', () => {
      mocks.budgets = [personal];
      renderTab({ isScheduledTasksEnabled: false });

      expect(
        screen.queryByRole('group', { name: 'Scheduled tasks' }),
      ).toBeNull();
    });
  });
});
