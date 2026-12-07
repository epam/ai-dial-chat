import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminRoleService } from '../../auth/admin-role.service';
import type { SessionUser } from '../../auth/session/session.types';
import type { DialClientService } from '../../dial/dial-client.service';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import { UnpublishOutcome } from '../dto/unpublish-outcome.enum';
import { PublicationReaderService } from '../publication-reader.service';
import type { UnpublishRequest } from '../publish-request';
import { PublishService } from '../publish.service';
import {
  errResponse,
  makeCacheManager,
  okResponse,
} from './unpublish.fixtures';

/* The caller's session bucket, passed through to every publish call. */
const TEST_BUCKET = 'bucket-123';
const TOOLSET_ID = 'toolsets/bucket-123/tool-abc123__1.2.0';
const TEST_USER = {
  sub: 'user-123',
  providerId: 'keycloak',
  at: 'token-abc',
  bucket: TEST_BUCKET,
  claims: { name: 'Test User' },
} as SessionUser;

/* An unpublish of the test toolset by the test caller. */
const buildUnpublishRequest = (
  overrides: Partial<UnpublishRequest> = {},
): UnpublishRequest => ({
  user: TEST_USER,
  entityType: CatalogEntityType.Toolset,
  entityId: TOOLSET_ID,
  folderPath: 'Organization/Data Science',
  author: 'Test User',
  ...overrides,
});

/*
 * `openapi-fetch` short-circuits on an empty response body and returns
 * `{ error: undefined }` without reading it, even for a non-2xx status — see
 * the matching guard comment in `publish.service.ts`.
 */
const emptyBodyErrResponse = (status: number) =>
  ({ response: { ok: false, status } as Response }) as never;

const makeService = () => {
  const dialClient = {
    client: { createPublication: vi.fn(), getPublications: vi.fn() },
  } as unknown as DialClientService;
  const cacheManager = makeCacheManager();
  const adminRoleService = { isAdmin: vi.fn().mockReturnValue(false) };
  const filesListingService = { expandFolderContents: vi.fn() };
  const unpublishApproval = {
    canApprove: vi.fn().mockResolvedValue(false),
    completeUnpublication: vi
      .fn()
      .mockResolvedValue(UnpublishOutcome.Requested),
  };
  const applicationResources = {
    invalidateAfterWrite: vi.fn().mockResolvedValue(undefined),
  };
  const toolsetsListing = {
    invalidateListCache: vi.fn().mockResolvedValue(undefined),
  };
  const deploymentsService = {
    invalidateListCache: vi.fn().mockResolvedValue(undefined),
  };
  const modelsService = {
    invalidateListCache: vi.fn().mockResolvedValue(undefined),
  };
  const service = new PublishService(
    dialClient,
    cacheManager as never,
    adminRoleService as unknown as AdminRoleService,
    {} as never,
    filesListingService as never,
    new PublicationReaderService(dialClient, cacheManager as never),
    unpublishApproval as never,
    applicationResources as never,
    toolsetsListing as never,
    deploymentsService as never,
    modelsService as never,
  );
  return {
    unpublishApproval,
    applicationResources,
    toolsetsListing,
    deploymentsService,
    modelsService,
    service,
    dialClient,
    cacheManager,
    adminRoleService,
    filesListingService,
  };
};

const createPublicationBody = (dialClient: DialClientService, call = 0) =>
  vi.mocked(dialClient.client.createPublication).mock.calls[call][0]
    .body as Record<string, unknown>;

