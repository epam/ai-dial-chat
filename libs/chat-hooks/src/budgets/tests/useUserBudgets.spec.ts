import type { UserBudgetsResponseDto } from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useUserBudgets } from '../useUserBudgets';

const budget = (id: string) =>
  ({ budget: id, costObject: id.split('/')[0] }) as never;

const response = (
  defaultBudget: string | null | undefined,
  ids = ['PRJ/team-a', 'ORG/personal'],
  costObject?: string,
): UserBudgetsResponseDto =>
  ({
    defaultBudget,
    ...(costObject == null ? {} : { costObject }),
    budgetMandatory: true,
    autoBudgetSelection: false,
    budgets: ids.map(budget),
  }) as UserBudgetsResponseDto;

describe('useUserBudgets', () => {
  const getUserBudgets = vi.fn();
  const render = () => renderHook(() => useUserBudgets({ getUserBudgets }));

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads the list and the DIAL Core default on mount', async () => {
    getUserBudgets.mockResolvedValue(response('PRJ/team-a'));

    const { result } = render();
    expect(result.current.isLoading).toBe(true);
    expect(result.current.budgets).toEqual([]);

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.defaultBudget).toBe('PRJ/team-a');
    expect(result.current.budgets.map((entry) => entry.budget)).toEqual([
      'PRJ/team-a',
      'ORG/personal',
    ]);
    expect(result.current.budgetMandatory).toBe(true);
  });

  it.each([null, undefined])(
    'reads a %s default as none',
    async (defaultBudget) => {
      getUserBudgets.mockResolvedValue(response(defaultBudget));

      const { result } = render();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.defaultBudget).toBeNull();
      expect(result.current.budgets).toHaveLength(2);
    },
  );

  it('leaves the list empty when the first load fails', async () => {
    getUserBudgets.mockRejectedValue(new Error('503'));

    const { result } = render();

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.budgets).toEqual([]);
    expect(result.current.defaultBudget).toBeNull();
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

    expect(result.current.defaultBudget).toBe('PRJ/team-a');
    expect(result.current.budgets).toHaveLength(2);
  });

  describe('load state', () => {
    it('reports a loaded first read with no error', async () => {
      getUserBudgets.mockResolvedValue(response('PRJ/team-a'));

      const { result } = render();
      expect(result.current.hasLoaded).toBe(false);
      expect(result.current.loadError).toBeUndefined();

      await waitFor(() => expect(result.current.hasLoaded).toBe(true));
      expect(result.current.loadError).toBeUndefined();
    });

    it('reports a failed first read: not loaded, error set, list empty', async () => {
      const failure = new Error('503');
      getUserBudgets.mockRejectedValue(failure);

      const { result } = render();

      await waitFor(() => expect(result.current.loadError).toBe(failure));
      expect(result.current.hasLoaded).toBe(false);
      expect(result.current.budgets).toEqual([]);
    });

    it('wraps a rejection that is not an Error', async () => {
      getUserBudgets.mockRejectedValue('boom');

      const { result } = render();

      await waitFor(() => expect(result.current.loadError).toBeDefined());
      expect(result.current.loadError).toBeInstanceOf(Error);
      expect(result.current.loadError?.message).toBe('boom');
    });

    it('keeps the list and hasLoaded when a reload fails, and sets the error', async () => {
      getUserBudgets.mockResolvedValueOnce(response('PRJ/team-a'));
      const { result } = render();
      await waitFor(() => expect(result.current.hasLoaded).toBe(true));

      const failure = new Error('503');
      getUserBudgets.mockRejectedValueOnce(failure);
      act(() => result.current.reload());

      await waitFor(() => expect(result.current.loadError).toBe(failure));
      expect(result.current.hasLoaded).toBe(true);
      expect(result.current.budgets).toHaveLength(2);
      expect(result.current.defaultBudget).toBe('PRJ/team-a');
    });

    it('keeps the error while the next read is in flight and clears it when that read succeeds', async () => {
      const failure = new Error('503');
      getUserBudgets.mockRejectedValueOnce(failure);
      const { result } = render();
      await waitFor(() => expect(result.current.loadError).toBe(failure));

      let resolveRead: (value: UserBudgetsResponseDto) => void = () =>
        undefined;
      getUserBudgets.mockImplementationOnce(
        () => new Promise((resolve) => (resolveRead = resolve)),
      );
      act(() => result.current.reload());

      await waitFor(() => expect(result.current.isLoading).toBe(true));
      expect(result.current.loadError).toBe(failure);

      await act(async () => resolveRead(response('PRJ/team-a')));

      await waitFor(() => expect(result.current.hasLoaded).toBe(true));
      expect(result.current.loadError).toBeUndefined();
    });

    it('replaces the error with a new one when the next read fails too', async () => {
      const first = new Error('503');
      const second = new Error('502');
      getUserBudgets.mockRejectedValueOnce(first);
      const { result } = render();
      await waitFor(() => expect(result.current.loadError).toBe(first));

      getUserBudgets.mockRejectedValueOnce(second);
      act(() => result.current.reload());

      await waitFor(() => expect(result.current.loadError).toBe(second));
      expect(result.current.hasLoaded).toBe(false);
    });

    it('forwards the costObject of the response', async () => {
      getUserBudgets.mockResolvedValue(
        response('PRJ/team-a', undefined, 'ORG'),
      );

      const { result } = render();
      expect(result.current.costObject).toBeUndefined();

      await waitFor(() => expect(result.current.costObject).toBe('ORG'));
    });

    it('leaves costObject undefined when the response omits it', async () => {
      getUserBudgets.mockResolvedValue(response('PRJ/team-a'));

      const { result } = render();

      await waitFor(() => expect(result.current.hasLoaded).toBe(true));
      expect(result.current.costObject).toBeUndefined();
    });
  });

  it('picks up a changed default on reload', async () => {
    getUserBudgets.mockResolvedValueOnce(response('PRJ/team-a'));
    const { result } = render();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    getUserBudgets.mockResolvedValueOnce(response(null));
    act(() => result.current.reload());

    await waitFor(() => expect(result.current.defaultBudget).toBeNull());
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
      expect(result.current.defaultBudget).toBe('ORG/personal'),
    );
    await act(async () => resolveFirst(response('PRJ/team-a')));

    expect(result.current.defaultBudget).toBe('ORG/personal');
  });

  describe('generation reports', () => {
    /** Makes the next read hang until the returned resolver is called. */
    const holdNextRead = () => {
      let resolveRead: (value: UserBudgetsResponseDto) => void = () =>
        undefined;
      getUserBudgets.mockImplementationOnce(
        () => new Promise((resolve) => (resolveRead = resolve)),
      );
      return (value: UserBudgetsResponseDto) => resolveRead(value);
    };

    const renderLoaded = async () => {
      getUserBudgets.mockResolvedValue(response('PRJ/team-a'));
      const view = render();
      await waitFor(() => expect(view.result.current.isLoading).toBe(false));
      return view;
    };

    beforeEach(() => {
      getUserBudgets.mockReset();
    });

    it('reads once after reports that arrive during an unrelated reload', async () => {
      const { result } = await renderLoaded();
      const resolveUnrelated = holdNextRead();

      act(() => result.current.reload());
      await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
      act(() => result.current.notifyGenerationCompleted());
      act(() => result.current.notifyGenerationCompleted());
      expect(getUserBudgets).toHaveBeenCalledTimes(2);
      await act(async () => resolveUnrelated(response('PRJ/team-a')));

      await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(3));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(getUserBudgets).toHaveBeenCalledTimes(3);
    });

    it('ends with one trailing read for reports during the read of an earlier one', async () => {
      const { result } = await renderLoaded();
      const resolveReportRead = holdNextRead();

      act(() => result.current.notifyGenerationCompleted());
      await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
      act(() => {
        result.current.notifyGenerationCompleted();
        result.current.notifyGenerationCompleted();
      });
      await act(async () => resolveReportRead(response('PRJ/team-a')));

      await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(3));
      await act(async () => undefined);
      expect(getUserBudgets).toHaveBeenCalledTimes(3);
    });

    it('shares one read between reports made before it starts', async () => {
      const { result } = await renderLoaded();

      act(() => {
        result.current.notifyGenerationCompleted();
        result.current.notifyGenerationCompleted();
      });

      await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
      await act(async () => undefined);
      expect(getUserBudgets).toHaveBeenCalledTimes(2);
    });

    it('reads again after a report once the previous read settled', async () => {
      const { result } = await renderLoaded();

      act(() => result.current.notifyGenerationCompleted());
      await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      act(() => result.current.notifyGenerationCompleted());

      await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(3));
    });
  });

  it('does not update state after unmount', async () => {
    let resolveLoad: (value: UserBudgetsResponseDto) => void = () => undefined;
    getUserBudgets.mockImplementation(
      () => new Promise((resolve) => (resolveLoad = resolve)),
    );
    const { result, unmount } = render();
    unmount();

    await act(async () => resolveLoad(response('PRJ/team-a')));

    expect(result.current.defaultBudget).toBeNull();
  });
  describe('deprecated 1.4.19 members', () => {
    it('keeps selectedBudget equal to defaultBudget', async () => {
      getUserBudgets.mockResolvedValue(response('PRJ/team-a'));
      const { result } = render();

      expect(result.current.selectedBudget).toBeNull();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.selectedBudget).toBe('PRJ/team-a');
      expect(result.current.selectedBudget).toBe(result.current.defaultBudget);
    });

    it('saves the pick through putUserDefaultBudget, shows the stored value and reloads', async () => {
      const putUserDefaultBudget = vi
        .fn()
        .mockResolvedValue({ budget: 'ORG/personal' });
      getUserBudgets
        .mockResolvedValueOnce(response(null))
        .mockResolvedValueOnce(response('ORG/personal'));
      const { result } = renderHook(() =>
        useUserBudgets({ getUserBudgets, putUserDefaultBudget }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      await act(() => result.current.saveDefaultBudget('ORG/personal'));

      expect(putUserDefaultBudget).toHaveBeenCalledWith('ORG/personal');
      expect(result.current.defaultBudget).toBe('ORG/personal');
      expect(result.current.selectedBudget).toBe('ORG/personal');
      await waitFor(() => expect(getUserBudgets).toHaveBeenCalledTimes(2));
    });

    it('rejects and keeps the state when the save fails', async () => {
      const putUserDefaultBudget = vi.fn().mockRejectedValue(new Error('400'));
      getUserBudgets.mockResolvedValue(response('PRJ/team-a'));
      const { result } = renderHook(() =>
        useUserBudgets({ getUserBudgets, putUserDefaultBudget }),
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      await expect(
        act(() => result.current.saveDefaultBudget('ORG/personal')),
      ).rejects.toThrow('400');

      expect(result.current.selectedBudget).toBe('PRJ/team-a');
      expect(getUserBudgets).toHaveBeenCalledTimes(1);
    });

    it('rejects saveDefaultBudget when the host passes no putUserDefaultBudget', async () => {
      getUserBudgets.mockResolvedValue(response('PRJ/team-a'));
      const { result } = render();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      await expect(
        act(() => result.current.saveDefaultBudget('ORG/personal')),
      ).rejects.toThrow('putUserDefaultBudget');

      expect(result.current.defaultBudget).toBe('PRJ/team-a');
    });
  });
});
