import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { BadGatewayException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApplicationResourceService } from '../../applications/application-resource.service';
import { AdminRoleService } from '../../auth/admin-role.service';
import { DeploymentsService } from '../../deployments/deployments.service';
import { DialClientService } from '../../dial/dial-client.service';
import { FilesListingService } from '../../files/listing/files-listing.service';
import { ModelsService } from '../../models/models.service';
import { ToolsetsListingService } from '../../toolsets/listing/toolsets-listing.service';
import { ApplicationPublishPreparationService } from '../application-publish-preparation.service';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import { PublicationReaderService } from '../publication-reader.service';
import { PublishService } from '../publish.service';
import { UnpublishApprovalService } from '../unpublish-approval.service';
import { VersionStatusesService } from '../version-statuses.service';

/* The caller's session bucket, passed through to every publish call. */
const TEST_BUCKET = 'bucket-123';

const okResponse = (data: unknown) =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;

const errResponse = (status: number) =>
  ({ error: {}, response: { ok: false, status } as Response }) as never;

const makeCacheManager = () => ({
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
});

const makeService = () => {
  const dialClient = {
    client: { getPublication: vi.fn(), getPublications: vi.fn() },
  } as unknown as DialClientService;
  const cacheManager = makeCacheManager();
  const service = new PublicationReaderService(
    dialClient,
    cacheManager as never,
  );
  return { service, dialClient, cacheManager };
};

