import { CACHE_MANAGER } from '@nestjs/cache-manager';
import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { ApplicationResourceService } from '../applications/application-resource.service';
import { AdminRoleService } from '../auth/admin-role.service';
import type { SessionUser } from '../auth/session/session.types';
import {
  extractDialErrorMessage,
  mapDialHttpStatus,
} from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import {
  dialResourceExists,
  existsQuietly,
  DialResourceType,
  parseDialResourceUrl,
} from '../common/utils/dial-resource-transfer';
import { encodeDialResourcePath } from '../common/utils/encode-dial-path';
import { getResourceIdentityFolder } from '../common/utils/resource-identity';
import { safeDecodeURIComponent } from '../common/utils/uri';
import { readPublicationDisplayAuthor } from '../common/utils/user-display-name';
import { DeploymentsService } from '../deployments/deployments.service';
import { DialClientService } from '../dial/dial-client.service';
import { FilesListingService } from '../files/listing/files-listing.service';
import { ModelsService } from '../models/models.service';
import { ToolsetsListingService } from '../toolsets/listing/toolsets-listing.service';
import { ApplicationBeingPublishedException } from './application-publish-copy.service';
import {
  CATALOG_TYPE_BY_DEPENDENCY,
  ApplicationPublishPreparationService,
  type PreparedApplicationPublication,
} from './application-publish-preparation.service';
import { CatalogEntityType } from './dto/catalog-entity-params.dto';
import { createTargetExistsConflict } from './dto/publish-conflict.dto';
import { PublishResultDto } from './dto/publish-result.dto';
import { PublishTargetCheckDto } from './dto/publish-target-check.dto';
import type { UnpublishAccessDto } from './dto/unpublish-access.dto';
import { UnpublishOutcome } from './dto/unpublish-outcome.enum';
import { UnpublishResultDto } from './dto/unpublish-result.dto';
import {
  PublicationReaderService,
  bucketPublicationsCacheKey,
  historyCacheKey,
} from './publication-reader.service';
import { publishesCopy } from './publication.util';
import type { PublishRequest, UnpublishRequest } from './publish-request';
import {
  PUBLIC_URL_PREFIX,
  getPublicTargetFolder,
  readPublishableApplicationIconUrl,
  getPublishedApplicationFilesFolderUrl,
  getPublishedIconTargetUrl,
  getPublishedTargetUrl,
  getResourceBucket,
  getResourceName,
  getPublishTargetLocation,
  getResourceTypePrefix,
  getVersionedTargetResourceName,
  resolvePublishTarget,
  splitEntityNameAndVersion,
} from './publish-target.util';
import { buildPublishedFolderDeleteResources } from './published-folder-delete-resources';
import {
  UnpublishApprovalService,
  type PublishedCopy,
} from './unpublish-approval.service';

/*
 * This service does NOT inject SkillsLookupService. Skill publication uses the
 * whole resource URL and intentionally has no synthetic version; a missing
 * request version degrades to the empty value already used by skill history.
 */

/* Core's rejection of a publication whose target exists reads "Target resource already exists: {targetUrl}". */
const TARGET_EXISTS_PATTERN = /target resource already exists/i;

/* Keyed by the caller's bucket, so one caller's answer is never served to another. */
const unpublishAccessCacheKey = (
  bucket: string,
  entityType: CatalogEntityType,
  entityId: string,
) => `unpublish-access:${bucket}:${entityType}:${entityId}`;

const UNPUBLISH_ACCESS_TTL_MS = 60 * 1000;

/** Resource type that can read a published copy of each entity kind; a model has none. */
const COPY_RESOURCE_TYPE: Partial<Record<CatalogEntityType, DialResourceType>> =
  {
    [CatalogEntityType.Application]: DialResourceType.Applications,
    [CatalogEntityType.Toolset]: DialResourceType.Toolsets,
    [CatalogEntityType.Prompt]: DialResourceType.Prompts,
    [CatalogEntityType.Skill]: DialResourceType.Skills,
    [CatalogEntityType.Project]: DialResourceType.Projects,
  };

/**
 * A publication request's title and version: `"{entity name} {version}"`,
 * where the version is the requested one or the entity's own suffix.
 */
