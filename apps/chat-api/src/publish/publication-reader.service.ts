import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import {
  extractDialErrorMessage,
  mapDialHttpStatus,
} from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import { redactStackForLog } from '../common/utils/log-safe';
import { safeDecodeURIComponent } from '../common/utils/uri';
import { readPublicationDisplayAuthor } from '../common/utils/user-display-name';
import { withCachedDialRequest } from '../dial/cached-dial-request.helper';
import { DialClientService } from '../dial/dial-client.service';
import { CatalogEntityType } from './dto/catalog-entity-params.dto';
import { PublishHistoryEntryDto } from './dto/publish-history-entry.dto';
import {
  getPublicationSourceCredentials,
  getPublicationSourceTargetUrl,
  isStatusDetailCandidate,
  resolvePublicationDetails,
  resolvePublicationsForSource,
  toPublicationList,
} from './publication.util';
import {
  getPublicationsListScope,
  splitEntityNameAndVersion,
  stripPublicTargetFolder,
} from './publish-target.util';
import type { StatusPublication } from './version-status.util';

/*
 * One entity's publish history as the caller's bucket sees it; cleared by
 * every publish and unpublish of it from that bucket. The history is built
 * from the caller's own publications, so the key carries the bucket: without
 * it a second user reading the same entity within the TTL got the first
 * caller's folders, authors and credentials.
 */
export const historyCacheKey = (
  bucket: string,
  entityType: CatalogEntityType,
  entityId: string,
) => `publish-history:${bucket}:${entityType}:${entityId}`;

/* The caller's resolved own-bucket publications behind the version statuses; cleared by every publish and unpublish. */
export const bucketPublicationsCacheKey = (bucket: string) =>
  `publish:bucket-publications:${bucket}`;

const BUCKET_PUBLICATIONS_TTL_MS = 60 * 1000;

/** The version suffix of a published copy's `targetUrl`, or `fallback` when there is no target or it carries none. */
const getPublishedVersion = (
  targetUrl: string | undefined,
  fallback: string | undefined,
): string => {
  const version = targetUrl ? splitEntityNameAndVersion(targetUrl).version : '';
  return version ? safeDecodeURIComponent(version) : (fallback ?? '');
};

/**
 * Reads the caller's DIAL Core publications: an entity's publish history, the
 * bucket's resolved publications behind the version statuses, and the
 * published copy an unpublish removes. Writes nothing; `PublishService`
 * clears the caches it fills, through the key builders exported here.
 */
@Injectable()
export class PublicationReaderService {
  private readonly logger = new Logger(PublicationReaderService.name);

  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  /**
   * @throws {BadGatewayException} When Core returns an unexpected error
   * @throws {ServiceUnavailableException} When Core is unreachable or times out
   */
  async getPublishHistory(
    accessToken: string,
    bucket: string,
    entityType: CatalogEntityType,
    entityId: string,
  ): Promise<PublishHistoryEntryDto[]> {
    const sourceUrl = entityId;
    return withCachedDialRequest({
      cacheManager: this.cacheManager,
      cacheKey: historyCacheKey(bucket, entityType, entityId),
      ttlMs: 60 * 1000,
      context: `get publish history for ${entityType} "${entityId}"`,
      logger: this.logger,
      fetch: async () => {
        const { version: sourceVersion } = splitEntityNameAndVersion(sourceUrl);
        const publications = await this.listSourcePublications(
          accessToken,
          bucket,
          sourceUrl,
          `publish history for ${entityType} "${entityId}"`,
        );

        return publications
          .map((publication): PublishHistoryEntryDto => ({
            entityId,
            entityType,
            folderPath: stripPublicTargetFolder(publication.targetFolder ?? ''),
            /*
             * The version this publication put in the folder, read off its
             * target — the source's own suffix only records the version the
             * entity was created with (see `getVersionedTargetResourceName`).
             */
            version: getPublishedVersion(
              getPublicationSourceTargetUrl(publication, sourceUrl),
              sourceVersion,
            ),
            publishedAt: publication.createdAt
              ? new Date(publication.createdAt).toISOString()
              : '',
            publishedBy: readPublicationDisplayAuthor(publication, ''),
            publishCredentials: getPublicationSourceCredentials(
              publication,
              sourceUrl,
            ),
          }))
          .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
      },
    });
  }

  /**
   * Every publication in the caller's own bucket that Core did not reject, with
   * its `resources` resolved — `PENDING` ones included, unlike
   * `getPublishHistory`. Read once and cached per bucket for 60 s; publish and
   * unpublish clear it.
   *
   * @throws {BadGatewayException} When Core returns an unexpected error
   * @throws {ServiceUnavailableException} When Core is unreachable or times out
   */
  async getBucketPublications(
    accessToken: string,
    bucket: string,
  ): Promise<StatusPublication[]> {
    const context = 'version statuses publications';
    return withCachedDialRequest({
      cacheManager: this.cacheManager,
      cacheKey: bucketPublicationsCacheKey(bucket),
      ttlMs: BUCKET_PUBLICATIONS_TTL_MS,
      context,
      logger: this.logger,
      fetch: () =>
        this.listResolvedPublications(
          accessToken,
          bucket,
          context,
          isStatusDetailCandidate,
        ),
    });
  }

