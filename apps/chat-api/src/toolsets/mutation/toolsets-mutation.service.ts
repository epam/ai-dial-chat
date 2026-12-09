import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  extractDialErrorMessage,
  handleDialFetchError,
  mapDialHttpStatus,
} from '../../common/dial/dial-error.mapper';
import type {
  ResourceFoldersResponseDto,
  ResourceIdResponseDto,
} from '../../common/dto/resource-folder.dto';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import {
  DialResourceType,
  assertOwnBucket,
  buildFolderResourcePath,
  getResourceLeaf,
  listDialResourceFolders,
  transferDialResource,
} from '../../common/utils/dial-resource-transfer';
import { describeUpstreamErrorBodyForLog } from '../../common/utils/log-safe';
import {
  MAX_CREATE_PATH_ATTEMPTS,
  buildNextFreeLeaf,
} from '../../common/utils/next-free-path';
import {
  DEFAULT_RESOURCE_VERSION,
  ResourceIdentityTab,
  getResourceIdentityFolder,
  resolveDisplayedName,
  type ResourceIdentityCandidate,
} from '../../common/utils/resource-identity';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import { PUBLIC_BUCKET } from '../../constants/dial.constants';
import { DialClientService } from '../../dial/dial-client.service';
import { ResourceIdentityService } from '../../resource-identity/resource-identity.service';
import { ToolsetAuthType } from '../dto/toolset-body.dto';
import type {
  CreateToolsetBodyDto,
  MutatedToolsetDto,
  ToolsetBodyDto,
} from '../dto/toolset-body.dto';
import { ToolsetsListingService } from '../listing/toolsets-listing.service';
import {
  DEFAULT_TOOLSET_VERSION,
  TOOLSET_RESOURCE_PREFIX,
  getRawAuthSettings,
  getStoredForwardAuthToken,
  toDialToolsetBody,
  type DialToolsetResource,
  type RawDialToolset,
} from '../utils/toolset-mapper.util';

type SaveToolSetBody = Parameters<
  DialClientService['client']['saveToolSet']
>[2]['body'];

@Injectable()
export class ToolsetsMutationService {
  private readonly logger = new Logger(ToolsetsMutationService.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly listingService: ToolsetsListingService,
    private readonly identityService: ResourceIdentityService,
  ) {}

  /**
   * For an existing own toolset, rejects a rename, version change or move that
   * would give it the identity of another own entity in the Toolsets tab. The
   * stored identity comes from the fresh toolsets list entry matching
   * `selfId`; nothing else is read unless the identity actually changes, so a
   * description-only save costs one list read. A toolset the caller does not
   * own, or one missing from the list, is not checked.
   * @param userSub - session user the lists are cached under
   * @param accessToken - bearer token for DIAL Core
   * @param bucket - the caller's own bucket
   * @param selfId - id of the toolset being written
   * @param change - the parts of the identity the write changes; omitted parts keep their stored value
   */
  private async assertIdentityChangeAllowed(
    userSub: string,
    accessToken: string,
    bucket: string,
    selfId: string,
    change: Partial<ResourceIdentityCandidate>,
  ): Promise<void> {
    const toolsets = await this.identityService.listFreshToolsets(
      userSub,
      accessToken,
      bucket,
    );
    const self = toolsets.find((item) => item.id === selfId);
    if (self?.isMy !== true) return;

    const current = {
      folder: getResourceIdentityFolder(selfId),
      name: resolveDisplayedName(self.displayName),
      version: self.displayVersion ?? DEFAULT_RESOURCE_VERSION,
    };
    const next = {
      folder: change.folder ?? current.folder,
      name: change.name?.trim() ?? current.name,
      version: change.version ?? current.version,
    };
    if (
      next.folder === current.folder &&
      next.name === current.name &&
      next.version === current.version
    ) {
      return;
    }

    await this.identityService.assertUnique({
      userSub,
      accessToken,
      bucket,
      candidate: next,
      tabs: [ResourceIdentityTab.Toolsets],
      selfId,
      toolsets,
    });
  }

