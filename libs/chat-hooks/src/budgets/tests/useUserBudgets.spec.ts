import type { UserBudgetsResponseDto } from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUserBudgets } from '../useUserBudgets';

const budget = (id: string) =>
  ({ budget: id, costObject: id.split('/')[0] }) as never;

const response = (
  defaultBudget: string | null | undefined,
  ids = ['PRJ/team-a', 'ORG/personal'],
): UserBudgetsResponseDto =>
  ({
    defaultBudget,
    budgetMandatory: true,
    autoBudgetSelection: false,
    budgets: ids.map(budget),
  }) as UserBudgetsResponseDto;

describe('useUserBudgets', () => {
  const getUserBudgets = vi.fn();
  const putUserDefaultBudget = vi.fn();
  const render = () =>
    renderHook(() => useUserBudgets({ getUserBudgets, putUserDefaultBudget }));

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads the list and the pick on mount', async () => {
    getUserBudgets.mockResolvedValue(response('PRJ/team-a'));

    const { result } = render();
    expect(result.current.isLoading).toBe(true);
    expect(result.current.budgets).toEqual([]);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.selectedBudget).toBe('PRJ/team-a');
    expect(result.current.budgets.map((entry) => entry.budget)).toEqual([
      'PRJ/team-a',
      'ORG/personal',
    ]);
    expect(result.current.budgetMandatory).toBe(true);
    expect(result.current.autoBudgetSelection).toBe(false);
  });

  it.each([null, undefined])(
    'reads a %s default as no pick',
    async (defaultBudget) => {
      getUserBudgets.mockResolvedValue(response(defaultBudget));

      const { result } = render();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedBudget).toBeNull();
      expect(result.current.budgets).toHaveLength(2);
    },
  );

  it('leaves the list empty when the first load fails', async () => {
    getUserBudgets.mockRejectedValue(new Error('503'));

    const { result } = render();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.budgets).toEqual([]);
    expect(result.current.selectedBudget).toBeNull();
    expect(result.current.budgetMandatory).toBe(false);
  });

  it('keeps the last value when a reload fails', async () => {
    getUserBudgets.mockResolvedValueOnce(response('PRJ/team-a'));
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    getUserBudgets.mockRejectedValueOnce(new Error('503'));
    act(() => result.current.reload());
    await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.selectedBudget).toBe('PRJ/team-a');
    expect(result.current.budgets).toHaveLength(2);
  });

  it('picks up a changed pick on reload', async () => {
    getUserBudgets.mockResolvedValueOnce(response('PRJ/team-a'));
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    getUserBudgets.mockResolvedValueOnce(response(null));
    act(() => result.current.reload());

    await waitFor(() => expect(result.current.selectedBudget).toBeNull());
  });

  it('ignores a slow older read once a newer one was started', async () => {
    let resolveFirst: (value: UserBudgetsResponseDto) => void = () => undefined;
    getUserBudgets.mockImplementationOnce(
      () => new Promise((resolve) => (resolveFirst = resolve)),
    );
    getUserBudgets.mockResolvedValueOnce(response('ORG/personal'));
    const { result } = render();

    act(() => result.current.reload());
    await waitFor(() =>
      expect(result.current.selectedBudget).toBe('ORG/personal'),
    );
    await act(async () => resolveFirst(response('PRJ/team-a')));

    expect(result.current.selectedBudget).toBe('ORG/personal');
  });

  it('does not update state after unmount', async () => {
    let resolveLoad: (value: UserBudgetsResponseDto) => void = () => undefined;
    getUserBudgets.mockImplementation(
      () => new Promise((resolve) => (resolveLoad = resolve)),
    );
    const { result, unmount } = render();
    unmount();

    await act(async () => resolveLoad(response('PRJ/team-a')));

    expect(result.current.selectedBudget).toBeNull();
  });

  it('saves the pick, shows the stored value and reloads', async () => {
    getUserBudgets
      .mockResolvedValueOnce(response(null))
      .mockResolvedValueOnce(response('ORG/personal'));
    putUserDefaultBudget.mockResolvedValue({ budget: 'ORG/personal' });
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.saveDefaultBudget('ORG/personal'));

    expect(putUserDefaultBudget).toHaveBeenCalledWith('ORG/personal');
    expect(result.current.selectedBudget).toBe('ORG/personal');
    await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
  });

  it('rejects and keeps the state when the save fails', async () => {
    getUserBudgets.mockResolvedValue(response('PRJ/team-a'));
    putUserDefaultBudget.mockRejectedValue(new Error('400'));
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await expect(
      act(() => result.current.saveDefaultBudget('ORG/personal')),
    ).rejects.toThrow('400');

    expect(result.current.selectedBudget).toBe('PRJ/team-a');
    expect(getUserBudgets).toHaveBeenCalledTimes(1);
  });
});