  /**
   * Every live publication of `sourceUrl` in the caller's bucket, with its
   * `resources` resolved.
   *
   * @throws {BadGatewayException} When Core returns an unexpected error
   */
  private async listSourcePublications(
    accessToken: string,
    bucket: string,
    sourceUrl: string,
    context: string,
  ) {
    /*
     * `url` is the caller's own-bucket list scope, not `sourceUrl` itself
     * (see `getPublicationsListScope`'s doc comment) — Core has no
     * per-resource filter, so every publication in this bucket is fetched
     * and narrowed to this entity by `resolvePublicationsForSource` below —
     * which has to re-read each candidate individually, because this list
     * response carries publication metadata only and no `resources` array.
     *
     * The scope comes from the session `bucket`, never from the entity id:
     * only some entity ids are full `{type}/{bucket}/{name}` resource paths.
     * A deployment id can be a bare name (`gemini-pro-vision`), which made
     * the extracted bucket `undefined` and the scope `publications/undefined/`;
     * a public resource (`applications/public/...`) yielded the admin-only
     * `publications/public/` scope instead. Both returned no history while
     * publishing kept working, which silently hid Unpublish.
     * `conversation-publish.service.ts` already scoped by session bucket.
     */
    return resolvePublicationsForSource(
      await this.listPublications(accessToken, bucket, context),
      sourceUrl,
      (url) => this.fetchPublication(accessToken, url),
      this.logger,
      context,
    );
  }

  /**
   * Every publication in the caller's bucket whose full record can be read,
   * `resources` included — whatever it publishes.
   *
   * @throws {BadGatewayException} When Core returns an unexpected error
   */
  async listResolvedPublications(
    accessToken: string,
    bucket: string,
    context: string,
    isCandidate?: (status: string | undefined) => boolean,
  ) {
    return resolvePublicationDetails(
      await this.listPublications(accessToken, bucket, context),
      (url) => this.fetchPublication(accessToken, url),
      this.logger,
      context,
      isCandidate,
    );
  }

  /**
   * The caller's own publication list — metadata only, no `resources`.
   *
   * @throws {BadGatewayException} When Core returns an unexpected error
   */
  private async listPublications(
    accessToken: string,
    bucket: string,
    context: string,
  ) {
    const result = await this.dialClient.client.getPublications({
      headers: getBearerAuthHeaders(accessToken),
      body: { url: getPublicationsListScope(bucket) },
    });
    if (result.error) {
      return mapDialHttpStatus(
        result.response.status,
        `get ${context}`,
        this.logger,
        result.error,
        extractDialErrorMessage(result.error),
      );
    }

    return toPublicationList<(typeof result.data)[number]>(
      result.data,
      this.logger,
      context,
    );
  }

  /**
   * The published copy of `sourceUrl` in `folderPath` that an unpublish must
   * remove: the newest live publication there, preferring one of `version`
   * when the folder holds several. `undefined` when none can be found.
   */
  async findPublishedTargetUrl(
    accessToken: string,
    bucket: string,
    sourceUrl: string,
    folderPath: string,
    version: string | undefined,
  ): Promise<string | undefined> {
    const context = `published target of "${sourceUrl}" in "${folderPath}"`;
    let publications: Awaited<ReturnType<typeof this.listSourcePublications>>;
    try {
      publications = await this.listSourcePublications(
        accessToken,
        bucket,
        sourceUrl,
        context,
      );
    } catch (err) {
      /* The lookup only refines the target; the unpublish itself must not fail on it. */
      this.logger.warn(
        `Could not read ${context}; deriving it instead`,
        redactStackForLog(err),
      );
      return undefined;
    }
    const targetUrls = publications
      .filter(
        (publication) =>
          stripPublicTargetFolder(publication.targetFolder ?? '') ===
          folderPath,
      )
      .sort(
        (a, b) =>
          new Date(b.createdAt ?? 0).getTime() -
          new Date(a.createdAt ?? 0).getTime(),
      )
      .map((publication) =>
        getPublicationSourceTargetUrl(publication, sourceUrl),
      )
      .filter((targetUrl): targetUrl is string => targetUrl != null);

    return (
      targetUrls.find(
        (targetUrl) => getPublishedVersion(targetUrl, undefined) === version,
      ) ?? targetUrls[0]
    );
  }

  /**
   * One publication's full record, including the `resources` array the list
   * call omits, or `null` when it cannot be read.
   *
   * Publish history is informational, so an unreadable publication is dropped
   * rather than propagated: one 403 among a bucket's publications must not take
   * down the publish panel for the whole entity.
   */
  private async fetchPublication(accessToken: string, url: string) {
    try {
      const result = await this.dialClient.client.getPublication({
        headers: getBearerAuthHeaders(accessToken),
        body: { url },
      });
      if (result.error) {
        this.logger.warn(
          `Skipping publication "${url}": DIAL Core returned ${result.response.status}`,
        );
        return null;
      }
      return result.data;
    } catch (err) {
      this.logger.warn(
        `Skipping unreadable publication "${url}"`,
        redactStackForLog(err),
      );
      return null;
    }
  }
}
