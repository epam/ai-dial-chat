import * as chatHooks from '@epam/ai-dial-chat-hooks/catalog';
import { describe, expect, it, vi } from 'vitest';
import { promptsApi } from '../../../server-api/api-client';
import { publishApiClient } from '../../../server-api/publish.api';
import {
  buildPromptCreateAdapter,
  buildPromptSaveAdapter,
  listPromptFolders,
} from '../prompt-editor-requests';

const lister = vi.hoisted(() => vi.fn());

vi.mock('@epam/ai-dial-chat-hooks/catalog', () => ({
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

describe('prompt editor requests', () => {
  it('binds the folder lister and Save-panel adapters to the app clients', () => {
    const body = { name: 'Greeting', content: 'Hello' };

    expect(chatHooks.createPromptFolderLister).toHaveBeenCalledWith(promptsApi);
    expect(listPromptFolders).toBe(lister);
    expect(buildPromptCreateAdapter(body)).toBe('create-adapter');
    expect(chatHooks.createPromptCreateAdapter).toHaveBeenCalledWith({
      promptsApi,
      publishClient: publishApiClient,
      body,
    });
    expect(buildPromptSaveAdapter('prompt-1', body)).toBe('save-adapter');
    expect(chatHooks.createPromptSaveAdapter).toHaveBeenCalledWith({
      promptsApi,
      publishClient: publishApiClient,
      promptId: 'prompt-1',
      body,
    });
  });
});
