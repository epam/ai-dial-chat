import { VersioningType } from '@nestjs/common';
import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { UsageHistoryService } from '../../usage-history/usage-history.service';
import { UserUsageHistoryController } from '../../usage-history/user-usage-history.controller';
import { createOpenApiDocument } from '../openapi.config';

interface QueryParameter {
  name: string;
  in: string;
  required?: boolean;
  schema?: unknown;
}

const buildDocument = async (): Promise<OpenAPIObject> => {
  const moduleRef = await Test.createTestingModule({
    controllers: [UserUsageHistoryController],
    providers: [{ provide: UsageHistoryService, useValue: {} }],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  await app.init();
  const document = createOpenApiDocument(app, 5000);
  await app.close();
  return document;
};

describe('UserUsageHistoryResponseDto OpenAPI schema', () => {
  let document: OpenAPIObject;
  let schemas: Record<string, SchemaObject>;

  beforeAll(async () => {
    document = await buildDocument();
    schemas = (document.components?.schemas ?? {}) as Record<
      string,
      SchemaObject
    >;
  });

  const operation = () => document.paths['/api/v1/user/usage/history']?.get;

  it('exposes GET /api/v1/user/usage/history as getUserUsageHistory under the user tag', () => {
    expect(operation()?.operationId).toBe('getUserUsageHistory');
    expect(operation()?.tags).toEqual(['user']);
    expect(Object.keys(operation()?.responses ?? {}).sort()).toEqual([
      '200',
      '400',
      '401',
    ]);
  });

  it('takes an optional period typed by the named UsageHistoryPeriod enum, or a range of dates', () => {
    const parameters = (operation()?.parameters ?? []) as QueryParameter[];

    expect(parameters.map((parameter) => parameter.name)).toEqual([
      'period',
      'from',
      'to',
      'costObject',
      'policy',
      'budget',
    ]);
    expect(parameters[0]).toMatchObject({ in: 'query', required: false });
    /* `@nestjs/swagger` 12 wraps a `$ref` that has a sibling `example` in `allOf`. */
    expect(parameters[0].schema).toMatchObject({
      allOf: [{ $ref: '#/components/schemas/UsageHistoryPeriod' }],
    });
    expect(schemas['UsageHistoryPeriod']).toMatchObject({
      type: 'string',
      enum: ['today', 'week', 'month'],
    });
    for (const [parameter, example] of [
      [parameters[1], '2026-11-27'],
      [parameters[2], '2026-12-03'],
    ] as const) {
      expect(parameter).toMatchObject({ in: 'query', required: false });
      /* No `format`: the generator would turn a date into a local `Date`. */
      expect(parameter.schema).toEqual({
        type: 'string',
        pattern: '^\\d{4}-\\d{2}-\\d{2}$',
        example,
      });
    }
  });

  it('names the window by a period or by the range kind, with both bounds required', () => {
    const window = schemas['UsageHistoryWindowDto'];

    expect(window.required).toEqual(['from', 'to']);
    expect(Object.keys(window.properties ?? {})).toEqual([
      'name',
      'kind',
      'from',
      'to',
    ]);
    expect(JSON.stringify(window.properties?.['name'])).toContain(
      '"#/components/schemas/UsageHistoryPeriod"',
    );
    expect(JSON.stringify(window.properties?.['kind'])).toContain(
      '"#/components/schemas/UsageHistoryWindowKind"',
    );
    expect(schemas['UsageHistoryWindowKind']).toMatchObject({
      type: 'string',
      enum: ['range'],
    });
  });

  it('accepts an optional budget, as budget or as costObject and policy, in string query parameters', () => {
    const parameters = (operation()?.parameters ?? []) as QueryParameter[];

    for (const name of ['costObject', 'policy', 'budget']) {
      expect(
        parameters.find((parameter) => parameter.name === name),
      ).toMatchObject({
        in: 'query',
        required: false,
        schema: { type: 'string', maxLength: 1024 },
      });
    }
  });

  it('returns UserUsageHistoryResponseDto with available as the only required field', () => {
    const response = schemas['UserUsageHistoryResponseDto'];

    expect(
      operation()?.responses?.['200'] as { content?: unknown },
    ).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/UserUsageHistoryResponseDto' },
        },
      },
    });
    expect(response.required).toEqual(['available']);
    expect(Object.keys(response.properties ?? {}).sort()).toEqual([
      'available',
      'budget',
      'byClient',
      'byModel',
      'currency',
      'daily',
      'latestRequestAt',
      'period',
      'reason',
      'tokens',
      'totals',
    ]);
  });

  it('types the optional token totals as UsageHistoryTokensDto with three required integers', () => {
    expect(
      schemas['UserUsageHistoryResponseDto'].properties?.['tokens'],
    ).toMatchObject({
      allOf: [{ $ref: '#/components/schemas/UsageHistoryTokensDto' }],
    });
    const tokens = schemas['UsageHistoryTokensDto'];
    expect(tokens.required).toEqual(['prompt', 'cached', 'cacheCreation']);
    for (const name of ['prompt', 'cached', 'cacheCreation']) {
      expect(tokens.properties?.[name]).toMatchObject({
        type: 'integer',
        minimum: 0,
      });
    }
  });

  it('documents the latest counted request as an optional date-time string', () => {
    expect(
      schemas['UserUsageHistoryResponseDto'].properties?.['latestRequestAt'],
    ).toMatchObject({ type: 'string', format: 'date-time' });
  });

  it('types the unavailable reason as the named UsageHistoryUnavailableReason enum', () => {
    expect(
      schemas['UserUsageHistoryResponseDto'].properties?.['reason'],
    ).toMatchObject({
      allOf: [{ $ref: '#/components/schemas/UsageHistoryUnavailableReason' }],
    });
    expect(schemas['UsageHistoryUnavailableReason']).toMatchObject({
      type: 'string',
      enum: [
        'not_configured',
        'unavailable',
        'forbidden',
        'budget_unsupported',
      ],
    });
  });

  it('echoes the budget as UsageHistoryBudgetDto with every field optional, as the request named it', () => {
    expect(
      schemas['UserUsageHistoryResponseDto'].properties?.['budget'],
    ).toMatchObject({
      allOf: [{ $ref: '#/components/schemas/UsageHistoryBudgetDto' }],
    });
    const budget = schemas['UsageHistoryBudgetDto'];
    expect(budget.required).toBeUndefined();
    expect(Object.keys(budget.properties ?? {}).sort()).toEqual([
      'breakdown',
      'budget',
      'costObject',
      'policy',
    ]);
  });

  it('types the per-date model map as numbers keyed by deployment', () => {
    expect(
      schemas['UsageHistoryDailyEntryDto'].properties?.['byModel'],
    ).toMatchObject({
      type: 'object',
      additionalProperties: { type: 'number' },
    });
    expect(schemas['UsageHistoryDailyEntryDto'].required).toEqual(
      expect.arrayContaining(['date', 'spend', 'requests', 'byModel']),
    );
  });

  it('types the optional per-date client map as numbers keyed by client type', () => {
    const daily = schemas['UsageHistoryDailyEntryDto'];

    expect(daily.properties?.['byClient']).toMatchObject({
      type: 'object',
      additionalProperties: { type: 'number' },
    });
    expect(daily.required).not.toContain('byClient');
  });
});
