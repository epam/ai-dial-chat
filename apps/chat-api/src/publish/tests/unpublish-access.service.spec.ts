import { BadGatewayException, Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import type { AdminRoleService } from '../../auth/admin-role.service';
import type { SessionUser } from '../../auth/session/session.types';
import type { UserRolesService } from '../../auth/user-roles.service';
import type { DialClientService } from '../../dial/dial-client.service';
import { OrgUnitsService } from '../../org-units/org-units.service';
import { CatalogEntityType } from '../dto/catalog-entity-params.dto';
import { PublicationReaderService } from '../publication-reader.service';
import { PublishService } from '../publish.service';
import { UnpublishApprovalService } from '../unpublish-approval.service';

const COPY_ID = 'applications/public/Org/my-app__1.0.0';

const makeUser = (bucket = 'bucket-123'): SessionUser =>
  ({
    sub: `user-${bucket}`,
    providerId: 'keycloak',
    at: 'token-abc',
    bucket,
    claims: { name: 'Test User' },
  }) as SessionUser;

const okResponse = (data: unknown) =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;

const errResponse = (status: number) =>
  ({ error: {}, response: { ok: false, status } as Response }) as never;

const approvedAdd = (
  targetUrl: string,
  extra: Record<string, unknown> = {},
) => ({
  url: 'publications/bucket-123/pub-1',
  status: 'APPROVED',
  targetFolder: 'public/Org/',
  createdAt: 1_700_000_000_000,
  resources: [
    {
      action: 'ADD',
      sourceUrl: 'applications/bucket-123/my-app__1.0.0',
      targetUrl,
    },
  ],
  ...extra,
});

/* A cache that behaves like the real one, so a hit and a miss are both observable. */
const makeCacheManager = () => {
  const store = new Map<string, unknown>();
  return {
    get: vi.fn(async (key: string) => store.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      store.set(key, value);
    }),
    del: vi.fn(async (key: string) => {
      store.delete(key);
    }),
  };
};

const makeService = ({ isAdmin = false } = {}) => {
  const dialClient = {
    client: { getPublications: vi.fn(), getPublication: vi.fn() },
  } as unknown as DialClientService;
  const cacheManager = makeCacheManager();
  const adminRoleService = { isAdmin: vi.fn().mockReturnValue(isAdmin) };
  const service = new PublishService(
    dialClient,
    cacheManager as never,
    adminRoleService as unknown as AdminRoleService,
    {} as never,
    {} as never,
    new PublicationReaderService(dialClient, cacheManager as never),
    { canApprove: vi.fn().mockResolvedValue(false) } as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, dialClient, cacheManager };
};

const unit = (folder: string, permissions: Record<string, string[]>) => ({
  id: folder,
  name: folder,
  path: `public/${folder}`,
  folder: `public/${folder}/`,
  permissions,
});
const APPROVER_PERMISSIONS = { publications: ['read', 'write'] };

/**
 * The real approver rule over a real `OrgUnitsService` fed with `units`, so the
 * unit boundaries are decided by the shipped code, not by a stub.
 */
const makeServiceWithRights = ({
  units,
  hasAdminAccess = false,
  isOrgUnitsEnabled = true,
  listFails = false,
}: {
  units: ReturnType<typeof unit>[];
  hasAdminAccess?: boolean;
  isOrgUnitsEnabled?: boolean;
  listFails?: boolean;
}) => {
  const getUserRoleAssignments = vi.fn(async () =>
    listFails
      ? errResponse(500)
      : okResponse({
          adminAccess: hasAdminAccess ? 'FULL' : 'NONE',
          items: units,
        }),
  );
  const dialClient = {
    client: {
      getPublications: vi.fn().mockResolvedValue(okResponse([])),
      getPublication: vi.fn(),
      getUserRoleAssignments,
    },
  } as unknown as DialClientService;
  const cacheManager = makeCacheManager();
  const orgUnits = new OrgUnitsService(dialClient, cacheManager as never);
  const adminRoleService = { isAdmin: vi.fn().mockReturnValue(false) };
  const approval = new UnpublishApprovalService(
    dialClient,
    adminRoleService as unknown as AdminRoleService,
    orgUnits,
    {
      isEnabled: vi.fn().mockResolvedValue(isOrgUnitsEnabled),
    } as unknown as FeatureFlagsService,
    { getRoles: vi.fn().mockReturnValue([]) } as unknown as UserRolesService,
  );
  const service = new PublishService(
    dialClient,
    cacheManager as never,
    adminRoleService as unknown as AdminRoleService,
    {} as never,
    {} as never,
    new PublicationReaderService(dialClient, cacheManager as never),
    approval,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service, dialClient, cacheManager, getUserRoleAssignments };
};

