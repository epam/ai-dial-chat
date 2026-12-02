import { ConflictException, Injectable, Logger } from '@nestjs/common';
import {
  handleDialFetchError,
  mapDialHttpStatus,
} from '../common/dial/dial-error.mapper';
import type { ResourceIdResponseDto } from '../common/dto/resource-folder.dto';
import type { LocalizedText } from '../common/types/localized-text';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import type { DialApplicationResource } from '../common/utils/dial-application-resource';
import {
  DialResourceType,
  buildFolderResourcePath,
  getResourceLeaf,
  transferDialResource,
} from '../common/utils/dial-resource-transfer';
import {
  MAX_CREATE_PATH_ATTEMPTS,
  buildNextFreeLeaf,
} from '../common/utils/next-free-path';
import {
  DEFAULT_RESOURCE_VERSION,
  getResourceIdentityFolder,
  resolveDisplayedName,
} from '../common/utils/resource-identity';
import { DialClientService } from '../dial/dial-client.service';
import { ApplicationResourceService } from './application-resource.service';
import type {
  CreateApplicationBodyDto,
  CreatedApplicationDto,
} from './dto/create-application.dto';
import type {
  UpdateApplicationBodyDto,
  UpdatedApplicationDto,
} from './dto/update-application.dto';
import type { DialApplication } from './types/dial-application';
import {
  buildCreatedApplicationBody,
  mergeUpdatedApplicationBody,
} from './utils/application-body-mapping';
import { throwApplicationSaveError } from './utils/application-save-error';

/*
 * Writes to applications in the caller's own bucket: create and update run
 * as named stages over the pure body builders in
 * `utils/application-body-mapping.ts`; delete and move are single DIAL Core
 * calls. Each write clears the caches its change makes stale. The shared
 * read/write primitives live in `ApplicationResourceService`, and the version
 * fork/commit flow in `ApplicationVersionService`.
 */
@Injectable()
export class ApplicationsWriteService {
  private readonly logger = new Logger(ApplicationsWriteService.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly resources: ApplicationResourceService,
  ) {}

