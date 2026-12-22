import * as chatHooks from '@epam/ai-dial-chat-hooks/conversation';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationI18nKeys } from '../../../constants/translation-keys';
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

const handlers = {
  handleSend: vi.fn().mockResolvedValue(undefined),
  handleRegenerateMessage: vi.fn(),
  handleButtonSelect: vi.fn(),
  handleConfirmStarter: vi.fn(),
  handleEditMessage: vi.fn(),
  handleDeleteMessage: vi.fn(),
};

describe('useConversationHandlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(chatHooks.useConversationHandlers).mockReturnValue(
      handlers as unknown as chatHooks.UseConversationHandlersResult,
    );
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

  it('rejects blocked sends without mutating the conversation and leaves deletion available', async () => {
    const { result } = renderHook(() =>
      useConversationHandlers({
        conversationId: 'projects/bucket/q4/.conversations/chat',
        isGenerationDisabled: true,
      } as unknown as Params),
    );

    await expect(
      result.current.handleSend('Keep my draft', []),
    ).rejects.toThrow(ConversationI18nKeys.ModelUnavailableNotice);
    expect(handlers.handleSend).not.toHaveBeenCalled();
    expect(result.current.handleDeleteMessage).toBe(
      handlers.handleDeleteMessage,
    );
  });

  it('blocks regeneration, edited submissions, starters and pending starter confirmations', async () => {
    const { result } = renderHook(() =>
      useConversationHandlers({
        isGenerationDisabled: true,
      } as unknown as Params),
    );

    result.current.handleRegenerateMessage(1);
    await result.current.handleEditMessage(0, 'Edited question', [], []);
    result.current.handleButtonSelect({} as never);
    result.current.handleConfirmStarter();

    expect(handlers.handleRegenerateMessage).not.toHaveBeenCalled();
    expect(handlers.handleEditMessage).not.toHaveBeenCalled();
    expect(handlers.handleButtonSelect).not.toHaveBeenCalled();
    expect(handlers.handleConfirmStarter).not.toHaveBeenCalled();
  });

  it('restores the original generation handlers when the selection becomes compatible', () => {
    const { result, rerender } = renderHook(
      ({ isGenerationDisabled }) =>
        useConversationHandlers({ isGenerationDisabled } as unknown as Params),
      { initialProps: { isGenerationDisabled: true } },
    );

    rerender({ isGenerationDisabled: false });

    expect(result.current.handleSend).toBe(handlers.handleSend);
    expect(result.current.handleRegenerateMessage).toBe(
      handlers.handleRegenerateMessage,
    );
    expect(result.current.handleEditMessage).toBe(handlers.handleEditMessage);
    expect(result.current.handleButtonSelect).toBe(handlers.handleButtonSelect);
    expect(result.current.handleConfirmStarter).toBe(
      handlers.handleConfirmStarter,
    );
    expect(chatHooks.useConversationHandlers).toHaveBeenLastCalledWith(
      expect.not.objectContaining({ isGenerationDisabled: false }),
    );
  });
});
