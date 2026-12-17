import {
  BadGatewayException,
  ConflictException,
  ForbiddenException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DialClientService } from '../../dial/dial-client.service';
import { PublishRuleFunction } from '../../publish/dto/publish-rule.dto';
import {
  ConversationPublishService,
  PUBLISH_WHILE_GENERATING_MESSAGE,
} from '../conversation-publish.service';
import { ConversationErrorCode } from '../types/conversation-error-code.enum';

const okResponse = (data: unknown) =>
  ({ data, response: { ok: true, status: 200 } as Response }) as never;

const errResponse = (status: number) =>
  ({ error: {}, response: { ok: false, status } as Response }) as never;

// `openapi-fetch` leaves `error` undefined when the error body is empty.
const emptyErrResponse = (status: number) =>
  ({ response: { ok: false, status } as Response }) as never;

const makeCacheManager = () => ({
  get: vi.fn(),
  set: vi.fn(),
  del: vi.fn(),
});

const makeService = () => {
  const dialClient = {
    client: {
      getConversation: vi.fn(),
      createPublication: vi.fn(),
      getPublication: vi.fn(),
      getPublications: vi.fn(),
    },
  } as unknown as DialClientService;
  const cacheManager = makeCacheManager();
  const deploymentsService = {
    resolveDeploymentItem: vi.fn().mockResolvedValue(null),
  };
  const attachmentsService = {
    buildAddResources: vi.fn().mockResolvedValue([]),
    buildDeleteResources: vi.fn().mockResolvedValue([]),
  };
  const service = new ConversationPublishService(
    dialClient,
    cacheManager as never,
    deploymentsService as never,
    attachmentsService as never,
    {} as never,
  );
  return {
    service,
    dialClient,
    cacheManager,
    deploymentsService,
    attachmentsService,
  };
};

