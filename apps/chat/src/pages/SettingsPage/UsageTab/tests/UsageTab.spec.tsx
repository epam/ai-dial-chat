import {
  DeploymentItemDtoTypeEnum,
  type UserBudgetDto,
} from '@epam/ai-dial-chat-api-client';
import { SpendingLimitsMode } from '@epam/ai-dial-chat-hooks/usage-limits';
import { useUsageData } from '@epam/ai-dial-chat-hooks/utils';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import type {
  ModelLimitPeriodStatuses,
  ModelLimitRow,
  ModelLimitsLabels,
  UsageLimitCardGroupProps,
} from '@epam/ai-dial-usage-dashboard';
import {
  act,
  isInaccessible,
  render,
  screen,
  within,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advancePastSkeletonMinDuration,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
  queryBusyRegion,
} from '../../../../../../../tools/testing/skeleton.mjs';
import { UsageI18nKeys } from '../../../../constants/translation-keys';
import {
  useAppConfig,
  useFeatureFlag,
} from '../../../../context/AppConfigContext';
import { useDeployments } from '../../../../context/DeploymentsContext';
import { useNotification } from '../../../../context/NotificationContext';
import { createDeploymentsContextValue } from '../../../../context/tests/deployments-context-mock';
import { createNotificationContextValue } from '../../../../context/tests/notification-context-mock';
import { useUserBudgetsContext } from '../../../../context/UserBudgetsContext';
import UsageTab from '../UsageTab';

/* Components here render without AppConfigProvider; resolve icons without a themes base URL. */
vi.mock('../../../../hooks/catalog/useResolveCatalogIconUrl', async () => {
  const { resolveCatalogIconUrl } = await import('../../../../utils/icon-path');
  return { useResolveCatalogIconUrl: () => resolveCatalogIconUrl };
});

const { modelLimitsSectionSpy, cardGroupSpy, cardGroupRendering } = vi.hoisted(
  () => ({
    modelLimitsSectionSpy: vi.fn(),
    cardGroupSpy: vi.fn(),
    /* Set by a test that needs the real card group and its skeleton timing. */
    cardGroupRendering: { isReal: false },
  }),
);

/*
 * Overrides the global test-setup mock, which returns the bare key. Reset
 * labels are only distinguishable once `{{dateTime}}` is interpolated, and
 * every other key in this file still resolves to its own name.
 */
vi.mock('react-i18next', () => {
  /* Stable, as the real `t` is, so an effect keyed on `t` does not re-run on every render. */
  const t = (key: string, params?: Record<string, unknown>) => {
    if (params?.dateTime != null) return `${key}|${params.dateTime}`;
    if (params?.models != null) return `${key}|${params.models}`;
    return key;
  };
  const i18n = { language: 'en', changeLanguage: vi.fn() };
  return { useTranslation: () => ({ t, i18n }) };
});

vi.mock(
  '../../../../context/AppConfigContext',
  async () => import('../../../../context/tests/app-config-context-mock'),
);

vi.mock('../../../../context/DeploymentsContext', () => ({
  useDeployments: vi.fn(),
}));

vi.mock('../../../../context/NotificationContext', () => ({
  useNotification: vi.fn(),
}));

vi.mock('../../../../context/UserBudgetsContext', () => ({
  useUserBudgetsContext: vi.fn(),
}));

vi.mock('@epam/ai-dial-chat-hooks/utils', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-chat-hooks/utils')>();
  return {
    ...actual,
    useUsageData: vi.fn(),
  };
});

vi.mock('@epam/ai-dial-usage-dashboard', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@epam/ai-dial-usage-dashboard')>();
  return {
    ...actual,
    UsageLimitCardGroup: (props: UsageLimitCardGroupProps) => {
      const { cards, labels, isLoading } = props;
      cardGroupSpy({ cards, labels, isLoading });
      if (cardGroupRendering.isReal) {
        return <actual.UsageLimitCardGroup {...props} />;
      }
      return (
        <div>
          {cards.map((card) => (
            <span key={card.title}>
              {card.title}
              {card.resetLabel != null && <em>{card.resetLabel}</em>}
            </span>
          ))}
        </div>
      );
    },
    ModelLimitsSection: ({
      rows,
      labels,
      periodStatuses,
      isLoading,
    }: {
      rows: ModelLimitRow[];
      labels: ModelLimitsLabels;
      periodStatuses: ModelLimitPeriodStatuses;
      isLoading?: boolean;
    }) => {
      modelLimitsSectionSpy({ rows, labels, periodStatuses, isLoading });
      if (isLoading) return null;
      return (
        <div>
          {rows.length === 0 ? (
            <span>{labels.emptyStateLabel}</span>
          ) : (
            rows.map((row) => <span key={row.id}>{row.name}</span>)
          )}
        </div>
      );
    },
  };
});

const mockUseFeatureFlag = vi.mocked(useFeatureFlag);
const mockUseAppConfig = vi.mocked(useAppConfig);
const mockUseDeployments = vi.mocked(useDeployments);
const mockUseNotification = vi.mocked(useNotification);
const mockUseUserBudgetsContext = vi.mocked(useUserBudgetsContext);
const reloadBudgets = vi.fn();
const mockUseUsageData = vi.mocked(useUsageData);
const showNotification = vi.fn();

const usableStats = { used: 1, total: 10 };

type BudgetsContextValue = ReturnType<typeof useUserBudgetsContext>;

/* A settled provider holding no budgets: what a page sees once the first read succeeded. */
const budgetsContextValue = (
  overrides: Partial<BudgetsContextValue> = {},
): BudgetsContextValue => ({
  budgets: [],
  defaultBudget: null,
  selectedBudget: null,
  tasksDefaultBudget: null,
  isAssignmentsPending: false,
  budgetMandatory: false,
  costObject: undefined,
  hasLoaded: true,
  loadError: undefined,
  reload: reloadBudgets,
  notifyGenerationCompleted: vi.fn(),
  ...overrides,
});

