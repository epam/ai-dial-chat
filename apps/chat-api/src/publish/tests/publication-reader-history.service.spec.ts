import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import { PublicationReaderService } from '../publication-reader.service';

/* The caller's session bucket, passed through to every publish call. */
const TEST_BUCKET = 'bucket-123';
const TOOLSET_ID = 'toolsets/bucket-123/tool-abc123__1.2.0';

const okResponse = (data: unknown) =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;

const makeCacheManager = () => ({
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
});

const makeService = () => {
  const dialClient = {
    client: { createPublication: vi.fn(), getPublications: vi.fn() },
  } as unknown as DialClientService;
  const cacheManager = makeCacheManager();
  const service = new PublicationReaderService(
    dialClient,
    cacheManager as never,
  );
  return { service, dialClient, cacheManager };
};

describe('PublicationReaderService.getPublishHistory with pending removals', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('lists a folder once when both an ADD and a pending DELETE publication exist for it', async () => {
    const { service, dialClient, cacheManager } = makeService();
    cacheManager.get.mockResolvedValue(undefined);
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([
        {
          targetFolder: 'public/Organization/Data Science/',
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
          resources: [{ action: 'ADD', sourceUrl: TOOLSET_ID }],
        },
        {
          targetFolder: 'public/Organization/Data Science/',
          createdAt: 1_700_000_100_000,
          author: 'user@example.com',
          resources: [{ action: 'DELETE', sourceUrl: TOOLSET_ID }],
        },
      ]),
    );

    const result = await service.getPublishHistory(
      'token-abc',
      TEST_BUCKET,
      CatalogEntityType.Toolset,
      TOOLSET_ID,
    );

    expect(result).toHaveLength(1);
    expect(result[0].folderPath).toBe('Organization/Data Science');
    expect(result[0].publishedAt).toBe(
      new Date(1_700_000_000_000).toISOString(),
    );
  });

  it('returns an empty array when the only matching publication is a pending removal', async () => {
    const { service, dialClient, cacheManager } = makeService();
    cacheManager.get.mockResolvedValue(undefined);
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([
        {
          targetFolder: 'public/Organization/Data Science/',
          createdAt: 1_700_000_000_000,
          resources: [{ action: 'DELETE', sourceUrl: TOOLSET_ID }],
        },
      ]),
    );

    await expect(
      service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        TOOLSET_ID,
      ),
    ).resolves.toEqual([]);
  });
});

/*
 * [#8445](https://github.com/epam/ai-dial-chat/issues/8445). Core keeps the original ADD publication as APPROVED forever — it is
 * an audit record, not live state — so after an administrator approved an
 * unpublish request the folder still came back as published. The details panel
 * derives Publish-vs-Unpublish from exactly this history, so the action menu
 * went on offering Unpublish for a copy Core had already deleted, and acting on
 * it failed with "Target resource does not exists".
 */
