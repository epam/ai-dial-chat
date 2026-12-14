import type { components } from '@epam/ai-dial-typescript-sdk';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { handleDialSdkError } from '../../common/dial/dial-error.mapper';
import type { ResourceFoldersResponseDto } from '../../common/dto/resource-folder.dto';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import {
  DialResourceType,
  listDialResourceFolders,
} from '../../common/utils/dial-resource-transfer';
import {
  describeErrorForLog,
  redactStackForLog,
} from '../../common/utils/log-safe';
import { StringUtils } from '../../common/utils/string-utils';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import type { EnvironmentVariables } from '../../config/environment.config';
import { DialClientService } from '../../dial/dial-client.service';
import { encodeDialFilePath, toRelativePath } from '../dial-resource-path.util';
import type { FileMetadataResponseDto } from '../dto/file-metadata-response.dto';
import type { ListFilesResponseDto } from '../dto/list-files.dto';
import { RESERVED_ROOT_FOLDER_NAMES } from '../files.constants';
import type { DialFileItem } from '../normalize-file-item';
import { normalizeFileItem } from '../normalize-file-item';
import { resolveListingPermissions } from '../resolve-listing-permissions';

export interface ExpandedFile {
  bucket: string;
  path: string;
  name: string;
  size: number;
  archivePath: string;
}

const FULL_FILE_LIST_PAGE_LIMIT = 1000;

/**
 * Decodes a percent-encoded DIAL Core `url` into the plain path space every
 * other path in the files domain uses. Only `url` is encoded — `name` and
 * `parentPath` already come back decoded — so this must never be applied to a
 * path that is already plain.
 */
const decodeDialResourceUrl = (path: string): string =>
  path
    .split('/')
    .map((segment) => safeDecodeURIComponent(segment))
    .join('/');

const isReservedRootFolder = (item: DialFileItem): boolean => {
  const nodeType = (item.nodeType ?? '').toLowerCase();
  if (nodeType !== 'folder') return false;

  const parentPath = StringUtils.stripTrailingSlashes(item.parentPath ?? '');
  if (parentPath !== '') return false;

  return RESERVED_ROOT_FOLDER_NAMES.includes(item.name ?? '');
};

@Injectable()
export class FilesListingService {
  private readonly logger = new Logger(FilesListingService.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly configService: ConfigService<EnvironmentVariables>,
  ) {}

  private getTimeoutMs(): number {
    return this.configService.get<number>('FILE_TRANSFER_TIMEOUT_MS') ?? 30_000;
  }

  private async fetchFileMetadataPage(
    bucket: string,
    normalizedPath: string,
    query: {
      token?: string;
      limit?: number;
      recursive?: boolean;
      permissions?: boolean;
    },
    at: string,
  ): Promise<{
    items: DialFileItem[];
    nextToken?: string;
    permissions?: string[];
  }> {
    const { data, error, response } =
      await this.dialClient.client.getFileMetadata(
        bucket,
        encodeDialFilePath(normalizedPath),
        {
          headers: getBearerAuthHeaders(at),
          params: {
            query: {
              token: query.token,
              limit: query.limit,
              recursive: query.recursive ?? false,
              permissions: query.permissions ?? true,
            },
          },
          signal: AbortSignal.timeout(this.getTimeoutMs()),
        },
      );

    const responseStatus = response.status;
    if (error != null || (data == null && responseStatus >= 300)) {
      this.logger.warn(
        `DIAL Core listFiles returned error: status=${response.status}, bucket=${bucket}`,
      );
      return handleDialSdkError(
        error,
        'files.listFiles',
        this.logger,
        response,
      );
    }

    const dialData = (data ?? {}) as typeof data & {
      nextToken?: string;
      permissions?: string[];
      items?: DialFileItem[];
    };

    return {
      items: dialData.items ?? [],
      nextToken: dialData.nextToken,
      permissions: dialData.permissions,
    };
  }

