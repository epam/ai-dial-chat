import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import {
  handleDialFetchError,
  mapDialHttpStatus,
} from '../common/dial/dial-error.mapper';
import type {
  ResourceFoldersResponseDto,
  ResourceIdResponseDto,
} from '../common/dto/resource-folder.dto';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import type { DialApplicationResource } from '../common/utils/dial-application-resource';
import {
  DialResourceType,
  buildFolderResourcePath,
  getResourceLeaf,
  listDialResourceFolders,
  transferDialResource,
} from '../common/utils/dial-resource-transfer';
import { withCachedDialRequest } from '../dial/cached-dial-request.helper';
import { DialClientService } from '../dial/dial-client.service';
import {
  ApplicationResourceService,
  getApplicationsListCacheKey,
} from './application-resource.service';
import { ApplicationVersionService } from './application-version.service';
import { ApplicationsWriteService } from './applications-write.service';
import type { ApplicationsResponseDto } from './dto/application.dto';

export type { DialApplication } from './types/dial-application';

/*
 * Thin facade for ApplicationsController. It serves the two reads itself
 * and delegates every other public method to exactly one applications
 * service (split-applications-service design D3). `moveApplication` also
 * stays here, next to `listApplicationFolders`: it is the design D10 lever
 * that keeps `ApplicationsWriteService` under 400 lines.
 */
@Injectable()
export class ApplicationsService {
  private readonly logger = new Logger(ApplicationsService.name);

  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly resources: ApplicationResourceService,
    private readonly writes: ApplicationsWriteService,
    private readonly versions: ApplicationVersionService,
  ) {}

  // Writes
  createApplication = this.writes.createApplication.bind(this.writes);
  updateApplication = this.writes.updateApplication.bind(this.writes);
  deleteApplication = this.writes.deleteApplication.bind(this.writes);

  // Versions
  forkApplicationVersion = this.versions.forkApplicationVersion.bind(
    this.versions,
  );
  commitApplicationVersion = this.versions.commitApplicationVersion.bind(
    this.versions,
  );

  /*
   * Kept for the publish domain, which still injects this service to reach
   * the resource primitives (design D4 of split-applications-service).
   */
  resolveOwnApplication = this.resources.resolveOwnApplication.bind(
    this.resources,
  );
  readApplication = this.resources.readApplication.bind(this.resources);
  writeApplication = this.resources.writeApplication.bind(this.resources);
  invalidateAfterWrite = this.resources.invalidateAfterWrite.bind(
    this.resources,
  );

  async listApplications(
    userSub: string,
    accessToken: string,
  ): Promise<ApplicationsResponseDto> {
    return withCachedDialRequest({
      cacheManager: this.cacheManager,
      cacheKey: getApplicationsListCacheKey(userSub),
      ttlMs: 30 * 1000,
      context: 'list applications',
      logger: this.logger,
      fetch: async () => {
        const result = await this.dialClient.client.getApplications({
          headers: getBearerAuthHeaders(accessToken),
        });
        if (result.error) {
          return mapDialHttpStatus(
            result.response.status,
            'list applications',
            this.logger,
          );
        }
        return {
          data:
            (result.data as { data?: ApplicationsResponseDto['data'] }).data ??
            [],
        };
      },
    });
  }

  async listApplicationFolders(
    accessToken: string,
    folderPath: string,
  ): Promise<ResourceFoldersResponseDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);
    try {
      const bucket = await this.resources.getUserBucket(
        authHeaders,
        'get user bucket',
      );
      const folders = await listDialResourceFolders(
        this.dialClient.client,
        DialResourceType.Applications,
        authHeaders,
        bucket,
        folderPath,
        this.logger,
      );
      return { folders };
    } catch (err) {
      return handleDialFetchError(
        err,
        'list application folders',
        this.logger,
        0,
      );
    }
  }

  async moveApplication(
    userSub: string,
    accessToken: string,
    applicationName: string,
    folderPath: string,
  ): Promise<ResourceIdResponseDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);
    const context = `move application "${applicationName}"`;
    let destination: DialApplicationResource;
    try {
      const source = await this.resources.resolveOwnApplication(
        authHeaders,
        applicationName,
      );
      destination = {
        bucket: source.bucket,
        path: buildFolderResourcePath(folderPath, getResourceLeaf(source.path)),
      };
      if (destination.path !== source.path) {
        await this.resources.assertNoDuplicateIdentity(
          userSub,
          accessToken,
          source.bucket,
          { folder: folderPath },
          `applications/${source.bucket}/${source.path}`,
        );
        await transferDialResource({
          client: this.dialClient.client,
          operation: 'moveResource',
          type: DialResourceType.Applications,
          headers: authHeaders,
          source,
          destination,
          context,
          logger: this.logger,
        });
      }
    } catch (err) {
      return handleDialFetchError(err, context, this.logger, 0);
    }

    const id = `applications/${destination.bucket}/${destination.path}`;
    await this.resources.invalidateAfterWrite(
      userSub,
      [applicationName, id],
      context,
    );
    return { id };
  }
}
