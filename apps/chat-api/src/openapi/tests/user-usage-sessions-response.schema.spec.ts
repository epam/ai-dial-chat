import { VersioningType } from '@nestjs/common';
import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { UsageHistoryService } from '../../usage-history/usage-history.service';
import { UsageSessionsService } from '../../usage-history/usage-sessions.service';
import { UsageTotalsService } from '../../usage-history/usage-totals.service';
import { UserUsageHistoryController } from '../../usage-history/user-usage-history.controller';
import { UserUsageSessionsController } from '../../usage-history/user-usage-sessions.controller';
import { UserUsageTotalsController } from '../../usage-history/user-usage-totals.controller';
import { createOpenApiDocument } from '../openapi.config';

interface QueryParameter {
  name: string;
  in: string;
  required?: boolean;
  schema?: unknown;
}

/*
 * The named schema a property or parameter refers to. @nestjs/swagger emits a
 * bare `$ref`, or `allOf: [{ $ref }]` when the schema carries siblings such as
 * an example; both name the same component.
 */
const refOf = (schema: unknown): string | undefined => {
  const { $ref, allOf, items } = (schema ?? {}) as {
    $ref?: string;
    allOf?: { $ref?: string }[];
    items?: { $ref?: string };
  };
  return $ref ?? allOf?.[0]?.$ref ?? items?.$ref;
};