describe('PublishService.unpublish', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('removes the copy actually published in the folder when it carries an older version than the entity now does', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([
        {
          targetFolder: 'public/Team/',
          createdAt: 1_700_000_000_000,
          resources: [
            {
              action: 'ADD',
              sourceUrl: 'toolsets/bucket-123/my-tool__1.0.0',
              targetUrl: 'toolsets/public/Team/my-tool__1.0.0',
            },
          ],
        },
      ]),
    );
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await service.unpublish(
      buildUnpublishRequest({
        entityId: 'toolsets/bucket-123/my-tool__1.0.0',
        folderPath: 'Team',
        version: '1.0.1',
      }),
    );

    expect(createPublicationBody(dialClient).resources).toEqual([
      {
        action: 'DELETE',
        sourceUrl: 'toolsets/bucket-123/my-tool__1.0.0',
        targetUrl: 'toolsets/public/Team/my-tool__1.0.0',
      },
    ]);
  });

  it('prefers the copy of the requested version when the folder holds several', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([
        {
          targetFolder: 'public/Team/',
          createdAt: 1_700_000_000_000,
          resources: [
            {
              sourceUrl: 'toolsets/bucket-123/my-tool__1.0.0',
              targetUrl: 'toolsets/public/Team/my-tool__1.0.0',
            },
          ],
        },
        {
          targetFolder: 'public/Team/',
          createdAt: 1_800_000_000_000,
          resources: [
            {
              sourceUrl: 'toolsets/bucket-123/my-tool__1.0.0',
              targetUrl: 'toolsets/public/Team/my-tool__1.0.1',
            },
          ],
        },
      ]),
    );
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_800_000_000_000 }),
    );

    await service.unpublish(
      buildUnpublishRequest({
        entityId: 'toolsets/bucket-123/my-tool__1.0.0',
        folderPath: 'Team',
        version: '1.0.0',
      }),
    );

    expect(createPublicationBody(dialClient).resources).toEqual([
      expect.objectContaining({
        targetUrl: 'toolsets/public/Team/my-tool__1.0.0',
      }),
    ]);
  });

  it('calls createPublication with a single DELETE resource and returns UnpublishResultDto', async () => {
    const { service, dialClient, cacheManager } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({
        createdAt: 1_700_000_000_000,
        author: 'user@example.com',
      }),
    );

    const result = await service.unpublish(
      buildUnpublishRequest({ version: '1.2.0' }),
    );

    expect(dialClient.client.createPublication).toHaveBeenCalledWith({
      headers: { Authorization: 'Bearer token-abc' },
      body: {
        name: 'tool-abc123 1.2.0',
        targetFolder: 'public/Organization/Data%20Science/',
        resources: [
          {
            action: 'DELETE',
            sourceUrl: TOOLSET_ID,
            targetUrl:
              'toolsets/public/Organization/Data%20Science/tool-abc123__1.2.0',
          },
        ],
        displayAuthor: 'Test User',
      },
    });
    expect(result).toEqual({
      entityId: TOOLSET_ID,
      entityType: CatalogEntityType.Toolset,
      folderPath: 'Organization/Data Science',
      version: '1.2.0',
      requestedAt: new Date(1_700_000_000_000).toISOString(),
      requestedBy: 'user@example.com',
      outcome: UnpublishOutcome.Requested,
    });
    expect(cacheManager.del).toHaveBeenCalledWith(
      `publish-history:${TEST_BUCKET}:toolset:${TOOLSET_ID}`,
    );
    expect(cacheManager.del).toHaveBeenCalledWith(
      `publish:bucket-publications:${TEST_BUCKET}`,
    );
  });

  it('falls back to the caller-supplied author and the current time when Core returns no parseable publication body', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse(undefined),
    );

    const result = await service.unpublish(
      buildUnpublishRequest({ version: '1.2.0' }),
    );

    expect(result.requestedBy).toBe('Test User');
    expect(new Date(result.requestedAt).toString()).not.toBe('Invalid Date');
  });

  /* Same round trip as publish ([#8727](https://github.com/epam/ai-dial-chat/issues/8727)), on the removal request. */
  it('reports the submitted display author, not the account Core recorded', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({
        createdAt: 1_700_000_000_000,
        author: 'user@example.com',
        displayAuthor: 'DIAL Team',
      }),
    );

    const result = await service.unpublish(
      buildUnpublishRequest({ version: '1.2.0', author: 'DIAL Team' }),
    );

    expect(result.requestedBy).toBe('DIAL Team');
  });

  /*
   * The whole point of `getPublishedTargetUrl`: a DELETE resource whose
   * `targetUrl` does not match the published copy removes nothing, and Core
   * can accept it (and an admin approve it) while nothing observable changes.
   */
  it('derives a targetUrl character-for-character identical to the one publish sent', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await service.publish({
      accessToken: 'token-abc',
      bucket: TEST_BUCKET,
      userSub: TEST_BUCKET,
      entityType: CatalogEntityType.Toolset,
      entityId: TOOLSET_ID,
      folderPath: 'test 14.04/Ünïcode',
      author: 'Test User',
    });
    await service.unpublish(
      buildUnpublishRequest({ folderPath: 'test 14.04/Ünïcode' }),
    );

    const publishBody = createPublicationBody(dialClient, 0);
    const unpublishBody = createPublicationBody(dialClient, 1);
    const publishResources = publishBody.resources as { targetUrl: string }[];
    const unpublishResources = unpublishBody.resources as {
      targetUrl: string;
    }[];

    expect(unpublishResources[0].targetUrl).toBe(publishResources[0].targetUrl);
    expect(unpublishBody.targetFolder).toBe(publishBody.targetFolder);
  });

  it('targets the public root when folderPath is empty', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await service.unpublish(
      buildUnpublishRequest({ folderPath: '', version: '1.2.0' }),
    );

    const body = createPublicationBody(dialClient);
    expect(body.targetFolder).toBe('public/');
    expect((body.resources as { targetUrl: string }[])[0].targetUrl).toBe(
      'toolsets/public/tool-abc123__1.2.0',
    );
  });

  it('never forwards a rules array, since a removal request grants nobody anything', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await service.unpublish(buildUnpublishRequest({ version: '1.2.0' }));

    expect(createPublicationBody(dialClient)).not.toHaveProperty('rules');
  });

  it('recovers an omitted version from the entity id', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    const result = await service.unpublish(buildUnpublishRequest());

    expect(result.version).toBe('1.2.0');
    expect(createPublicationBody(dialClient).name).toBe('tool-abc123 1.2.0');
  });

  it('builds a versionless prompt title with no trailing space and uses the full entityId unmodified', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    const result = await service.unpublish(
      buildUnpublishRequest({
        entityType: CatalogEntityType.Prompt,
        entityId: 'prompts/bucket-123/Work/AI/summarize',
        folderPath: 'Organization/Prompts',
      }),
    );

    const body = createPublicationBody(dialClient);
    const resources = body.resources as {
      sourceUrl: string;
      targetUrl: string;
    }[];

    expect(body.name).toBe('summarize');
    expect(resources[0].sourceUrl).toBe('prompts/bucket-123/Work/AI/summarize');
    expect(resources[0].targetUrl).toBe(
      'prompts/public/Organization/Prompts/summarize',
    );
    expect(result.version).toBe('');
  });

  /*
   * `mapDialHttpStatus` funnels every unlisted status — 502 and 503 included —
   * into `BadGatewayException`; `ServiceUnavailableException` is reserved for
   * the unreachable/timeout path asserted separately below. Unpublish maps
   * exactly as publish does, which is the point of reusing the helper.
   */
  it.each([
    [403, ForbiddenException],
    [404, NotFoundException],
    [502, BadGatewayException],
    [503, BadGatewayException],
  ])('maps a Core %i to the matching exception', async (status, expected) => {
    const { service, dialClient, cacheManager } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      errResponse(status),
    );

    await expect(
      service.unpublish(buildUnpublishRequest({ version: '1.2.0' })),
    ).rejects.toBeInstanceOf(expected);
    expect(cacheManager.del).not.toHaveBeenCalled();
  });

  it('maps a Core 500 with an empty response body to BadGatewayException instead of reporting success', async () => {
    const { service, dialClient, cacheManager } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      emptyBodyErrResponse(500),
    );

    await expect(
      service.unpublish(buildUnpublishRequest({ version: '1.2.0' })),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(cacheManager.del).not.toHaveBeenCalled();
  });

  it('surfaces a thrown SDK error as BadGatewayException and leaves the cache intact', async () => {
    const { service, dialClient, cacheManager } = makeService();
    vi.spyOn(dialClient.client, 'createPublication').mockRejectedValue(
      new Error('socket hang up'),
    );

    await expect(
      service.unpublish(buildUnpublishRequest({ version: '1.2.0' })),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(cacheManager.del).not.toHaveBeenCalled();
  });
});

