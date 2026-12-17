import { BadGatewayException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { handleDialSdkError } from '../../../common/dial/dial-error.mapper';
import type { DialClientService } from '../../../dial/dial-client.service';
import { toConversationRequestPath } from '../../utils/conversation.utils';
import { ConversationListingService } from '../conversation-listing.service';
import { ConversationTitleCacheService } from '../conversation-title-cache.service';
import { ConversationTitlesService } from '../conversation-titles.service';

vi.mock('../../../common/dial/dial-error.mapper', () => ({
  handleDialSdkError: vi.fn(),
}));

describe('ConversationListingService', () => {
  let service: ConversationListingService;
  let mockDialClient: DialClientService;
  let mockUserConfigService: {
    getPinnedIds: ReturnType<typeof vi.fn>;
    updatePin: ReturnType<typeof vi.fn>;
  };
  let mockScheduledTaskUnreadService: {
    getViewedIds: ReturnType<typeof vi.fn>;
    markViewed: ReturnType<typeof vi.fn>;
  };
  let titleCache: ConversationTitleCacheService;
  let mockConversationReadStateService: {
    getReadState: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockDialClient = {
      client: {
        deleteConversation: vi.fn(),
        getConversation: vi.fn(),
        getConversationMetadata: vi.fn(),
        getSharedResources: vi.fn().mockResolvedValue({ data: undefined }),
        moveResource: vi.fn(),
        saveConversation: vi.fn(),
        sendChatCompletionRequest: vi.fn(),
        subscribeToResources: vi.fn(),
      },
      baseUrl: 'http://localhost:3000',
      dialApiVersion: '2024-10-21',
    } as unknown as DialClientService;
    mockUserConfigService = {
      getPinnedIds: vi.fn().mockResolvedValue([]),
      updatePin: vi.fn().mockResolvedValue(undefined),
    };
    mockScheduledTaskUnreadService = {
      getViewedIds: vi.fn().mockResolvedValue([]),
      markViewed: vi.fn().mockResolvedValue(undefined),
    };
    titleCache = new ConversationTitleCacheService();
    mockConversationReadStateService = {
      getReadState: vi.fn().mockResolvedValue(null),
    };
    service = new ConversationListingService(
      mockDialClient,
      mockUserConfigService as never,
      mockScheduledTaskUnreadService as never,
      titleCache,
      new ConversationTitlesService(mockDialClient, titleCache),
      mockConversationReadStateService as never,
    );
    vi.mocked(handleDialSdkError).mockReset();
    vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
      data: {},
    } as never);
    vi.spyOn(mockDialClient.client, 'getConversation').mockRejectedValue({
      error: { status: 404 },
    } as never);
    vi.spyOn(
      mockDialClient.client,
      'getConversationMetadata',
    ).mockResolvedValue({
      data: null,
      error: { status: 404 },
      response: new Response(null, { status: 404 }),
    } as never);
  });

  describe('listConversations', () => {
    type MetadataItem = {
      url: string;
      nodeType: string;
      createdAt?: number;
      updatedAt?: number;
      name?: string;
      parentPath?: string;
    };

    const mockMetadata = (
      userItems: MetadataItem[],
      publicItems: MetadataItem[] = [],
    ) => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({ data: { items: userItems } }) as never;
        }
        return Promise.resolve({ data: { items: publicItems } }) as never;
      });
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: { resources: [] },
      } as never);
    };

    it('passes pagination through SDK params.query', async () => {
      const getMetadataSpy = vi
        .spyOn(mockDialClient.client, 'getConversationMetadata')
        .mockResolvedValue({ data: { items: [] } } as never);
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: { resources: [] },
      } as never);

      await service.listConversations(
        'test-token',
        'test-bucket',
        50,
        'user-cursor',
      );

      expect(getMetadataSpy).toHaveBeenNthCalledWith(
        1,
        'test-bucket',
        '',
        expect.objectContaining({
          params: {
            query: {
              recursive: true,
              limit: 50,
              token: 'user-cursor',
              permissions: true,
            },
          },
        }),
      );
    });

    it('returns conversations beyond the first thousand when pagination is omitted', async () => {
      const firstPage = Array.from({ length: 1000 }, (_, index) => ({
        url: `conversations/test-bucket/early-${index}`,
        nodeType: 'FILE',
        updatedAt: index,
        permissions: ['READ', 'WRITE'],
      }));
      const latest = {
        url: 'conversations/test-bucket/gpt-5__latest',
        nodeType: 'FILE',
        updatedAt: 2000,
        permissions: ['READ', 'WRITE'],
      };
      const getMetadata = vi
        .spyOn(mockDialClient.client, 'getConversationMetadata')
        .mockImplementation((bucket, _path, options) => {
          if (bucket === 'public') {
            return Promise.resolve({ data: { items: [] } }) as never;
          }
          const cursor = options?.params?.query?.token;
          return Promise.resolve({
            data: cursor
              ? { items: [latest] }
              : { items: firstPage, nextToken: 'page-2' },
          }) as never;
        });

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toHaveLength(1001);
      expect(result.items[0].id).toBe(latest.url);
      expect(result.nextToken).toBeUndefined();
      expect(getMetadata).toHaveBeenCalledWith('test-bucket', '', {
        headers: { Authorization: 'Bearer test-token' },
        params: {
          query: {
            recursive: true,
            limit: 1000,
            token: 'page-2',
            permissions: true,
          },
        },
      });
      expect(
        getMetadata.mock.calls.filter(([bucket]) => bucket === 'public'),
      ).toHaveLength(1);
      expect(mockUserConfigService.getPinnedIds).toHaveBeenCalledOnce();
      expect(
        mockScheduledTaskUnreadService.getViewedIds,
      ).toHaveBeenCalledOnce();
      expect(mockDialClient.client.getSharedResources).toHaveBeenCalledOnce();
      expect(mockDialClient.client.getConversation).not.toHaveBeenCalled();
    });

    it('follows public cursors independently and continues through empty pages', async () => {
      mockUserConfigService.getPinnedIds.mockResolvedValue([
        'conversations/test-bucket/owned',
      ]);
      const getMetadata = vi
        .spyOn(mockDialClient.client, 'getConversationMetadata')
        .mockImplementation((bucket, _path, options) => {
          if (bucket === 'test-bucket') {
            return Promise.resolve({
              data: {
                items: [
                  {
                    url: 'conversations/test-bucket/owned',
                    nodeType: 'FILE',
                    updatedAt: 10,
                    permissions: ['READ', 'WRITE'],
                  },
                ],
              },
            }) as never;
          }
          const cursor = options?.params?.query?.token;
          const data =
            cursor === 'public-3'
              ? {
                  items: [
                    {
                      url: 'conversations/public/latest',
                      nodeType: 'FILE',
                      updatedAt: 20,
                    },
                  ],
                }
              : { items: [], nextToken: cursor ? 'public-3' : 'public-2' };
          return Promise.resolve({ data }) as never;
        });

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toMatchObject([
        {
          id: 'conversations/public/latest',
          publishedWithMe: true,
          isReadonly: true,
        },
        {
          id: 'conversations/test-bucket/owned',
          isPinned: true,
          isReadonly: false,
        },
      ]);
      expect(result.nextToken).toBeUndefined();
      expect(
        getMetadata.mock.calls.filter(([bucket]) => bucket === 'test-bucket'),
      ).toHaveLength(1);
      expect(
        getMetadata.mock.calls
          .filter(([bucket]) => bucket === 'public')
          .map(([, , options]) => options?.params?.query?.token),
      ).toEqual([undefined, 'public-2', 'public-3']);
    });

    it('fails instead of returning a partial personal history when a later page fails', async () => {
      const failure = new BadGatewayException();
      vi.mocked(handleDialSdkError).mockImplementation(() => {
        throw failure;
      });
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket, _path, options) => {
        if (bucket === 'public')
          return Promise.resolve({ data: { items: [] } }) as never;
        return Promise.resolve(
          options?.params?.query?.token
            ? { error: {}, response: new Response(null, { status: 502 }) }
            : {
                data: {
                  items: [
                    {
                      url: 'conversations/test-bucket/first',
                      nodeType: 'FILE',
                    },
                  ],
                  nextToken: 'page-2',
                },
              },
        ) as never;
      });

      await expect(
        service.listConversations('test-token', 'test-bucket'),
      ).rejects.toBe(failure);
    });

    it('stops when Core repeats a personal-bucket cursor', async () => {
      vi.mocked(handleDialSdkError).mockImplementation((error) => {
        throw error;
      });
      const getMetadata = vi
        .spyOn(mockDialClient.client, 'getConversationMetadata')
        .mockImplementation(
          (bucket) =>
            Promise.resolve({
              data:
                bucket === 'public'
                  ? { items: [] }
                  : { items: [], nextToken: 'repeated' },
            }) as never,
        );

      await expect(
        service.listConversations('test-token', 'test-bucket'),
      ).rejects.toBeInstanceOf(BadGatewayException);
      expect(
        getMetadata.mock.calls.filter(([bucket]) => bucket === 'test-bucket'),
      ).toHaveLength(2);
    });

    it('returns metadata immediately without starting or awaiting conversation body reads', async () => {
      mockMetadata(
        Array.from({ length: 60 }, (_, index) => ({
          url: `conversations/test-bucket/gpt-4o__Chat ${index}`,
          name: `gpt-4o__Chat ${index}`,
          nodeType: 'FILE',
          updatedAt: index,
        })),
      );
      const bodyRead = new Promise<never>(() => undefined);
      vi.mocked(mockDialClient.client.getConversation).mockReturnValue(
        bodyRead,
      );

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toHaveLength(60);
      expect(result.items[0]).toMatchObject({
        title: 'Chat 59',
        isTitlePending: true,
      });
      expect(mockDialClient.client.getConversation).not.toHaveBeenCalled();
    });

    it('uses a cached authoritative name and marks only uncached titles pending', async () => {
      const id = 'conversations/test-bucket/gpt-4o__Original name';
      mockMetadata([
        { url: id, name: 'gpt-4o__Original name', nodeType: 'FILE' },
        {
          url: 'conversations/test-bucket/gpt-4o__Other',
          name: 'gpt-4o__Other',
          nodeType: 'FILE',
        },
      ]);
      titleCache.set('test-token', id, {
        name: 'Renamed',
        llmNamingDone: true,
      });

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].title).toBe('Renamed');
      expect(result.items[0].isTitlePending).toBeUndefined();
      expect(result.items[1]).toMatchObject({
        title: 'Other',
        isTitlePending: true,
      });
      expect(mockDialClient.client.getConversation).not.toHaveBeenCalled();
    });

    it('does not reuse another token or bucket display name', async () => {
      const id = 'conversations/test-bucket/gpt-4o__Original';
      mockMetadata([{ url: id, name: 'gpt-4o__Original', nodeType: 'FILE' }]);
      titleCache.set('another-token', id, {
        name: 'Secret',
        llmNamingDone: true,
      });
      titleCache.set('test-token', 'conversations/public/gpt-4o__Original', {
        name: 'Public',
        llmNamingDone: true,
      });

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0]).toMatchObject({
        title: 'Original',
        isTitlePending: true,
      });
    });

    it('does not mistake a bare-numeric title for a version suffix on a plain model deployment', async () => {
      mockMetadata([
        {
          url: 'conversations/bucket/.scheduler/schedule-id/gemini-3.1-flash-lite__18__0e2c7332-bf11-4026-b729-502b55bbbb77',
          nodeType: 'FILE',
          name: 'gemini-3.1-flash-lite__18__0e2c7332-bf11-4026-b729-502b55bbbb77',
          parentPath: '.scheduler/schedule-id',
        },
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].title).toBe('18');
    });

    it('extracts the title after a versioned application deployment id', async () => {
      mockMetadata([
        {
          url: 'conversations/bucket/applications/catalog/Team%2FApp%20One__0.0.1__hello',
          nodeType: 'FILE',
          name: 'Team%2FApp%20One__0.0.1__hello',
          parentPath: 'applications/catalog',
        },
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].title).toBe('hello');
    });

    it('excludes the application version from a scheduled run title', async () => {
      const runId = 'bc56151e-296d-469f-80f6-61fbb3e5a98a';
      const scheduleId = 'a6985526-4785-4f38-8019-fc9e22fcbd90';
      const filename = `Daily%20plan__0.0.1__Todoist__${runId}`;
      mockMetadata([
        {
          url: `conversations/test-bucket/.scheduler/${scheduleId}/applications/test-bucket/${filename}`,
          nodeType: 'FILE',
          name: filename,
          parentPath: `.scheduler/${scheduleId}/applications/test-bucket`,
        },
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0]).toMatchObject({
        title: 'Todoist',
        isScheduledTask: true,
        scheduleId,
        runId,
      });
    });

    it('sets isPinned: true on items whose id is in the pins list', async () => {
      mockMetadata([
        { url: 'conversations/bucket/conv-1', nodeType: 'FILE' },
        { url: 'conversations/bucket/conv-2', nodeType: 'FILE' },
      ]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([
        'conversations/bucket/conv-1',
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'conversations/bucket/conv-1',
            isPinned: true,
          }),
          expect.objectContaining({
            id: 'conversations/bucket/conv-2',
            isPinned: false,
          }),
        ]),
      );
    });

    it('sets isPinned: false on items not in the pins list', async () => {
      mockMetadata([
        { url: 'conversations/bucket/conv-3', nodeType: 'FILE' },
        { url: 'conversations/bucket/conv-4', nodeType: 'FILE' },
      ]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([
        'conversations/bucket/conv-5',
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items.every((item) => item.isPinned === false)).toBe(true);
    });

    it('sets isPinned: false on all items when getPinnedIds returns empty', async () => {
      mockMetadata([
        { url: 'conversations/bucket/conv-a', nodeType: 'FILE' },
        { url: 'conversations/bucket/conv-b', nodeType: 'FILE' },
      ]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items.every((item) => item.isPinned === false)).toBe(true);
    });

    it('merges items from user and public buckets', async () => {
      mockMetadata(
        [
          {
            url: 'conversations/test-bucket/user-conv',
            nodeType: 'FILE',
            updatedAt: 2000,
          },
        ],
        [
          {
            url: 'conversations/public/pub-conv',
            nodeType: 'FILE',
            updatedAt: 1000,
          },
        ],
      );
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toHaveLength(2);
      expect(result.items.map((i) => i.id)).toContain(
        'conversations/test-bucket/user-conv',
      );
      expect(result.items.map((i) => i.id)).toContain(
        'conversations/public/pub-conv',
      );
    });

    it('sets publishedWithMe: true on all items from the public bucket', async () => {
      mockMetadata(
        [
          {
            url: 'conversations/test-bucket/user-conv',
            nodeType: 'FILE',
            updatedAt: 2000,
          },
        ],
        [
          {
            url: 'conversations/public/pub-conv',
            nodeType: 'FILE',
            updatedAt: 1000,
          },
        ],
      );
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      const userItem = result.items.find(
        (i) => i.id === 'conversations/test-bucket/user-conv',
      );
      const pubItem = result.items.find(
        (i) => i.id === 'conversations/public/pub-conv',
      );
      expect(userItem?.publishedWithMe).toBe(false);
      expect(pubItem?.publishedWithMe).toBe(true);
    });

    it('returns the personal and public copies as two independent items when relative paths match', async () => {
      const personalItem = {
        url: 'conversations/test-bucket/gpt-4o__shared-title',
        nodeType: 'FILE',
        updatedAt: 2000,
        permissions: ['READ', 'WRITE'],
      };
      mockMetadata(
        [personalItem],
        [
          {
            url: 'conversations/public/gpt-4o__shared-title',
            nodeType: 'FILE',
            updatedAt: 2000,
          },
        ],
      );
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toHaveLength(2);
      expect(result.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: 'conversations/test-bucket/gpt-4o__shared-title',
            publishedWithMe: false,
            isReadonly: false,
          }),
          expect.objectContaining({
            id: 'conversations/public/gpt-4o__shared-title',
            publishedWithMe: true,
            isReadonly: true,
          }),
        ]),
      );
    });

    it("preserves the personal copy's pin status after the conversation is published", async () => {
      const personalMetadataItem = {
        url: 'conversations/test-bucket/gpt-4o__shared-title',
        nodeType: 'FILE',
        updatedAt: 2000,
        permissions: ['READ', 'WRITE'],
      };
      mockMetadata(
        [personalMetadataItem],
        [
          {
            url: 'conversations/public/gpt-4o__shared-title',
            nodeType: 'FILE',
            updatedAt: 2000,
          },
        ],
      );
      mockUserConfigService.getPinnedIds.mockResolvedValue([
        'conversations/test-bucket/gpt-4o__shared-title',
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      const personalItem = result.items.find(
        (i) => i.id === 'conversations/test-bucket/gpt-4o__shared-title',
      );
      const publicItem = result.items.find(
        (i) => i.id === 'conversations/public/gpt-4o__shared-title',
      );
      expect(personalItem?.isPinned).toBe(true);
      expect(publicItem?.isPinned).toBe(false);
    });

    it('merges items from getSharedResources and sets sharedWithMe: true', async () => {
      mockMetadata([
        {
          url: 'conversations/test-bucket/user-conv',
          nodeType: 'FILE',
          updatedAt: 3000,
        },
      ]);
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: {
          resources: [
            { url: 'conversations/other-bucket/shared-conv', nodeType: 'FILE' },
          ],
        },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toHaveLength(2);
      const sharedItem = result.items.find(
        (i) => i.id === 'conversations/other-bucket/shared-conv',
      );
      expect(sharedItem?.sharedWithMe).toBe(true);
      expect(sharedItem?.publishedWithMe).toBe(false);
    });

    it('orders shared items by share acceptance time, newest first', async () => {
      mockMetadata([]);
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: {
          resources: [
            {
              url: 'conversations/other-bucket/oldest',
              name: 'oldest',
              nodeType: 'ITEM',
              sharedBy: [{ user: 'a', acceptedAt: 1000 }],
            },
            {
              url: 'conversations/other-bucket/newest',
              name: 'newest',
              nodeType: 'ITEM',
              sharedBy: [{ user: 'a', acceptedAt: 3000 }],
            },
            {
              url: 'conversations/other-bucket/middle',
              name: 'middle',
              nodeType: 'ITEM',
              sharedBy: [
                { user: 'a', acceptedAt: 500 },
                { user: 'b', acceptedAt: 2000 },
              ],
            },
          ],
        },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items.map((item) => item.id)).toEqual([
        'conversations/other-bucket/newest',
        'conversations/other-bucket/middle',
        'conversations/other-bucket/oldest',
      ]);
    });

    it('orders shared items with equal or missing share time by name, after dated ones', async () => {
      mockMetadata([]);
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: {
          resources: [
            {
              url: 'conversations/other-bucket/charlie',
              name: 'charlie',
              nodeType: 'ITEM',
            },
            {
              url: 'conversations/other-bucket/bravo',
              name: 'bravo',
              nodeType: 'ITEM',
              sharedBy: [{ user: 'a', acceptedAt: 1000 }],
            },
            {
              url: 'conversations/other-bucket/alpha',
              name: 'alpha',
              nodeType: 'ITEM',
              sharedBy: [{ user: 'a' }],
            },
            {
              url: 'conversations/other-bucket/able',
              name: 'able',
              nodeType: 'ITEM',
              sharedBy: [{ user: 'a', acceptedAt: 1000 }],
            },
          ],
        },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items.map((item) => item.id)).toEqual([
        'conversations/other-bucket/able',
        'conversations/other-bucket/bravo',
        'conversations/other-bucket/alpha',
        'conversations/other-bucket/charlie',
      ]);
    });

    it('tags a user-bucket item created by a scheduled task with isScheduledTask, scheduleId, and runId', async () => {
      mockMetadata([
        {
          url: 'conversations/test-bucket/.scheduler/sched_abc/gpt-4o__Morning briefing__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5',
          nodeType: 'FILE',
          updatedAt: 1000,
        },
      ]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toEqual([
        expect.objectContaining({
          isScheduledTask: true,
          scheduleId: 'sched_abc',
          runId: 'c7aeee4c-c01f-41f2-b0db-b8a1a39943f5',
        }),
      ]);
    });

    it('lists a published scheduled-task run as an ordinary conversation', async () => {
      mockMetadata(
        [],
        [
          {
            url: 'conversations/public/.scheduler/sched_pub/gpt-4o__title__d8bfff5d-d883-47e8-adc3-8a6afee46411',
            nodeType: 'FILE',
            updatedAt: 1000,
          },
        ],
      );
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toEqual([
        expect.objectContaining({
          publishedWithMe: true,
          isScheduledTask: false,
        }),
      ]);
      expect(result.items[0]).not.toHaveProperty('scheduleId');
      expect(result.items[0]).not.toHaveProperty('runId');
      expect(result.items[0]).not.toHaveProperty('isUnread');
    });

    it('lists a scheduled-task run shared with the user as an ordinary conversation', async () => {
      mockMetadata([]);
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: {
          resources: [
            {
              url: 'conversations/other-bucket/.scheduler/sched_shr/gpt-4o__title__a1b2c3d4-e5f6-4789-abcd-ef0123456789',
              nodeType: 'FILE',
            },
          ],
        },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toEqual([
        expect.objectContaining({
          sharedWithMe: true,
          isScheduledTask: false,
        }),
      ]);
      expect(result.items[0]).not.toHaveProperty('scheduleId');
      expect(result.items[0]).not.toHaveProperty('runId');
      expect(result.items[0]).not.toHaveProperty('isUnread');
    });

    it('never marks a shared scheduled-task run unread, even with its path viewed under the caller bucket', async () => {
      mockMetadata([]);
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: {
          resources: [
            {
              url: 'conversations/other-bucket/.scheduler/sched_shr/gpt-4o__title__a1b2c3d4-e5f6-4789-abcd-ef0123456789',
              nodeType: 'FILE',
            },
          ],
        },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);
      mockScheduledTaskUnreadService.getViewedIds.mockResolvedValue([
        'conversations/test-bucket/.scheduler/sched_shr/gpt-4o__title__a1b2c3d4-e5f6-4789-abcd-ef0123456789',
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].isScheduledTask).toBe(false);
      expect(result.items[0]).not.toHaveProperty('isUnread');
    });

    it('sets isScheduledTask: false with no scheduleId/runId for a normal conversation', async () => {
      mockMetadata([
        {
          url: 'conversations/test-bucket/gpt-4o__Morning briefing__uuid',
          nodeType: 'FILE',
          updatedAt: 1000,
        },
      ]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].isScheduledTask).toBe(false);
      expect(result.items[0].scheduleId).toBeUndefined();
      expect(result.items[0].runId).toBeUndefined();
    });

    it('sets isUnread: true for a scheduler-created conversation not in the viewed-ids set', async () => {
      mockMetadata([
        {
          url: 'conversations/test-bucket/.scheduler/sched_abc/gpt-4o__Morning briefing__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5',
          nodeType: 'FILE',
          updatedAt: 1000,
        },
      ]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);
      mockScheduledTaskUnreadService.getViewedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].isUnread).toBe(true);
    });

    it('sets isUnread: false for a scheduler-created conversation already in the viewed-ids set', async () => {
      const id =
        'conversations/test-bucket/.scheduler/sched_abc/gpt-4o__Morning briefing__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5';
      mockMetadata([
        {
          url: id,
          nodeType: 'FILE',
          updatedAt: 1000,
        },
      ]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);
      mockScheduledTaskUnreadService.getViewedIds.mockResolvedValue([id]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].isUnread).toBe(false);
    });

    it('keeps a viewed scheduler run with literal percent escapes read after the list reloads', async () => {
      const listedUrl =
        'conversations/test-bucket/.scheduler/sched_abc/gpt-4o__50%2525%20done%252FQ1__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5';
      mockMetadata([{ url: listedUrl, nodeType: 'FILE', updatedAt: 1000 }]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);
      /* The id markConversationViewed stores: the plain path encoded once. */
      mockScheduledTaskUnreadService.getViewedIds.mockResolvedValue([
        `conversations/test-bucket/${toConversationRequestPath(
          '.scheduler/sched_abc/gpt-4o__50%25 done%2FQ1__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5',
        )}`,
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].isUnread).toBe(false);
    });

    it('omits isUnread for a normal (non-scheduler) conversation', async () => {
      mockMetadata([
        {
          url: 'conversations/test-bucket/gpt-4o__Morning briefing__uuid',
          nodeType: 'FILE',
          updatedAt: 1000,
        },
      ]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);
      mockScheduledTaskUnreadService.getViewedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].isUnread).toBeUndefined();
    });

    describe('regular-chat unread (read-before baseline + viewed ids)', () => {
      const oldChat = 'conversations/test-bucket/gpt-4o__Old__uuid-1';
      const newChat = 'conversations/test-bucket/gpt-4o__New__uuid-2';
      const seenChat = 'conversations/test-bucket/gpt-4o__Seen%20chat__uuid-3';

      const listWithState = async (
        state: { readBefore: number; viewedIds: string[] } | null,
      ) => {
        mockMetadata([
          { url: oldChat, nodeType: 'FILE', updatedAt: 1000 },
          { url: newChat, nodeType: 'FILE', updatedAt: 3000 },
          { url: seenChat, nodeType: 'FILE', updatedAt: 3000 },
        ]);
        mockConversationReadStateService.getReadState.mockResolvedValue(
          state && { ...state, viewedIds: new Set(state.viewedIds) },
        );
        const result = await service.listConversations(
          'test-token',
          'test-bucket',
        );
        return new Map(result.items.map((item) => [item.id, item]));
      };

      it('omits isUnread for a chat last updated at or before the baseline', async () => {
        const items = await listWithState({ readBefore: 1000, viewedIds: [] });

        expect(items.get(oldChat)?.isUnread).toBeUndefined();
      });

      it('marks a chat updated after the baseline and not viewed as unread', async () => {
        const items = await listWithState({ readBefore: 1000, viewedIds: [] });

        expect(items.get(newChat)).toMatchObject({
          isScheduledTask: false,
          isUnread: true,
        });
      });

      it('omits isUnread for a chat updated after the baseline that was viewed, matching ids URI-decoded', async () => {
        const items = await listWithState({
          readBefore: 1000,
          viewedIds: ['conversations/test-bucket/gpt-4o__Seen chat__uuid-3'],
        });

        expect(items.get(seenChat)?.isUnread).toBeUndefined();
        expect(items.get(newChat)?.isUnread).toBe(true);
      });

      it('flags no regular chat when the read state is unavailable', async () => {
        const items = await listWithState(null);

        expect([...items.values()].map((item) => item.isUnread)).toEqual([
          undefined,
          undefined,
          undefined,
        ]);
      });

      it('requests the read state for the caller bucket once per list', async () => {
        await listWithState({ readBefore: 1000, viewedIds: [] });

        expect(
          mockConversationReadStateService.getReadState,
        ).toHaveBeenCalledExactlyOnceWith('test-token', 'test-bucket');
      });

      it('never flags published or shared chats, whatever their updatedAt', async () => {
        const publicId = 'conversations/public/gpt-4o__Pub__uuid-4';
        mockMetadata(
          [],
          [{ url: publicId, nodeType: 'FILE', updatedAt: 9000 }],
        );
        mockConversationReadStateService.getReadState.mockResolvedValue({
          readBefore: 1000,
          viewedIds: new Set<string>(),
        });

        const result = await service.listConversations(
          'test-token',
          'test-bucket',
        );

        expect(result.items[0].isUnread).toBeUndefined();
      });

      it('keeps scheduler runs on the scheduler viewed ids, ignoring the baseline', async () => {
        const run =
          'conversations/test-bucket/.scheduler/sched_abc/gpt-4o__Run__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5';
        mockMetadata([{ url: run, nodeType: 'FILE', updatedAt: 10 }]);
        mockConversationReadStateService.getReadState.mockResolvedValue({
          readBefore: 1000,
          viewedIds: new Set<string>(),
        });

        const result = await service.listConversations(
          'test-token',
          'test-bucket',
        );

        expect(result.items[0]).toMatchObject({
          isScheduledTask: true,
          isUnread: true,
        });
      });
    });

    it('calls getSharedResources with resourceTypes CONVERSATION and with me', async () => {
      mockMetadata([]);
      const spy = vi
        .spyOn(mockDialClient.client, 'getSharedResources')
        .mockResolvedValue({
          data: { resources: [] },
        } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      await service.listConversations('test-token', 'test-bucket');

      expect(spy).toHaveBeenCalledWith(
        expect.objectContaining({
          body: { resourceTypes: ['CONVERSATION'], with: 'me' },
        }),
      );
    });

    it('returns user and public items when getSharedResources fails', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({
            data: {
              items: [
                {
                  url: 'conversations/test-bucket/user-conv',
                  nodeType: 'FILE',
                },
              ],
            },
          }) as never;
        }
        return Promise.resolve({
          data: {
            items: [{ url: 'conversations/public/pub-conv', nodeType: 'FILE' }],
          },
        }) as never;
      });
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockRejectedValue(
        new Error('share service unreachable'),
      );
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toHaveLength(2);
      expect(result.items.map((i) => i.id)).toContain(
        'conversations/test-bucket/user-conv',
      );
      expect(result.items.map((i) => i.id)).toContain(
        'conversations/public/pub-conv',
      );
    });

    it('sorts merged items by updatedAt descending', async () => {
      mockMetadata(
        [
          {
            url: 'conversations/test-bucket/older',
            nodeType: 'FILE',
            updatedAt: 1000,
          },
        ],
        [
          {
            url: 'conversations/public/newer',
            nodeType: 'FILE',
            updatedAt: 3000,
          },
        ],
      );
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].id).toBe('conversations/public/newer');
      expect(result.items[1].id).toBe('conversations/test-bucket/older');
    });

    it('exposes the DIAL Core creation time of user-bucket and public-bucket items', async () => {
      mockMetadata(
        [
          {
            url: 'conversations/test-bucket/own',
            nodeType: 'FILE',
            createdAt: 1000,
            updatedAt: 2000,
          },
        ],
        [
          {
            url: 'conversations/public/published',
            nodeType: 'FILE',
            createdAt: 1500,
            updatedAt: 2500,
          },
        ],
      );

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      const own = result.items.find(
        (i) => i.id === 'conversations/test-bucket/own',
      );
      const published = result.items.find(
        (i) => i.id === 'conversations/public/published',
      );
      expect(own?.createdAt).toBe(1000);
      expect(published?.createdAt).toBe(1500);
      expect(published?.publishedWithMe).toBe(true);
    });

    it('omits createdAt when DIAL Core does not report it', async () => {
      mockMetadata([
        {
          url: 'conversations/test-bucket/undated',
          nodeType: 'FILE',
          updatedAt: 2000,
        },
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0]).not.toHaveProperty('createdAt');
    });

    it('omits createdAt for conversations shared with the user', async () => {
      mockMetadata([]);
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: {
          resources: [
            { url: 'conversations/other-bucket/shared-conv', nodeType: 'FILE' },
          ],
        },
      } as never);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0]).not.toHaveProperty('createdAt');
      expect(result.items[0].updatedAt).toBe(0);
    });

    it('keeps ordering by updatedAt even when creation times disagree', async () => {
      mockMetadata([
        {
          url: 'conversations/test-bucket/created-later',
          nodeType: 'FILE',
          createdAt: 5000,
          updatedAt: 1000,
        },
        {
          url: 'conversations/test-bucket/updated-later',
          nodeType: 'FILE',
          createdAt: 100,
          updatedAt: 3000,
        },
      ]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items.map((i) => i.id)).toEqual([
        'conversations/test-bucket/updated-later',
        'conversations/test-bucket/created-later',
      ]);
    });

    it('returns only user items when public bucket request fails', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({
            data: {
              items: [
                {
                  url: 'conversations/test-bucket/user-conv',
                  nodeType: 'FILE',
                },
              ],
            },
          }) as never;
        }
        return Promise.reject(new Error('public bucket unreachable'));
      });
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe('conversations/test-bucket/user-conv');
    });

    it('encodes a compound nextToken when both user and public buckets have more results', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({
            data: { items: [], nextToken: 'user-cursor' },
          }) as never;
        }
        return Promise.resolve({
          data: { items: [], nextToken: 'pub-cursor' },
        }) as never;
      });
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: { resources: [] },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
        100,
      );

      expect(result.nextToken).toBeDefined();
      const decoded = JSON.parse(
        Buffer.from(
          (result.nextToken ?? '').slice('ct1.'.length),
          'base64url',
        ).toString('utf-8'),
      ) as { u?: string; p?: string };
      expect(decoded.u).toBe('user-cursor');
      expect(decoded.p).toBe('pub-cursor');
    });

    it('passes decoded user and public cursors as separate token params', async () => {
      const spy = vi
        .spyOn(mockDialClient.client, 'getConversationMetadata')
        .mockImplementation(
          () => Promise.resolve({ data: { items: [] } }) as never,
        );
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: { resources: [] },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const compoundToken =
        'ct1.' +
        Buffer.from(
          JSON.stringify({ u: 'user-cursor', p: 'pub-cursor' }),
        ).toString('base64url');

      await service.listConversations(
        'test-token',
        'test-bucket',
        20,
        compoundToken,
      );

      const userCall = spy.mock.calls.find(
        ([bucket]) => bucket === 'test-bucket',
      );
      const publicCall = spy.mock.calls.find(([bucket]) => bucket === 'public');

      expect(
        (userCall?.[2] as { params?: { query?: { token?: string } } })?.params
          ?.query?.token,
      ).toBe('user-cursor');
      expect(
        (publicCall?.[2] as { params?: { query?: { token?: string } } })?.params
          ?.query?.token,
      ).toBe('pub-cursor');
    });

    it('treats a legacy (non-compound) nextToken as a user-bucket cursor', async () => {
      const spy = vi
        .spyOn(mockDialClient.client, 'getConversationMetadata')
        .mockImplementation(
          () => Promise.resolve({ data: { items: [] } }) as never,
        );
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: { resources: [] },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      await service.listConversations(
        'test-token',
        'test-bucket',
        20,
        'legacy-opaque-token',
      );

      const userCall = spy.mock.calls.find(
        ([bucket]) => bucket === 'test-bucket',
      );
      const publicCall = spy.mock.calls.find(([bucket]) => bucket === 'public');

      expect(
        (userCall?.[2] as { params?: { query?: { token?: string } } })?.params
          ?.query?.token,
      ).toBe('legacy-opaque-token');
      expect(
        (publicCall?.[2] as { params?: { query?: { token?: string } } })?.params
          ?.query?.token,
      ).toBeUndefined();
    });

    it('returns undefined nextToken when neither bucket has a cursor', async () => {
      mockMetadata([]);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.nextToken).toBeUndefined();
    });

    it('encodes a compound nextToken with only u when only user bucket has a cursor', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({
            data: { items: [], nextToken: 'user-cursor' },
          }) as never;
        }
        return Promise.resolve({ data: { items: [] } }) as never;
      });
      vi.spyOn(mockDialClient.client, 'getSharedResources').mockResolvedValue({
        data: { resources: [] },
      } as never);
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
        100,
      );

      expect(result.nextToken).toBeDefined();
      const decoded = JSON.parse(
        Buffer.from(
          (result.nextToken ?? '').slice('ct1.'.length),
          'base64url',
        ).toString('utf-8'),
      ) as { u?: string; p?: string };
      expect(decoded.u).toBe('user-cursor');
      expect(decoded.p).toBeUndefined();
    });

    it('still throws NotFoundException for a 404 on the user bucket', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({
            error: { message: 'Not found' },
            response: new Response(null, { status: 404 }),
          }) as never;
        }
        return Promise.resolve({ data: { items: [] } }) as never;
      });
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);
      vi.mocked(handleDialSdkError).mockImplementation(() => {
        throw new Error('mapped DIAL error');
      });

      await expect(
        service.listConversations('test-token', 'test-bucket'),
      ).rejects.toThrow('mapped DIAL error');
    });

    it('filters out FOLDER node types from both buckets', async () => {
      mockMetadata(
        [
          { url: 'conversations/test-bucket/folder', nodeType: 'FOLDER' },
          { url: 'conversations/test-bucket/file', nodeType: 'FILE' },
        ],
        [
          { url: 'conversations/public/pub-folder', nodeType: 'FOLDER' },
          { url: 'conversations/public/pub-file', nodeType: 'FILE' },
        ],
      );
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items.map((i) => i.id)).toEqual(
        expect.not.arrayContaining([
          'conversations/test-bucket/folder',
          'conversations/public/pub-folder',
        ]),
      );
      expect(result.items.map((i) => i.id)).toEqual(
        expect.arrayContaining([
          'conversations/test-bucket/file',
          'conversations/public/pub-file',
        ]),
      );
    });

    it('preserves sharedWithMe from user bucket items', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({
            data: {
              items: [
                {
                  url: 'conversations/test-bucket/shared',
                  nodeType: 'FILE',
                  sharedWithMe: true,
                },
              ],
            },
          }) as never;
        }
        return Promise.resolve({ data: { items: [] } }) as never;
      });
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items[0].sharedWithMe).toBe(true);
    });

    it('calls handleDialSdkError when the user bucket returns a response-level error', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({
            error: { message: 'Bad Gateway' },
            response: new Response(null, { status: 502 }),
          }) as never;
        }
        return Promise.resolve({ data: { items: [] } }) as never;
      });
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);
      vi.mocked(handleDialSdkError).mockImplementation(() => {
        throw new Error('mapped DIAL error');
      });

      await expect(
        service.listConversations('test-token', 'test-bucket'),
      ).rejects.toThrow('mapped DIAL error');

      expect(handleDialSdkError).toHaveBeenCalledWith(
        { message: 'Bad Gateway' },
        'conversations.listConversations',
        expect.anything(),
        expect.objectContaining({ status: 502 }),
      );
    });

    it('returns only user items when public bucket returns a response-level error', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockImplementation((bucket: string) => {
        if (bucket === 'test-bucket') {
          return Promise.resolve({
            data: {
              items: [
                {
                  url: 'conversations/test-bucket/user-conv',
                  nodeType: 'FILE',
                },
              ],
            },
          }) as never;
        }
        return Promise.resolve({ error: { status: 403 } }) as never;
      });
      mockUserConfigService.getPinnedIds.mockResolvedValue([]);

      const result = await service.listConversations(
        'test-token',
        'test-bucket',
      );

      expect(result.items).toHaveLength(1);
      expect(result.items[0].id).toBe('conversations/test-bucket/user-conv');
    });
  });

  describe('plain conversation paths — metadata', () => {
    /* The BFF receives a plain path; DIAL Core receives it encoded once. */
    const conversationPath =
      'applications/catalog/App One__0.0.1__50%25 done%2FQ1';
    const coreConversationPath =
      'applications/catalog/App%20One__0.0.1__50%2525%20done%252FQ1';

    it('encodes the plain metadata path once without decoding it first', async () => {
      const metadataSpy = vi
        .spyOn(mockDialClient.client, 'getConversationMetadata')
        .mockResolvedValue({ data: {} } as never);

      await service.getConversationMetadata(
        conversationPath,
        'test-token',
        'test-bucket',
      );

      expect(metadataSpy).toHaveBeenCalledWith(
        'test-bucket',
        coreConversationPath,
        expect.any(Object),
      );
    });
  });

  describe('DIAL SDK error status propagation', () => {
    beforeEach(async () => {
      const actual = await vi.importActual<
        typeof import('../../../common/dial/dial-error.mapper')
      >('../../../common/dial/dial-error.mapper');
      vi.mocked(handleDialSdkError).mockImplementation(
        actual.handleDialSdkError,
      );
    });

    it('getConversationMetadata throws NotFoundException for a 404 upstream response', async () => {
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockResolvedValue({
        error: { message: 'Not found' },
        response: new Response(null, { status: 404 }),
      } as never);

      await expect(
        service.getConversationMetadata(
          'gpt-4o__Chat',
          'test-token',
          'test-bucket',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
