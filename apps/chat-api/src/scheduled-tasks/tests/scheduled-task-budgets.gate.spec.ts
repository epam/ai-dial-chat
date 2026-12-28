import { ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../../app-config/feature-flags/feature-key.enum';
import type { SessionUser } from '../../auth/session/session.types';
import type { UserRolesService } from '../../auth/user-roles.service';
import { ScheduledTaskBudgetsGate } from '../scheduled-task-budgets.gate';

const USER = { sub: 'user-1', at: 'token' } as unknown as SessionUser;

const makeGate = (isOn: boolean) => {
  const isEnabled = vi.fn().mockResolvedValue(isOn);
  const gate = new ScheduledTaskBudgetsGate(
    { isEnabled } as unknown as FeatureFlagsService,
    { getRoles: () => ['beta'] } as unknown as UserRolesService,
  );
  return { gate, isEnabled };
};

describe('ScheduledTaskBudgetsGate', () => {
  it('evaluates the budgets flag for the caller', async () => {
    const { gate, isEnabled } = makeGate(true);

    await expect(gate.isEnabled(USER)).resolves.toBe(true);

    expect(isEnabled).toHaveBeenCalledWith(
      FeatureKey.ScheduledTaskBudgetsEnabled,
      expect.objectContaining({ userId: 'user-1', roles: ['beta'] }),
    );
  });

  it('resolves when the flag is on', async () => {
    const { gate } = makeGate(true);

    await expect(gate.assertEnabled(USER)).resolves.toBeUndefined();
  });

  it('refuses with 403 when the flag is off', async () => {
    const { gate } = makeGate(false);

    await expect(gate.assertEnabled(USER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
