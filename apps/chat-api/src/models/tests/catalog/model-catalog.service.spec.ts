import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../../config/environment.config';
import type { DialClientService } from '../../../dial/dial-client.service';
import type { DialModelDto } from '../../../openapi/openapi-response.dto';
import {
  MODEL_CATALOG_CACHE_TTL_MS,
  ModelCatalogService,
} from '../../catalog/model-catalog.service';
import type { ModelCatalogListResponseDto } from '../../dto/model-catalog-response.dto';

const CATALOG_KEY = 'catalog-secret-key';

const gpt: DialModelDto = { id: 'gpt-4o', object: 'model' };
const claude: DialModelDto = { id: 'claude-opus', object: 'model' };
const catalog: ModelCatalogListResponseDto = { data: [gpt, claude] };

const okResponse = (data: unknown) =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;

const errResponse = (status: number) =>
  ({ error: {}, response: { ok: false, status } as Response }) as never;

const makeService = (
  { apiKey }: { apiKey: string | undefined } = { apiKey: CATALOG_KEY },
  hiddenTags: string[] = [],
) => {
  const getModels = vi.fn();
  const getModel = vi.fn();
  const dialClient = {
    client: { getModels, getModel },
  } as unknown as DialClientService;
  const configService = {
    get: vi.fn((key: string) => {
      if (key === 'MODEL_CATALOG_API_KEY') return apiKey;
      if (key === 'HIDDEN_ENTITY_TAGS') return hiddenTags;
      return undefined;
    }),
  } as unknown as ConfigService<EnvironmentVariables>;
  const service = new ModelCatalogService(dialClient, configService);
  return { service, getModels, getModel };
};

/* Every argument any Logger method received during the test, flattened. */
const loggedText = (spies: ReturnType<typeof vi.spyOn>[]): string =>
  spies
    .flatMap((spy) => spy.mock.calls.flat())
    .map((arg) => (typeof arg === 'string' ? arg : JSON.stringify(arg)))
    .join('\n');

