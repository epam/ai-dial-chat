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
import { UsageHistoryUnavailableReason } from '../types/usage-history-unavailable-reason';
import {
  discoverUsageSchema,
  FORBIDDEN_HINT,
  OWN_ROWS_HINT,
  reportQueryFailure,
  reportSchemaFailure,
} from '../usage-analytics';
import { UsageHistoryMappingError } from '../usage-history.mapper';

const SUBJECT = 'Usage totals (month)';
const TOKEN = 'secret-access-token';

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
        ],
      });
    });

    it('reports no missing token column when the schema lists all four', () => {
      expect(
        discoverUsageSchema({
          fields: [
            { name: 'prompt_tokens' },
            { name: 'cached_prompt_tokens' },
            { name: 'cache_creation_tokens' },
            { name: 'event_kind' },
          ],
        } as never).missingTokenColumns,
      ).toEqual([]);
    });

    it('names the token column a columns allowlist hides', () => {
      expect(
        discoverUsageSchema({
          fields: [
            { name: 'prompt_tokens' },
            { name: 'cached_prompt_tokens' },
            { name: 'event_kind' },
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
        ],
      });
    });
  });
});