describe('PublishService.unpublish — who may ask', () => {
  const COPY_ID = 'toolsets/public/Team/my-tool__1.0.0';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('refuses a caller who is neither an administrator nor the publisher, before reaching DIAL Core', async () => {
    const { service, dialClient, cacheManager } = makeService();
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    const createPublication = vi.spyOn(dialClient.client, 'createPublication');

    await expect(
      service.unpublish(
        buildUnpublishRequest({
          entityId: COPY_ID,
          folderPath: 'Team',
          version: '1.0.0',
        }),
      ),
    ).rejects.toThrow(
      new ForbiddenException('You can only unpublish resources you published'),
    );
    expect(createPublication).not.toHaveBeenCalled();
    expect(cacheManager.del).not.toHaveBeenCalled();
  });

  it('lets an approver of the copy’s folder unpublish a direct-written copy and reports it removed', async () => {
    const t = makeService();
    t.unpublishApproval.canApprove.mockResolvedValue(true);
    t.unpublishApproval.completeUnpublication.mockResolvedValue(
      UnpublishOutcome.Removed,
    );
    /* A direct write recorded no publication, so the caller's list holds nothing for the copy. */
    vi.spyOn(t.dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    const createPublication = vi
      .spyOn(t.dialClient.client, 'createPublication')
      .mockResolvedValue(
        okResponse({
          url: 'publications/public/Team/p1',
          createdAt: 1_800_000_000_000,
        }),
      );

    const result = await t.service.unpublish(
      buildUnpublishRequest({
        entityId: COPY_ID,
        folderPath: 'Team',
        version: '1.0.0',
      }),
    );

    expect(t.unpublishApproval.canApprove).toHaveBeenCalledWith(
      TEST_USER,
      'Team',
    );
    expect(createPublication).toHaveBeenCalledOnce();
    expect(createPublicationBody(t.dialClient).resources).toEqual([
      expect.objectContaining({ action: 'DELETE', targetUrl: COPY_ID }),
    ]);
    expect(t.unpublishApproval.completeUnpublication).toHaveBeenCalledOnce();
    expect(result.outcome).toBe(UnpublishOutcome.Removed);
  });

  it('submits the removal for the publisher of the public copy', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([
        {
          status: 'APPROVED',
          targetFolder: 'public/Team/',
          createdAt: 1_700_000_000_000,
          resources: [
            {
              action: 'ADD',
              sourceUrl: 'toolsets/bucket-123/my-tool__1.0.0',
              targetUrl: COPY_ID,
            },
          ],
        },
      ]),
    );
    const createPublication = vi
      .spyOn(dialClient.client, 'createPublication')
      .mockResolvedValue(okResponse({ createdAt: 1_800_000_000_000 }));

    await service.unpublish(
      buildUnpublishRequest({
        entityId: COPY_ID,
        folderPath: 'Team',
        version: '1.0.0',
      }),
    );

    expect(createPublication).toHaveBeenCalledOnce();
  });

  it('submits the removal for an administrator who did not publish the copy', async () => {
    const { service, dialClient, adminRoleService } = makeService();
    adminRoleService.isAdmin.mockReturnValue(true);
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    const createPublication = vi
      .spyOn(dialClient.client, 'createPublication')
      .mockResolvedValue(okResponse({ createdAt: 1_800_000_000_000 }));

    await service.unpublish(
      buildUnpublishRequest({
        entityId: COPY_ID,
        folderPath: 'Team',
        version: '1.0.0',
      }),
    );

    expect(createPublication).toHaveBeenCalledOnce();
  });

  it('creates no publication when the access check cannot read the caller’s publications', async () => {
    const { service, dialClient } = makeService();
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      errResponse(502),
    );
    const createPublication = vi.spyOn(dialClient.client, 'createPublication');

    await expect(
      service.unpublish(
        buildUnpublishRequest({
          entityId: COPY_ID,
          folderPath: 'Team',
          version: '1.0.0',
        }),
      ),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(createPublication).not.toHaveBeenCalled();
  });
});