describe('UsageTab', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cardGroupRendering.isReal = false;
    mockUseFeatureFlag.mockReturnValue(true);
    mockUseAppConfig.mockReturnValue({
      config: { spendingLimitsMode: SpendingLimitsMode.Off },
    } as unknown as ReturnType<typeof useAppConfig>);
    mockUseDeployments.mockReturnValue(createDeploymentsContextValue());
    mockUseNotification.mockReturnValue(
      createNotificationContextValue(showNotification),
    );
    mockUseUserBudgetsContext.mockReturnValue(budgetsContextValue());
  });

  const lastCardGroupProps = () =>
    cardGroupSpy.mock.lastCall?.[0] as {
      cards: unknown[];
      labels: { loadingLabel?: string };
      isLoading?: boolean;
    };
  const lastModelLimitsProps = () =>
    modelLimitsSectionSpy.mock.lastCall?.[0] as {
      labels: ModelLimitsLabels;
      isLoading?: boolean;
    };

  it('passes each section its loading state, with no spinner, while usage is loading', () => {
    mockUseUsageData.mockReturnValue({
      usage: undefined,
      isLoading: true,
      usageError: undefined,
    });

    render(<UsageTab />);

    expect(
      screen.getByRole('heading', { level: 1, name: UsageI18nKeys.PageTitle }),
    ).toBeTruthy();
    expect(screen.getByText(UsageI18nKeys.PageDescription)).toBeTruthy();
    expect(lastCardGroupProps()).toMatchObject({
      cards: [],
      isLoading: true,
      labels: { loadingLabel: UsageI18nKeys.LoadingCostLimits },
    });
    expect(lastModelLimitsProps()).toMatchObject({
      isLoading: true,
      labels: { loadingLabel: UsageI18nKeys.LoadingModelLimits },
    });
    expect(screen.queryByRole('img', { name: /loading/i })).toBeNull();
    expect(screen.queryByText(UsageI18nKeys.TodayTitle)).toBeNull();
  });

  it('shows the cards but keeps the model table loading while deployments load', () => {
    mockUseDeployments.mockReturnValue(
      createDeploymentsContextValue({ isLoading: true }),
    );
    mockUseUsageData.mockReturnValue({
      usage: {
        deployments: {},
        dayCostStats: usableStats,
      },
      isLoading: false,
      usageError: undefined,
    });

    render(<UsageTab />);

    expect(lastCardGroupProps().isLoading).toBe(false);
    expect(screen.getByText(UsageI18nKeys.TodayTitle)).toBeTruthy();
    expect(lastModelLimitsProps().isLoading).toBe(true);
    expect(screen.queryByText(UsageI18nKeys.ModelLimitsEmptyState)).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('renders the page header and all three cards once all stats resolve', () => {
    mockUseUsageData.mockReturnValue({
      usage: {
        deployments: {},
        dayCostStats: usableStats,
        weekCostStats: usableStats,
        monthCostStats: usableStats,
      },
      isLoading: false,
      usageError: undefined,
    });

    render(<UsageTab />);

    expect(
      screen.getByRole('heading', { name: UsageI18nKeys.PageTitle }),
    ).toBeTruthy();
    expect(screen.getByText(UsageI18nKeys.TodayTitle)).toBeTruthy();
    expect(screen.getByText(UsageI18nKeys.ThisWeekTitle)).toBeTruthy();
    expect(screen.getByText(UsageI18nKeys.ThisMonthTitle)).toBeTruthy();
    expect(showNotification).not.toHaveBeenCalled();
  });

  it('renders only the available cards when other stats are missing', () => {
    mockUseUsageData.mockReturnValue({
      usage: { deployments: {}, dayCostStats: usableStats },
      isLoading: false,
      usageError: undefined,
    });

    render(<UsageTab />);

    expect(screen.getByText(UsageI18nKeys.TodayTitle)).toBeTruthy();
    expect(screen.queryByText(UsageI18nKeys.ThisWeekTitle)).toBeNull();
    expect(screen.queryByText(UsageI18nKeys.ThisMonthTitle)).toBeNull();
  });

  it('shows an error notification and no cards when the fetch fails', () => {
    mockUseUsageData.mockReturnValue({
      usage: undefined,
      isLoading: false,
      usageError: new Error('usage down'),
    });

    render(<UsageTab />);

    expect(screen.queryByText(UsageI18nKeys.TodayTitle)).toBeNull();
    expect(showNotification).toHaveBeenCalledOnce();
    expect(showNotification).toHaveBeenCalledWith(
      expect.objectContaining({ variant: NotificationVariant.Error }),
    );
    const [[{ message }]] = showNotification.mock.calls;
    expect(message).not.toContain('usage down');
  });

  it('does not repeat the notification on a re-render with the same error', () => {
    mockUseUsageData.mockReturnValue({
      usage: undefined,
      isLoading: false,
      usageError: new Error('usage down'),
    });

    const { rerender } = render(<UsageTab />);
    rerender(<UsageTab />);

    expect(showNotification).toHaveBeenCalledOnce();
  });

  describe('status announcements', () => {
    it('keeps the page status region empty while the sections announce their own loading', () => {
      mockUseUsageData.mockReturnValue({
        usage: undefined,
        isLoading: true,
        usageError: undefined,
      });

      render(<UsageTab />);

      const [status] = screen.getAllByRole('status');
      expect(screen.getAllByRole('status')).toHaveLength(1);
      expect(status.getAttribute('aria-live')).toBe('polite');
      expect(status.textContent).toBe('');
    });

    it('announces completion in the same region once loading ends', () => {
      type UsageDataResult = ReturnType<typeof useUsageData>;

      /* State-backed so the memoized tab re-renders when the result changes. */
      let setUsageData: (next: UsageDataResult) => void = () => undefined;
      mockUseUsageData.mockImplementation(() => {
        const [result, setResult] = useState<UsageDataResult>({
          usage: undefined,
          isLoading: true,
          usageError: undefined,
        });
        setUsageData = setResult;
        return result;
      });

      render(<UsageTab />);
      const status = screen.getByRole('status');
      expect(status.textContent).toBe('');

      mockUseDeployments.mockReturnValue(
        createDeploymentsContextValue({
          items: [
            {
              id: 'gpt-4o',
              displayName: 'GPT-4o',
              type: DeploymentItemDtoTypeEnum.Model,
            },
          ],
        }),
      );
      act(() => {
        setUsageData({
          usage: {
            deployments: { 'gpt-4o': { dayTokenStats: usableStats } },
            dayCostStats: usableStats,
          },
          isLoading: false,
          usageError: undefined,
        });
      });

      expect(screen.getByRole('status')).toBe(status);
      expect(status.textContent).toBe(UsageI18nKeys.Loaded);
    });

    it('announces the empty state alongside completion when there are no model rows', () => {
      mockUseUsageData.mockReturnValue({
        usage: { deployments: {} },
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      expect(screen.getByRole('status').textContent).toBe(
        `${UsageI18nKeys.Loaded} ${UsageI18nKeys.ModelLimitsEmptyState}`,
      );
    });

    it('leaves the region empty on failure, so the error notification is the only announcement', () => {
      mockUseUsageData.mockReturnValue({
        usage: undefined,
        isLoading: false,
        usageError: new Error('usage down'),
      });

      render(<UsageTab />);

      expect(screen.getByRole('status').textContent).toBe('');
      expect(showNotification).toHaveBeenCalledOnce();
    });
  });

  describe('Model limits section', () => {
    it('renders one row per accessible model below the aggregate cards', () => {
      mockUseDeployments.mockReturnValue(
        createDeploymentsContextValue({
          items: [
            {
              id: 'gpt-4o',
              displayName: 'GPT-4o',
              type: DeploymentItemDtoTypeEnum.Model,
            },
            {
              id: 'claude-3',
              displayName: 'Claude 3',
              type: DeploymentItemDtoTypeEnum.Model,
            },
          ],
        }),
      );
      mockUseUsageData.mockReturnValue({
        usage: {
          deployments: {
            'gpt-4o': { dayTokenStats: usableStats },
            'claude-3': { dayTokenStats: usableStats },
          },
        },
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      expect(screen.getByText('GPT-4o')).toBeTruthy();
      expect(screen.getByText('Claude 3')).toBeTruthy();

      const { rows, labels, periodStatuses } = modelLimitsSectionSpy.mock
        .lastCall?.[0] as {
        rows: ModelLimitRow[];
        labels: ModelLimitsLabels;
        periodStatuses: ModelLimitPeriodStatuses;
      };
      expect(rows[0].day.tokens.usedLabel).toBe('1');
      expect(rows[0].week.tokens.kind).toBe('unavailable');
      expect(rows[0].month.tokens.kind).toBe('unavailable');
      expect(labels).toEqual(
        expect.objectContaining({
          dayColumnLabel: UsageI18nKeys.TodayPeriodDescription,
          weekColumnLabel: UsageI18nKeys.ThisWeekPeriodDescription,
          monthColumnLabel: UsageI18nKeys.ThisMonthPeriodDescription,
          tokensLabel: UsageI18nKeys.TokensColumnLabel,
          costLabel: UsageI18nKeys.CostColumnLabel,
        }),
      );
      expect(periodStatuses).toEqual({
        day: { status: 'unavailable', tooltipLabel: undefined },
        week: { status: 'unavailable', tooltipLabel: undefined },
        month: { status: 'unavailable', tooltipLabel: undefined },
      });
      expect(modelLimitsSectionSpy.mock.lastCall?.[0]).not.toHaveProperty(
        'period',
      );
      expect(modelLimitsSectionSpy.mock.lastCall?.[0]).not.toHaveProperty(
        'onPeriodChange',
      );
    });

    it('renders an agent row beside model rows with its caption and cost note', () => {
      mockUseDeployments.mockReturnValue(
        createDeploymentsContextValue({
          items: [
            {
              id: 'gpt-4o',
              displayName: 'GPT-4o',
              type: DeploymentItemDtoTypeEnum.Model,
            },
            {
              id: 'llm-router',
              displayName: 'LLM Router',
              type: DeploymentItemDtoTypeEnum.Application,
            },
          ],
        }),
      );
      mockUseUsageData.mockReturnValue({
        usage: {
          deployments: {
            'gpt-4o': { dayTokenStats: usableStats },
            'llm-router': {
              dayTokenStats: { used: 0, total: 10_000_000 },
              dayCostStats: { used: 1.5, total: 2 ** 63 },
            },
          },
        },
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      expect(screen.getByText('GPT-4o')).toBeTruthy();
      expect(screen.getByText('LLM Router')).toBeTruthy();

      const { rows } = modelLimitsSectionSpy.mock.lastCall?.[0] as {
        rows: ModelLimitRow[];
      };
      const [modelRow, agentRow] = rows;
      expect(modelRow).not.toHaveProperty('typeLabel');
      expect(agentRow.typeLabel).toBe(UsageI18nKeys.ApplicationTypeLabel);
      expect(agentRow.day.tokens.kind).toBe('unavailable');
      expect(agentRow.day.cost.supportingLabel).toBe(
        UsageI18nKeys.IncludesCalledModelsLabel,
      );
    });

    it('keeps the usage fetcher identity stable across re-renders', () => {
      mockUseUsageData.mockReturnValue({
        usage: { deployments: {} },
        isLoading: false,
        usageError: undefined,
      });

      const { rerender } = render(<UsageTab />);
      rerender(<UsageTab />);

      const fetchers = new Set(
        mockUseUsageData.mock.calls.map(([fetch]) => fetch),
      );
      expect(fetchers.size).toBe(1);
    });

    it('passes overall Cost statuses from the aggregate-card budgets', () => {
      mockUseUsageData.mockReturnValue({
        usage: {
          deployments: {},
          dayCostStats: { used: 10, total: 10 },
          weekCostStats: { used: 8, total: 10 },
          monthCostStats: { used: 1, total: 10 },
        },
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      const { periodStatuses } = modelLimitsSectionSpy.mock.lastCall?.[0] as {
        periodStatuses: ModelLimitPeriodStatuses;
      };
      expect(periodStatuses.day.status).toBe('limit-reached');
      expect(periodStatuses.week.status).toBe('running-low');
      expect(periodStatuses.month.status).toBe('within-limits');
    });

    it('shows an empty state instead of an empty table when `usage.deployments` is empty', () => {
      mockUseUsageData.mockReturnValue({
        usage: { deployments: {} },
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      expect(
        screen.getByText(UsageI18nKeys.ModelLimitsEmptyState),
      ).toBeTruthy();
    });

    it('shows the same empty state when every deployment has no usage in displayed periods', () => {
      mockUseDeployments.mockReturnValue(
        createDeploymentsContextValue({
          items: [
            {
              id: 'gpt-4o',
              displayName: 'GPT-4o',
              type: DeploymentItemDtoTypeEnum.Model,
            },
          ],
        }),
      );
      mockUseUsageData.mockReturnValue({
        usage: {
          deployments: {
            'gpt-4o': { dayTokenStats: { used: 0, total: 10 } },
          },
        },
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      expect(screen.queryByText('GPT-4o')).toBeNull();
      expect(
        screen.getByText(UsageI18nKeys.ModelLimitsEmptyState),
      ).toBeTruthy();
    });

    it('shows an empty state, not a stale table, when the usage fetch failed', () => {
      mockUseUsageData.mockReturnValue({
        usage: undefined,
        isLoading: false,
        usageError: new Error('usage down'),
      });

      render(<UsageTab />);

      expect(
        screen.getByText(UsageI18nKeys.ModelLimitsEmptyState),
      ).toBeTruthy();
      // Still exactly one notification — the model-limits section does not add its own.
      expect(showNotification).toHaveBeenCalledOnce();
    });
  });

  describe('boundary re-fetch', () => {
    /* Reset boundaries as captured from a real GET /api/v1/user/usage payload. */
    const DAY_RESETS_AT = '2026-09-16T00:00:00Z';
    const MONTH_RESETS_AT = '2026-10-01T00:00:00Z';
    /* A moment shortly before the day boundary above. */
    const NOW = Date.parse('2026-09-15T21:00:00Z');

    const usageWithReset = (resetsAt: string, used = 1) => ({
      deployments: {},
      dayCostStats: { used, total: 10, resetsAt },
    });

    /* Every distinct refreshToken the hook was handed, in order. */
    const refreshTokens = () => [
      ...new Set(mockUseUsageData.mock.calls.map((call) => call[2])),
    ];

    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: false });
      vi.setSystemTime(NOW);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('re-fetches exactly once when the boundary elapses', () => {
      mockUseUsageData.mockReturnValue({
        usage: usageWithReset(DAY_RESETS_AT),
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      expect(refreshTokens()).toEqual([0]);

      act(() => {
        vi.advanceTimersByTime(Date.parse(DAY_RESETS_AT) - NOW + 10_000);
      });

      expect(refreshTokens()).toEqual([0, 1]);
    });

    it('does not fire immediately for a boundary beyond the setTimeout ceiling', () => {
      /*
       * `setTimeout`'s ceiling is ~24.8 days, so the clamp is only reachable
       * from near the start of a long month — 1 Sep to 1 Oct is 30 days.
       */
      const monthStart = Date.parse('2026-09-01T00:00:00Z');
      vi.setSystemTime(monthStart);
      expect(Date.parse(MONTH_RESETS_AT) - monthStart).toBeGreaterThan(
        2 ** 31 - 1,
      );

      mockUseUsageData.mockReturnValue({
        usage: {
          deployments: {},
          monthCostStats: { used: 1, total: 10, resetsAt: MONTH_RESETS_AT },
        },
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      act(() => {
        vi.advanceTimersByTime(2 ** 31 - 1);
      });

      /* The clamped wake re-arms rather than re-fetching. */
      expect(refreshTokens()).toEqual([0]);

      act(() => {
        vi.advanceTimersByTime(
          Date.parse(MONTH_RESETS_AT) - monthStart - (2 ** 31 - 1) + 10_000,
        );
      });

      expect(refreshTokens()).toEqual([0, 1]);
    });

    it('re-fetches on visibilitychange after a missed boundary', () => {
      mockUseUsageData.mockReturnValue({
        usage: usageWithReset(DAY_RESETS_AT),
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);
      expect(refreshTokens()).toEqual([0]);

      /* Jump past the boundary without letting the timer run, as a suspended device would. */
      vi.setSystemTime(Date.parse(DAY_RESETS_AT) + 60_000);

      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      expect(refreshTokens()).toEqual([0, 1]);
    });

    it('arms no timer when no card carries a future boundary', () => {
      mockUseUsageData.mockReturnValue({
        /* Already past at NOW. */
        usage: usageWithReset('2026-09-01T00:00:00Z'),
        isLoading: false,
        usageError: undefined,
      });

      render(<UsageTab />);

      expect(vi.getTimerCount()).toBe(0);

      act(() => {
        vi.advanceTimersByTime(2 ** 31 - 1);
      });

      expect(refreshTokens()).toEqual([0]);
    });

    it('keeps the figures and shows no skeleton while a refresh is in flight', () => {
      mockUseUsageData.mockReturnValue({
        usage: usageWithReset(DAY_RESETS_AT, 7),
        /* A refresh is in flight, but previous figures are still present. */
        isLoading: true,
        usageError: undefined,
      });

      render(<UsageTab />);

      const { textContent } = screen.getByRole('status');
      expect(textContent).toContain(UsageI18nKeys.Loaded);
      expect(lastCardGroupProps().isLoading).toBe(false);
      expect(lastModelLimitsProps().isLoading).toBe(false);
      expect(screen.getByText(UsageI18nKeys.TodayTitle)).toBeTruthy();
    });

    it('keeps the rendered figures and raises the notification when a refresh fails', () => {
      mockUseUsageData.mockReturnValue({
        usage: usageWithReset(DAY_RESETS_AT, 7),
        isLoading: false,
        usageError: new Error('refresh failed'),
      });

      render(<UsageTab />);

      expect(screen.getByText(UsageI18nKeys.TodayTitle)).toBeTruthy();
      const [{ cards }] = cardGroupSpy.mock.calls.at(-1) as [
        { cards: { used: number }[] },
      ];
      expect(cards[0].used).toBe(7);
      expect(showNotification).toHaveBeenCalledOnce();
      expect(showNotification).toHaveBeenCalledWith(
        expect.objectContaining({ variant: NotificationVariant.Error }),
      );
    });
  });

  describe('reset-time localization', () => {
    const DAY_RESETS_AT = '2026-09-16T00:00:00Z';
    const OriginalDateTimeFormat = Intl.DateTimeFormat;

    /* Reset times are stated in the viewer's offset at `now`, so pin it to summer time. */
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-09-15T12:00:00Z'));
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /*
     * Only the zero-argument zone-resolution call is stubbed; the real
     * formatter still does the formatting, in the zone under test.
     */
    const mockResolvedZone = (timeZone: string) => {
      vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (
        locales?: string | string[],
        options?: Intl.DateTimeFormatOptions,
      ) {
        if (locales === undefined && options === undefined) {
          return { resolvedOptions: () => ({ timeZone }) };
        }
        return new OriginalDateTimeFormat(locales, options);
      } as unknown as typeof Intl.DateTimeFormat);
    };

    const resetLabelInZone = (timeZone: string): string => {
      mockResolvedZone(timeZone);
      mockUseUsageData.mockReturnValue({
        usage: {
          deployments: {},
          dayCostStats: { used: 1, total: 10, resetsAt: DAY_RESETS_AT },
        },
        isLoading: false,
        usageError: undefined,
      });

      const { unmount } = render(<UsageTab />);
      const [{ cards }] = cardGroupSpy.mock.calls.at(-1) as [
        { cards: { resetLabel?: string; resetIsoValue?: string }[] },
      ];
      const { resetLabel, resetIsoValue } = cards[0];

      expect(resetIsoValue).toBe(DAY_RESETS_AT);
      unmount();
      vi.restoreAllMocks();

      return resetLabel ?? '';
    };

    it('renders the same UTC boundary differently in two timezones, each with its own designator', () => {
      const warsawLabel = resetLabelInZone('Europe/Warsaw');
      const tokyoLabel = resetLabelInZone('Asia/Tokyo');

      expect(warsawLabel).toContain('2:00');
      expect(warsawLabel).toContain('GMT+2');
      expect(tokyoLabel).toContain('9:00');
      expect(tokyoLabel).toContain('GMT+9');
      expect(warsawLabel).not.toBe(tokyoLabel);
    });
  });

  describe('spending budgets', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    const UNLIMITED = 2 ** 63;
    const charged: UserBudgetDto = {
      budget: 'ORG/org-wide',
      costObject: 'ORG',
      default: false,
      displayName: 'Organization-wide',
      packages: ['*'],
      windows: {
        day: { used: 1, total: 10 },
        month: { used: 20, total: 200 },
      },
    };
    const otherProject: UserBudgetDto = {
      ...charged,
      budget: 'project-a/org-wide',
      costObject: 'project-a',
      displayName: 'Project A',
    };

    const configureMode = (spendingLimitsMode: SpendingLimitsMode) => {
      mockUseAppConfig.mockReturnValue({
        config: { spendingLimitsMode },
      } as unknown as ReturnType<typeof useAppConfig>);
    };

    /* The usage body of a Core that no longer sends `budgets`. */
    const withUsage = (usage: Record<string, unknown>) => {
      mockUseUsageData.mockReturnValue({
        usage,
        isLoading: false,
        usageError: undefined,
      });
    };

    const withBudgets = (
      budgets: UserBudgetDto[],
      overrides: Partial<BudgetsContextValue> = {},
    ) => {
      mockUseUserBudgetsContext.mockReturnValue(
        budgetsContextValue({ budgets, ...overrides }),
      );
    };

    const budgetsRegion = () =>
      screen.queryByRole('region', { name: UsageI18nKeys.BudgetsHeading });
    const lastPeriodStatuses = () =>
      (
        modelLimitsSectionSpy.mock.lastCall?.[0] as {
          periodStatuses: ModelLimitPeriodStatuses;
        }
      ).periodStatuses;
    const isBefore = (first: Element, second: Element) =>
      Boolean(
        first.compareDocumentPosition(second) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      );

    const legacyStats = {
      dayCostStats: { used: 9, total: 10 },
      weekCostStats: { used: 1, total: UNLIMITED },
      monthCostStats: { used: 95, total: 100 },
    };

    const whileUsageLoads = () => {
      mockUseUsageData.mockReturnValue({
        usage: undefined,
        isLoading: true,
        usageError: undefined,
      });
    };

    it('lays out the budgets skeleton, and no card skeleton, while usage loads in enforce mode', () => {
      configureMode(SpendingLimitsMode.Enforce);
      whileUsageLoads();

      render(<UsageTab />);

      expect(budgetsRegion()).toBeTruthy();
      expect(screen.queryByText(UsageI18nKeys.BudgetsEnforceEmpty)).toBeNull();
      expect(cardGroupSpy).not.toHaveBeenCalled();
      expect(lastModelLimitsProps().isLoading).toBe(true);
    });

    it('lays out only the budgets skeleton, without its heading or notice, and the card skeleton while usage loads in shadow mode', () => {
      configureMode(SpendingLimitsMode.Shadow);
      whileUsageLoads();

      render(<UsageTab />);

      expect(budgetsRegion()).toBeNull();
      expect(
        screen.queryByRole('heading', { name: UsageI18nKeys.BudgetsHeading }),
      ).toBeNull();
      /* The heading only holds its space, unseen and unannounced. */
      expect(
        isInaccessible(screen.getByText(UsageI18nKeys.BudgetsHeading)),
      ).toBe(true);
      expect(screen.queryByRole('note')).toBeNull();
      expect(lastCardGroupProps().isLoading).toBe(true);
    });

    type UsageDataResult = ReturnType<typeof useUsageData>;

    /* State-backed so the memoized tab re-renders when the result changes; starts on the first load. */
    const mockLoadingUsageData = () => {
      let setUsageData: (next: UsageDataResult) => void = () => undefined;
      mockUseUsageData.mockImplementation(() => {
        const [result, setResult] = useState<UsageDataResult>({
          usage: undefined,
          isLoading: true,
          usageError: undefined,
        });
        setUsageData = setResult;
        return result;
      });
      return {
        settle: (next: UsageDataResult) => {
          act(() => {
            setUsageData(next);
          });
        },
      };
    };

    /* State-backed provider value, so a read that settles re-renders the tab. */
    const mockBudgetsContextState = (initial: Partial<BudgetsContextValue>) => {
      let setValue: (next: BudgetsContextValue) => void = () => undefined;
      mockUseUserBudgetsContext.mockImplementation(() => {
        const [value, setState] = useState(() => budgetsContextValue(initial));
        setValue = setState;
        return value;
      });
      return {
        settle: (next: Partial<BudgetsContextValue>) => {
          act(() => {
            setValue(budgetsContextValue(next));
          });
        },
      };
    };

    it('keeps a drawn cost card skeleton for its minimum time when a shadow page falls back to off', () => {
      vi.useFakeTimers();
      cardGroupRendering.isReal = true;
      configureMode(SpendingLimitsMode.Shadow);
      const usageData = mockLoadingUsageData();

      expectDrawnSkeletonLifecycle({
        renderLoading: () => render(<UsageTab />),
        /* No cost object: Core reports no budgets, so the page falls back to off. */
        settle: () =>
          usageData.settle({
            usage: { deployments: {}, ...legacyStats },
            isLoading: false,
            usageError: undefined,
          }),
        loadingLabel: UsageI18nKeys.LoadingCostLimits,
        crossfade: true,
        querySettled: () =>
          screen.queryAllByText(UsageI18nKeys.TodayTitle)[0] ?? null,
      });
      expect(budgetsRegion()).toBeNull();
    });

    it('never draws the budgets heading or notice when shadow mode loads into no charged budget', () => {
      vi.useFakeTimers();
      configureMode(SpendingLimitsMode.Shadow);
      const usageData = mockLoadingUsageData();

      render(<UsageTab />);
      advancePastSkeletonDelay();

      expect(budgetsRegion()).toBeNull();
      expect(
        screen.queryByRole('heading', { name: UsageI18nKeys.BudgetsHeading }),
      ).toBeNull();
      expect(screen.queryByRole('note')).toBeNull();

      withBudgets([otherProject], { costObject: 'ORG' });
      usageData.settle({
        usage: { deployments: {}, ...legacyStats, costObject: 'ORG' },
        isLoading: false,
        usageError: undefined,
      });
      advancePastSkeletonMinDuration();

      expect(budgetsRegion()).toBeNull();
      expect(screen.queryByText(UsageI18nKeys.BudgetsHeading)).toBeNull();
      expect(screen.queryByRole('note')).toBeNull();
    });

    it('lays out no budgets section while usage loads in off mode', () => {
      configureMode(SpendingLimitsMode.Off);
      whileUsageLoads();

      render(<UsageTab />);

      expect(budgetsRegion()).toBeNull();
      expect(lastCardGroupProps().isLoading).toBe(true);
    });

    it('renders no budget in off mode, even when Core reports budgets', () => {
      configureMode(SpendingLimitsMode.Off);
      withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
      withBudgets([charged], { costObject: 'ORG' });

      render(<UsageTab />);

      expect(budgetsRegion()).toBeNull();
      expect(cardGroupSpy).toHaveBeenCalled();
      expect(lastPeriodStatuses().month.status).toBe('running-low');
    });

    it('adds the charged budgets with the not-enforced notice in shadow mode', () => {
      configureMode(SpendingLimitsMode.Shadow);
      withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
      withBudgets([charged, otherProject]);

      render(<UsageTab />);

      const region = budgetsRegion();
      expect(region).toBeTruthy();
      expect(
        within(region as HTMLElement).getByRole('group', {
          name: 'Organization-wide',
        }),
      ).toBeTruthy();
      expect(
        within(region as HTMLElement).queryByRole('group', {
          name: 'Project A',
        }),
      ).toBeNull();
      expect(
        within(region as HTMLElement).getByText(
          UsageI18nKeys.BudgetsShadowNotice,
        ),
      ).toBeTruthy();
      expect(
        within(region as HTMLElement).getByText(UsageI18nKeys.BudgetsAllModels),
      ).toBeTruthy();
      const legacyCard = screen.getAllByText(UsageI18nKeys.TodayTitle)[0];
      expect(isBefore(legacyCard, region as HTMLElement)).toBe(true);
      expect(lastPeriodStatuses().month.status).toBe('running-low');
    });

    it('lists a budget kept per object as one item per slice, in slice order', () => {
      configureMode(SpendingLimitsMode.Shadow);
      withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
      const slice = (name: string, used: number) => ({
        slice: name,
        windows: {
          day: { used, total: 10 },
          month: { used: used * 2, total: 100 },
        },
      });
      withBudgets([
        {
          ...charged,
          windows: undefined,
          slices: [slice('gpt-4o', 1), slice('claude', 3)],
        },
      ]);

      render(<UsageTab />);

      const groups = within(budgetsRegion() as HTMLElement).getAllByRole(
        'group',
        { name: 'Organization-wide' },
      );
      expect(groups).toHaveLength(2);
    });

    it('lists the budgets when only the budgets response carries the cost object', () => {
      configureMode(SpendingLimitsMode.Shadow);
      withUsage({ deployments: {}, ...legacyStats });
      withBudgets([charged], { costObject: 'ORG' });

      render(<UsageTab />);

      const region = budgetsRegion() as HTMLElement;
      expect(
        within(region).getByRole('group', { name: 'Organization-wide' }),
      ).toBeTruthy();
    });

    it('lists the budgets from the usage cost object when the budgets response has none', () => {
      configureMode(SpendingLimitsMode.Shadow);
      withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
      withBudgets([charged]);

      render(<UsageTab />);

      expect(
        within(budgetsRegion() as HTMLElement).getByRole('group', {
          name: 'Organization-wide',
        }),
      ).toBeTruthy();
    });

    it('renders no budgets section in shadow mode without a charged budget', () => {
      configureMode(SpendingLimitsMode.Shadow);
      withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
      withBudgets([otherProject]);

      render(<UsageTab />);

      expect(budgetsRegion()).toBeNull();
    });

    it('shows only the budgets, with no role cost card, in enforce mode', () => {
      configureMode(SpendingLimitsMode.Enforce);
      withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
      withBudgets([charged]);

      render(<UsageTab />);

      const budgets = budgetsRegion() as HTMLElement;
      expect(budgets).toBeTruthy();
      expect(
        within(budgets).getByRole('group', { name: 'Organization-wide' }),
      ).toBeTruthy();
      expect(
        within(budgets).queryByText(UsageI18nKeys.BudgetsShadowNotice),
      ).toBeNull();
      expect(cardGroupSpy).not.toHaveBeenCalled();
      expect(screen.queryByText(UsageI18nKeys.ThisWeekTitle)).toBeNull();
    });

    it('renders no header indicator in enforce mode with an unlimited role cost', () => {
      configureMode(SpendingLimitsMode.Enforce);
      withUsage({
        deployments: {},
        dayCostStats: { used: 9, total: UNLIMITED },
        weekCostStats: { used: 9, total: UNLIMITED },
        monthCostStats: { used: 9, total: UNLIMITED },
        costObject: 'ORG',
      });
      withBudgets([charged]);

      render(<UsageTab />);

      expect(cardGroupSpy).not.toHaveBeenCalled();
      const statuses = lastPeriodStatuses();
      expect([statuses.day, statuses.week, statuses.month]).toEqual([
        { status: 'unavailable', tooltipLabel: undefined },
        { status: 'unavailable', tooltipLabel: undefined },
        { status: 'unavailable', tooltipLabel: undefined },
      ]);
    });

    it('withholds the role cost from the header indicators in enforce mode', () => {
      configureMode(SpendingLimitsMode.Enforce);
      withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
      withBudgets([charged]);

      render(<UsageTab />);

      expect(lastPeriodStatuses().month.status).toBe('unavailable');
      expect(lastPeriodStatuses().day.status).toBe('unavailable');
    });

    it('keeps a model row within limits in enforce mode when only the role cost is reached', () => {
      configureMode(SpendingLimitsMode.Enforce);
      mockUseDeployments.mockReturnValue(
        createDeploymentsContextValue({
          items: [
            {
              id: 'gpt-4o',
              displayName: 'GPT-4o',
              type: DeploymentItemDtoTypeEnum.Model,
            },
          ],
        }),
      );
      withUsage({
        deployments: { 'gpt-4o': { monthTokenStats: { used: 1, total: 10 } } },
        monthCostStats: { used: 100, total: 100 },
        costObject: 'ORG',
      });
      withBudgets([charged]);

      render(<UsageTab />);

      const { rows } = modelLimitsSectionSpy.mock.lastCall?.[0] as {
        rows: ModelLimitRow[];
      };
      expect(rows[0].status).toBe('within-limits');
    });

    it('renders the no-budget state in enforce mode without a charged budget', () => {
      configureMode(SpendingLimitsMode.Enforce);
      withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
      withBudgets([otherProject]);

      render(<UsageTab />);

      const region = budgetsRegion() as HTMLElement;
      expect(region).toBeTruthy();
      expect(
        within(region).getByText(UsageI18nKeys.BudgetsEnforceEmpty),
      ).toBeTruthy();
      expect(within(region).queryByRole('group')).toBeNull();
    });

    it('falls back to off, with the role cost cards, when Core reports no cost object', () => {
      configureMode(SpendingLimitsMode.Enforce);
      withUsage({ deployments: {}, ...legacyStats });
      withBudgets([]);

      render(<UsageTab />);

      expect(budgetsRegion()).toBeNull();
      expect(cardGroupSpy).toHaveBeenCalled();
      expect(screen.getAllByText(UsageI18nKeys.TodayTitle)).not.toHaveLength(0);
      expect(lastPeriodStatuses().month.status).toBe('running-low');
    });

    it('resolves listed models to their display names', () => {
      configureMode(SpendingLimitsMode.Shadow);
      mockUseDeployments.mockReturnValue(
        createDeploymentsContextValue({
          items: [
            {
              id: 'gpt-4o',
              displayName: 'GPT-4o',
              type: DeploymentItemDtoTypeEnum.Model,
            },
          ],
        }),
      );
      withUsage({ deployments: {}, costObject: 'ORG' });
      withBudgets([{ ...charged, packages: ['gpt-4o', 'unknown-model'] }]);

      render(<UsageTab />);

      expect(
        screen.getByText(
          `${UsageI18nKeys.BudgetsCoveredModels}|GPT-4o, unknown-model`,
        ),
      ).toBeTruthy();
    });

    describe('budgets reads', () => {
      it('asks the provider for one reload when the page opens', () => {
        configureMode(SpendingLimitsMode.Shadow);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        withBudgets([charged]);

        const { rerender } = render(<UsageTab />);
        rerender(<UsageTab />);

        expect(reloadBudgets).toHaveBeenCalledOnce();
      });

      it('renders the listed budgets at once, with no skeleton, while the reload on open runs', () => {
        vi.useFakeTimers();
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        withBudgets([charged]);

        render(<UsageTab />);
        advancePastSkeletonDelay();

        expect(
          screen.getByRole('group', { name: 'Organization-wide' }),
        ).toBeTruthy();
        expect(queryBusyRegion()).toBeNull();
        expect(screen.queryByText(UsageI18nKeys.BudgetsLoading)).toBeNull();
        expect(reloadBudgets).toHaveBeenCalledOnce();
      });

      it('renders the model table while the first budgets read is still in flight', () => {
        vi.useFakeTimers();
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        withBudgets([], { hasLoaded: false });

        render(<UsageTab />);
        advancePastSkeletonDelay();

        expect(lastModelLimitsProps().isLoading).toBe(false);
        expect(
          screen.getByText(UsageI18nKeys.ModelLimitsEmptyState),
        ).toBeTruthy();
        expect(screen.getByText(UsageI18nKeys.BudgetsLoading)).toBeTruthy();
        expect(
          screen.queryByText(UsageI18nKeys.BudgetsEnforceEmpty),
        ).toBeNull();
      });

      it('holds the first budgets read behind the skeleton until it has met its minimum time', () => {
        vi.useFakeTimers();
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        const budgetsContext = mockBudgetsContextState({
          hasLoaded: false,
          costObject: 'ORG',
        });

        expectDrawnSkeletonLifecycle({
          renderLoading: () => render(<UsageTab />),
          settle: () =>
            budgetsContext.settle({ budgets: [charged], costObject: 'ORG' }),
          loadingLabel: UsageI18nKeys.BudgetsLoading,
          crossfade: true,
          querySettled: () =>
            screen.queryByRole('group', { name: 'Organization-wide' }),
        });
      });

      it('shows no skeleton for a first budgets read that ends within the show delay', () => {
        vi.useFakeTimers();
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        const budgetsContext = mockBudgetsContextState({
          hasLoaded: false,
          costObject: 'ORG',
        });

        expectFastLoadWithoutSkeleton({
          renderLoading: () => render(<UsageTab />),
          settle: () =>
            budgetsContext.settle({ budgets: [charged], costObject: 'ORG' }),
          loadingLabel: UsageI18nKeys.BudgetsLoading,
          querySettled: () =>
            screen.queryByRole('group', { name: 'Organization-wide' }),
        });
      });
    });

    describe('budgets read failures', () => {
      const failure = new Error('budgets down');

      it('shows the notification and the table, but no section and no empty state, when the first read fails in enforce', () => {
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);
        expect(showNotification).not.toHaveBeenCalled();

        budgetsContext.settle({ hasLoaded: false, loadError: failure });

        expect(budgetsRegion()).toBeNull();
        expect(
          screen.queryByText(UsageI18nKeys.BudgetsEnforceEmpty),
        ).toBeNull();
        expect(showNotification).toHaveBeenCalledOnce();
        expect(showNotification).toHaveBeenCalledWith(
          expect.objectContaining({
            variant: NotificationVariant.Error,
            message: UsageI18nKeys.FullLoadError,
          }),
        );
        expect(
          screen.getByText(UsageI18nKeys.ModelLimitsEmptyState),
        ).toBeTruthy();
        expect(lastModelLimitsProps().isLoading).toBe(false);
      });

      it('keeps the cost cards and the table, and renders no section, when the first read fails in shadow', () => {
        configureMode(SpendingLimitsMode.Shadow);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);

        budgetsContext.settle({ hasLoaded: false, loadError: failure });

        expect(budgetsRegion()).toBeNull();
        expect(screen.getAllByText(UsageI18nKeys.TodayTitle)).not.toHaveLength(
          0,
        );
        expect(
          screen.getByText(UsageI18nKeys.ModelLimitsEmptyState),
        ).toBeTruthy();
        expect(showNotification).toHaveBeenCalledOnce();
      });

      it('keeps the listed budgets and shows the notification when a reload fails', () => {
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        const budgetsContext = mockBudgetsContextState({
          budgets: [charged],
          costObject: 'ORG',
        });
        render(<UsageTab />);
        expect(showNotification).not.toHaveBeenCalled();

        budgetsContext.settle({
          budgets: [charged],
          costObject: 'ORG',
          loadError: failure,
        });

        expect(
          within(budgetsRegion() as HTMLElement).getByRole('group', {
            name: 'Organization-wide',
          }),
        ).toBeTruthy();
        expect(showNotification).toHaveBeenCalledOnce();
      });

      it('keeps the section hidden, with no skeleton, while a reload follows a failed first read, until a read succeeds', () => {
        vi.useFakeTimers();
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);
        budgetsContext.settle({ hasLoaded: false, loadError: failure });

        /* A reset reload is in flight: the provider keeps the error until it settles. */
        advancePastSkeletonDelay();

        expect(budgetsRegion()).toBeNull();
        expect(queryBusyRegion()).toBeNull();
        expect(screen.queryByText(UsageI18nKeys.BudgetsLoading)).toBeNull();
        expect(
          screen.queryByText(UsageI18nKeys.BudgetsEnforceEmpty),
        ).toBeNull();

        budgetsContext.settle({
          hasLoaded: true,
          budgets: [charged],
          costObject: 'ORG',
        });
        advancePastSkeletonMinDuration();

        expect(
          within(budgetsRegion() as HTMLElement).getByRole('group', {
            name: 'Organization-wide',
          }),
        ).toBeTruthy();
        expect(showNotification).toHaveBeenCalledOnce();
      });

      /*
       * Tracks the toasts on screen the way the real stack does: a show adds an
       * entry, a dismiss removes it, so "one notification" means one entry.
       */
      const trackNotifications = () => {
        let visible: string[] = [];
        showNotification.mockImplementation((options: { id?: string }) => {
          const id = options.id ?? `generated-${visible.length}`;
          visible = [...visible, id];
          return id;
        });
        mockUseNotification.mockReturnValue(
          createNotificationContextValue(showNotification, {
            dismissNotification: (id: string) => {
              visible = visible.filter((entry) => entry !== id);
            },
          }),
        );
        return {
          visible: () => visible,
          closeAll: () => {
            visible = [];
          },
        };
      };

      const usageOk = {
        usage: { deployments: {}, ...legacyStats, costObject: 'ORG' },
        isLoading: false,
        usageError: undefined,
      };

      it('shows no notification for a failed budgets read when the effective mode is off', () => {
        configureMode(SpendingLimitsMode.Off);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);

        budgetsContext.settle({ hasLoaded: false, loadError: failure });

        expect(showNotification).not.toHaveBeenCalled();
        expect(budgetsRegion()).toBeNull();
        expect(cardGroupSpy).toHaveBeenCalled();
        expect(screen.getAllByText(UsageI18nKeys.TodayTitle)).not.toHaveLength(
          0,
        );
      });

      it('shows no notification when Core reports no cost object, so the mode falls back to off', () => {
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats });
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);

        budgetsContext.settle({ hasLoaded: false, loadError: failure });

        expect(showNotification).not.toHaveBeenCalled();
      });

      it('waits for the usage load to settle before notifying about a budgets failure that landed first', () => {
        configureMode(SpendingLimitsMode.Enforce);
        const notifications = trackNotifications();
        const usageData = mockLoadingUsageData();
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);

        budgetsContext.settle({ hasLoaded: false, loadError: failure });
        expect(showNotification).not.toHaveBeenCalled();

        usageData.settle(usageOk);

        expect(notifications.visible()).toHaveLength(1);
        expect(budgetsRegion()).toBeNull();
      });

      it('keeps one notification on screen when the budgets read fails before the usage read does', () => {
        configureMode(SpendingLimitsMode.Enforce);
        const notifications = trackNotifications();
        const usageData = mockLoadingUsageData();
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);
        usageData.settle(usageOk);

        budgetsContext.settle({ hasLoaded: false, loadError: failure });
        expect(notifications.visible()).toHaveLength(1);

        usageData.settle({ ...usageOk, usageError: new Error('usage down') });

        expect(notifications.visible()).toHaveLength(1);
      });

      it('keeps one notification on screen when the usage read fails before the budgets read does', () => {
        configureMode(SpendingLimitsMode.Enforce);
        const notifications = trackNotifications();
        const usageData = mockLoadingUsageData();
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);
        usageData.settle({ ...usageOk, usageError: new Error('usage down') });
        expect(notifications.visible()).toHaveLength(1);

        budgetsContext.settle({ hasLoaded: false, loadError: failure });

        expect(notifications.visible()).toHaveLength(1);
      });

      it('notifies about a budgets failure after the usage read recovered from its own failure', () => {
        configureMode(SpendingLimitsMode.Enforce);
        const notifications = trackNotifications();
        const usageData = mockLoadingUsageData();
        const budgetsContext = mockBudgetsContextState({ hasLoaded: false });
        render(<UsageTab />);
        usageData.settle({
          usage: undefined,
          isLoading: false,
          usageError: new Error('usage down'),
        });
        expect(notifications.visible()).toHaveLength(1);
        notifications.closeAll();

        usageData.settle(usageOk);
        expect(notifications.visible()).toHaveLength(0);
        budgetsContext.settle({ hasLoaded: false, loadError: failure });

        expect(notifications.visible()).toHaveLength(1);
      });

      it('does not replay an error from before the page opened', () => {
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        withBudgets([], { hasLoaded: false, loadError: failure });

        render(<UsageTab />);

        expect(showNotification).not.toHaveBeenCalled();
        /* The open-time reload is about to retry, so the page waits instead of hiding the section. */
        expect(budgetsRegion()).toBeTruthy();
        expect(
          screen.queryByText(UsageI18nKeys.BudgetsEnforceEmpty),
        ).toBeNull();
      });

      it('notifies for a read that fails after the page opened over an older error', () => {
        configureMode(SpendingLimitsMode.Enforce);
        withUsage({ deployments: {}, ...legacyStats, costObject: 'ORG' });
        const budgetsContext = mockBudgetsContextState({
          hasLoaded: false,
          loadError: failure,
        });
        render(<UsageTab />);

        budgetsContext.settle({
          hasLoaded: false,
          loadError: new Error('still down'),
        });

        expect(showNotification).toHaveBeenCalledOnce();
        expect(budgetsRegion()).toBeNull();
      });
    });

    describe('reset boundary', () => {
      const NOW = Date.parse('2026-09-15T21:00:00Z');

      beforeEach(() => {
        vi.useFakeTimers({ shouldAdvanceTime: false });
        vi.setSystemTime(NOW);
      });

      afterEach(() => {
        vi.useRealTimers();
      });

      const budgetWithResets = (
        dayResetsAt: string,
        monthResetsAt = '2026-10-01T00:00:00Z',
      ): UserBudgetDto => ({
        ...charged,
        windows: {
          day: { used: 1, total: 10, resetsAt: dayResetsAt },
          month: { used: 1, total: 10, resetsAt: monthResetsAt },
        },
      });

      it('re-fetches the usage once and reloads the budgets once at a budget reset that comes before every card reset', () => {
        configureMode(SpendingLimitsMode.Shadow);
        const budgetReset = '2026-09-15T22:00:00Z';
        withUsage({
          deployments: {},
          dayCostStats: {
            used: 1,
            total: 10,
            resetsAt: '2026-09-16T00:00:00Z',
          },
          costObject: 'ORG',
        });
        withBudgets([budgetWithResets(budgetReset)]);

        render(<UsageTab />);
        const tokens = () => [
          ...new Set(mockUseUsageData.mock.calls.map((call) => call[2])),
        ];
        expect(tokens()).toEqual([0]);
        expect(reloadBudgets).toHaveBeenCalledTimes(1);

        act(() => {
          vi.advanceTimersByTime(Date.parse(budgetReset) - NOW + 10_000);
        });

        expect(tokens()).toEqual([0, 1]);
        expect(reloadBudgets).toHaveBeenCalledTimes(2);
      });

      it('still re-fetches once when a budgets response lands inside the settle window of an elapsed boundary', () => {
        configureMode(SpendingLimitsMode.Shadow);
        const budgetReset = '2026-09-15T22:00:00Z';
        withUsage({
          deployments: {},
          dayCostStats: {
            used: 1,
            total: 10,
            resetsAt: '2026-09-16T00:00:00Z',
          },
          costObject: 'ORG',
        });
        const budgetsContext = mockBudgetsContextState({
          budgets: [budgetWithResets(budgetReset)],
          costObject: 'ORG',
        });
        render(<UsageTab />);
        const tokens = () => [
          ...new Set(mockUseUsageData.mock.calls.map((call) => call[2])),
        ];

        act(() => {
          vi.advanceTimersByTime(Date.parse(budgetReset) - NOW + 2_000);
        });
        expect(tokens()).toEqual([0]);

        budgetsContext.settle({
          budgets: [budgetWithResets('2026-09-16T22:00:00Z')],
          costObject: 'ORG',
        });
        act(() => {
          vi.advanceTimersByTime(4_000);
        });

        expect(tokens()).toEqual([0, 1]);
        expect(reloadBudgets).toHaveBeenCalledTimes(2);
      });

      it('does not re-fetch at a hidden role cost reset in enforce mode', () => {
        configureMode(SpendingLimitsMode.Enforce);
        const roleCostReset = '2026-09-15T22:00:00Z';
        const budgetReset = '2026-09-16T00:00:00Z';
        withUsage({
          deployments: {},
          dayCostStats: { used: 1, total: 10, resetsAt: roleCostReset },
          costObject: 'ORG',
        });
        withBudgets([budgetWithResets(budgetReset)]);

        render(<UsageTab />);
        const tokens = () => [
          ...new Set(mockUseUsageData.mock.calls.map((call) => call[2])),
        ];

        act(() => {
          vi.advanceTimersByTime(Date.parse(roleCostReset) - NOW + 10_000);
        });

        expect(tokens()).toEqual([0]);
        expect(reloadBudgets).toHaveBeenCalledTimes(1);

        act(() => {
          vi.advanceTimersByTime(
            Date.parse(budgetReset) - Date.parse(roleCostReset),
          );
        });

        expect(tokens()).toEqual([0, 1]);
        expect(reloadBudgets).toHaveBeenCalledTimes(2);
      });
    });
  });
});
