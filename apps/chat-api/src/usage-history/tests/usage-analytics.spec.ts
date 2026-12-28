import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialAnalyticsClientService } from '../../dial/dial-analytics-client.service';
import { DialAnalyticsFailure } from '../../dial/dial-analytics-failure';
import { DialAnalyticsFailureReason } from '../../dial/types/dial-analytics-failure-reason';
import {
  HOURLY_TOTALS_FIELDS,
  hourlyHistoryFields,
  type UsageBudget,
  type UsageBudgetRequest,
} from '../queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryUnavailableReason } from '../types/usage-history-unavailable-reason';
import {
  ANALYTICS_REQUEST_CONCURRENCY,
  createAnalyticsCallLimiter,
  describeMissingBudgetColumns,
  discoverHourlySchema,
  discoverSessionSchema,
  discoverUsageSchema,
  forbiddenHint,
  missingTotalsColumns,
  OWN_ROWS_HINT,
  readHourlySchema,
  reportQueryFailure,
  reportSchemaFailure,
} from '../usage-analytics';
import { UsageHistoryMappingError } from '../usage-history.mapper';

const SUBJECT = 'Usage totals (month)';
const ENTITY = 'user_usage_hourly';
const TOKEN = 'secret-access-token';

/* An exception as the DIAL Analytics result helpers throw it. */
const fromAnalytics = <T extends Error>(
  exception: T,
  failure: DialAnalyticsFailure,
): T => {
  exception.cause = failure;
  return exception;
};

