import { HttpStatus } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ShareAccess } from '../../dto/create-share-link.dto';
import {
  errResponse,
  makeService,
  okResponse,
} from './share-invitation.fixtures';

describe('ShareInvitationService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('createShareLink — application attached prompts', () => {
    it('shares a dial-prompt skill referenced by a quick app alongside the app', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_properties: {
            skills: [
              { type: 'dial-prompt', url: 'prompts/owner-bucket/My prompt' },
            ],
          },
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/My%20App__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(dialClient.client.getCustomApplication).toHaveBeenCalledWith(
        'owner-bucket',
        'My%20App__1.0',
        { headers: { Authorization: 'Bearer token-abc' } },
      );
      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/My%20App__1.0',
              permissions: ['READ'],
            },
            {
              url: 'prompts/owner-bucket/My%20prompt',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('shares each unique dial-prompt skill once, ignoring non-prompt skills', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_properties: {
            skills: [
              { type: 'dial-prompt', url: 'prompts/owner-bucket/first' },
              { type: 'dial-prompt', url: 'prompts/owner-bucket/first' },
              { type: 'dial-prompt', url: 'prompts/owner-bucket/second' },
              { type: 'custom', content: 'inline system prompt' },
            ],
          },
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View, ShareAccess.Edit],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ', 'WRITE'],
            },
            {
              url: 'prompts/owner-bucket/first',
              permissions: ['READ', 'WRITE'],
            },
            {
              url: 'prompts/owner-bucket/second',
              permissions: ['READ', 'WRITE'],
            },
          ],
        },
      });
    });

    it('drops a referenced prompt left in a different private bucket than the app', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_properties: {
            skills: [
              { type: 'dial-prompt', url: 'prompts/owner-bucket/mine' },
              {
                type: 'dial-prompt',
                url: 'prompts/other-user-bucket/theirs',
              },
            ],
          },
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ'],
            },
            {
              url: 'prompts/owner-bucket/mine',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('excludes a referenced prompt in the public/organization bucket', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_properties: {
            skills: [
              { type: 'dial-prompt', url: 'prompts/owner-bucket/mine' },
              { type: 'dial-prompt', url: 'prompts/public/shared' },
            ],
          },
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ'],
            },
            {
              url: 'prompts/owner-bucket/mine',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('shares the uploaded icon of a quick app alongside the app and its prompts', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          iconUrl: 'files/owner-bucket/icons/app%20icon.png',
          application_properties: {
            skills: [{ type: 'dial-prompt', url: 'prompts/owner-bucket/mine' }],
          },
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ'],
            },
            {
              url: 'prompts/owner-bucket/mine',
              permissions: ['READ'],
            },
            {
              url: 'files/owner-bucket/icons/app%20icon.png',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('excludes an icon that is not in the app bucket or is not a DIAL file', async () => {
      const { service, dialClient } = makeService();
      const getApp = vi.spyOn(dialClient.client, 'getCustomApplication');
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      for (const iconUrl of [
        'files/public/icons/app.png',
        'files/other-bucket/icons/app.png',
        'https://example.com/app.png',
        'app-theme-icon.svg',
      ]) {
        getApp.mockResolvedValueOnce(okResponse({ iconUrl }));

        await service.createShareLink(
          'token-abc',
          'session-bucket',
          {
            itemId: 'applications/owner-bucket/my-app__1.0',
            access: [ShareAccess.View],
          },
          'user-sub',
        );

        expect(shareSpy).toHaveBeenLastCalledWith({
          headers: { Authorization: 'Bearer token-abc' },
          body: {
            invitationType: 'LINK',
            resources: [
              {
                url: 'applications/owner-bucket/my-app__1.0',
                permissions: ['READ'],
              },
            ],
          },
        });
      }
    });

    it('keeps a referenced prompt whose bucket segment is percent-encoded', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_properties: {
            skills: [
              {
                type: 'dial-prompt',
                url: 'prompts/my%20bucket/my-prompt',
              },
            ],
          },
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/my%20bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/my%20bucket/my-app__1.0',
              permissions: ['READ'],
            },
            {
              url: 'prompts/my%20bucket/my-prompt',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('shares no related resources when the app has no dial-prompt skills', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_properties: {
            orchestrator: {
              system_prompt: { type: 'custom', variables: {}, content: '' },
            },
            skills: [],
            contexts: [],
            tool_sets: [],
          },
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('shares no related resources when the app has no application_properties', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({}),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(dialClient.client.getCustomApplication).toHaveBeenCalledOnce();
      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('grants a prompt named by a dial-prompt skill and by the schema once, encoded', async () => {
      const { service, dialClient, dependencyResolver } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_type_schema_id: 'https://schema/quick',
          application_properties: {
            skills: [
              {
                type: 'dial-prompt',
                url: 'prompts/owner-bucket/My%20prompt',
              },
            ],
          },
        }),
      );
      vi.mocked(dependencyResolver.resolveFromValues).mockResolvedValue([
        {
          id: 'prompts/owner-bucket/My prompt',
          name: 'My prompt',
          type: 'prompt' as never,
          location: '',
        },
      ]);
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      const result = await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(dependencyResolver.resolveFromValues).toHaveBeenCalledWith(
        { accessToken: 'token-abc', userSub: 'user-sub' },
        'https://schema/quick',
        expect.any(Object),
        { includeDialFile: true },
      );
      expect(shareSpy.mock.calls[0][0].body.resources).toEqual([
        {
          url: 'applications/owner-bucket/my-app__1.0',
          permissions: ['READ'],
        },
        {
          url: 'prompts/owner-bucket/My%20prompt',
          permissions: ['READ'],
        },
      ]);
      expect(result.dependencies?.shared).toHaveLength(1);
    });

    it('does not send an icon that is also a schema file, and lists the file as shared', async () => {
      const { service, dialClient, dependencyResolver } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_type_schema_id: 'https://schema/quick',
          application_properties: {},
          iconUrl: 'files/owner-bucket/icons/app%20icon.png',
        }),
      );
      vi.mocked(dependencyResolver.resolveFromValues).mockResolvedValue([
        {
          id: 'files/owner-bucket/icons/app icon.png',
          name: 'app icon.png',
          type: 'file' as never,
          location: 'icons',
        },
      ]);
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      const result = await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy.mock.calls[0][0].body.resources).toEqual([
        {
          url: 'applications/owner-bucket/my-app__1.0',
          permissions: ['READ'],
        },
      ]);
      expect(result.dependencies?.shared.map(({ type }) => type)).toEqual([
        'file',
      ]);
    });

    it('reports a prompt in another private bucket as not owned and a public one in neither list', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse({
          application_properties: {
            skills: [
              { type: 'dial-prompt', url: 'prompts/other-user-bucket/theirs' },
              { type: 'dial-prompt', url: 'prompts/public/shared' },
            ],
          },
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      const result = await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy.mock.calls[0][0].body.resources).toHaveLength(1);
      expect(result.dependencies).toEqual({
        isComplete: true,
        shared: [],
        notShared: [
          {
            dependency: expect.objectContaining({
              id: 'prompts/other-user-bucket/theirs',
            }),
            reason: 'notOwned',
          },
        ],
        hasUnexpandedApplications: false,
      });
    });

    it('shares the app alone when the application pre-read rejects, without blocking the share', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockRejectedValue(
        new TypeError('network error'),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      const result = await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledOnce();
      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ'],
            },
          ],
        },
      });
      expect(result.url).toBe(
        'https://example.com/catalog/shared/app?item=applications%2Fowner-bucket%2Fmy-app__1.0',
      );
      expect(result.dependencies).toEqual({
        isComplete: false,
        shared: [],
        notShared: [],
        hasUnexpandedApplications: false,
      });
    });

    it('shares the app alone when the application pre-read returns an upstream error, without blocking the share', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        errResponse(HttpStatus.NOT_FOUND),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      const result = await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledOnce();
      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ'],
            },
          ],
        },
      });
      expect(result.url).toBe(
        'https://example.com/catalog/shared/app?item=applications%2Fowner-bucket%2Fmy-app__1.0',
      );
      expect(result.dependencies).toEqual({
        isComplete: false,
        shared: [],
        notShared: [],
        hasUnexpandedApplications: false,
      });
    });

    it('shares no related resources when the application lookup returns no data', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getCustomApplication').mockResolvedValue(
        okResponse(null),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/app' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'applications/owner-bucket/my-app__1.0',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(shareSpy).toHaveBeenCalledOnce();
      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'applications/owner-bucket/my-app__1.0',
              permissions: ['READ'],
            },
          ],
        },
      });
    });
  });
});