  async listFiles(
    bucket: string,
    path: string | undefined,
    query: {
      token?: string;
      limit?: number;
      recursive?: boolean;
      permissions?: boolean;
    },
    at: string,
  ): Promise<ListFilesResponseDto> {
    const normalizedPath =
      path != null && path !== '' && !path.endsWith('/')
        ? `${path}/`
        : (path ?? '');

    try {
      const shouldAggregateAllPages =
        query.token == null && query.limit == null;
      const rawItems: DialFileItem[] = [];
      let token = query.token;
      let nextToken: string | undefined;
      let page = 0;
      let permissions: string[] | undefined;

      do {
        page += 1;
        const pageData = await this.fetchFileMetadataPage(
          bucket,
          normalizedPath,
          {
            ...query,
            token,
            limit: shouldAggregateAllPages
              ? FULL_FILE_LIST_PAGE_LIMIT
              : query.limit,
          },
          at,
        );

        rawItems.push(...pageData.items);
        permissions ??= pageData.permissions;
        nextToken = pageData.nextToken;
        token = nextToken;

        this.logger.debug(
          `listFiles DIAL page: bucket=${bucket}, path=${normalizedPath}, page=${page}, count=${pageData.items.length}, hasNextPage=${nextToken != null}`,
        );
      } while (shouldAggregateAllPages && token != null);
      const visibleItems = rawItems.filter(
        (item) => !isReservedRootFolder(item),
      );
      const items = visibleItems.map((item) => normalizeFileItem(item, bucket));
      const resolvedPermissions = resolveListingPermissions(
        visibleItems,
        normalizedPath,
      );

      return {
        bucket,
        path: normalizedPath,
        items,
        nextToken: shouldAggregateAllPages ? undefined : nextToken,
        permissions: permissions ?? resolvedPermissions,
      };
    } catch (err) {
      this.logger.warn(
        `listFiles failed for bucket=${bucket}: ${describeErrorForLog(err)}`,
      );
      return handleDialSdkError(err, 'files.listFiles', this.logger);
    }
  }

  /**
   * Lists the folders directly under `folderPath` (plain text, empty = root)
   * of the caller's files bucket, without files and without the reserved root
   * folders the file listing hides. Pages at {@link FULL_FILE_LIST_PAGE_LIMIT}
   * items, each page bounded by `FILE_TRANSFER_TIMEOUT_MS`. Not cached.
   */
  async listFileFolders(
    bucket: string,
    folderPath: string,
    at: string,
  ): Promise<ResourceFoldersResponseDto> {
    const folders = await listDialResourceFolders(
      this.dialClient.client,
      DialResourceType.Files,
      getBearerAuthHeaders(at),
      bucket,
      folderPath,
      this.logger,
      { limit: FULL_FILE_LIST_PAGE_LIMIT, timeoutMs: this.getTimeoutMs() },
    );
    return {
      folders:
        folderPath === ''
          ? folders.filter(
              (folder) => !RESERVED_ROOT_FOLDER_NAMES.includes(folder.name),
            )
          : folders,
    };
  }

  async listPublicFiles(
    query: {
      path?: string;
      token?: string;
      limit?: number;
      recursive?: boolean;
    },
    at: string,
  ): Promise<ListFilesResponseDto> {
    return this.listFiles(
      'public',
      query.path,
      { ...query, permissions: false },
      at,
    );
  }

  async listSharedFiles(
    query: { path?: string; token?: string; limit?: number },
    at: string,
  ): Promise<ListFilesResponseDto> {
    try {
      const { data, error, response } =
        await this.dialClient.client.getSharedResources({
          headers: getBearerAuthHeaders(at),
          body: { resourceTypes: ['FILE'], with: 'me', includeUserInfo: true },
          signal: AbortSignal.timeout(this.getTimeoutMs()),
        });

      if (error != null) {
        this.logger.warn(
          `DIAL Core getSharedResources returned error: status=${response.status}`,
        );
        return handleDialSdkError(
          error,
          'files.listSharedFiles',
          this.logger,
          response,
        );
      }

      const sharedData = (data ?? {}) as typeof data & {
        resources?: DialFileItem[];
      };
      const rawItems = sharedData.resources ?? [];

      const allItems = rawItems
        .filter((item) => !isReservedRootFolder(item))
        .map((item) => normalizeFileItem(item, item.bucket ?? ''))
        .filter((item) => {
          if (!query.path) return true;
          return item.path === query.path || item.path.startsWith(query.path);
        });

      const limit = query.limit;
      const items = limit != null ? allItems.slice(0, limit) : allItems;

      this.logger.debug(`listSharedFiles: count=${items.length}`);

      return { bucket: '', path: query.path ?? '', items };
    } catch (err) {
      this.logger.warn(`listSharedFiles failed: ${describeErrorForLog(err)}`);
      return handleDialSdkError(err, 'files.listSharedFiles', this.logger);
    }
  }

