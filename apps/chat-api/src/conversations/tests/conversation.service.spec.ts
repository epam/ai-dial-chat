import { describe, expect, it, vi } from 'vitest';
import { ConversationService } from '../conversation.service';
import { CompletionMode } from '../dto/send-completion.dto';
import type { StreamCompletionRequest } from '../streaming/stream-completion-request';
import { staticCredentials } from '../streaming/tests/conversation-streaming.fixtures';

/*
 * ConversationService is a pure delegation facade — its business logic now
 * lives in ConversationPersistenceService, ConversationListingService,
 * ConversationLifecycleService, and ConversationStreamingService (see
 * openspec/changes/archive/2026-08-07-split-conversation-service/design.md). These tests only
 * verify each facade method forwards to the right sub-service unchanged;
 * behavior is covered by that sub-service's own spec.
 */
describe('ConversationService facade', () => {
  const makeService = () => {
    const persistenceService = {
      getConversation: vi.fn().mockResolvedValue('persistence-get'),
    };
    const listingService = {
      listConversations: vi.fn().mockResolvedValue('listing-list'),
      getConversationTitles: vi.fn().mockResolvedValue({ items: [] }),
      getConversationMetadata: vi.fn().mockResolvedValue('listing-metadata'),
    };
    const lifecycleService = {
      createConversation: vi.fn().mockResolvedValue('lifecycle-create'),
      deleteConversation: vi.fn().mockResolvedValue(undefined),
      renameConversation: vi.fn().mockResolvedValue('lifecycle-rename'),
      duplicateConversation: vi.fn().mockResolvedValue('lifecycle-duplicate'),
      pinConversation: vi.fn().mockResolvedValue(undefined),
      deleteConversations: vi.fn().mockResolvedValue('lifecycle-delete-many'),
      deleteAllConversations: vi.fn().mockResolvedValue('lifecycle-delete-all'),
    };
    async function* fakeStream() {
      yield new Uint8Array();
    }
    const streamingService = {
      streamCompletion: vi.fn().mockReturnValue(fakeStream()),
      resolveBackgroundAttach: vi.fn().mockResolvedValue(null),
      saveClientConversation: vi.fn().mockResolvedValue('client-save'),
      stopBackgroundGeneration: vi.fn().mockResolvedValue('not_background'),
      stopForegroundGeneration: vi.fn().mockResolvedValue('not_found'),
      watchConversation: vi.fn().mockResolvedValue('streaming-watch'),
    };
    const conversationNamingService = {
      generateTitle: vi.fn().mockResolvedValue('naming-generate-title'),
    };
    const conversationReadStateService = {
      markViewed: vi.fn().mockResolvedValue(undefined),
      markUnviewed: vi.fn().mockResolvedValue(undefined),
    };

    const publishedFolderAttachments = {
      resolve: vi.fn(async (conversation: unknown) => conversation),
    };

    const titleStreamService = {
      admit: vi.fn().mockReturnValue('title-stream-admission'),
      streamTitles: vi.fn().mockResolvedValue(undefined),
    };

    const service = new ConversationService(
      persistenceService as never,
      listingService as never,
      lifecycleService as never,
      streamingService as never,
      conversationNamingService as never,
      conversationReadStateService as never,
      publishedFolderAttachments as never,
      titleStreamService as never,
    );

    return {
      service,
      publishedFolderAttachments,
      persistenceService,
      listingService,
      lifecycleService,
      streamingService,
      conversationNamingService,
      conversationReadStateService,
      titleStreamService,
    };
  };

  it('delegates title stream admission and streaming to ConversationTitleStreamService', async () => {
    const { service, titleStreamService } = makeService();
    const res = {} as never;

    const admission = service.admitConversationTitleStream(['id']);
    await service.streamConversationTitles(admission as never, 'token', res);

    expect(titleStreamService.admit).toHaveBeenCalledWith(['id']);
    expect(titleStreamService.streamTitles).toHaveBeenCalledWith(
      'title-stream-admission',
      'token',
      res,
    );
  });

  it('reads getConversation from ConversationPersistenceService', async () => {
    const { service, persistenceService } = makeService();

    const result = await service.getConversation('path', 'token', 'bucket');

    expect(persistenceService.getConversation).toHaveBeenCalledWith(
      'path',
      'token',
      'bucket',
    );
    expect(result).toBe('persistence-get');
  });

  it('returns the conversation with its published folder attachments resolved', async () => {
    const { service, publishedFolderAttachments } = makeService();
    publishedFolderAttachments.resolve.mockResolvedValue(
      'resolved-conversation',
    );

    const result = await service.getConversation('path', 'token', 'bucket');

    expect(publishedFolderAttachments.resolve).toHaveBeenCalledWith(
      'persistence-get',
      'path',
      'token',
      'bucket',
    );
    expect(result).toBe('resolved-conversation');
  });

  it('delegates listConversations to ConversationListingService', async () => {
    const { service, listingService } = makeService();

    const result = await service.listConversations(
      'token',
      'bucket',
      50,
      'cursor',
    );

    expect(listingService.listConversations).toHaveBeenCalledWith(
      'token',
      'bucket',
      50,
      'cursor',
    );
    expect(result).toBe('listing-list');
  });

  it('delegates getConversationMetadata to ConversationListingService', async () => {
    const { service, listingService } = makeService();

    const result = await service.getConversationMetadata(
      'path',
      'token',
      'bucket',
      true,
    );

    expect(listingService.getConversationMetadata).toHaveBeenCalledWith(
      'path',
      'token',
      'bucket',
      true,
    );
    expect(result).toBe('listing-metadata');
  });

  it('delegates createConversation to ConversationLifecycleService', async () => {
    const { service, lifecycleService } = makeService();

    const result = await service.createConversation(
      'first message',
      'token',
      'bucket',
      'deployment-id',
      { form_value: {} } as never,
    );

    expect(lifecycleService.createConversation).toHaveBeenCalledWith(
      'first message',
      'token',
      'bucket',
      'deployment-id',
      { form_value: {} },
    );
    expect(result).toBe('lifecycle-create');
  });

  it('delegates deleteConversation to ConversationLifecycleService', async () => {
    const { service, lifecycleService } = makeService();

    await service.deleteConversation('path', 'token', 'bucket');

    expect(lifecycleService.deleteConversation).toHaveBeenCalledWith(
      'path',
      'token',
      'bucket',
    );
  });

  it('delegates renameConversation to ConversationLifecycleService', async () => {
    const { service, lifecycleService } = makeService();

    const result = await service.renameConversation(
      'path',
      'new title',
      'token',
      'bucket',
    );

    expect(lifecycleService.renameConversation).toHaveBeenCalledWith(
      'path',
      'new title',
      'token',
      'bucket',
    );
    expect(result).toBe('lifecycle-rename');
  });

  it('delegates duplicateConversation to ConversationLifecycleService', async () => {
    const { service, lifecycleService } = makeService();

    const result = await service.duplicateConversation(
      'source-path',
      'token',
      'bucket',
    );

    expect(lifecycleService.duplicateConversation).toHaveBeenCalledWith(
      'source-path',
      'token',
      'bucket',
    );
    expect(result).toBe('lifecycle-duplicate');
  });

  it('delegates pinConversation to ConversationLifecycleService', async () => {
    const { service, lifecycleService } = makeService();

    await service.pinConversation('conv-id', true, 'token', 'bucket');

    expect(lifecycleService.pinConversation).toHaveBeenCalledWith(
      'conv-id',
      true,
      'token',
      'bucket',
    );
  });

  it('delegates deleteConversations to ConversationLifecycleService', async () => {
    const { service, lifecycleService } = makeService();

    const result = await service.deleteConversations(
      ['a', 'b'],
      'token',
      'bucket',
    );

    expect(lifecycleService.deleteConversations).toHaveBeenCalledWith(
      ['a', 'b'],
      'token',
      'bucket',
    );
    expect(result).toBe('lifecycle-delete-many');
  });

  it('delegates deleteAllConversations to ConversationLifecycleService', async () => {
    const { service, lifecycleService } = makeService();

    const result = await service.deleteAllConversations('token', 'bucket');

    expect(lifecycleService.deleteAllConversations).toHaveBeenCalledWith(
      'token',
      'bucket',
    );
    expect(result).toBe('lifecycle-delete-all');
  });

  it('delegates streamCompletion to ConversationStreamingService', async () => {
    const { service, streamingService } = makeService();
    const onReadyToStream = vi.fn();

    const chunks: (string | Uint8Array)[] = [];
    const request: StreamCompletionRequest = {
      conversationPath: 'path',
      credentials: staticCredentials('token'),
      bucket: 'bucket',
      generationId: 'gen-id',
      mode: CompletionMode.Append,
      message: 'message',
      model: 'model',
      ownerKey: 'session-id',
      onReadyToStream,
      sub: 'user-id',
      clientChannelId: 'channel-id',
    };
    for await (const chunk of service.streamCompletion(request)) {
      chunks.push(chunk);
    }

    expect(streamingService.streamCompletion).toHaveBeenCalledWith(request);
    expect(chunks).toHaveLength(1);
  });

  it('delegates watchConversation to ConversationStreamingService', async () => {
    const { service, streamingService } = makeService();

    const signal = new AbortController().signal;
    const result = await service.watchConversation(
      'path',
      'token',
      'bucket',
      signal,
    );

    expect(streamingService.watchConversation).toHaveBeenCalledWith(
      'path',
      'token',
      'bucket',
      signal,
    );
    expect(result).toBe('streaming-watch');
  });

  it('delegates generateTitle to ConversationNamingService with a session-qualified path', async () => {
    const { service, conversationNamingService } = makeService();

    const result = await service.generateTitle(
      'gpt-4o__Chat',
      'token',
      'test-bucket',
    );

    expect(conversationNamingService.generateTitle).toHaveBeenCalledWith(
      'test-bucket/gpt-4o__Chat',
      'token',
      'test-bucket',
      undefined,
    );
    expect(result).toBe('naming-generate-title');
  });

  it('delegates markConversationViewed to ConversationReadStateService with the conversation resource URL', async () => {
    const { service, conversationReadStateService } = makeService();

    await service.markConversationViewed(
      'gpt-4o__Chat',
      'token',
      'test-bucket',
    );

    expect(conversationReadStateService.markViewed).toHaveBeenCalledWith(
      'conversations/test-bucket/gpt-4o__Chat',
      'token',
      'test-bucket',
    );
  });

  it('delegates markConversationUnviewed to ConversationReadStateService with the conversation resource URL', async () => {
    const { service, conversationReadStateService } = makeService();

    await service.markConversationUnviewed(
      'gpt-4o__Chat',
      'token',
      'test-bucket',
    );

    expect(conversationReadStateService.markUnviewed).toHaveBeenCalledWith(
      'conversations/test-bucket/gpt-4o__Chat',
      'token',
      'test-bucket',
    );
  });

  it.each([
    ['markConversationViewed', 'markViewed'],
    ['markConversationUnviewed', 'markUnviewed'],
  ] as const)(
    '%s encodes the plain path once when building the conversation resource URL',
    async (method, readStateMethod) => {
      const { service, conversationReadStateService } = makeService();

      await service[method](
        'gpt-4o__50%25 done%2FQ1__r1',
        'token',
        'test-bucket',
      );
      await service[method]('gpt-4o__My chat__r2', 'token', 'test-bucket');

      expect(
        conversationReadStateService[readStateMethod],
      ).toHaveBeenNthCalledWith(
        1,
        'conversations/test-bucket/gpt-4o__50%2525%20done%252FQ1__r1',
        'token',
        'test-bucket',
      );
      expect(
        conversationReadStateService[readStateMethod],
      ).toHaveBeenNthCalledWith(
        2,
        'conversations/test-bucket/gpt-4o__My%20chat__r2',
        'token',
        'test-bucket',
      );
    },
  );
});
