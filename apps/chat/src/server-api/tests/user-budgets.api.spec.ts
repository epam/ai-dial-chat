import { afterEach, describe, expect, it, vi } from 'vitest';
import { userApi } from '../api-client';
import { getUserBudgets } from '../user-budgets.api';

describe('user-budgets server-api', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('getUserBudgets delegates to the generated client and returns its response', async () => {
    const response = { defaultBudget: 'PRJ/team-a', budgets: [] };
    const spy = vi
      .spyOn(userApi, 'getUserBudgets')
      .mockResolvedValue(response as never);

    await expect(getUserBudgets()).resolves.toBe(response);
    expect(spy).toHaveBeenCalledOnce();
  });
});