  async listSharedByMe(
    bucket: string,
    at: string,
  ): Promise<ListFilesResponseDto> {
    try {
      const { data, error, response } =
        await this.dialClient.client.getSharedResources({
          headers: getBearerAuthHeaders(at),
          body: {
            resourceTypes: ['FILE'],
            with: 'others',
            includeUserInfo: false,
          },
          signal: AbortSignal.timeout(this.getTimeoutMs()),
        });

      if (error != null) {
        this.logger.warn(
          `DIAL Core getSharedResources (others) returned error: status=${response.status}`,
        );
        return handleDialSdkError(
          error,
          'files.listSharedByMe',
          this.logger,
          response,
        );
      }

      const sharedData = (data ?? {}) as typeof data & {
        resources?: DialFileItem[];
      };
      const rawItems = sharedData.resources ?? [];

      const items = rawItems
        .filter((item) => (item.bucket ?? '') === bucket)
        .filter((item) => !isReservedRootFolder(item))
        .map((item) => normalizeFileItem(item, bucket));

      this.logger.debug(
        `listSharedByMe: bucket=${bucket}, count=${items.length}`,
      );

      return { bucket, path: '', items };
    } catch (err) {
      this.logger.warn(
        `listSharedByMe failed for bucket=${bucket}: ${describeErrorForLog(err)}`,
      );
      return handleDialSdkError(err, 'files.listSharedByMe', this.logger);
    }
  }

  async getFileMetadata(
    bucket: string,
    path: string,
    token: string,
  ): Promise<FileMetadataResponseDto> {
    try {
      this.logger.debug(
        `Getting file metadata from DIAL Core: bucket=${bucket}, path=${path}`,
      );

      const { data, error, response } =
        await this.dialClient.client.getFileMetadata(
          bucket,
          encodeDialFilePath(path),
          {
            headers: getBearerAuthHeaders(token),
            signal: AbortSignal.timeout(this.getTimeoutMs()),
          },
        );

      if (error != null || data == null) {
        this.logger.warn(
          `DIAL Core getFileMetadata returned error: status=${response.status}, bucket=${bucket}, path=${path}`,
        );
        return handleDialSdkError(
          error,
          'files.getFileMetadata',
          this.logger,
          response,
        );
      }

      this.logger.debug(
        `getFileMetadata succeeded: bucket=${bucket}, path=${path}`,
      );

      const fileData = data as components['schemas']['FileMetadata'];
      return {
        name: fileData.name ?? undefined,
        nodeType: fileData.nodeType,
        bucket: fileData.bucket,
        parentPath: fileData.parentPath ?? undefined,
        url: fileData.url,
        resourceType: fileData.resourceType,
        etag: fileData.etag,
        contentLength: fileData.contentLength,
        contentType: fileData.contentType,
        createdAt: fileData.createdAt,
        updatedAt: fileData.updatedAt,
        permissions: fileData.permissions,
        author: fileData.author,
      };
    } catch (err) {
      this.logger.error(
        `getFileMetadata failed for bucket=${bucket}, path=${path}: ${describeErrorForLog(err)}`,
        redactStackForLog(err),
      );
      return handleDialSdkError(err, 'files.getFileMetadata', this.logger);
    }
  }

