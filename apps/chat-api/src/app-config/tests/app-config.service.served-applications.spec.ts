import { BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { makeService } from './app-config-service.fixtures';

describe('AppConfigService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('getClientConfig', () => {
    describe('served application identifiers', () => {
      const makeServing = (servedAppIds?: string[]) =>
        makeService(async () => undefined, undefined, undefined, servedAppIds);

      it.each([undefined, []])(
        'serves only ai-dial-chat when the list is %j',
        async (servedAppIds) => {
          const { service, cacheManager, compositeProvider } =
            makeServing(servedAppIds);

          await expect(
            service.getClientConfig({ appId: 'ai-dial-chat' }),
          ).resolves.toMatchObject({ appId: 'ai-dial-chat' });
          cacheManager.get.mockClear();
          vi.mocked(compositeProvider.resolve).mockClear();

          await expect(
            service.getClientConfig({ appId: 'launchpad' }),
          ).rejects.toThrow(new BadRequestException('Unknown appId'));
          expect(cacheManager.get).not.toHaveBeenCalled();
          expect(compositeProvider.resolve).not.toHaveBeenCalled();
        },
      );

      it('rejects an unlisted identifier before the cache lookup', async () => {
        const { service, cacheManager } = makeServing([
          'launchpad',
          'ai-dial-chat',
        ]);

        await expect(
          service.getClientConfig({ appId: 'models-garden' }),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(cacheManager.get).not.toHaveBeenCalled();
        expect(cacheManager.set).not.toHaveBeenCalled();
      });

      it('returns the same values to every served identifier, each echoing its own appId', async () => {
        const { service, cacheManager } = makeServing([
          'launchpad',
          'ai-dial-chat',
        ]);
        const context = { userId: 'user-1', roles: ['viewer'] };

        const launchpad = await service.getClientConfig({
          ...context,
          appId: 'launchpad',
        });
        const chat = await service.getClientConfig({
          ...context,
          appId: 'ai-dial-chat',
        });

        expect(launchpad.appId).toBe('launchpad');
        expect(chat.appId).toBe('ai-dial-chat');
        expect(launchpad.features).toEqual(chat.features);
        expect(launchpad.config).toEqual(chat.config);
        expect(cacheManager.set.mock.calls.map(([key]) => key)).toEqual([
          'app-config:client:launchpad:user:user-1:roles:viewer',
          'app-config:client:ai-dial-chat:user:user-1:roles:viewer',
        ]);
      });
    });
  });
});
