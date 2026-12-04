import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDeploymentsContextValue } from '../../../../context/tests/deployments-context-mock';
import PackageTab from '../PackageTab';

process.env.TZ = 'UTC';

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

const renderTab = (value: string | null = null, onChange = vi.fn()) =>
  render(<PackageTab value={value} onChange={onChange} />);

describe('PackageTab', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-26T00:00:00Z'));
    mocks.budgets = [personal];
    mocks.deployments = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('is a radio group named Packages with one radio per package in Core order', () => {
    mocks.budgets = [personal, unlimited];
    renderTab();

    const group = screen.getByRole('radiogroup', { name: 'Packages' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((radio) => radio.getAttribute('value'))).toEqual([
      'ORG/personal',
      'ORG/t-17',
    ]);
  });

  it('shows the month figures, status, reset and projection of a finite package', () => {
    renderTab();

    expect(screen.getByRole('radio', { name: 'Personal' })).toBeTruthy();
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

  it('names a package without a display name by its budget id', () => {
    mocks.budgets = [unlimited];
    renderTab();

    expect(screen.getByRole('radio', { name: 'ORG/t-17' })).toBeTruthy();
    expect(screen.getByText('CO-17')).toBeTruthy();
  });

  it('shows only the spend for an unlimited month', () => {
    mocks.budgets = [unlimited];
    renderTab();

    expect(screen.getByText('$12')).toBeTruthy();
    expect(screen.getByText('spent this month')).toBeTruthy();
    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByText(/On pace/)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it('draws a per-model package from its worst slice and lists every model in the tooltip', async () => {
    mocks.budgets = [perModel];
    mocks.deployments = [{ id: 'gpt-4o', displayName: 'GPT-4o' }];
    renderTab();

    expect(screen.getByText('$290')).toBeTruthy();
    expect(screen.getByText('97%')).toBeTruthy();
    expect(screen.getByText('Resets Dec 1 · Per model')).toBeTruthy();

    screen.getByRole('button', { name: 'Limits per model' }).focus();

    expect(await screen.findByText('GPT-4o: $61 of $300')).toBeTruthy();
    expect(screen.getByText('claude: $290 of $300')).toBeTruthy();
  });

  it('words an unlimited model slice without a total', async () => {
    mocks.budgets = [
      {
        ...perModel,
        slices: [
          perModel.slices![0],
          {
            slice: 'claude',
            windows: {
              month: {
                used: 5,
                total: 9223372036854776000,
                resetsAt: '2026-12-01T00:00:00Z',
              },
            },
          },
        ],
      } as UserBudgetDto,
    ];
    renderTab();

    screen.getByRole('button', { name: 'Limits per model' }).focus();

    expect(await screen.findByText('claude: $5 spent')).toBeTruthy();
    expect(screen.getByText('gpt-4o: $61 of $300')).toBeTruthy();
  });

  it('shows "No spend yet" and no bar or info button for a per-model package with no slices', () => {
    mocks.budgets = [noSpend];
    renderTab();

    expect(screen.getByText('No spend yet')).toBeTruthy();
    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('omits the projection during the first day of the window', () => {
    vi.setSystemTime(new Date('2026-11-01T10:00:00Z'));
    renderTab();

    expect(screen.queryByText(/On pace/)).toBeNull();
  });

  it('checks the drafted package and reports a pick', () => {
    mocks.budgets = [personal, unlimited];
    const onChange = vi.fn();
    renderTab('ORG/personal', onChange);

    expect(
      (screen.getByRole('radio', { name: 'Personal' }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: 'ORG/t-17' }));

    expect(onChange).toHaveBeenCalledWith('ORG/t-17');
  });

  it('checks no package while nothing is picked', () => {
    mocks.budgets = [personal, unlimited];
    renderTab(null);

    expect(
      screen
        .getAllByRole('radio')
        .some((radio) => (radio as HTMLInputElement).checked),
    ).toBe(false);
  });
});
