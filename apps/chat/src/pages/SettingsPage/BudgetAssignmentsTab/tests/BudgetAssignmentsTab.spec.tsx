import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
import type { ScheduledTasksBudgetAssignment } from '../../../../hooks/budgets/useScheduledTasksBudgetAssignment';
import { ScheduledTasksRowAccess } from '../../../../types/budget-assignments';
import BudgetAssignmentsTab from '../BudgetAssignmentsTab';

const mocks = vi.hoisted(() => ({
  budgets: [] as UserBudgetDto[],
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
  useUserBudgetsContext: () => ({ budgets: mocks.budgets }),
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

const buildTasks = (
  overrides: Partial<ScheduledTasksBudgetAssignment> = {},
): ScheduledTasksBudgetAssignment => ({
  access: ScheduledTasksRowAccess.Editable,
  summary: undefined,
  taskCount: 0,
  isLimitedAccess: false,
  loginBannerState: undefined,
  liveAnnouncement: '',
  onLogIn: undefined,
  saveBudgets: vi.fn(),
  ...overrides,
});

interface RenderOptions {
  chatsValue?: string | null;
  isChatsChanged?: boolean;
  isScheduledTasksEnabled?: boolean;
  scheduledTasks?: ScheduledTasksBudgetAssignment;
  scheduledTasksValue?: string | null;
}

const renderTab = ({
  chatsValue = 'ORG/personal',
  isChatsChanged = false,
  isScheduledTasksEnabled = true,
  scheduledTasks = buildTasks(),
  scheduledTasksValue = 'ORG/personal',
}: RenderOptions = {}) => {
  const handlers = {
    onChatsChange: vi.fn(),
    onScheduledTasksChange: vi.fn(),
    onOpenTaskList: vi.fn(),
  };
  const view = render(
    <BudgetAssignmentsTab
      chatsValue={chatsValue}
      isChatsChanged={isChatsChanged}
      isScheduledTasksEnabled={isScheduledTasksEnabled}
      scheduledTasks={scheduledTasks}
      scheduledTasksValue={scheduledTasksValue}
      {...handlers}
    />,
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
    mocks.deployments = [];
  });

  afterEach(() => {
    vi.useRealTimers();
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
        await screen.findByRole('option', { name: /Team A/ }),
      );
      expect(onChatsChange).toHaveBeenCalledExactlyOnceWith('PRJ/team-a');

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

    it('shows "Select budget" while Chats has no pick', () => {
      renderTab({ chatsValue: null });

      expect(
        (within(getRow('Chats')).getByRole('combobox') as HTMLInputElement)
          .placeholder,
      ).toBe('Select budget');
    });

    it('shows only the Chats row, and no banner, while the Scheduled Tasks feature is off', () => {
      renderTab({ isScheduledTasksEnabled: false });

      expect(screen.getByRole('group', { name: 'Chats' })).toBeTruthy();
      expect(
        screen.queryByRole('group', { name: 'Scheduled tasks' }),
      ).toBeNull();
    });
  });

  describe('Scheduled tasks row by access state', () => {
    beforeEach(() => {
      vi.useRealTimers();
      mocks.budgets = [personal, team];
    });

    it('is editable with the link when there are tasks', async () => {
      const { onOpenTaskList } = renderTab({
        scheduledTasks: buildTasks({ taskCount: 6 }),
      });

      const row = getRow('Scheduled tasks');
      expect(within(row).getByRole('combobox')).toBeTruthy();
      await userEvent.click(
        within(row).getByRole('button', { name: 'Change for each task' }),
      );
      expect(onOpenTaskList).toHaveBeenCalledOnce();
    });

    it('is editable without the link when there are no tasks', () => {
      renderTab({ scheduledTasks: buildTasks({ taskCount: 0 }) });

      const row = getRow('Scheduled tasks');
      expect(within(row).getByRole('combobox')).toBeTruthy();
      expect(
        within(row).queryByRole('button', { name: 'Change for each task' }),
      ).toBeNull();
    });

    it('is absent, with no banner, when consent is missing and there are no tasks', () => {
      renderTab({
        scheduledTasks: buildTasks({
          access: ScheduledTasksRowAccess.Hidden,
          isLimitedAccess: true,
        }),
      });

      expect(
        screen.queryByRole('group', { name: 'Scheduled tasks' }),
      ).toBeNull();
      expect(
        screen.queryByRole('region', { name: 'access banner' }),
      ).toBeNull();
      expect(screen.getByRole('group', { name: 'Chats' })).toBeTruthy();
    });

    it('is read-only with the limited-access banner and no link when consent is missing and there are tasks', () => {
      renderTab({
        scheduledTasks: buildTasks({
          access: ScheduledTasksRowAccess.ReadOnlyLimitedAccess,
          isLimitedAccess: true,
          taskCount: 3,
        }),
      });

      const row = getRow('Scheduled tasks');
      expect(within(row).queryByRole('combobox')).toBeNull();
      expect(within(row).getByText('Personal')).toBeTruthy();
      expect(within(row).queryByRole('button')).toBeNull();
      expect(
        screen.getByRole('region', { name: 'access banner' }).textContent,
      ).toBe('limited access');
    });

    it('is read-only with the login banner and no link when the user must sign in and has tasks', () => {
      renderTab({
        scheduledTasks: buildTasks({
          access: ScheduledTasksRowAccess.ReadOnlyLogin,
          loginBannerState: 'shown' as never,
          taskCount: 3,
        }),
      });

      const row = getRow('Scheduled tasks');
      expect(within(row).queryByRole('combobox')).toBeNull();
      expect(within(row).queryByRole('button')).toBeNull();
      expect(
        screen.getByRole('region', { name: 'access banner' }).textContent,
      ).toBe('login shown');
    });

    it('is editable with no banner when the user must sign in but has no tasks', () => {
      renderTab({ scheduledTasks: buildTasks({ taskCount: 0 }) });

      expect(
        within(getRow('Scheduled tasks')).getByRole('combobox'),
      ).toBeTruthy();
      expect(
        screen.queryByRole('region', { name: 'access banner' }),
      ).toBeNull();
    });

    it('shows the follower caption while the row is read-only and Chats is being changed', () => {
      renderTab({
        isChatsChanged: true,
        scheduledTasks: buildTasks({
          access: ScheduledTasksRowAccess.ReadOnlyLogin,
          taskCount: 3,
        }),
      });

      expect(
        within(getRow('Scheduled tasks')).getByText(
          'Tasks on Default switch to the new budget when scheduled tasks are available again.',
        ),
      ).toBeTruthy();
    });

    it('shows no follower caption while Chats is unchanged or the row is editable', () => {
      const { rerender } = renderTab({
        isChatsChanged: false,
        scheduledTasks: buildTasks({
          access: ScheduledTasksRowAccess.ReadOnlyLogin,
          taskCount: 3,
        }),
      });
      expect(screen.queryByText(/switch to the new budget/)).toBeNull();

      rerender(
        <BudgetAssignmentsTab
          chatsValue="ORG/personal"
          isChatsChanged
          isScheduledTasksEnabled
          scheduledTasks={buildTasks({ taskCount: 3 })}
          scheduledTasksValue="ORG/personal"
          onChatsChange={vi.fn()}
          onScheduledTasksChange={vi.fn()}
        />,
      );
      expect(screen.queryByText(/switch to the new budget/)).toBeNull();
    });

    it('shows the stored-or-Chats value as text with the load-error caption and no link when the summary failed', () => {
      renderTab({
        scheduledTasks: buildTasks({
          access: ScheduledTasksRowAccess.ReadOnlyLoadError,
        }),
        scheduledTasksValue: 'PRJ/team-a',
      });

      const row = getRow('Scheduled tasks');
      expect(within(row).queryByRole('combobox')).toBeNull();
      expect(within(row).getByText('Team A')).toBeTruthy();
      expect(
        within(row).getByText('Could not load scheduled tasks.'),
      ).toBeTruthy();
      expect(within(row).queryByRole('button')).toBeNull();
    });
  });

  describe('Scheduled tasks row loading', () => {
    beforeEach(() => {
      mocks.budgets = [personal, team];
    });

    const settledTasks = buildTasks({ taskCount: 2 });
    const queryTasksSelector = () =>
      screen.queryByRole('combobox', { name: /Scheduled tasks/ });
    const renderTabWith = (scheduledTasks: ScheduledTasksBudgetAssignment) => (
      <BudgetAssignmentsTab
        chatsValue="ORG/personal"
        isChatsChanged={false}
        isScheduledTasksEnabled
        scheduledTasks={scheduledTasks}
        scheduledTasksValue="ORG/personal"
        onChatsChange={vi.fn()}
        onScheduledTasksChange={vi.fn()}
      />
    );

    it('draws a skeleton announced as "Loading scheduled tasks budget" in the value slot and then the row', () => {
      vi.useFakeTimers();

      expectDrawnSkeletonLifecycle({
        renderLoading: () =>
          render(
            renderTabWith(
              buildTasks({ access: ScheduledTasksRowAccess.Loading }),
            ),
          ),
        settle: ({ rerender }) => rerender(renderTabWith(settledTasks)),
        loadingLabel: 'Loading scheduled tasks budget',
        querySettled: queryTasksSelector,
      });
      expect(
        screen.getByRole('button', { name: 'Change for each task' }),
      ).toBeTruthy();
    });

    it('keeps the cards and the Chats row real while loading', () => {
      vi.useFakeTimers();
      render(
        renderTabWith(buildTasks({ access: ScheduledTasksRowAccess.Loading })),
      );

      expect(screen.getByRole('heading', { name: 'Budgets' })).toBeTruthy();
      expect(within(getRow('Chats')).getByRole('combobox')).toBeTruthy();
      expect(
        screen.queryByRole('region', { name: 'access banner' }),
      ).toBeNull();
    });

    it('draws no skeleton when the answer arrives within the delay', () => {
      vi.useFakeTimers();

      expectFastLoadWithoutSkeleton({
        renderLoading: () =>
          render(
            renderTabWith(
              buildTasks({ access: ScheduledTasksRowAccess.Loading }),
            ),
          ),
        settle: ({ rerender }) => rerender(renderTabWith(settledTasks)),
        loadingLabel: 'Loading scheduled tasks budget',
        querySettled: queryTasksSelector,
      });
    });
  });

  describe('one budget', () => {
    it('shows both rows as read-only text with no selector, link or request-driven state', () => {
      mocks.budgets = [personal];
      renderTab({
        chatsValue: null,
        scheduledTasks: buildTasks({ taskCount: 4 }),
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