describe('PublishService.unpublish, published files of an application', () => {
  const APP_ID = 'applications/bucket-123/my-app__1.0.0';
  const APP_TARGET = 'applications/public/Team/my-app__1.0.0';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const publishedInTeamFolder = (dialClient: DialClientService) =>
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([
        {
          targetFolder: 'public/Team/',
          createdAt: 1_700_000_000_000,
          resources: [
            { action: 'ADD', sourceUrl: APP_ID, targetUrl: APP_TARGET },
          ],
        },
      ]),
    );

  const unpublishApp = (service: PublishService) =>
    service.unpublish(
      buildUnpublishRequest({
        entityType: CatalogEntityType.Application,
        entityId: APP_ID,
        folderPath: 'Team',
        version: '1.0.0',
      }),
    );

  it('also deletes the files published with the application, so the same version can be published again', async () => {
    const { service, dialClient, filesListingService } = makeService();
    publishedInTeamFolder(dialClient);
    filesListingService.expandFolderContents.mockResolvedValue([
      { path: 'Team/my-app__1.0.0/icon.svg' },
    ]);
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await unpublishApp(service);

    expect(filesListingService.expandFolderContents).toHaveBeenCalledWith(
      'public',
      'files/public/Team/my-app__1.0.0/',
      '',
      'token-abc',
    );
    expect(createPublicationBody(dialClient).resources).toEqual([
      { action: 'DELETE', sourceUrl: APP_ID, targetUrl: APP_TARGET },
      {
        action: 'DELETE',
        targetUrl: 'files/public/Team/my-app__1.0.0/icon.svg',
      },
    ]);
  });

  /* The Publish panel unpublishes through the published copy's url, which no publication names as a source. */
  it('deletes the files of a published copy unpublished through its own url', async () => {
    const { service, dialClient, filesListingService } = makeService();
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    filesListingService.expandFolderContents.mockResolvedValue([
      { path: 'Team/my-app__1.0.0/icon.svg' },
    ]);
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );
    vi.spyOn(service, 'canUnpublish').mockResolvedValue(true);

    await service.unpublish(
      buildUnpublishRequest({
        entityType: CatalogEntityType.Application,
        entityId: APP_TARGET,
        folderPath: 'Team',
        version: '1.0.0',
      }),
    );

    expect(createPublicationBody(dialClient).resources).toEqual([
      { action: 'DELETE', sourceUrl: APP_TARGET, targetUrl: APP_TARGET },
      {
        action: 'DELETE',
        targetUrl: 'files/public/Team/my-app__1.0.0/icon.svg',
      },
    ]);
  });

  it('removes the application alone when it published no files', async () => {
    const { service, dialClient, filesListingService } = makeService();
    publishedInTeamFolder(dialClient);
    filesListingService.expandFolderContents.mockRejectedValue(
      new NotFoundException(),
    );
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await unpublishApp(service);

    expect(createPublicationBody(dialClient).resources).toEqual([
      { action: 'DELETE', sourceUrl: APP_ID, targetUrl: APP_TARGET },
    ]);
  });

  it('still removes the application when the published files cannot be listed', async () => {
    const { service, dialClient, filesListingService } = makeService();
    publishedInTeamFolder(dialClient);
    filesListingService.expandFolderContents.mockRejectedValue(
      new Error('listing down'),
    );
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await unpublishApp(service);

    expect(createPublicationBody(dialClient).resources).toEqual([
      { action: 'DELETE', sourceUrl: APP_ID, targetUrl: APP_TARGET },
    ]);
  });

  /*
   * The folder is named after the application, which another author's
   * application in the same folder can share, so it is listed only when the
   * caller's own publication confirms it.
   */
  it('lists no files when the caller has no publication of the application in the folder', async () => {
    const { service, dialClient, filesListingService } = makeService();
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await unpublishApp(service);

    expect(filesListingService.expandFolderContents).not.toHaveBeenCalled();
    expect(createPublicationBody(dialClient).resources).toEqual([
      { action: 'DELETE', sourceUrl: APP_ID, targetUrl: APP_TARGET },
    ]);
  });

  it('does not list files for an entity that is not an application', async () => {
    const { service, dialClient, filesListingService } = makeService();
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([
        {
          targetFolder: 'public/Team/',
          createdAt: 1_700_000_000_000,
          resources: [
            {
              action: 'ADD',
              sourceUrl: 'toolsets/bucket-123/my-tool__1.0.0',
              targetUrl: 'toolsets/public/Team/my-tool__1.0.0',
            },
          ],
        },
      ]),
    );
    vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await service.unpublish(
      buildUnpublishRequest({
        entityId: 'toolsets/bucket-123/my-tool__1.0.0',
        folderPath: 'Team',
        version: '1.0.0',
      }),
    );

    expect(filesListingService.expandFolderContents).not.toHaveBeenCalled();
  });
});

