import { createSDK } from '@epam/ai-dial-typescript-sdk';
import {
  BadGatewayException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import { DeploymentType } from '../../dto/deployment-type';
import { DeploymentsDetailsService } from '../deployments-details.service';
import {
  configWith,
  errResponse,
  makeService,
  okResponse,
} from './deployments-details.fixtures';

describe('DeploymentsDetailsService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getDeploymentConfiguration', () => {
    const schema = { type: 'object', title: 'StatGPT Config', properties: {} };

    it('returns configuration schema from upstream on cache miss', async () => {
      const { service } = makeService();
      vi.spyOn(
        service['dialClient'].client,
        'configurationDeployment',
      ).mockResolvedValue(okResponse(schema));

      const result = await service.getDeploymentConfiguration(
        'statgpt',
        'user-123',
        'token',
      );
      expect(result).toEqual(schema);
    });

    it('forwards Authorization header to DIAL Core', async () => {
      const { service } = makeService();
      const spy = vi
        .spyOn(service['dialClient'].client, 'configurationDeployment')
        .mockResolvedValue(okResponse(schema));

      await service.getDeploymentConfiguration(
        'statgpt',
        'user-123',
        'my-token',
      );
      expect(spy).toHaveBeenCalledWith(
        'statgpt',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-token',
          }),
        }),
      );
    });

    it('encodes each deployment path segment before calling DIAL Core', async () => {
      const { service } = makeService();
      const spy = vi
        .spyOn(service['dialClient'].client, 'configurationDeployment')
        .mockResolvedValue(okResponse(schema));

      await service.getDeploymentConfiguration(
        'applications/bucket/My%20App#1',
        'user-123',
        'token',
      );

      expect(spy).toHaveBeenCalledWith(
        'applications/bucket/My%20App%231',
        expect.any(Object),
      );
    });

    it('returns cached value and skips upstream on cache hit', async () => {
      const { service, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(schema);
      const spy = vi.spyOn(
        service['dialClient'].client,
        'configurationDeployment',
      );

      const result = await service.getDeploymentConfiguration(
        'statgpt',
        'user-123',
        'token',
      );
      expect(result).toEqual(schema);
      expect(spy).not.toHaveBeenCalled();
    });

    it('stores result in cache with 60 s TTL on success', async () => {
      const { service, cacheManager } = makeService();
      vi.spyOn(
        service['dialClient'].client,
        'configurationDeployment',
      ).mockResolvedValue(okResponse(schema));

      await service.getDeploymentConfiguration('statgpt', 'user-123', 'token');
      expect(cacheManager.set).toHaveBeenCalledWith(
        'deployments:configuration:user-123:statgpt',
        schema,
        60 * 1000,
      );
    });

    it('throws NotFoundException on upstream 404', async () => {
      const { service } = makeService();
      vi.spyOn(
        service['dialClient'].client,
        'configurationDeployment',
      ).mockResolvedValue(errResponse(404));
      await expect(
        service.getDeploymentConfiguration('unknown', 'user-123', 'token'),
      ).rejects.toThrow(NotFoundException);
    });

    it('does not cache an upstream error outcome and refetches on the next call', async () => {
      const { service, cacheManager, sdkClient } = makeService();
      sdkClient.configurationDeployment
        .mockResolvedValueOnce(errResponse(404))
        .mockResolvedValueOnce(okResponse(schema));

      await expect(
        service.getDeploymentConfiguration('statgpt', 'user-123', 'token'),
      ).rejects.toThrow(NotFoundException);
      expect(cacheManager.set).not.toHaveBeenCalled();

      const result = await service.getDeploymentConfiguration(
        'statgpt',
        'user-123',
        'token',
      );
      expect(result).toEqual(schema);
      expect(sdkClient.configurationDeployment).toHaveBeenCalledTimes(2);
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { service } = makeService();
      vi.spyOn(
        service['dialClient'].client,
        'configurationDeployment',
      ).mockRejectedValue(new TypeError('fetch failed'));
      await expect(
        service.getDeploymentConfiguration('statgpt', 'user-123', 'token'),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('throws BadGatewayException on upstream 5xx', async () => {
      const { service } = makeService();
      vi.spyOn(
        service['dialClient'].client,
        'configurationDeployment',
      ).mockResolvedValue(errResponse(502));
      await expect(
        service.getDeploymentConfiguration('statgpt', 'user-123', 'token'),
      ).rejects.toThrow(BadGatewayException);
    });
  });

  describe('getDeploymentLimits', () => {
    const mockLimits = {
      dayTokenStats: { total: 10000, used: 4000 },
      dayCostStats: { total: 100, used: 10 },
    };

    it('returns limits from upstream', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentLimits.mockResolvedValue(okResponse(mockLimits));

      const result = await service.getDeploymentLimits('gpt-4o', 'token');
      expect(result).toEqual(mockLimits);
    });

    it('forwards Authorization header to DIAL Core', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentLimits.mockResolvedValue(okResponse(mockLimits));

      await service.getDeploymentLimits('gpt-4o', 'my-token');
      expect(sdkClient.getDeploymentLimits).toHaveBeenCalledWith(
        'gpt-4o',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-token',
          }),
        }),
      );
    });

    it('encodes each deployment path segment before calling DIAL Core', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentLimits.mockResolvedValue(okResponse(mockLimits));

      await service.getDeploymentLimits(
        'applications/bucket/My%20App#1',
        'token',
      );

      expect(sdkClient.getDeploymentLimits).toHaveBeenCalledWith(
        'applications/bucket/My%20App%231',
        expect.any(Object),
      );
    });

    it('does not use cache — two calls invoke upstream twice', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      sdkClient.getDeploymentLimits.mockResolvedValue(okResponse(mockLimits));

      await service.getDeploymentLimits('gpt-4o', 'token');
      await service.getDeploymentLimits('gpt-4o', 'token');

      expect(sdkClient.getDeploymentLimits).toHaveBeenCalledTimes(2);
      expect(cacheManager.get).not.toHaveBeenCalledWith(
        expect.stringContaining('limits'),
      );
    });

    it('throws NotFoundException on upstream 404', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentLimits.mockResolvedValue(errResponse(404));
      await expect(
        service.getDeploymentLimits('unknown', 'token'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentLimits.mockRejectedValue(
        new TypeError('fetch failed'),
      );
      await expect(
        service.getDeploymentLimits('gpt-4o', 'token'),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('throws BadGatewayException on upstream 5xx', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentLimits.mockResolvedValue(errResponse(502));
      await expect(
        service.getDeploymentLimits('gpt-4o', 'token'),
      ).rejects.toThrow(BadGatewayException);
    });
  });

  describe('getDeploymentUsage', () => {
    const mockUsage = {
      dayTokenStats: { total: 10000, used: 4000 },
      dayCostStats: { total: 2 ** 63, used: 0.03 },
    };

    it('returns usage from upstream', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentUsage.mockResolvedValue(okResponse(mockUsage));

      const result = await service.getDeploymentUsage('gpt-4o', 'token');
      expect(result).toEqual(mockUsage);
    });

    it('forwards Authorization header and encodes the deployment path', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentUsage.mockResolvedValue(okResponse(mockUsage));

      await service.getDeploymentUsage(
        'applications/bucket/My%20App#1',
        'my-token',
      );
      expect(sdkClient.getDeploymentUsage).toHaveBeenCalledWith(
        'applications/bucket/My%20App%231',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-token',
          }),
        }),
      );
    });

    it('does not use cache — two calls invoke upstream twice', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentUsage.mockResolvedValue(okResponse(mockUsage));

      await service.getDeploymentUsage('gpt-4o', 'token');
      await service.getDeploymentUsage('gpt-4o', 'token');

      expect(sdkClient.getDeploymentUsage).toHaveBeenCalledTimes(2);
    });

    it('throws NotFoundException on upstream 404', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentUsage.mockResolvedValue(errResponse(404));
      await expect(
        service.getDeploymentUsage('unknown', 'token'),
      ).rejects.toThrow(NotFoundException);
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentUsage.mockRejectedValue(
        new TypeError('fetch failed'),
      );
      await expect(
        service.getDeploymentUsage('gpt-4o', 'token'),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('throws BadGatewayException on upstream 5xx', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentUsage.mockResolvedValue(errResponse(502));
      await expect(
        service.getDeploymentUsage('gpt-4o', 'token'),
      ).rejects.toThrow(BadGatewayException);
    });
  });

  describe('getUserLimits', () => {
    const mockUserLimits = {
      deployments: {
        'gpt-4o': { dayTokenStats: { total: 10000, used: 4000 } },
      },
      dayCostStats: { total: 100, used: 10 },
    };

    it('returns aggregate limits from upstream', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getUserLimits.mockResolvedValue(okResponse(mockUserLimits));

      const result = await service.getUserLimits('token');
      expect(result).toEqual(mockUserLimits);
    });

    it('forwards Authorization header to DIAL Core', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getUserLimits.mockResolvedValue(okResponse(mockUserLimits));

      await service.getUserLimits('my-token');
      expect(sdkClient.getUserLimits).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-token',
          }),
        }),
      );
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getUserLimits.mockRejectedValue(new TypeError('fetch failed'));
      await expect(service.getUserLimits('token')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('throws BadGatewayException on upstream 5xx', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getUserLimits.mockResolvedValue(errResponse(502));
      await expect(service.getUserLimits('token')).rejects.toThrow(
        BadGatewayException,
      );
    });
  });

  describe('getUserUsage', () => {
    const mockUserUsage = {
      deployments: {
        'gpt-4o': { dayTokenStats: { total: 10000, used: 4000 } },
      },
      dayCostStats: { total: 100, used: 10 },
    };

    it('returns usage from upstream', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getUserUsage.mockResolvedValue(okResponse(mockUserUsage));

      const result = await service.getUserUsage('token');
      expect(result).toEqual(mockUserUsage);
    });

    it('forwards Authorization header to DIAL Core', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getUserUsage.mockResolvedValue(okResponse(mockUserUsage));

      await service.getUserUsage('my-token');
      expect(sdkClient.getUserUsage).toHaveBeenCalledWith(
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-token',
          }),
        }),
      );
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getUserUsage.mockRejectedValue(new TypeError('fetch failed'));
      await expect(service.getUserUsage('token')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('throws BadGatewayException on upstream 5xx', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getUserUsage.mockResolvedValue(errResponse(502));
      await expect(service.getUserUsage('token')).rejects.toThrow(
        BadGatewayException,
      );
    });
  });

  /*
   * Drives the real SDK client against a stubbed `fetch`, so these assert the
   * URL DIAL Core actually receives rather than the SDK call's arguments.
   */
  describe.each([
    ['getUserLimits', '/v1/user/limits'],
    ['getUserUsage', '/v1/user/usage'],
  ] as const)('%s deploymentTypes forwarding', (method, path) => {
    const sendRequest = async (
      requested: DeploymentType[] | undefined,
      defaultKinds: DeploymentType[] = [
        DeploymentType.Model,
        DeploymentType.Application,
      ],
    ) => {
      const fetchStub = vi.fn(
        async () =>
          new Response(JSON.stringify({ deployments: {} }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
      );
      const dialClient = {
        client: createSDK({ baseUrl: 'http://dial-core', fetch: fetchStub }),
      } as unknown as DialClientService;
      const service = new DeploymentsDetailsService(
        dialClient,
        {} as never,
        configWith(defaultKinds),
      );

      await service[method]('token', requested);

      const [request] = fetchStub.mock.calls[0] as unknown as [Request];
      const url = new URL(request.url);
      expect(url.pathname).toBe(path);
      return url.searchParams.getAll('deploymentTypes');
    };

    it('sends the requested kinds as one comma-joined value', async () => {
      expect(
        await sendRequest([DeploymentType.Model, DeploymentType.Application]),
      ).toEqual(['model,application']);
    });

    it.each([undefined, []])(
      'falls back to the configured default kinds when the request names %j',
      async (requested) => {
        expect(await sendRequest(requested)).toEqual(['model,application']);
        expect(await sendRequest(requested, [DeploymentType.Model])).toEqual([
          'model',
        ]);
      },
    );

    it('lets the requested kinds override the configured default', async () => {
      expect(
        await sendRequest([DeploymentType.Application], [DeploymentType.Model]),
      ).toEqual(['application']);
    });

    it('sends no deploymentTypes when neither the request nor config names any', async () => {
      expect(await sendRequest(undefined, [])).toEqual([]);
    });
  });

  /*
   * DIAL Core's `budgets[]` (epam/ai-dial-core#2188) must reach the caller
   * untouched: same entries, same order, `priority` and `displayName` absent
   * where Core omits them, and an absent `budgets` kept distinct from `[]`. Drives the real SDK
   * client so its JSON parsing is part of what is asserted.
   */
  describe.each(['getUserLimits', 'getUserUsage'] as const)(
    '%s budgets pass-through',
    (method) => {
      // `Long.MAX_VALUE` as JavaScript parses it.
      const UNLIMITED_SENTINEL = 9223372036854776000;
      const legacyStats = {
        deployments: {
          'gpt-4o': {
            dayTokenStats: {
              total: 10000,
              used: 4000,
              resetsAt: '2026-11-14T00:00:00Z',
            },
          },
        },
        dayCostStats: {
          total: 100,
          used: 14.2,
          resetsAt: '2026-11-14T00:00:00Z',
        },
        monthCostStats: {
          total: 2000,
          used: 171.4,
          resetsAt: '2026-12-01T00:00:00Z',
        },
      };
      const budgets = [
        {
          costObject: 'projA',
          policy: 'org-wide',
          priority: 1,
          displayName: 'Organization-wide',
          day: {
            total: 50,
            used: 14.2,
            resetsAt: '2026-11-14T00:00:00Z',
          },
          month: {
            total: 2000,
            used: 171.4,
            resetsAt: '2026-12-01T00:00:00Z',
          },
        },
        {
          costObject: 'projA',
          policy: 'team',
          priority: 2,
          displayName: 'Team',
          day: {
            total: UNLIMITED_SENTINEL,
            used: 14.2,
            resetsAt: '2026-11-14T00:00:00Z',
          },
          month: {
            total: 200,
            used: 171.4,
            resetsAt: '2026-12-01T00:00:00Z',
          },
        },
        {
          costObject: 'projB',
          policy: 'project',
          day: {
            total: 10,
            used: 0.0048335,
            resetsAt: '2026-11-14T00:00:00Z',
          },
          month: {
            total: 100,
            used: 0.0178885,
            resetsAt: '2026-12-01T00:00:00Z',
          },
        },
      ];

      const fetchStats = async (payload: unknown) => {
        const fetchStub = vi.fn(
          async () =>
            new Response(JSON.stringify(payload), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            }),
        );
        const dialClient = {
          client: createSDK({ baseUrl: 'http://dial-core', fetch: fetchStub }),
        } as unknown as DialClientService;
        const service = new DeploymentsDetailsService(
          dialClient,
          {} as never,
          configWith([DeploymentType.Model, DeploymentType.Application]),
        );
        return service[method]('token');
      };

      it('returns every budget in DIAL Core order alongside the unchanged legacy stats', async () => {
        const payload = { ...legacyStats, budgets };

        const result = await fetchStats(payload);

        expect(result).toEqual(payload);
        expect(result.budgets?.map((b) => [b.costObject, b.policy])).toEqual([
          ['projA', 'org-wide'],
          ['projA', 'team'],
          ['projB', 'project'],
        ]);
        expect(result.budgets?.[2]).not.toHaveProperty('priority');
        expect(result.budgets?.map((b) => b.displayName)).toEqual([
          'Organization-wide',
          'Team',
          undefined,
        ]);
        expect(result.budgets?.[2]).not.toHaveProperty('displayName');
        expect(result.budgets?.[1].day.total).toBe(UNLIMITED_SENTINEL);
      });

      it('keeps an empty budgets array empty', async () => {
        const result = await fetchStats({ ...legacyStats, budgets: [] });

        expect(result).toHaveProperty('budgets', []);
      });

      it('forwards the charged cost object and each budget coverage verbatim', async () => {
        const payload = {
          ...legacyStats,
          costObject: 'projA',
          budgets: [
            { ...budgets[0], object: '*' },
            { ...budgets[1], object: ['gpt-4o', 'claude-sonnet'] },
            budgets[2],
          ],
        };

        const result = await fetchStats(payload);

        expect(result).toEqual(payload);
        expect(result.costObject).toBe('projA');
        expect(result.budgets?.[0].object).toBe('*');
        expect(result.budgets?.[1].object).toEqual(['gpt-4o', 'claude-sonnet']);
        expect(result.budgets?.[2]).not.toHaveProperty('object');
      });

      it('leaves costObject absent when DIAL Core reports no applicable budget', async () => {
        const result = await fetchStats({ ...legacyStats, budgets: [] });

        expect(result).not.toHaveProperty('costObject');
      });

      it('leaves budgets absent when DIAL Core does not report it', async () => {
        const result = await fetchStats(legacyStats);

        expect(result).toEqual(legacyStats);
        expect(result).not.toHaveProperty('budgets');
      });
    },
  );
});
