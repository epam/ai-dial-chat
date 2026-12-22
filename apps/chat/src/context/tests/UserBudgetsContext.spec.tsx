import { act, renderHook, waitFor } from '@testing-library/react';
import type { FC, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getSelectedBudget,
  setSelectedBudget,
} from '../../server-api/budget-header';
import { getUserBudgets } from '../../server-api/user-budgets.api';
import { UserConfigStatus } from '../../types/user-config-status';
import {
  UserBudgetsProvider,
  useUserBudgetsContext,
} from '../UserBudgetsContext';

vi.mock('../../server-api/user-budgets.api', () => ({
  getUserBudgets: vi.fn(),
}));

const config = vi.hoisted(() => ({
  value: {
    chatBudget: null as string | null,
    schedulerBudget: null as string | null,
    status: 'ready',
  },
}));
vi.mock('../UserConfigContext', () => ({
  useUserConfig: () => config.value,
}));

const response = (defaultBudget: string | null, costObject?: string) => ({
  defaultBudget,
  ...(costObject == null ? {} : { costObject }),
  budgetMandatory: true,
  autoBudgetSelection: false,
  budgets: [{ budget: 'PRJ/team-a' }, { budget: 'ORG/personal' }],
});

const wrapper: FC<{ children: ReactNode }> = ({ children }) => (
  <UserBudgetsProvider>{children}</UserBudgetsProvider>
);

const renderContext = () =>
  renderHook(() => useUserBudgetsContext(), { wrapper });

