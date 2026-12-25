import { Injectable } from '@nestjs/common';
import { ApplicationSchemasService } from '../../application-schemas/application-schemas.service';
import type { ResourceDependencyDto } from '../dto/resource-dependency.dto';
import type { DependencyResolverContext } from './dependency-resolver';
import { collectDependencies } from './publish-dependency.util';
import {
  collectSchemaResources,
  type SchemaResourceOptions,
} from './schema-resource-collector.util';

/**
 * Resolves what the values of an application that is not saved yet refer to,
 * by reading the application type's schema: every value on a `dial:resource`
 * property is a reference, the same marker DIAL Core uses. It reads no
 * application and asks DIAL Core nothing but the schema. A saved application
 * is not read this way: its dependencies come from DIAL Core's dependency
 * listing (`CoreDependencyGraphResolver`).
 */
@Injectable()
export class ApplicationValuesDependencyResolver {
  constructor(
    private readonly applicationSchemasService: ApplicationSchemasService,
  ) {}

  /**
   * Resolves the references in property values that are not saved yet, so a
   * form can show them before the first save.
   * @param context - the caller's credentials
   * @param schemaId - the application type schema the values belong to
   * @param properties - the application property values
   * @param options - `includeDialFile` also lists the files and folders marked with the deprecated `dial:file`, which publishing leaves to DIAL Core
   * @throws {Error} When the schema cannot be fetched
   */
  async resolveFromValues(
    { accessToken, userSub }: DependencyResolverContext,
    schemaId: string,
    properties: Record<string, unknown>,
    options?: SchemaResourceOptions,
  ): Promise<ResourceDependencyDto[]> {
    const schema = await this.applicationSchemasService.getApplicationSchema(
      userSub,
      accessToken,
      schemaId,
    );
    return collectDependencies(
      collectSchemaResources(schema, properties, options),
    );
  }
}
