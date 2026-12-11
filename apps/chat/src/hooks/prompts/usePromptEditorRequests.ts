import {
  createPromptCreateAdapter,
  createPromptFolderLister,
  createPromptSaveAdapter,
} from '@epam/ai-dial-chat-hooks';
import { promptsApi } from '../../server-api/api-client';
import { updatePrompt } from '../../server-api/prompts.api';
import { publishApiClient } from '../../server-api/publish.api';

type CreateAdapterOptions = Parameters<typeof createPromptCreateAdapter>[0];

type SaveAdapterOptions = Parameters<typeof createPromptSaveAdapter>[0];

/** The prompt editor's requests, bound to this app's clients. */
export interface PromptEditorRequests {
  /** Lists the user's Personal prompt folders for the Save panel. */
  listPromptFolders: ReturnType<typeof createPromptFolderLister>;
  /** Builds the Save-panel adapter that creates a new prompt. */
  createCreateAdapter: (
    body: CreateAdapterOptions['body'],
  ) => ReturnType<typeof createPromptCreateAdapter>;
  /** Builds the Save-panel adapter that saves the user's own prompt. */
  createSaveAdapter: (
    promptId: string,
    body: SaveAdapterOptions['body'],
  ) => ReturnType<typeof createPromptSaveAdapter>;
  /** Saves a prompt in place (a shared or org-unit prompt). */
  updatePrompt: typeof updatePrompt;
}

/* Stateless, so built once rather than per render. */
const PROMPT_EDITOR_REQUESTS: PromptEditorRequests = {
  listPromptFolders: createPromptFolderLister(promptsApi),
  createCreateAdapter: (body) =>
    createPromptCreateAdapter({
      promptsApi,
      publishClient: publishApiClient,
      body,
    }),
  createSaveAdapter: (promptId, body) =>
    createPromptSaveAdapter({
      promptsApi,
      publishClient: publishApiClient,
      promptId,
      body,
    }),
  updatePrompt,
};

/**
 * The prompt editor's save requests and adapters, bound to the app's prompts
 * and publish clients, so the editor page never imports `server-api`. The
 * returned object is stable.
 */
export const usePromptEditorRequests = (): PromptEditorRequests =>
  PROMPT_EDITOR_REQUESTS;