const toPublicationTitle = (
  sourceUrl: string,
  version: string | undefined,
): { title: string; publicationVersion: string } => {
  const { name: entityName, version: resourceVersion } =
    splitEntityNameAndVersion(sourceUrl);
  const publicationVersion = version || resourceVersion;
  /* A prompt carries no version, so the title must not gain a trailing space. */
  return {
    title: `${entityName} ${publicationVersion}`.trim(),
    publicationVersion,
  };
};

type CreatePublication = DialClientService['client']['createPublication'];

type CreatePublicationResult = Awaited<ReturnType<CreatePublication>>;

type CreatePublicationBody = Parameters<CreatePublication>[0]['body'];

/** Where and under which title one publish lands, resolved before anything is written. */
interface ResolvedPublication {
  /** `targetFolder` of the request: the folder under `public/`. */
  publicTargetFolder: string;
  /** The entity's percent-encoded resource url. */
  sourceUrl: string;
  /** Last segment of `targetUrl`, which names the published copy. */
  targetResourceName: string;
  targetUrl: string;
  /** The application's own uploaded icon to publish with it, when it has one. */
  iconUrl: string | undefined;
  title: string;
  publicationVersion: string;
}

/** The published copy one unpublish removes, and the request's title. */
interface UnpublishTarget {
  /** The entity's percent-encoded resource url. */
  sourceUrl: string;
  /** `targetFolder` of the request: the folder under `public/`. */
  publicTargetFolder: string;
  /** The copy's url read off the folder's own publication, when it could be read. */
  publishedTargetUrl: string | undefined;
  /** `publishedTargetUrl`, or the url derived from the entity when it is unset. */
  targetUrl: string;
  title: string;
  publicationVersion: string;
}

/**
 * Publishes catalog entities (Toolset, Application, Prompt, Skill) to an Organization
 * folder and requests their removal by proxying DIAL Core's Publication API
 * (`createPublication`) — this service holds no persistence of its own. Their
 * publish history and the bucket's publications are read by
 * `PublicationReaderService`. `apps/chat-api` has no database, and Core
 * is the sole source of truth (see `openspec/changes/archive/2026-07-14-add-catalog-publish-to-folder/design.md` D3 for why chat-api-side
 * `PublishHistoryEntry` storage was rejected).
 *
 * Core's `Publication`/`PublicationResource` schema has no version field.
 * `Publication.name` is a free-text request title, not a place to encode
 * the version on its own — an earlier version of this service set it to
 * the bare version string, which is why publish requests were showing up
 * without a readable title in DIAL Core's admin UI. It is now built as
 * `"{entity name} {version}"` (no author — `displayAuthor` already carries
 * that separately) from `entityId`'s own `{name}__{version}` suffix (see
 * `splitEntityNameAndVersion`), which is also where the version is
 * recovered from when reading history back.
 */
