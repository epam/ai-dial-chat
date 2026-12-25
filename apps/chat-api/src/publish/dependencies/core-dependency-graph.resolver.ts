import { Injectable } from '@nestjs/common';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { encodeDialResourcePath } from '../../common/utils/encode-dial-path';
import { DialClientService } from '../../dial/dial-client.service';
import type { ResourceDependencyDto } from '../dto/resource-dependency.dto';
import {
  type DependencyGraph,
  type ListedDependency,
  type ListedFolder,
  parseDependencyGraph,
  selectFirstLevelDependencies,
} from './dependency-graph.util';
import {
  DependencyListingError,
  DependencyListingFailure,
} from './dependency-listing.error';
import type {
  DependencyResolver,
  DependencyResolverContext,
} from './dependency-resolver';

const HTTP_OK = 200;

/** What one listing of an application holds, read for the chat's callers. */
export interface ApplicationDependencyGraph {
  /** The first-level dependencies, with the pointers that name each. */
  dependencies: ListedDependency[];
  /** First-level folders of a type other than `file`, only for the folder check. */
  folders: ListedFolder[];
  /** The whole checked graph, so a caller can follow edges without a second request. */
  graph: DependencyGraph;
  /** The id of the application's own node in `graph`. */
  rootId: number;
}

/**
 * Resolves what an application refers to with DIAL Core's own dependency
 * listing: one request per application, no application read and no schema
 * fetch. The first level of the graph is what the chat publishes, copies and
 * shares.
 */
@Injectable()
export class CoreDependencyGraphResolver implements DependencyResolver {
  constructor(private readonly dialClient: DialClientService) {}

  /**
   * @param context - the caller's credentials
   * @param entityId - `applications/{bucket}/{name}`
   * @throws {DependencyListingError} When the listing fails or its answer is not a graph
   */
  async resolve(
    context: DependencyResolverContext,
    entityId: string,
  ): Promise<ResourceDependencyDto[]> {
    const { dependencies } = await this.resolveGraph(context, entityId);
    return dependencies.map(({ dependency }) => dependency);
  }

  /**
   * Lists the application's dependency graph and reads its first level.
   * @param context - the caller's credentials
   * @param entityId - `applications/{bucket}/{name}`
   * @throws {DependencyListingError} A non-200 answer, a failed request, or a `200` body that is not a graph or does not name exactly one root
   */
  async resolveGraph(
    { accessToken }: DependencyResolverContext,
    entityId: string,
  ): Promise<ApplicationDependencyGraph> {
    const body = await this.requestGraph(accessToken, entityId);
    const graph = parseDependencyGraph(body);
    if (graph.roots.length !== 1) {
      throw new DependencyListingError(
        DependencyListingFailure.MalformedBody,
        'the answer does not name exactly one root',
      );
    }
    const [rootId] = graph.roots;
    return {
      ...selectFirstLevelDependencies(graph, rootId),
      graph,
      rootId,
    };
  }

  private async requestGraph(
    accessToken: string,
    entityId: string,
  ): Promise<unknown> {
    let result;
    try {
      result = await this.dialClient.client.listDependencies({
        body: { resources: [{ url: encodeDialResourcePath(entityId) }] },
        headers: getBearerAuthHeaders(accessToken),
      });
    } catch {
      throw new DependencyListingError(DependencyListingFailure.Transport);
    }
    const status = result.response?.status;
    if (result.error != null || status !== HTTP_OK) {
      throw new DependencyListingError(DependencyListingFailure.Status, status);
    }
    return result.data;
  }
}
