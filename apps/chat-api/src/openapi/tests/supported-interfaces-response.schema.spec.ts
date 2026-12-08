import { VersioningType } from '@nestjs/common';
import type { OpenAPIObject, SchemaObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { DeploymentsController } from '../../deployments/deployments.controller';
import { DeploymentsService } from '../../deployments/deployments.service';
import { ModelCatalogController } from '../../models/catalog/model-catalog.controller';
import { ModelCatalogService } from '../../models/catalog/model-catalog.service';
import { createOpenApiDocument } from '../openapi.config';

describe('supported API discovery OpenAPI contract', () => {
  let document: OpenAPIObject;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [DeploymentsController, ModelCatalogController],
      providers: [
        { provide: DeploymentsService, useValue: {} },
        { provide: ModelCatalogService, useValue: {} },
      ],
    }).compile();
    const app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI });
    await app.init();
    document = createOpenApiDocument(app, 5000);
    await app.close();
  });

  it('documents Anthropic Messages as an optional detail capability', () => {
    const schema = document.components?.schemas?.[
      'DeploymentFeaturesDetailsDto'
    ] as SchemaObject;
    expect(schema.properties?.['anthropicMessages']).toMatchObject({
      type: 'boolean',
    });
    expect(schema.required ?? []).not.toContain('anthropicMessages');
    expect(schema.properties).not.toHaveProperty('interface_configs');
  });

  describe('model custom routes', () => {
    const schemaOf = (name: string) =>
      document.components?.schemas?.[name] as SchemaObject;
    /* A described `$ref` property is emitted as `allOf: [{ $ref }]`. */
    const refOf = (property: unknown): string | undefined => {
      const value = property as {
        $ref?: string;
        allOf?: { $ref?: string }[];
      };
      return value?.$ref ?? value?.allOf?.[0]?.$ref;
    };

    it('types only the model branch catalog properties with custom routes', () => {
      expect(
        refOf(schemaOf('ModelDetailsDto').properties?.['catalogProperties']),
      ).toBe('#/components/schemas/ModelCatalogPropertiesWithRoutesDto');
      for (const branch of ['ApplicationDetailsDto', 'ToolsetDetailsDto']) {
        expect(refOf(schemaOf(branch).properties?.['catalogProperties'])).toBe(
          '#/components/schemas/ModelCatalogPropertiesDto',
        );
      }
    });

    it('types catalog entry properties, shared by both catalog routes, with custom routes', () => {
      expect(
        refOf(
          schemaOf('ModelCatalogEntryDto').properties?.['catalog_properties'],
        ),
      ).toBe('#/components/schemas/ModelCatalogPropertiesWithRoutesDto');
      const listData = schemaOf('ModelCatalogListResponseDto').properties?.[
        'data'
      ] as SchemaObject;
      expect(refOf(listData.items)).toBe(
        '#/components/schemas/ModelCatalogEntryDto',
      );
    });

    it('documents the model-only catalog properties as a superset with optional routes', () => {
      const schema = schemaOf('ModelCatalogPropertiesWithRoutesDto');
      expect(Object.keys(schema.properties ?? {})).toEqual(
        expect.arrayContaining([
          'vendor',
          'license',
          'knowledgeCutoffDate',
          'parameters',
          'customRoutes',
        ]),
      );
      expect(schema.properties?.['customRoutes']).toMatchObject({
        type: 'array',
        items: { $ref: '#/components/schemas/ModelCustomRouteDto' },
      });
      expect(schema.required ?? []).not.toContain('customRoutes');
    });

    it('documents a custom route with its five fields, a named method enum and localized names', () => {
      const schema = schemaOf('ModelCustomRouteDto');
      expect(Object.keys(schema.properties ?? {}).sort()).toEqual(
        ['description', 'method', 'name', 'path', 'requestExample'].sort(),
      );
      expect(schema.required).toEqual(
        expect.arrayContaining(['name', 'method', 'path']),
      );
      expect(schema.required ?? []).not.toContain('description');
      expect(schema.required ?? []).not.toContain('requestExample');
      expect(refOf(schema.properties?.['method'])).toBe(
        '#/components/schemas/ModelCustomRouteMethod',
      );
      expect(schemaOf('ModelCustomRouteMethod')).toMatchObject({
        type: 'string',
        enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'WEBSOCKET'],
      });
      for (const field of ['name', 'description']) {
        expect(schema.properties?.[field]).toMatchObject({
          oneOf: [
            { type: 'string' },
            { type: 'object', additionalProperties: { type: 'string' } },
          ],
        });
      }
      expect(schema.properties?.['requestExample']).toMatchObject({
        type: 'object',
        additionalProperties: true,
      });
    });
  });

  it('preserves the deployment details operation and response type', () => {
    const operation =
      document.paths['/api/v1/deployments/{deployment}/details']?.get;
    expect(operation?.operationId).toBe('getDeploymentDetails');
    expect(operation?.responses['200']).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/DeploymentDetailsDto' },
        },
      },
    });
  });

  it('documents only optional normalized names on catalog entries', () => {
    const schema = document.components?.schemas?.[
      'ModelCatalogEntryDto'
    ] as SchemaObject;
    expect(schema.properties?.['supportedInterfaces']).toMatchObject({
      type: 'array',
      items: { type: 'string' },
    });
    expect(schema.required ?? []).not.toContain('supportedInterfaces');
    expect(schema.properties).not.toHaveProperty('interface_configs');
    expect(schema.properties).not.toHaveProperty('default_headers');
  });

  it.each([
    [
      '/api/v1/model-catalog',
      'listModelCatalog',
      'ModelCatalogListResponseDto',
    ],
    [
      '/api/v1/model-catalog/{modelName}',
      'getModelCatalogEntry',
      'ModelCatalogEntryDto',
    ],
  ])(
    'preserves the %s catalog operation and typed response',
    (path, operationId, type) => {
      const operation = document.paths[path]?.get;
      expect(operation?.operationId).toBe(operationId);
      expect(operation?.responses['200']).toMatchObject({
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/' + type },
          },
        },
      });
    },
  );
});
