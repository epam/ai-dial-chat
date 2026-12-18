import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { ScheduledTaskBudgetResolverService } from '../scheduled-task-budget-resolver.service';
import { ScheduledTaskErrorCode } from '../types/scheduled-task-error-code.enum';
import { makeUserBudgets, makeUserConfig } from './scheduled-tasks.fixtures';

const HELD = ['PRJ/team-a', 'ORG/personal'];

const setup = (
  held: string[] = HELD,
  coreDefault: string | null = null,
  storedDefault: string | null = null,
) => {
  const userBudgets = makeUserBudgets(held, coreDefault);
  const userConfig = makeUserConfig(storedDefault);
  return {
    userBudgets,
    userConfig,
    resolver: new ScheduledTaskBudgetResolverService(
      userBudgets as never,
      userConfig as never,
    ),
  };
};

describe('ScheduledTaskBudgetResolverService', () => {
  describe('Default', () => {
    it('resolves to the stored tasks default when the caller holds it', async () => {
      const { resolver, userConfig } = setup(
        HELD,
        'ORG/personal',
        'PRJ/team-a',
      );

      expect(await resolver.resolveForWrite('token', 'bucket', null)).toEqual({
        budget: 'PRJ/team-a',
        followsDefault: true,
      });
      expect(userConfig.readConfig).toHaveBeenCalledWith('token', 'bucket');
    });

    it('falls back to the Core default when no tasks default is stored', async () => {
      const { resolver } = setup(HELD, 'ORG/personal');

      expect(
        await resolver.resolveForWrite('token', 'bucket', undefined),
      ).toEqual({ budget: 'ORG/personal', followsDefault: true });
    });

    it('falls back to the Core default when the stored default is revoked', async () => {
      const { resolver } = setup(HELD, 'ORG/personal', 'PRJ/old');

      expect(await resolver.resolveForWrite('token', 'bucket', null)).toEqual({
        budget: 'ORG/personal',
        followsDefault: true,
      });
    });

    it('resolves to nothing when no default is stored or set in Core', async () => {
      const { resolver } = setup(HELD, null);

      expect(await resolver.resolveForWrite('token', 'bucket', null)).toEqual({
        budget: undefined,
        followsDefault: true,
      });
    });

    it('ignores a Core default the caller does not hold', async () => {
      const { resolver } = setup(['PRJ/team-a'], 'ORG/personal');

      expect(await resolver.resolveForWrite('token', 'bucket', null)).toEqual({
        budget: undefined,
        followsDefault: true,
      });
    });
  });

  describe('explicit budget', () => {
    it('returns a held budget as explicit without reading the user config', async () => {
      const { resolver, userBudgets, userConfig } = setup();

      expect(
        await resolver.resolveForWrite('token', 'bucket', 'PRJ/team-a'),
      ).toEqual({ budget: 'PRJ/team-a', followsDefault: false });
      expect(userBudgets.getUserBudgets).toHaveBeenCalledWith('token');
      expect(userConfig.readConfig).not.toHaveBeenCalled();
    });

    it('refuses a budget the caller does not hold', async () => {
      const { resolver } = setup();

      const result = resolver.resolveForWrite('token', 'bucket', 'PRJ/other');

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
      resolver.resolveForWrite('token', 'bucket', null),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('propagates a user-config read failure when Default has to be resolved', async () => {
    const { resolver, userConfig } = setup();
    userConfig.readConfig.mockRejectedValue(new BadGatewayException());

    await expect(
      resolver.resolveForWrite('token', 'bucket', null),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