describe('PublishService.unpublish — approval outcome', () => {
  const ACCESS_KEY = `unpublish-access:${TEST_BUCKET}:toolset:${TOOLSET_ID}`;
  const PUBLICATION = {
    url: 'publications/public/Organization/abc',
    createdAt: 1_700_000_000_000,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  const setup = (
    outcome: UnpublishOutcome,
    publication: unknown = PUBLICATION,
  ) => {
    const t = makeService();
    t.adminRoleService.isAdmin.mockReturnValue(true);
    t.unpublishApproval.completeUnpublication.mockResolvedValue(outcome);
    vi.spyOn(t.dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    vi.spyOn(t.dialClient.client, 'createPublication').mockResolvedValue(
      okResponse(publication),
    );
    return t;
  };

  it('hands the new publication url, folder and published copy to the approval step', async () => {
    const t = setup(UnpublishOutcome.Requested);

    await t.service.unpublish(buildUnpublishRequest({ version: '1.2.0' }));

    expect(t.unpublishApproval.completeUnpublication).toHaveBeenCalledWith({
      user: TEST_USER,
      folderPath: 'Organization/Data Science',
      publicationUrl: PUBLICATION.url,
      publicationStatus: undefined,
      publishedCopy: {
        type: 'toolsets',
        location: {
          bucket: 'public',
          path: 'Organization/Data%20Science/tool-abc123__1.2.0',
        },
      },
      context: `toolset "${TOOLSET_ID}"`,
    });
  });

  it('passes the status of the publication Core returned', async () => {
    const t = setup(UnpublishOutcome.Removed, {
      ...PUBLICATION,
      status: 'APPROVED',
    });

    await t.service.unpublish(buildUnpublishRequest({ version: '1.2.0' }));

    expect(
      t.unpublishApproval.completeUnpublication.mock.calls[0][0]
        .publicationStatus,
    ).toBe('APPROVED');
  });

  it('passes no url when Core returned no parseable body', async () => {
    const t = setup(UnpublishOutcome.Requested, null);

    await t.service.unpublish(buildUnpublishRequest({ version: '1.2.0' }));

    expect(
      t.unpublishApproval.completeUnpublication.mock.calls[0][0].publicationUrl,
    ).toBeUndefined();
  });

  it('passes no published copy for a model', async () => {
    const t = setup(UnpublishOutcome.Requested);

    await t.service.unpublish(
      buildUnpublishRequest({
        entityType: CatalogEntityType.Model,
        entityId: 'models/bucket-123/m1',
      }),
    );

    expect(
      t.unpublishApproval.completeUnpublication.mock.calls[0][0].publishedCopy,
    ).toBeUndefined();
  });

  it('reports removed and clears the access answer and the toolset list for the caller only', async () => {
    const t = setup(UnpublishOutcome.Removed);

    const result = await t.service.unpublish(
      buildUnpublishRequest({ version: '1.2.0' }),
    );

    expect(result.outcome).toBe(UnpublishOutcome.Removed);
    expect(t.cacheManager.del).toHaveBeenCalledWith(ACCESS_KEY);
    expect(t.toolsetsListing.invalidateListCache).toHaveBeenCalledWith(
      TEST_USER.sub,
    );
    expect(t.applicationResources.invalidateAfterWrite).not.toHaveBeenCalled();
    expect(t.deploymentsService.invalidateListCache).not.toHaveBeenCalled();
    expect(t.modelsService.invalidateListCache).not.toHaveBeenCalled();
  });

  it('clears the applications and deployments lists for a removed application', async () => {
    const t = setup(UnpublishOutcome.Removed);
    const entityId = 'applications/bucket-123/app-1__1.0.0';

    await t.service.unpublish(
      buildUnpublishRequest({
        entityType: CatalogEntityType.Application,
        entityId,
        version: '1.0.0',
      }),
    );

    expect(t.applicationResources.invalidateAfterWrite).toHaveBeenCalledWith(
      TEST_USER.sub,
      [entityId],
      expect.any(String),
    );
    expect(t.toolsetsListing.invalidateListCache).not.toHaveBeenCalled();
  });

  it('clears the deployments and models lists for a removed model', async () => {
    const t = setup(UnpublishOutcome.Removed);

    await t.service.unpublish(
      buildUnpublishRequest({
        entityType: CatalogEntityType.Model,
        entityId: 'models/bucket-123/m1',
      }),
    );

    expect(t.deploymentsService.invalidateListCache).toHaveBeenCalledWith(
      TEST_USER.sub,
    );
    expect(t.modelsService.invalidateListCache).toHaveBeenCalledWith(
      TEST_USER.sub,
    );
  });

  it('clears no list for a removed prompt', async () => {
    const t = setup(UnpublishOutcome.Removed);

    await t.service.unpublish(
      buildUnpublishRequest({
        entityType: CatalogEntityType.Prompt,
        entityId: 'prompts/bucket-123/p1',
      }),
    );

    expect(t.toolsetsListing.invalidateListCache).not.toHaveBeenCalled();
    expect(t.deploymentsService.invalidateListCache).not.toHaveBeenCalled();
  });

  it('keeps the access answer and every list cache for a requested outcome, and answers 200 with it', async () => {
    const t = setup(UnpublishOutcome.Requested);

    const result = await t.service.unpublish(
      buildUnpublishRequest({ version: '1.2.0' }),
    );

    expect(result.outcome).toBe(UnpublishOutcome.Requested);
    expect(t.cacheManager.del).not.toHaveBeenCalledWith(ACCESS_KEY);
    expect(t.toolsetsListing.invalidateListCache).not.toHaveBeenCalled();
  });

  it('skips the approval step when the caller may not unpublish', async () => {
    const t = makeService();
    vi.spyOn(t.dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );

    await expect(
      t.service.unpublish(
        buildUnpublishRequest({
          entityId: 'toolsets/public/Team/my-tool__1.0.0',
          folderPath: 'Team',
          version: '1.0.0',
        }),
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.unpublishApproval.completeUnpublication).not.toHaveBeenCalled();
  });
});

describe('PublishService.unpublish — folder of a public copy', () => {
  const COPY_ID = 'toolsets/public/Delivery/Teams/tool__1.0.0';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('refuses a folderPath that is not the copy’s own folder, before any Core call', async () => {
    const t = makeService();
    t.unpublishApproval.canApprove.mockResolvedValue(true);
    const createPublication = vi.spyOn(
      t.dialClient.client,
      'createPublication',
    );
    const getPublications = vi.spyOn(t.dialClient.client, 'getPublications');

    await expect(
      t.service.unpublish(
        buildUnpublishRequest({ entityId: COPY_ID, folderPath: 'Finance' }),
      ),
    ).rejects.toThrow(
      new BadRequestException(
        "folderPath does not match the published copy's folder",
      ),
    );
    expect(t.unpublishApproval.canApprove).not.toHaveBeenCalled();
    expect(getPublications).not.toHaveBeenCalled();
    expect(createPublication).not.toHaveBeenCalled();
  });

  it('refuses the mismatch for an administrator too', async () => {
    const t = makeService();
    t.adminRoleService.isAdmin.mockReturnValue(true);
    const createPublication = vi.spyOn(
      t.dialClient.client,
      'createPublication',
    );

    await expect(
      t.service.unpublish(
        buildUnpublishRequest({
          entityId: COPY_ID,
          folderPath: 'Delivery',
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(createPublication).not.toHaveBeenCalled();
  });

  it('compares the decoded folder of the copy', async () => {
    const t = makeService();
    t.adminRoleService.isAdmin.mockReturnValue(true);
    vi.spyOn(t.dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    const createPublication = vi
      .spyOn(t.dialClient.client, 'createPublication')
      .mockResolvedValue(okResponse({ createdAt: 1_800_000_000_000 }));

    await t.service.unpublish(
      buildUnpublishRequest({
        entityId: 'toolsets/public/Data%20Science/tool__1.0.0',
        folderPath: 'Data Science',
        version: '1.0.0',
      }),
    );

    expect(createPublication).toHaveBeenCalledOnce();
  });

  it('lets a copy in the public root be unpublished with an empty folder', async () => {
    const t = makeService();
    t.adminRoleService.isAdmin.mockReturnValue(true);
    vi.spyOn(t.dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    const createPublication = vi
      .spyOn(t.dialClient.client, 'createPublication')
      .mockResolvedValue(okResponse({ createdAt: 1_800_000_000_000 }));

    await t.service.unpublish(
      buildUnpublishRequest({
        entityId: 'toolsets/public/tool__1.0.0',
        folderPath: '',
        version: '1.0.0',
      }),
    );

    expect(createPublication).toHaveBeenCalledOnce();
  });

  it('does not check the folder of an entity that is not a public copy', async () => {
    const t = makeService();
    vi.spyOn(t.dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );
    const createPublication = vi
      .spyOn(t.dialClient.client, 'createPublication')
      .mockResolvedValue(okResponse({ createdAt: 1_800_000_000_000 }));

    await t.service.unpublish(
      buildUnpublishRequest({ folderPath: 'Anywhere', version: '1.2.0' }),
    );

    expect(createPublication).toHaveBeenCalledOnce();
  });
});
