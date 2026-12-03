import type {
  PublishConversationResultDto,
  ResourceDependenciesResultDto,
  UnpublishConversationResultDto,
} from '@epam/ai-dial-chat-api-client';
import { toPublishRuleDto } from '@epam/ai-dial-chat-hooks';
import type { PublicationRule } from '@epam/ai-dial-publish-panel';
import { conversationsApi } from './api-client';

/**
 * Publishes a conversation into `folderPath`. `author` sets the publication's
 * displayed author; it is omitted from the request body when empty after
 * trimming, so the backend falls back to the session's own display name.
 * `rules` are the folder's access rules; omit them to send none, so the folder
 * keeps the rules it has.
 */
export const publishConversation = (
  path: string,
  folderPath: string,
  author: string,
  rules?: PublicationRule[],
): Promise<PublishConversationResultDto> => {
  const trimmedAuthor = author.trim();
  return conversationsApi.publishConversation({
    path,
    publishConversationDto: {
      folderPath,
      ...(trimmedAuthor ? { author: trimmedAuthor } : {}),
      ...(rules ? { rules: rules.map(toPublishRuleDto) } : {}),
    },
  });
};

/**
 * Submits a removal request for one already-published folder of a
 * conversation. `path` is the bucket-relative conversation path the publish
 * call uses, not the `conversations/{bucket}/...` resource path. The removal
 * takes effect only after an administrator approves it, so callers must report
 * a pending request rather than a completed removal.
 */
export const unpublishConversation = (
  path: string,
  folderPath: string,
): Promise<UnpublishConversationResultDto> =>
  conversationsApi.unpublishConversation({
    path,
    unpublishConversationDto: { folderPath },
  });

export const getConversationPublishHistory = (
  path: string,
): Promise<PublishConversationResultDto[]> =>
  conversationsApi.getConversationPublishHistory({ path });

/**
 * Reads the resources a conversation refers to that are not in the public
 * bucket. Advisory: the backend answers an empty list when it cannot resolve
 * them, so a publisher is never blocked by this lookup.
 */
export const getConversationPublishDependencies = (
  path: string,
): Promise<ResourceDependenciesResultDto> =>
  conversationsApi.getConversationPublishDependencies({ path });
