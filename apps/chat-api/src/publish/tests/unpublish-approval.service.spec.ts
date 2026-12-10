import { Logger } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FeatureFlagsService } from '../../app-config/feature-flags/feature-flags.service';
import type { AdminRoleService } from '../../auth/admin-role.service';
import type { SessionUser } from '../../auth/session/session.types';
import type { UserRolesService } from '../../auth/user-roles.service';
import { DialResourceType } from '../../common/utils/dial-resource-transfer';
import type { DialClientService } from '../../dial/dial-client.service';
import type { OrgUnitsService } from '../../org-units/org-units.service';
import { UnpublishOutcome } from '../dto/unpublish-outcome.enum';
import {
  UnpublishApprovalService,
  type CompleteUnpublicationInput,
} from '../unpublish-approval.service';
import { errResponse } from './unpublish.fixtures';

const USER = {
  sub: 'user-123',
  providerId: 'keycloak',
  at: 'secret-token',
  bucket: 'bucket-123',
  claims: { name: 'Test User' },
} as SessionUser;

const PUBLICATION_URL = 'publications/public/Delivery/abc';
const COPY = {
  type: DialResourceType.Toolsets,
  location: { bucket: 'public', path: 'Delivery/Teams/tool__1.0.0' },
};

const approvedResponse = (status = 'APPROVED') =>
  ({
    data: { status },
    response: { ok: true, status: 200 } as Response,
  }) as never;
const metadataResponse = (status: number) =>
  ({ response: { ok: status === 200, status } as Response }) as never;

const makeService = () => {
  const approvePublication = vi.fn();
  const getToolsetMetadata = vi.fn();
  const dialClient = {
    client: { approvePublication, getToolSetMetadata: getToolsetMetadata },
  } as unknown as DialClientService;
  const adminRoleService = { isAdmin: vi.fn().mockReturnValue(false) };
  const orgUnitsService = {
    canApprovePublications: vi.fn().mockResolvedValue(false),
    isInsideOrgUnit: vi.fn().mockResolvedValue(true),
  };
  const featureFlags = { isEnabled: vi.fn().mockResolvedValue(true) };
  const userRoles = { getRoles: vi.fn().mockReturnValue([]) };
  const service = new UnpublishApprovalService(
    dialClient,
    adminRoleService as unknown as AdminRoleService,
    orgUnitsService as unknown as OrgUnitsService,
    featureFlags as unknown as FeatureFlagsService,
    userRoles as unknown as UserRolesService,
  );
  return {
    service,
    approvePublication,
    getToolsetMetadata,
    adminRoleService,
    orgUnitsService,
    featureFlags,
  };
};

const input = (
  overrides: Partial<CompleteUnpublicationInput> = {},
): CompleteUnpublicationInput => ({
  user: USER,
  folderPath: 'Delivery/Teams/Agents',
  publicationUrl: PUBLICATION_URL,
  publicationStatus: 'PENDING',
  publishedCopy: COPY,
  context: 'toolset "tool"',
  ...overrides,
});

