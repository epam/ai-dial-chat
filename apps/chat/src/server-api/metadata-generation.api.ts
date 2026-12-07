import type { MetadataGenerationEntityType } from '@epam/ai-dial-chat-api-client';
import { metadataGenerationApi } from './api-client';

const MAX_TOPICS = 20;
const MAX_TOPIC_CODE_POINTS = 64;

/**
 * Generates a Description from unsaved editor metadata. Keeps the first 20 tags
 * and cuts each to 64 Unicode code points, the bounds the backend accepts.
 * @param entityType - kind of entity being described
 * @param name - entity name as typed in the editor
 * @param topics - tags as typed in the editor
 * @param signal - cancels the request
 */
export const generateDescription = async (
  entityType: MetadataGenerationEntityType,
  name: string,
  topics: readonly string[],
  signal: AbortSignal,
): Promise<string> => {
  const response = await metadataGenerationApi.generateDescription(
    {
      generateDescriptionRequestDto: {
        entityType,
        name,
        topics: topics
          .slice(0, MAX_TOPICS)
          .map((topic) => [...topic].slice(0, MAX_TOPIC_CODE_POINTS).join('')),
      },
    },
    { signal },
  );
  return response.description;
};