  /**
   * Reads the stored toolset for an update, so what Chat has no field for
   * (hidden OAuth settings, `forward_auth_token`) is sent back. For a toolset
   * in the public bucket a failed read fails the update: DIAL Core stores the
   * body's `forward_auth_token` for a DIAL admin's public write, so writing
   * without it would silently turn token forwarding off. For any other toolset
   * a failed read only logs a warning and the update goes on without those
   * values.
   * @param authHeaders - bearer headers of the caller
   * @param resource - bucket and path of the toolset
   * @param toolsetName - toolset id, for the log
   */
  private async tryGetStoredToolset(
    authHeaders: ReturnType<typeof getBearerAuthHeaders>,
    resource: DialToolsetResource,
    toolsetName: string,
  ): Promise<RawDialToolset | undefined> {
    const isPublic = resource.bucket === PUBLIC_BUCKET;
    let result: Awaited<
      ReturnType<DialClientService['client']['getCustomToolSet']>
    >;
    try {
      result = await this.dialClient.client.getCustomToolSet(
        resource.bucket,
        resource.path,
        { headers: authHeaders },
      );
    } catch (err) {
      if (isPublic) throw err;
      this.logger.warn(
        `Could not read stored toolset "${toolsetName}" to carry its values (${err instanceof Error ? err.message : 'unknown error'}); updating without them`,
      );
      return undefined;
    }
    if (result?.error || result?.data == null) {
      if (isPublic) {
        if (result?.error) {
          return mapDialHttpStatus(
            result.response.status,
            `read stored toolset "${toolsetName}"`,
            this.logger,
          );
        }
        throw new BadGatewayException(
          'Could not read the stored toolset, so it was not updated',
        );
      }
      this.logger.warn(
        `Could not read stored toolset "${toolsetName}" to carry its values (status: ${result?.response?.status}); updating without them`,
      );
      return undefined;
    }
    return result.data as unknown as RawDialToolset;
  }

