import type {
  AttachmentDto,
  ConversationResponseDto,
  ProjectConversationListResponseDto,
  ProjectConversationTitlesResponseDto,
  GenerateTitleResponseDto,
  RenameConversationResponseDto,
} from '@epam/ai-dial-chat-api-client';
import type { ConversationSaveOptions } from '@epam/ai-dial-chat-hooks/conversation';
import type { RequestSkill } from '@epam/ai-dial-chat-shared';
import { projectsRequests } from './projects.api';

export { splitProjectConversationId } from '@epam/ai-dial-chat-hooks/project';

/** Lists every conversation of a project, newest first; titles past the newest 20 may be pending. */
export const listProjectConversations = (
  projectId: string,
  signal?: AbortSignal,
): Promise<ProjectConversationListResponseDto> =>
  projectsRequests.listProjectConversations(projectId, signal);

/** Resolves the titles and read state of the named project conversations. */
export const getProjectConversationTitles = (
  projectId: string,
  names: string[],
  signal?: AbortSignal,
): Promise<ProjectConversationTitlesResponseDto> =>
  projectsRequests.getProjectConversationTitles(projectId, names, signal);

/** Creates a project conversation from its first message, with the fields a top-level create sends. */
export const createProjectConversation = (
  projectId: string,
  firstMessage: string,
  deploymentId: string,
  attachments?: AttachmentDto[],
  configurationValue?: Record<string, unknown>,
  formValue?: Record<string, unknown>,
  skills?: RequestSkill[],
): Promise<ConversationResponseDto> =>
  projectsRequests.createProjectConversation(projectId, {
    firstMessage,
    deploymentId,
    attachments,
    configurationValue,
    formValue,
    skills,
  });

/** Reads a project conversation by its id. */
export const getProjectConversation = (
  conversationId: string,
  signal?: AbortSignal,
): Promise<ConversationResponseDto> =>
  projectsRequests.getProjectConversation(conversationId, signal);

/** Saves a project conversation by its id; `options.settlesGenerationId` recovers that generation's rejected terminal save. */
export const saveProjectConversation = (
  conversationId: string,
  conversation: ConversationResponseDto,
  options?: ConversationSaveOptions,
): Promise<ConversationResponseDto> =>
  projectsRequests.saveProjectConversation(
    conversationId,
    conversation,
    options,
  );

/** Renames a project conversation; its file name does not change. */
export const renameProjectConversation = (
  conversationId: string,
  newTitle: string,
): Promise<RenameConversationResponseDto> =>
  projectsRequests.renameProjectConversation(conversationId, newTitle);

/** Suggests a title for a project conversation without saving it. */
export const generateProjectConversationTitle = (
  conversationId: string,
): Promise<GenerateTitleResponseDto> =>
  projectsRequests.generateProjectConversationTitle(conversationId);

/** Deletes a project conversation. */
export const deleteProjectConversation = (
  conversationId: string,
): Promise<void> => projectsRequests.deleteProjectConversation(conversationId);

/** Records that the user has seen the project conversation's current version. */
export const markProjectConversationViewed = (
  conversationId: string,
): Promise<void> =>
  projectsRequests.markProjectConversationViewed(conversationId);

/** Attaches to a project conversation's active generation; `path` is the id without `projects/`. */
export const attachToProjectGeneration = (
  projectId: string,
  path: string,
  signal?: AbortSignal,
): Promise<ReadableStream<Uint8Array>> =>
  projectsRequests.attachToProjectGeneration(projectId, path, signal);