describe('ConversationPublishService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe('publish', () => {
    it('re-fetches the conversation title and calls createPublication with an own-bucket sourceUrl/targetUrl', async () => {
      const { service, dialClient, cacheManager } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Q3 planning notes' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({
          createdAt: 1_700_000_000_000,
          author: 'Test User',
        }),
      );

      const result = await service.publish(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
        'Organization/Data Science/Shared chats',
        'Test User',
      );

      expect(dialClient.client.getConversation).toHaveBeenCalledWith(
        'bucket-123',
        'my-conversation-abc',
        { headers: { Authorization: 'Bearer token-abc' } },
      );
      expect(dialClient.client.createPublication).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: {
          name: 'Q3 planning notes',
          targetFolder: 'public/Organization/Data%20Science/Shared%20chats/',
          resources: [
            {
              action: 'ADD',
              sourceUrl: 'conversations/bucket-123/my-conversation-abc',
              targetUrl:
                'conversations/public/Organization/Data%20Science/Shared%20chats/my-conversation-abc',
            },
          ],
          displayAuthor: 'Test User',
        },
      });
      expect(result).toEqual({
        path: 'conversations/bucket-123/my-conversation-abc',
        folderPath: 'Organization/Data Science/Shared chats',
        publishedAt: new Date(1_700_000_000_000).toISOString(),
        publishedBy: 'Test User',
      });
      expect(cacheManager.del).toHaveBeenCalledWith(
        'conversation-publish-history:conversations/bucket-123/my-conversation-abc',
      );
    });

    /* Same round trip the catalog publish makes ([#8727](https://github.com/epam/ai-dial-chat/issues/8727)). */
    it('reports the submitted display author, not the account Core recorded', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Q3 planning notes' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
          displayAuthor: 'DIAL Team',
        }),
      );

      const result = await service.publish(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
        'Organization/Data Science/Shared chats',
        'DIAL Team',
      );

      expect(result.publishedBy).toBe('DIAL Team');
    });

    it('sends no rules key to createPublication, leaving the folder rules untouched', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Q3 planning notes' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({ createdAt: 1_700_000_000_000 }),
      );

      await service.publish(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
        'Organization/Data Science/Shared chats',
        'User Name',
      );

      const [[{ body }]] = vi.mocked(dialClient.client.createPublication).mock
        .calls;
      expect(body).not.toHaveProperty('rules');
    });

    it('forwards defined rules to createPublication unchanged', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Q3 planning notes' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({ createdAt: 1_700_000_000_000 }),
      );
      const rules = [
        {
          source: 'role',
          function: PublishRuleFunction.Contain,
          targets: ['engineering'],
        },
      ];

      await service.publish(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
        'Organization/Data Science/Shared chats',
        'User Name',
        rules,
      );

      const [[{ body }]] = vi.mocked(dialClient.client.createPublication).mock
        .calls;
      expect(body).toHaveProperty('rules', rules);
    });

    it('uses one normalized path for the title lookup, publication URLs, and cache key', async () => {
      const { service, dialClient, cacheManager } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Q3 planning notes' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({ createdAt: 1_700_000_000_000 }),
      );

      const result = await service.publish(
        'token-abc',
        'bucket-123',
        'Planning/My conversation',
        'Organization',
        'Test User',
      );

      expect(dialClient.client.getConversation).toHaveBeenCalledWith(
        'bucket-123',
        'Planning/My%20conversation',
        { headers: { Authorization: 'Bearer token-abc' } },
      );
      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            resources: [
              expect.objectContaining({
                sourceUrl:
                  'conversations/bucket-123/Planning/My%20conversation',
                targetUrl:
                  'conversations/public/Organization/My%20conversation',
              }),
            ],
          }),
        }),
      );
      expect(cacheManager.del).toHaveBeenCalledWith(
        'conversation-publish-history:conversations/bucket-123/Planning/My%20conversation',
      );
      expect(result.path).toBe(
        'conversations/bucket-123/Planning/My%20conversation',
      );
    });

    it('encodes a plain path whose title holds literal percent escapes exactly once', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: '50%25 done%2FQ1' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({ createdAt: 1_700_000_000_000 }),
      );

      await service.publish(
        'token-abc',
        'bucket-123',
        'gpt-4o__50%25 done%2FQ1__r1',
        'Organization',
        'Test User',
      );

      expect(dialClient.client.getConversation).toHaveBeenCalledWith(
        'bucket-123',
        'gpt-4o__50%2525%20done%252FQ1__r1',
        { headers: { Authorization: 'Bearer token-abc' } },
      );
      expect(dialClient.client.createPublication).toHaveBeenCalledWith(
        expect.objectContaining({
          body: expect.objectContaining({
            resources: [
              expect.objectContaining({
                sourceUrl:
                  'conversations/bucket-123/gpt-4o__50%2525%20done%252FQ1__r1',
              }),
            ],
          }),
        }),
      );
    });

    it.each([
      ['rejects with 409', Date.now() + 60_000, true],
      ['publishes', Date.now() - 1, false],
    ])(
      '%s for a conversation whose foreground marker expires at %s',
      async (_label, expiresAt, isRefused) => {
        const { service, dialClient } = makeService();
        vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
          okResponse({
            name: 'Generating',
            messages: [
              {
                role: 'assistant',
                content: '',
                timestamp: 't',
                foregroundGeneration: {
                  generationId: '9d1e2f3a-4b5c-4d6e-8f70-81a2b3c4d5e6',
                  startedAt: 1,
                  expiresAt,
                },
              },
            ],
          }),
        );

        const outcome = await service
          .publish(
            'token-abc',
            'bucket-123',
            'my-conversation-abc',
            'Organization/Data Science',
            'Test User',
          )
          .then(
            () => undefined,
            (err: unknown) => err,
          );

        if (isRefused) {
          expect(outcome).toMatchObject({
            status: 409,
            message: PUBLISH_WHILE_GENERATING_MESSAGE,
          });
          expect(dialClient.client.createPublication).not.toHaveBeenCalled();
        } else {
          expect(outcome).not.toMatchObject({
            message: PUBLISH_WHILE_GENERATING_MESSAGE,
          });
        }
      },
    );

    it('rejects with 409 while an answer is still being generated in the background, and publishes nothing', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({
          name: 'Generating',
          messages: [
            {
              role: 'assistant',
              content: '',
              timestamp: 't',
              backgroundGeneration: {
                generationId: 'gen-1',
                status: 'pending',
                startedAt: 1,
              },
            },
          ],
        }),
      );

      await expect(
        service.publish(
          'token-abc',
          'bucket-123',
          'my-conversation-abc',
          'Organization/Data Science',
          'Test User',
        ),
      ).rejects.toMatchObject({
        status: 409,
        message: PUBLISH_WHILE_GENERATING_MESSAGE,
      });
      expect(dialClient.client.createPublication).not.toHaveBeenCalled();
    });

    it('refuses with conversationModelHidden when the conversation model is hidden, and publishes nothing', async () => {
      const { service, dialClient, deploymentsService } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Chat', messages: [], model: { id: 'gpt-4o' } }),
      );
      deploymentsService.resolveDeploymentItem.mockResolvedValue({
        id: 'gpt-4o',
        isHidden: true,
      });

      const error = await service
        .publish(
          'token-abc',
          'bucket-123',
          'my-conversation-abc',
          'Organization/Data Science',
          'Test User',
        )
        .catch((err: unknown) => err);

      expect(error).toBeInstanceOf(ForbiddenException);
      expect((error as ForbiddenException).getResponse()).toMatchObject({
        code: ConversationErrorCode.ModelHidden,
      });
      expect(dialClient.client.createPublication).not.toHaveBeenCalled();
    });

    it('publishes a conversation whose background answer already finished', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({
          name: 'Done',
          messages: [
            {
              role: 'assistant',
              content: 'answer',
              timestamp: 't',
              backgroundGeneration: {
                generationId: 'gen-1',
                status: 'completed',
                startedAt: 1,
              },
            },
          ],
        }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        okResponse({ createdAt: 1, author: 'Test User' }),
      );

      await service.publish(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
        'Organization/Data Science',
        'Test User',
      );

      expect(dialClient.client.createPublication).toHaveBeenCalledOnce();
    });

    it('throws NotFoundException when the conversation does not exist in the caller bucket', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        errResponse(404),
      );

      await expect(
        service.publish(
          'token-abc',
          'bucket-123',
          'missing-conversation',
          'Organization/Data Science',
          'Test User',
        ),
      ).rejects.toMatchObject({ status: 404 });
      expect(dialClient.client.createPublication).not.toHaveBeenCalled();
    });

    it('maps a Core 403 on createPublication to ForbiddenException', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Q3 planning notes' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        errResponse(403),
      );

      await expect(
        service.publish(
          'token-abc',
          'bucket-123',
          'my-conversation-abc',
          'Organization/Production',
          'Test User',
        ),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('maps a Core 409 with an empty body on createPublication to ConflictException', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Q3 planning notes' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockResolvedValue(
        emptyErrResponse(409),
      );

      await expect(
        service.publish(
          'token-abc',
          'bucket-123',
          'my-conversation-abc',
          'Organization/Production',
          'Test User',
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('maps an unexpected thrown error on createPublication to BadGatewayException', async () => {
      const { service, dialClient } = makeService();
      vi.spyOn(dialClient.client, 'getConversation').mockResolvedValue(
        okResponse({ name: 'Q3 planning notes' }),
      );
      vi.spyOn(dialClient.client, 'createPublication').mockRejectedValue(
        new Error('boom'),
      );

      await expect(
        service.publish(
          'token-abc',
          'bucket-123',
          'my-conversation-abc',
          'Organization/Data Science',
          'Test User',
        ),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });
  });

  describe('getPublishHistory', () => {
    /*
     * Core's list call returns publication metadata only — no `resources` —
     * so filtering the list response matched nothing and history came back
     * empty for a conversation that was demonstrably published.
     */
    it('re-reads each APPROVED publication, because the list omits resources', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          { url: 'publications/bucket-123/mine', status: 'APPROVED' },
          { url: 'publications/bucket-123/awaiting', status: 'PENDING' },
        ]),
      );
      vi.spyOn(dialClient.client, 'getPublication').mockResolvedValue(
        okResponse({
          url: 'publications/bucket-123/mine',
          status: 'APPROVED',
          targetFolder: 'public/Reports/',
          createdAt: 1_700_000_000_000,
          author: 'user@example.com',
          resources: [
            { sourceUrl: 'conversations/bucket-123/my-conversation-abc' },
          ],
        }),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
      );

      /* The PENDING publication is not a published copy, so it is never read. */
      expect(dialClient.client.getPublication).toHaveBeenCalledOnce();
      expect(result).toEqual([
        {
          path: 'conversations/bucket-123/my-conversation-abc',
          folderPath: 'Reports',
          publishedAt: new Date(1_700_000_000_000).toISOString(),
          publishedBy: 'user@example.com',
        },
      ]);
    });

    it('scopes the Core request by the own-bucket publications list scope (not sourceUrl) and maps matching publications', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            name: 'Q3 planning notes',
            targetFolder: 'public/Organization/Data Science/',
            createdAt: 1_700_000_000_000,
            author: 'Test User',
            resources: [
              {
                sourceUrl: 'conversations/bucket-123/my-conversation-abc',
                targetUrl:
                  'conversations/public/Organization/Data Science/my-conversation-abc',
              },
            ],
          },
          {
            name: 'Someone else',
            targetFolder: 'public/Organization/Other/',
            resources: [
              { sourceUrl: 'conversations/bucket-456/some-other-conversation' },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
      );

      expect(dialClient.client.getPublications).toHaveBeenCalledWith({
        headers: { Authorization: 'Bearer token-abc' },
        body: { url: 'publications/bucket-123/' },
      });
      expect(result).toEqual([
        {
          path: 'conversations/bucket-123/my-conversation-abc',
          folderPath: 'Organization/Data Science',
          publishedAt: new Date(1_700_000_000_000).toISOString(),
          publishedBy: 'Test User',
        },
      ]);
    });

    it('returns an empty array when the conversation has never been published', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
      );

      expect(result).toEqual([]);
    });

    it('matches history using the normalized conversation resource URL', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue(undefined);
      vi.spyOn(dialClient.client, 'getPublications').mockResolvedValue(
        okResponse([
          {
            targetFolder: 'public/Organization/',
            resources: [
              {
                sourceUrl:
                  'conversations/bucket-123/Planning/My%20conversation',
              },
            ],
          },
        ]),
      );

      const result = await service.getPublishHistory(
        'token-abc',
        'bucket-123',
        'Planning/My conversation',
      );

      expect(result).toHaveLength(1);
      expect(result[0].path).toBe(
        'conversations/bucket-123/Planning/My%20conversation',
      );
      expect(cacheManager.set).toHaveBeenCalledWith(
        'conversation-publish-history:conversations/bucket-123/Planning/My%20conversation',
        result,
        60_000,
      );
    });

    it('returns the cached value without calling Core again', async () => {
      const { service, dialClient, cacheManager } = makeService();
      cacheManager.get.mockResolvedValue([{ path: 'cached' }]);

      const result = await service.getPublishHistory(
        'token-abc',
        'bucket-123',
        'my-conversation-abc',
      );

      expect(result).toEqual([{ path: 'cached' }]);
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
          'bucket-123',
          'my-conversation-abc',
        ),
      ).rejects.toBeInstanceOf(BadGatewayException);
    });
  });
});

