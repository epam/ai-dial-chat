import { UnpublishOutcome } from '@epam/ai-dial-chat-api-client';
import { PublicationRuleFunction } from '@epam/ai-dial-publish-panel';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationsApi } from '../api-client';
import {
  getConversationPublishDependencies,
  publishConversation,
  unpublishConversation,
} from '../conversation-publish.api';

vi.mock('../api-client', () => ({
  conversationsApi: {
    publishConversation: vi.fn(),
    unpublishConversation: vi.fn(),
    getConversationPublishHistory: vi.fn(),
    getConversationPublishDependencies: vi.fn(),
  },
}));

describe('conversation-publish API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('forwards the path, folderPath and author to the generated client', async () => {
    vi.mocked(conversationsApi.publishConversation).mockResolvedValue({
      path: 'conversations/bucket-123/my-conversation',
      folderPath: 'Organization/Data Science',
      publishedAt: '2026-07-15T10:00:00.000Z',
      publishedBy: 'Test User',
    });

    await publishConversation(
      'bucket-123/my-conversation',
      'Organization/Data Science',
      'DIAL Team',
    );

    expect(conversationsApi.publishConversation).toHaveBeenCalledWith({
      path: 'bucket-123/my-conversation',
      publishConversationDto: {
        folderPath: 'Organization/Data Science',
        author: 'DIAL Team',
      },
    });
  });

  it('forwards rules mapped to the request shape', async () => {
    vi.mocked(conversationsApi.publishConversation).mockResolvedValue({
      path: 'conversations/bucket-123/my-conversation',
      folderPath: 'Organization',
      publishedAt: '2026-07-15T10:00:00.000Z',
      publishedBy: 'Test User',
    });

    await publishConversation(
      'bucket-123/my-conversation',
      'Organization',
      '',
      [
        {
          source: 'role',
          function: PublicationRuleFunction.Contain,
          targets: ['engineering'],
        },
      ],
    );

    expect(conversationsApi.publishConversation).toHaveBeenCalledWith({
      path: 'bucket-123/my-conversation',
      publishConversationDto: {
        folderPath: 'Organization',
        rules: [
          { source: 'role', function: 'CONTAIN', targets: ['engineering'] },
        ],
      },
    });
  });

  it('sends no rules key without rules', async () => {
    vi.mocked(conversationsApi.publishConversation).mockResolvedValue({
      path: 'conversations/bucket-123/my-conversation',
      folderPath: 'Organization',
      publishedAt: '2026-07-15T10:00:00.000Z',
      publishedBy: 'Test User',
    });

    await publishConversation('bucket-123/my-conversation', 'Organization', '');

    const [call] = vi.mocked(conversationsApi.publishConversation).mock.calls;
    expect(call[0].publishConversationDto).not.toHaveProperty('rules');
  });
});

describe('unpublishConversation', () => {
  const unpublishResult = {
    path: 'conversations/bucket-123/my-conversation',
    folderPath: 'Organization/Shared chats',
    requestedAt: '2026-08-13T10:00:00.000Z',
    requestedBy: 'Test User',
    outcome: UnpublishOutcome.Requested,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('forwards the bucket-relative path and folderPath to the generated client', async () => {
    vi.mocked(conversationsApi.unpublishConversation).mockResolvedValue(
      unpublishResult,
    );

    await unpublishConversation(
      'bucket-123/my-conversation',
      'Organization/Shared chats',
    );

    expect(conversationsApi.unpublishConversation).toHaveBeenCalledWith({
      path: 'bucket-123/my-conversation',
      unpublishConversationDto: { folderPath: 'Organization/Shared chats' },
    });
  });

  it('never sends a rules array', async () => {
    vi.mocked(conversationsApi.unpublishConversation).mockResolvedValue(
      unpublishResult,
    );

    await unpublishConversation('bucket-123/my-conversation', 'Organization');

    const [call] = vi.mocked(conversationsApi.unpublishConversation).mock.calls;
    expect(call[0].unpublishConversationDto).not.toHaveProperty('rules');
  });

  it('resolves with the request-shaped result, not a publish-shaped one', async () => {
    vi.mocked(conversationsApi.unpublishConversation).mockResolvedValue(
      unpublishResult,
    );

    const result = await unpublishConversation(
      'bucket-123/my-conversation',
      'Organization/Shared chats',
    );

    expect(result.requestedAt).toBe('2026-08-13T10:00:00.000Z');
    expect(result).not.toHaveProperty('publishedAt');
  });
  it('trims the author before sending it', async () => {
    vi.mocked(conversationsApi.publishConversation).mockResolvedValue({
      path: 'conversations/bucket-123/my-conversation',
      folderPath: 'Organization',
      publishedAt: '2026-07-15T10:00:00.000Z',
      publishedBy: 'Test User',
    });

    await publishConversation(
      'bucket-123/my-conversation',
      'Organization',
      '  DIAL Team  ',
    );

    expect(conversationsApi.publishConversation).toHaveBeenCalledWith({
      path: 'bucket-123/my-conversation',
      publishConversationDto: {
        folderPath: 'Organization',
        author: 'DIAL Team',
      },
    });
  });

  it('omits the author key entirely when it is blank, so the backend falls back', async () => {
    vi.mocked(conversationsApi.publishConversation).mockResolvedValue({
      path: 'conversations/bucket-123/my-conversation',
      folderPath: 'Organization',
      publishedAt: '2026-07-15T10:00:00.000Z',
      publishedBy: 'Test User',
    });

    await publishConversation(
      'bucket-123/my-conversation',
      'Organization',
      '   ',
    );

    expect(conversationsApi.publishConversation).toHaveBeenCalledWith({
      path: 'bucket-123/my-conversation',
      publishConversationDto: { folderPath: 'Organization' },
    });
  });

  it('reads the publish dependencies of a conversation by its path', async () => {
    const result = {
      dependencies: [
        { id: 'skills/b/Docs', name: 'Docs', type: 'skill', location: '' },
      ],
    } as never;
    vi.mocked(
      conversationsApi.getConversationPublishDependencies,
    ).mockResolvedValue(result);

    const response = await getConversationPublishDependencies(
      'bucket-123/my-conversation',
    );

    expect(response).toBe(result);
    expect(
      conversationsApi.getConversationPublishDependencies,
    ).toHaveBeenCalledWith({ path: 'bucket-123/my-conversation' });
  });
});
