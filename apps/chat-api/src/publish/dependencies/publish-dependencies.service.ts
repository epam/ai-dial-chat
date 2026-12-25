import { Injectable, Logger } from '@nestjs/common';
import { describeErrorForLog } from '../../common/utils/log-safe';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import {
  ResourceDependenciesResultDto,
  ResourceDependencyDto,
} from '../dto/resource-dependency.dto';
import { ApplicationValuesDependencyResolver } from './application-values-dependency.resolver';
import {
  type ApplicationDependencyGraph,
  CoreDependencyGraphResolver,
} from './core-dependency-graph.resolver';
import type { DependencyResolver } from './dependency-resolver';
import { selectDependenciesSavedWithApplication } from './publish-dependency.util';

/**
 * Lists the direct dependencies of a catalog entity that are not in the public
 * bucket. Only an application references other resources; every other kind
 * resolves to an empty list without a DIAL Core call, because its DIAL Core
 * model carries no such reference. An application's list is DIAL Core's own
 * dependency listing. Resolution is best-effort: the list is advisory, so a
 * failure yields an empty list instead of an error.
 */
@Injectable()
export class PublishDependenciesService {
  private readonly logger = new Logger(PublishDependenciesService.name);

  private readonly resolvers: Partial<
    Record<CatalogEntityType, DependencyResolver>
  >;

  constructor(
    private readonly valuesResolver: ApplicationValuesDependencyResolver,
    private readonly graphResolver: CoreDependencyGraphResolver,
  ) {
    this.resolvers = {
      [CatalogEntityType.Application]: graphResolver,
    };
  }

  /**
   * @param accessToken - caller's bearer token
   * @param userSub - caller's session subject, handed to the resolver in its context
   * @param entityType - catalog entity kind
   * @param entityId - the entity's DIAL Core resource path
   */
  async getDependencies(
    accessToken: string,
    userSub: string,
    entityType: CatalogEntityType,
    entityId: string,
  ): Promise<ResourceDependenciesResultDto> {
    try {
      return await this.getDependenciesStrict(
        accessToken,
        userSub,
        entityType,
        entityId,
      );
    } catch (err) {
      this.logger.warn(
        `Could not resolve the publish dependencies of ${entityType} "${entityId}": ${describeErrorForLog(err)}`,
      );
      return { dependencies: [] };
    }
  }

  /**
   * The throwing variant that {@link getDependencies} wraps: a resolver
   * failure reaches the caller instead of becoming an empty list. Publishing
   * and the direct write into an org unit read through
   * {@link getApplicationGraphStrict} instead, which also returns the pointers
   * and the graph.
   * @param accessToken - caller's bearer token
   * @param userSub - caller's session subject, handed to the resolver in its context
   * @param entityType - catalog entity kind
   * @param entityId - the entity's DIAL Core resource path
   * @throws {Error} Whatever the resolver throws when the dependencies cannot be read
   */
  async getDependenciesStrict(
    accessToken: string,
    userSub: string,
    entityType: CatalogEntityType,
    entityId: string,
  ): Promise<ResourceDependenciesResultDto> {
    const resolver = this.resolvers[entityType];
    if (resolver == null) return { dependencies: [] };
    const dependencies = await resolver.resolve(
      { accessToken, userSub },
      entityId,
    );
    return { dependencies };
  }

  /**
   * Reads an application's dependency graph strictly, for a caller that needs
   * what the plain list leaves out: the pointers that name each dependency and
   * the graph itself.
   * @param accessToken - caller's bearer token
   * @param userSub - caller's session subject
   * @param entityId - the application's DIAL Core resource path
   * @throws {DependencyListingError} When the listing fails or its answer is not a graph
   */
  getApplicationGraphStrict(
    accessToken: string,
    userSub: string,
    entityId: string,
  ): Promise<ApplicationDependencyGraph> {
    return this.graphResolver.resolveGraph({ accessToken, userSub }, entityId);
  }

  /**
   * Lists the private dependencies of an application that is not saved yet,
   * from the values of its form, that travel with the application when it is
   * written into an org unit: the caller's own, and files. Files and folders
   * marked with the deprecated `dial:file` are read too, as the listing of a
   * saved application names them. Best-effort like {@link getDependencies}.
   * @param accessToken - caller's bearer token
   * @param userSub - caller's session subject, used to scope cached schemas
   * @param userBucket - caller's own bucket, empty while it is not resolved
   * @param schemaId - the application type schema the values belong to
   * @param properties - the application property values
   */
  async getApplicationValueDependencies(
    accessToken: string,
    userSub: string,
    userBucket: string,
    schemaId: string,
    properties: Record<string, unknown>,
  ): Promise<ResourceDependenciesResultDto> {
    let dependencies: ResourceDependencyDto[] = [];
    try {
      dependencies = await this.valuesResolver.resolveFromValues(
        { accessToken, userSub },
        schemaId,
        properties,
        { includeDialFile: true },
      );
    } catch (err) {
      this.logger.warn(
        `Could not resolve the publish dependencies of application values for schema "${schemaId}": ${describeErrorForLog(err)}`,
      );
    }
    return {
      dependencies: selectDependenciesSavedWithApplication(
        dependencies,
        userBucket,
      ),
    };
  }
}
