import { afterEach, describe, expect, it, vi } from 'vitest';
import { userConfigApi } from '../api-client';
import { updateUserConfigBudgets } from '../user-config.api';

describe('user-config server-api', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('updateUserConfigBudgets wraps the body and returns both stored budgets', async () => {
    const spy = vi
      .spyOn(userConfigApi, 'updateUserConfigBudgets')
      .mockResolvedValue({ chat: 'ORG/personal', scheduler: null });

    await expect(
      updateUserConfigBudgets({ chat: 'ORG/personal' }),
    ).resolves.toEqual({ chat: 'ORG/personal', scheduler: null });
    expect(spy).toHaveBeenCalledWith({
      updateBudgetsDto: { chat: 'ORG/personal' },
    });
  });

  it('updateUserConfigBudgets sends null to clear a value', async () => {
    const spy = vi
      .spyOn(userConfigApi, 'updateUserConfigBudgets')
      .mockResolvedValue({ chat: null, scheduler: null });

    await updateUserConfigBudgets({ scheduler: null });

    expect(spy).toHaveBeenCalledWith({ updateBudgetsDto: { scheduler: null } });
  });
});