describe('PublishService.canUnpublish', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('allows an administrator without reading any publication', async () => {
    const { service, dialClient } = makeService({ isAdmin: true });

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).resolves.toBe(true);
    expect(dialClient.client.getPublications).not.toHaveBeenCalled();
  });

  it('allows an entity in the caller’s own bucket without reading any publication', async () => {
    const { service, dialClient } = makeService();

    await expect(
      service.canUnpublish(
        makeUser(),
        CatalogEntityType.Toolset,
        'toolsets/bucket-123/tool-abc__1.0.0',
      ),
    ).resolves.toBe(true);
    expect(dialClient.client.getPublications).not.toHaveBeenCalled();
  });

  it('allows the publisher of a public copy', async () => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      okResponse([approvedAdd(COPY_ID)]),
    );

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).resolves.toBe(true);
    expect(dialClient.client.getPublications).toHaveBeenCalledWith({
      headers: { Authorization: 'Bearer token-abc' },
      body: { url: 'publications/bucket-123/' },
    });
  });

  it('reads a listed publication’s resources when the list omits them', async () => {
    const { service, dialClient } = makeService();
    const { resources, ...metadata } = approvedAdd(COPY_ID);
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      okResponse([metadata]),
    );
    vi.mocked(dialClient.client.getPublication).mockResolvedValue(
      okResponse({ ...metadata, resources }),
    );

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).resolves.toBe(true);
  });

  it('refuses a user none of whose publications targets the copy', async () => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      okResponse([approvedAdd('applications/public/Org/other-app__1.0.0')]),
    );

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).resolves.toBe(false);
  });

  it('ignores a matching display author on a publication that targets another copy', async () => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      okResponse([
        approvedAdd('applications/public/Org/other-app__1.0.0', {
          displayAuthor: 'Test User',
        }),
      ]),
    );

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).resolves.toBe(false);
  });

  it('confers nothing for a publish that is still pending', async () => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      okResponse([approvedAdd(COPY_ID, { status: 'PENDING' })]),
    );

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).resolves.toBe(false);
  });

  it('fails closed with a 502 when the publication list cannot be read, caching nothing', async () => {
    const { service, dialClient, cacheManager } = makeService();
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      errResponse(500),
    );

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).rejects.toBeInstanceOf(BadGatewayException);
    expect(cacheManager.set).not.toHaveBeenCalled();
  });

  it('fails closed with a 502 when DIAL Core is unreachable', async () => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.getPublications).mockRejectedValue(
      new TypeError('fetch failed'),
    );

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('answers a repeat check from the cache, a refusal included', async () => {
    const { service, dialClient, cacheManager } = makeService();
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      okResponse([]),
    );

    await service.canUnpublish(
      makeUser(),
      CatalogEntityType.Application,
      COPY_ID,
    );
    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).resolves.toBe(false);

    expect(dialClient.client.getPublications).toHaveBeenCalledOnce();
    expect(cacheManager.set).toHaveBeenCalledWith(
      `unpublish-access:bucket-123:application:${COPY_ID}`,
      { canUnpublish: false },
      60_000,
    );
  });

  it('never serves one caller’s cached answer to another', async () => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.getPublications)
      .mockResolvedValueOnce(okResponse([approvedAdd(COPY_ID)]))
      .mockResolvedValueOnce(okResponse([]));

    await expect(
      service.canUnpublish(makeUser(), CatalogEntityType.Application, COPY_ID),
    ).resolves.toBe(true);
    await expect(
      service.canUnpublish(
        makeUser('bucket-other'),
        CatalogEntityType.Application,
        COPY_ID,
      ),
    ).resolves.toBe(false);
    expect(dialClient.client.getPublications).toHaveBeenCalledTimes(2);
  });

  it('does not treat an unresolved bucket as owning a bare deployment id', async () => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      okResponse([]),
    );

    await expect(
      service.canUnpublish(
        makeUser(''),
        CatalogEntityType.Model,
        'gemini-pro-vision',
      ),
    ).resolves.toBe(false);
  });
});