  async createApplication(
    userSub: string,
    accessToken: string,
    body: CreateApplicationBodyDto,
  ): Promise<CreatedApplicationDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);

    try {
      const bucket = await this.resources.getUserBucket(
        authHeaders,
        'get user bucket',
      );
      const version = body.version ?? DEFAULT_RESOURCE_VERSION;
      /*
       * One identity serves both the pre-check and the re-check after a
       * `412`, so the two always compare the same folder, name and version.
       */
      const assertUnique = () =>
        this.resources.assertNoDuplicateIdentity(userSub, accessToken, bucket, {
          folder: body.folderPath ?? '',
          name: body.name,
          version,
        });
      if (body.createOnly) await assertUnique();

      const { appPath, encodedPath } = await this.saveAtNextFreePath({
        authHeaders,
        bucket,
        body,
        dialBody: buildCreatedApplicationBody(body, version),
        version,
        assertUnique,
      });
      await this.resources.invalidateAfterWrite(
        userSub,
        [],
        `creating application "${appPath}"`,
        `Created application ${appPath}, invalidated applications list and deployments list caches for sub: ${userSub}`,
      );

      return { id: `applications/${bucket}/${encodedPath}` };
    } catch (err) {
      return handleDialFetchError(err, 'create application', this.logger, 0);
    }
  }

  /*
   * The storage path is derived from the name at creation and never
   * follows a later rename, so a path can be held by an app the user now
   * sees under another name. Instead of rejecting a name nothing visible
   * owns, a create-only request moves on to the next free path; each try
   * is still atomic via `If-None-Match`, so no existing app is overwritten.
   * A `412` can also mean a concurrent create just took the same identity,
   * so the check runs again on fresh lists before the next candidate and
   * only a path held under a different identity moves on.
   */
  private async saveAtNextFreePath({
    authHeaders,
    bucket,
    body,
    dialBody,
    version,
    assertUnique,
  }: {
    authHeaders: ReturnType<typeof getBearerAuthHeaders>;
    bucket: string;
    body: CreateApplicationBodyDto;
    dialBody: DialApplication;
    version: string;
    assertUnique: () => Promise<void>;
  }): Promise<{ appPath: string; encodedPath: string }> {
    const maxAttempts = body.createOnly ? MAX_CREATE_PATH_ATTEMPTS : 1;
    let appPath = '';
    let encodedPath = '';
    for (let attempt = 1; ; attempt++) {
      appPath = buildNextFreeLeaf(body.name, version, attempt);
      encodedPath = buildFolderResourcePath(
        body.folderPath ?? '',
        encodeURIComponent(appPath),
      );
      const response = await this.dialClient.client.saveCustomApplication(
        bucket,
        encodedPath,
        {
          headers: {
            ...authHeaders,
            ...(body.createOnly ? { 'If-None-Match': '*' } : {}),
          },
          body: dialBody,
        },
      );
      if (!response.error) break;
      if (body.createOnly && response.response.status === 412) {
        await assertUnique();
        if (attempt < maxAttempts) continue;
        throw new ConflictException('Application name already taken');
      }
      return throwApplicationSaveError(
        response.response.status,
        response.error,
        'create application',
        this.logger,
      );
    }
    return { appPath, encodedPath };
  }

  async updateApplication(
    userSub: string,
    accessToken: string,
    applicationName: string,
    body: UpdateApplicationBodyDto,
  ): Promise<UpdatedApplicationDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);
    let bucket: string;
    let path: string;

    try {
      ({ bucket, path } = await this.resources.resolveApplicationResource(
        authHeaders,
        applicationName,
      ));

      const { body: stored } = await this.resources.readApplication(
        authHeaders,
        { bucket, path },
        `get application "${applicationName}"`,
      );
      await this.assertUpdatedIdentityIsFree({
        userSub,
        accessToken,
        applicationId: `applications/${bucket}/${path}`,
        stored,
        body,
      });

      const mergedBody = mergeUpdatedApplicationBody(stored, body);
      const saveResponse = await this.dialClient.client.saveCustomApplication(
        bucket,
        path,
        { headers: authHeaders, body: mergedBody },
      );
      if (saveResponse.error) {
        return throwApplicationSaveError(
          saveResponse.response.status,
          saveResponse.error,
          `update application "${applicationName}"`,
          this.logger,
        );
      }
    } catch (err) {
      return handleDialFetchError(
        err,
        `update application "${applicationName}"`,
        this.logger,
        0,
      );
    }

    /*
     * `GET .../details` caches the mapped DeploymentDetailsDto (including
     * application_properties) for up to 60 s under this same applicationName
     * as its `deployment` key. Without invalidating it here, re-opening Edit
     * right after a save could load the pre-update configuration and write
     * it straight back, silently reverting the just-saved change.
     */
    await this.resources.invalidateAfterWrite(
      userSub,
      [applicationName],
      `updating application "${applicationName}"`,
      `Updated application ${applicationName}, invalidated applications list, deployments list, and deployment details caches (sub: ${userSub})`,
    );
    return { id: `applications/${bucket}/${path}` };
  }

  /*
   * When the update changes the displayed name or the version, asserts that
   * the new name and version are free; the caller's own bucket is still
   * asked from DIAL Core for the check.
   */
  private async assertUpdatedIdentityIsFree({
    userSub,
    accessToken,
    applicationId,
    stored,
    body,
  }: {
    userSub: string;
    accessToken: string;
    applicationId: string;
    stored: DialApplication;
    body: UpdateApplicationBodyDto;
  }): Promise<void> {
    /*
     * A stored display name is a string or a locale map; the SDK types it
     * narrower than DIAL Core writes it, so it is widened here.
     */
    const storedName = resolveDisplayedName(
      stored.displayName as LocalizedText,
    );
    const storedVersion = stored.displayVersion ?? DEFAULT_RESOURCE_VERSION;
    const nextVersion = body.version ?? storedVersion;
    if (body.name.trim() !== storedName || nextVersion !== storedVersion) {
      await this.resources.assertNoDuplicateIdentity(
        userSub,
        accessToken,
        await this.resources.getUserBucket(
          getBearerAuthHeaders(accessToken),
          'get user bucket',
        ),
        {
          folder: getResourceIdentityFolder(applicationId),
          name: body.name,
          version: nextVersion,
        },
        applicationId,
      );
    }
  }

  async deleteApplication(
    userSub: string,
    accessToken: string,
    applicationName: string,
  ): Promise<void> {
    const authHeaders = getBearerAuthHeaders(accessToken);

    try {
      const { bucket, path } = await this.resources.resolveApplicationResource(
        authHeaders,
        applicationName,
      );
      const response = await this.dialClient.client.deleteCustomApplication(
        bucket,
        path,
        {
          headers: authHeaders,
        },
      );
      if (response.error) {
        return mapDialHttpStatus(
          response.response.status,
          `delete application "${applicationName}"`,
          this.logger,
        );
      }
    } catch (err) {
      return handleDialFetchError(
        err,
        `delete application "${applicationName}"`,
        this.logger,
        0,
      );
    }

    await this.resources.invalidateAfterWrite(
      userSub,
      [],
      `deleting application "${applicationName}"`,
      `Deleted application ${applicationName}, invalidated applications and deployments list caches (sub: ${userSub})`,
    );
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
