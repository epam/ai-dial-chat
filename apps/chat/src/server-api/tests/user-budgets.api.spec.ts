import { afterEach, describe, expect, it, vi } from 'vitest';
import { userApi } from '../api-client';
import { getUserBudgets, putUserDefaultBudget } from '../user-budgets.api';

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

  it('putUserDefaultBudget sends the budget in the request body', async () => {
    const spy = vi
      .spyOn(userApi, 'putUserDefaultBudget')
      .mockResolvedValue({ budget: 'PRJ/team-a' });

    await expect(putUserDefaultBudget('PRJ/team-a')).resolves.toEqual({
      budget: 'PRJ/team-a',
    });
    expect(spy).toHaveBeenCalledWith({
      updateDefaultBudgetRequestDto: { budget: 'PRJ/team-a' },
    });
  });

  it('putUserDefaultBudget sends null to clear the default', async () => {
    const spy = vi
      .spyOn(userApi, 'putUserDefaultBudget')
      .mockResolvedValue({ budget: null });

    await putUserDefaultBudget(null);

    expect(spy).toHaveBeenCalledWith({
      updateDefaultBudgetRequestDto: { budget: null },
    });
  });
});