describe('ConversationPublishService.publish attachment files', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('sends the attachment files as additional ADD resources after the conversation', async () => {
    const { service, dialClient, attachmentsService } = makeService();
    vi.mocked(dialClient.client.getConversation).mockResolvedValue(
      okResponse({ name: 'Q3 planning notes', messages: [] }),
    );
    vi.mocked(dialClient.client.createPublication).mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );
    attachmentsService.buildAddResources.mockResolvedValue([
      {
        action: 'ADD',
        sourceUrl: 'files/bucket-123/docs/report.pdf',
        targetUrl:
          'files/public/Organization/Data%20Science/my-conversation-abc/docs/report.pdf',
      },
    ]);

    await service.publish(
      'token',
      'bucket-123',
      'my-conversation-abc',
      'Organization/Data Science',
      'Test User',
    );

    expect(attachmentsService.buildAddResources).toHaveBeenCalledWith(
      'token',
      'bucket-123',
      expect.objectContaining({ name: 'Q3 planning notes' }),
      'Organization/Data Science',
      'my-conversation-abc',
    );
    const call = vi.mocked(dialClient.client.createPublication).mock
      .calls[0][0] as { body: { resources: unknown[] } };
    expect(call.body.resources).toEqual([
      {
        action: 'ADD',
        sourceUrl: 'conversations/bucket-123/my-conversation-abc',
        targetUrl:
          'conversations/public/Organization/Data%20Science/my-conversation-abc',
      },
      {
        action: 'ADD',
        sourceUrl: 'files/bucket-123/docs/report.pdf',
        targetUrl:
          'files/public/Organization/Data%20Science/my-conversation-abc/docs/report.pdf',
      },
    ]);
  });

  it('sends only the conversation resource when there are no attachment files', async () => {
    const { service, dialClient } = makeService();
    vi.mocked(dialClient.client.getConversation).mockResolvedValue(
      okResponse({ name: 'Notes', messages: [] }),
    );
    vi.mocked(dialClient.client.createPublication).mockResolvedValue(
      okResponse({ createdAt: 1_700_000_000_000 }),
    );

    await service.publish(
      'token',
      'bucket-123',
      'my-conversation-abc',
      'Org',
      'Test User',
    );

    const call = vi.mocked(dialClient.client.createPublication).mock
      .calls[0][0] as { body: { resources: unknown[] } };
    expect(call.body.resources).toHaveLength(1);
  });

  it('does not call createPublication when an attachment is missing', async () => {
    const { service, dialClient, attachmentsService, cacheManager } =
      makeService();
    vi.mocked(dialClient.client.getConversation).mockResolvedValue(
      okResponse({ name: 'Notes', messages: [] }),
    );
    attachmentsService.buildAddResources.mockRejectedValue(
      new UnprocessableEntityException('missing'),
    );

    await expect(
      service.publish(
        'token',
        'bucket-123',
        'my-conversation-abc',
        'Org',
        'Test User',
      ),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(dialClient.client.createPublication).not.toHaveBeenCalled();
    expect(cacheManager.del).not.toHaveBeenCalled();
  });
});