describe('PublicationReaderService.getPublishHistory with approved removals', () => {
  const FOLDER = 'public/Organization/Data Science/';

  const addPublication = (createdAt: number, targetFolder = FOLDER) => ({
    targetFolder,
    createdAt,
    status: 'APPROVED',
    author: 'user@example.com',
    resources: [{ action: 'ADD', sourceUrl: TOOLSET_ID }],
  });

  const deletePublication = (createdAt: number, targetFolder = FOLDER) => ({
    targetFolder,
    createdAt,
    status: 'APPROVED',
    author: 'user@example.com',
    resources: [{ action: 'DELETE', sourceUrl: TOOLSET_ID }],
  });

  const getHistory = async (publications: unknown[]) => {
    const { service, dialClient, cacheManager } = makeService();
    cacheManager.get.mockResolvedValue(undefined);
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse(publications),
    );
    return service.getPublishHistory(
      'token-abc',
      TEST_BUCKET,
      CatalogEntityType.Toolset,
      TOOLSET_ID,
    );
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('drops the folder once the removal is APPROVED, so the menu offers Publish again', async () => {
    await expect(
      getHistory([
        addPublication(1_700_000_000_000),
        deletePublication(1_700_000_100_000),
      ]),
    ).resolves.toEqual([]);
  });

  it('lists the folder again after a re-publish that followed the approved removal', async () => {
    const result = await getHistory([
      addPublication(1_700_000_000_000),
      deletePublication(1_700_000_100_000),
      addPublication(1_700_000_200_000),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].folderPath).toBe('Organization/Data Science');
    expect(result[0].publishedAt).toBe(
      new Date(1_700_000_200_000).toISOString(),
    );
  });

  it('keeps the folders the removal did not target', async () => {
    const result = await getHistory([
      addPublication(1_700_000_000_000),
      addPublication(1_700_000_000_000, 'public/Organization/Reports/'),
      deletePublication(1_700_000_100_000),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0].folderPath).toBe('Organization/Reports');
  });

  /*
   * The ADD's `targetFolder` was built from plain text, while Core echoes the
   * removal's back percent-encoded — a strict comparison would leave the
   * folder listed.
   */
  it('matches the removal across a percent-encoding difference', async () => {
    await expect(
      getHistory([
        addPublication(1_700_000_000_000, 'public/Organization/Data Science/'),
        deletePublication(
          1_700_000_100_000,
          'public/Organization/Data%20Science/',
        ),
      ]),
    ).resolves.toEqual([]);
  });
});

describe('PublicationReaderService.getPublishHistory list scope', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  /*
   * Regression: the scope used to be derived as `entityId.split('/')[1]`, which
   * is `undefined` for a bare deployment id and `public` for an already-public
   * resource. Both produced a scope Core cannot answer for the caller, so
   * history came back empty while publishing kept working — silently hiding the
   * Unpublish action.
   */
  it.each([
    ['a bare deployment id', 'gemini-pro-vision-adapter_ah'],
    ['a public resource path', 'applications/public/Shared/my-app__1.0'],
    ['an own-bucket resource path', 'applications/bucket-123/my-app__1.0'],
  ])('scopes by the session bucket for %s', async (_label, entityId) => {
    const { service, dialClient, cacheManager } = makeService();
    cacheManager.get.mockResolvedValue(undefined);
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse([]),
    );

    await service.getPublishHistory(
      'token-abc',
      TEST_BUCKET,
      CatalogEntityType.Application,
      entityId,
    );

    expect(dialClient.client.getPublications).toHaveBeenCalledWith({
      headers: { Authorization: 'Bearer token-abc' },
      body: { url: `publications/${TEST_BUCKET}/` },
    });
  });
});

describe('PublicationReaderService.getPublishHistory response shape', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  /*
   * Regression for [#7897](https://github.com/epam/ai-dial-chat/issues/7897): a live Core answers `getPublications` with an
   * envelope, not the bare array the SDK types. Reading `.filter` off it threw a
   * TypeError that surfaced as a 503, which is why publish history was believed
   * to be broken on the Core side.
   */
  it('reads history from the { publications: [...] } envelope Core returns', async () => {
    const { service, dialClient, cacheManager } = makeService();
    cacheManager.get.mockResolvedValue(undefined);
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse({
        publications: [
          {
            targetFolder: 'public/Organization/01folder/',
            createdAt: 1_700_000_000_000,
            author: 'user@example.com',
            resources: [{ action: 'ADD', sourceUrl: TOOLSET_ID }],
          },
        ],
      }),
    );

    const result = await service.getPublishHistory(
      'token-abc',
      TEST_BUCKET,
      CatalogEntityType.Toolset,
      TOOLSET_ID,
    );

    expect(result).toHaveLength(1);
    expect(result[0].folderPath).toBe('Organization/01folder');
  });

  it('degrades an unrecognised shape to an empty history instead of throwing', async () => {
    const { service, dialClient, cacheManager } = makeService();
    cacheManager.get.mockResolvedValue(undefined);
    vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
      okResponse({ unexpected: true }),
    );

    await expect(
      service.getPublishHistory(
        'token-abc',
        TEST_BUCKET,
        CatalogEntityType.Toolset,
        TOOLSET_ID,
      ),
    ).resolves.toEqual([]);
  });
});
