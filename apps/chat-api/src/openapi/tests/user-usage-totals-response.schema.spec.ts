import { VersioningType } from '@nestjs/common';
import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { UsageTotalsService } from '../../usage-history/usage-totals.service';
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
  const { $ref, allOf } = (schema ?? {}) as {
    $ref?: string;
    allOf?: { $ref?: string }[];
  };
  return $ref ?? allOf?.[0]?.$ref;
};

const buildDocument = async (): Promise<OpenAPIObject> => {
  const moduleRef = await Test.createTestingModule({
    controllers: [UserUsageTotalsController],
    providers: [{ provide: UsageTotalsService, useValue: {} }],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  await app.init();
  const document = createOpenApiDocument(app, 5000);
  await app.close();
  return document;
};

describe('UserUsageTotalsResponseDto OpenAPI schema', () => {
  let document: OpenAPIObject;
  let schemas: Record<string, SchemaObject>;

  beforeAll(async () => {
    document = await buildDocument();
    schemas = (document.components?.schemas ?? {}) as Record<
      string,
      SchemaObject
    >;
  });

  const operation = () => document.paths['/api/v1/user/usage/totals']?.get;

  it('exposes GET /api/v1/user/usage/totals as getUserUsageTotals under the user tag', () => {
    expect(operation()?.operationId).toBe('getUserUsageTotals');
    expect(operation()?.tags).toEqual(['user']);
    expect(Object.keys(operation()?.responses ?? {}).sort()).toEqual([
      '200',
      '400',
      '401',
    ]);
  });

  it('takes only a required period typed by the named UsageHistoryPeriod enum', () => {
    const parameters = (operation()?.parameters ?? []) as QueryParameter[];

    expect(parameters.map((parameter) => parameter.name)).toEqual(['period']);
    expect(parameters[0]).toMatchObject({ in: 'query', required: true });
    expect(refOf(parameters[0].schema)).toBe(
      '#/components/schemas/UsageHistoryPeriod',
    );
    expect(schemas['UsageHistoryPeriod']).toMatchObject({
      type: 'string',
      enum: ['today', 'week', 'month'],
    });
  });

  it('returns UserUsageTotalsResponseDto with available as the only required field', () => {
    const response = schemas['UserUsageTotalsResponseDto'];

    expect(
      operation()?.responses?.['200'] as { content?: unknown },
    ).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/UserUsageTotalsResponseDto' },
        },
      },
    });
    expect(response.required).toEqual(['available']);
    expect(Object.keys(response.properties ?? {}).sort()).toEqual([
      'available',
      'currency',
      'current',
      'period',
      'previous',
      'reason',
    ]);
  });

  it('reuses the named reason and period enums instead of new ones', () => {
    const properties = schemas['UserUsageTotalsResponseDto'].properties ?? {};

    expect(refOf(properties['reason'])).toBe(
      '#/components/schemas/UsageHistoryUnavailableReason',
    );
    expect(refOf(properties['period'])).toBe(
      '#/components/schemas/UsageHistoryPeriod',
    );
    expect(
      Object.keys(schemas)
        .filter((name) => /Period|Reason/.test(name))
        .sort(),
    ).toEqual(['UsageHistoryPeriod', 'UsageHistoryUnavailableReason']);
  });

  it('types both windows as UsageTotalsWindowDto with all four fields required', () => {
    const properties = schemas['UserUsageTotalsResponseDto'].properties ?? {};

    for (const name of ['current', 'previous']) {
      expect(refOf(properties[name])).toBe(
        '#/components/schemas/UsageTotalsWindowDto',
      );
    }
    expect(schemas['UsageTotalsWindowDto']).toMatchObject({
      required: ['from', 'to', 'spend', 'requests'],
      properties: {
        from: { type: 'string' },
        to: { type: 'string' },
        spend: { type: 'number' },
        requests: { type: 'number' },
      },
    });
  });
});
