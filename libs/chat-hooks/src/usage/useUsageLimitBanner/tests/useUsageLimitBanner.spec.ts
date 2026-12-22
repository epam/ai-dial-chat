import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { UsageLimitBannerSeverity } from '@epam/ai-dial-conversation-input';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpendingLimitsMode } from '../../spending-limits-mode';
import { resetUsageLimitBannerDismissals } from '../../useUsageLimitBannerDismissal/useUsageLimitBannerDismissal';
import { useUsageLimitBanner } from '../useUsageLimitBanner';

const t = (key: string, options?: Record<string, unknown>): string =>
  options == null ? key : `${key}:${JSON.stringify(options)}`;

const warningUsage = {
  dayTokenStats: { used: 80, total: 100, resetsAt: '2026-10-14T00:00:00Z' },
};

const comfortableAccount = { weekCostStats: { used: 10, total: 200 } };

const setup = (
  overrides: Partial<Parameters<typeof useUsageLimitBanner>[0]> = {},
) => {
  const getDeploymentUsage = vi.fn().mockResolvedValue(warningUsage);
  const getAccountUsage = vi.fn().mockResolvedValue(comfortableAccount);
  const view = renderHook(() =>
    useUsageLimitBanner({
      deploymentId: 'gpt-4o',
      getDeploymentUsage,
      getAccountUsage,
      warningThresholdPercent: 75,
      activeLocale: 'en',
      t,
      ...overrides,
    }),
  );
  return { ...view, getDeploymentUsage, getAccountUsage };
};