describe('PublicationReaderService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('getPublishHistory', () => {
    /*
     * The regression the detail lookup exists for: Core's list call returns
     * publication metadata only — no `resources` — so filtering the list
     * response matched nothing. A live Core returned 60 publications and
     * history still came back empty, hiding Unpublish on a published entity.
     */
    it('re-reads each APPROVED publication, because the list omits resources', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            url: 'publications/bucket-123/mine',
            status: 'APPROVED',
            targetFolder: 'public/Organization/Data Science/',
          },
          {
            url: 'publications/bucket-123/someone-else',
            status: 'APPROVED',
            targetFolder: 'public/Organization/Other/',
          },
          {
            url: 'publications/bucket-123/awaiting-approval',
            status: 'PENDING',
            targetFolder: 'public/Organization/Pending/',
          },
        ]),
      );
      vi.spyOn(dialClient.client, 'getPublication').mockImplementation((async ({
        body,
      }: {
        body: { url: string };
      }) =>
        okResponse({
          url: body.url,
          status: 'APPROVED',
          targetFolder:
            body.url === 'publications/bucket-123/mine'
              ? 'public/Organization/Data Science/'
              : 'public/Organization/Other/',
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
          resources: [
            {
              sourceUrl:
                body.url === 'publications/bucket-123/mine'
                  ? 'toolsets/bucket-123/tool-abc123__1.2.0'
                  : 'toolsets/bucket-123/some-other-entity__0.9.0',
            },
          ],
        })) as never);

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      /* The PENDING publication is not a published copy, so it is never read. */
      expect(dialClient.client.getPublication).toHaveBeenCalledTimes(2);
      expect(dialClient.client.getPublication).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: { url: 'publications/bucket-123/mine' },
      });
      expect(result).toEqual([
        {
          entityId: 'toolsets/bucket-123/tool-abc123__1.2.0',
          entityType: CatalogEntityType.Toolset,
          folderPath: 'Organization/Data Science',
          version: '1.2.0',
          publishedAt: new Date(1_700_000_000_000).toISOString(),
          publishedBy: 'user@example.com',
          publishCredentials: false,
        },
      ]);
    });

    it('scopes the Core request by the caller own-bucket publications list (not entityId), maps matching publications, and recovers the version from entityId (not Publication.name)', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            name: 'New request by Test User',
            targetFolder: 'public/Organization/Data Science/',
            createdAt: 1_700_000_000_000,
            author: 'user@example.com',
            resources: [
              {
                sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0',
                targetUrl:
                  'toolsets/public/Organization/Data Science/tool-abc123__1.2.0',
              },
            ],
          },
          {
            name: 'New request by Someone Else',
            targetFolder: 'public/Organization/Other/',
            resources: [
              { sourceUrl: 'toolsets/bucket-123/some-other-entity__0.9.0' },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      expect(dialClient.client.getPublications).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: { url: 'publications/bucket-123/' },
      });
      expect(result).toEqual([
        {
          entityId: 'toolsets/bucket-123/tool-abc123__1.2.0',
          entityType: CatalogEntityType.Toolset,
          folderPath: 'Organization/Data Science',
          version: '1.2.0',
          publishedAt: new Date(1_700_000_000_000).toISOString(),
          publishedBy: 'user@example.com',
          publishCredentials: false,
        },
      ]);
    });

    it('reports the version a publication put in the folder, read off its targetUrl', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            targetFolder: 'public/Team/',
            createdAt: 1_700_000_000_000,
            resources: [
              {
                sourceUrl: 'toolsets/bucket-123/my-tool__1.0.0',
                targetUrl: 'toolsets/public/Team/my-tool__1.0.1',
              },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/my-tool__1.0.0',
      );

      expect(result).toEqual([
        expect.objectContaining({ folderPath: 'Team', version: '1.0.1' }),
      ]);
    });

    /*
     * History is the surface a re-publish is judged from, so it must name the
     * author the publisher chose, not the account Core recorded ([#8727](https://github.com/epam/ai-dial-chat/issues/8727)).
     */
    it('reports each publication submitted display author', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            targetFolder: 'public/Organization/Data Science/',
            createdAt: 1_700_000_000_000,
            author: 'user@example.com',
            displayAuthor: 'DIAL Team',
            resources: [
              { sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0' },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      expect(result[0].publishedBy).toBe('DIAL Team');
    });

    it('returns an empty version when entityId has no {name}__{version} suffix', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            targetFolder: 'public/Organization/Data Science/',
            resources: [
              {
                sourceUrl: 'toolsets/bucket-123/legacy-entity-without-version',
              },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/legacy-entity-without-version',
      );

      expect(result[0].version).toBe('');
    });

    it('maps a bare "public/" targetFolder back to an empty folderPath (public root)', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            targetFolder: 'public/',
            resources: [
              { sourceUrl: 'toolsets/bucket-123/tool-abc123__1.0.0' },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.0.0',
      );

      expect(result[0].folderPath).toBe('');
    });

    it('decodes percent-encoded segments in targetFolder back to plain text', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            targetFolder: 'public/test%2014.04/',
            resources: [
              { sourceUrl: 'toolsets/bucket-123/tool-abc123__1.0.0' },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.0.0',
      );

      expect(result[0].folderPath).toBe('test 14.04');
    });

    /*
     * The flag rides on the resource, so it is read back off the same resource
     * the narrowing already matched by `sourceUrl` — see
     * `getPublicationSourceCredentials`.
     */
    it('reports publishCredentials: true for a publication made with shared credentials', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            status: 'APPROVED',
            targetFolder: 'public/Organization/Data Science/',
            createdAt: 1_700_000_000_000,
            author: 'user@example.com',
            resources: [
              {
                action: 'ADD',
                sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0',
                publishCredentials: true,
              },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      expect(result).toHaveLength(1);
      expect(result[0].publishCredentials).toBe(true);
    });

    it('reports publishCredentials: false when the resource carries the flag as false', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            status: 'APPROVED',
            targetFolder: 'public/Organization/Data Science/',
            createdAt: 1_700_000_000_000,
            author: 'user@example.com',
            resources: [
              {
                action: 'ADD',
                sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0',
                publishCredentials: false,
              },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      expect(result[0].publishCredentials).toBe(false);
    });

    /* A publication predating the field reports false, never an absent key. */
    it('reports publishCredentials: false when the resource has no such property', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            status: 'APPROVED',
            targetFolder: 'public/Organization/Data Science/',
            createdAt: 1_700_000_000_000,
            author: 'user@example.com',
            resources: [
              { sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0' },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      expect(result[0]).toHaveProperty('publishCredentials', false);
    });

    /*
     * Regression guard for the narrowing the new field rides along with: an
     * approved DELETE still cancels the ADD it removed, ordering is still
     * newest-first, and only the extra field was added to each entry.
     */
    it('leaves narrowing, ordering, and DELETE cancellation unchanged', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            status: 'APPROVED',
            targetFolder: 'public/Organization/Removed/',
            createdAt: 1_700_000_000_000,
            author: 'user@example.com',
            resources: [
              {
                action: 'ADD',
                sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0',
                publishCredentials: true,
              },
            ],
          },
          {
            status: 'APPROVED',
            targetFolder: 'public/Organization/Removed/',
            createdAt: 1_700_000_100_000,
            author: 'user@example.com',
            resources: [
              {
                action: 'DELETE',
                sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0',
              },
            ],
          },
          {
            status: 'APPROVED',
            targetFolder: 'public/Organization/Older/',
            createdAt: 1_600_000_000_000,
            author: 'user@example.com',
            resources: [
              { sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0' },
            ],
          },
          {
            status: 'APPROVED',
            targetFolder: 'public/Organization/Newer/',
            createdAt: 1_800_000_000_000,
            author: 'user@example.com',
            resources: [
              {
                action: 'ADD',
                sourceUrl: 'toolsets/bucket-123/tool-abc123__1.2.0',
                publishCredentials: true,
              },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      /* The removed folder is gone; the rest are newest-first, as before. */
      expect(result.map((entry) => entry.folderPath)).toEqual([
        'Organization/Newer',
        'Organization/Older',
      ]);
      expect(result.map((entry) => entry.publishCredentials)).toEqual([
        true,
        false,
      ]);
    });

    it('returns an empty array when no publications match', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      expect(result).toEqual([]);
    });

    it('returns the cached value without calling Core again', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue([{ entityId: 'cached' }]);

      const result = await service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc123__1.2.0',
      );

      expect(result).toEqual([{ entityId: 'cached' }]);
      expect(dialClient.client.getPublications).not.toHaveBeenCalled();
    });

    it('maps an unexpected Core error to BadGatewayException', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        errResponse(500),
      );

      await expect(
        service.getPublishHistory(
          'token-abc',
          TEST_BUCKET,
          CatalogEntityType.Toolset,
          'toolsets/bucket-123/tool-abc123__1.2.0',
        ),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });

    /*
     * The history is built from the caller's own publications, so a cached
     * answer must never reach a caller in another bucket: it would expose the
     * first caller's folders, authors and credentials, or hide the owner's
     * history behind someone else's empty list.
     */
    it("never returns one bucket's cached history to a caller in another bucket", async () => {
      const { service, dialClient, cacheManager } = makeService();
      const store = new Map<string, unknown>();
      cacheManager.get.mockImplementation(async (key: string) =>
        store.get(key),
      );
      cacheManager.set.mockImplementation(async (key: string, value) => {
        store.set(key, value);
      });
      const entityId = 'toolsets/bucket-a/tool-abc123__1.2.0';
      vi.spyOn(dialClient.client, 'getPublications')
        .mockResolvedValueOnce(
          okResponse([
            {
              status: 'APPROVED',
              targetFolder: 'public/Organization/Data Science/',
              createdAt: 1_700_000_000_000,
              author: 'owner@example.com',
              resources: [
                {
                  action: 'ADD',
                  sourceUrl: entityId,
                  publishCredentials: true,
                },
              ],
            },
          ]),
        )
        .mockResolvedValueOnce(okResponse([]));

      const ownerHistory = await service.getPublishHistory(
        'token-a',
        'bucket-a',
        CatalogEntityType.Toolset,
        entityId,
      );
      const otherHistory = await service.getPublishHistory(
        'token-b',
        'bucket-b',
        CatalogEntityType.Toolset,
        entityId,
      );

      expect(ownerHistory).toHaveLength(1);
      expect(ownerHistory[0]).toMatchObject({
        publishedBy: 'owner@example.com',
        publishCredentials: true,
      });
      expect(otherHistory).toEqual([]);
      expect(dialClient.client.getPublications).toHaveBeenLastCalledWith({
        headers: { Authorization: 'Bearer token-b' },
        body: { url: 'publications/bucket-b/' },
      });
      /* The owner still reads its own history from the cache afterwards. */
      await expect(
        service.getPublishHistory(
          'token-a',
          'bucket-a',
          CatalogEntityType.Toolset,
          entityId,
        ),
      ).resolves.toEqual(ownerHistory);
      expect(dialClient.client.getPublications).toHaveBeenCalledTimes(2);
    });
  });

  describe('getBucketPublications', () => {
    const pending = {
      url: 'publications/bucket-123/pending',
      status: 'PENDING',
      targetFolder: 'public/Organization/',
    };
    const approved = {
      url: 'publications/bucket-123/approved',
      status: 'APPROVED',
      targetFolder: 'public/Organization/',
    };
    const rejected = {
      url: 'publications/bucket-123/rejected',
      status: 'REJECTED',
      targetFolder: 'public/Organization/',
    };

    const mockCore = (dialClient: DialClientService) => {
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([pending, approved, rejected]),
      );
      vi.spyOn(dialClient.client, 'getPublication').mockImplementation((async ({
        body,
      }: {
        body: { url: string };
      }) =>
        okResponse({
          url: body.url,
          status: body.url.endsWith('pending') ? 'PENDING' : 'APPROVED',
          targetFolder: 'public/Organization/',
          resources: [
            {
              action: 'ADD',
              sourceUrl: 'applications/bucket-123/Review__1.0.0',
            },
          ],
        })) as never);
    };

    it('reads the publication list once and expands the PENDING and APPROVED ones, never a REJECTED one', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      mockCore(dialClient);

      const publications = await service.getBucketPublications(
        'token-abc',
        TEST_BUCKET,
      );

      expect(dialClient.client.getPublications).toHaveBeenCalledOnce();
      expect(dialClient.client.getPublication).toHaveBeenCalledTimes(2);
      expect(publications.map((publication) => publication.url)).toEqual([
        pending.url,
        approved.url,
      ]);
    });

    it('caches the resolved publications per bucket for 60 seconds', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      mockCore(dialClient);

      await service.getBucketPublications('token-abc', TEST_BUCKET);

      expect(cacheManager.set).toHaveBeenCalledWith(
        `publish:bucket-publications:${TEST_BUCKET}`,
        expect.any(Array),
        60_000,
      );
    });

    it('serves the cached publications without calling Core', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue([approved]);
      vi.spyOn(dialClient.client, 'getPublications');

      const publications = await service.getBucketPublications(
        'token-abc',
        TEST_BUCKET,
      );

      expect(publications).toEqual([approved]);
      expect(dialClient.client.getPublications).not.toHaveBeenCalled();
    });

    it('keeps another bucket in its own cache entry', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      mockCore(dialClient);

      await service.getBucketPublications('token-abc', 'other-bucket');

      expect(cacheManager.get).toHaveBeenCalledWith(
        'publish:bucket-publications:other-bucket',
      );
    });

    it('maps a Core error for the list to BadGatewayException', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        errResponse(500),
      );

      await expect(
        service.getBucketPublications('token-abc', TEST_BUCKET),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });
  });
});

