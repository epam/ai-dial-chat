import * as chatHooks from '@epam/ai-dial-chat-hooks';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { promptsApi } from '../../../server-api/api-client';
import { updatePrompt } from '../../../server-api/prompts.api';
import { publishApiClient } from '../../../server-api/publish.api';
import { usePromptEditorRequests } from '../usePromptEditorRequests';

const lister = vi.hoisted(() => vi.fn());

vi.mock('@epam/ai-dial-chat-hooks', () => ({
  createPromptCreateAdapter: vi.fn(() => 'create-adapter'),
  createPromptFolderLister: vi.fn(() => lister),
  createPromptSaveAdapter: vi.fn(() => 'save-adapter'),
}));
vi.mock('../../../server-api/api-client', () => ({
  promptsApi: { listPromptFolders: vi.fn() },
}));
vi.mock('../../../server-api/prompts.api', () => ({
  updatePrompt: vi.fn(),
}));
vi.mock('../../../server-api/publish.api', () => ({
  publishApiClient: { publishCatalogEntity: vi.fn() },
}));

describe('usePromptEditorRequests', () => {
  it('binds the folder lister, adapters and in-place save to the app clients', () => {
    const { result, rerender } = renderHook(() => usePromptEditorRequests());
    const first = result.current;
    rerender();
    const body = { name: 'Greeting', content: 'Hello' };

    expect(result.current).toBe(first);
    expect(chatHooks.createPromptFolderLister).toHaveBeenCalledWith(promptsApi);
    expect(first.listPromptFolders).toBe(lister);
    expect(first.updatePrompt).toBe(updatePrompt);
    expect(first.createCreateAdapter(body)).toBe('create-adapter');
    expect(chatHooks.createPromptCreateAdapter).toHaveBeenCalledWith({
      promptsApi,
      publishClient: publishApiClient,
      body,
    });
    expect(first.createSaveAdapter('prompt-1', body)).toBe('save-adapter');
    expect(chatHooks.createPromptSaveAdapter).toHaveBeenCalledWith({
      promptsApi,
      publishClient: publishApiClient,
      promptId: 'prompt-1',
      body,
    });
  });
});
