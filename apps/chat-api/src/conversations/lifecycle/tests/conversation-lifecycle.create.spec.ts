import { NotFoundException } from '@nestjs/common';
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { handleDialSdkError } from '../../../common/dial/dial-error.mapper';
import type { DialClientService } from '../../../dial/dial-client.service';
import { ConversationLifecycleService } from '../conversation-lifecycle.service';
import {
  UUID_REGEX,
  ISO_REGEX,
  setupLifecycleService,
} from './conversation-lifecycle.fixtures';

vi.mock('../../../common/dial/dial-error.mapper', () => ({
  handleDialSdkError: vi.fn(),
}));

describe('ConversationLifecycleService', () => {
  let service: ConversationLifecycleService;
  let mockDialClient: DialClientService;

  beforeEach(() => {
    ({ service, mockDialClient } = setupLifecycleService());
  });

  describe('createConversation', () => {
    it('saves the conversation using the expected Core resource name', async () => {
      const saveConversationSpy = vi.spyOn(
        mockDialClient.client,
        'saveConversation',
      );

      await service.createConversation(
        'What do you want to do?',
        'test-token',
        'test-bucket',
        'form-example',
      );

      expect(saveConversationSpy).toHaveBeenCalledWith(
        'test-bucket',
        expect.stringMatching(
          /^form-example__What%20do%20you%20want%20to%20do%3F__[\w-]+$/,
        ),
        expect.any(Object),
      );
    });

    it('does not double-encode percent-encoded deployment ID segments', async () => {
      const saveConversationSpy = vi.spyOn(
        mockDialClient.client,
        'saveConversation',
      );
      const deploymentId = 'applications/catalog/Team%2FApp%20One__0.0.1';

      const result = await service.createConversation(
        'Hello',
        'test-token',
        'test-bucket',
        deploymentId,
      );

      expect(saveConversationSpy).toHaveBeenCalledWith(
        'test-bucket',
        expect.stringMatching(
          /^applications\/catalog\/Team%2FApp%20One__0\.0\.1__Hello__[\w-]+$/,
        ),
        expect.any(Object),
      );
      expect(result.model.id).toBe(deploymentId);
      expect(result.assistantModelId).toBe(deploymentId);
    });

    it('uses a non-empty fallback name for conversations without message text', async () => {
      const result = await service.createConversation(
        '',
        'test-token',
        'test-bucket',
        'form-example',
        { form_value: { answer: 'yes' } },
      );

      expect(result.name).toBe('New chat');
      expect(result.id).toMatch(
        /^test-bucket\/form-example__New chat__[0-9a-f-]{36}$/,
      );
    });

    it('returns a conversation with a UUID-format id', async () => {
      const result = await service.createConversation(
        'Hello',
        'test-token',
        'test-bucket',
        'gpt-4o',
      );
      expect(result.id).toMatch(/.*__.*/); // id format: folderId/path
    });

    it('returns a conversation with one user message containing the firstMessage content', async () => {
      const result = await service.createConversation(
        'Hello world',
        'test-token',
        'test-bucket',
        'gpt-4o',
      );
      expect(result.messages).toHaveLength(1);
      expect(result.messages[0].role).toBe('user');
      expect(result.messages[0].content).toBe('Hello world');
    });

    it('gives the message a UUID-format id', async () => {
      const result = await service.createConversation(
        'Hello',
        'test-token',
        'test-bucket',
        'gpt-4o',
      );
      expect(result.messages[0].id).toMatch(UUID_REGEX);
    });

    it('gives the message an ISO-8601 timestamp', async () => {
      const result = await service.createConversation(
        'Hello',
        'test-token',
        'test-bucket',
        'gpt-4o',
      );
      expect(result.messages[0].timestamp).toMatch(ISO_REGEX);
    });

    it('generates a unique id for each conversation', async () => {
      const a = await service.createConversation(
        'First',
        'test-token',
        'test-bucket',
        'gpt-4o',
      );
      const b = await service.createConversation(
        'Second',
        'test-token',
        'test-bucket',
        'gpt-4o',
      );
      expect(a.id).not.toBe(b.id);
    });

    it('uses deploymentId for model.id and assistantModelId', async () => {
      const result = await service.createConversation(
        'Hello',
        'test-token',
        'test-bucket',
        'my-catalog-item',
      );
      expect(result.model.id).toBe('my-catalog-item');
      expect(result.assistantModelId).toBe('my-catalog-item');
    });

    it('uses the base name for the conversation title', async () => {
      const result = await service.createConversation(
        'What is AI?',
        'test-token',
        'test-bucket',
        'gpt-4o',
      );

      expect(result.name).toBe('What is AI?');
    });

    it('always appends a UUID suffix to the conversation path', async () => {
      const getMetadataSpy = vi.spyOn(
        mockDialClient.client,
        'getConversationMetadata',
      );
      const saveSpy = vi.spyOn(mockDialClient.client, 'saveConversation');

      const result = await service.createConversation(
        'What is AI?',
        'test-token',
        'test-bucket',
        'gpt-4o',
      );

      expect(getMetadataSpy).not.toHaveBeenCalled();
      expect(result.id).toMatch(
        /^test-bucket\/gpt-4o__What is AI\?__[0-9a-f-]{36}$/,
      );
      expect(saveSpy).toHaveBeenCalledWith(
        'test-bucket',
        expect.stringMatching(/^gpt-4o__What%20is%20AI%3F__[\w-]+$/),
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

    it('createConversation throws NotFoundException for a 404 upstream response on the save call', async () => {
      vi.spyOn(mockDialClient.client, 'saveConversation').mockResolvedValue({
        error: { message: 'Not found' },
        response: new Response(null, { status: 404 }),
      } as never);

      await expect(
        service.createConversation(
          'Hello',
          'test-token',
          'test-bucket',
          'gpt-4o',
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