@Injectable()
export class PublishService {
  private readonly logger = new Logger(PublishService.name);

  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
    private readonly adminRoleService: AdminRoleService,
    private readonly applicationPublishPreparation: ApplicationPublishPreparationService,
    private readonly filesListingService: FilesListingService,
    private readonly publicationReader: PublicationReaderService,
    private readonly unpublishApproval: UnpublishApprovalService,
    private readonly applicationResources: ApplicationResourceService,
    private readonly toolsetsListing: ToolsetsListingService,
    private readonly deploymentsService: DeploymentsService,
    private readonly modelsService: ModelsService,
  ) {}

  /* Kept so `PublishController` calls one service; the history itself is read by `PublicationReaderService`. */
  getPublishHistory = this.publicationReader.getPublishHistory.bind(
    this.publicationReader,
  );

  /**
   * An application with private dependencies is published together with them in
   * the one request, through a temporary rewritten copy (see
   * `ApplicationPublishCopyService`); any other entity, and an application
   * without such dependencies, sends the request it always did.
   *
   * @param request - the caller, the entity and the target folder (see `PublishRequest`)
   * @throws {NotFoundException} When Core reports the entity or folder as unknown
   * @throws {ForbiddenException} When the caller lacks write access to `folderPath`
   * @throws {ApplicationBeingPublishedException} When the same application is already being published
   * @throws {BadGatewayException} When Core returns an unexpected error, a 5xx, or is unreachable
   */
  async publish(request: PublishRequest): Promise<PublishResultDto> {
    const resolved = await this.resolvePublication(request);
    const prepared = await this.prepareApplicationPublication(
      request,
      resolved,
    );
    const result = await this.submitPublication(request, resolved, prepared);

    /*
     * `openapi-fetch` short-circuits on an empty response body (e.g. a
     * `Content-Length: 0` error response) and returns `{ error: undefined }`
     * without reading the body, even for a non-2xx status — so `result.error`
     * alone cannot be trusted to detect failure (see the same guard in
     * `models.service.ts` and `files-listing.service.ts`).
     */
    if (!result.response.ok || result.error != null) {
      return this.throwPublishRejection(request, resolved, result);
    }

    await this.invalidatePublishCaches(
      request.entityType,
      request.entityId,
      request.bucket,
      prepared,
    );
    return this.toPublishResult(
      request,
      resolved.publicationVersion,
      prepared,
      result.data,
    );
  }

  /**
   * Resolves where and under which title an entity is published: the public
   * target folder, the encoded source and target urls, the application's
   * uploaded icon, and the request title and version.
   */
  private async resolvePublication(
    request: PublishRequest,
  ): Promise<ResolvedPublication> {
    const { accessToken, entityId, folderPath, version } = request;
    /*
     * `entityId` arrives as plain, unencoded text (e.g. a prompt path can
     * end in a literal space, `prompts/{bucket}/test space`) — DIAL Core
     * rejects resource urls containing raw spaces/special characters, so
     * `sourceUrl` must be percent-encoded per segment before it is sent to
     * Core, exactly as `conversation-publish.service.ts` already does for
     * conversations.
     */
    const publicTargetFolder = getPublicTargetFolder(folderPath);
    const { sourceUrl, targetResourceName, targetUrl } = resolvePublishTarget(
      entityId,
      folderPath,
      version,
    );
    const iconUrl = await readPublishableApplicationIconUrl(
      this.dialClient.client,
      accessToken,
      sourceUrl,
      this.logger,
      'publishing',
    );
    return {
      publicTargetFolder,
      sourceUrl,
      targetResourceName,
      targetUrl,
      iconUrl,
      ...toPublicationTitle(sourceUrl, version),
    };
  }

  /**
   * Builds the `ADD` publication request and submits it, removing the
   * temporary rewritten copy of a prepared application whatever the outcome.
   * @throws {BadGatewayException} When the call to Core itself fails
   */
  private async submitPublication(
    request: PublishRequest,
    resolved: ResolvedPublication,
    prepared: PreparedApplicationPublication | undefined,
  ): Promise<CreatePublicationResult> {
    const { accessToken, userSub, entityType, entityId, folderPath } = request;
    try {
      const requestBody = {
        name: resolved.title,
        targetFolder: resolved.publicTargetFolder,
        /*
         * `publishCredentials` is omitted entirely when false rather than sent as
         * `false`, so the Core request stays byte-identical to the pre-change
         * request for every caller that does not set it.
         */
        resources: [
          {
            action: 'ADD' as const,
            /* The icon, names and version above come from the original; only this source is the rewritten copy. */
            sourceUrl: prepared ? prepared.copy.id : resolved.sourceUrl,
            targetUrl: resolved.targetUrl,
            ...(request.publishCredentials ? { publishCredentials: true } : {}),
          },
          ...(resolved.iconUrl != null
            ? [
                {
                  action: 'ADD' as const,
                  sourceUrl: resolved.iconUrl,
                  targetUrl: getPublishedIconTargetUrl(
                    folderPath,
                    resolved.targetResourceName,
                    resolved.iconUrl,
                  ),
                },
              ]
            : []),
          /* No `publishCredentials`: the flag is a per-resource choice made for the application only (design D9). */
          ...(prepared?.dependencyResources ?? []),
        ],
        /* An absent `rules` key leaves the target folder's stored DIAL Core rules untouched, while `[]` replaces them. */
        ...(request.rules === undefined ? {} : { rules: request.rules }),
        displayAuthor: request.author,
      };
      return await this.createPublicationOrThrow(accessToken, requestBody, {
        log: `Unexpected error publishing ${entityType} "${entityId}"`,
        message: 'Failed to publish to DIAL Core',
      });
    } finally {
      if (prepared) {
        await this.applicationPublishPreparation.cleanup(
          userSub,
          accessToken,
          prepared,
        );
      }
    }
  }

  /**
   * Submits one publication request to Core. A call that fails outright is
   * logged with `failure.log` and answered with a 502 carrying
   * `failure.message`; a non-ok response is returned for the caller to map.
   * @throws {BadGatewayException} When the call to Core itself fails
   */
  private async createPublicationOrThrow(
    accessToken: string,
    body: CreatePublicationBody,
    failure: { log: string; message: string },
  ): Promise<CreatePublicationResult> {
    try {
      return await this.dialClient.client.createPublication({
        headers: getBearerAuthHeaders(accessToken),
        body,
      });
    } catch (err) {
      this.logger.error(
        failure.log,
        err instanceof Error ? err.stack : undefined,
      );
      throw new BadGatewayException(failure.message);
    }
  }

  /**
   * Turns Core's refusal of a publish into the exception the caller gets: a
   * `409` `target-exists` when the target is confirmed taken, otherwise the
   * mapped Core status. Runs only after Core rejected the request; no target
   * is read before submitting.
   */
  private async throwPublishRejection(
    request: PublishRequest,
    resolved: ResolvedPublication,
    result: CreatePublicationResult,
  ): Promise<never> {
    const { accessToken, entityType, entityId } = request;
    const upstreamMessage = extractDialErrorMessage(result.error);
    if (
      await this.isTargetTakenRejection(
        accessToken,
        result.response.status,
        resolved.targetUrl,
        upstreamMessage,
      )
    ) {
      this.logger.warn(
        `Publish of ${entityType} "${entityId}" rejected: target already exists`,
      );
      throw createTargetExistsConflict();
    }
    return mapDialHttpStatus(
      result.response.status,
      `publish ${entityType} "${entityId}"`,
      this.logger,
      result.error,
      upstreamMessage,
    );
  }

  /** Clears the publish history of the entity and of every dependency published with it, then the caller's bucket publications. */
  private async invalidatePublishCaches(
    entityType: CatalogEntityType,
    entityId: string,
    bucket: string,
    prepared: PreparedApplicationPublication | undefined,
  ): Promise<void> {
    await this.cacheManager.del(historyCacheKey(bucket, entityType, entityId));
    for (const dependency of prepared?.publishedDependencies ?? []) {
      const dependencyType = CATALOG_TYPE_BY_DEPENDENCY[dependency.type];
      if (dependencyType == null) continue;
      await this.cacheManager.del(
        historyCacheKey(
          bucket,
          dependencyType,
          safeDecodeURIComponent(dependency.id),
        ),
      );
    }
    await this.cacheManager.del(bucketPublicationsCacheKey(bucket));
  }

  /**
   * The publish result, read off Core's publication when it returned one.
   *
   * Core returns 200 with no parseable body for some auto-approved
   * publications (observed for a resource published for the first time),
   * leaving `result.data` undefined even though the request succeeded —
   * fall back to what the caller already supplied rather than reading off
   * a body that may not exist.
   */
  private toPublishResult(
    request: PublishRequest,
    publicationVersion: string,
    prepared: PreparedApplicationPublication | undefined,
    publication: CreatePublicationResult['data'],
  ): PublishResultDto {
    const { entityType, entityId, folderPath, author } = request;
    this.logger.debug(
      `Published ${entityType} "${entityId}" to "${folderPath}"`,
    );
    if (prepared) {
      this.logger.debug(
        `Published ${prepared.publishedDependencies.length} dependencies with ${entityType} "${entityId}", reused ${prepared.reusedCount}`,
      );
    }

    return {
      entityId,
      entityType,
      folderPath,
      version: publicationVersion,
      publishedAt: publication?.createdAt
        ? new Date(publication.createdAt).toISOString()
        : new Date().toISOString(),
      publishedBy: readPublicationDisplayAuthor(publication, author),
    };
  }

  /**
   * Prepares an application's publication together with its dependencies. Any
   * failure but "already being published" is logged and answered with
   * `undefined`, so the application is published the way it was before
   * dependencies were published with it.
   * @param request - the publish being prepared
   * @param resolved - its resolved target; `targetResourceName` names the published copy
   * @throws {ApplicationBeingPublishedException} When the same application is already being published
   */
  private async prepareApplicationPublication(
    request: PublishRequest,
    resolved: ResolvedPublication,
  ): Promise<PreparedApplicationPublication | undefined> {
    const { userSub, accessToken, bucket, entityType, entityId, folderPath } =
      request;
    if (entityType !== CatalogEntityType.Application) return undefined;
    try {
      return await this.applicationPublishPreparation.prepare({
        userSub,
        accessToken,
        bucket,
        entityId,
        folderPath,
        targetResourceName: resolved.targetResourceName,
      });
    } catch (err) {
      if (err instanceof ApplicationBeingPublishedException) throw err;
      this.logger.warn(
        `Publishing ${entityType} "${entityId}" without its dependencies: ${
          err instanceof Error ? err.message : 'unknown error'
        }`,
      );
      return undefined;
    }
  }

  /**
   * Reports whether the published copy of an entity would land on a path that
   * is already taken, reading the target's metadata with the caller's own
   * token. A copy the caller cannot read, or one still pending approval, is not
   * found; the publish itself answers `409` for those.
   * @param accessToken - bearer token for DIAL Core
   * @param entityType - catalog entity kind
   * @param entityId - plain resource path of the entity
   * @param folderPath - plain destination folder
   * @param version - optional display version, which names the copy of an application or toolset
   * @throws {BadRequestException} When the entity type has no readable published copy
   * @throws {ForbiddenException} When Core refuses the caller the read
   * @throws {BadGatewayException} When Core returns an unexpected error or is unreachable
   */
  async checkPublishTarget(
    accessToken: string,
    entityType: CatalogEntityType,
    entityId: string,
    folderPath: string,
    version: string | undefined,
  ): Promise<PublishTargetCheckDto> {
    const { targetUrl } = resolvePublishTarget(entityId, folderPath, version);
    const target = getPublishTargetLocation(targetUrl);
    if (target == null) {
      throw new BadRequestException(
        `A published ${entityType} has no target to check`,
      );
    }
    const taken = await dialResourceExists(
      this.dialClient.client,
      target.type,
      target.location,
      getBearerAuthHeaders(accessToken),
      `check publish target of ${entityType} "${entityId}"`,
      this.logger,
    );
    return { taken };
  }

  /**
   * Whether a failed `createPublication` was Core refusing a target that
   * already exists. Core answers 400 (sometimes 409) for it, so the status
   * alone is not enough: the target is confirmed by reading its metadata with
   * the caller's token, or by Core's own message, which also covers a copy the
   * caller cannot read.
   */
  private async isTargetTakenRejection(
    accessToken: string,
    status: number,
    targetUrl: string,
    upstreamMessage: string | undefined,
  ): Promise<boolean> {
    if (status !== 400 && status !== 409) return false;
    if (
      upstreamMessage != null &&
      TARGET_EXISTS_PATTERN.test(upstreamMessage)
    ) {
      return true;
    }
    const target = getPublishTargetLocation(targetUrl);
    if (target == null) return false;
    return existsQuietly(
      this.dialClient.client,
      target.type,
      target.location,
      getBearerAuthHeaders(accessToken),
    );
  }

  /**
   * Files a removal request for one already-published folder of a catalog
   * entity. DIAL Core models removal as a *publication* whose single resource
   * carries `action: 'DELETE'` — the same `createPublication` call and the same
   * `PENDING → APPROVED/REJECTED` lifecycle. Core's separate
   * `deletePublication` discards a still-pending publication *request*, which
   * is a different feature.
   *
   * When the caller may approve (see `UnpublishApprovalService`), the request is
   * approved in the same call and the result says `outcome: removed`. Any
   * approval failure, and every other caller, ends as `outcome: requested`: the
   * published copy stays visible to everyone until an administrator approves.
   *
   * Only an administrator, the copy's publisher or an approver of the copy's
   * folder may ask (see `canUnpublish`); anyone else is refused before Core is
   * called. For a public copy the request's folder must be the copy's own
   * folder, so a right in one unit never files a removal into another's queue.
   *
   * @param request - the caller, the entity and the folder to remove it from (see `UnpublishRequest`)
   * @throws {BadRequestException} When `entityId` is a public copy and `folderPath` is not the folder it sits in
   * @throws {NotFoundException} When Core reports the entity or target as unknown
   * @throws {ForbiddenException} When the caller is neither an administrator, the publisher nor an approver of the copy's folder, or lacks write access to `folderPath`
   * @throws {BadGatewayException} When Core returns an unexpected error, a 5xx, or is unreachable
   */
  async unpublish(request: UnpublishRequest): Promise<UnpublishResultDto> {
    const { user, entityType, entityId } = request;
    this.assertFolderMatchesCopy(request);
    await this.assertCanUnpublish(request);
    const target = await this.resolveUnpublishTarget(request);
    const result = await this.submitUnpublication(request, target);

    /* See the matching `openapi-fetch` empty-body guard comment in `publish` above. */
    if (!result.response.ok || result.error != null) {
      return mapDialHttpStatus(
        result.response.status,
        `unpublish ${entityType} "${entityId}"`,
        this.logger,
        result.error,
        extractDialErrorMessage(result.error),
      );
    }

    /* No dependencies are removed with an entity, so only its own history and the bucket's publications are cleared. */
    await this.invalidatePublishCaches(
      entityType,
      entityId,
      user.bucket,
      undefined,
    );
    const outcome = await this.unpublishApproval.completeUnpublication({
      user,
      folderPath: request.folderPath,
      publicationUrl: result.data?.url,
      publicationStatus: result.data?.status,
      publishedCopy: this.toPublishedCopy(entityType, target.targetUrl),
      context: `${entityType} "${entityId}"`,
    });
    if (outcome === UnpublishOutcome.Removed) {
      await this.invalidateRemovalCaches(request);
    }
    return this.toUnpublishResult(
      request,
      target.publicationVersion,
      result.data,
      outcome,
    );
  }

  /**
   * The published copy the existence check reads, or `undefined` for a type with no readable resource.
   * @param entityType - the entity kind
   * @param targetUrl - the published copy's resource url
   */
  private toPublishedCopy(
    entityType: CatalogEntityType,
    targetUrl: string,
  ): PublishedCopy | undefined {
    const type = COPY_RESOURCE_TYPE[entityType];
    if (type == null) return undefined;
    const { bucket, path } = parseDialResourceUrl(targetUrl);
    return { type, location: { bucket, path } };
  }

  /**
   * After a removal the caller's own views must not list the copy: the access
   * answer and the list cache of the unpublished type. Other users' lists
   * expire with their TTL, as after a revoked share.
   * @param request - the unpublish that just removed the copy
   */
  private async invalidateRemovalCaches(
    request: UnpublishRequest,
  ): Promise<void> {
    const { user, entityType, entityId } = request;
    await this.cacheManager.del(
      unpublishAccessCacheKey(user.bucket, entityType, entityId),
    );
    switch (entityType) {
      case CatalogEntityType.Application:
        await this.applicationResources.invalidateAfterWrite(
          user.sub,
          [entityId],
          `unpublish of application "${entityId}"`,
        );
        break;
      case CatalogEntityType.Toolset:
        await this.toolsetsListing.invalidateListCache(user.sub);
        break;
      case CatalogEntityType.Model:
        await this.deploymentsService.invalidateListCache(user.sub);
        await this.modelsService.invalidateListCache(user.sub);
        break;
      default:
        /* Prompts, skills and projects keep no list cache. */
        break;
    }
  }

  /**
   * Refuses a request whose folder is not the one a public copy sits in: access
   * is granted from the copy's own folder, so the removal must target it too.
   * Other ids carry no folder and pass.
   * @param request - the unpublish request
   * @throws {BadRequestException} When `entityId` is a public copy and `folderPath` differs from its folder
   */
  private assertFolderMatchesCopy(request: UnpublishRequest): void {
    const copyFolder = this.getPublicCopyFolder(request.entityId);
    if (copyFolder != null && request.folderPath !== copyFolder) {
      this.logger.warn(
        `Refused unpublish of ${request.entityType} "${request.entityId}": folderPath does not match the published copy's folder`,
      );
      throw new BadRequestException(
        "folderPath does not match the published copy's folder",
      );
    }
  }

  /**
   * The decoded folder a public copy sits in, or `undefined` when `entityId`
   * is not a public copy.
   * @param entityId - the entity's resource path
   */
  private getPublicCopyFolder(entityId: string): string | undefined {
    return getResourceBucket(entityId) === PUBLIC_URL_PREFIX
      ? getResourceIdentityFolder(entityId)
      : undefined;
  }

  /**
   * Refuses an unpublish by anyone but an administrator, the copy's publisher
   * or an approver of the copy's folder.
   * @param request - the unpublish request
   * @throws {ForbiddenException} When the caller may not unpublish the entity
   */
  private async assertCanUnpublish(request: UnpublishRequest): Promise<void> {
    const { user, entityType, entityId } = request;
    if (!(await this.canUnpublish(user, entityType, entityId))) {
      this.logger.warn(
        `Refused unpublish of ${entityType} "${entityId}": caller is neither an administrator, an approver of its folder nor its publisher`,
      );
      throw new ForbiddenException(
        'You can only unpublish resources you published',
      );
    }
  }

  /** Resolves the published copy an unpublish removes, and the request's title and version. */
  private async resolveUnpublishTarget(
    request: UnpublishRequest,
  ): Promise<UnpublishTarget> {
    const { user, entityId, folderPath, version } = request;
    /* See the matching `sourceUrl` encoding comment in `resolvePublication` above. */
    const sourceUrl = encodeDialResourcePath(entityId);
    const resourceTypePrefix = getResourceTypePrefix(sourceUrl);
    /*
     * The copy in this folder may carry a different version than the entity
     * does now (a new version is published under a new name, see
     * `getVersionedTargetResourceName`), so the target is read off the
     * folder's own publication. Deriving it is the fallback for a folder
     * whose publication cannot be read.
     */
    const publishedTargetUrl =
      await this.publicationReader.findPublishedTargetUrl(
        user.at,
        user.bucket,
        entityId,
        folderPath,
        version,
      );
    const targetUrl =
      publishedTargetUrl ??
      getPublishedTargetUrl(
        resourceTypePrefix,
        folderPath,
        getVersionedTargetResourceName(
          resourceTypePrefix,
          getResourceName(sourceUrl),
          version,
        ),
      );
    return {
      sourceUrl,
      publicTargetFolder: getPublicTargetFolder(folderPath),
      publishedTargetUrl,
      targetUrl,
      ...toPublicationTitle(sourceUrl, version),
    };
  }

  /**
   * Builds the `DELETE` publication request, with the application's published
   * files when it has them, and submits it.
   * @throws {BadGatewayException} When the call to Core itself fails
   */
  private async submitUnpublication(
    request: UnpublishRequest,
    target: UnpublishTarget,
  ): Promise<CreatePublicationResult> {
    const { user, entityType, entityId, folderPath } = request;
    const { sourceUrl, publishedTargetUrl, targetUrl } = target;
    /*
     * The Publish panel unpublishes through the published copy's own url, which
     * no publication names as a source, so `publishedTargetUrl` is unset there.
     * The copy's own folder is then the one to clear, and `canUnpublish` has
     * already limited the caller to an administrator or that copy's publisher.
     * From the author's own url the folder is listed only when the caller's
     * publication confirms it: another author's application in the same folder
     * can share the name.
     */
    const publishedFileResources =
      entityType === CatalogEntityType.Application &&
      (publishedTargetUrl != null ||
        getResourceBucket(sourceUrl) === PUBLIC_URL_PREFIX)
        ? await this.buildPublishedFileDeleteResources(
            user.at,
            folderPath,
            entityId,
            targetUrl,
          )
        : [];
    /*
     * `sourceUrl` is sent even though Core allows it to be omitted for a
     * `DELETE` action: it costs nothing and keeps the DELETE resource shape
     * identical to the ADD one publish sends. `rules` is omitted entirely —
     * access rules govern who may see a published resource, and a removal
     * request grants nobody anything.
     */
    const requestBody = {
      name: target.title,
      targetFolder: target.publicTargetFolder,
      resources: [
        { action: 'DELETE' as const, sourceUrl, targetUrl },
        ...publishedFileResources,
      ],
      displayAuthor: request.author,
    };
    return this.createPublicationOrThrow(user.at, requestBody, {
      log: `Unexpected error requesting unpublish of ${entityType} "${entityId}"`,
      message: 'Failed to submit unpublish request to DIAL Core',
    });
  }

  /** The unpublish result; see `toPublishResult` above: Core's `result.data` can be undefined. */
  private toUnpublishResult(
    request: UnpublishRequest,
    publicationVersion: string,
    publication: CreatePublicationResult['data'],
    outcome: UnpublishOutcome,
  ): UnpublishResultDto {
    const { entityType, entityId, folderPath, author } = request;
    this.logger.debug(
      `Unpublish of ${entityType} "${entityId}" from "${folderPath}" ended as ${outcome}`,
    );

    return {
      entityId,
      entityType,
      folderPath,
      version: publicationVersion,
      requestedAt: publication?.createdAt
        ? new Date(publication.createdAt).toISOString()
        : new Date().toISOString(),
      requestedBy: readPublicationDisplayAuthor(publication, author),
      outcome,
    };
  }

  /**
   * The `DELETE` resources for the files published next to an application, its
   * icon among them, read from what exists in its published folder
   * `files/public/{folder}/{published name}/`. Without them a republish of the
   * same version meets the leftover file and Core refuses it.
   *
   * Best-effort: a listing that fails is logged and the application is removed
   * without its files, as it was before they were removed with it.
   * @param accessToken - caller's bearer token
   * @param folderPath - plain folder the application is unpublished from
   * @param entityId - the application's resource path, for the log line
   * @param targetUrl - the published application's `targetUrl`
   */
  private async buildPublishedFileDeleteResources(
    accessToken: string,
    folderPath: string,
    entityId: string,
    targetUrl: string,
  ) {
    try {
      return await buildPublishedFolderDeleteResources(
        this.filesListingService,
        accessToken,
        getPublishedApplicationFilesFolderUrl(
          folderPath,
          getResourceName(targetUrl),
        ),
      );
    } catch (err) {
      this.logger.warn(
        `Could not list the published files of application "${entityId}" in "${folderPath}"; unpublishing it without them`,
        err instanceof Error ? err.stack : undefined,
      );
      return [];
    }
  }

  /**
   * Whether the caller may request removal of `entityId`: an administrator
   * (`AdminRoleService`), the owner of a resource in their own bucket, an
   * approver of the folder a public copy sits in (any copy there, not only
   * their own: a direct write into an org unit records no publication, so
   * "own" cannot be checked, and DIAL Core already grants these rights), or the
   * publisher of a public copy — the bucket holding the live `ADD` publication
   * that created it (`publishesCopy`). Names (`displayAuthor`, `author`) never
   * count: they are free text.
   *
   * Only the publisher lookup is cached, per caller and entity, for 60 s;
   * ownership changes when an administrator approves a publication in Core,
   * which this service is not told about, so the TTL bounds staleness. The
   * approver answer is never cached here: it rests on the org-unit listing,
   * which is cached for 60 s itself.
   *
   * Fails closed: an unreadable publication list throws instead of answering.
   *
   * @throws {BadGatewayException} When Core returns an error for the publication list or is unreachable
   */
  async canUnpublish(
    user: SessionUser,
    entityType: CatalogEntityType,
    entityId: string,
  ): Promise<boolean> {
    if (this.adminRoleService.isAdmin(user)) {
      return true;
    }
    /* An unresolved (empty) bucket owns nothing, so a bare id cannot match it. */
    if (user.bucket && getResourceBucket(entityId) === user.bucket) {
      return true;
    }
    if (await this.isApproverOfCopyFolder(user, entityId)) {
      return true;
    }

    const cacheKey = unpublishAccessCacheKey(user.bucket, entityType, entityId);
    /* An object, not a bare boolean, so a cached `false` still reads as a hit. */
    const cached = await this.cacheManager.get<UnpublishAccessDto>(cacheKey);
    if (cached) {
      return cached.canUnpublish;
    }

    const context = `unpublish access to ${entityType} "${entityId}"`;
    let publications: Awaited<
      ReturnType<PublicationReaderService['listResolvedPublications']>
    >;
    try {
      publications = await this.publicationReader.listResolvedPublications(
        user.at,
        user.bucket,
        context,
      );
    } catch (err) {
      if (err instanceof HttpException) {
        throw err;
      }
      this.logger.error(
        `Unexpected error checking ${context}`,
        err instanceof Error ? err.stack : undefined,
      );
      throw new BadGatewayException(
        'Failed to read publications from DIAL Core',
      );
    }

    const access: UnpublishAccessDto = {
      canUnpublish: publishesCopy(publications, entityId),
    };
    await this.cacheManager.set(cacheKey, access, UNPUBLISH_ACCESS_TTL_MS);
    return access.canUnpublish;
  }

  /**
   * Whether `entityId` is a public copy in a folder the caller may approve
   * publications into. A non-public id answers `false`.
   * @param user - the caller
   * @param entityId - the entity's resource path
   */
  private async isApproverOfCopyFolder(
    user: SessionUser,
    entityId: string,
  ): Promise<boolean> {
    const copyFolder = this.getPublicCopyFolder(entityId);
    if (copyFolder == null) return false;
    return this.unpublishApproval.canApprove(user, copyFolder);
  }
}