  async createToolset(
    userSub: string,
    accessToken: string,
    body: CreateToolsetBodyDto,
  ): Promise<MutatedToolsetDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);

    try {
      const bucket = await this.listingService.getUserBucket(
        authHeaders,
        'get user bucket',
      );
      const version = body.version ?? DEFAULT_TOOLSET_VERSION;
      const folderPath = body.folderPath ?? '';
      const assertUnique = () =>
        this.identityService.assertUnique({
          userSub,
          accessToken,
          bucket,
          candidate: { folder: folderPath, name: body.name, version },
          tabs: [ResourceIdentityTab.Toolsets],
        });
      if (body.createOnly) await assertUnique();

      /*
       * The SDK types `displayName`/`description` as plain `string`; DIAL
       * Core actually accepts a locale map too. Remove this cast when the
       * SDK's toolset schema is widened to match.
       */
      const toolsetBody = toDialToolsetBody(
        body,
        version,
      ) as unknown as SaveToolSetBody;

      /*
       * The storage path never follows a rename, so a path can be held by a
       * toolset the user now sees under another name. Once the identity check
       * has passed, a create-only request moves on to the next free path
       * instead of refusing a name nothing visible owns; each try is still
       * atomic via `If-None-Match`, so no existing toolset is overwritten. A
       * `412` can also mean a concurrent create just took the same identity,
       * so the check runs again on fresh lists before the next candidate and
       * only a path held under a different identity moves on.
       */
      const maxAttempts = body.createOnly ? MAX_CREATE_PATH_ATTEMPTS : 1;
      let path = '';
      for (let attempt = 1; ; attempt++) {
        path = buildFolderResourcePath(
          folderPath,
          encodeURIComponent(
            safeDecodeURIComponent(
              buildNextFreeLeaf(body.name, version, attempt),
            ),
          ),
        );
        const response = await this.dialClient.client.saveToolSet(
          bucket,
          path,
          {
            headers: {
              ...authHeaders,
              ...(body.createOnly ? { 'If-None-Match': '*' } : {}),
            },
            body: toolsetBody,
          },
        );
        if (!response.error) break;
        if (body.createOnly && response.response.status === 412) {
          await assertUnique();
          if (attempt < maxAttempts) continue;
          throw new ConflictException('Toolset version already exists');
        }
        this.logger.warn(
          `DIAL Core rejected create toolset: ${describeUpstreamErrorBodyForLog(response.error)}`,
        );
        return mapDialHttpStatus(
          response.response.status,
          'create toolset',
          this.logger,
          response.error,
          extractDialErrorMessage(response.error),
        );
      }
      const id = `${TOOLSET_RESOURCE_PREFIX}${bucket}/${path}`;
      await this.listingService.invalidateCaches(userSub);
      this.logger.debug(`Created toolset ${id} (sub: ${userSub})`);
      return { id };
    } catch (err) {
      return handleDialFetchError(err, 'create toolset', this.logger, 0);
    }
  }

  async updateToolset(
    userSub: string,
    accessToken: string,
    toolsetName: string,
    body: ToolsetBodyDto,
  ): Promise<MutatedToolsetDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);
    const version = body.version ?? DEFAULT_TOOLSET_VERSION;

    try {
      const { bucket, path } = await this.listingService.resolveToolsetResource(
        authHeaders,
        toolsetName,
      );
      const userBucket = await this.listingService.getUserBucket(
        authHeaders,
        'get user bucket',
      );
      await this.assertIdentityChangeAllowed(
        userSub,
        accessToken,
        userBucket,
        `${TOOLSET_RESOURCE_PREFIX}${bucket}/${path}`,
        { name: body.name, version },
      );
      const stored = await this.tryGetStoredToolset(
        authHeaders,
        { bucket, path },
        toolsetName,
      );
      const existingAuthSettings =
        body.authSettings.authenticationType === ToolsetAuthType.OAuth
          ? getRawAuthSettings(stored)
          : undefined;
      const response = await this.dialClient.client.saveToolSet(bucket, path, {
        headers: authHeaders,
        /* See the create-path comment above on the same SDK/DIAL Core mismatch. */
        body: toDialToolsetBody(
          body,
          version,
          existingAuthSettings,
          getStoredForwardAuthToken(stored),
        ) as unknown as SaveToolSetBody,
      });
      if (response.error) {
        this.logger.warn(
          `DIAL Core rejected update toolset "${toolsetName}": ${describeUpstreamErrorBodyForLog(response.error)}`,
        );
        return mapDialHttpStatus(
          response.response.status,
          `update toolset "${toolsetName}"`,
          this.logger,
          response.error,
          extractDialErrorMessage(response.error),
        );
      }
      await this.listingService.invalidateCaches(userSub, toolsetName);
      this.logger.debug(`Updated toolset ${toolsetName} (sub: ${userSub})`);
      return { id: toolsetName };
    } catch (err) {
      return handleDialFetchError(
        err,
        `update toolset "${toolsetName}"`,
        this.logger,
        0,
      );
    }
  }

  async deleteToolset(
    userSub: string,
    accessToken: string,
    toolsetName: string,
  ): Promise<void> {
    const authHeaders = getBearerAuthHeaders(accessToken);

    try {
      const { bucket, path } = await this.listingService.resolveToolsetResource(
        authHeaders,
        toolsetName,
      );
      const response = await this.dialClient.client.deleteToolSet(
        bucket,
        path,
        {
          headers: authHeaders,
        },
      );
      if (response.error) {
        return mapDialHttpStatus(
          response.response.status,
          `delete toolset "${toolsetName}"`,
          this.logger,
        );
      }
      await this.listingService.invalidateCaches(userSub, toolsetName);
      this.logger.debug(`Deleted toolset ${toolsetName} (sub: ${userSub})`);
    } catch (err) {
      return handleDialFetchError(
        err,
        `delete toolset "${toolsetName}"`,
        this.logger,
        0,
      );
    }
  }

  async listToolsetFolders(
    accessToken: string,
    folderPath: string,
  ): Promise<ResourceFoldersResponseDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);
    try {
      const bucket = await this.listingService.getUserBucket(
        authHeaders,
        'get user bucket',
      );
      const folders = await listDialResourceFolders(
        this.dialClient.client,
        DialResourceType.Toolsets,
        authHeaders,
        bucket,
        folderPath,
        this.logger,
      );
      return { folders };
    } catch (err) {
      return handleDialFetchError(err, 'list toolset folders', this.logger, 0);
    }
  }

  /**
   * Moves a toolset in the caller's own bucket into `folderPath`, never
   * overwriting. Only resource urls cross the wire: auth settings and
   * secrets are neither read nor logged.
   */
  async moveToolset(
    userSub: string,
    accessToken: string,
    toolsetName: string,
    folderPath: string,
  ): Promise<ResourceIdResponseDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);
    const context = `move toolset "${toolsetName}"`;
    let id: string;
    try {
      const bucket = await this.listingService.getUserBucket(
        authHeaders,
        'get user bucket',
      );
      const source = await this.listingService.resolveToolsetResource(
        authHeaders,
        toolsetName,
      );
      assertOwnBucket(source, bucket);
      const destination = {
        bucket,
        path: buildFolderResourcePath(folderPath, getResourceLeaf(source.path)),
      };
      if (destination.path !== source.path) {
        await this.assertIdentityChangeAllowed(
          userSub,
          accessToken,
          bucket,
          `${TOOLSET_RESOURCE_PREFIX}${source.bucket}/${source.path}`,
          { folder: folderPath },
        );
        await transferDialResource({
          client: this.dialClient.client,
          operation: 'moveResource',
          type: DialResourceType.Toolsets,
          headers: authHeaders,
          source,
          destination,
          context,
          logger: this.logger,
        });
      }
      id = `${TOOLSET_RESOURCE_PREFIX}${bucket}/${destination.path}`;
    } catch (err) {
      return handleDialFetchError(err, context, this.logger, 0);
    }
    // The move already succeeded; a cache failure must not report it as failed.
    try {
      await this.listingService.invalidateCaches(userSub, toolsetName);
    } catch (err) {
      handleDialFetchError(
        err,
        `invalidate caches after ${context} (sub: ${userSub})`,
        this.logger,
        0,
        { swallow: true },
      );
    }
    this.logger.debug(
      `Moved toolset ${toolsetName} to ${id} (sub: ${userSub})`,
    );
    return { id };
  }
}