describe('ModelCatalogService', () => {
  let loggerSpies: ReturnType<typeof vi.spyOn>[];

  beforeEach(() => {
    vi.clearAllMocks();
    loggerSpies = (['log', 'debug', 'warn', 'error', 'verbose'] as const).map(
      (method) =>
        vi.spyOn(Logger.prototype, method).mockImplementation(() => undefined),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('listCatalog', () => {
    it.each([
      {
        name: 'mixed APIs',
        input: {
          interface_configs: {
            anthropicMessages: {
              defaults: { secret: 'private-setting' },
              default_headers: { secret: 'private-setting' },
            },
            openaiResponses: {},
            openaiChatCompletions: {},
            unknownApi: {},
          },
        },
        supported: [
          'openaiChatCompletions',
          'openaiResponses',
          'anthropicMessages',
        ],
      },
      {
        name: 'Messages-only',
        input: { interface_configs: { anthropicMessages: {} } },
        supported: ['anthropicMessages'],
      },
      {
        name: 'embeddings-only',
        input: { interface_configs: { openaiEmbeddings: {} } },
        supported: ['openaiEmbeddings'],
      },
      {
        name: 'legacy flags',
        input: { features: { chat_completion: true, responses_api: false } },
        supported: ['openaiChatCompletions'],
      },
      {
        name: 'explicit empty declarations',
        input: { interface_configs: {}, features: { chat_completion: true } },
        supported: [],
      },
      {
        name: 'unknown or invalid descriptors',
        input: {
          interface_configs: {
            futureApi: {},
            anthropicMessages: null,
            openaiResponses: [],
          },
        },
        supported: [],
      },
      {
        name: 'an interfaces list without interface_configs',
        input: { interfaces: ['chat', 'anthropicMessages'] },
        supported: undefined,
      },
      {
        name: 'malformed metadata',
        input: { interface_configs: 'unknown' },
        supported: undefined,
      },
      {
        name: 'missing metadata on an Anthropic ID',
        input: { provider: 'Anthropic' },
        supported: undefined,
      },
    ])(
      'projects $name consistently into list and cached detail',
      async ({ input, supported }) => {
        const { service, getModels, getModel } = makeService();
        getModels.mockResolvedValue(
          okResponse({
            data: [
              {
                id: 'anthropic.custom',
                object: 'model',
                display_name: 'Custom',
                ...input,
              },
            ],
          }),
        );
        const list = await service.listCatalog();
        const detail = await service.getCatalogEntry('anthropic.custom');
        expect(detail).toEqual(list.data[0]);
        expect(detail.supportedInterfaces).toEqual(supported);
        if (supported == null)
          expect(detail).not.toHaveProperty('supportedInterfaces');
        expect(JSON.stringify(list)).not.toMatch(
          /interface_configs|default_headers|private-setting/,
        );
        expect(detail.display_name).toBe('Custom');
        expect(getModels).toHaveBeenCalledOnce();
        expect(getModel).not.toHaveBeenCalled();
      },
    );

    it('does not disclose supported interfaces for a hidden model', async () => {
      const { service, getModels, getModel } = makeService(
        { apiKey: CATALOG_KEY },
        ['HIDDEN'],
      );
      getModels.mockResolvedValue(
        okResponse({
          data: [
            {
              id: 'hidden',
              description_keywords: ['HIDDEN'],
              interface_configs: { anthropicMessages: {} },
            },
          ],
        }),
      );
      expect(await service.listCatalog()).toEqual({ data: [] });
      await expect(service.getCatalogEntry('hidden')).rejects.toThrow(
        NotFoundException,
      );
      expect(getModel).not.toHaveBeenCalled();
    });

    it('returns 404 without calling DIAL Core when the key is unset', async () => {
      const { service, getModels } = makeService({ apiKey: undefined });

      await expect(service.listCatalog()).rejects.toThrow(NotFoundException);
      expect(getModels).not.toHaveBeenCalled();
    });

    it('returns 404 without calling DIAL Core when the key is blank', async () => {
      const { service, getModels } = makeService({ apiKey: '   ' });

      await expect(service.listCatalog()).rejects.toThrow(NotFoundException);
      expect(getModels).not.toHaveBeenCalled();
    });

    it('sends the trimmed key as Api-Key and no Authorization header', async () => {
      const { service, getModels } = makeService({
        apiKey: ` ${CATALOG_KEY} `,
      });
      getModels.mockResolvedValue(okResponse(catalog));

      await service.listCatalog();

      expect(getModels).toHaveBeenCalledWith({
        headers: { 'Api-Key': CATALOG_KEY },
      });
    });

    it('passes the Core list body through unchanged', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(okResponse(catalog));

      await expect(service.listCatalog()).resolves.toEqual(catalog);
    });

    it('keeps the list for 5 minutes', async () => {
      vi.useFakeTimers();
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(okResponse(catalog));

      await service.listCatalog();
      vi.advanceTimersByTime(MODEL_CATALOG_CACHE_TTL_MS - 1);
      await service.listCatalog();

      expect(MODEL_CATALOG_CACHE_TTL_MS).toBe(300_000);
      expect(getModels).toHaveBeenCalledOnce();
    });

    it('drops invocation settings and unknown fields from each entry', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(
        okResponse({
          data: [
            {
              ...gpt,
              display_name: 'GPT-4o',
              pricing: { unit: 'token', prompt: '1', completion: '2' },
              defaults: { system_prompt: 'internal instructions' },
              responses_defaults: { temperature: 0 },
              max_retry_attempts: 3,
              tokenizer_model: 'gpt-4',
              catalog_schema_id: 'https://example.com/schemas/model',
              upstreams: [{ key: 'upstream-secret' }],
            },
          ],
        }),
      );

      const result = await service.listCatalog();

      expect(result).toEqual({
        data: [
          {
            ...gpt,
            display_name: 'GPT-4o',
            pricing: { unit: 'token', prompt: '1', completion: '2' },
          },
        ],
      });
      expect(result.data[0]).not.toHaveProperty('catalog_schema_id');
    });

    it('copies the provider and lifecycle dates as Core sends them', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(
        okResponse({
          data: [
            {
              ...gpt,
              provider: 'Azure',
              deprecation_date: 'Q4 2026',
              end_of_service: '2027-03-31',
            },
            claude,
          ],
        }),
      );

      const [gptEntry, claudeEntry] = (await service.listCatalog()).data;

      expect(gptEntry).toMatchObject({
        provider: 'Azure',
        deprecation_date: 'Q4 2026',
        end_of_service: '2027-03-31',
      });
      expect(claudeEntry).not.toHaveProperty('provider');
      expect(claudeEntry).not.toHaveProperty('deprecation_date');
      expect(claudeEntry).not.toHaveProperty('end_of_service');
    });

    it('keeps only the recognised string catalog properties, without provider', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(
        okResponse({
          data: [
            {
              ...gpt,
              catalog_properties: {
                provider: 'Azure',
                vendor: 'OpenAI',
                knowledgeCutoffDate: '2023-10-01',
                license: { name: 'MIT' },
                internalNote: 'do not show',
              },
            },
          ],
        }),
      );

      const [entry] = (await service.listCatalog()).data;

      expect(entry.catalog_properties).toEqual({
        vendor: 'OpenAI',
        knowledgeCutoffDate: '2023-10-01',
      });
      expect(entry.catalog_properties).not.toHaveProperty('provider');
      expect(entry.catalog_properties?.license).toBeUndefined();
      expect(entry.catalog_properties).not.toHaveProperty('internalNote');
    });

    it('omits catalog properties when Core sends none or nothing recognised besides provider', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(
        okResponse({
          data: [
            gpt,
            { ...claude, catalog_properties: 'Azure' },
            {
              id: 'gemini',
              object: 'model',
              catalog_properties: { internalNote: 'x', provider: 42 },
            },
            {
              id: 'gemini-pro',
              object: 'model',
              catalog_properties: { provider: 'Google' },
            },
          ],
        }),
      );

      const { data } = await service.listCatalog();

      expect(data).toHaveLength(4);
      for (const entry of data) {
        expect(entry).not.toHaveProperty('catalog_properties');
      }
    });

    it('normalizes custom routes into the same entry for the list and the cached detail', async () => {
      const { service, getModels, getModel } = makeService();
      getModels.mockResolvedValue(
        okResponse({
          data: [
            {
              ...gpt,
              catalog_properties: {
                internalNote: 'x',
                customRoutes: [
                  {
                    name: 'OpenRouter',
                    method: 'post',
                    path: '/v1/chat/completions',
                    upstreams: [{ key: 'sk-secret' }],
                  },
                  {
                    name: 'Evil',
                    method: 'POST',
                    path: 'https://evil.example/v1',
                  },
                ],
              },
            },
          ],
        }),
      );

      const [entry] = (await service.listCatalog()).data;
      const detail = await service.getCatalogEntry('gpt-4o');

      const expected = {
        customRoutes: [
          { name: 'OpenRouter', method: 'POST', path: '/v1/chat/completions' },
        ],
      };
      expect(JSON.parse(JSON.stringify(entry.catalog_properties))).toEqual(
        expected,
      );
      expect(detail).toBe(entry);
      expect(getModel).not.toHaveBeenCalled();
      expect(JSON.stringify(entry)).not.toContain('sk-secret');
      expect(loggedText(loggerSpies)).not.toContain('sk-secret');
    });

    it('does not disclose custom routes of a hidden model', async () => {
      const { service, getModels } = makeService({ apiKey: CATALOG_KEY }, [
        'HIDDEN',
      ]);
      getModels.mockResolvedValue(
        okResponse({
          data: [
            {
              id: 'hidden',
              description_keywords: ['HIDDEN'],
              catalog_properties: {
                customRoutes: [{ name: 'R', method: 'GET', path: '/v1/r' }],
              },
            },
          ],
        }),
      );

      expect(await service.listCatalog()).toEqual({ data: [] });
    });

    it('drops entries without a string id', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(
        okResponse({ data: [gpt, null, { object: 'model' }, claude] }),
      );

      await expect(service.listCatalog()).resolves.toEqual(catalog);
    });

    it.each([
      ['no data field', {}],
      ['a non-array data field', { data: 'gpt-4o' }],
      ['a null body', null],
    ])(
      'returns 502 and caches nothing for a body with %s',
      async (_label, body) => {
        const { service, getModels } = makeService();
        getModels
          .mockResolvedValueOnce(okResponse(body))
          .mockResolvedValueOnce(okResponse(catalog));

        await expect(service.listCatalog()).rejects.toThrow(
          BadGatewayException,
        );
        await expect(service.listCatalog()).resolves.toEqual(catalog);
        expect(getModels).toHaveBeenCalledTimes(2);
      },
    );

    it('serves later calls from the shared cache entry', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(okResponse(catalog));

      await service.listCatalog();
      const second = await service.listCatalog();

      expect(second).toEqual(catalog);
      expect(getModels).toHaveBeenCalledOnce();
    });

    it('calls DIAL Core again once the TTL has passed', async () => {
      vi.useFakeTimers();
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(okResponse(catalog));

      await service.listCatalog();
      vi.advanceTimersByTime(MODEL_CATALOG_CACHE_TTL_MS + 1);
      await service.listCatalog();

      expect(getModels).toHaveBeenCalledTimes(2);
    });

    it('makes one DIAL Core call for concurrent cold-cache requests', async () => {
      const { service, getModels } = makeService();
      let resolveCore: (value: unknown) => void = () => undefined;
      getModels.mockReturnValue(
        new Promise((resolve) => {
          resolveCore = resolve;
        }),
      );

      const pending = Array.from({ length: 10 }, () => service.listCatalog());
      resolveCore(okResponse(catalog));
      const results = await Promise.all(pending);

      expect(getModels).toHaveBeenCalledOnce();
      expect(results).toEqual(Array.from({ length: 10 }, () => catalog));
    });

    it('shares one failed DIAL Core call across concurrent requests and caches nothing', async () => {
      const { service, getModels } = makeService();
      getModels
        .mockRejectedValueOnce(new TypeError('fetch failed'))
        .mockResolvedValueOnce(okResponse(catalog));

      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => service.listCatalog()),
      );

      expect(getModels).toHaveBeenCalledOnce();
      for (const result of results) {
        expect(result.status).toBe('rejected');
        expect((result as PromiseRejectedResult).reason).toBeInstanceOf(
          ServiceUnavailableException,
        );
      }
      await expect(service.listCatalog()).resolves.toEqual(catalog);
      expect(getModels).toHaveBeenCalledTimes(2);
    });

    it('retries DIAL Core on the next call after a failure', async () => {
      const { service, getModels } = makeService();
      getModels
        .mockResolvedValueOnce(errResponse(500))
        .mockResolvedValueOnce(okResponse(catalog));

      await expect(service.listCatalog()).rejects.toThrow(BadGatewayException);
      await expect(service.listCatalog()).resolves.toEqual(catalog);
      expect(getModels).toHaveBeenCalledTimes(2);
    });

    it.each([401, 403])(
      'returns 503 when DIAL Core answers %i for the catalog key',
      async (status) => {
        const { service, getModels } = makeService();
        getModels.mockResolvedValue(errResponse(status));

        await expect(service.listCatalog()).rejects.toThrow(
          ServiceUnavailableException,
        );
      },
    );

    it('maps a DIAL Core 404 to 404', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(errResponse(404));

      await expect(service.listCatalog()).rejects.toThrow(NotFoundException);
    });

    it('maps a DIAL Core 429 to 429', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(errResponse(429));

      const error = await service.listCatalog().catch((err: unknown) => err);

      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(429);
    });

    it('maps a DIAL Core 400 to 400', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(errResponse(400));

      await expect(service.listCatalog()).rejects.toThrow(BadRequestException);
    });

    it('maps a DIAL Core 500 to 502', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(errResponse(500));

      await expect(service.listCatalog()).rejects.toThrow(BadGatewayException);
    });

    it('maps a network failure to 503', async () => {
      const { service, getModels } = makeService();
      getModels.mockRejectedValue(new TypeError('fetch failed'));

      await expect(service.listCatalog()).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it('never writes the key to a log line on any outcome', async () => {
      const { service, getModels } = makeService();
      getModels
        .mockResolvedValueOnce(errResponse(401))
        .mockResolvedValueOnce(errResponse(403))
        .mockResolvedValueOnce(errResponse(429))
        .mockResolvedValueOnce(errResponse(500))
        .mockRejectedValueOnce(new TypeError('fetch failed'))
        .mockResolvedValueOnce(okResponse(catalog));

      for (let attempt = 0; attempt < 6; attempt += 1) {
        await service.listCatalog().catch(() => undefined);
      }
      await service.listCatalog();

      const text = loggedText(loggerSpies);
      expect(text).not.toBe('');
      expect(text).not.toContain(CATALOG_KEY);
    });
  });

  describe('getCatalogEntry', () => {
    it('returns the entry whose id matches', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(okResponse(catalog));

      await expect(service.getCatalogEntry('claude-opus')).resolves.toEqual(
        claude,
      );
    });

    it('returns the entry with its provider, lifecycle dates and allowlisted catalog properties', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(
        okResponse({
          data: [
            {
              ...gpt,
              provider: 'Azure',
              end_of_service: '2027-03-31',
              catalog_properties: {
                provider: 'Legacy',
                vendor: 'OpenAI',
                internalNote: 'x',
              },
            },
          ],
        }),
      );

      const entry = await service.getCatalogEntry('gpt-4o');

      expect(entry).toMatchObject({
        provider: 'Azure',
        end_of_service: '2027-03-31',
      });
      expect(entry.catalog_properties).toEqual({ vendor: 'OpenAI' });
      expect(entry.catalog_properties).not.toHaveProperty('provider');
      expect(entry.catalog_properties).not.toHaveProperty('internalNote');
    });

    it('returns 404 for a model that is not in the catalog', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(okResponse(catalog));

      await expect(service.getCatalogEntry('secret-model')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns 404 without calling DIAL Core when the key is unset', async () => {
      const { service, getModels, getModel } = makeService({
        apiKey: undefined,
      });

      await expect(service.getCatalogEntry('gpt-4o')).rejects.toThrow(
        NotFoundException,
      );
      expect(getModels).not.toHaveBeenCalled();
      expect(getModel).not.toHaveBeenCalled();
    });

    it('fetches the list once on a cold cache and shares it with the list route', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(okResponse(catalog));

      await service.getCatalogEntry('gpt-4o');
      await service.getCatalogEntry('claude-opus');
      await service.listCatalog();

      expect(getModels).toHaveBeenCalledOnce();
    });

    it('never calls the per-model DIAL Core lookup', async () => {
      const { service, getModels, getModel } = makeService();
      getModels.mockResolvedValue(okResponse(catalog));

      await service.getCatalogEntry('gpt-4o');
      await service.getCatalogEntry('secret-model').catch(() => undefined);

      expect(getModel).not.toHaveBeenCalled();
    });

    it('returns the list failure unchanged', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(errResponse(401));

      await expect(service.getCatalogEntry('gpt-4o')).rejects.toThrow(
        ServiceUnavailableException,
      );
    });
  });

  describe('HIDDEN_ENTITY_TAGS', () => {
    const hiddenGpt: DialModelDto = {
      ...gpt,
      description_keywords: ['Text', 'HIDDEN'],
    };
    const visibleClaude: DialModelDto = {
      ...claude,
      description_keywords: ['Text'],
    };
    const makeHidingService = () =>
      makeService({ apiKey: CATALOG_KEY }, ['HIDDEN']);

    it('omits hidden models from the catalog list', async () => {
      const { service, getModels } = makeHidingService();
      getModels.mockResolvedValue(
        okResponse({ data: [hiddenGpt, visibleClaude] }),
      );

      await expect(service.listCatalog()).resolves.toEqual({
        data: [visibleClaude],
      });
    });

    it('shares one DIAL Core call and the filtered list across callers', async () => {
      const { service, getModels } = makeHidingService();
      getModels.mockResolvedValue(
        okResponse({ data: [hiddenGpt, visibleClaude] }),
      );

      const first = await service.listCatalog();
      const second = await service.listCatalog();

      expect(getModels).toHaveBeenCalledOnce();
      expect(first).toEqual({ data: [visibleClaude] });
      expect(second).toBe(first);
    });

    it('returns 404 for a hidden model without a per-model DIAL Core call', async () => {
      const { service, getModels, getModel } = makeHidingService();
      getModels.mockResolvedValue(
        okResponse({ data: [hiddenGpt, visibleClaude] }),
      );

      await expect(service.getCatalogEntry('gpt-4o')).rejects.toThrow(
        new NotFoundException('Model not found'),
      );
      expect(getModel).not.toHaveBeenCalled();
    });

    it('returns a model without a hidden tag', async () => {
      const { service, getModels } = makeHidingService();
      getModels.mockResolvedValue(
        okResponse({ data: [hiddenGpt, visibleClaude] }),
      );

      await expect(service.getCatalogEntry('claude-opus')).resolves.toEqual(
        visibleClaude,
      );
    });

    it('does not count hidden models as malformed entries', async () => {
      const { service, getModels } = makeHidingService();
      getModels.mockResolvedValue(
        okResponse({ data: [hiddenGpt, visibleClaude] }),
      );

      await service.listCatalog();

      expect(Logger.prototype.warn).not.toHaveBeenCalled();
    });

    it('returns every entry when no tag is configured', async () => {
      const { service, getModels } = makeService();
      getModels.mockResolvedValue(
        okResponse({ data: [hiddenGpt, visibleClaude] }),
      );

      await expect(service.listCatalog()).resolves.toEqual({
        data: [hiddenGpt, visibleClaude],
      });
    });
  });
});
