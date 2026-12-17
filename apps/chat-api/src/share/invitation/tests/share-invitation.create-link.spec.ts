import {
  BadGatewayException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationErrorCode } from '../../../conversations/types/conversation-error-code.enum';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ShareAccess } from '../../dto/create-share-link.dto';
import {
  DAY_MS,
  errResponse,
  makeService,
  okResponse,
} from './share-invitation.fixtures';

describe('ShareInvitationService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('createShareLink', () => {
    it('maps a successful DIAL Core response to ShareLinkResponseDto', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'shareResource',
      ).mockResolvedValue(
        okResponse({ invitationLink: '/v1/invitations/abc123' }),
      );

      const result = await service.createShareLink(
        'token-abc',
        'my-bucket',
        {
          itemId: 'gpt-4o',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(result).toEqual({
        url: 'https://example.com/catalog/shared/abc123',
        expiresInDays: 3,
        expiresInHours: 72,
        access: [ShareAccess.View],
      });
    });

    it('builds the frontend invitation URL from an absolute DIAL Core link', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'shareResource',
      ).mockResolvedValue(
        okResponse({ invitationLink: 'https://dial-core/invite/abc' }),
      );

      const result = await service.createShareLink(
        'token-abc',
        'my-bucket',
        {
          itemId: 'gpt-4o',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(result.url).toBe('https://example.com/catalog/shared/abc');
    });

    it('forwards the Authorization header and requested permissions to DIAL Core', async () => {
      const { service } = makeService();
      const spy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'shareResource',
        )
        .mockResolvedValue(okResponse({ invitationLink: '/invite/abc' }));

      await service.createShareLink(
        'my-token',
        'my-bucket',
        {
          itemId: 'my-app-id',
          access: [ShareAccess.View, ShareAccess.Edit],
        },
        'user-sub',
      );

      expect(spy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer my-token' },
        body: {
          invitationType: 'LINK',
          resources: [{ url: 'my-app-id', permissions: ['READ', 'WRITE'] }],
        },
      });
    });

    /*
     * Regression: `itemId` is a resource's public id, kept unencoded and
     * human-readable end to end (see `buildPromptId`), but DIAL Core's own
     * `shareResource` expects a percent-encoded resource url — sending the
     * raw id straight through used to 400 for any name containing a space.
     */
    it('percent-encodes a resource id containing spaces before sending it to DIAL Core', async () => {
      const { service } = makeService();
      const spy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'shareResource',
        )
        .mockResolvedValue(okResponse({ invitationLink: '/invite/abc' }));

      await service.createShareLink(
        'my-token',
        'my-bucket',
        {
          itemId: 'prompts/owner-bucket/Work/AI/tone of voice',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(spy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer my-token' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'prompts/owner-bucket/Work/AI/tone%20of%20voice',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('routes conversation itemIds to the conversation accept-invitation path', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'shareResource',
      ).mockResolvedValue(
        okResponse({ invitationLink: '/v1/invitations/conv-abc' }),
      );

      const result = await service.createShareLink(
        'token-abc',
        'my-bucket',
        {
          itemId: 'conversations/bucket/my-chat.json',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(result.url).toBe(
        'https://example.com/conversations/shared/conv-abc',
      );
      expect(dialClient.client.getConversation).toHaveBeenCalledWith(
        'bucket',
        'my-chat.json',
        { headers: { Authorization: 'Bearer token-abc' } },
      );
    });

    it('shares a conversation whose model id contains a colon with the canonical id unchanged', async () => {
      const { service, dialClient } = makeService();
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(
          okResponse({ invitationLink: '/v1/invitations/conv-abc' }),
        );
      const itemId =
        'conversations/owner-bucket/anthropic.claude-haiku-4-5-20251001-v1:0__hi__ace3d220-6bf9-4774-afe7-9d641a3de401';

      const result = await service.createShareLink(
        'token-abc',
        'my-bucket',
        {
          itemId,
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(dialClient.client.getConversation).toHaveBeenCalledWith(
        'owner-bucket',
        'anthropic.claude-haiku-4-5-20251001-v1%3A0__hi__ace3d220-6bf9-4774-afe7-9d641a3de401',
        { headers: { Authorization: 'Bearer token-abc' } },
      );
      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [{ url: itemId, permissions: ['READ'] }],
        },
      });
      expect(result.url).toBe(
        'https://example.com/conversations/shared/conv-abc',
      );
    });

    it('shares unique DIAL file attachments referenced by a conversation', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({
          messages: [
            {
              custom_content: {
                attachments: [
                  { url: 'files/owner-bucket/report.pdf' },
                  { url: 'https://example.com/public.pdf' },
                  { data: 'aW5saW5l' },
                ],
                annotations: [
                  {
                    body: {
                      source: {
                        attachment: {
                          url: 'files/owner-bucket/citation.pdf',
                        },
                      },
                    },
                  },
                ],
              },
            },
            {
              custom_content: {
                attachments: [
                  { url: 'files/owner-bucket/report.pdf' },
                  {
                    reference_url: 'files/owner-bucket/source.pdf#page=2',
                  },
                ],
                stages: [
                  {
                    attachments: [{ url: 'files/owner-bucket/generated.csv' }],
                  },
                ],
              },
            },
          ],
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'conversations/owner-bucket/Planning/My%20conversation.json',
          access: [ShareAccess.View, ShareAccess.Edit],
        },
        'user-sub',
      );

      expect(dialClient.client.getConversation).toHaveBeenCalledWith(
        'owner-bucket',
        'Planning/My%20conversation.json',
        { headers: { Authorization: 'Bearer token-abc' } },
      );
      expect(shareSpy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'conversations/owner-bucket/Planning/My%20conversation.json',
              permissions: ['READ', 'WRITE'],
            },
            {
              url: 'files/owner-bucket/report.pdf',
              permissions: ['READ', 'WRITE'],
            },
            {
              url: 'files/owner-bucket/citation.pdf',
              permissions: ['READ', 'WRITE'],
            },
            {
              url: 'files/owner-bucket/source.pdf',
              permissions: ['READ', 'WRITE'],
            },
            {
              url: 'files/owner-bucket/generated.csv',
              permissions: ['READ', 'WRITE'],
            },
          ],
        },
      });
    });

    it('excludes a related file left in a different bucket than the conversation', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({
          messages: [
            {
              custom_content: {
                attachments: [
                  { url: 'files/owner-bucket/report.pdf' },
                  { url: 'files/original-owner-bucket/shared-in.pdf' },
                ],
              },
            },
          ],
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

      const result = await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'conversations/owner-bucket/my-chat.json',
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
              url: 'conversations/owner-bucket/my-chat.json',
              permissions: ['READ'],
            },
            {
              url: 'files/owner-bucket/report.pdf',
              permissions: ['READ'],
            },
          ],
        },
      });
      expect(result.dependencies).toEqual({
        isComplete: true,
        shared: [
          expect.objectContaining({ id: 'files/owner-bucket/report.pdf' }),
        ],
        notShared: [
          {
            dependency: expect.objectContaining({
              id: 'files/original-owner-bucket/shared-in.pdf',
              type: 'file',
            }),
            reason: 'notOwned',
          },
        ],
        hasUnexpandedApplications: false,
      });
    });

    it('shares a generated file with a space in its name once, encoded, after the conversation', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({
          messages: [
            {
              custom_content: {
                stages: [
                  {
                    attachments: [{ url: 'files/owner-bucket/my report.pdf' }],
                  },
                ],
                attachments: [
                  { url: 'files/owner-bucket/my%20report.pdf' },
                  { url: 'files/other-bucket/their report.pdf' },
                ],
              },
            },
          ],
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

      await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'conversations/owner-bucket/my-chat.json',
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
              url: 'conversations/owner-bucket/my-chat.json',
              permissions: ['READ'],
            },
            {
              url: 'files/owner-bucket/my%20report.pdf',
              permissions: ['READ'],
            },
          ],
        },
      });
    });

    it('excludes a related file in the public/organization bucket', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({
          messages: [
            {
              custom_content: {
                attachments: [
                  { url: 'files/owner-bucket/report.pdf' },
                  { url: 'files/public/template.pdf' },
                ],
              },
            },
          ],
        }),
      );
      const shareSpy = vi
        .spyOn(dialClient.client, 'shareResource')
        .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

      const result = await service.createShareLink(
        'token-abc',
        'session-bucket',
        {
          itemId: 'conversations/owner-bucket/my-chat.json',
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
              url: 'conversations/owner-bucket/my-chat.json',
              permissions: ['READ'],
            },
            {
              url: 'files/owner-bucket/report.pdf',
              permissions: ['READ'],
            },
          ],
        },
      });
      expect(result.dependencies).toEqual({
        isComplete: true,
        shared: [
          expect.objectContaining({ id: 'files/owner-bucket/report.pdf' }),
        ],
        notShared: [],
        hasUnexpandedApplications: false,
      });
    });

    describe('conversation dependencies', () => {
      const CONVERSATION_ID = 'conversations/owner-bucket/my-chat.json';
      const conversationWithDependencies = {
        model: { id: 'applications/owner-bucket/Agent__1.0.0' },
        selectedAddons: ['toolsets/owner-bucket/Search__1.0.0'],
        messages: [
          {
            custom_content: {
              attachments: [{ url: 'files/owner-bucket/report.pdf' }],
              skills: [{ url: 'skills/owner-bucket/Docs' }],
            },
          },
        ],
      };

      const share = async (access: ShareAccess[]) => {
        const harness = makeService();
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse(conversationWithDependencies),
        );
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));
        const result = await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: CONVERSATION_ID, access },
          'user-sub',
        );
        return { ...harness, shareSpy, result };
      };

      it('grants its files, application, toolset and skill with the conversation first', async () => {
        const { shareSpy, result } = await share([ShareAccess.View]);

        expect(shareSpy).toHaveBeenCalledWith({
          headers: { Authorization: 'Bearer token-abc' },
          body: {
            invitationType: 'LINK',
            resources: [
              { url: CONVERSATION_ID, permissions: ['READ'] },
              { url: 'files/owner-bucket/report.pdf', permissions: ['READ'] },
              {
                url: 'applications/owner-bucket/Agent__1.0.0',
                permissions: ['READ'],
              },
              {
                url: 'toolsets/owner-bucket/Search__1.0.0',
                permissions: ['READ'],
              },
              { url: 'skills/owner-bucket/Docs', permissions: ['READ'] },
            ],
          },
        });
        expect(result.dependencies).toEqual({
          isComplete: true,
          shared: [
            expect.objectContaining({ type: 'file' }),
            expect.objectContaining({ type: 'application' }),
            expect.objectContaining({ type: 'toolset' }),
            expect.objectContaining({ type: 'skill' }),
          ],
          notShared: [],
          hasUnexpandedApplications: false,
        });
      });

      it('gives the application, toolset and skill READ only when edit is named', async () => {
        const { shareSpy } = await share([ShareAccess.View, ShareAccess.Edit]);

        const [{ body }] = shareSpy.mock.calls[0] as [
          { body: { resources: { url: string; permissions: string[] }[] } },
        ];
        const byPrefix = (prefix: string) =>
          body.resources.find(({ url }) => url.startsWith(prefix));
        expect(byPrefix('conversations/')?.permissions).toEqual([
          'READ',
          'WRITE',
        ]);
        for (const prefix of ['applications/', 'toolsets/', 'skills/']) {
          expect(byPrefix(prefix)?.permissions).toEqual(['READ']);
        }
      });

      it('shares only the conversation and its own attachments when includeDependencies is false', async () => {
        const harness = makeService();
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse(conversationWithDependencies),
        );
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

        const result = await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          {
            itemId: CONVERSATION_ID,
            access: [ShareAccess.View],
            includeDependencies: false,
          },
          'user-sub',
        );

        expect(shareSpy).toHaveBeenCalledWith({
          headers: { Authorization: 'Bearer token-abc' },
          body: {
            invitationType: 'LINK',
            resources: [
              { url: CONVERSATION_ID, permissions: ['READ'] },
              { url: 'files/owner-bucket/report.pdf', permissions: ['READ'] },
            ],
          },
        });
        expect(
          harness.dialClient.client.getCustomApplication,
        ).not.toHaveBeenCalled();
        expect(result.dependencies).toEqual({
          isComplete: true,
          shared: [
            expect.objectContaining({ id: 'files/owner-bucket/report.pdf' }),
          ],
          notShared: [],
          hasUnexpandedApplications: false,
        });
      });

      it('never lets a url with a dot segment from a reader reach DIAL Core, neither to read nor to share', async () => {
        const harness = makeService();
        const AGENT = 'applications/owner-bucket/Agent__1.0.0';
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse({
            model: { id: AGENT },
            selectedAddons: [
              'applications/owner-bucket/../../x',
              'toolsets/owner-bucket/%2e%2e/%2e%2e/y',
            ],
            messages: [
              {
                custom_content: {
                  attachments: [
                    { url: 'files/owner-bucket/../other/report.pdf' },
                    { url: 'files/owner-bucket/mine.pdf' },
                  ],
                },
              },
            ],
          }),
        );
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockResolvedValue(
          okResponse({
            application_type_schema_id: 'https://schema/quick',
            iconUrl: 'files/owner-bucket/%2e%2e/icon.png',
            application_properties: {},
          }),
        );
        vi.mocked(
          harness.dependencyResolver.resolveFromValues,
        ).mockResolvedValue([
          {
            id: 'toolsets/owner-bucket/../../secret',
            name: 'secret',
            type: 'toolset' as never,
            location: '',
          },
          {
            id: 'toolsets/owner-bucket/Search__1.0.0',
            name: 'Search',
            type: 'toolset' as never,
            location: '',
          },
        ]);
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

        await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: CONVERSATION_ID, access: [ShareAccess.View] },
          'user-sub',
        );

        const [{ body }] = shareSpy.mock.calls[0] as [
          { body: { resources: { url: string }[] } },
        ];
        expect(body.resources.map(({ url }) => url)).toEqual([
          CONVERSATION_ID,
          'files/owner-bucket/mine.pdf',
          AGENT,
          'toolsets/owner-bucket/Search__1.0.0',
        ]);
        expect(
          vi
            .mocked(harness.dialClient.client.getCustomApplication)
            .mock.calls.map(([, path]) => path),
        ).toEqual(['Agent__1.0.0']);
      });

      it('leaves out a dependency application that was deleted, reports it and still creates the link', async () => {
        const harness = makeService();
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse(conversationWithDependencies),
        );
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockResolvedValue(errResponse(404));
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

        const result = await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: CONVERSATION_ID, access: [ShareAccess.View] },
          'user-sub',
        );

        expect(shareSpy).toHaveBeenCalledOnce();
        expect(result.url).toBe(
          'https://example.com/conversations/shared/conv',
        );
        expect(result.dependencies?.notShared).toEqual([
          {
            dependency: expect.objectContaining({
              id: 'applications/owner-bucket/Agent__1.0.0',
            }),
            reason: 'unavailable',
          },
        ]);
        expect(result.dependencies?.isComplete).toBe(true);
        expect(result.dependencies?.shared.map(({ id }) => id)).not.toContain(
          'applications/owner-bucket/Agent__1.0.0',
        );
      });
    });

    describe('reads of the dependency applications', () => {
      const CONVERSATION_ID = 'conversations/owner-bucket/my-chat.json';
      const AGENT = 'applications/owner-bucket/Agent__1.0.0';
      const OTHER = 'applications/owner-bucket/Other__1.0.0';
      const NESTED = 'applications/owner-bucket/Nested__1.0.0';
      const ROOT = 'applications/owner-bucket/Root__1.0.0';
      const SCHEMA_APP = {
        application_type_schema_id: 'https://schema/quick',
        application_properties: {},
      };

      const nestedApplication = (id: string) => ({
        id,
        name: id.split('/').at(-1) ?? id,
        type: 'application' as never,
        location: '',
      });

      const makeHarness = (
        statusByPath: Record<string, number> = {},
        nested: string[] = [],
      ) => {
        const harness = makeService();
        vi.mocked(
          harness.dependencyResolver.resolveFromValues,
        ).mockResolvedValue(nested.map(nestedApplication));
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse({ model: { id: AGENT }, selectedAddons: [OTHER] }),
        );
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockImplementation((async (_bucket: string, path: string) => {
          const status = statusByPath[decodeURIComponent(path)];
          return status == null ? okResponse(SCHEMA_APP) : errResponse(status);
        }) as never);
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));
        const reads = (path: string) =>
          vi
            .mocked(harness.dialClient.client.getCustomApplication)
            .mock.calls.filter(([, readPath]) => readPath === path).length;
        return { ...harness, shareSpy, reads };
      };

      const shareConversation = (
        harness: ReturnType<typeof makeHarness>,
      ): Promise<unknown> =>
        harness.service
          .createShareLink(
            'token-abc',
            'session-bucket',
            { itemId: CONVERSATION_ID, access: [ShareAccess.View] },
            'user-sub',
          )
          .catch((err: unknown) => err);

      it('reads each first-level agent and each second-level application of a conversation once', async () => {
        const harness = makeHarness({}, [NESTED]);

        await shareConversation(harness);

        expect(harness.reads('Agent__1.0.0')).toBe(1);
        expect(harness.reads('Other__1.0.0')).toBe(1);
        expect(harness.reads('Nested__1.0.0')).toBe(1);
        expect(harness.shareSpy).toHaveBeenCalledOnce();
      });

      it('leaves out a first-level agent that is gone, after one read of each agent, and asks DIAL Core once', async () => {
        const harness = makeHarness({ 'Agent__1.0.0': 404 });

        const result = (await shareConversation(harness)) as {
          dependencies?: {
            notShared: { dependency: { id: string }; reason: string }[];
          };
        };

        expect(harness.reads('Agent__1.0.0')).toBe(1);
        expect(harness.reads('Other__1.0.0')).toBe(1);
        expect(harness.shareSpy).toHaveBeenCalledOnce();
        expect(
          result.dependencies?.notShared.map(({ dependency, reason }) => [
            dependency.id,
            reason,
          ]),
        ).toEqual([[AGENT, 'unavailable']]);
      });

      it('checks once more an agent whose read failed with a 500 and shares anyway', async () => {
        const harness = makeHarness({ 'Agent__1.0.0': 500 });

        const result = (await shareConversation(harness)) as {
          dependencies?: { isComplete: boolean };
        };

        expect(harness.reads('Agent__1.0.0')).toBe(2);
        expect(harness.reads('Other__1.0.0')).toBe(1);
        expect(harness.shareSpy).toHaveBeenCalledOnce();
        expect(result.dependencies?.isComplete).toBe(false);
      });

      it('reads the shared application once and each dependency application once', async () => {
        const harness = makeHarness({}, [AGENT, OTHER]);

        await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: ROOT, access: [ShareAccess.View] },
          'user-sub',
        );

        expect(harness.reads('Root__1.0.0')).toBe(1);
        expect(harness.reads('Agent__1.0.0')).toBe(1);
        expect(harness.reads('Other__1.0.0')).toBe(1);
      });

      /*
       * Regression: a dependency used by the sharer's other items must never
       * be writable (and so deletable) through a "Can edit" link.
       */
      it('gives the application READ and WRITE and every dependency READ only when edit is named', async () => {
        const harness = makeHarness({}, [
          'toolsets/owner-bucket/Search__1.0.0',
          'skills/owner-bucket/Docs',
          AGENT,
        ]);
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockResolvedValue(
          okResponse({
            ...SCHEMA_APP,
            iconUrl: 'files/owner-bucket/root.png',
            application_properties: {
              skills: [
                { type: 'dial-prompt', url: 'prompts/owner-bucket/Greeting' },
              ],
            },
          }),
        );

        await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: ROOT, access: [ShareAccess.View, ShareAccess.Edit] },
          'user-sub',
        );

        expect(harness.shareSpy).toHaveBeenCalledWith({
          headers: { Authorization: 'Bearer token-abc' },
          body: {
            invitationType: 'LINK',
            resources: [
              { url: ROOT, permissions: ['READ', 'WRITE'] },
              { url: 'prompts/owner-bucket/Greeting', permissions: ['READ'] },
              {
                url: 'toolsets/owner-bucket/Search__1.0.0',
                permissions: ['READ'],
              },
              { url: 'skills/owner-bucket/Docs', permissions: ['READ'] },
              { url: AGENT, permissions: ['READ'] },
              { url: 'files/owner-bucket/root.png', permissions: ['READ'] },
            ],
          },
        });
      });

      it('shares an application whose own read answers 404 without the dependency error', async () => {
        const harness = makeHarness({ 'Root__1.0.0': 404 });

        await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: ROOT, access: [ShareAccess.View] },
          'user-sub',
        );

        expect(harness.reads('Root__1.0.0')).toBe(1);
        expect(harness.shareSpy).toHaveBeenCalledWith({
          headers: { Authorization: 'Bearer token-abc' },
          body: {
            invitationType: 'LINK',
            resources: [{ url: ROOT, permissions: ['READ'] }],
          },
        });
      });
    });

    describe('conversation whose model is an agent with its own dependencies', () => {
      const CONVERSATION_ID = 'conversations/owner-bucket/my-chat.json';
      const AGENT = 'applications/owner-bucket/Agent__1.0.0';
      const OTHER = 'applications/owner-bucket/Other__1.0.0';

      const share = async (
        agents: Record<string, unknown>,
        access: ShareAccess[] = [ShareAccess.View],
        conversation: Record<string, unknown> = { model: { id: AGENT } },
      ) => {
        const harness = makeService();
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse(conversation),
        );
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockImplementation((async (_bucket: string, path: string) =>
          okResponse(agents[decodeURIComponent(path)] ?? {})) as never);
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));
        const result = await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: CONVERSATION_ID, access },
          'user-sub',
        );
        const [{ body }] = shareSpy.mock.calls[0] as [
          { body: { resources: { url: string; permissions: string[] }[] } },
        ];
        return { ...harness, result, resources: body.resources };
      };

      it('also grants the skill, toolset and file of the agent and its icon, all READ, and lists them', async () => {
        const harness = makeService();
        vi.mocked(
          harness.dependencyResolver.resolveFromValues,
        ).mockResolvedValue([
          {
            id: 'toolsets/owner-bucket/Search__1.0.0',
            name: 'Search',
            version: '1.0.0',
            type: 'toolset' as never,
            location: '',
          },
          {
            id: 'skills/owner-bucket/Docs',
            name: 'Docs',
            type: 'skill' as never,
            location: '',
          },
          {
            id: 'files/owner-bucket/uploads/a b.pdf',
            name: 'a b.pdf',
            type: 'file' as never,
            location: 'uploads',
          },
        ]);
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse({ model: { id: AGENT } }),
        );
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockResolvedValue(
          okResponse({
            application_type_schema_id: 'https://schema/quick',
            application_properties: {},
            iconUrl: 'files/owner-bucket/agent.png',
          }),
        );
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

        const result = await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          {
            itemId: CONVERSATION_ID,
            access: [ShareAccess.View, ShareAccess.Edit],
          },
          'user-sub',
        );

        expect(shareSpy).toHaveBeenCalledWith({
          headers: { Authorization: 'Bearer token-abc' },
          body: {
            invitationType: 'LINK',
            resources: [
              { url: CONVERSATION_ID, permissions: ['READ', 'WRITE'] },
              { url: AGENT, permissions: ['READ'] },
              {
                url: 'toolsets/owner-bucket/Search__1.0.0',
                permissions: ['READ'],
              },
              { url: 'skills/owner-bucket/Docs', permissions: ['READ'] },
              { url: 'files/owner-bucket/agent.png', permissions: ['READ'] },
            ],
          },
        });
        expect(result.dependencies?.shared.map(({ type }) => type)).toEqual([
          'application',
          'toolset',
          'skill',
          'file',
        ]);
        expect(result.dependencies?.hasUnexpandedApplications).toBe(false);
      });

      it('sends no url twice when two agents use the same toolset and the icon is a schema file', async () => {
        const harness = makeService();
        const toolset = {
          id: 'toolsets/owner-bucket/Search__1.0.0',
          name: 'Search',
          type: 'toolset' as never,
          location: '',
        };
        vi.mocked(
          harness.dependencyResolver.resolveFromValues,
        ).mockResolvedValue([
          toolset,
          {
            id: 'files/owner-bucket/icon.png',
            name: 'icon.png',
            type: 'file' as never,
            location: '',
          },
        ]);
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse({
            model: { id: AGENT },
            selectedAddons: [OTHER],
          }),
        );
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockResolvedValue(
          okResponse({
            application_type_schema_id: 'https://schema/quick',
            application_properties: {},
            iconUrl: 'files/owner-bucket/icon.png',
          }),
        );
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

        await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: CONVERSATION_ID, access: [ShareAccess.View] },
          'user-sub',
        );

        const [{ body }] = shareSpy.mock.calls[0] as [
          { body: { resources: { url: string }[] } },
        ];
        const urls = body.resources.map(({ url }) => url);
        expect(new Set(urls).size).toBe(urls.length);
        expect(urls).toEqual([
          CONVERSATION_ID,
          AGENT,
          OTHER,
          'toolsets/owner-bucket/Search__1.0.0',
        ]);
      });

      it('writes every url of the request in the form DIAL Core writes it, so a file named by an agent schema and attached to the chat is sent once', async () => {
        const harness = makeService();
        vi.mocked(
          harness.dependencyResolver.resolveFromValues,
        ).mockResolvedValue([
          {
            id: 'files/owner-bucket/Q%26A.pdf',
            name: 'Q&A.pdf',
            type: 'file' as never,
            location: '',
          },
          {
            id: 'files/owner-bucket/Report, final.pdf',
            name: 'Report, final.pdf',
            type: 'file' as never,
            location: '',
          },
        ]);
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse({
            model: { id: AGENT },
            messages: [
              {
                custom_content: {
                  attachments: [
                    { url: 'files/owner-bucket/Q&A.pdf' },
                    { url: 'files/owner-bucket/Report%2C%20final.pdf' },
                    { url: 'files/owner-bucket/Q4+Q1.pdf' },
                  ],
                },
              },
            ],
          }),
        );
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockResolvedValue(
          okResponse({
            application_type_schema_id: 'https://schema/quick',
            application_properties: {},
          }),
        );
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

        await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: CONVERSATION_ID, access: [ShareAccess.View] },
          'user-sub',
        );

        const [{ body }] = shareSpy.mock.calls[0] as [
          { body: { resources: { url: string }[] } },
        ];
        expect(body.resources.map(({ url }) => url)).toEqual([
          CONVERSATION_ID,
          'files/owner-bucket/Q&A.pdf',
          'files/owner-bucket/Report,%20final.pdf',
          'files/owner-bucket/Q4+Q1.pdf',
          AGENT,
        ]);
      });

      it('reads the dependencies of an agent in the sharer bucket only', async () => {
        const { dialClient } = await share({}, [ShareAccess.View], {
          model: { id: 'applications/other-bucket/Theirs__1.0.0' },
          selectedAddons: ['applications/public/Shared__1.0.0'],
        });

        expect(dialClient.client.getCustomApplication).not.toHaveBeenCalled();
      });

      it('answers isComplete false and keeps the agent when its read fails', async () => {
        const harness = makeService();
        vi.mocked(harness.dialClient.client.getConversation).mockResolvedValue(
          okResponse({ model: { id: AGENT } }),
        );
        vi.mocked(
          harness.dialClient.client.getCustomApplication,
        ).mockResolvedValue(errResponse(500));
        const shareSpy = vi
          .spyOn(harness.dialClient.client, 'shareResource')
          .mockResolvedValue(okResponse({ invitationLink: '/invite/conv' }));

        const result = await harness.service.createShareLink(
          'token-abc',
          'session-bucket',
          { itemId: CONVERSATION_ID, access: [ShareAccess.View] },
          'user-sub',
        );

        expect(result.dependencies).toMatchObject({
          isComplete: false,
          shared: [{ id: AGENT }],
        });
        expect(shareSpy).toHaveBeenCalledOnce();
      });
    });

    it('does not share partial resources when the conversation lookup rejects', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockRejectedValue(
        new TypeError('fetch failed'),
      );
      const shareSpy = vi.spyOn(dialClient.client, 'shareResource');

      await expect(
        service.createShareLink(
          'token-abc',
          'session-bucket',
          {
            itemId: 'conversations/owner-bucket/my-chat.json',
            access: [ShareAccess.View],
          },
          'user-sub',
        ),
      ).rejects.toThrow(ServiceUnavailableException);
      expect(shareSpy).not.toHaveBeenCalled();
    });

    it('does not share partial resources when the conversation lookup returns an upstream error', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        errResponse(404),
      );
      const shareSpy = vi.spyOn(dialClient.client, 'shareResource');

      await expect(
        service.createShareLink(
          'token-abc',
          'session-bucket',
          {
            itemId: 'conversations/owner-bucket/my-chat.json',
            access: [ShareAccess.View],
          },
          'user-sub',
        ),
      ).rejects.toThrow(NotFoundException);
      expect(shareSpy).not.toHaveBeenCalled();
    });

    it('does not share partial resources when the conversation lookup returns no data', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse(null),
      );
      const shareSpy = vi.spyOn(dialClient.client, 'shareResource');

      await expect(
        service.createShareLink(
          'token-abc',
          'session-bucket',
          {
            itemId: 'conversations/owner-bucket/my-chat.json',
            access: [ShareAccess.View],
          },
          'user-sub',
        ),
      ).rejects.toThrow(BadGatewayException);
      expect(shareSpy).not.toHaveBeenCalled();
    });

    it('refuses to share a conversation whose current model is hidden', async () => {
      const { service, dialClient, deploymentsService } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({
          model: { id: 'gpt-4o' },
          assistantModelId: 'nova-lite',
          messages: [],
        }),
      );
      vi.mocked(deploymentsService.resolveDeploymentItem).mockResolvedValue({
        id: 'nova-lite',
        isHidden: true,
      } as never);
      const shareSpy = vi.spyOn(dialClient.client, 'shareResource');

      const error = await service
        .createShareLink(
          'token-abc',
          'session-bucket',
          {
            itemId: 'conversations/owner-bucket/my-chat.json',
            access: [ShareAccess.View],
          },
          'user-sub',
        )
        .catch((err: unknown) => err);

      expect(deploymentsService.resolveDeploymentItem).toHaveBeenCalledWith(
        'nova-lite',
        'token-abc',
        'session-bucket',
      );
      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: ConversationErrorCode.ModelHidden,
      });
      expect(shareSpy).not.toHaveBeenCalled();
    });

    it('does not load related resources for a non-conversation item', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'shareResource').mockResolvedValue(
        okResponse({ invitationLink: '/invite/app' }),
      );

      await service.createShareLink(
        'token-abc',
        'my-bucket',
        {
          itemId: 'applications/my-bucket/my-app',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(dialClient.client.getConversation).not.toHaveBeenCalled();
    });

    it('creates a share link for a skills/{bucket}/{path} itemId', async () => {
      const { service } = makeService();
      const spy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'shareResource',
        )
        .mockResolvedValue(
          okResponse({ invitationLink: '/v1/invitations/skill-abc' }),
        );

      const result = await service.createShareLink(
        'token-abc',
        'my-bucket',
        {
          itemId: 'skills/owner-bucket/team-a/docs-helper',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(spy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'skills/owner-bucket/team-a/docs-helper',
              permissions: ['READ'],
            },
          ],
        },
      });
      expect(result.url).toBe('https://example.com/catalog/shared/skill-abc');
    });

    it('creates a share link for a full prompts/{bucket}/{path} itemId, unmodified', async () => {
      const { service, dialClient } = makeService();
      const spy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'shareResource',
        )
        .mockResolvedValue(okResponse({ invitationLink: '/invite/p1' }));

      const result = await service.createShareLink(
        'token-abc',
        'my-bucket',
        {
          itemId: 'prompts/my-bucket/Work/AI/summarize',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(spy).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          invitationType: 'LINK',
          resources: [
            {
              url: 'prompts/my-bucket/Work/AI/summarize',
              permissions: ['READ'],
            },
          ],
        },
      });
      /* Prompts live in the catalog, so they use the catalog accept route. */
      expect(result.url).toBe('https://example.com/catalog/shared/p1');
      expect(dialClient.client.getConversation).not.toHaveBeenCalled();
    });

    it('leaves any itemId untouched, with no per-kind qualification', async () => {
      const { service } = makeService();
      const spy = vi
        .spyOn(
          (service['dialClient'] as DialClientService).client,
          'shareResource',
        )
        .mockResolvedValue(okResponse({ invitationLink: '/invite/abc' }));

      await service.createShareLink(
        'token-abc',
        'my-bucket',
        {
          itemId: 'applications/other-bucket/my-app',
          access: [ShareAccess.View],
        },
        'user-sub',
      );

      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            resources: [
              {
                url: 'applications/other-bucket/my-app',
                permissions: ['READ'],
              },
            ],
          }),
        }),
      );
    });

    it('throws BadGatewayException when DIAL Core returns an empty invitation link', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'shareResource',
      ).mockResolvedValue(okResponse({}));

      await expect(
        service.createShareLink(
          'token',
          'my-bucket',
          {
            itemId: 'gpt-4o',
            access: [ShareAccess.View],
          },
          'user-sub',
        ),
      ).rejects.toThrow(BadGatewayException);
    });

    it('throws BadGatewayException on upstream 502', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'shareResource',
      ).mockResolvedValue(errResponse(502));

      await expect(
        service.createShareLink(
          'token',
          'my-bucket',
          {
            itemId: 'gpt-4o',
            access: [ShareAccess.View],
          },
          'user-sub',
        ),
      ).rejects.toThrow(BadGatewayException);
    });

    it('throws ServiceUnavailableException on network error', async () => {
      const { service } = makeService();
      vi.spyOn(
        (service['dialClient'] as DialClientService).client,
        'shareResource',
      ).mockRejectedValue(new TypeError('fetch failed'));

      await expect(
        service.createShareLink(
          'token',
          'my-bucket',
          {
            itemId: 'gpt-4o',
            access: [ShareAccess.View],
          },
          'user-sub',
        ),
      ).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('createShareLink — invitation expiry', () => {
    const NOW = 1_790_000_000_000;

    const setup = () => {
      const ctx = makeService();
      vi.spyOn(Date, 'now').mockReturnValue(NOW);
      vi.spyOn(ctx.dialClient.client, 'shareResource').mockResolvedValue(
        okResponse({ invitationLink: '/v1/invitations/abc123' }),
      );
      const warn = vi
        .spyOn(ctx.service['logger'], 'warn')
        .mockImplementation(() => undefined);
      const share = () =>
        ctx.service.createShareLink(
          'token-abc',
          'my-bucket',
          {
            itemId: 'gpt-4o',
            access: [ShareAccess.View],
          },
          'user-sub',
        );
      return { ...ctx, warn, share };
    };

    it("derives expiresInDays and expiresInHours from the invitation's expireAt", async () => {
      const { dialClient, share } = setup();
      vi.mocked(dialClient.client.getInvitation).mockResolvedValue(
        okResponse({ createdAt: NOW, expireAt: NOW + 7 * DAY_MS }),
      );

      await expect(share()).resolves.toEqual({
        url: 'https://example.com/catalog/shared/abc123',
        expiresInDays: 7,
        expiresInHours: 168,
        access: [ShareAccess.View],
      });
    });

    it('never sends accept when peeking the created invitation', async () => {
      const { dialClient, share } = setup();

      await share();

      expect(dialClient.client.getInvitation).toHaveBeenCalledOnce();
      expect(dialClient.client.getInvitation).toHaveBeenCalledWith('abc123', {
        headers: { Authorization: 'Bearer token-abc' },
      });
    });

    it('returns the link without an expiry when the peek rejects', async () => {
      const { dialClient, share, warn } = setup();
      vi.mocked(dialClient.client.getInvitation).mockRejectedValue(
        new TypeError('fetch failed'),
      );

      const result = await share();

      expect(result).toEqual({
        url: 'https://example.com/catalog/shared/abc123',
        access: [ShareAccess.View],
      });
      expect(result).not.toHaveProperty('expiresInDays');
      expect(result).not.toHaveProperty('expiresInHours');
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('invitationId=abc123'),
        expect.anything(),
      );
    });

    it('returns the link without an expiry when the peek returns an upstream error', async () => {
      const { dialClient, share, warn } = setup();
      vi.mocked(dialClient.client.getInvitation).mockResolvedValue(
        errResponse(404),
      );

      const result = await share();

      expect(result).not.toHaveProperty('expiresInDays');
      expect(result).not.toHaveProperty('expiresInHours');
      expect(result.url).toBe('https://example.com/catalog/shared/abc123');
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('status 404'));
    });

    it('returns the link without an expiry when expireAt is missing', async () => {
      const { dialClient, share, warn } = setup();
      vi.mocked(dialClient.client.getInvitation).mockResolvedValue(
        okResponse({ id: 'abc123', createdAt: NOW }),
      );

      const result = await share();

      expect(result).not.toHaveProperty('expiresInDays');
      expect(result).not.toHaveProperty('expiresInHours');
      expect(warn).toHaveBeenCalledOnce();
    });

    it('returns the link without an expiry when expireAt is already past', async () => {
      const { dialClient, share } = setup();
      vi.mocked(dialClient.client.getInvitation).mockResolvedValue(
        okResponse({ createdAt: NOW - 4 * DAY_MS, expireAt: NOW - DAY_MS }),
      );

      await expect(share()).resolves.not.toHaveProperty('expiresInDays');
    });

    it('does not peek when shareResource fails', async () => {
      const { dialClient, share } = setup();
      vi.mocked(dialClient.client.shareResource).mockResolvedValue(
        errResponse(502),
      );

      await expect(share()).rejects.toThrow(BadGatewayException);
      expect(dialClient.client.getInvitation).not.toHaveBeenCalled();
    });

    it('does not peek when DIAL Core returns an invalid invitation link', async () => {
      const { dialClient, share } = setup();
      vi.mocked(dialClient.client.shareResource).mockResolvedValue(
        okResponse({ invitationLink: '/' }),
      );

      await expect(share()).rejects.toThrow(BadGatewayException);
      expect(dialClient.client.getInvitation).not.toHaveBeenCalled();
    });
  });
});
