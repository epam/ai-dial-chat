import * as chatHooks from '@epam/ai-dial-chat-hooks/catalog';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getConversationPublishDependencies,
  publishConversation,
} from '../../../server-api/conversation-publish.api';
import { getPublishRules } from '../../../server-api/publish-rules.api';
import { usePublishConversationController } from '../usePublishConversationController';
import { usePublishDependencyIconResolver } from '../usePublishDependencyIconResolver';

vi.mock('@epam/ai-dial-chat-hooks/catalog', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-chat-hooks/catalog')
  >()),
  usePublishDependencies: vi.fn(() => ({ dependencies: [], isLoading: false })),
}));
vi.mock('../../../server-api/conversation-publish.api', () => ({
  getConversationPublishDependencies: vi.fn(),
  publishConversation: vi.fn(),
}));
vi.mock('../../../server-api/publish-rules.api', () => ({
  getPublishRules: vi.fn(),
}));
vi.mock('../usePublishDependencyIconResolver', () => ({
  usePublishDependencyIconResolver: vi.fn(),
}));

const resolveIcon = vi.fn(() => 'icon.svg');
const PATH = 'conversations/bucket/chat-1';

const renderController = () =>
  renderHook(() =>
    usePublishConversationController({ isOpen: true, conversationPath: PATH }),
  );

describe('usePublishConversationController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePublishDependencyIconResolver).mockReturnValue(resolveIcon);
  });

  it('loads the conversation dependencies with the app icon resolver', async () => {
    vi.mocked(getConversationPublishDependencies).mockResolvedValue({
      dependencies: [{ id: 'models/gpt', name: 'GPT', type: 'model' }],
    } as never);
    renderController();

    const { isOpen, entityId, loadDependencies } = vi.mocked(
      chatHooks.usePublishDependencies,
    ).mock.calls[0][0];
    const dependencies = await loadDependencies(PATH);

    expect(isOpen).toBe(true);
    expect(entityId).toBe(PATH);
    expect(getConversationPublishDependencies).toHaveBeenCalledWith(PATH);
    expect(dependencies).toHaveLength(1);
    expect(resolveIcon).toHaveBeenCalled();
  });

  it('publishes the conversation to the joined folder path', async () => {
    const rules = [{ source: 'roles', function: 'Equal', targets: ['a'] }];
    const { result } = renderController();

    await result.current.publishConversation(
      ['Org', 'A'],
      'Ann',
      rules as never,
    );

    expect(publishConversation).toHaveBeenCalledWith(
      PATH,
      'Org/A',
      'Ann',
      rules,
    );
  });

  it('reads the existing rules of a folder by its joined path', () => {
    const { result } = renderController();

    result.current.fetchExistingRules(['Org']);

    expect(getPublishRules).toHaveBeenCalledWith('Org');
  });
});
