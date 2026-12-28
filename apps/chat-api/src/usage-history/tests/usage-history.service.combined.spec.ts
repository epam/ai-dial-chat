import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import { trackAnalyticsCalls } from '../../dial/tests/analytics-call-tracking';
import {
  type FakeAnalyticsServer,
  type FakeResponse,
  type RecordedRequest,
  startFakeAnalytics,
} from '../../dial/tests/fake-analytics.server';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import type { UsageHistorySpan } from '../types/usage-history-span';
import { combineDailyClients, mapClientSplit } from '../usage-history.mapper';
import { UsageHistoryService } from '../usage-history.service';
import {
  adasWithCalls,
  BUDGET,
  executed,
  HOURLY_SCHEMA_PATH,
  hourlyAdas,
  hourlySchemaWithout,
  NOW,
  OWN_ROWS,
  type QueryKind,
  queryKind,
  rows,
  TOKEN,
  type UsageCall,
  withFullPages,
} from './usage-history-service.fixtures';

/*
 * The history read from the rollup with combined queries
 * (openspec/changes/archive/2026-12-17-reduce-usage-history-queries/design.md, D4-D7).
 */

/* The real client mappers, which one case makes throw a defect of the BFF. */
vi.mock('../usage-history.mapper', async (importOriginal) => {
  const mapper =
    await importOriginal<typeof import('../usage-history.mapper')>();
  return {
    ...mapper,
    combineDailyClients: vi.fn(mapper.combineDailyClients),
    mapClientSplit: vi.fn(mapper.mapClientSplit),
  };
});

const { Month } = UsageHistoryPeriod;
/* Seven dates across the end of October. */
const RANGE = { from: '2026-10-28', to: '2026-11-03' };

/* Both groupings, so the same answer serves every scope. */
const groupRow = (
  day: number,
  name: string,
  spend: string | null = '1',
  requests = 1,
) => ({
  usage_day: `2026-11-0${day} 00:00:00`,
  root_deployment: name,
  deployment: name,
  usage_spend: spend,
  usage_requests: requests,
});

const modelRow = (root: string, model: string) => ({
  root_deployment: root,
  deployment: model,
  usage_spend: '1',
  usage_spend_rank: 1,
  usage_requests: 1,
});

const clientRow = (day: number, client: string) => ({
  usage_day: `2026-11-0${day} 00:00:00`,
  usage_client: client,
  usage_spend: '1',
  usage_requests: 1,
});

const pageOf = (
  length: number,
  toRow: (index: number) => object,
): FakeResponse => rows(...Array.from({ length }, (_value, i) => toRow(i)));

