import {
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { handleDialSdkError } from '../../../common/dial/dial-error.mapper';
import type { DialClientService } from '../../../dial/dial-client.service';
import { BackgroundGenerationStatus } from '../../dto/background-generation.dto';
import { ConversationLifecycleService } from '../conversation-lifecycle.service';
import {
  TEST_CONVERSATION,
  setupLifecycleService,
} from './conversation-lifecycle.fixtures';

vi.mock('../../../common/dial/dial-error.mapper', () => ({
  handleDialSdkError: vi.fn(),
}));

describe('ConversationLifecycleService', () => {
  let service: ConversationLifecycleService;
  let mockDialClient: DialClientService;
  let mockReadStateService: {
    getReadBefore: ReturnType<typeof vi.fn>;
    addViewed: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    ({ service, mockDialClient, mockReadStateService } =
      setupLifecycleService());
  });

  describe('plain conversation paths — mutations', () => {
    /* The BFF receives a plain path; DIAL Core receives it encoded once. */
    const conversationPath =
      'applications/catalog/App One__0.0.1__50%25 done%2FQ1';
    const coreConversationPath =
      'applications/catalog/App%20One__0.0.1__50%2525%20done%252FQ1';

    it('renames at the same path without moving the resource', async () => {
      const moveSpy = vi.spyOn(mockDialClient.client, 'moveResource');
      const getSpy = vi
        .spyOn(mockDialClient.client, 'getConversation')
        .mockResolvedValue({
          data: {
            ...TEST_CONVERSATION,
            name: 'Old Title',
            llmNamingDone: true,
          },
          response: new Response(null, { headers: { etag: '"v1"' } }),
        } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({ data: {} } as never);

      const result = await service.renameConversation(
        conversationPath,
        'renamed',
        'test-token',
        'test-bucket',
      );

      expect(moveSpy).not.toHaveBeenCalled();
      expect(getSpy).toHaveBeenCalledWith(
        'test-bucket',
        coreConversationPath,
        expect.any(Object),
      );
      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        coreConversationPath,
        expect.objectContaining({
          headers: expect.objectContaining({ 'If-Match': '"v1"' }),
          body: expect.objectContaining({
            name: 'renamed',
            llmNamingDone: true,
          }),
        }),
      );
      expect(result).toEqual({ name: 'renamed' });
    });

    it('re-reads and renames the newer version when the conversation changed in between', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation')
        .mockResolvedValueOnce({
          data: { ...TEST_CONVERSATION, messages: [] },
          response: new Response(null, { headers: { etag: '"v1"' } }),
        } as never)
        .mockResolvedValueOnce({
          data: {
            ...TEST_CONVERSATION,
            messages: [{ role: 'assistant', content: 'final answer' }],
          },
          response: new Response(null, { headers: { etag: '"v2"' } }),
        } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValueOnce({
          error: { message: 'Precondition failed' },
          response: new Response(null, { status: 412 }),
        } as never)
        .mockResolvedValueOnce({ data: {} } as never);

      await service.renameConversation(
        conversationPath,
        'renamed',
        'test-token',
        'test-bucket',
      );

      expect(saveSpy).toHaveBeenCalledTimes(2);
      expect(saveSpy).toHaveBeenLastCalledWith(
        'test-bucket',
        coreConversationPath,
        expect.objectContaining({
          headers: expect.objectContaining({ 'If-Match': '"v2"' }),
          body: expect.objectContaining({
            name: 'renamed',
            messages: [{ role: 'assistant', content: 'final answer' }],
          }),
        }),
      );
    });

    it('falls back to the unconditional save when conflicts persist and nothing is pending', async () => {
      const getSpy = vi
        .spyOn(mockDialClient.client, 'getConversation')
        .mockResolvedValue({
          data: { ...TEST_CONVERSATION, messages: [] },
          response: new Response(null, { headers: { etag: '"v1"' } }),
        } as never);
      const precondition = {
        error: { message: 'Precondition failed' },
        response: new Response(null, { status: 412 }),
      } as never;
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValueOnce(precondition)
        .mockResolvedValueOnce(precondition)
        .mockResolvedValueOnce(precondition)
        .mockResolvedValueOnce({ data: {} } as never);

      const result = await service.renameConversation(
        conversationPath,
        'renamed',
        'test-token',
        'test-bucket',
      );

      expect(result).toEqual({ name: 'renamed' });
      expect(getSpy).toHaveBeenCalledTimes(4);
      expect(saveSpy).toHaveBeenCalledTimes(4);
      const lastCall = saveSpy.mock.calls[3][2] as {
        headers: Record<string, string>;
        body: unknown;
      };
      expect(lastCall.headers['If-Match']).toBeUndefined();
      expect(lastCall.body).toMatchObject({ name: 'renamed' });
    });

    it('throws ServiceUnavailableException when conflicts persist while an answer is pending', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: {
          ...TEST_CONVERSATION,
          messages: [
            {
              role: 'assistant',
              content: '',
              backgroundGeneration: {
                generationId: 'gen-1',
                status: BackgroundGenerationStatus.Pending,
                startedAt: 1,
              },
            },
          ],
        },
        response: new Response(null, { headers: { etag: '"v1"' } }),
      } as never);
      const saveSpy = vi
        .spyOn(mockDialClient.client, 'saveConversation')
        .mockResolvedValue({
          error: { message: 'Precondition failed' },
          response: new Response(null, { status: 412 }),
        } as never);

      await expect(
        service.renameConversation(
          conversationPath,
          'renamed',
          'test-token',
          'test-bucket',
        ),
      ).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(saveSpy).toHaveBeenCalledTimes(3);
    });

    it('throws NotFoundException when the conversation to rename does not exist', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: null,
        error: { status: 404 },
      } as never);
      vi.mocked(handleDialSdkError).mockImplementationOnce(() => {
        throw new Error('not found');
      });

      await expect(
        service.renameConversation(
          conversationPath,
          'renamed',
          'test-token',
          'test-bucket',
        ),
      ).rejects.toThrow('Conversation not found');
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

    it('renameConversation throws ConflictException for a 409 upstream response on the save call', async () => {
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: TEST_CONVERSATION,
        response: new Response(null),
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        error: { message: 'Conflict' },
        response: new Response(null, { status: 409 }),
      } as never);

      await expect(
        service.renameConversation(
          'gpt-4o__Chat',
          'New title',
          'test-token',
          'test-bucket',
        ),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('renameConversation keeps the read state of a read chat', () => {
    const chatPath = 'gpt-4o__Chat__11111111-1111-1111-1111-111111111111';
    const chatUrl = `conversations/test-bucket/${chatPath}`;
    const BASELINE = 1000;

    const arrange = (opts: {
      path?: string;
      updatedAt?: number;
      readState?: 'ok' | 'unavailable';
    }) => {
      const path = opts.path ?? chatPath;
      vi.spyOn(mockDialClient.client, 'getConversation').mockResolvedValue({
        data: { ...TEST_CONVERSATION, name: 'Old' },
        response: new Response(null, { headers: { etag: '"v1"' } }),
      } as never);
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        data: {},
      } as never);
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockResolvedValue({
        data: { updatedAt: opts.updatedAt ?? 500 },
      } as never);
      mockReadStateService.getReadBefore.mockResolvedValue(
        opts.readState === 'unavailable' ? null : BASELINE,
      );
      return () =>
        service.renameConversation(
          path,
          'renamed',
          'test-token',
          'test-bucket',
        );
    };

    it('adds a chat last updated before the baseline to the viewed ids', async () => {
      const rename = arrange({ updatedAt: 500 });

      await expect(rename()).resolves.toEqual({ name: 'renamed' });

      expect(mockReadStateService.addViewed).toHaveBeenCalledExactlyOnceWith(
        chatUrl,
        'test-token',
        'test-bucket',
      );
    });

    it('leaves an unread chat unread', async () => {
      const rename = arrange({ updatedAt: 2000 });

      await rename();

      expect(mockReadStateService.addViewed).not.toHaveBeenCalled();
    });

    it('renames without touching read state when it is unavailable', async () => {
      const rename = arrange({ readState: 'unavailable' });

      await expect(rename()).resolves.toEqual({ name: 'renamed' });

      expect(mockReadStateService.addViewed).not.toHaveBeenCalled();
    });

    it('still renames when the viewed ids cannot be updated', async () => {
      const rename = arrange({ updatedAt: 500 });
      mockReadStateService.addViewed.mockRejectedValue(
        new Error('DIAL Core 503'),
      );

      await expect(rename()).resolves.toEqual({ name: 'renamed' });
    });

    it('leaves read state alone when the chat metadata cannot be read', async () => {
      const rename = arrange({});
      vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      ).mockResolvedValue({
        data: null,
        error: { status: 500 },
        response: new Response(null, { status: 500 }),
      } as never);

      await expect(rename()).resolves.toEqual({ name: 'renamed' });

      expect(mockReadStateService.addViewed).not.toHaveBeenCalled();
    });

    it('does not touch the regular read state when a scheduler run is renamed', async () => {
      const rename = arrange({
        path: '.scheduler/sched_abc/gpt-4o__Run__c7aeee4c-c01f-41f2-b0db-b8a1a39943f5',
        updatedAt: 500,
      });

      await rename();

      expect(mockReadStateService.getReadBefore).not.toHaveBeenCalled();
      expect(mockReadStateService.addViewed).not.toHaveBeenCalled();
    });

    it('does not mark anything viewed when the rename fails', async () => {
      const rename = arrange({ updatedAt: 500 });
      vi.spyOn(mockDialClient.client, 'getConversation').mockRejectedValue({
        error: { status: 404 },
      } as never);

      await expect(rename()).rejects.toBeInstanceOf(NotFoundException);

      expect(mockReadStateService.addViewed).not.toHaveBeenCalled();
    });
  });
});