describe('UnpublishApprovalService.completeUnpublication', () => {
  let warn: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue(undefined);
    vi.spyOn(Logger.prototype, 'debug').mockReturnValue(undefined);
  });

  describe('who may approve', () => {
    it('approves for a chat admin inside an org unit without reading the flag or the approval rights', async () => {
      const t = makeService();
      t.adminRoleService.isAdmin.mockReturnValue(true);
      t.approvePublication.mockResolvedValue(approvedResponse());

      await expect(t.service.completeUnpublication(input())).resolves.toBe(
        UnpublishOutcome.Removed,
      );
      expect(t.approvePublication).toHaveBeenCalledWith(
        expect.objectContaining({ body: { url: PUBLICATION_URL } }),
      );
      expect(t.featureFlags.isEnabled).not.toHaveBeenCalled();
      expect(t.orgUnitsService.canApprovePublications).not.toHaveBeenCalled();
    });

    it('only files a request for a chat admin outside every org unit', async () => {
      const t = makeService();
      t.adminRoleService.isAdmin.mockReturnValue(true);
      t.orgUnitsService.isInsideOrgUnit.mockResolvedValue(false);

      await expect(t.service.completeUnpublication(input())).resolves.toBe(
        UnpublishOutcome.Requested,
      );
      expect(t.approvePublication).not.toHaveBeenCalled();
    });

    it.each([
      ['a Core admin or unit approver', true, true, UnpublishOutcome.Removed],
      [
        'the same caller with the flag off',
        false,
        true,
        UnpublishOutcome.Requested,
      ],
    ])(
      'with %s (flag %s) decides from the org-unit rights',
      async (_name, isFlagOn, canApprove, expected) => {
        const t = makeService();
        t.featureFlags.isEnabled.mockResolvedValue(isFlagOn);
        t.orgUnitsService.canApprovePublications.mockResolvedValue(canApprove);
        t.approvePublication.mockResolvedValue(approvedResponse());

        await expect(t.service.completeUnpublication(input())).resolves.toBe(
          expected,
        );
        expect(t.orgUnitsService.canApprovePublications).toHaveBeenCalledTimes(
          isFlagOn ? 1 : 0,
        );
        expect(t.approvePublication).toHaveBeenCalledTimes(isFlagOn ? 1 : 0);
      },
    );

    it('passes the folder to the unit check', async () => {
      const t = makeService();
      t.orgUnitsService.canApprovePublications.mockResolvedValue(true);
      t.approvePublication.mockResolvedValue(approvedResponse());

      await t.service.completeUnpublication(input());

      expect(t.orgUnitsService.canApprovePublications).toHaveBeenCalledWith(
        USER.sub,
        USER.at,
        'Delivery/Teams/Agents',
      );
    });

    it('requests only for a caller approving in another unit', async () => {
      const t = makeService();
      t.orgUnitsService.canApprovePublications.mockResolvedValue(false);

      await expect(
        t.service.completeUnpublication(
          input({ folderPath: 'Finance/Reports' }),
        ),
      ).resolves.toBe(UnpublishOutcome.Requested);
      expect(t.approvePublication).not.toHaveBeenCalled();
    });

    it('requests for a plain publisher, with no approval call and no warning', async () => {
      const t = makeService();

      await expect(t.service.completeUnpublication(input())).resolves.toBe(
        UnpublishOutcome.Requested,
      );
      expect(t.approvePublication).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });

    it('requests while org units are off in Core', async () => {
      const t = makeService();
      t.orgUnitsService.canApprovePublications.mockResolvedValue(false);

      await expect(t.service.completeUnpublication(input())).resolves.toBe(
        UnpublishOutcome.Requested,
      );
      expect(t.approvePublication).not.toHaveBeenCalled();
    });
  });

  describe('a publication Core already approved', () => {
    it('is removed without an approval call or a read, even for a non-approver', async () => {
      const t = makeService();

      await expect(
        t.service.completeUnpublication(
          input({ publicationStatus: 'APPROVED' }),
        ),
      ).resolves.toBe(UnpublishOutcome.Removed);
      expect(t.approvePublication).not.toHaveBeenCalled();
      expect(t.getToolsetMetadata).not.toHaveBeenCalled();
      expect(t.orgUnitsService.canApprovePublications).not.toHaveBeenCalled();
    });

    it('is removed without a url too, for an approver', async () => {
      const t = makeService();
      t.adminRoleService.isAdmin.mockReturnValue(true);

      await expect(
        t.service.completeUnpublication(
          input({ publicationStatus: 'APPROVED', publicationUrl: undefined }),
        ),
      ).resolves.toBe(UnpublishOutcome.Removed);
      expect(t.getToolsetMetadata).not.toHaveBeenCalled();
    });

    it('still approves a publication that is pending', async () => {
      const t = makeService();
      t.adminRoleService.isAdmin.mockReturnValue(true);
      t.approvePublication.mockResolvedValue(approvedResponse());

      await t.service.completeUnpublication(input());

      expect(t.approvePublication).toHaveBeenCalledOnce();
    });
  });

  describe('Core answers', () => {
    const adminService = () => {
      const t = makeService();
      t.adminRoleService.isAdmin.mockReturnValue(true);
      return t;
    };

    it('requests with a warning when approval answers 403, never logging the token', async () => {
      const t = adminService();
      t.approvePublication.mockResolvedValue(errResponse(403));

      await expect(t.service.completeUnpublication(input())).resolves.toBe(
        UnpublishOutcome.Requested,
      );
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain('403');
      expect(String(warn.mock.calls[0][0])).not.toContain('secret-token');
    });

    it('requests with a warning when the publication is not APPROVED', async () => {
      const t = adminService();
      t.approvePublication.mockResolvedValue(approvedResponse('PENDING'));

      await expect(t.service.completeUnpublication(input())).resolves.toBe(
        UnpublishOutcome.Requested,
      );
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it('requests with a warning when approval throws', async () => {
      const t = adminService();
      t.approvePublication.mockRejectedValue(new Error('connect ECONNRESET'));

      await expect(t.service.completeUnpublication(input())).resolves.toBe(
        UnpublishOutcome.Requested,
      );
      expect(warn).toHaveBeenCalledTimes(1);
    });
  });

  describe('no publication body', () => {
    const approverService = () => {
      const t = makeService();
      t.adminRoleService.isAdmin.mockReturnValue(true);
      return t;
    };

    it('is requested with no read for a non-approver, whatever the copy looks like', async () => {
      const t = makeService();
      t.getToolsetMetadata.mockResolvedValue(metadataResponse(404));

      await expect(
        t.service.completeUnpublication(input({ publicationUrl: undefined })),
      ).resolves.toBe(UnpublishOutcome.Requested);
      expect(t.getToolsetMetadata).not.toHaveBeenCalled();
      expect(t.approvePublication).not.toHaveBeenCalled();
    });

    it('is removed when the copy is gone, for an approver, without approving', async () => {
      const t = approverService();
      t.getToolsetMetadata.mockResolvedValue(metadataResponse(404));

      await expect(
        t.service.completeUnpublication(input({ publicationUrl: undefined })),
      ).resolves.toBe(UnpublishOutcome.Removed);
      expect(t.approvePublication).not.toHaveBeenCalled();
    });

    it('is requested when the copy is still there', async () => {
      const t = approverService();
      t.getToolsetMetadata.mockResolvedValue(metadataResponse(200));

      await expect(
        t.service.completeUnpublication(input({ publicationUrl: undefined })),
      ).resolves.toBe(UnpublishOutcome.Requested);
    });

    it('is requested with a warning when the read fails, never removed', async () => {
      const t = approverService();
      t.getToolsetMetadata.mockResolvedValue(metadataResponse(500));

      await expect(
        t.service.completeUnpublication(input({ publicationUrl: undefined })),
      ).resolves.toBe(UnpublishOutcome.Requested);
      expect(warn).toHaveBeenCalled();
    });

    it('is requested with a warning when the read throws', async () => {
      const t = approverService();
      t.getToolsetMetadata.mockRejectedValue(new Error('timeout'));

      await expect(
        t.service.completeUnpublication(input({ publicationUrl: undefined })),
      ).resolves.toBe(UnpublishOutcome.Requested);
      expect(warn).toHaveBeenCalled();
    });

    it('is requested without a read for a type with no readable resource', async () => {
      const t = approverService();

      await expect(
        t.service.completeUnpublication(
          input({ publicationUrl: undefined, publishedCopy: undefined }),
        ),
      ).resolves.toBe(UnpublishOutcome.Requested);
      expect(t.getToolsetMetadata).not.toHaveBeenCalled();
    });
  });
});

describe('UnpublishApprovalService.canApprove', () => {
  it('is true for a chat admin without reading the flag', async () => {
    const t = makeService();
    t.adminRoleService.isAdmin.mockReturnValue(true);

    await expect(t.service.canApprove(USER, 'Delivery')).resolves.toBe(true);
    expect(t.featureFlags.isEnabled).not.toHaveBeenCalled();
  });

  it('asks the org-unit rights for the folder while the flag is on', async () => {
    const t = makeService();
    t.orgUnitsService.canApprovePublications.mockResolvedValue(true);

    await expect(t.service.canApprove(USER, 'Delivery')).resolves.toBe(true);
    expect(t.orgUnitsService.canApprovePublications).toHaveBeenCalledWith(
      USER.sub,
      USER.at,
      'Delivery',
    );
  });

  it('is false while the flag is off, without reading the rights', async () => {
    const t = makeService();
    t.featureFlags.isEnabled.mockResolvedValue(false);
    t.orgUnitsService.canApprovePublications.mockResolvedValue(true);

    await expect(t.service.canApprove(USER, 'Delivery')).resolves.toBe(false);
    expect(t.orgUnitsService.canApprovePublications).not.toHaveBeenCalled();
  });
});