describe('UsageHistoryService', () => {
  let analytics: FakeAnalyticsServer;
  let analyticsCalls: ReturnType<typeof trackAnalyticsCalls>;
  let service: UsageHistoryService;
  let logs: ReturnType<typeof vi.spyOn>[];

  /*
   * ConfigService reads process.env before its constructor config, so the
   * analytics URL and the breakdown mode are stubbed in the environment.
   */
  const buildService = (): UsageHistoryService => {
    const config = new ConfigService<EnvironmentVariables>({
      ANALYTICS_TIMEOUT_MS: 1000,
    });
    return new UsageHistoryService(
      new DialAnalyticsClientService(config),
      config,
    );
  };

  const useMode = (mode: string): void => {
    vi.stubEnv('ANALYTICS_BUDGET_BREAKDOWN', mode);
    service = buildService();
  };

  const history = (span: UsageHistorySpan = Month) =>
    service.getUsageHistory(TOKEN, span);
  const budgetHistory = (span: UsageHistorySpan = Month) =>
    service.getUsageHistory(TOKEN, span, BUDGET);

  /* `logs` spies on log, warn and error, in that order. */
  const linesAt = (index: number): string[] =>
    logs[index].mock.calls.map(([line]: unknown[]) => String(line));
  const fallbackLines = (): string[] =>
    linesAt(0).filter((line) => line.includes('separate queries'));

  beforeEach(async () => {
    analyticsCalls = trackAnalyticsCalls();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    analytics = await startFakeAnalytics(hourlyAdas());
    vi.stubEnv('ANALYTICS_URL', analytics.url);
    vi.stubEnv('ANALYTICS_TIMEOUT_MS', undefined);
    service = buildService();
    logs = (['log', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(Logger.prototype, level).mockImplementation(() => undefined),
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await analyticsCalls.settled();
    await analytics.close();
    vi.restoreAllMocks();
  });

  /*
   * Answers no query before `count` of them have arrived, so a query that waits
   * for another one's answer would time out.
   */
  const answerTogether = (
    count: number,
    handler: (request: RecordedRequest) => FakeResponse = hourlyAdas(),
  ) => {
    let arrived = 0;
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    return async (request: RecordedRequest): Promise<FakeResponse> => {
      if (request.path !== '/v1/queries/execute') return handler(request);
      arrived += 1;
      if (arrived === count) open();
      await gate;
      return handler(request);
    };
  };

  /* Delays the answers of some kinds, so that another one is first. */
  const delayed =
    (
      kinds: readonly QueryKind[],
      handler: (request: RecordedRequest) => FakeResponse,
    ) =>
    async (request: RecordedRequest): Promise<FakeResponse> => {
      if (
        request.path === '/v1/queries/execute' &&
        kinds.includes(queryKind(request.body))
      ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return handler(request);
    };

  describe('combined reads', () => {
    it('reads the whole history with three queries sent at once after the schema', async () => {
      analytics.setHandler(answerTogether(3));

      const body = await history();

      expect(body).toMatchObject({
        available: true,
        totals: { spend: 1.75, requests: 42 },
        byModel: [
          { deployment: 'my-app', spend: 1.5, requests: 20 },
          { deployment: 'unattributed', spend: 0.25, requests: 22 },
        ],
      });
      expect(analytics.requests[0].path).toBe(HOURLY_SCHEMA_PATH);
      expect(analytics.requests).toHaveLength(4);
      expect(executed(analytics).sort()).toEqual([
        'combinedClients',
        'combinedGroups',
        'tokens',
      ]);
      expect(fallbackLines()).toEqual([]);
    });

    it.each(['model', 'root'])(
      'reads a budget in %s with three queries sent at once after the schema',
      async (mode) => {
        useMode(mode);
        analytics.setHandler(
          answerTogether(
            3,
            hourlyAdas({
              queries: { combinedGroups: rows(groupRow(2, 'gpt-4o')) },
            }),
          ),
        );

        await expect(budgetHistory()).resolves.toMatchObject({
          available: true,
          byModel: [{ deployment: 'gpt-4o', spend: 1, requests: 1 }],
        });
        expect(analytics.requests).toHaveLength(4);
      },
    );

    it('reads a budget in root_nested with four queries sent at once, none of which names a root or a client', async () => {
      useMode('root_nested');
      analytics.setHandler(
        answerTogether(
          4,
          hourlyAdas({
            queries: {
              combinedModels: rows(
                modelRow('my-app', 'gpt-4o'),
                modelRow('', 'claude'),
                modelRow('unlisted', 'claude'),
              ),
            },
          }),
        ),
      );

      const body = await budgetHistory();

      expect(body.byModel).toEqual([
        {
          deployment: 'my-app',
          spend: 1.5,
          requests: 20,
          servedBy: [{ deployment: 'gpt-4o', spend: 1, requests: 1 }],
        },
        { deployment: 'unattributed', spend: 0.25, requests: 22 },
      ]);
      expect(analytics.requests).toHaveLength(5);
      for (const request of analytics.requests.slice(1)) {
        const text = JSON.stringify(request.body);
        expect(text).toContain(OWN_ROWS);
        expect(text).not.toContain('"op":"in"');
      }
    });

    it('lists no served models when no root is listed by name', async () => {
      useMode('root_nested');
      analytics.setHandler(
        hourlyAdas({
          queries: {
            combinedGroups: rows(groupRow(2, '')),
            combinedModels: rows(modelRow('', 'gpt-4o')),
          },
        }),
      );

      await expect(budgetHistory()).resolves.toMatchObject({
        available: true,
        byModel: [{ deployment: 'unattributed', spend: 1, requests: 1 }],
      });
      expect(executed(analytics)).not.toContain('servedBy');
    });

    it('sends one query when the client type and a token column are hidden, and names neither', async () => {
      analytics.setHandler(
        hourlyAdas({
          hourlySchema: hourlySchemaWithout('client_type', 'prompt_tokens'),
        }),
      );

      const body = await history();

      expect(body).toMatchObject({ available: true });
      expect(body).not.toHaveProperty('byClient');
      expect(body).not.toHaveProperty('tokens');
      expect(executed(analytics)).toEqual(['combinedGroups']);
      const query = JSON.stringify(analytics.requests[1].body);
      expect(query).not.toContain('client_type');
      expect(query).not.toContain('_tokens');
    });

    it('sends the documents of a month with other bounds for a range', async () => {
      await history();
      await history(RANGE);

      const [month, range] = [0, 4].map((start) =>
        analytics.requests
          .slice(start + 1, start + 4)
          .map(({ body }) =>
            JSON.stringify(body).replace(
              /"value_type":"timestamp","value":"\d+"/g,
              '"value_type":"timestamp"',
            ),
          )
          .sort(),
      );
      expect(analytics.requests).toHaveLength(8);
      expect(range).toEqual(month);
    });

    it('answers forbidden when ADAS cannot run the own-rows filter, whichever query is refused first', async () => {
      useMode('root_nested');
      analytics.setHandler(
        delayed(['combinedGroups'], (request) =>
          request.path === HOURLY_SCHEMA_PATH
            ? hourlySchemaWithout()
            : { status: 400 },
        ),
      );

      await expect(budgetHistory()).resolves.toEqual({
        available: false,
        reason: 'forbidden',
      });
      expect(linesAt(2)).toEqual([]);
      expect(
        linesAt(1).filter((line) => line.includes('user_hash')),
      ).toHaveLength(1);
      expect(linesAt(1).join()).not.toContain(TOKEN);
    });

    it.each([400, 503])(
      'answers unavailable when only the served models are refused with %d, before the groups answer',
      async (status) => {
        useMode('root_nested');
        analytics.setHandler(
          delayed(
            ['combinedGroups'],
            hourlyAdas({ queries: { combinedModels: { status } } }),
          ),
        );

        await expect(budgetHistory()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
        expect(linesAt(2)).toHaveLength(1);
      },
    );

    it.each(
      (
        [
          ['no paid call', rows()],
          ['only calls without a root', rows(groupRow(2, ''))],
        ] as [string, FakeResponse][]
      ).flatMap(([window, combinedGroups]) =>
        (
          [
            ['503', { status: 503 }],
            ['400', { status: 400 }],
            ['403', { status: 403 }],
            ['a malformed body', { status: 200, body: {} }],
          ] as [string, FakeResponse][]
        ).map(([failure, combinedModels]) => ({
          window,
          combinedGroups,
          failure,
          combinedModels,
        })),
      ),
    )(
      'stays available with $window when the served models fail with $failure, as no root is listed',
      async ({ combinedGroups, combinedModels }) => {
        useMode('root_nested');
        analytics.setHandler(
          hourlyAdas({ queries: { combinedGroups, combinedModels } }),
        );

        const body = await budgetHistory();

        expect(body).toMatchObject({ available: true });
        expect(JSON.stringify(body)).not.toContain('servedBy');
        expect(linesAt(2)).toEqual([]);
      },
    );

    it.each<[string, FakeResponse]>([
      ['503', { status: 503 }],
      ['a timeout', { hang: true }],
      ['a malformed row', rows(groupRow(2, 'my-app', 'x'))],
      ['a date outside the window', rows(groupRow(9, 'my-app'))],
    ])(
      'answers unavailable, never partial data, when the rows by day and group fail with %s',
      async (_name, combinedGroups) => {
        analytics.setHandler(hourlyAdas({ queries: { combinedGroups } }));

        await expect(history()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
      },
    );

    it.each<[string, FakeResponse]>([
      ['503', { status: 503 }],
      ['400', { status: 400 }],
      ['a timeout', { hang: true }],
    ])(
      'leaves only the clients out when their query fails with %s',
      async (_name, combinedClients) => {
        analytics.setHandler(hourlyAdas({ queries: { combinedClients } }));

        const body = await history();

        expect(body).toMatchObject({
          available: true,
          totals: { spend: 1.75, requests: 42 },
        });
        expect(JSON.stringify(body)).not.toContain('byClient');
        expect(executed(analytics)).not.toContain('clients');
        expect(
          linesAt(1).filter((line) =>
            line.includes('client breakdown omitted, its query failed'),
          ),
        ).toHaveLength(1);
      },
    );

    it('answers unavailable for a malformed client row', async () => {
      analytics.setHandler(
        hourlyAdas({
          queries: { combinedClients: rows(clientRow(9, 'chat')) },
        }),
      );

      await expect(history()).resolves.toEqual({
        available: false,
        reason: 'unavailable',
      });
    });

    it.each<[string, (...args: never[]) => unknown, QueryKind[]]>([
      ['the rows by day and client type', combineDailyClients, []],
      ['the separate client split', mapClientSplit, ['combinedClients']],
    ])(
      'logs a defect in reading %s under its own name, not as a malformed row',
      async (_name, mapper, fullKinds) => {
        vi.mocked(mapper).mockImplementationOnce(() => {
          throw new TypeError('a defect of the BFF');
        });
        analytics.setHandler(withFullPages(hourlyAdas(), fullKinds));

        await expect(history()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
        expect(linesAt(2)).toEqual([expect.stringContaining('(TypeError)')]);
      },
    );
  });

  describe('full combined pages', () => {
    const groupsPage = (length: number) =>
      pageOf(length, (index) =>
        groupRow(1 + (index % 3), `root-${Math.floor(index / 3)}`),
      );
    const modelsPage = (length: number) =>
      pageOf(length, (index) => modelRow('my-app', `model-${index}`));
    const clientsPage = (length: number) =>
      pageOf(length, (index) =>
        clientRow(1 + (index % 3), `client-${index % 50}`),
      );
    /* The answers that match one listed root, for the separate queries. */
    const SERVED = { servedBy: rows(modelRow('my-app', 'gpt-4o')) };

    it.each<[string, QueryKind, (length: number) => FakeResponse, QueryKind[]]>(
      [
        [
          'day and group',
          'combinedGroups',
          groupsPage,
          ['daily', 'ranking', 'dailyModels', 'unattributed'],
        ],
        ['root and deployment', 'combinedModels', modelsPage, ['servedBy']],
        [
          'day and client type',
          'combinedClients',
          clientsPage,
          ['clients', 'dailyClients'],
        ],
      ],
    )(
      'reads the rows by %s again when 1000 come back, and uses 999',
      async (keys, kind, page, separate) => {
        useMode('root_nested');
        const combined: QueryKind[] = [
          'combinedClients',
          'combinedGroups',
          'combinedModels',
          'tokens',
        ];
        analytics.setHandler(
          hourlyAdas({ queries: { ...SERVED, [kind]: page(999) } }),
        );
        await expect(budgetHistory()).resolves.toMatchObject({
          available: true,
        });
        expect(executed(analytics).sort()).toEqual(combined);
        expect(fallbackLines()).toEqual([]);

        const sentBefore = executed(analytics).length;
        analytics.setHandler(
          hourlyAdas({ queries: { ...SERVED, [kind]: page(1000) } }),
        );
        const body = await budgetHistory();

        expect(body).toMatchObject({
          available: true,
          totals: { spend: 1.75, requests: 42 },
        });
        expect(executed(analytics).slice(sentBefore).sort()).toEqual(
          [...combined, ...separate].sort(),
        );
        expect(fallbackLines()).toHaveLength(1);
        expect(fallbackLines()[0]).toContain(`query by ${keys} fills its page`);
      },
    );

    it('uses the rows of more than 100 client types, and lists the first 100', async () => {
      analytics.setHandler(
        hourlyAdas({
          queries: {
            combinedClients: pageOf(101, (index) =>
              clientRow(2, `client-${index}`),
            ),
          },
        }),
      );

      expect((await history()).byClient).toHaveLength(100);
      expect(executed(analytics)).not.toContain('clients');
      expect(fallbackLines()).toEqual([]);
    });

    it('keeps the served models of the roots the separate ranking lists', async () => {
      useMode('root_nested');
      analytics.setHandler(
        withFullPages(
          hourlyAdas({
            queries: {
              combinedModels: rows(
                modelRow('my-app', 'gpt-4o'),
                modelRow('root-1', 'claude'),
              ),
            },
          }),
          ['combinedGroups'],
        ),
      );

      expect((await budgetHistory()).byModel?.[0]).toEqual({
        deployment: 'my-app',
        spend: 1.5,
        requests: 20,
        servedBy: [{ deployment: 'gpt-4o', spend: 1, requests: 1 }],
      });
      expect(executed(analytics)).not.toContain('servedBy');
    });

    it('makes twelve calls in four steps when every page is full', async () => {
      useMode('root_nested');
      const answer = withFullPages(hourlyAdas({ queries: SERVED }));
      /*
       * The calls of each step. None of a step is answered before all of them
       * have arrived, so a call that waited for another of its step would time
       * out, however slow the machine is.
       */
      const STEPS = [1, 4, 3, 4];
      let step = 0;
      let waiting: (() => void)[] = [];
      analytics.setHandler(async (request) => {
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
          if (waiting.length < STEPS[step]) return;
          const arrived = waiting;
          waiting = [];
          step += 1;
          for (const open of arrived) open();
        });
        return answer(request);
      });

      await expect(budgetHistory()).resolves.toMatchObject({ available: true });

      expect(step).toBe(4);
      expect(analytics.requests).toHaveLength(12);
    });

    /*
     * A full page by day and group always lists a root: at most three rows a
     * date (no root, `other`, `unattributed`) over at most 31 dates name none.
     */
    it.each([400, 503])(
      'answers unavailable without a separate query when the rows by day and group fill their page and the served models are refused with %d',
      async (status) => {
        useMode('root_nested');
        analytics.setHandler(
          withFullPages(
            hourlyAdas({ queries: { combinedModels: { status } } }),
            ['combinedGroups'],
          ),
        );

        await expect(budgetHistory()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
        await analyticsCalls.settled();
        expect(executed(analytics).sort()).toEqual([
          'combinedClients',
          'combinedGroups',
          'combinedModels',
          'tokens',
        ]);
        expect(linesAt(2)).toHaveLength(1);
      },
    );

    it.each(
      (
        [
          'daily',
          'ranking',
          'dailyModels',
          'unattributed',
          'servedBy',
        ] as QueryKind[]
      ).flatMap((kind) => [400, 503].map((status) => ({ kind, status }))),
    )(
      'answers unavailable when the separate $kind query is refused with $status',
      async ({ kind, status }) => {
        useMode('root_nested');
        analytics.setHandler(
          withFullPages(
            hourlyAdas({ queries: { ...SERVED, [kind]: { status } } }),
          ),
        );

        await expect(budgetHistory()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
        expect(linesAt(2)).toHaveLength(1);
      },
    );

    it.each<[string, QueryKind, object]>([
      ['client split', 'clients', { usage_client: 1 }],
      ['per-day client split', 'dailyClients', clientRow(9, 'chat')],
    ])(
      'answers unavailable for a malformed row of the separate %s',
      async (_name, kind, row) => {
        analytics.setHandler(
          withFullPages(hourlyAdas({ queries: { [kind]: rows(row) } }), [
            'combinedClients',
          ]),
        );

        await expect(history()).resolves.toEqual({
          available: false,
          reason: 'unavailable',
        });
      },
    );

    it('ends the served models with the rest of the root when the separate page is full too', async () => {
      useMode('root_nested');
      const tiny = { usage_spend: '0.001', usage_requests: 0 };
      analytics.setHandler(
        withFullPages(
          hourlyAdas({
            queries: {
              servedBy: pageOf(1000, (index) => ({
                ...modelRow('my-app', `model-${index}`),
                ...tiny,
              })),
            },
          }),
          ['combinedModels'],
        ),
      );

      const servedBy = (await budgetHistory()).byModel?.[0].servedBy;

      expect(servedBy).toHaveLength(1001);
      /* The root has spend 1.5 and 20 requests; the listed models hold 1 and 0. */
      expect(servedBy?.at(-1)).toEqual({
        deployment: 'other',
        spend: 0.5,
        requests: 20,
      });
    });

    it.each(
      (['clients', 'dailyClients'] as QueryKind[]).flatMap((kind) =>
        [400, 503].map((status) => ({ kind, status })),
      ),
    )(
      'leaves only the clients out when the separate $kind query is refused with $status',
      async ({ kind, status }) => {
        analytics.setHandler(
          withFullPages(hourlyAdas({ queries: { [kind]: { status } } }), [
            'combinedClients',
          ]),
        );

        const body = await history();

        expect(body).toMatchObject({ available: true });
        expect(JSON.stringify(body)).not.toContain('byClient');
        expect(
          linesAt(1).filter((line) =>
            line.includes('client breakdown omitted'),
          ),
        ).toHaveLength(1);
      },
    );

    /*
     * Calls on every date from 27 October to 3 November: twelve roots, models
     * and clients, two of them with the reserved names, calls without a root,
     * equal spends, failed calls, and spends below a millionth of a dollar.
     */
    const PRICES = [5, 5, 3, 0.1, 0.2, 0.0000004, 0.1234565, 2, 1, 0.7, 0.3];
    const NAMES = [
      'other',
      'unattributed',
      ...Array.from({ length: 10 }, (_value, index) => `name-${index}`),
    ];
    const CALLS: UsageCall[] = Array.from({ length: 8 }, (_value, day) =>
      NAMES.flatMap((name, index): UsageCall[] => {
        const time = new Date(
          Date.UTC(2026, 9, 27 + day, (index * 2) % 10, day),
        ).toISOString();
        const paid = { budget: BUDGET, outcome: 'paid' as const };
        const isFailed = index === 11 || (day === 4 && index % 2 === 0);
        return [
          {
            time,
            deployment: name,
            client: index === 5 ? '' : `client-${name}`,
            promptTokens: 100,
            ...(isFailed ? {} : { price: PRICES[index] }),
            ...paid,
          },
          ...(index % 3 === 0
            ? [
                {
                  time,
                  deployment: `model-${day % 3}`,
                  root: name,
                  parent: name,
                  client: name === 'other' ? 'other' : 'chat',
                  price: 0.0000003,
                  ...paid,
                },
              ]
            : []),
          ...(index === 4
            ? [{ time, deployment: name, root: null, price: 0.5, ...paid }]
            : []),
        ];
      }),
    ).flat();

    describe.each<[string, UsageHistorySpan]>([
      ['a month', Month],
      ['a range across a month boundary', RANGE],
    ])('%s', (_name, span) => {
      it.each<[string, string, () => ReturnType<typeof history>]>([
        ['the whole history', 'model', () => history(span)],
        ['a budget in model', 'model', () => budgetHistory(span)],
        ['a budget in root', 'root', () => budgetHistory(span)],
        ['a budget in root_nested', 'root_nested', () => budgetHistory(span)],
      ])(
        'is the same from combined and from separate queries for %s',
        async (_scope, mode, read) => {
          useMode(mode);
          analytics.setHandler(adasWithCalls('rollup', CALLS));
          const combined = await read();
          expect(executed(analytics)).not.toContain('ranking');

          analytics.setHandler(withFullPages(adasWithCalls('rollup', CALLS)));
          const separate = await read();
          expect(executed(analytics)).toContain('ranking');

          expect(combined).toMatchObject({ available: true });
          expect(combined.byModel?.length).toBeGreaterThan(10);
          expect(combined.byClient?.length).toBeGreaterThan(10);
          expect(combined).toEqual(separate);
          expect(JSON.stringify(combined)).toBe(JSON.stringify(separate));
        },
      );
    });
  });
});
