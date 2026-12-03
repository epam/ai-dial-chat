import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadGatewayException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { Cache } from 'cache-manager';
import {
  handleDialFetchError,
  mapDialHttpStatus,
} from '../common/dial/dial-error.mapper';
import type { getBearerAuthHeaders } from '../common/utils/auth-header';
import {
  parseDialApplicationResource,
  type DialApplicationResource,
} from '../common/utils/dial-application-resource';
import { assertOwnBucket } from '../common/utils/dial-resource-transfer';
import { encodeDialResourcePath } from '../common/utils/encode-dial-path';
import {
  DEFAULT_RESOURCE_VERSION,
  ResourceIdentityKind,
  ResourceIdentityTab,
  getResourceIdentityTabs,
  resolveDisplayedName,
} from '../common/utils/resource-identity';
import { DeploymentsService } from '../deployments/deployments.service';
import { DeploymentsDetailsService } from '../deployments/details/deployments-details.service';
import { DialClientService } from '../dial/dial-client.service';
import { ResourceIdentityService } from '../resource-identity/resource-identity.service';
import type { DialApplication } from './types/dial-application';
import { normalizeStoredApplication } from './utils/application-body-mapping';

/** Cache key of the per-user applications list (`listApplications`). */
export const getApplicationsListCacheKey = (userSub: string): string =>
  `applications:list:${userSub}`;

/*
 * The application resource primitives shared by the applications services
 * and the publish domain: bucket and resource resolution, the conditional
 * read and write of a stored application, the post-write cache invalidation
 * and the duplicate name and version check.
 */
