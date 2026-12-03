import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { handleDialFetchError } from '../common/dial/dial-error.mapper';
import type { ResourceIdResponseDto } from '../common/dto/resource-folder.dto';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import {
  parseDialApplicationResource,
  type DialApplicationResource,
} from '../common/utils/dial-application-resource';
import {
  DialResourceType,
  assertOwnBucket,
  buildFolderResourcePath,
  getResourceLeaf,
  transferDialResource,
} from '../common/utils/dial-resource-transfer';
import { RESOURCE_VERSION_SEPARATOR } from '../common/utils/next-free-path';
import { DialClientService } from '../dial/dial-client.service';
import { ApplicationResourceService } from './application-resource.service';
import type {
  CommitApplicationVersionDto,
  ForkApplicationVersionDto,
} from './dto/application-version.dto';
import type { DialApplication } from './types/dial-application';

/*
 * The Quick App "save as a new version" flow: fork the stored application
 * into a pre-edit snapshot, then commit by swapping the two bodies.
 */
@Injectable()
export class ApplicationVersionService {
  private readonly logger = new Logger(ApplicationVersionService.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly resources: ApplicationResourceService,
  ) {}

  /**
   * Copies the stored application to `{folderPath}/{name}__{version}` and
   * stamps the copy with `version`. The copy is the pre-edit snapshot a
   * Quick App save-as-new-version starts from: the embedded editor then saves
   * its edits to the source and {@link commitApplicationVersion} swaps the
   * two bodies, so the edits end up in the new version only.
   */
  async forkApplicationVersion(
    userSub: string,
    accessToken: string,
    applicationName: string,
    body: ForkApplicationVersionDto,
  ): Promise<ResourceIdResponseDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);
    const context = `fork application "${applicationName}"`;
    let snapshot: DialApplicationResource;
    try {
      const source = await this.resources.resolveOwnApplication(
        authHeaders,
        applicationName,
      );
      // The name itself may contain the separator; the version follows the last one.
      const leaf = getResourceLeaf(source.path);
      const separatorIndex = leaf.lastIndexOf(RESOURCE_VERSION_SEPARATOR);
      const baseName =
        separatorIndex === -1 ? leaf : leaf.slice(0, separatorIndex);
      await this.resources.assertNoDuplicateIdentity(
        userSub,
        accessToken,
        source.bucket,
        { folder: body.folderPath, version: body.version },
        `applications/${source.bucket}/${source.path}`,
        false,
      );
      snapshot = {
        bucket: source.bucket,
        path: buildFolderResourcePath(
          body.folderPath,
          `${baseName}${RESOURCE_VERSION_SEPARATOR}${encodeURIComponent(body.version)}`,
        ),
      };
      await transferDialResource({
        client: this.dialClient.client,
        operation: 'copyResource',
        type: DialResourceType.Applications,
        headers: authHeaders,
        source,
        destination: snapshot,
        context,
        logger: this.logger,
      });

      try {
        const { body: copied, etag } = await this.resources.readApplication(
          authHeaders,
          snapshot,
          context,
        );
        await this.resources.writeApplication(
          authHeaders,
          snapshot,
          { ...copied, displayVersion: body.version },
          context,
          etag,
        );
      } catch (err) {
        // A copy still carrying the old version is never left behind.
        await this.dialClient.client
          .deleteCustomApplication(snapshot.bucket, snapshot.path, {
            headers: authHeaders,
          })
          .catch(() => undefined);
        throw err;
      }
    } catch (err) {
      return handleDialFetchError(err, context, this.logger, 0);
    }

    const id = `applications/${snapshot.bucket}/${snapshot.path}`;
    await this.resources.invalidateAfterWrite(userSub, [id], context);
    return { id };
  }

  /*
   * Best-effort undo of the first commit write. If it fails too, the edits
   * are in both the source and the snapshot — duplicated, never lost.
   */
  private async rollbackSnapshot(
    authHeaders: ReturnType<typeof getBearerAuthHeaders>,
    snapshot: DialApplicationResource,
    preEditBody: DialApplication,
    context: string,
  ): Promise<void> {
    try {
      await this.resources.writeApplication(
        authHeaders,
        snapshot,
        preEditBody,
        `${context} (rollback)`,
      );
    } catch (err) {
      handleDialFetchError(err, `${context} (rollback)`, this.logger, 0, {
        swallow: true,
      });
    }
  }

  /**
   * Swaps the bodies of the source application and its forked snapshot,
   * each keeping its own `displayVersion`: the snapshot gets the edits the
   * source was saved with, and the source gets back the pre-edit body the
   * snapshot preserved. The snapshot is written first, so the edits are
   * stored in the new version before the source is overwritten; if
   * restoring the source then fails, the snapshot is rolled back and the
   * edits stay in the source. Either way a failure never loses the edits.
   * Both writes are conditional on the ETags read here, so a concurrent
   * change answers 409.
   */
  async commitApplicationVersion(
    userSub: string,
    accessToken: string,
    applicationName: string,
    body: CommitApplicationVersionDto,
  ): Promise<ResourceIdResponseDto> {
    const authHeaders = getBearerAuthHeaders(accessToken);
    const context = `commit application version "${applicationName}"`;
    try {
      const source = await this.resources.resolveOwnApplication(
        authHeaders,
        applicationName,
      );
      const snapshot = parseDialApplicationResource(body.snapshotId);
      if (snapshot == null) {
        throw new BadRequestException(
          'snapshotId must be a full applications/{bucket}/{path} id',
        );
      }
      assertOwnBucket(snapshot, source.bucket);

      const [sourceState, snapshotState] = await Promise.all([
        this.resources.readApplication(authHeaders, source, context),
        this.resources.readApplication(authHeaders, snapshot, context),
      ]);
      await this.resources.writeApplication(
        authHeaders,
        snapshot,
        {
          ...sourceState.body,
          displayVersion: snapshotState.body.displayVersion,
        },
        context,
        snapshotState.etag,
      );
      try {
        await this.resources.writeApplication(
          authHeaders,
          source,
          {
            ...snapshotState.body,
            displayVersion: sourceState.body.displayVersion,
          },
          context,
          sourceState.etag,
        );
      } catch (err) {
        await this.rollbackSnapshot(
          authHeaders,
          snapshot,
          snapshotState.body,
          context,
        );
        throw err;
      }
    } catch (err) {
      return handleDialFetchError(err, context, this.logger, 0);
    }

    await this.resources.invalidateAfterWrite(
      userSub,
      [applicationName, body.snapshotId],
      context,
    );
    return { id: body.snapshotId };
  }
}