describe('UserBudgetsContext', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    config.value = {
      chatBudget: null,
      schedulerBudget: null,
      status: UserConfigStatus.Ready,
    };
    vi.mocked(getUserBudgets).mockResolvedValue(
      response('PRJ/team-a') as never,
    );
  });

  afterEach(() => setSelectedBudget(null));

  it('loads the packages at startup and mirrors the Chats budget for transports', async () => {
    const { result } = renderContext();

    await waitFor(() =>
      expect(result.current.selectedBudget).toBe('PRJ/team-a'),
    );
    expect(result.current.budgets).toHaveLength(2);
    expect(result.current.budgetMandatory).toBe(true);
    expect(getSelectedBudget()).toBe('PRJ/team-a');
  });

  it('exposes the costObject and the load state', async () => {
    vi.mocked(getUserBudgets).mockResolvedValue(
      response('PRJ/team-a', 'ORG') as never,
    );

    const { result } = renderContext();
    expect(result.current.hasLoaded).toBe(false);
    expect(result.current.loadError).toBeUndefined();
    expect(result.current.costObject).toBeUndefined();

    await waitFor(() => expect(result.current.hasLoaded).toBe(true));
    expect(result.current.costObject).toBe('ORG');
    expect(result.current.loadError).toBeUndefined();
  });

  it('leaves no package state after a startup failure and exposes the error', async () => {
    const failure = new Error('503');
    vi.mocked(getUserBudgets).mockRejectedValue(failure);

    const { result } = renderContext();

    await waitFor(() => expect(result.current.loadError).toBe(failure));
    expect(result.current.hasLoaded).toBe(false);
    expect(result.current.budgets).toEqual([]);
    expect(result.current.selectedBudget).toBeNull();
    expect(result.current.budgetMandatory).toBe(false);
    expect(result.current.costObject).toBeUndefined();
    expect(getSelectedBudget()).toBeNull();
  });

  it('keeps the startup error while the next read is in flight and clears it once that read succeeds', async () => {
    const failure = new Error('503');
    vi.mocked(getUserBudgets).mockRejectedValueOnce(failure);
    const { result } = renderContext();
    await waitFor(() => expect(result.current.loadError).toBe(failure));

    let resolveRead: (value: never) => void = () => undefined;
    vi.mocked(getUserBudgets).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve as (value: never) => void;
        }),
    );
    act(() => result.current.reload());
    await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));

    expect(result.current.loadError).toBe(failure);
    expect(result.current.hasLoaded).toBe(false);

    await act(async () => resolveRead(response('PRJ/team-a') as never));

    await waitFor(() => expect(result.current.hasLoaded).toBe(true));
    expect(result.current.loadError).toBeUndefined();
  });

  it('clears the transport mirror when the pick is null', async () => {
    vi.mocked(getUserBudgets).mockResolvedValue(response(null) as never);

    const { result } = renderContext();

    await waitFor(() => expect(result.current.budgets).toHaveLength(2));
    expect(result.current.selectedBudget).toBeNull();
    expect(getSelectedBudget()).toBeNull();
  });

  it('clears the transport mirror on unmount', async () => {
    const { result, unmount } = renderContext();
    await waitFor(() => expect(getSelectedBudget()).toBe('PRJ/team-a'));
    expect(result.current.budgets).toHaveLength(2);

    unmount();

    expect(getSelectedBudget()).toBeNull();
  });

  it('causes one reload for two overlapping notifications', async () => {
    const { result } = renderContext();
    await waitFor(() => expect(result.current.budgets).toHaveLength(2));
    expect(getUserBudgets).toHaveBeenCalledTimes(1);

    act(() => {
      result.current.notifyGenerationCompleted();
      result.current.notifyGenerationCompleted();
    });
    await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
    await act(async () => undefined);

    expect(getUserBudgets).toHaveBeenCalledTimes(2);
  });

  it('reads once more when a notification arrives while a reload is in flight', async () => {
    const { result } = renderContext();
    await waitFor(() => expect(result.current.budgets).toHaveLength(2));
    let resolveInFlight: (value: never) => void = () => undefined;
    vi.mocked(getUserBudgets).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInFlight = resolve as (value: never) => void;
        }),
    );

    act(() => result.current.notifyGenerationCompleted());
    await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
    act(() => {
      result.current.notifyGenerationCompleted();
      result.current.notifyGenerationCompleted();
    });
    await act(async () => resolveInFlight(response('PRJ/team-a') as never));

    await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(3));
    await act(async () => undefined);
    expect(getUserBudgets).toHaveBeenCalledTimes(3);
  });

  it('accepts a new notification once the previous reload settled', async () => {
    const { result } = renderContext();
    await waitFor(() => expect(result.current.budgets).toHaveLength(2));

    act(() => result.current.notifyGenerationCompleted());
    await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    act(() => result.current.notifyGenerationCompleted());

    await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(3));
  });

  describe('the Chats budget', () => {
    it('is the user config budget while the user holds it, and DIAL Core default stays visible', async () => {
      config.value = { ...config.value, chatBudget: 'ORG/personal' };

      const { result } = renderContext();

      await waitFor(() =>
        expect(result.current.selectedBudget).toBe('ORG/personal'),
      );
      expect(result.current.defaultBudget).toBe('PRJ/team-a');
      expect(getSelectedBudget()).toBe('ORG/personal');
    });

    it('is DIAL Core default when the user config holds none', async () => {
      const { result } = renderContext();

      await waitFor(() =>
        expect(result.current.selectedBudget).toBe('PRJ/team-a'),
      );
    });

    it('falls back to DIAL Core default when the stored budget is no longer held', async () => {
      config.value = { ...config.value, chatBudget: 'PRJ/old' };

      const { result } = renderContext();

      await waitFor(() =>
        expect(result.current.selectedBudget).toBe('PRJ/team-a'),
      );
    });

    it('is null and sends no header when neither the user config nor DIAL Core has one', async () => {
      vi.mocked(getUserBudgets).mockResolvedValue(response(null) as never);

      const { result } = renderContext();

      await waitFor(() => expect(result.current.hasLoaded).toBe(true));
      expect(result.current.selectedBudget).toBeNull();
      expect(getSelectedBudget()).toBeNull();
    });

    it('is pending, with no header, until the user config has loaded', async () => {
      config.value = {
        chatBudget: 'ORG/personal',
        schedulerBudget: null,
        status: UserConfigStatus.Loading,
      };
      const { result, rerender } = renderContext();

      await waitFor(() => expect(result.current.hasLoaded).toBe(true));
      expect(result.current.isAssignmentsPending).toBe(true);
      expect(result.current.selectedBudget).toBeNull();
      expect(getSelectedBudget()).toBeNull();

      config.value = { ...config.value, status: UserConfigStatus.Ready };
      rerender();

      expect(result.current.isAssignmentsPending).toBe(false);
      expect(result.current.selectedBudget).toBe('ORG/personal');
      expect(getSelectedBudget()).toBe('ORG/personal');
    });

    it('is pending until the budget list has loaded', async () => {
      const { result } = renderContext();

      expect(result.current.isAssignmentsPending).toBe(true);
      expect(result.current.selectedBudget).toBeNull();
      await waitFor(() =>
        expect(result.current.isAssignmentsPending).toBe(false),
      );
    });

    it('follows a saved user config budget without reading the list again', async () => {
      const { result, rerender } = renderContext();
      await waitFor(() =>
        expect(result.current.selectedBudget).toBe('PRJ/team-a'),
      );

      config.value = { ...config.value, chatBudget: 'ORG/personal' };
      rerender();

      expect(result.current.selectedBudget).toBe('ORG/personal');
      expect(getSelectedBudget()).toBe('ORG/personal');
      expect(getUserBudgets).toHaveBeenCalledTimes(1);
    });
  });

  describe('the Scheduled tasks default', () => {
    it('is the user config budget while the user holds it', async () => {
      config.value = { ...config.value, schedulerBudget: 'ORG/personal' };

      const { result } = renderContext();

      await waitFor(() =>
        expect(result.current.tasksDefaultBudget).toBe('ORG/personal'),
      );
    });

    it.each([null, 'PRJ/old'])(
      'falls back to DIAL Core default when the stored one is %s',
      async (schedulerBudget) => {
        config.value = { ...config.value, schedulerBudget };

        const { result } = renderContext();

        await waitFor(() =>
          expect(result.current.tasksDefaultBudget).toBe('PRJ/team-a'),
        );
      },
    );

    it('is null when neither resolves', async () => {
      vi.mocked(getUserBudgets).mockResolvedValue(response(null) as never);

      const { result } = renderContext();

      await waitFor(() => expect(result.current.hasLoaded).toBe(true));
      expect(result.current.tasksDefaultBudget).toBeNull();
    });

    it('does not change the Chats budget', async () => {
      config.value = { ...config.value, schedulerBudget: 'ORG/personal' };

      const { result } = renderContext();

      await waitFor(() =>
        expect(result.current.selectedBudget).toBe('PRJ/team-a'),
      );
    });
  });

  it('throws outside the provider', () => {
    expect(() => renderHook(() => useUserBudgetsContext())).toThrow(
      'useUserBudgetsContext must be used within a UserBudgetsProvider',
    );
  });
});
