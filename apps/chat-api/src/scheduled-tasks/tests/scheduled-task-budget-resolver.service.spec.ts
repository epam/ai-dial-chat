import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ScheduledTaskBudgetResolverService } from '../scheduled-task-budget-resolver.service';
import { ScheduledTaskErrorCode } from '../types/scheduled-task-error-code.enum';
import { makeUserBudgets } from './scheduled-tasks.fixtures';

const HELD = ['PRJ/team-a', 'ORG/personal'];

const setup = (held: string[] = HELD, defaultBudget: string | null = null) => {
  const userBudgets = makeUserBudgets(held, defaultBudget);
  return {
    userBudgets,
    resolver: new ScheduledTaskBudgetResolverService(userBudgets as never),
  };
};

describe('ScheduledTaskBudgetResolverService', () => {
  describe('Default', () => {
    it('resolves to the stored tasks default when the caller holds it', async () => {
      const { resolver } = setup(HELD, 'ORG/personal');

      expect(
        await resolver.resolveForWrite('token', null, 'PRJ/team-a'),
      ).toEqual({ budget: 'PRJ/team-a', followsDefault: true });
    });

    it('falls back to the Core default when no tasks default is stored', async () => {
      const { resolver } = setup(HELD, 'ORG/personal');

      expect(await resolver.resolveForWrite('token', undefined)).toEqual({
        budget: 'ORG/personal',
        followsDefault: true,
      });
    });

    it('falls back to the Core default when the stored default is revoked', async () => {
      const { resolver } = setup(HELD, 'ORG/personal');

      expect(await resolver.resolveForWrite('token', null, 'PRJ/old')).toEqual({
        budget: 'ORG/personal',
        followsDefault: true,
      });
    });

    it('resolves to nothing when no default is stored or set in Core', async () => {
      const { resolver } = setup(HELD, null);

      expect(await resolver.resolveForWrite('token', null)).toEqual({
        budget: undefined,
        followsDefault: true,
      });
    });

    it('ignores a Core default the caller does not hold', async () => {
      const { resolver } = setup(['PRJ/team-a'], 'ORG/personal');

      expect(await resolver.resolveForWrite('token', null)).toEqual({
        budget: undefined,
        followsDefault: true,
      });
    });
  });

  describe('explicit budget', () => {
    it('returns a held budget as explicit', async () => {
      const { resolver, userBudgets } = setup();

      expect(await resolver.resolveForWrite('token', 'PRJ/team-a')).toEqual({
        budget: 'PRJ/team-a',
        followsDefault: false,
      });
      expect(userBudgets.getUserBudgets).toHaveBeenCalledWith('token');
    });

    it('refuses a budget the caller does not hold', async () => {
      const { resolver } = setup();

      const result = resolver.resolveForWrite('token', 'PRJ/other');

      await expect(result).rejects.toBeInstanceOf(BadRequestException);
      await expect(result).rejects.toMatchObject({
        response: {
          code: ScheduledTaskErrorCode.BudgetNotHeld,
          field: 'budget',
        },
      });
    });
  });

  it('propagates a DIAL Core failure', async () => {
    const { resolver, userBudgets } = setup();
    userBudgets.getUserBudgets.mockRejectedValue(new BadGatewayException());

    await expect(
      resolver.resolveForWrite('token', null),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
