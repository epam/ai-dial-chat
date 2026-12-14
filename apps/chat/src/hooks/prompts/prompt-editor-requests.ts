import {
  createPromptCreateAdapter,
  createPromptFolderLister,
  createPromptSaveAdapter,
} from '@epam/ai-dial-chat-hooks/catalog';
import { promptsApi } from '../../server-api/api-client';
import { publishApiClient } from '../../server-api/publish.api';

/*
 * The prompt editor's save requests and adapters, bound to the app's prompts
 * and publish clients. Stateless, so a plain module rather than a hook: the
 * editor page imports these instead of `server-api`.
 */
export { updatePrompt } from '../../server-api/prompts.api';

type CreateAdapterBody = Parameters<
  typeof createPromptCreateAdapter
>[0]['body'];

type SaveAdapterBody = Parameters<typeof createPromptSaveAdapter>[0]['body'];

/** Lists the user's Personal prompt folders for the Save panel. */
export const listPromptFolders = createPromptFolderLister(promptsApi);

/**
 * Builds the Save-panel adapter that creates a new prompt.
 * @param body - the prompt to create
 */
export const buildPromptCreateAdapter = (body: CreateAdapterBody) =>
  createPromptCreateAdapter({
    promptsApi,
    publishClient: publishApiClient,
    body,
  });

/**
 * Builds the Save-panel adapter that saves the user's own prompt.
 * @param promptId - the prompt to save
 * @param body - the prompt's new state
 */
export const buildPromptSaveAdapter = (
  promptId: string,
  body: SaveAdapterBody,
) =>
  createPromptSaveAdapter({
    promptsApi,
    publishClient: publishApiClient,
    promptId,
    body,
  });