/* All three usage routes, so the shared schemas are checked beside the new ones. */
const buildDocument = async (): Promise<OpenAPIObject> => {
  const moduleRef = await Test.createTestingModule({
    controllers: [
      UserUsageHistoryController,
      UserUsageTotalsController,
      UserUsageSessionsController,
    ],
    providers: [
      { provide: UsageHistoryService, useValue: {} },
      { provide: UsageTotalsService, useValue: {} },
      { provide: UsageSessionsService, useValue: {} },
    ],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  await app.init();
  const document = createOpenApiDocument(app, 5000);
  await app.close();
  return document;
};

describe('UserUsageSessionsResponseDto OpenAPI schema', () => {
  let document: OpenAPIObject;
  let schemas: Record<string, SchemaObject>;

  beforeAll(async () => {
    document = await buildDocument();
    schemas = (document.components?.schemas ?? {}) as Record<
      string,
      SchemaObject
    >;
  });

  const operation = () => document.paths['/api/v1/user/usage/sessions']?.get;

  it('exposes GET /api/v1/user/usage/sessions as getUserUsageSessions under the user tag', () => {
    expect(operation()?.operationId).toBe('getUserUsageSessions');
    expect(operation()?.tags).toEqual(['user']);
    expect(Object.keys(operation()?.responses ?? {}).sort()).toEqual([
      '200',
      '400',
      '401',
    ]);
  });

  it('takes an optional period or date and the optional budget parameters', () => {
    const parameters = (operation()?.parameters ?? []) as QueryParameter[];

    expect(parameters.map((parameter) => parameter.name)).toEqual([
      'period',
      'date',
      'costObject',
      'policy',
      'budget',
      'limit',
      'sort',
      'cursor',
    ]);
    expect(parameters[0]).toMatchObject({ in: 'query', required: false });
    expect(refOf(parameters[0].schema)).toBe(
      '#/components/schemas/UsageHistoryPeriod',
    );
    expect(parameters[1]).toMatchObject({ in: 'query', required: false });
    expect(parameters[1].schema).toEqual({
      type: 'string',
      pattern: '^\\d{4}-\\d{2}-\\d{2}$',
      example: '2026-12-09',
    });
    for (const parameter of parameters.slice(2, 5)) {
      expect(parameter).toMatchObject({ in: 'query', required: false });
      expect(parameter.schema).toMatchObject({
        type: 'string',
        maxLength: 1024,
      });
    }
  });

  it('takes an optional integer limit from 1 to 200 and an optional sort of the named enum UsageSessionsSort', () => {
    const parameters = (operation()?.parameters ?? []) as QueryParameter[];
    const byName = (name: string) =>
      parameters.find((parameter) => parameter.name === name);

    expect(byName('limit')).toMatchObject({ in: 'query', required: false });
    expect(byName('limit')?.schema).toMatchObject({
      type: 'integer',
      minimum: 1,
      maximum: 200,
      default: 100,
    });
    expect(byName('sort')).toMatchObject({ in: 'query', required: false });
    expect(refOf(byName('sort')?.schema)).toBe(
      '#/components/schemas/UsageSessionsSort',
    );
    expect(schemas['UsageSessionsSort']).toEqual({
      type: 'string',
      enum: [
        'latest_desc',
        'latest_asc',
        'spend_desc',
        'spend_asc',
        'requests_desc',
        'requests_asc',
      ],
    });
  });

  it('references UsageSessionsSort from no other operation', () => {
    for (const [path, item] of Object.entries(document.paths)) {
      if (path === '/api/v1/user/usage/sessions') continue;
      expect(JSON.stringify(item)).not.toContain('UsageSessionsSort');
    }
  });

  it('echoes the budget as UsageSessionsBudgetDto with every field optional, as the request named it', () => {
    const budget = schemas['UsageSessionsBudgetDto'];

    expect(budget.required).toBeUndefined();
    expect(Object.keys(budget.properties ?? {}).sort()).toEqual([
      'budget',
      'costObject',
      'policy',
    ]);
  });

  it('returns UserUsageSessionsResponseDto with available as the only required field', () => {
    const response = schemas['UserUsageSessionsResponseDto'];

    expect(
      operation()?.responses?.['200'] as { content?: unknown },
    ).toMatchObject({
      content: {
        'application/json': {
          schema: {
            $ref: '#/components/schemas/UserUsageSessionsResponseDto',
          },
        },
      },
    });
    expect(response.required).toEqual(['available']);
    expect(Object.keys(response.properties ?? {}).sort()).toEqual([
      'available',
      'budget',
      'currency',
      'daily',
      'nextCursor',
      'period',
      'reason',
      'sessions',
      'totals',
      'truncated',
      'withoutSession',
    ]);
  });

  it('takes an optional opaque cursor and returns an optional string nextCursor', () => {
    const parameters = (operation()?.parameters ?? []) as QueryParameter[];
    const cursor = parameters.find((parameter) => parameter.name === 'cursor');
    const properties = schemas['UserUsageSessionsResponseDto'].properties ?? {};

    expect(cursor).toMatchObject({ in: 'query', required: false });
    expect(cursor?.schema).toMatchObject({
      type: 'string',
      pattern: '^[A-Za-z0-9_-]+$',
      maxLength: 8192,
    });
    expect(properties['nextCursor']).toMatchObject({ type: 'string' });
  });

  it('types the reason with its own named enum and leaves the shared one unchanged', () => {
    const properties = schemas['UserUsageSessionsResponseDto'].properties ?? {};

    expect(refOf(properties['reason'])).toBe(
      '#/components/schemas/UsageSessionsUnavailableReason',
    );
    expect(schemas['UsageSessionsUnavailableReason']).toMatchObject({
      type: 'string',
      enum: [
        'not_configured',
        'unavailable',
        'forbidden',
        'budget_unsupported',
        'sessions_unsupported',
      ],
    });
    expect(schemas['UsageHistoryUnavailableReason']).toMatchObject({
      enum: [
        'not_configured',
        'unavailable',
        'forbidden',
        'budget_unsupported',
      ],
    });
    expect(
      refOf(schemas['UserUsageHistoryResponseDto'].properties?.['reason']),
    ).toBe('#/components/schemas/UsageHistoryUnavailableReason');
    expect(
      refOf(schemas['UserUsageTotalsResponseDto'].properties?.['reason']),
    ).toBe('#/components/schemas/UsageHistoryUnavailableReason');
  });

  it('types the window with its own schema and the page entries', () => {
    const properties = schemas['UserUsageSessionsResponseDto'].properties ?? {};

    expect(refOf(properties['period'])).toBe(
      '#/components/schemas/UsageSessionsWindowDto',
    );
    expect(schemas['UsageSessionsWindowDto']).toMatchObject({
      required: ['from', 'to'],
      properties: {
        date: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
      },
    });
    expect(refOf(schemas['UsageSessionsWindowDto'].properties?.['name'])).toBe(
      '#/components/schemas/UsageHistoryPeriod',
    );
    /* The history names its window with a schema of its own. */
    expect(
      refOf(schemas['UserUsageHistoryResponseDto'].properties?.['period']),
    ).toBe('#/components/schemas/UsageHistoryWindowDto');
    expect(refOf(properties['sessions'])).toBe(
      '#/components/schemas/UsageSessionEntryDto',
    );
    expect(refOf(properties['daily'])).toBe(
      '#/components/schemas/UsageSessionsDailyEntryDto',
    );
    expect(schemas['UsageSessionEntryDto']).toMatchObject({
      required: [
        'id',
        'source',
        'client',
        'firstRequestAt',
        'lastRequestAt',
        'turns',
        'requests',
        'spend',
      ],
      properties: {
        firstRequestAt: { type: 'string', format: 'date-time' },
        lastRequestAt: { type: 'string', format: 'date-time' },
        turns: { type: 'integer', minimum: 0 },
        requests: { type: 'integer', minimum: 0 },
        spend: { type: 'number' },
      },
    });
    expect(
      schemas['UsageSessionEntryDto'].properties?.['promptTokens'],
    ).toMatchObject({ type: 'integer', minimum: 0 });
    expect(
      schemas['UsageSessionEntryDto'].properties?.['cachedPromptTokens'],
    ).toMatchObject({ type: 'integer', minimum: 0 });
    expect(
      schemas['UsageSessionEntryDto'].properties?.['mcpCalls'],
    ).toMatchObject({ type: 'integer', minimum: 0 });
    expect(schemas['UsageSessionsTotalsDto']).toMatchObject({
      required: ['sessions', 'turns', 'requests', 'spend'],
    });
    expect(schemas['UsageSessionsWithoutSessionDto']).toMatchObject({
      required: ['requests', 'spend'],
    });
  });

  it('types each date of the daily series with a required count of sessions and time in sessions', () => {
    expect(schemas['UsageSessionsDailyEntryDto']).toMatchObject({
      required: ['date', 'sessions', 'durationMs'],
      properties: {
        sessions: { type: 'integer', minimum: 0 },
        durationMs: { type: 'integer', minimum: 0 },
      },
    });
  });
});
