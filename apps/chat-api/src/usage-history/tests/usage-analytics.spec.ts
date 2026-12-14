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
import { DialAnalyticsFailure } from '../../dial/dial-analytics-failure';
import { DialAnalyticsFailureReason } from '../../dial/types/dial-analytics-failure-reason';
import { UsageHistoryUnavailableReason } from '../types/usage-history-unavailable-reason';
import {
  discoverSessionSchema,
  discoverUsageSchema,
  FORBIDDEN_HINT,
  missingTotalsColumns,
  OWN_ROWS_HINT,
  reportQueryFailure,
  reportSchemaFailure,
} from '../usage-analytics';
import { UsageHistoryMappingError } from '../usage-history.mapper';

const SUBJECT = 'Usage totals (month)';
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
      expect(reportSchemaFailure(logger, SUBJECT, failure)).toBe(
        UsageHistoryUnavailableReason.Forbidden,
      );
      expect(warn).toHaveBeenCalledOnce();
      expect(error).not.toHaveBeenCalled();
      expect(logged()).toContain(SUBJECT);
      expect(logged()).toContain(FORBIDDEN_HINT);
    });

    it.each([
      ['a rejected read', new BadRequestException()],
      ['a gateway error', new BadGatewayException()],
    ])('answers unavailable at error for %s', (_, failure) => {
      expect(reportSchemaFailure(logger, SUBJECT, failure)).toBe(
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
      expect(reportQueryFailure(logger, SUBJECT, failure, true)).toBe(
        UsageHistoryUnavailableReason.Forbidden,
      );
      expect(warn).toHaveBeenCalledOnce();
      expect(error).not.toHaveBeenCalled();
    });

    it('answers forbidden with the own-rows hint for a 400 before ADAS accepted the filter', () => {
      expect(
        reportQueryFailure(logger, SUBJECT, new BadRequestException(), false),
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
      expect(reportQueryFailure(logger, SUBJECT, failure, accepted)).toBe(
        UsageHistoryUnavailableReason.Unavailable,
      );
      expect(error).toHaveBeenCalledOnce();
      expect(warn).not.toHaveBeenCalled();
      expect(logged()).toContain(SUBJECT);
    });

    it('never logs the token or the error message', () => {
      reportQueryFailure(
        logger,
        SUBJECT,
        new BadGatewayException(`upstream echoed ${TOKEN}`),
        false,
      );
      reportQueryFailure(
        logger,
        SUBJECT,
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
        budgetColumns: true,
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
        budgetColumns: false,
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
    const schemaOf = (names: readonly string[]) =>
      ({ fields: names.map((name) => ({ name })) }) as never;

    it('reports nothing missing when the schema lists every column', () => {
      expect(
        discoverSessionSchema(
          schemaOf([
            ...SESSION_COLUMNS,
            ...BUDGET_COLUMNS,
            ...TOKEN_COLUMNS,
            'event_kind',
            'mcp_method',
          ]),
        ),
      ).toEqual({
        missingSessionColumns: [],
        budgetColumns: true,
        missingTokenColumns: [],
        missingMcpColumns: [],
      });
    });

    it.each(SESSION_COLUMNS)(
      'names the session column %s when the schema hides it',
      (hidden) => {
        expect(
          discoverSessionSchema(
            schemaOf(SESSION_COLUMNS.filter((name) => name !== hidden)),
          ).missingSessionColumns,
        ).toEqual([hidden]);
      },
    );

    it('reports no budget columns when one of them is hidden', () => {
      expect(
        discoverSessionSchema(
          schemaOf([...SESSION_COLUMNS, 'budget_cost_object', 'budget_policy']),
        ).budgetColumns,
      ).toBe(false);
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
        budgetColumns: false,
        missingTokenColumns: [...TOKEN_COLUMNS, 'event_kind'],
        missingMcpColumns: ['event_kind', 'mcp_method'],
      });
    });
  });
});