/*
 * No spec compiles `PublishModule`, and the fixtures above cast their mocks
 * `as never`, so this resolves the real providers through Nest DI: a missing
 * `@Inject(CACHE_MANAGER)` or an unregistered reader fails here.
 */
describe('PublishModule reader wiring', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('serves publish history and version statuses from one reader', async () => {
    const APP_ID = 'applications/bucket-123/Review__1.0.0';
    const dialClient = {
      client: {
        getPublications: vi.fn().mockResolvedValue(
          okResponse([
            {
              url: 'publications/bucket-123/approved',
              status: 'APPROVED',
              targetFolder: 'public/Organization/',
            },
          ]),
        ),
        getPublication: vi.fn().mockResolvedValue(
          okResponse({
            url: 'publications/bucket-123/approved',
            status: 'APPROVED',
            targetFolder: 'public/Organization/',
            createdAt: 1000,
            resources: [{ action: 'ADD', sourceUrl: APP_ID }],
          }),
        ),
      },
    };
    const historyRead = vi.spyOn(
      PublicationReaderService.prototype,
      'getPublishHistory',
    );
    const bucketRead = vi.spyOn(
      PublicationReaderService.prototype,
      'getBucketPublications',
    );
    const moduleRef = await Test.createTestingModule({
      providers: [
        PublishService,
        PublicationReaderService,
        VersionStatusesService,
        { provide: DialClientService, useValue: dialClient },
        { provide: CACHE_MANAGER, useValue: makeCacheManager() },
        { provide: AdminRoleService, useValue: { isAdmin: vi.fn() } },
        { provide: ApplicationPublishPreparationService, useValue: {} },
        { provide: FilesListingService, useValue: {} },
        {
          provide: DeploymentsService,
          useValue: {
            listDeployments: vi.fn().mockResolvedValue({
              deployments: [
                { id: APP_ID, type: 'application', displayVersion: '1.0.0' },
              ],
            }),
          },
        },
        { provide: ToolsetsListingService, useValue: {} },
        { provide: UnpublishApprovalService, useValue: {} },
        { provide: ApplicationResourceService, useValue: {} },
        { provide: ModelsService, useValue: {} },
      ],
    }).compile();

    const history = await moduleRef
      .get(PublishService)
      .getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Application,
        APP_ID,
      );
    const statuses = await moduleRef
      .get(VersionStatusesService)
      .getVersionStatuses(
        'user-1',
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Application,
        APP_ID,
      );

    expect(history.map((entry) => entry.folderPath)).toEqual(['Organization']);
    expect(statuses.map((entry) => entry.publishedFolders)).toEqual([
      ['Organization'],
    ]);
    expect(dialClient.client.getPublications).toHaveBeenCalledTimes(2);
    /* Both reads ran on the one reader instance the module resolves. */
    const reader = moduleRef.get(PublicationReaderService);
    expect(historyRead.mock.contexts).toHaveLength(1);
    expect(historyRead.mock.contexts[0]).toBe(reader);
    expect(bucketRead.mock.contexts).toHaveLength(1);
    expect(bucketRead.mock.contexts[0]).toBe(reader);
  });
});
