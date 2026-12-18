import { describe, expect, it, vi } from 'vitest';
import { sendTaskBudgetPayloads } from '../scheduled-task-budgets';

const answer = (
  overrides: Partial<{
    defaultBudget: string | null;
    updated: string[];
    failed: { id: string; code: string }[];
  }> = {},
) => ({
  defaultBudget: null,
  syncPending: false,
  updated: [],
  failed: [],
  ...overrides,
});

describe('sendTaskBudgetPayloads', () => {
  it('sends the requests in order and merges what they achieved', async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce(
        answer({ defaultBudget: 'PRJ/team-a', updated: ['t1'] }),
      )
      .mockResolvedValueOnce(
        answer({
          defaultBudget: 'PRJ/team-a',
          updated: ['t2'],
          failed: [{ id: 't3', code: 'upstreamError' }],
        }),
      );

    const outcome = await sendTaskBudgetPayloads(save, [
      { defaultBudget: 'PRJ/team-a', tasks: [{ id: 't1', budget: null }] },
      { tasks: [{ id: 't2', budget: null }] },
    ]);

    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[0][0]).toEqual({
      defaultBudget: 'PRJ/team-a',
      tasks: [{ id: 't1', budget: null }],
    });
    expect(outcome).toEqual({
      updated: ['t1', 't2'],
      failed: [{ id: 't3', code: 'upstreamError' }],
      defaultBudget: 'PRJ/team-a',
    });
  });

  it('stops at the first request that throws, keeping what earlier ones achieved', async () => {
    const failure = new Error('502');
    const save = vi
      .fn()
      .mockResolvedValueOnce(answer({ updated: ['t1'] }))
      .mockRejectedValueOnce(failure);

    const outcome = await sendTaskBudgetPayloads(save, [{}, {}, {}]);

    expect(save).toHaveBeenCalledTimes(2);
    expect(outcome.updated).toEqual(['t1']);
    expect(outcome.error).toBe(failure);
  });

  it('answers an empty outcome when there is nothing to send', async () => {
    const save = vi.fn();

    expect(await sendTaskBudgetPayloads(save, [])).toEqual({
      updated: [],
      failed: [],
      defaultBudget: undefined,
    });
    expect(save).not.toHaveBeenCalled();
  });
});
