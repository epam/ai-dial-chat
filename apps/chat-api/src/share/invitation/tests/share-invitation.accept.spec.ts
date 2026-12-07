import {
  BadGatewayException,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ShareInvitationErrorCode } from '../../types/share-invitation-error-code.enum';
import {
  errResponse,
  makeService,
  okResponse,
} from './share-invitation.fixtures';

describe('ShareInvitationService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('acceptInvitation', () => {
    it('peeks the invitation for its itemId, then accepts it via DIAL Core', async () => {
      const { service, deploymentsService, toolsetsService } = makeService();
      const spy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'getInvitation',
        )
        .mockResolvedValue(
          okResponse({ id: 'abc123', resources: [{ url: 'gpt-4o' }] }),
        );

      const result = await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(spy).toHaveBeenNthCalledWith(1, 'abc123', {
        headers: { Authorization: 'Bearer token-abc' },
      });
      expect(spy).toHaveBeenNthCalledWith(2, 'abc123', {
        headers: { Authorization: 'Bearer token-abc' },
        params: { query: { accept: true } },
      });
      expect(result).toEqual({ itemId: 'gpt-4o' });
      expect(deploymentsService.invalidateListCache).toHaveBeenCalledWith(
        'user-sub-1',
      );
      expect(toolsetsService.invalidateListCache).toHaveBeenCalledWith(
        'user-sub-1',
      );
    });

    it('throws BadGatewayException when DIAL Core returns no shared resource', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(okResponse({ id: 'abc123', resources: [] }));

      await expect(
        service.acceptInvitation('token', 'abc123', 'user-sub-1', 'bucket-1'),
      ).rejects.toThrow(BadGatewayException);
    });

    it('throws NotFoundException on upstream 404', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(errResponse(404));

      await expect(
        service.acceptInvitation('token', 'missing', 'user-sub-1', 'bucket-1'),
      ).rejects.toThrow(NotFoundException);
    });

    it('tags an expired or missing invitation with the shareInvitationNotFound code', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(errResponse(404));

      const error = await service
        .acceptInvitation('token', 'expired', 'user-sub-1', 'bucket-1')
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(NotFoundException);
      expect((error as NotFoundException).getResponse()).toMatchObject({
        code: ShareInvitationErrorCode.NotFound,
      });
    });

    it('tags an invitation that expires between peek and accept with the shareInvitationNotFound code', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      )
        .mockResolvedValueOnce(
          okResponse({ id: 'abc123', resources: [{ url: 'gpt-4o' }] }),
        )
        .mockResolvedValueOnce({
          error: 'Invitation abc123 is not found',
          response: { status: 404 } as Response,
        } as never);

      const error = await service
        .acceptInvitation('token', 'abc123', 'user-sub-1', 'bucket-1')
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(NotFoundException);
      expect((error as NotFoundException).getResponse()).toMatchObject({
        code: ShareInvitationErrorCode.NotFound,
      });
    });

    it('tags an accept over the accepted-users limit with its code and the shared conversation title', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      )
        .mockResolvedValueOnce(
          okResponse({
            id: 'abc123',
            resources: [
              { url: 'conversations/owner-bucket/gpt-4o__Quarterly%20plan' },
            ],
          }),
        )
        .mockResolvedValueOnce({
          error:
            'Limit is exceeded on the number of accepted users for the invitation: abc123',
          response: { status: 400 } as Response,
        } as never);

      const error = await service
        .acceptInvitation('token', 'abc123', 'user-sub-1', 'bucket-1')
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        code: ShareInvitationErrorCode.AcceptedUsersLimitReached,
        itemName: 'Quarterly plan',
      });
    });

    it('omits itemName from the accepted-users limit error when the shared item is not a conversation', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      )
        .mockResolvedValueOnce(
          okResponse({ id: 'abc123', resources: [{ url: 'gpt-4o' }] }),
        )
        .mockResolvedValueOnce({
          error:
            'Limit is exceeded on the number of accepted users for the resource: gpt-4o',
          response: { status: 400 } as Response,
        } as never);

      const error = await service
        .acceptInvitation('token', 'abc123', 'user-sub-1', 'bucket-1')
        .catch((err: unknown) => err);

      const body = (error as BadRequestException).getResponse();
      expect(body).toMatchObject({
        code: ShareInvitationErrorCode.AcceptedUsersLimitReached,
      });
      expect(body).not.toHaveProperty('itemName');
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockRejectedValue(new TypeError('fetch failed'));

      await expect(
        service.acceptInvitation('token', 'abc123', 'user-sub-1', 'bucket-1'),
      ).rejects.toThrow(ServiceUnavailableException);
    });

    it('treats a 400 "already belong to you" accept error as success instead of throwing', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      )
        .mockResolvedValueOnce(
          okResponse({ id: 'abc123', resources: [{ url: 'gpt-4o' }] }),
        )
        .mockResolvedValueOnce({
          error: 'Resource gpt-4o already belong to you',
          response: { status: 400 } as Response,
        } as never);

      const result = await service.acceptInvitation(
        'token',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(result).toEqual({ itemId: 'gpt-4o' });
    });

    it('still throws BadRequestException for a 400 accept error unrelated to already owning the resource', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      )
        .mockResolvedValueOnce(
          okResponse({ id: 'abc123', resources: [{ url: 'gpt-4o' }] }),
        )
        .mockResolvedValueOnce({
          error: 'Invitation has expired',
          response: { status: 400 } as Response,
        } as never);

      await expect(
        service.acceptInvitation('token', 'abc123', 'user-sub-1', 'bucket-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('returns sharedToolset for a toolsets/-prefixed itemId, without calling resolveDeploymentItem', async () => {
      const { service, deploymentsService, toolsetsService } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(
        okResponse({
          id: 'abc123',
          resources: [{ url: 'toolsets/b/search__0.0.1' }],
        }),
      );
      const sharedToolset = { id: 'toolsets/b/search__0.0.1', toolset: 'x' };
      vi.mocked(toolsetsService.resolveToolsetItem).mockResolvedValue(
        sharedToolset as never,
      );

      const result = await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(result).toEqual({
        itemId: 'toolsets/b/search__0.0.1',
        sharedToolset,
      });
      expect(toolsetsService.resolveToolsetItem).toHaveBeenCalledWith(
        'user-sub-1',
        'token-abc',
        'toolsets/b/search__0.0.1',
      );
      expect(deploymentsService.resolveDeploymentItem).not.toHaveBeenCalled();
    });

    it('returns sharedSkill for a skills/-prefixed itemId, without calling resolveDeploymentItem or resolveToolsetItem', async () => {
      const {
        service,
        deploymentsService,
        toolsetsService,
        skillsLookupService,
      } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(
        okResponse({
          id: 'abc123',
          resources: [{ url: 'skills/owner-bucket/team-a/docs-helper' }],
        }),
      );
      const sharedSkill = {
        name: 'docs-helper',
        path: 'team-a/docs-helper',
        url: 'skills/owner-bucket/team-a/docs-helper',
        bucket: 'owner-bucket',
        nodeType: 'item',
      };
      vi.mocked(skillsLookupService.resolveSkillItem).mockResolvedValue(
        sharedSkill as never,
      );

      const result = await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(result).toEqual({
        itemId: 'skills/owner-bucket/team-a/docs-helper',
        sharedSkill,
      });
      expect(skillsLookupService.resolveSkillItem).toHaveBeenCalledWith(
        'skills/owner-bucket/team-a/docs-helper',
        'token-abc',
        'bucket-1',
        undefined,
      );
      expect(deploymentsService.resolveDeploymentItem).not.toHaveBeenCalled();
      expect(toolsetsService.resolveToolsetItem).not.toHaveBeenCalled();
    });

    /*
     * The invitation's own grant is what decides whether the recipient may
     * edit the skill, so it has to reach the lookup that builds the
     * post-accept summary — otherwise an edit-share resolves with `canEdit`
     * unset and the catalog renders it read-only ([#8839](https://github.com/epam/ai-dial-chat/issues/8839)).
     */
    it('forwards the invited skill resource permissions to resolveSkillItem', async () => {
      const { service, skillsLookupService } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(
        okResponse({
          id: 'abc123',
          resources: [
            {
              url: 'skills/owner-bucket/team-a/docs-helper',
              permissions: ['READ', 'WRITE'],
            },
          ],
        }),
      );

      await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(skillsLookupService.resolveSkillItem).toHaveBeenCalledWith(
        'skills/owner-bucket/team-a/docs-helper',
        'token-abc',
        'bucket-1',
        ['READ', 'WRITE'],
      );
    });

    it('returns sharedDeployment for an applications/-prefixed itemId', async () => {
      const { service, deploymentsService } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(
        okResponse({
          id: 'abc123',
          resources: [{ url: 'applications/b/my-app__1.0' }],
        }),
      );
      const sharedDeployment = {
        id: 'applications/b/my-app__1.0',
        type: 'application',
      };
      vi.mocked(deploymentsService.resolveDeploymentItem).mockResolvedValue(
        sharedDeployment as never,
      );

      const result = await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(result).toEqual({
        itemId: 'applications/b/my-app__1.0',
        sharedDeployment,
      });
      expect(deploymentsService.resolveDeploymentItem).toHaveBeenCalledWith(
        'applications/b/my-app__1.0',
        'token-abc',
        'bucket-1',
      );
    });

    it('falls back to resolveToolsetItem for an ambiguous id when resolveDeploymentItem finds nothing', async () => {
      const { service, deploymentsService, toolsetsService } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(
        okResponse({
          id: 'abc123',
          resources: [{ url: 'root-toolset-copy' }],
        }),
      );
      vi.mocked(deploymentsService.resolveDeploymentItem).mockResolvedValue(
        null,
      );
      const sharedToolset = { id: 'root-toolset-copy', toolset: 'x' };
      vi.mocked(toolsetsService.resolveToolsetItem).mockResolvedValue(
        sharedToolset as never,
      );

      const result = await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(result).toEqual({
        itemId: 'root-toolset-copy',
        sharedToolset,
      });
    });

    it('omits both sharedDeployment and sharedToolset when nothing resolves', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(
        okResponse({ id: 'abc123', resources: [{ url: 'unknown-id' }] }),
      );

      const result = await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(result).toEqual({ itemId: 'unknown-id' });
    });

    it('decodes a prompt itemId back to the catalog id form the frontend matches on', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(
        okResponse({
          id: 'abc123',
          resources: [{ url: 'prompts/owner-bucket/Work/tone%20of%20voice' }],
        }),
      );

      const result = await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(result).toEqual({
        itemId: 'prompts/owner-bucket/Work/tone of voice',
      });
    });

    it('still succeeds with only itemId when summary resolution throws', async () => {
      const { service, deploymentsService } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'getInvitation',
      ).mockResolvedValue(
        okResponse({ id: 'abc123', resources: [{ url: 'gpt-4o' }] }),
      );
      vi.mocked(deploymentsService.resolveDeploymentItem).mockRejectedValue(
        new Error('upstream boom'),
      );

      const result = await service.acceptInvitation(
        'token-abc',
        'abc123',
        'user-sub-1',
        'bucket-1',
      );

      expect(result).toEqual({ itemId: 'gpt-4o' });
    });
  });
});
