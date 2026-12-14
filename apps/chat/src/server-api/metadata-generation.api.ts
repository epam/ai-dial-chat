import type {
  MetadataGenerationEntityType,
  MetadataGenerationIconEntityType,
} from '@epam/ai-dial-chat-api-client';
import { ENTITY_DESCRIPTION_MAX_LENGTH } from '@epam/ai-dial-chat-shared';
import { metadataGenerationApi } from './api-client';

const MAX_TOPICS = 20;
const MAX_TOPIC_CODE_POINTS = 64;

const shapeTopics = (topics: readonly string[]): string[] =>
  topics
    .slice(0, MAX_TOPICS)
    .map((topic) => [...topic].slice(0, MAX_TOPIC_CODE_POINTS).join(''));

/**
 * Generates a Description from unsaved editor metadata. Keeps the first 20 tags
 * and cuts each to 64 Unicode code points, the bounds the backend accepts.
 * @param entityType - kind of entity being described
 * @param name - entity name as typed in the editor
 * @param topics - tags as typed in the editor
 * @param language - BCP 47 tag of the UI language to write in
 * @param signal - cancels the request
 */
export const generateDescription = async (
  entityType: MetadataGenerationEntityType,
  name: string,
  topics: readonly string[],
  language: string | undefined,
  signal: AbortSignal,
): Promise<string> => {
  const response = await metadataGenerationApi.generateDescription(
    {
      generateDescriptionRequestDto: {
        entityType,
        name,
        topics: shapeTopics(topics),
        ...(language ? { language } : {}),
      },
    },
    { signal },
  );
  return response.description;
};

/**
 * Generates an icon from unsaved editor metadata. The server writes the file
 * and returns its reference; the caller applies it to the form. The
 * description is sent only when present, cut to the 2,000 code points the
 * backend accepts, and tags are shaped as for the Description.
 * @param entityType - kind of entity the icon is for
 * @param name - entity name as typed in the editor
 * @param description - description as typed in the editor, if any
 * @param topics - tags as typed in the editor
 * @param signal - cancels the request
 */
export const generateIcon = async (
  entityType: MetadataGenerationIconEntityType,
  name: string,
  description: string | undefined,
  topics: readonly string[],
  signal: AbortSignal,
): Promise<string> => {
  const response = await metadataGenerationApi.generateIcon(
    {
      generateIconRequestDto: {
        entityType,
        name,
        ...(description?.trim()
          ? {
              description: [...description]
                .slice(0, ENTITY_DESCRIPTION_MAX_LENGTH)
                .join(''),
            }
          : {}),
        topics: shapeTopics(topics),
      },
    },
    { signal },
  );
  return response.iconUrl;
};
