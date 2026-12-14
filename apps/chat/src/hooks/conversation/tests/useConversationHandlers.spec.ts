import * as chatHooks from '@epam/ai-dial-chat-hooks/conversation';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  conversationsApi,
  filesApi,
  rateApi,
} from '../../../server-api/api-client';
import { useConversationHandlers } from '../useConversationHandlers';

vi.mock('@epam/ai-dial-chat-hooks/conversation', () => ({
  useConversationHandlers: vi.fn(),
}));
vi.mock('../../../server-api/api-client', () => ({
  conversationsApi: { deleteConversation: vi.fn() },
  filesApi: { uploadFile: vi.fn() },
  rateApi: { rateMessage: vi.fn() },
}));

type Params = Parameters<typeof useConversationHandlers>[0];

describe('useConversationHandlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('adds the configured files, rate and conversations clients', () => {
    const params = { conversationId: 'chat-1' } as unknown as Params;

    renderHook(() => useConversationHandlers(params));

    expect(chatHooks.useConversationHandlers).toHaveBeenCalledWith({
      conversationId: 'chat-1',
      conversationsApi,
      filesApi,
      rateApi,
    });
  });

  it("keeps the caller's conversations client", () => {
    const dataSourceApi = { deleteConversation: vi.fn() };
    const params = {
      conversationId: 'chat-1',
      conversationsApi: dataSourceApi,
    } as unknown as Params;

    renderHook(() => useConversationHandlers(params));

    expect(chatHooks.useConversationHandlers).toHaveBeenCalledWith(
      expect.objectContaining({ conversationsApi: dataSourceApi }),
    );
  });
});
