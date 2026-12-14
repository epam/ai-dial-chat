import { vi } from 'vitest';
import type { AdminRoleService } from '../../auth/admin-role.service';
import type { DialClientService } from '../../dial/dial-client.service';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import { PublicationReaderService } from '../publication-reader.service';
import type { PublishRequest } from '../publish-request';
import { PublishService } from '../publish.service';

/* The caller's session bucket, passed through to every publish call. */
export const TEST_BUCKET = 'bucket-123';

/* A toolset publish by the test caller; `userSub` defaults to the bucket, as the positional signature once did. */
export const buildPublishRequest = (
  overrides: Partial<PublishRequest> = {},
): PublishRequest => ({
  accessToken: 'token-abc',
  bucket: TEST_BUCKET,
  userSub: TEST_BUCKET,
  entityType: CatalogEntityType.Toolset,
  entityId: 'toolsets/bucket-123/tool-abc123__1.2.0',
  folderPath: 'Organization/Data Science',
  author: 'Test User',
  ...overrides,
});

export const okResponse = (data: unknown): never =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;

export const errResponse = (status: number): never =>
  ({ error: {}, response: { ok: false, status } as Response }) as never;

/*
 * `openapi-fetch` short-circuits on an empty response body and returns
 * `{ error: undefined }` without reading it, even for a non-2xx status — see
 * the matching guard comment in `publish.service.ts`.
 */
export const emptyBodyErrResponse = (status: number): never =>
  ({ response: { ok: false, status } as Response }) as never;

/** The cache-manager double: its three methods are mocks. */
export interface CacheManagerMock {
  get: ReturnType<typeof vi.fn>;
  set: ReturnType<typeof vi.fn>;
  del: ReturnType<typeof vi.fn>;
}

/** What `makeService` returns: the service under test and the doubles it was built with. */
export interface PublishServiceHarness {
  service: PublishService;
  dialClient: DialClientService;
  cacheManager: CacheManagerMock;
  preparation: {
    prepare: ReturnType<typeof vi.fn>;
    cleanup: ReturnType<typeof vi.fn>;
  };
}

export const makeCacheManager = (): CacheManagerMock => ({
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
});

export const makeService = (): PublishServiceHarness => {
  const dialClient = {
    client: {
      createPublication: vi.fn(),
      getCustomApplication: vi.fn().mockResolvedValue(okResponse({})),
      getPublication: vi.fn(),
      getPublications: vi.fn(),
      getApplicationMetadata: vi.fn(),
      getToolSetMetadata: vi.fn(),
      getPromptMetadata: vi.fn(),
      listSkillMetadata: vi.fn(),
      listProjectMetadata: vi.fn(),
    },
  } as unknown as DialClientService;
  const cacheManager = makeCacheManager();
  /* No private dependencies by default, so every case below takes the unchanged path. */
  const preparation = {
    prepare: vi.fn().mockResolvedValue(undefined),
    cleanup: vi.fn().mockResolvedValue(undefined),
  };
  const service = new PublishService(
    dialClient,
    cacheManager as never,
    { isAdmin: vi.fn().mockReturnValue(false) } as unknown as AdminRoleService,
    preparation as never,
    {} as never,
    new PublicationReaderService(dialClient, cacheManager as never),
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, dialClient, cacheManager, preparation };
};