describe('useUsageLimitBanner', () => {
  afterEach(() => {
    resetUsageLimitBannerDismissals();
  });

  it('returns no banner without a deployment', () => {
    const { result, getDeploymentUsage, getAccountUsage } = setup({
      deploymentId: undefined,
    });

    expect(result.current.banner).toBeUndefined();
    expect(getDeploymentUsage).not.toHaveBeenCalled();
    expect(getAccountUsage).not.toHaveBeenCalled();
  });

  it('returns the translated warning once usage loads', async () => {
    const { result } = setup();

    await waitFor(() => expect(result.current.banner).toBeDefined());

    expect(result.current.banner).toMatchObject({
      severity: UsageLimitBannerSeverity.Warning,
      limitText: 'conversationInput.usageBanner.warningTokenDay:{"percent":80}',
      closeAriaLabel: 'conversationInput.usageBanner.closeLabel',
      reset: { isoValue: '2026-10-14T00:00:00Z' },
    });
  });

  it('returns no banner below the threshold', async () => {
    const { result, getDeploymentUsage } = setup({
      warningThresholdPercent: 90,
    });

    await waitFor(() => expect(getDeploymentUsage).toHaveBeenCalled());

    expect(result.current.banner).toBeUndefined();
  });

  it('warns from the account cost when the deployment usage fails', async () => {
    const { result } = setup({
      getDeploymentUsage: vi.fn().mockRejectedValue(new Error('Not Found')),
      getAccountUsage: vi
        .fn()
        .mockResolvedValue({ dayCostStats: { used: 90, total: 100 } }),
    });

    await waitFor(() => expect(result.current.banner).toBeDefined());

    expect(result.current.banner).toMatchObject({
      severity: UsageLimitBannerSeverity.Warning,
      limitText: 'conversationInput.usageBanner.warningCostDay:{"percent":90}',
    });
  });

  it('raises no banner for an agent whose account budget is comfortable', async () => {
    const getAccountUsage = vi
      .fn()
      .mockResolvedValue({ weekCostStats: { used: 132.24, total: 200 } });
    const { result } = setup({
      deploymentId: 'dial-chathub-v2',
      getDeploymentUsage: vi.fn().mockResolvedValue({
        dayTokenStats: { used: 0, total: 2_000_000 },
        weekCostStats: { used: 130.98, total: Number.MAX_SAFE_INTEGER },
      }),
      getAccountUsage,
    });

    await waitFor(() => expect(getAccountUsage).toHaveBeenCalled());

    expect(result.current.banner).toBeUndefined();
  });

  it('hides the banner after onClose and keeps it hidden', async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.banner).toBeDefined());

    act(() => result.current.banner?.onClose?.());

    expect(result.current.banner).toBeUndefined();
  });

  it('refetches both sources after generation ends', async () => {
    const getDeploymentUsage = vi.fn().mockResolvedValue(warningUsage);
    const getAccountUsage = vi.fn().mockResolvedValue(comfortableAccount);
    const { rerender } = renderHook(
      ({ busy }: { busy: boolean }) =>
        useUsageLimitBanner({
          deploymentId: 'gpt-4o',
          isGenerationInProgress: busy,
          getDeploymentUsage,
          getAccountUsage,
          warningThresholdPercent: 75,
          activeLocale: 'en',
          t,
        }),
      { initialProps: { busy: true } },
    );
    await waitFor(() => expect(getDeploymentUsage).toHaveBeenCalledOnce());

    rerender({ busy: false });

    await waitFor(() => expect(getDeploymentUsage).toHaveBeenCalledTimes(2));
    expect(getAccountUsage).toHaveBeenCalledTimes(2);
  });

  describe('limit kind', () => {
    it.each([
      {
        label: 'a token row',
        deployment: { weekTokenStats: { used: 100, total: 100 } },
        account: {},
        expected: 'reachedTokenWeek:{"percent":100}',
      },
      {
        label: 'an account cost row',
        deployment: {},
        account: { dayCostStats: { used: 88, total: 100 } },
        expected: 'warningCostDay:{"percent":88}',
      },
      {
        label: 'a reached account cost row',
        deployment: {},
        account: { monthCostStats: { used: 100, total: 100 } },
        expected: 'reachedCostMonth:{"percent":100}',
      },
    ])(
      'names the kind of $label',
      async ({ deployment, account, expected }) => {
        const { result } = setup({
          getDeploymentUsage: vi.fn().mockResolvedValue(deployment),
          getAccountUsage: vi.fn().mockResolvedValue(account),
        });

        await waitFor(() => expect(result.current.banner).toBeDefined());

        expect(result.current.banner?.limitText).toBe(
          `conversationInput.usageBanner.${expected}`,
        );
      },
    );

    it('keeps an account cost warning visible after the same-period token warning was dismissed', async () => {
      const getDeploymentUsage = vi
        .fn()
        .mockResolvedValueOnce({ dayTokenStats: { used: 95, total: 100 } })
        .mockResolvedValue({ dayTokenStats: { used: 10, total: 100 } });
      const getAccountUsage = vi
        .fn()
        .mockResolvedValue({ dayCostStats: { used: 90, total: 100 } });
      const { result, rerender } = renderHook(
        ({ busy }: { busy: boolean }) =>
          useUsageLimitBanner({
            deploymentId: 'gpt-4o',
            isGenerationInProgress: busy,
            getDeploymentUsage,
            getAccountUsage,
            warningThresholdPercent: 75,
            activeLocale: 'en',
            t,
          }),
        { initialProps: { busy: true } },
      );
      await waitFor(() =>
        expect(result.current.banner?.limitText).toBe(
          'conversationInput.usageBanner.warningTokenDay:{"percent":95}',
        ),
      );
      act(() => result.current.banner?.onClose?.());
      expect(result.current.banner).toBeUndefined();

      rerender({ busy: false });

      await waitFor(() =>
        expect(result.current.banner?.limitText).toBe(
          'conversationInput.usageBanner.warningCostDay:{"percent":90}',
        ),
      );
    });
  });

  describe('spending limits mode', () => {
    const comfortableDeployment = {
      monthTokenStats: { used: 10, total: 100 },
    };
    const budgetAccount = {
      monthCostStats: { used: 95, total: 100 },
      costObject: 'ORG',
    };

    it('reports no account cost in an effective enforce mode', async () => {
      const getAccountUsage = vi.fn().mockResolvedValue(budgetAccount);
      const { result } = setup({
        getDeploymentUsage: vi.fn().mockResolvedValue(comfortableDeployment),
        getAccountUsage,
        spendingLimitsMode: SpendingLimitsMode.Enforce,
      });

      await waitFor(() => expect(getAccountUsage).toHaveBeenCalled());
      await act(async () => {
        await Promise.resolve();
      });

      expect(result.current.banner).toBeUndefined();
    });

    it('keeps a reached token limit in an effective enforce mode', async () => {
      const { result } = setup({
        getDeploymentUsage: vi
          .fn()
          .mockResolvedValue({ monthTokenStats: { used: 100, total: 100 } }),
        getAccountUsage: vi.fn().mockResolvedValue(budgetAccount),
        spendingLimitsMode: SpendingLimitsMode.Enforce,
      });

      await waitFor(() => expect(result.current.banner).toBeDefined());

      expect(result.current.banner).toMatchObject({
        severity: UsageLimitBannerSeverity.Reached,
        limitText:
          'conversationInput.usageBanner.reachedTokenMonth:{"percent":100}',
      });
    });

    it.each([SpendingLimitsMode.Shadow, undefined])(
      'keeps the account cost warning in %s',
      async (spendingLimitsMode) => {
        const { result } = setup({
          getDeploymentUsage: vi.fn().mockResolvedValue(comfortableDeployment),
          getAccountUsage: vi.fn().mockResolvedValue(budgetAccount),
          spendingLimitsMode,
        });

        await waitFor(() => expect(result.current.banner).toBeDefined());

        expect(result.current.banner).toMatchObject({
          severity: UsageLimitBannerSeverity.Warning,
          limitText:
            'conversationInput.usageBanner.warningCostMonth:{"percent":95}',
        });
      },
    );

    it('keeps the account cost warning when enforce is configured but Core has spending limits off', async () => {
      const { result } = setup({
        getDeploymentUsage: vi.fn().mockResolvedValue(comfortableDeployment),
        getAccountUsage: vi
          .fn()
          .mockResolvedValue({ monthCostStats: { used: 95, total: 100 } }),
        spendingLimitsMode: SpendingLimitsMode.Enforce,
      });

      await waitFor(() => expect(result.current.banner).toBeDefined());
    });
  });

  describe('package banner', () => {
    const month = (used: number, total: number) => ({
      used,
      total,
      resetsAt: '2026-12-01T00:00:00Z',
    });
    const day = (used: number, total: number) => ({
      used,
      total,
      resetsAt: '2026-11-26T00:00:00Z',
    });
    const entry = (
      budget: string,
      monthStat = month(10, 100),
      dayStat = day(1, 100),
    ): UserBudgetDto =>
      ({
        budget,
        costObject: 'ORG',
        windows: { day: dayStat, month: monthStat },
      }) as UserBudgetDto;
    const perModel = {
      budget: 'PRJ/models',
      costObject: 'PRJ',
      slices: [
        {
          slice: 'gpt-4o',
          windows: { day: day(1, 100), month: month(61, 300) },
        },
        {
          slice: 'claude',
          windows: { day: day(1, 100), month: month(290, 300) },
        },
      ],
    } as UserBudgetDto;

    /* The evidence that makes the configured mode effective. */
    const evidence = { costObject: 'ORG' };

    type Props = Parameters<typeof useUsageLimitBanner>[0];

    const mount = (initial: Partial<Props>) => {
      const getDeploymentUsage = vi.fn().mockResolvedValue({});
      const getAccountUsage = vi.fn().mockResolvedValue(evidence);
      const view = renderHook(
        (props: Partial<Props>) =>
          useUsageLimitBanner({
            deploymentId: 'gpt-4o',
            getDeploymentUsage,
            getAccountUsage,
            warningThresholdPercent: 75,
            activeLocale: 'en',
            t,
            spendingLimitsMode: SpendingLimitsMode.Enforce,
            ...props,
          }),
        { initialProps: initial },
      );
      return { ...view, getAccountUsage };
    };
    const settle = async (getAccountUsage: ReturnType<typeof vi.fn>) => {
      await waitFor(() => expect(getAccountUsage).toHaveBeenCalled());
      await act(async () => {
        await Promise.resolve();
      });
    };
    const picked = (
      budgets: UserBudgetDto[],
      selectedBudget: string | null,
      budgetMandatory = false,
    ) => ({ budgets, selectedBudget, budgetMandatory });

    it('warns for the picked package near its month limit', async () => {
      const { result } = mount({
        packageBanner: picked([entry('ORG/a', month(450, 500))], 'ORG/a'),
      });

      await waitFor(() => expect(result.current.banner).toBeDefined());

      expect(result.current.banner).toMatchObject({
        severity: UsageLimitBannerSeverity.Warning,
        limitText:
          'conversationInput.usageBanner.warningPackageMonth:{"percent":90}',
      });
    });

    it('reports a used-up day window as reached, with the day reset', async () => {
      const { result } = mount({
        packageBanner: picked(
          [entry('ORG/a', month(10, 100), day(20, 20))],
          'ORG/a',
        ),
      });

      await waitFor(() => expect(result.current.banner).toBeDefined());

      expect(result.current.banner).toMatchObject({
        severity: UsageLimitBannerSeverity.Reached,
        limitText:
          'conversationInput.usageBanner.reachedPackageDay:{"percent":100}',
        reset: { isoValue: '2026-11-26T00:00:00Z' },
      });
    });

    it('follows the slice of the selected model', async () => {
      const { result, rerender, getAccountUsage } = mount({
        packageBanner: picked([perModel], 'PRJ/models'),
      });
      await settle(getAccountUsage);

      expect(result.current.banner).toBeUndefined();

      rerender({
        deploymentId: 'claude',
        packageBanner: picked([perModel], 'PRJ/models'),
      });

      await waitFor(() => expect(result.current.banner).toBeDefined());
      expect(result.current.banner?.limitText).toBe(
        'conversationInput.usageBanner.warningPackageMonth:{"percent":97}',
      );
    });

    it('adds no row for an agent whose id is not a slice', async () => {
      const { result, getAccountUsage } = mount({
        deploymentId: 'my-agent',
        packageBanner: picked([perModel], 'PRJ/models'),
      });
      await settle(getAccountUsage);

      expect(result.current.banner).toBeUndefined();
    });

    it('adds no row in shadow mode', async () => {
      const { result, getAccountUsage } = mount({
        spendingLimitsMode: SpendingLimitsMode.Shadow,
        packageBanner: picked([entry('ORG/a', month(100, 100))], 'ORG/a'),
      });
      await settle(getAccountUsage);

      expect(result.current.banner).toBeUndefined();
    });

    it('keeps enforce for an account usage with a cost object and no budgets: package row used, role cost withheld', async () => {
      const getAccountUsage = vi
        .fn()
        .mockResolvedValue({ ...evidence, monthCostStats: month(99, 100) });
      const { result } = mount({
        getAccountUsage,
        packageBanner: picked([entry('ORG/a', month(450, 500))], 'ORG/a'),
      });

      await waitFor(() => expect(result.current.banner).toBeDefined());

      expect(result.current.banner?.limitText).toBe(
        'conversationInput.usageBanner.warningPackageMonth:{"percent":90}',
      );
    });

    it('adds no row when the account usage shows no cost object, so the mode is effectively off', async () => {
      const getAccountUsage = vi.fn().mockResolvedValue({});
      const { result } = mount({
        getAccountUsage,
        packageBanner: picked([entry('ORG/a', month(100, 100))], 'ORG/a'),
      });
      await settle(getAccountUsage);

      expect(result.current.banner).toBeUndefined();
    });

    it('adds no row for a pick that is not in the list', async () => {
      const { result, getAccountUsage } = mount({
        packageBanner: picked([entry('ORG/a', month(100, 100))], 'ORG/gone'),
      });
      await settle(getAccountUsage);

      expect(result.current.banner).toBeUndefined();
    });

    it('lets a token row win a tie with the package row', async () => {
      const { result } = mount({
        getDeploymentUsage: vi
          .fn()
          .mockResolvedValue({ monthTokenStats: { used: 90, total: 100 } }),
        packageBanner: picked([entry('ORG/a', month(90, 100))], 'ORG/a'),
      });
      await waitFor(() => expect(result.current.banner).toBeDefined());

      act(() => result.current.banner?.onClose?.());

      expect(result.current.banner).toBeUndefined();
    });

    it('keeps a package warning visible after the same-period token warning was dismissed', async () => {
      const getDeploymentUsage = vi
        .fn()
        .mockResolvedValue({ monthTokenStats: { used: 90, total: 100 } });
      const { result, rerender } = mount({
        getDeploymentUsage,
        packageBanner: picked([entry('ORG/a', month(90, 100))], 'ORG/a'),
      });
      await waitFor(() => expect(result.current.banner).toBeDefined());
      act(() => result.current.banner?.onClose?.());
      expect(result.current.banner).toBeUndefined();

      rerender({
        getDeploymentUsage,
        packageBanner: picked([entry('ORG/a', month(95, 100))], 'ORG/a'),
      });

      await waitFor(() => expect(result.current.banner).toBeDefined());
      expect(result.current.banner?.limitText).toBe(
        'conversationInput.usageBanner.warningPackageMonth:{"percent":95}',
      );
    });

    it('keeps a dismissed package warning hidden as usage creeps up', async () => {
      const { result, rerender } = mount({
        packageBanner: picked([entry('ORG/a', month(90, 100))], 'ORG/a'),
      });
      await waitFor(() => expect(result.current.banner).toBeDefined());
      act(() => result.current.banner?.onClose?.());

      rerender({
        packageBanner: picked([entry('ORG/a', month(95, 100))], 'ORG/a'),
      });

      expect(result.current.banner).toBeUndefined();
    });

    describe('select-a-package state', () => {
      const two = [entry('ORG/a'), entry('ORG/b')];

      it('shows the reached sentence without a reset when a mandatory package is not picked', async () => {
        const { result } = mount({ packageBanner: picked(two, null, true) });

        await waitFor(() => expect(result.current.banner).toBeDefined());

        expect(result.current.banner).toMatchObject({
          severity: UsageLimitBannerSeverity.Reached,
          limitText: 'conversationInput.usageBanner.selectPackage',
          reset: undefined,
        });
      });

      it('shows in any mode, whatever the selected model', async () => {
        const { result } = mount({
          deploymentId: 'my-agent',
          spendingLimitsMode: SpendingLimitsMode.Off,
          packageBanner: picked(two, null, true),
        });

        await waitFor(() => expect(result.current.banner).toBeDefined());
      });

      it('shows when the pick names no listed package', async () => {
        const { result } = mount({
          packageBanner: picked(two, 'ORG/gone', true),
        });

        await waitFor(() => expect(result.current.banner).toBeDefined());
        expect(result.current.banner?.limitText).toBe(
          'conversationInput.usageBanner.selectPackage',
        );
      });

      it('outranks a reached token limit', async () => {
        const { result } = mount({
          getDeploymentUsage: vi
            .fn()
            .mockResolvedValue({ dayTokenStats: { used: 100, total: 100 } }),
          packageBanner: picked(two, null, true),
        });

        await waitFor(() => expect(result.current.banner).toBeDefined());
        expect(result.current.banner?.limitText).toBe(
          'conversationInput.usageBanner.selectPackage',
        );
      });

      it('does not show for an empty package list', async () => {
        const { result, getAccountUsage } = mount({
          packageBanner: picked([], null, true),
        });
        await settle(getAccountUsage);

        expect(result.current.banner).toBeUndefined();
      });

      it('does not show when packages are not mandatory', async () => {
        const { result, getAccountUsage } = mount({
          packageBanner: picked(two, null, false),
        });
        await settle(getAccountUsage);

        expect(result.current.banner).toBeUndefined();
      });

      it('does not show without a selected deployment', async () => {
        const { result } = mount({
          deploymentId: undefined,
          packageBanner: picked(two, null, true),
        });

        expect(result.current.banner).toBeUndefined();
      });

      it('disappears once a package is picked', async () => {
        const { result, rerender } = mount({
          packageBanner: picked(two, null, true),
        });
        await waitFor(() => expect(result.current.banner).toBeDefined());

        rerender({ packageBanner: picked(two, 'ORG/a', true) });

        expect(result.current.banner).toBeUndefined();
      });

      it('stays hidden for every deployment once closed', async () => {
        const { result, rerender } = mount({
          packageBanner: picked(two, null, true),
        });
        await waitFor(() => expect(result.current.banner).toBeDefined());
        act(() => result.current.banner?.onClose?.());

        rerender({
          deploymentId: 'claude',
          packageBanner: picked(two, null, true),
        });

        expect(result.current.banner).toBeUndefined();
      });
    });
  });
});