describe('PublishService.canUnpublish — approver of the copy’s folder', () => {
  const TEAM_COPY = 'toolsets/public/Delivery/Teams/tool__1.0.0';
  const canUnpublish = (
    service: PublishService,
    entityId = TEAM_COPY,
    entityType = CatalogEntityType.Toolset,
  ) => service.canUnpublish(makeUser(), entityType, entityId);

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('allows an approver of the owning unit for a copy with no publication of theirs', async () => {
    const { service, dialClient } = makeServiceWithRights({
      units: [unit('Delivery', APPROVER_PERMISSIONS)],
    });

    await expect(canUnpublish(service)).resolves.toBe(true);
    expect(dialClient.client.getPublications).not.toHaveBeenCalled();
  });

  it('decodes the folder segments before deciding', async () => {
    const { service } = makeServiceWithRights({
      units: [unit('Data Science', APPROVER_PERMISSIONS)],
    });

    await expect(
      canUnpublish(service, 'toolsets/public/Data%20Science/tool__1.0.0'),
    ).resolves.toBe(true);
  });

  it('refuses while the org-units flag is off', async () => {
    const { service, getUserRoleAssignments } = makeServiceWithRights({
      units: [unit('Delivery', APPROVER_PERMISSIONS)],
      isOrgUnitsEnabled: false,
    });

    await expect(canUnpublish(service)).resolves.toBe(false);
    expect(getUserRoleAssignments).not.toHaveBeenCalled();
  });

  it('refuses an approver of another unit', async () => {
    const { service } = makeServiceWithRights({
      units: [unit('Finance', APPROVER_PERMISSIONS)],
    });

    await expect(canUnpublish(service)).resolves.toBe(false);
  });

  it('refuses read-only or write-only rights on publications', async () => {
    const readOnly = makeServiceWithRights({
      units: [unit('Delivery', { publications: ['read'] })],
    });
    const writeOnly = makeServiceWithRights({
      units: [unit('Delivery', { publications: ['write'] })],
    });

    await expect(canUnpublish(readOnly.service)).resolves.toBe(false);
    await expect(canUnpublish(writeOnly.service)).resolves.toBe(false);
  });

  it('does not let a parent unit cover a child unit with its own policy', async () => {
    const { service } = makeServiceWithRights({
      units: [
        unit('Delivery', APPROVER_PERMISSIONS),
        unit('Delivery/Teams', { publications: ['read'] }),
      ],
    });

    await expect(canUnpublish(service)).resolves.toBe(false);
    await expect(
      canUnpublish(service, 'toolsets/public/Delivery/Other/tool__1.0.0'),
    ).resolves.toBe(true);
  });

  it('allows Core admin access while the flag is on', async () => {
    const { service } = makeServiceWithRights({
      units: [],
      hasAdminAccess: true,
    });

    await expect(canUnpublish(service)).resolves.toBe(true);
  });

  it('falls through to the publisher lookup when the rights cannot be read', async () => {
    vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    const { service, dialClient } = makeServiceWithRights({
      units: [],
      listFails: true,
    });
    vi.mocked(dialClient.client.getPublications).mockResolvedValue(
      okResponse([approvedAdd(TEAM_COPY.replace('Delivery/Teams', 'Org'), {})]),
    );

    await expect(canUnpublish(service)).resolves.toBe(false);
    expect(dialClient.client.getPublications).toHaveBeenCalledOnce();
  });

  it('writes nothing to the unpublish-access cache for an approver', async () => {
    const { service, cacheManager } = makeServiceWithRights({
      units: [unit('Delivery', APPROVER_PERMISSIONS)],
    });

    await canUnpublish(service);

    const keys = cacheManager.set.mock.calls.map(([key]) => key);
    expect(keys.some((key) => key.startsWith('unpublish-access:'))).toBe(false);
  });

  it('is not served a cached refusal once the caller approves', async () => {
    const { service, cacheManager } = makeServiceWithRights({
      units: [unit('Delivery', APPROVER_PERMISSIONS)],
    });
    await cacheManager.set(`unpublish-access:bucket-123:toolset:${TEAM_COPY}`, {
      canUnpublish: false,
    });

    await expect(canUnpublish(service)).resolves.toBe(true);
  });

  it('leaves a non-public id to the owner and publisher rules', async () => {
    const { service, getUserRoleAssignments } = makeServiceWithRights({
      units: [unit('Delivery', APPROVER_PERMISSIONS)],
    });

    await expect(
      canUnpublish(service, 'toolsets/bucket-other/tool__1.0.0'),
    ).resolves.toBe(false);
    expect(getUserRoleAssignments).not.toHaveBeenCalled();
  });
});
