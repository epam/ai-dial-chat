import { createSDK } from '@epam/ai-dial-typescript-sdk';
import {
  BadGatewayException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GenerationApi,
  resolveGenerationApi,
} from '../../../conversations/generation/generation-api';
import type { DialClientService } from '../../../dial/dial-client.service';
import { DeploymentType } from '../../dto/deployment-type';
import { DeploymentsDetailsService } from '../deployments-details.service';

const configWith = (defaultKinds: DeploymentType[] | undefined) =>
  ({
    get: vi.fn((key: string) =>
      key === 'USER_USAGE_DEPLOYMENT_TYPES' ? defaultKinds : undefined,
    ),
  }) as never;

function makeService() {
  const store = new Map<string, unknown>();

  const cacheManager = {
    get: vi.fn((key: string) => Promise.resolve(store.get(key))),
    set: vi.fn((key: string, value: unknown) => {
      store.set(key, value);
      return Promise.resolve();
    }),
    del: vi.fn((key: string) => {
      store.delete(key);
      return Promise.resolve();
    }),
  };

  const sdkClient = {
    configurationDeployment: vi.fn(),
    getDeploymentLimits: vi.fn(),
    getDeploymentUsage: vi.fn(),
    getUserLimits: vi.fn(),
    getUserUsage: vi.fn(),
    getModel: vi.fn(),
    getApplication: vi.fn(),
    getCustomApplication: vi.fn().mockResolvedValue({
      error: true,
      response: { status: 404 },
      data: null,
    }),
    getToolset: vi.fn(),
    getToolSetTools: vi.fn(),
    getDeploymentInfo: vi.fn(),
  };

  const dialClient = {
    client: sdkClient,
    baseUrl: 'http://dial-core',
    dialApiVersion: '2024-10-21',
  } as unknown as DialClientService;

  const service = new DeploymentsDetailsService(
    dialClient,
    cacheManager as never,
    configWith([DeploymentType.Model, DeploymentType.Application]),
  );

  return { service, sdkClient, cacheManager };
}

const okResponse = <T>(data: T) =>
  ({
    error: undefined,
    response: { status: 200 },
    data,
  }) as never;