  async expandFolderContents(
    bucket: string,
    folderPath: string,
    archiveRoot: string,
    at: string,
  ): Promise<ExpandedFile[]> {
    /*
     * DialFile.path is the full DIAL resource path: "files/{bucket}/reports/"
     * Both the metadata API and download SDK expect the relative path: "reports/"
     */
    const relFolderPath = toRelativePath(folderPath, bucket);

    const results: ExpandedFile[] = [];
    let token: string | undefined;
    let page = 0;

    this.logger.debug(
      `Archive folder expansion started: bucket=${bucket}, inputPath=${folderPath}, relativePath=${relFolderPath}, archiveRoot=${archiveRoot}`,
    );

    do {
      page += 1;
      const { data, error, response } =
        await this.dialClient.client.getFileMetadata(
          bucket,
          encodeDialFilePath(relFolderPath),
          {
            headers: getBearerAuthHeaders(at),
            params: {
              query: { recursive: true, limit: 1000, token },
            },
            signal: AbortSignal.timeout(this.getTimeoutMs()),
          },
        );

      const responseStatus = response.status;
      if (error != null || (data == null && responseStatus >= 300)) {
        this.logger.warn(
          `Archive folder metadata failed: bucket=${bucket}, path=${relFolderPath}, page=${page}, status=${response.status}`,
        );
        return handleDialSdkError(
          error,
          'files.expandFolderContents',
          this.logger,
          response as { status: number },
        );
      }

      const dialData = (data ?? {}) as typeof data & {
        nextToken?: string;
        items?: Array<{
          name?: string;
          url?: string;
          nodeType?: string;
          contentLength?: number;
        }>;
      };
      token = dialData.nextToken;
      this.logger.debug(
        `Archive folder metadata received: bucket=${bucket}, path=${relFolderPath}, page=${page}, itemCount=${dialData.items?.length ?? 0}, hasNextPage=${token != null}`,
      );

      for (const item of dialData.items ?? []) {
        const rawNodeType = (item.nodeType ?? '').toLowerCase();
        if (rawNodeType === 'folder') {
          this.logger.debug(
            `Archive folder item skipped: reason=folder-node, bucket=${bucket}, path=${item.url ?? item.name ?? ''}`,
          );
          continue;
        }

        /*
         * item.url may be a full resource path or already relative — normalise
         * to relative, then decode it: `url` is the one percent-encoded field
         * DIAL Core returns, while `name` and the paths this service is called
         * with are plain.
         */
        const rawUrl = item.url;
        const relItemPath =
          rawUrl != null
            ? decodeDialResourceUrl(toRelativePath(rawUrl, bucket))
            : toRelativePath(item.name ?? '', bucket);

        const relative = this.getRelativeChildPath(
          relItemPath,
          relFolderPath,
          item.name ?? relItemPath,
        );

        const archivePath = this.buildArchivePath(archiveRoot, relative);
        if (archivePath == null) {
          this.logger.warn(
            `Archive folder item skipped: reason=invalid-archive-path, bucket=${bucket}, sourcePath=${rawUrl}, relativePath=${relative}`,
          );
          continue;
        }

        results.push({
          bucket,
          path: relItemPath,
          name: item.name ?? '',
          size: item.contentLength ?? 0,
          archivePath,
        });
        this.logger.debug(
          `Archive folder item expanded: bucket=${bucket}, downloadPath=${relItemPath}, archivePath=${archivePath}, size=${item.contentLength ?? 0}`,
        );
      }
    } while (token != null);

    this.logger.debug(
      `Archive folder expansion completed: bucket=${bucket}, path=${relFolderPath}, fileCount=${results.length}`,
    );
    return results;
  }

  buildArchivePath(root: string, relative: string): string | null {
    if (
      !relative ||
      relative.includes('..') ||
      relative.startsWith('/') ||
      relative.includes('\\')
    ) {
      return null;
    }
    const joined = root ? `${root}/${relative}` : relative;
    return joined;
  }

  private getRelativeChildPath(
    childPath: string,
    folderPath: string,
    fallback: string,
  ): string {
    const folderPrefix = folderPath.endsWith('/')
      ? folderPath
      : `${folderPath}/`;
    /*
     * Both sides are plain paths — `childPath` was decoded from the DIAL Core
     * url by the caller — so a direct prefix comparison is exact. Decoding
     * either side again here would make `a%20b` and `a b` compare equal.
     */
    if (childPath.startsWith(folderPrefix)) {
      return childPath.slice(folderPrefix.length);
    }

    return fallback;
  }
}