describe('usage analytics', () => {
  let logger: Logger;
  let warn: ReturnType<typeof vi.spyOn>;
  let error: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    logger = new Logger('test');
    warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);
    error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const logged = (): string =>
    JSON.stringify([...warn.mock.calls, ...error.mock.calls]);

  describe('reportSchemaFailure', () => {
    it.each([
      ['a refused token', new UnauthorizedException()],
      ['a refused read', new ForbiddenException()],
      ['a table the caller has no grant on (404)', new NotFoundException()],
    ])('answers forbidden at warn with the grant hint for %s', (_, failure) => {
      expect(reportSchemaFailure(logger, SUBJECT, ENTITY, failure)).toBe(
        UsageHistoryUnavailableReason.Forbidden,
      );
      expect(warn).toHaveBeenCalledOnce();
      expect(error).not.toHaveBeenCalled();
      expect(logged()).toContain(SUBJECT);
      expect(logged()).toContain(forbiddenHint(ENTITY));
      expect(logged()).toContain('read grant on user_usage_hourly');
    });

    it.each([
      ['a rejected read', new BadRequestException()],
      ['a gateway error', new BadGatewayException()],
    ])('answers unavailable at error for %s', (_, failure) => {
      expect(reportSchemaFailure(logger, SUBJECT, ENTITY, failure)).toBe(
        UsageHistoryUnavailableReason.Unavailable,
      );
      expect(error).toHaveBeenCalledOnce();
      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe('reportQueryFailure', () => {
    it.each([
      ['a refused token', new UnauthorizedException()],
      ['a refused read', new ForbiddenException()],
      ['an unreadable table', new NotFoundException()],
    ])('answers forbidden at warn for %s', (_, failure) => {
      expect(reportQueryFailure(logger, SUBJECT, ENTITY, failure, true)).toBe(
        UsageHistoryUnavailableReason.Forbidden,
      );
      expect(warn).toHaveBeenCalledOnce();
      expect(logged()).toContain('read grant on user_usage_hourly');
      expect(error).not.toHaveBeenCalled();
    });

    it('answers forbidden with the own-rows hint for a 400 before ADAS accepted the filter', () => {
      expect(
        reportQueryFailure(
          logger,
          SUBJECT,
          ENTITY,
          new BadRequestException(),
          false,
        ),
      ).toBe(UsageHistoryUnavailableReason.Forbidden);
      expect(warn).toHaveBeenCalledOnce();
      expect(logged()).toContain(OWN_ROWS_HINT);
      expect(error).not.toHaveBeenCalled();
    });

    it.each([
      ['a 400 after ADAS accepted the filter', new BadRequestException(), true],
      ['a server error', new BadGatewayException(), false],
      [
        'a timeout',
        new ServiceUnavailableException('DIAL Analytics request timed out'),
        false,
      ],
      [
        'an unexpected response',
        new UsageHistoryMappingError('A spend cell is not a decimal number'),
        false,
      ],
    ])('answers unavailable at error for %s', (_, failure, accepted) => {
      expect(
        reportQueryFailure(logger, SUBJECT, ENTITY, failure, accepted),
      ).toBe(UsageHistoryUnavailableReason.Unavailable);
      expect(error).toHaveBeenCalledOnce();
      expect(warn).not.toHaveBeenCalled();
      expect(logged()).toContain(SUBJECT);
    });

    it('never logs the token or the error message', () => {
      reportQueryFailure(
        logger,
        SUBJECT,
        ENTITY,
        new BadGatewayException(`upstream echoed ${TOKEN}`),
        false,
      );
      reportQueryFailure(
        logger,
        SUBJECT,
        ENTITY,
        new UsageHistoryMappingError(`row value ${TOKEN}`),
        false,
      );
      expect(logged()).not.toContain(TOKEN);
    });
  });

  describe('the outcome in each line', () => {
    it.each<[string, Parameters<typeof DialAnalyticsFailure.of>[0], string]>([
      [
        'a refused connection',
        DialAnalyticsFailureReason.Unreachable,
        'DIAL Analytics was unreachable',
      ],
      [
        'a timeout',
        DialAnalyticsFailureReason.TimedOut,
        'DIAL Analytics timed out',
      ],
      [
        'an ingress page served with 200',
        DialAnalyticsFailureReason.UnreadableBody,
        'DIAL Analytics answered an unreadable body',
      ],
    ])('names %s instead of a 503 ADAS never sent', (_, reason, phrase) => {
      reportQueryFailure(
        logger,
        SUBJECT,
        ENTITY,
        fromAnalytics(
          new ServiceUnavailableException(
            'DIAL Analytics is currently unavailable',
          ),
          DialAnalyticsFailure.of(reason),
        ),
        true,
      );

      expect(error).toHaveBeenCalledWith(`${SUBJECT} unavailable: ${phrase}`);
      expect(logged()).not.toContain('503');
      expect(logged()).not.toContain('Exception');
    });

    it('names the raw ADAS 5xx status, not the mapped 502', () => {
      reportSchemaFailure(
        logger,
        SUBJECT,
        ENTITY,
        fromAnalytics(
          new BadGatewayException(),
          DialAnalyticsFailure.answered(503),
        ),
      );

      expect(error).toHaveBeenCalledWith(
        `${SUBJECT} unavailable: DIAL Analytics answered 503`,
      );
    });

    it('names the raw status of a refusal without the exception class', () => {
      reportSchemaFailure(
        logger,
        SUBJECT,
        ENTITY,
        fromAnalytics(
          new ForbiddenException(),
          DialAnalyticsFailure.answered(403),
        ),
      );

      expect(logged()).toContain(
        `${SUBJECT} refused: DIAL Analytics answered 403 to the caller's session token`,
      );
      expect(logged()).not.toContain('ForbiddenException');
    });

    it('names the raw status of a rejected own-rows filter', () => {
      reportQueryFailure(
        logger,
        SUBJECT,
        ENTITY,
        fromAnalytics(
          new BadRequestException(),
          DialAnalyticsFailure.answered(400),
        ),
        false,
      );

      expect(logged()).toContain(
        `${SUBJECT} refused: DIAL Analytics answered 400 to a usage query`,
      );
    });

    it('names a row it cannot map as a failure to read the answer, not a failed call', () => {
      reportQueryFailure(
        logger,
        SUBJECT,
        ENTITY,
        new UsageHistoryMappingError('A spend cell is not a decimal number'),
        false,
      );

      expect(error).toHaveBeenCalledWith(
        `${SUBJECT} unavailable: chat-api could not read the DIAL Analytics answer (UsageHistoryMappingError)`,
      );
    });
  });

  describe('discoverUsageSchema', () => {
    it('reports which optional columns the caller schema lists', () => {
      expect(
        discoverUsageSchema({
          fields: [
            { name: 'budget_cost_object' },
            { name: 'budget_policy' },
            { name: 'budget_outcome' },
          ],
        } as never),
      ).toEqual({
        exposed: false,
        missingBudgetColumns: [],
        rootColumn: false,
        missingTokenColumns: [
          'prompt_tokens',
          'cached_prompt_tokens',
          'cache_creation_tokens',
          'event_kind',
          'deployment_price',
        ],
      });
    });

    it('reports no missing token column when the schema lists all five', () => {
      expect(
        discoverUsageSchema({
          fields: [
            { name: 'prompt_tokens' },
            { name: 'cached_prompt_tokens' },
            { name: 'cache_creation_tokens' },
            { name: 'event_kind' },
            { name: 'deployment_price' },
          ],
        } as never).missingTokenColumns,
      ).toEqual([]);
    });

    it('names the model price the token totals test when an allowlist hides it', () => {
      expect(
        discoverUsageSchema({
          fields: [
            { name: 'prompt_tokens' },
            { name: 'cached_prompt_tokens' },
            { name: 'cache_creation_tokens' },
            { name: 'event_kind' },
            { name: 'total_price' },
          ],
        } as never).missingTokenColumns,
      ).toEqual(['deployment_price']);
    });

    it('names the token column a columns allowlist hides', () => {
      expect(
        discoverUsageSchema({
          fields: [
            { name: 'prompt_tokens' },
            { name: 'cached_prompt_tokens' },
            { name: 'event_kind' },
            { name: 'deployment_price' },
          ],
        } as never).missingTokenColumns,
      ).toEqual(['cache_creation_tokens']);
    });

    it('reads a schema without a field list as listing nothing', () => {
      expect(discoverUsageSchema({} as never)).toEqual({
        exposed: false,
        missingBudgetColumns: [],
        rootColumn: false,
        missingTokenColumns: [
          'prompt_tokens',
          'cached_prompt_tokens',
          'cache_creation_tokens',
          'event_kind',
          'deployment_price',
        ],
      });
    });
  });

  describe('missingTotalsColumns', () => {
    const schemaOf = (names: readonly string[]) =>
      ({ fields: names.map((name) => ({ name })) }) as never;

    it('reports nothing missing when the schema lists every budget column and the price', () => {
      expect(
        missingTotalsColumns(
          schemaOf([
            'budget_cost_object',
            'budget_policy',
            'budget_outcome',
            'deployment_price',
          ]),
        ),
      ).toEqual([]);
    });

    it('needs neither budget_policy nor budget_cost_object', () => {
      expect(
        missingTotalsColumns(schemaOf(['budget_outcome', 'deployment_price'])),
      ).toEqual([]);
    });

    it('names deployment_price when the schema hides it', () => {
      expect(
        missingTotalsColumns(
          schemaOf(['budget_cost_object', 'budget_policy', 'budget_outcome']),
        ),
      ).toEqual(['deployment_price']);
    });

    it('names both columns when the field list is malformed', () => {
      expect(missingTotalsColumns({ fields: 'oops' } as never)).toEqual([
        'budget_outcome',
        'deployment_price',
      ]);
    });
  });

  describe('discoverSessionSchema', () => {
    const SESSION_COLUMNS = [
      'usage_client_identity.client_session_id',
      'usage_client_identity.client_session_source',
      'usage_client_identity.client_type',
      'trace_id',
      'deployment_price',
    ];
    const BUDGET_COLUMNS = [
      'budget_cost_object',
      'budget_policy',
      'budget_outcome',
    ];
    const TOKEN_COLUMNS = ['prompt_tokens', 'cached_prompt_tokens'];
    /* The user scope's model-call condition reads these beside SESSION_COLUMNS. */
    const MODEL_CALL_COLUMNS = [
      'event_kind',
      'success',
      'deployment',
      'budget_outcome',
    ];
    const USER_SCOPE_COLUMNS = [...SESSION_COLUMNS, ...MODEL_CALL_COLUMNS];
    const schemaOf = (names: readonly string[]) =>
      ({ fields: names.map((name) => ({ name })) }) as never;

    it('reports nothing missing when the schema lists every column', () => {
      expect(
        discoverSessionSchema(
          schemaOf([
            ...USER_SCOPE_COLUMNS,
            ...BUDGET_COLUMNS,
            ...TOKEN_COLUMNS,
            'mcp_method',
          ]),
        ),
      ).toEqual({
        missingSessionColumns: [],
        missingBudgetColumns: [],
        missingModelCallColumns: [],
        missingTokenColumns: [],
        missingMcpColumns: [],
      });
    });

    it.each(SESSION_COLUMNS)(
      'names the session column %s when the schema hides it',
      (hidden) => {
        expect(
          discoverSessionSchema(
            schemaOf(USER_SCOPE_COLUMNS.filter((name) => name !== hidden)),
          ),
        ).toMatchObject({
          missingSessionColumns: [hidden],
          missingModelCallColumns: [],
        });
      },
    );

    it.each(MODEL_CALL_COLUMNS)(
      'names the model-call column %s apart, not as a session column, when the schema hides it',
      (hidden) => {
        expect(
          discoverSessionSchema(
            schemaOf(USER_SCOPE_COLUMNS.filter((name) => name !== hidden)),
          ),
        ).toMatchObject({
          missingSessionColumns: [],
          missingModelCallColumns: [hidden],
        });
      },
    );

    it('requires no model-call column but the budget ones for a budget, and reports none missing', () => {
      expect(
        discoverSessionSchema(
          schemaOf([...SESSION_COLUMNS, ...BUDGET_COLUMNS]),
          {
            costObject: 'engineering',
            policy: 'policies/pro',
          },
        ),
      ).toMatchObject({
        missingSessionColumns: [],
        missingBudgetColumns: [],
        missingModelCallColumns: [],
      });
    });

    it('names the budget column an allowlist hides', () => {
      expect(
        discoverSessionSchema(
          schemaOf([...SESSION_COLUMNS, 'budget_cost_object', 'budget_policy']),
          { costObject: 'engineering', policy: 'policies/pro' },
        ).missingBudgetColumns,
      ).toEqual(['budget_outcome']);
    });

    it('names the token columns and event_kind a columns allowlist hides', () => {
      const discovery = discoverSessionSchema(
        schemaOf([...SESSION_COLUMNS, 'prompt_tokens', 'mcp_method']),
      );
      expect(discovery.missingTokenColumns).toEqual([
        'cached_prompt_tokens',
        'event_kind',
      ]);
      expect(discovery.missingMcpColumns).toEqual(['event_kind']);
    });

    it('names mcp_method when only the MCP count lacks its column', () => {
      expect(
        discoverSessionSchema(
          schemaOf([...SESSION_COLUMNS, ...TOKEN_COLUMNS, 'event_kind']),
        ).missingMcpColumns,
      ).toEqual(['mcp_method']);
    });

    it('does not require the cache-creation column the sessions never read', () => {
      expect(
        discoverSessionSchema(
          schemaOf([...SESSION_COLUMNS, ...TOKEN_COLUMNS, 'event_kind']),
        ).missingTokenColumns,
      ).toEqual([]);
    });

    it('reads a schema without a field list as listing nothing', () => {
      expect(discoverSessionSchema({} as never)).toEqual({
        missingSessionColumns: SESSION_COLUMNS,
        missingBudgetColumns: [],
        missingModelCallColumns: MODEL_CALL_COLUMNS,
        missingTokenColumns: [...TOKEN_COLUMNS, 'event_kind'],
        missingMcpColumns: ['event_kind', 'mcp_method'],
      });
    });
  });

  describe('the columns of a requested budget', () => {
    const schemaOf = (...names: string[]) =>
      ({ fields: names.map((name) => ({ name })) }) as never;
    const BY_POLICY = { costObject: 'engineering', policy: 'policies/pro' };
    const INSTANCE = { budget: 'engineering/alice' };

    /* Both routes read their budget columns through their own discovery. */
    it.each([
      ['history', discoverUsageSchema],
      ['sessions', discoverSessionSchema],
    ] as const)(
      'asks the %s schema only for the columns of the way the budget is named',
      (_route, discover) => {
        const withoutAssignment = schemaOf(
          'budget_cost_object',
          'budget_policy',
          'budget_outcome',
        );
        const withoutCostObject = schemaOf(
          'budget_assignment',
          'budget_policy',
          'budget_outcome',
        );
        const missing = (
          schema: never,
          budget?: UsageBudgetRequest,
        ): string[] => discover(schema, budget).missingBudgetColumns;

        expect(missing(withoutAssignment, BY_POLICY)).toEqual([]);
        expect(missing(withoutAssignment, INSTANCE)).toEqual([
          'budget_assignment',
        ]);
        expect(missing(withoutCostObject, BY_POLICY)).toEqual([
          'budget_cost_object',
        ]);
        expect(missing(withoutCostObject, INSTANCE)).toEqual([]);
        expect(missing(schemaOf())).toEqual([]);
      },
    );

    it('names every hidden column of an instance and the grant, never the requested id', () => {
      const line = describeMissingBudgetColumns(INSTANCE, [
        'budget_assignment',
        'budget_policy',
      ]);

      expect(line).toContain('does not list budget_assignment, budget_policy;');
      expect(line).toContain('`*` grant on dial_usage_log');
      expect(line).toContain('SYNC_SENSITIVE_COLUMNS');
      expect(line).not.toContain(INSTANCE.budget);
    });

    it('keeps the line of a budget named by cost object and policy', () => {
      expect(
        describeMissingBudgetColumns(BY_POLICY, ['budget_policy']),
      ).toContain('has no budget columns');
    });
  });

  describe('discoverHourlySchema', () => {
    const schemaOf = (names: readonly string[]) =>
      ({ fields: names.map((name) => ({ name })) }) as never;
    const budgetOf = (breakdown: UsageHistoryBudgetBreakdown): UsageBudget => ({
      costObject: 'engineering',
      policy: 'policies/company/pro',
      breakdown,
    });
    const EVERY_COLUMN = [
      'user_hash',
      'hour',
      'root_deployment',
      'deployment',
      'client_type',
      'root_client_type',
      'budget_cost_object',
      'budget_policy',
      'budget_outcome',
      'spend',
      'requests',
      'calls',
      'prompt_tokens',
      'cached_prompt_tokens',
      'cache_creation_tokens',
    ];

    it('requires the root, the deployment, spend and top-level requests for the whole history', () => {
      expect(hourlyHistoryFields()).toEqual([
        'user_hash',
        'hour',
        'root_deployment',
        'deployment',
        'spend',
        'requests',
      ]);
    });

    it.each([
      [UsageHistoryBudgetBreakdown.Model, ['deployment']],
      [UsageHistoryBudgetBreakdown.Root, ['root_deployment']],
      [
        UsageHistoryBudgetBreakdown.RootNested,
        ['root_deployment', 'deployment'],
      ],
    ])(
      'requires the budget columns, spend, calls and the %s group of a budget history',
      (breakdown, groups) => {
        expect(hourlyHistoryFields(budgetOf(breakdown))).toEqual([
          'user_hash',
          'hour',
          'budget_cost_object',
          'budget_policy',
          'budget_outcome',
          'spend',
          'calls',
          ...groups,
        ]);
      },
    );

    it('requires the assignment instead of the cost object for a budget instance', () => {
      expect(
        hourlyHistoryFields({
          budget: 'engineering/alice',
          breakdown: UsageHistoryBudgetBreakdown.Model,
        }),
      ).toEqual([
        'user_hash',
        'hour',
        'budget_assignment',
        'budget_policy',
        'budget_outcome',
        'spend',
        'calls',
        'deployment',
      ]);
    });

    it('requires the outcome, spend and calls for the totals, not the budget policy', () => {
      expect(HOURLY_TOTALS_FIELDS).toEqual([
        'user_hash',
        'hour',
        'budget_outcome',
        'spend',
        'calls',
      ]);
    });

    it('reports nothing missing and every optional column when the schema lists them all', () => {
      expect(
        discoverHourlySchema(schemaOf(EVERY_COLUMN), hourlyHistoryFields()),
      ).toEqual({
        missingRequired: [],
        clientColumn: true,
        rootClientColumn: true,
        missingTokenColumns: [],
      });
    });

    it('names the required columns an allowlist hides, in their order', () => {
      expect(
        discoverHourlySchema(
          schemaOf(
            EVERY_COLUMN.filter(
              (name) => name !== 'budget_policy' && name !== 'calls',
            ),
          ),
          hourlyHistoryFields(budgetOf(UsageHistoryBudgetBreakdown.Model)),
        ).missingRequired,
      ).toEqual(['budget_policy', 'calls']);
    });

    it('reports the optional client and token columns apart from the required ones', () => {
      expect(
        discoverHourlySchema(
          schemaOf(
            EVERY_COLUMN.filter(
              (name) =>
                name !== 'client_type' &&
                name !== 'root_client_type' &&
                name !== 'cache_creation_tokens',
            ),
          ),
          HOURLY_TOTALS_FIELDS,
        ),
      ).toEqual({
        missingRequired: [],
        clientColumn: false,
        rootClientColumn: false,
        missingTokenColumns: ['cache_creation_tokens'],
      });
    });

    it('reads a schema without a field list as listing nothing', () => {
      expect(discoverHourlySchema({} as never, HOURLY_TOTALS_FIELDS)).toEqual({
        missingRequired: [...HOURLY_TOTALS_FIELDS],
        clientColumn: false,
        rootClientColumn: false,
        missingTokenColumns: [
          'prompt_tokens',
          'cached_prompt_tokens',
          'cache_creation_tokens',
        ],
      });
    });
  });

  describe('readHourlySchema', () => {
    const analyticsAnswering = (
      status: number,
      data?: unknown,
    ): {
      analytics: DialAnalyticsClientService;
      getEntitySchema: ReturnType<typeof vi.fn>;
    } => {
      const getEntitySchema = vi.fn().mockResolvedValue({
        data,
        response: { ok: status < 400, status },
      });
      return {
        analytics: {
          client: { getEntitySchema },
        } as unknown as DialAnalyticsClientService,
        getEntitySchema,
      };
    };

    it('reads the schema of user_usage_hourly with the caller token, expecting a 404', async () => {
      const schema = { entity: 'user_usage_hourly', fields: [] };
      const { analytics, getEntitySchema } = analyticsAnswering(200, schema);
      await expect(readHourlySchema(analytics, TOKEN)).resolves.toEqual(schema);
      expect(getEntitySchema).toHaveBeenCalledWith('user_usage_hourly', {
        headers: {
          Authorization: `Bearer ${TOKEN}`,
          'X-Chat-Expected-Status': '404',
        },
      });
    });

    it('throws NotFoundException when ADAS has no such entity for the caller', async () => {
      await expect(
        readHourlySchema(analyticsAnswering(404).analytics, TOKEN),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('createAnalyticsCallLimiter', () => {
    /* A call that resolves or rejects only when the test says so. */
    const deferred = <T>() => {
      let resolve!: (value: T) => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
    const flush = async (): Promise<void> => {
      for (let i = 0; i < 5; i += 1) await Promise.resolve();
    };

    it('keeps four calls in flight per request', () => {
      expect(ANALYTICS_REQUEST_CONCURRENCY).toBe(4);
    });

    it('starts a fifth call only after one of four finishes', async () => {
      const limiter = createAnalyticsCallLimiter(4);
      const calls = Array.from({ length: 5 }, () => deferred<string>());
      const started: number[] = [];
      const results = calls.map((call, index) =>
        limiter.run(() => {
          started.push(index);
          return call.promise;
        }),
      );
      await flush();
      expect(started).toEqual([0, 1, 2, 3]);

      calls[2].resolve('third');
      await flush();
      expect(started).toEqual([0, 1, 2, 3, 4]);
      await expect(results[2]).resolves.toBe('third');
    });

    it('starts waiting calls in the order they were made', async () => {
      const limiter = createAnalyticsCallLimiter(1);
      const first = deferred<void>();
      const started: string[] = [];
      void limiter.run(() => {
        started.push('first');
        return first.promise;
      });
      const later = ['second', 'third', 'fourth'].map((name) =>
        limiter.run(async () => {
          started.push(name);
        }),
      );
      first.resolve();
      await Promise.all(later);
      expect(started).toEqual(['first', 'second', 'third', 'fourth']);
    });

    it('frees the slot of a call that fails', async () => {
      const limiter = createAnalyticsCallLimiter(1);
      const failure = new Error('boom');
      const failed = limiter.run(() => Promise.reject(failure));
      const next = limiter.run(() => Promise.resolve('next'));
      await expect(failed).rejects.toBe(failure);
      await expect(next).resolves.toBe('next');
    });

    it('does not share slots between two limiters', async () => {
      const first = createAnalyticsCallLimiter(1);
      const second = createAnalyticsCallLimiter(1);
      const held = deferred<void>();
      void first.run(() => held.promise);
      let started = false;
      const other = second.run(async () => {
        started = true;
      });
      await other;
      expect(started).toBe(true);
      held.resolve();
    });
  });
});