const errResponse = (status: number) =>
  ({
    error: true as const,
    response: { status },
    data: undefined,
  }) as never;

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

  describe('getDeploymentDetails', () => {
    it.each([
      {
        name: 'mixed APIs',
        input: {
          interface_configs: {
            openaiChatCompletions: {},
            openaiResponses: {},
            anthropicMessages: {},
          },
          features: { chat_completion: true, responses_api: true },
        },
        expected: {
          chatCompletion: true,
          responsesApi: true,
          anthropicMessages: true,
        },
      },
      {
        name: 'Messages-only',
        input: {
          interface_configs: {
            anthropicMessages: {
              defaults: { secret: 'private' },
              default_headers: { secret: 'private' },
            },
          },
          features: { chat_completion: false, responses_api: false },
        },
        expected: {
          chatCompletion: false,
          responsesApi: false,
          anthropicMessages: true,
        },
      },
      {
        name: 'mixed declarations without OpenAI flags',
        input: {
          interface_configs: {
            openaiChatCompletions: {},
            openaiResponses: {},
            anthropicMessages: {},
          },
          features: {},
        },
        expected: {
          chatCompletion: undefined,
          responsesApi: undefined,
          anthropicMessages: true,
        },
      },
      {
        name: 'legacy flags',
        input: { features: { chat_completion: true, responses_api: false } },
        expected: { chatCompletion: true, responsesApi: false },
      },
      {
        name: 'explicit OpenAI false',
        input: {
          interface_configs: {
            openaiChatCompletions: {},
            anthropicMessages: {},
          },
          features: { chat_completion: false },
        },
        expected: { chatCompletion: false, anthropicMessages: true },
      },
      {
        name: 'malformed metadata',
        input: { interface_configs: [], features: { chat_completion: true } },
        expected: { chatCompletion: true },
      },
      {
        name: 'unknown interfaces',
        input: {
          interface_configs: { futureApi: {} },
          features: { chat_completion: true },
        },
        expected: { chatCompletion: true, anthropicMessages: false },
      },
    ])(
      'maps declared detail capabilities for $name',
      async ({ input, expected }) => {
        const { service, sdkClient } = makeService();
        sdkClient.getModel.mockResolvedValue(
          okResponse({ id: 'custom-model', ...input }),
        );
        const result = await service.getDeploymentDetails(
          'user1',
          'custom-model',
          'token',
        );
        expect(result.modelDetails?.features).toMatchObject(expected);
        expect(JSON.stringify(result)).not.toMatch(
          /interface_configs|default_headers|private/,
        );
        expect(sdkClient.getModel).toHaveBeenCalledOnce();
      },
    );

    it('does not infer Messages from the model name or provider', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({ id: 'anthropic.claude', provider: 'Anthropic' }),
      );
      const result = await service.getDeploymentDetails(
        'user1',
        'anthropic.claude',
        'token',
      );
      expect(result.modelDetails?.features?.anthropicMessages).toBeUndefined();
    });

    it('keeps a model without responses_api on Chat Completions when it declares openaiResponses', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'custom-model',
          interface_configs: { openaiChatCompletions: {}, openaiResponses: {} },
          features: { chat_completion: true },
        }),
      );
      const result = await service.getDeploymentDetails(
        'user1',
        'custom-model',
        'token',
      );
      expect(resolveGenerationApi(result.modelDetails?.features)).toBe(
        GenerationApi.ChatCompletions,
      );
    });

    it('maps an application declaration without inventing a legacy Messages flag', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          interface_configs: { anthropicMessages: {} },
          features: { chat_completion: false, responses_api: false },
        }),
      );
      const result = await service.getDeploymentDetails(
        'user1',
        'applications/bucket/messages',
        'token',
      );
      expect(result.applicationDetails?.features).toMatchObject({
        anthropicMessages: true,
        chatCompletion: false,
        responsesApi: false,
      });
    });

    it('encodes each deployment path segment before calling DIAL Core', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({ id: 'applications/bucket/My%20App%231' }),
      );

      await service.getDeploymentDetails(
        'user1',
        'applications/bucket/My%20App#1',
        'token',
      );

      expect(sdkClient.getApplication).toHaveBeenCalledWith(
        'applications/bucket/My%20App%231',
        expect.any(Object),
      );
    });

    it('dispatches to getModel and maps capabilities/limits/pricing for a model', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'gpt-4o',
          capabilities: { chat_completion: true, scale_types: ['standard'] },
          lifecycle_status: 'generally-available',
          tokenizer_model: 'gpt-4o',
          limits: { max_total_tokens: 128000 },
          pricing: {
            unit: 'token',
            prompt: '0.01',
            completion: '0.03',
            cache_read: { rate: '0.001' },
          },
          catalog_properties: {
            provider: 'Provider',
            vendor: 'Vendor',
            license: 'License',
            knowledgeCutoffDate: '2026-08-17',
            parameters: '100B',
            schemaSpecificExtra: 'not exposed',
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );

      expect(result).toEqual({
        id: 'gpt-4o',
        type: 'model',
        modelDetails: {
          capabilities: {
            completion: undefined,
            chatCompletion: true,
            embeddings: undefined,
            fineTune: undefined,
            inference: undefined,
            scaleTypes: ['standard'],
          },
          lifecycleStatus: 'generally-available',
          tokenizerModel: 'gpt-4o',
          limits: {
            maxTotalTokens: 128000,
            maxPromptTokens: undefined,
            maxCompletionTokens: undefined,
          },
          pricing: {
            unit: 'token',
            prompt: '0.01',
            completion: '0.03',
            cache_read: { rate: '0.001' },
          },
          catalogProperties: {
            vendor: 'Vendor',
            license: 'License',
            knowledgeCutoffDate: '2026-08-17',
            parameters: '100B',
          },
        },
      });
      expect(result.modelDetails?.catalogProperties).not.toHaveProperty(
        'provider',
      );
      expect(sdkClient.getApplication).not.toHaveBeenCalled();
      expect(sdkClient.getToolset).not.toHaveBeenCalled();
    });

    it('forwards the model provider, deprecation date and end of service from DIAL Core', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'gpt-4o',
          provider: 'Azure',
          deprecation_date: '2026-12-31',
          end_of_service: '2027-03-31',
          catalog_properties: { provider: 'Legacy', vendor: 'OpenAI' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );

      expect(result.modelDetails).toMatchObject({
        provider: 'Azure',
        deprecationDate: '2026-12-31',
        endOfService: '2027-03-31',
      });
      expect(result.modelDetails?.catalogProperties).toEqual({
        vendor: 'OpenAI',
      });
      expect(result.modelDetails?.catalogProperties).not.toHaveProperty(
        'provider',
      );
    });

    it('omits the model provider and lifecycle dates when DIAL Core does not send them', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(okResponse({ id: 'gpt-4o' }));

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );
      const body = JSON.parse(JSON.stringify(result)) as typeof result;

      expect(body.modelDetails).not.toHaveProperty('provider');
      expect(body.modelDetails).not.toHaveProperty('deprecationDate');
      expect(body.modelDetails).not.toHaveProperty('endOfService');
    });

    it('omits a model catalogProperties whose only key is provider', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(
        okResponse({
          id: 'gpt-4o',
          catalog_properties: { provider: 'Legacy' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );
      const body = JSON.parse(JSON.stringify(result)) as typeof result;

      expect(body.modelDetails).not.toHaveProperty('catalogProperties');
      expect(body.modelDetails).not.toHaveProperty('provider');
    });

    it('dispatches to getApplication, maps owner/features/inputAttachmentTypes, and excludes function.env/source_folder/target_folder', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/my-app',
          owner: 'Yauheniya Hladkaya',
          application_properties: { customFlag: true },
          application_type_schema_id: 'https://example.com/schemas/quickapp',
          input_attachment_types: [],
          features: { configuration: true, tools: false, mcp: false },
          function: {
            runtime: 'python3.11',
            status: 'DEPLOYED',
            env: { SECRET: 'value' },
            source_folder: 'src/',
            target_folder: 'dist/',
          },
          routes: { default: {} },
          editor_url: 'https://editor.example.com',
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/my-app',
        'token',
      );

      expect(result).toEqual({
        id: 'applications/my-app',
        type: 'application',
        applicationDetails: {
          applicationProperties: { customFlag: true },
          functionRuntime: 'python3.11',
          functionStatus: 'DEPLOYED',
          routes: ['default'],
          owner: 'Yauheniya Hladkaya',
          applicationTypeSchemaId: 'https://example.com/schemas/quickapp',
          inputAttachmentTypes: [],
          features: expect.objectContaining({
            hasConfigurationSchema: true,
            tools: false,
            mcp: false,
          }),
        },
      });
      expect(JSON.stringify(result)).not.toContain('SECRET');
      expect(JSON.stringify(result)).not.toContain('editor.example.com');
    });

    it('logs the raw DIAL Core application response with function.env redacted', async () => {
      const debugSpy = vi
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(() => undefined);
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/my-app',
          function: {
            runtime: 'python3.11',
            status: 'DEPLOYED',
            env: { API_KEY: 'super-secret-env-value' },
          },
        }),
      );

      await service.getDeploymentDetails(
        'user1',
        'applications/my-app',
        'token',
      );

      const logged = debugSpy.mock.calls.map((call) => String(call[0]));
      expect(
        logged.some((line) => line.includes('DIAL Core application details')),
      ).toBe(true);
      expect(logged.join('\n')).not.toContain('super-secret-env-value');
      expect(logged.join('\n')).toContain('python3.11');

      debugSpy.mockRestore();
    });

    it('maps skills_supported to features.skillsSupported in details', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/my-app',
          features: { skills_supported: true },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/my-app',
        'token',
      );

      expect(result.applicationDetails?.features?.skillsSupported).toBe(true);
    });

    it('omits features.skillsSupported in details when skills_supported is absent or non-boolean', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication
        .mockResolvedValueOnce(
          okResponse({
            id: 'applications/my-app',
            features: { tools: true },
          }),
        )
        .mockResolvedValueOnce(
          okResponse({
            id: 'applications/my-app-2',
            features: { skills_supported: 'yes' },
          }),
        );

      /* Distinct deployment ids so the second call does not hit the
       * details cache and actually exercises the non-boolean branch. */
      const withoutFlag = await service.getDeploymentDetails(
        'user1',
        'applications/my-app',
        'token',
      );
      const nonBooleanFlag = await service.getDeploymentDetails(
        'user1',
        'applications/my-app-2',
        'token',
      );

      expect(
        withoutFlag.applicationDetails?.features?.skillsSupported,
      ).toBeUndefined();
      expect(
        nonBooleanFlag.applicationDetails?.features?.skillsSupported,
      ).toBeUndefined();
    });

    it.each([undefined, {}, { stale: true }])(
      'reads stored Quick App properties from the full application when deployment properties are %j',
      async (deploymentProperties) => {
        const { service, sdkClient } = makeService();
        const id = 'applications/bucket/quick-app__1.0.0';
        const stored = {
          orchestrator: {
            deployment: { deployment_id: 'model-a' },
            system_prompt: { type: 'custom', content: 'Saved instructions' },
          },
          contexts: [{ type: 'file', url: 'files/bucket/data.txt' }],
          skills: [{ type: 'dial-skill', url: 'skills/bucket/skill' }],
          tool_sets: [
            { type: 'dial-mcp', deployment_id: 'toolsets/bucket/toolset' },
          ],
          features: { timestamp: true },
        };
        sdkClient.getApplication.mockResolvedValue(
          okResponse({
            id,
            application_properties: deploymentProperties,
          }),
        );
        sdkClient.getCustomApplication.mockResolvedValue(
          okResponse({
            application_properties: stored,
            features: { rate: true },
          }),
        );
        const result = await service.getDeploymentDetails('user1', id, 'token');
        expect(result.applicationDetails?.applicationProperties).toEqual(
          stored,
        );
        expect(result.applicationDetails?.customAppFeatures).toEqual({
          rate: true,
        });
        expect(sdkClient.getCustomApplication).toHaveBeenCalledTimes(1);
      },
    );

    it('preserves explicitly empty stored properties instead of reviving deployment properties', async () => {
      const { service, sdkClient } = makeService();
      const id = 'applications/bucket/empty-app__1.0.0';
      sdkClient.getApplication.mockResolvedValue(
        okResponse({ id, application_properties: { stale: true } }),
      );
      sdkClient.getCustomApplication.mockResolvedValue(
        okResponse({ application_properties: {} }),
      );
      const result = await service.getDeploymentDetails('user1', id, 'token');
      expect(result.applicationDetails?.applicationProperties).toEqual({});
    });

    it.each([undefined, null, [], 'invalid'])(
      'retains deployment properties when full configuration has no object properties (%j)',
      async (properties) => {
        const { service, sdkClient } = makeService();
        const id = 'applications/bucket/app__1.0.0';
        sdkClient.getApplication.mockResolvedValue(
          okResponse({ id, application_properties: { legacy: true } }),
        );
        sdkClient.getCustomApplication.mockResolvedValue(
          okResponse({ application_properties: properties }),
        );
        const result = await service.getDeploymentDetails('user1', id, 'token');
        expect(result.applicationDetails?.applicationProperties).toEqual({
          legacy: true,
        });
      },
    );

    it("does not overwrite a Quick App's own application_properties.features with the top-level DIAL Core features JSON", async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/bucket/quick-app__1.0.0',
          application_properties: {
            features: { timestamp: true },
            orchestrator: { system_prompt: { type: 'custom' } },
          },
        }),
      );
      sdkClient.getCustomApplication.mockResolvedValue(
        okResponse({
          endpoint: 'https://quickapps.example/chat',
          features: { rate: true, unrelatedTopLevelFlag: 'value' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/bucket/quick-app__1.0.0',
        'token',
      );

      expect(result.applicationDetails?.applicationProperties).toEqual({
        features: { timestamp: true },
        orchestrator: { system_prompt: { type: 'custom' } },
      });
      expect(result.applicationDetails?.customAppFeatures).toEqual({
        rate: true,
        unrelatedTopLevelFlag: 'value',
      });
    });

    it('populates customAppFeatures from the top-level DIAL Core features JSON for a plain custom app with no application_properties', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({ id: 'applications/bucket/plain-app__1.0.0' }),
      );
      sdkClient.getCustomApplication.mockResolvedValue(
        okResponse({ features: { system_prompt: true } }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/bucket/plain-app__1.0.0',
        'token',
      );

      expect(result.applicationDetails?.applicationProperties).toBeUndefined();
      expect(result.applicationDetails?.customAppFeatures).toEqual({
        system_prompt: true,
      });
    });

    it('maps catalog_properties for an application, ignoring unknown/non-string keys', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/als-test-catalog',
          catalog_properties: {
            provider: 'Provider',
            vendor: 'Vendor',
            license: 'License',
            knowledgeCutoffDate: '2026-08-17',
            parameters: '100B',
            schemaSpecificExtra: 'not exposed',
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/als-test-catalog',
        'token',
      );

      expect(result.applicationDetails?.catalogProperties).toEqual({
        vendor: 'Vendor',
        license: 'License',
        knowledgeCutoffDate: '2026-08-17',
        parameters: '100B',
      });
      expect(result.applicationDetails?.catalogProperties).not.toHaveProperty(
        'provider',
      );
    });

    it('omits catalogProperties for an application when no recognized string value is present', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/als-test-catalog',
          catalog_properties: { schemaSpecificExtra: 'not exposed' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/als-test-catalog',
        'token',
      );

      expect(result.applicationDetails?.catalogProperties).toBeUndefined();
    });

    it('maps display_name for an application', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/public/finhub-via-openapi__1.0.0',
          display_name: { plainValue: 'finhub-via-openapi' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'applications/public/finhub-via-openapi__1.0.0',
        'token',
      );

      expect(result.applicationDetails?.displayName).toBe('finhub-via-openapi');
    });

    it('logs the raw DIAL Core application response and the mapped response', async () => {
      const debugSpy = vi
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(() => undefined);
      const { service, sdkClient } = makeService();
      sdkClient.getApplication.mockResolvedValue(
        okResponse({
          id: 'applications/public/finhub-via-openapi__1.0.0',
          display_name: { plainValue: 'finhub-via-openapi' },
        }),
      );

      await service.getDeploymentDetails(
        'user1',
        'applications/public/finhub-via-openapi__1.0.0',
        'token',
      );

      const logged = debugSpy.mock.calls.map((call) => String(call[0]));
      expect(
        logged.some((line) => line.includes('DIAL Core application details')),
      ).toBe(true);
      expect(logged.some((line) => line.includes('sent to frontend'))).toBe(
        true,
      );
      expect(logged.join('\n')).toContain('finhub-via-openapi');

      debugSpy.mockRestore();
    });

    it('dispatches to getToolset, maps owner/features/auth status, and forwards all non-secret authSettings fields', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/search-tool',
          toolset: 'toolsets/search-tool',
          owner: 'Anastasiia Harkot',
          transport: 'HTTP',
          allowed_tools: ['search', 'fetch'],
          features: { mcp: true, tools: false, cache: false },
          auth_settings: {
            authentication_type: 'OAUTH',
            dynamically_registered: true,
            client_id: 'public-client-id',
            client_secret: 'super-secret',
            code_verifier: 'super-secret-verifier',
            code_challenge: 'challenge-value',
            code_challenge_method: 'S256',
            redirect_uri: 'https://chat.example.com/oauth/callback',
            token_endpoint_auth_method: 'client_secret_post',
            global_auth_status: 'SIGNED_OUT',
            app_level_auth_status: 'SIGNED_OUT',
            user_level_auth_status: 'SIGNED_IN',
            scopes_supported: ['read', 'write'],
            authorization_endpoint: 'https://mcp.example.com/oauth/authorize',
            token_endpoint: 'https://mcp.example.com/oauth/token',
          },
        }),
      );
      sdkClient.getToolSetTools.mockResolvedValue(
        okResponse({
          tools: [
            { name: 'search', title: 'Search' },
            { name: 'fetch', title: 'Fetch' },
            { name: 'browse', title: 'Browse' },
          ],
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );

      expect(result).toEqual({
        id: 'toolsets/search-tool',
        type: 'toolset',
        toolsetDetails: {
          transport: 'HTTP',
          allowedTools: ['search', 'fetch'],
          allToolNames: ['search', 'fetch', 'browse'],
          owner: 'Anastasiia Harkot',
          features: expect.objectContaining({
            mcp: true,
            tools: false,
            cache: false,
          }),
          authSettings: {
            authenticationType: 'OAUTH',
            dynamicallyRegistered: true,
            clientId: 'public-client-id',
            codeChallenge: 'challenge-value',
            codeChallengeMethod: 'S256',
            redirectUri: 'https://chat.example.com/oauth/callback',
            tokenEndpointAuthMethod: 'client_secret_post',
            globalAuthStatus: 'SIGNED_OUT',
            appLevelAuthStatus: 'SIGNED_OUT',
            userLevelAuthStatus: 'SIGNED_IN',
            scopesSupported: ['read', 'write'],
            authorizationEndpoint: 'https://mcp.example.com/oauth/authorize',
            tokenEndpoint: 'https://mcp.example.com/oauth/token',
          },
        },
      });
      expect(JSON.stringify(result)).not.toContain('super-secret');
      expect(JSON.stringify(result)).toContain('public-client-id');
    });

    it('maps catalog_properties for a toolset, ignoring unknown/non-string keys', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/ALS-OauthToolset-copy',
          catalog_properties: {
            provider: 'Provider',
            vendor: 'Vendor',
            license: 'License',
            knowledgeCutoffDate: '2026-08-17',
            parameters: '100B',
            schemaSpecificExtra: 'not exposed',
          },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/ALS-OauthToolset-copy',
        'token',
      );

      expect(result.toolsetDetails?.catalogProperties).toEqual({
        vendor: 'Vendor',
        license: 'License',
        knowledgeCutoffDate: '2026-08-17',
        parameters: '100B',
      });
      expect(result.toolsetDetails?.catalogProperties).not.toHaveProperty(
        'provider',
      );
    });

    it('omits catalogProperties for a toolset when no recognized string value is present', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/ALS-OauthToolset-copy',
          catalog_properties: { schemaSpecificExtra: 'not exposed' },
        }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/ALS-OauthToolset-copy',
        'token',
      );

      expect(result.toolsetDetails?.catalogProperties).toBeUndefined();
    });

    it('logs the raw DIAL Core toolset response and the mapped response, redacting client_secret/code_verifier from the raw-response log', async () => {
      const debugSpy = vi
        .spyOn(Logger.prototype, 'debug')
        .mockImplementation(() => undefined);
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({
          id: 'toolsets/search-tool',
          toolset: 'toolsets/search-tool',
          owner: 'Anastasiia Harkot',
          transport: 'HTTP',
          auth_settings: {
            authentication_type: 'OAUTH',
            client_id: 'public-client-id',
            client_secret: 'super-secret',
            code_verifier: 'super-secret-verifier',
          },
        }),
      );
      sdkClient.getToolSetTools.mockResolvedValue(errResponse(403));

      await service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );

      const logged = debugSpy.mock.calls.map((call) => String(call[0]));
      expect(logged.some((line) => line.includes('DIAL Core toolset'))).toBe(
        true,
      );
      expect(logged.some((line) => line.includes('sent to frontend'))).toBe(
        true,
      );
      expect(logged.join('\n')).not.toContain('super-secret');
      expect(logged.join('\n')).toContain('public-client-id');

      debugSpy.mockRestore();
    });

    it('omits allToolNames without failing the request when getToolSetTools errors', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getToolset.mockResolvedValue(
        okResponse({ id: 'toolsets/search-tool', transport: 'HTTP' }),
      );
      sdkClient.getToolSetTools.mockResolvedValue(errResponse(403));

      const result = await service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );

      expect(result.toolsetDetails?.allToolNames).toBeUndefined();
    });

    it('throws NotFoundException when getModel, getApplication, and getToolset all fail to find the id', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(errResponse(404));
      sdkClient.getApplication.mockResolvedValue(errResponse(404));
      sdkClient.getToolset.mockResolvedValue(errResponse(404));
      await expect(
        service.getDeploymentDetails('user1', 'unknown-id', 'token'),
      ).rejects.toThrow(NotFoundException);
      expect(sdkClient.getModel).toHaveBeenCalledOnce();
      expect(sdkClient.getApplication).toHaveBeenCalledOnce();
      expect(sdkClient.getToolset).toHaveBeenCalledOnce();
    });

    it('falls back to getApplication when an unprefixed id 404s on getModel', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(errResponse(404));
      sdkClient.getApplication.mockResolvedValue(
        okResponse({ id: 'root-app', owner: 'someone' }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'root-app',
        'token',
      );

      expect(result).toEqual({
        id: 'root-app',
        type: 'application',
        applicationDetails: expect.objectContaining({ owner: 'someone' }),
      });
      expect(sdkClient.getToolset).not.toHaveBeenCalled();
    });

    it('falls back to getToolset when an unprefixed id 404s on both getModel and getApplication', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(errResponse(404));
      sdkClient.getApplication.mockResolvedValue(errResponse(404));
      sdkClient.getToolset.mockResolvedValue(
        okResponse({ id: 'OauthToolset-copy', owner: 'someone' }),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'OauthToolset-copy',
        'token',
      );

      expect(result).toEqual({
        id: 'OauthToolset-copy',
        type: 'toolset',
        toolsetDetails: expect.objectContaining({ owner: 'someone' }),
      });
    });

    it('throws NotFoundException instead of a TypeError when getModel resolves no error but no body', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(okResponse(undefined));
      sdkClient.getApplication.mockResolvedValue(errResponse(404));
      sdkClient.getToolset.mockResolvedValue(errResponse(404));

      await expect(
        service.getDeploymentDetails('user1', 'OauthToolset-copy', 'token'),
      ).rejects.toThrow(NotFoundException);
    });

    it('returns cached value without calling the upstream detail SDK method', async () => {
      const cachedDetails = { id: 'gpt-4o', type: 'model' as const };
      const { service, sdkClient, cacheManager } = makeService();
      cacheManager.get.mockImplementation((key: string) =>
        Promise.resolve(
          key === 'deployments:details:user1:gpt-4o'
            ? cachedDetails
            : undefined,
        ),
      );

      const result = await service.getDeploymentDetails(
        'user1',
        'gpt-4o',
        'token',
      );

      expect(result).toEqual(cachedDetails);
      expect(sdkClient.getModel).not.toHaveBeenCalled();
    });

    it('stores the mapped result in cache with a 60 s TTL', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      sdkClient.getModel.mockResolvedValue(okResponse({ id: 'gpt-4o' }));

      await service.getDeploymentDetails('user1', 'gpt-4o', 'token');

      expect(cacheManager.set).toHaveBeenCalledWith(
        'deployments:details:user1:gpt-4o',
        expect.objectContaining({ id: 'gpt-4o', type: 'model' }),
        60 * 1000,
      );
    });

    it('joins an in-flight request instead of firing a second upstream call for concurrent requests', async () => {
      const { service, sdkClient } = makeService();
      let resolveModel: (value: unknown) => void = () => undefined;
      sdkClient.getModel.mockReturnValue(
        new Promise((resolve) => {
          resolveModel = resolve;
        }),
      );

      const first = service.getDeploymentDetails('user1', 'gpt-4o', 'token');
      const second = service.getDeploymentDetails('user1', 'gpt-4o', 'token');

      resolveModel(okResponse({ id: 'gpt-4o' }));
      const [firstResult, secondResult] = await Promise.all([first, second]);

      expect(sdkClient.getModel).toHaveBeenCalledOnce();
      expect(firstResult).toEqual(secondResult);
    });

    it('throws BadGatewayException when the detail upstream call returns 5xx', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockResolvedValue(errResponse(502));
      await expect(
        service.getDeploymentDetails('user1', 'gpt-4o', 'token'),
      ).rejects.toThrow(BadGatewayException);
    });

    it('throws ServiceUnavailableException when the detail upstream call is unreachable', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getModel.mockRejectedValue(new TypeError('fetch failed'));
      await expect(
        service.getDeploymentDetails('user1', 'gpt-4o', 'token'),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('does not cache a fetch that was invalidated (e.g. by a logout) while still in flight', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      let resolveToolset: (value: unknown) => void = () => undefined;
      sdkClient.getToolset.mockReturnValue(
        new Promise((resolve) => {
          resolveToolset = resolve;
        }),
      );
      sdkClient.getToolSetTools.mockResolvedValue(okResponse({ tools: [] }));

      /* Details fetch starts (e.g. panel opened) but DIAL Core hasn't replied yet. */
      const staleRequest = service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );
      await vi.waitFor(() =>
        expect(sdkClient.getToolset).toHaveBeenCalledOnce(),
      );

      /* Logout completes and invalidates the (not-yet-populated) cache entry. */
      await service.invalidateDetailsCache('user1', 'toolsets/search-tool');

      /* The post-logout refetch must not join the stale in-flight promise. */
      sdkClient.getToolset.mockResolvedValueOnce(
        okResponse({
          id: 'toolsets/search-tool',
          auth_settings: { user_level_auth_status: 'SIGNED_OUT' },
        }),
      );
      const freshRequest = service.getDeploymentDetails(
        'user1',
        'toolsets/search-tool',
        'token',
      );

      /* The stale upstream call finally resolves with the pre-logout state. */
      resolveToolset(
        okResponse({
          id: 'toolsets/search-tool',
          auth_settings: { user_level_auth_status: 'SIGNED_IN' },
        }),
      );

      const [staleResult, freshResult] = await Promise.all([
        staleRequest,
        freshRequest,
      ]);

      expect(
        staleResult.toolsetDetails?.authSettings?.userLevelAuthStatus,
      ).toBe('SIGNED_IN');
      expect(
        freshResult.toolsetDetails?.authSettings?.userLevelAuthStatus,
      ).toBe('SIGNED_OUT');
      expect(sdkClient.getToolset).toHaveBeenCalledTimes(2);

      const cached = await cacheManager.get(
        'deployments:details:user1:toolsets/search-tool',
      );
      expect(cached).toEqual(freshResult);
    });
  });

  /*
   * Timelines T1–T9 are named in
   * openspec/changes/bound-deployment-details-invalidation-state/design.md.
   * Upstream calls are deferred so each test controls the settle order.
   */
  describe('getDeploymentDetails invalidation races', () => {
    const USER = 'user1';
    const DEPLOYMENT = 'gpt-4o';
    const CACHE_KEY = `deployments:details:${USER}:${DEPLOYMENT}`;

    const deferred = <T>() => {
      let resolve: (value: T) => void = () => undefined;
      const promise = new Promise<T>((res) => {
        resolve = res;
      });
      return { promise, resolve };
    };

    /* Lets every queued microtask and the pending-request registration run. */
    const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

    const modelWithOwner = (owner: string) =>
      okResponse({ id: DEPLOYMENT, owner });

    const ownerOf = (details: unknown) =>
      (details as { modelDetails?: { owner?: string } } | undefined)
        ?.modelDetails?.owner;

    /* Old upstream call first, then a fresh one — each deferred. */
    const setupTwoFetches = () => {
      const ctx = makeService();
      const oldCall = deferred<unknown>();
      const freshCall = deferred<unknown>();
      ctx.sdkClient.getModel
        .mockReturnValueOnce(oldCall.promise)
        .mockReturnValueOnce(freshCall.promise);
      const cached = () => ctx.cacheManager.get(CACHE_KEY);
      return { ...ctx, oldCall, freshCall, cached };
    };

    const request = (service: DeploymentsDetailsService) =>
      service.getDeploymentDetails(USER, DEPLOYMENT, 'token');

    it('caches only the newer result when the invalidated fetch settles first (T1)', async () => {
      const { service, sdkClient, oldCall, freshCall, cached } =
        setupTwoFetches();

      const stale = request(service);
      await flush();
      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      const fresh = request(service);
      await flush();
      expect(sdkClient.getModel).toHaveBeenCalledTimes(2);

      oldCall.resolve(modelWithOwner('old'));
      expect(ownerOf(await stale)).toBe('old');
      expect(await cached()).toBeUndefined();

      freshCall.resolve(modelWithOwner('new'));
      expect(ownerOf(await fresh)).toBe('new');
      expect(ownerOf(await cached())).toBe('new');
    });

    it('keeps the newer result cached when the invalidated fetch settles last', async () => {
      const { service, oldCall, freshCall, cached } = setupTwoFetches();

      const stale = request(service);
      await flush();
      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      const fresh = request(service);
      await flush();

      freshCall.resolve(modelWithOwner('new'));
      expect(ownerOf(await fresh)).toBe('new');

      oldCall.resolve(modelWithOwner('old'));
      expect(ownerOf(await stale)).toBe('old');
      expect(ownerOf(await cached())).toBe('new');
    });

    it('rejects only the invalidated fetch when it fails, and caches the newer result', async () => {
      const { service, oldCall, freshCall, cached } = setupTwoFetches();

      const stale = request(service);
      await flush();
      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      const fresh = request(service);
      await flush();

      oldCall.resolve(errResponse(502));
      await expect(stale).rejects.toThrow(BadGatewayException);

      freshCall.resolve(modelWithOwner('new'));
      expect(ownerOf(await fresh)).toBe('new');
      expect(ownerOf(await cached())).toBe('new');
    });

    it('caches nothing when the newer fetch fails and the invalidated one succeeds', async () => {
      const { service, oldCall, freshCall, cached } = setupTwoFetches();

      const stale = request(service);
      await flush();
      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      const fresh = request(service);
      await flush();

      oldCall.resolve(modelWithOwner('old'));
      expect(ownerOf(await stale)).toBe('old');

      freshCall.resolve(errResponse(502));
      await expect(fresh).rejects.toThrow(BadGatewayException);
      expect(await cached()).toBeUndefined();
    });

    it('caches nothing when the key is invalidated again while both fetches are live (T6)', async () => {
      const { service, oldCall, freshCall, cached } = setupTwoFetches();

      const stale = request(service);
      await flush();
      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      const fresh = request(service);
      await flush();
      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      await service.invalidateDetailsCache(USER, DEPLOYMENT);

      oldCall.resolve(modelWithOwner('old'));
      freshCall.resolve(modelWithOwner('new'));

      expect(ownerOf(await stale)).toBe('old');
      expect(ownerOf(await fresh)).toBe('new');
      expect(await cached()).toBeUndefined();
    });

    it('lets a later caller join the newer fetch after the invalidated one settles (T9)', async () => {
      const { service, sdkClient, oldCall, freshCall } = setupTwoFetches();

      const stale = request(service);
      await flush();
      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      const fresh = request(service);
      await flush();

      oldCall.resolve(modelWithOwner('old'));
      await stale;

      const joined = request(service);
      await flush();
      expect(sdkClient.getModel).toHaveBeenCalledTimes(2);

      freshCall.resolve(modelWithOwner('new'));
      expect(await joined).toEqual(await fresh);
    });

    it('does not cache a fetch that settles while the invalidation is still deleting its entry (T2)', async () => {
      const { service, cacheManager, oldCall, cached } = setupTwoFetches();
      const delGate = deferred<void>();
      const storeDel = cacheManager.del.getMockImplementation();
      cacheManager.del.mockImplementationOnce((key: string) => {
        void storeDel?.(key);
        return delGate.promise;
      });

      const stale = request(service);
      await flush();
      const invalidation = service.invalidateDetailsCache(USER, DEPLOYMENT);

      oldCall.resolve(modelWithOwner('old'));
      await stale;
      delGate.resolve();
      await invalidation;

      expect(await cached()).toBeUndefined();
    });

    it('starts its own upstream call for a caller that arrives while the invalidation is still deleting (T3)', async () => {
      const { service, sdkClient, cacheManager, oldCall, freshCall } =
        setupTwoFetches();
      const delGate = deferred<void>();
      const storeDel = cacheManager.del.getMockImplementation();
      cacheManager.del.mockImplementationOnce((key: string) => {
        void storeDel?.(key);
        return delGate.promise;
      });

      const stale = request(service);
      await flush();
      const invalidation = service.invalidateDetailsCache(USER, DEPLOYMENT);
      const fresh = request(service);
      await flush();

      try {
        expect(sdkClient.getModel).toHaveBeenCalledTimes(2);
      } finally {
        oldCall.resolve(modelWithOwner('old'));
        freshCall.resolve(modelWithOwner('new'));
        delGate.resolve();
        await Promise.allSettled([stale, fresh, invalidation]);
      }
    });

    it('does not leave a fenced result cached when the invalidation overlaps its cache write (T5)', async () => {
      const { service, cacheManager, oldCall, cached } = setupTwoFetches();
      const setGate = deferred<void>();
      const storeSet = cacheManager.set.getMockImplementation();
      /* The store applies this write only after a later delete — a reordering cache-manager permits. */
      cacheManager.set.mockImplementationOnce(
        async (key: string, value: unknown) => {
          await setGate.promise;
          await storeSet?.(key, value);
        },
      );

      const stale = request(service);
      await flush();
      oldCall.resolve(modelWithOwner('old'));
      await flush();
      expect(cacheManager.set).toHaveBeenCalledOnce();

      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      setGate.resolve();
      await stale;

      expect(await cached()).toBeUndefined();
    });

    it('treats a request still reading the cache when invalidation runs as post-invalidation (T10)', async () => {
      const { service, sdkClient, oldCall, cached } = setupTwoFetches();

      /* Not flushed: this request is still awaiting its cache read. */
      const early = request(service);
      await service.invalidateDetailsCache(USER, DEPLOYMENT);
      const late = request(service);
      await flush();

      /* Its upstream call goes out after the fence, so a later caller may join it. */
      expect(sdkClient.getModel).toHaveBeenCalledOnce();

      oldCall.resolve(modelWithOwner('after-write'));
      expect(await late).toEqual(await early);
      expect(ownerOf(await cached())).toBe('after-write');
    });

    describe('invalidation state reclamation', () => {
      /* The pending-request map is the service's only per-key invalidation state. */
      const pendingCount = (service: DeploymentsDetailsService) =>
        service['pendingDetailsRequests'].size;

      it('keeps no per-key state after many distinct keys are invalidated while idle', async () => {
        const { service } = makeService();

        for (let i = 0; i < 1000; i++) {
          await service.invalidateDetailsCache(`user-${i}`, `deployment-${i}`);
        }

        /* Any per-key history, under whatever field name, would show up here. */
        const collections = Object.values(service).filter(
          (value): value is Map<unknown, unknown> | Set<unknown> =>
            value instanceof Map || value instanceof Set,
        );
        expect(collections.length).toBeGreaterThan(0);
        expect(collections.every((collection) => collection.size === 0)).toBe(
          true,
        );
      });

      it('keeps no state once a fetch invalidated several times settles', async () => {
        const { service, oldCall, cached } = setupTwoFetches();

        const stale = request(service);
        await flush();
        await service.invalidateDetailsCache(USER, DEPLOYMENT);
        await service.invalidateDetailsCache(USER, DEPLOYMENT);
        await service.invalidateDetailsCache(USER, DEPLOYMENT);

        oldCall.resolve(modelWithOwner('old'));
        await stale;

        expect(pendingCount(service)).toBe(0);
        expect(await cached()).toBeUndefined();
      });

      it('releases the key after a fetch resolves', async () => {
        const { service, oldCall } = setupTwoFetches();

        const pending = request(service);
        await flush();
        expect(pendingCount(service)).toBe(1);

        oldCall.resolve(modelWithOwner('old'));
        await pending;

        expect(pendingCount(service)).toBe(0);
      });

      it('releases the key after a fetch rejects', async () => {
        const { service, oldCall, cached } = setupTwoFetches();

        const pending = request(service);
        await flush();
        oldCall.resolve(errResponse(502));

        await expect(pending).rejects.toThrow(BadGatewayException);
        expect(pendingCount(service)).toBe(0);
        expect(await cached()).toBeUndefined();
      });

      it('shares one upstream call and one entry among coalesced callers', async () => {
        const { service, sdkClient, oldCall } = setupTwoFetches();

        const callers = [request(service), request(service), request(service)];
        await flush();
        expect(sdkClient.getModel).toHaveBeenCalledOnce();
        expect(pendingCount(service)).toBe(1);

        oldCall.resolve(modelWithOwner('old'));
        const results = await Promise.all(callers);

        expect(results.map(ownerOf)).toEqual(['old', 'old', 'old']);
        expect(pendingCount(service)).toBe(0);
      });

      it('keeps one entry for a hung fetch until the key is invalidated', async () => {
        const { service, sdkClient, freshCall } = setupTwoFetches();

        void request(service);
        await flush();
        expect(pendingCount(service)).toBe(1);

        await service.invalidateDetailsCache(USER, DEPLOYMENT);
        expect(pendingCount(service)).toBe(0);

        const next = request(service);
        await flush();
        expect(sdkClient.getModel).toHaveBeenCalledTimes(2);

        freshCall.resolve(modelWithOwner('new'));
        expect(ownerOf(await next)).toBe('new');
        expect(pendingCount(service)).toBe(0);
      });

      it('holds no entry for a hung invalidated fetch next to a newer one', async () => {
        const { service, freshCall, cached } = setupTwoFetches();

        void request(service);
        await flush();
        await service.invalidateDetailsCache(USER, DEPLOYMENT);
        const fresh = request(service);
        await flush();
        expect(pendingCount(service)).toBe(1);

        freshCall.resolve(modelWithOwner('new'));
        await fresh;

        expect(pendingCount(service)).toBe(0);
        expect(ownerOf(await cached())).toBe('new');
      });

      it('never shares an entry or a cached value between users of the same deployment', async () => {
        const { service, sdkClient, cacheManager, oldCall, freshCall } =
          setupTwoFetches();

        const first = service.getDeploymentDetails('alice', DEPLOYMENT, 'a');
        const second = service.getDeploymentDetails('bob', DEPLOYMENT, 'b');
        await flush();
        expect(sdkClient.getModel).toHaveBeenCalledTimes(2);
        expect(pendingCount(service)).toBe(2);

        oldCall.resolve(modelWithOwner('alice-view'));
        freshCall.resolve(modelWithOwner('bob-view'));
        await Promise.all([first, second]);

        expect(pendingCount(service)).toBe(0);
        expect(
          ownerOf(
            await cacheManager.get(`deployments:details:alice:${DEPLOYMENT}`),
          ),
        ).toBe('alice-view');
        expect(
          ownerOf(
            await cacheManager.get(`deployments:details:bob:${DEPLOYMENT}`),
          ),
        ).toBe('bob-view');
      });
    });
  });

  describe('getDeploymentInterfaces', () => {
    it('returns the deployment interfaces and caches them under their own key', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      sdkClient.getDeploymentInfo.mockResolvedValue(
        okResponse({
          id: 'gpt-4.1-nano',
          interfaces: ['chat', 'openaiResponses'],
        }),
      );

      const first = await service.getDeploymentInterfaces(
        'user1',
        'gpt-4.1-nano',
        'token',
      );
      const second = await service.getDeploymentInterfaces(
        'user1',
        'gpt-4.1-nano',
        'token',
      );

      expect(first).toEqual(['chat', 'openaiResponses']);
      expect(second).toEqual(['chat', 'openaiResponses']);
      expect(sdkClient.getDeploymentInfo).toHaveBeenCalledTimes(1);
      expect(sdkClient.getDeploymentInfo).toHaveBeenCalledWith('gpt-4.1-nano', {
        headers: { Authorization: 'Bearer token' },
      });
      expect(cacheManager.set).toHaveBeenCalledWith(
        'deployments:interfaces:user1:gpt-4.1-nano',
        ['chat', 'openaiResponses'],
        60 * 1000,
      );
    });

    it('is invalidated together with the deployment details', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentInfo.mockResolvedValue(
        okResponse({ interfaces: ['openaiResponses'] }),
      );

      await service.getDeploymentInterfaces('user1', 'gpt-4.1-nano', 'token');
      await service.invalidateDetailsCache('user1', 'gpt-4.1-nano');
      await service.getDeploymentInterfaces('user1', 'gpt-4.1-nano', 'token');

      expect(sdkClient.getDeploymentInfo).toHaveBeenCalledTimes(2);
    });

    it('resolves an error answer to no interfaces without caching it', async () => {
      const { service, sdkClient, cacheManager } = makeService();
      sdkClient.getDeploymentInfo.mockResolvedValue(errResponse(503));

      await expect(
        service.getDeploymentInterfaces('user1', 'gpt-4.1-nano', 'token'),
      ).resolves.toEqual([]);
      expect(cacheManager.set).not.toHaveBeenCalled();
    });

    it('resolves a transport failure to no interfaces', async () => {
      const { service, sdkClient } = makeService();
      sdkClient.getDeploymentInfo.mockRejectedValue(
        new TypeError('fetch failed'),
      );

      await expect(
        service.getDeploymentInterfaces('user1', 'gpt-4.1-nano', 'token'),
      ).resolves.toEqual([]);
    });
  });
});
