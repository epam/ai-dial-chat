import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppConfigService } from '../app-config.service';
import type { CompositeConfigProvider } from '../config-registry/composite-config.provider';
import { FeatureKey } from '../feature-flags/feature-key.enum';
import { ctx, makeService } from './app-config-service.fixtures';
import { createInertManagedRuntime } from './managed-runtime/managed-runtime.fixtures';

describe('AppConfigService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('isEnabled', () => {
    it('returns false when provider returns undefined (fail closed)', async () => {
      const { service } = makeService(async () => undefined);
      const result = await service.isEnabled(FeatureKey.AsrEnabled, ctx);
      expect(result).toBe(false);
    });

    it('returns true when feature is enabled', async () => {
      const { service } = makeService(async () => true);
      const result = await service.isEnabled(FeatureKey.AsrEnabled, ctx);
      expect(result).toBe(true);
    });

    it('returns false when provider throws (fail closed)', async () => {
      const { service } = makeService(async () => {
        throw new Error('provider failure');
      });
      const result = await service.isEnabled(FeatureKey.AsrEnabled, ctx);
      expect(result).toBe(false);
    });

    it('throws BadRequestException for a config-type key', async () => {
      const { service } = makeService(async () => undefined);
      await expect(
        service.isEnabled('asr.modelId' as FeatureKey, ctx),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('resolveValue', () => {
    it('delegates to CompositeConfigProvider', async () => {
      const compositeProvider = {
        resolve: vi.fn(async () => 'test-value'),
      } as unknown as CompositeConfigProvider;
      const service = new AppConfigService(
        compositeProvider,
        {
          get: vi.fn(),
          set: vi.fn(),
        } as never,
        new ConfigService(),
        createInertManagedRuntime(),
      );

      const result = await service.resolveValue('asr.modelId', ctx);

      expect(result).toBe('test-value');
      expect(compositeProvider.resolve).toHaveBeenCalledWith(
        'asr.modelId',
        expect.objectContaining(ctx),
      );
    });
  });

  describe('deployment role gate', () => {
    /*
     * The provider chain selects `true` for every key; only the gate,
     * applied after selection, can turn a feature off.
     */
    const makeGatedService = (held: Record<string, unknown>) => {
      const compositeProvider = {
        resolve: vi.fn(async () => true),
      } as unknown as CompositeConfigProvider;
      const store = new Map<string, unknown>();
      return new AppConfigService(
        compositeProvider,
        {
          get: vi.fn(async (key: string) => store.get(key)),
          set: vi.fn(async (key: string, value: unknown) => {
            store.set(key, value);
          }),
        } as never,
        new ConfigService(held),
        createInertManagedRuntime(),
      );
    };
    const restricted = { SCHEDULED_TASKS_ENABLED_ROLES: ['beta'] };

    it.each([
      ['allowed', { ...ctx, userId: 'u1', roles: ['beta'] }, true],
      ['restricted', { ...ctx, userId: 'u2', roles: ['staff'] }, false],
      ['anonymous', ctx, false],
    ])(
      'applies the gate to a %s caller on every resolution path',
      async (_name, context, expected) => {
        const service = makeGatedService(restricted);

        expect(
          await service.isEnabled(FeatureKey.ScheduledTasksEnabled, context),
        ).toBe(expected);
        expect(
          await service.resolveValue('features.scheduledTasksEnabled', context),
        ).toBe(expected);
        expect(
          (await service.getClientConfig(context)).features
            .scheduledTasksEnabled,
        ).toBe(expected);
      },
    );

    it('returns the selected value for every caller when no restriction is configured', async () => {
      const service = makeGatedService({});

      expect(
        await service.isEnabled(FeatureKey.ScheduledTasksEnabled, ctx),
      ).toBe(true);
      expect(
        await service.isEnabled(FeatureKey.ScheduledTasksEnabled, {
          ...ctx,
          roles: ['staff'],
        }),
      ).toBe(true);
    });

    it('treats an empty role list as unrestricted', async () => {
      const service = makeGatedService({ SCHEDULED_TASKS_ENABLED_ROLES: [] });

      expect(
        await service.isEnabled(FeatureKey.ScheduledTasksEnabled, ctx),
      ).toBe(true);
    });

    it('gates only the feature that declares the roles variable', async () => {
      const service = makeGatedService(restricted);

      expect(await service.isEnabled(FeatureKey.ProjectsEnabled, ctx)).toBe(
        true,
      );
      expect(await service.resolveValue('asr.modelId', ctx)).toBe(true);
    });
  });
});
