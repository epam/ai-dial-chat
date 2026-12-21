import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { handleDialSdkError } from '../../../common/dial/dial-error.mapper';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ConversationLifecycleService } from '../conversation-lifecycle.service';
import { setupLifecycleService } from './conversation-lifecycle.fixtures';

vi.mock('../../../common/dial/dial-error.mapper', () => ({
  handleDialSdkError: vi.fn(),
}));

describe('ConversationLifecycleService', () => {
  let service: ConversationLifecycleService;
  let mockDialClient: DialClientService;
  let mockUserConfigService: {
    getPinnedIds: ReturnType<typeof vi.fn>;
    updatePin: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    ({ service, mockDialClient, mockUserConfigService } =
      setupLifecycleService());
  });

  describe('deleteConversations', () => {
    let deleteConversationSpy: ReturnType<typeof vi.spyOn>;

    /* Real SDK shape: the error body has no status; the status is on response. */
    const coreError = (status: number) => ({
      error: { message: 'DIAL Core error' },
      response: new Response(null, { status }),
    });

    beforeEach(() => {
      deleteConversationSpy = vi
        .spyOn(mockDialClient.client, 'deleteConversation')
        .mockResolvedValue({ data: {}, error: null } as never);
    });

    it('deduplicates ids — 2 identical IDs count as requested: 1', async () => {
      const id = 'conversations/test-bucket/gpt-4o__Chat__uuid';
      const result = await service.deleteConversations(
        [id, id],
        'token',
        'test-bucket',
      );
      expect(result.requested).toBe(1);
      expect(deleteConversationSpy).toHaveBeenCalledTimes(1);
    });

    it('rejects ID from a different bucket with FORBIDDEN without calling DIAL Core', async () => {
      const result = await service.deleteConversations(
        ['conversations/other-bucket/chat'],
        'token',
        'test-bucket',
      );
      expect(result.failed).toEqual([
        { id: 'conversations/other-bucket/chat', code: 'FORBIDDEN' },
      ]);
      expect(deleteConversationSpy).not.toHaveBeenCalled();
    });

    it('counts DIAL Core 200 (error: null) as deleted: 1', async () => {
      const id = 'conversations/test-bucket/chat';
      const result = await service.deleteConversations(
        [id],
        'token',
        'test-bucket',
      );
      expect(result.deleted).toBe(1);
      expect(result.alreadyAbsent).toBe(0);
      expect(result.failed).toHaveLength(0);
    });

    it('counts DIAL Core 404 as alreadyAbsent: 1', async () => {
      deleteConversationSpy.mockResolvedValueOnce(coreError(404) as never);
      const id = 'conversations/test-bucket/chat';
      const result = await service.deleteConversations(
        [id],
        'token',
        'test-bucket',
      );
      expect(result.alreadyAbsent).toBe(1);
      expect(result.deleted).toBe(0);
      expect(result.failed).toHaveLength(0);
    });

    it('counts DIAL Core 403 as FORBIDDEN in failed', async () => {
      deleteConversationSpy.mockResolvedValueOnce(coreError(403) as never);
      const id = 'conversations/test-bucket/chat';
      const result = await service.deleteConversations(
        [id],
        'token',
        'test-bucket',
      );
      expect(result.failed).toEqual([{ id, code: 'FORBIDDEN' }]);
    });

    it('treats an empty-body DIAL Core 404 (error undefined) as alreadyAbsent', async () => {
      deleteConversationSpy.mockResolvedValueOnce({
        error: undefined,
        response: new Response(null, { status: 404 }),
      } as never);
      const id = 'conversations/test-bucket/chat';
      const result = await service.deleteConversations(
        [id],
        'token',
        'test-bucket',
      );
      expect(result.alreadyAbsent).toBe(1);
      expect(result.deleted).toBe(0);
    });

    it('counts DIAL Core 500 as UPSTREAM_ERROR in failed', async () => {
      deleteConversationSpy.mockResolvedValueOnce(coreError(500) as never);
      const id = 'conversations/test-bucket/chat';
      const result = await service.deleteConversations(
        [id],
        'token',
        'test-bucket',
      );
      expect(result.failed).toEqual([{ id, code: 'UPSTREAM_ERROR' }]);
    });

    it('handles mixed results correctly', async () => {
      const ids = [
        'conversations/test-bucket/a',
        'conversations/test-bucket/b',
        'conversations/test-bucket/c',
        'conversations/other-bucket/d',
      ];
      deleteConversationSpy
        .mockResolvedValueOnce({ data: {}, error: null } as never)
        .mockResolvedValueOnce(coreError(404) as never)
        .mockResolvedValueOnce(coreError(500) as never);

      const result = await service.deleteConversations(
        ids,
        'token',
        'test-bucket',
      );

      expect(result.requested).toBe(4);
      expect(result.deleted).toBe(1);
      expect(result.alreadyAbsent).toBe(1);
      expect(result.failed).toHaveLength(2);
      expect(result.failed).toContainEqual({
        id: 'conversations/test-bucket/c',
        code: 'UPSTREAM_ERROR',
      });
      expect(result.failed).toContainEqual({
        id: 'conversations/other-bucket/d',
        code: 'FORBIDDEN',
      });
    });

    it('calls pinConversation only for deleted IDs', async () => {
      const deleted = 'conversations/test-bucket/deleted';
      const absent = 'conversations/test-bucket/absent';
      deleteConversationSpy
        .mockResolvedValueOnce({ data: {}, error: null } as never)
        .mockResolvedValueOnce(coreError(404) as never);

      await service.deleteConversations(
        [deleted, absent],
        'token',
        'test-bucket',
      );

      await new Promise((r) => setTimeout(r, 0));
      expect(mockUserConfigService.updatePin).toHaveBeenCalledTimes(1);
      expect(mockUserConfigService.updatePin).toHaveBeenCalledWith(
        deleted,
        false,
        'token',
        'test-bucket',
      );
    });
  });

  describe('deleteAllConversations', () => {
    let deleteConversationSpy: ReturnType<typeof vi.spyOn>;
    let getMetadataSpy: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      deleteConversationSpy = vi
        .spyOn(mockDialClient.client, 'deleteConversation')
        .mockResolvedValue({ data: {}, error: null } as never);
      getMetadataSpy = vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      );
    });

    it('returns zero counts immediately when bucket is empty', async () => {
      getMetadataSpy.mockResolvedValueOnce({
        data: { items: [] },
      } as never);

      const result = await service.deleteAllConversations(
        'token',
        'test-bucket',
      );

      expect(result).toEqual({
        requested: 0,
        deleted: 0,
        alreadyAbsent: 0,
        failed: [],
      });
      expect(deleteConversationSpy).not.toHaveBeenCalled();
    });

    it('delegates to deleteConversations when metadata returns items', async () => {
      getMetadataSpy.mockResolvedValueOnce({
        data: {
          items: [
            {
              url: 'conversations/test-bucket/a',
              nodeType: 'ITEM',
              name: 'a',
            },
            {
              url: 'conversations/test-bucket/b',
              nodeType: 'ITEM',
              name: 'b',
            },
          ],
        },
      } as never);

      const result = await service.deleteAllConversations(
        'token',
        'test-bucket',
      );

      expect(result.requested).toBe(2);
      expect(result.deleted).toBe(2);
      expect(deleteConversationSpy).toHaveBeenCalledTimes(2);
    });

    it('throws BadGatewayException when getConversationMetadata returns error', async () => {
      getMetadataSpy.mockResolvedValueOnce({
        data: undefined,
        error: { status: 500 },
      } as never);

      await expect(
        service.deleteAllConversations('token', 'test-bucket'),
      ).rejects.toThrow('DIAL Core metadata listing failed');
    });

    it('throws BadGatewayException when getConversationMetadata throws', async () => {
      getMetadataSpy.mockRejectedValueOnce(new Error('network error'));

      await expect(
        service.deleteAllConversations('token', 'test-bucket'),
      ).rejects.toThrow();
    });

    it('excludes FOLDER items from deletion', async () => {
      getMetadataSpy.mockResolvedValueOnce({
        data: {
          items: [
            {
              url: 'conversations/test-bucket/folder',
              nodeType: 'FOLDER',
              name: 'folder',
            },
            {
              url: 'conversations/test-bucket/chat',
              nodeType: 'ITEM',
              name: 'chat',
            },
          ],
        },
      } as never);

      const result = await service.deleteAllConversations(
        'token',
        'test-bucket',
      );

      expect(result.requested).toBe(1);
      expect(deleteConversationSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('plain conversation paths — mutations', () => {
    /* The BFF receives a plain path; DIAL Core receives it encoded once. */
    const conversationPath =
      'applications/catalog/App One__0.0.1__50%25 done%2FQ1';
    const coreConversationPath =
      'applications/catalog/App%20One__0.0.1__50%2525%20done%252FQ1';

    it('encodes the plain delete path once without decoding it first', async () => {
      const deleteSpy = vi
        .spyOn(mockDialClient.client, 'deleteConversation')
        .mockResolvedValue({ data: {} } as never);

      await service.deleteConversation(
        conversationPath,
        'test-token',
        'test-bucket',
      );

      expect(deleteSpy).toHaveBeenCalledWith(
        'test-bucket',
        coreConversationPath,
        expect.any(Object),
      );
    });

    it('removes the pin at the plain path encoded once', async () => {
      vi.spyOn(mockDialClient.client, 'deleteConversation').mockResolvedValue({
        data: {},
      } as never);

      await service.deleteConversation(
        conversationPath,
        'test-token',
        'test-bucket',
      );

      expect(mockUserConfigService.updatePin).toHaveBeenCalledWith(
        `conversations/test-bucket/${coreConversationPath}`,
        false,
        'test-token',
        'test-bucket',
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

    it('deleteConversation throws NotFoundException when DIAL Core reports 404 with no status on the error body', async () => {
      vi.spyOn(mockDialClient.client, 'deleteConversation').mockResolvedValue({
        error: { message: 'Not found' },
        response: new Response(null, { status: 404 }),
      } as never);

      await expect(
        service.deleteConversation(
          'gpt-4o__Already deleted__uuid',
          'test-token',
          'test-bucket',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