@Injectable()
export class ApplicationResourceService {
  private readonly logger = new Logger(ApplicationResourceService.name);

  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly deploymentsService: DeploymentsService,
    private readonly deploymentsDetailsService: DeploymentsDetailsService,
    private readonly identityService: ResourceIdentityService,
  ) {}

  /**
   * Rejects a write that would give an application the displayed name and
   * version of another own entity in the same folder and a shared catalog tab.
   * A new application competes as an agent; an existing one competes in the
   * tabs its `interfaces` place it in, read from its entry in the deployments
   * list (a stored body carries none). A name or version the write does not set
   * is taken from that entry, and an application the caller does not own is not
   * checked.
   * @param userSub - session user the lists are cached under
   * @param accessToken - bearer token for DIAL Core
   * @param bucket - the caller's own bucket
   * @param candidate - folder, and the name and version when the write sets them
   * @param sourceId - id of the existing application the write starts from, if any
   * @param excludeSource - skip the source itself in the comparison (an update
   *   or move rewrites it; a fork leaves it in place beside the new copy)
   */
  async assertNoDuplicateIdentity(
    userSub: string,
    accessToken: string,
    bucket: string,
    candidate: { folder: string; name?: string; version?: string },
    sourceId?: string,
    excludeSource = true,
  ): Promise<void> {
    const deployments = await this.identityService.listFreshDeployments(
      userSub,
      accessToken,
      bucket,
    );
    const source =
      sourceId == null
        ? undefined
        : deployments.find((item) => item.id === sourceId);
    if (source?.isMy === false) return;

    const name =
      candidate.name ??
      (source == null ? undefined : resolveDisplayedName(source.displayName));
    if (name == null) return;

    await this.identityService.assertUnique({
      userSub,
      accessToken,
      bucket,
      candidate: {
        folder: candidate.folder,
        name,
        version:
          candidate.version ??
          source?.displayVersion ??
          DEFAULT_RESOURCE_VERSION,
      },
      tabs: source
        ? getResourceIdentityTabs(
            ResourceIdentityKind.Application,
            source.interfaces,
          )
        : [ResourceIdentityTab.Agents],
      selfId: excludeSource ? sourceId : undefined,
      deployments,
    });
  }

  async getUserBucket(
    authHeaders: ReturnType<typeof getBearerAuthHeaders>,
    context: string,
  ): Promise<string> {
    const result = await this.dialClient.client.getUserBucket({
      headers: authHeaders,
    });
    if (result.error) {
      return mapDialHttpStatus(result.response.status, context, this.logger);
    }
    const { bucket } = result.data ?? {};
    if (bucket == null) {
      throw new BadGatewayException('DIAL Core returned an empty bucket');
    }
    return bucket;
  }

  async resolveApplicationResource(
    authHeaders: ReturnType<typeof getBearerAuthHeaders>,
    applicationName: string,
  ): Promise<DialApplicationResource> {
    const resource = parseDialApplicationResource(applicationName);
    if (resource != null) {
      return resource;
    }

    return {
      bucket: await this.getUserBucket(authHeaders, 'get user bucket'),
      path: encodeDialResourcePath(applicationName),
    };
  }

  /**
   * Resolves `applicationName` to a resource in the caller's own bucket.
   * Moving or versioning someone else's application is never a personal
   * folder operation, even where a share grants write access.
   * @param authHeaders - bearer headers for DIAL Core
   * @param applicationName - bare name or full application id
   * @param userBucket - the caller's own bucket when already known (the session's); without it DIAL Core is asked
   */
  async resolveOwnApplication(
    authHeaders: ReturnType<typeof getBearerAuthHeaders>,
    applicationName: string,
    userBucket?: string,
  ): Promise<DialApplicationResource> {
    const bucket =
      userBucket ?? (await this.getUserBucket(authHeaders, 'get user bucket'));
    const resource = parseDialApplicationResource(applicationName) ?? {
      bucket,
      path: encodeDialResourcePath(applicationName),
    };
    assertOwnBucket(resource, bucket);
    return resource;
  }

  /*
   * The DIAL Core write already succeeded — a cache-layer hiccup must not turn
   * it into an error response, so it is logged and swallowed. The details
   * cache is keyed by application id, so every id the write touched is
   * cleared to keep a re-opened editor from loading stale configuration. A
   * create passes no ids: nothing has cached details of an application that
   * did not exist.
   */
  async invalidateAfterWrite(
    userSub: string,
    applicationIds: string[],
    context: string,
    successMessage?: string,
  ): Promise<void> {
    try {
      await this.cacheManager.del(getApplicationsListCacheKey(userSub));
      await this.deploymentsService.invalidateListCache(userSub);
      for (const id of applicationIds) {
        await this.deploymentsDetailsService.invalidateDetailsCache(
          userSub,
          id,
        );
      }
      if (successMessage != null) this.logger.debug(successMessage);
    } catch (err) {
      handleDialFetchError(
        err,
        `invalidate caches after ${context} (sub: ${userSub})`,
        this.logger,
        0,
        { swallow: true },
      );
    }
  }

  async readApplication(
    authHeaders: ReturnType<typeof getBearerAuthHeaders>,
    resource: DialApplicationResource,
    context: string,
  ): Promise<{ body: DialApplication; etag: string | undefined }> {
    const response = await this.dialClient.client.getCustomApplication(
      resource.bucket,
      resource.path,
      { headers: authHeaders },
    );
    if (response.error) {
      return mapDialHttpStatus(response.response.status, context, this.logger);
    }
    return {
      body: normalizeStoredApplication(response.data),
      etag: response.response.headers?.get('etag') ?? undefined,
    };
  }

  async writeApplication(
    authHeaders: ReturnType<typeof getBearerAuthHeaders>,
    resource: DialApplicationResource,
    body: DialApplication,
    context: string,
    ifMatch?: string,
  ): Promise<void> {
    const response = await this.dialClient.client.saveCustomApplication(
      resource.bucket,
      resource.path,
      {
        headers: {
          ...authHeaders,
          ...(ifMatch ? { 'If-Match': ifMatch } : {}),
        },
        body,
      },
    );
    if (!response.error) return;
    if (response.response.status === 412) {
      this.logger.warn(`DIAL Core returned 412 for ${context}`);
      throw new ConflictException(
        'The application changed while it was being saved',
      );
    }
    return mapDialHttpStatus(response.response.status, context, this.logger);
  }
}
