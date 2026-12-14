import type { MetadataGenerationEntityType } from '@epam/ai-dial-chat-api-client';
import type { DescriptionGenerationCallback } from '@epam/ai-dial-chat-shared';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { generateDescription } from '../../server-api/metadata-generation.api';
import { useIsTextRefinementAvailable } from '../useTextRefinementCallback';

/**
 * Supplies an editor's `onGenerateDescription`, or `undefined` while AI text
 * capability is unavailable: generation needs the same utility model as
 * refinement. The request asks for the current UI language.
 * @param entityType - kind of entity the editor edits
 */
export const useDescriptionGeneration = (
  entityType: MetadataGenerationEntityType,
): DescriptionGenerationCallback | undefined => {
  const { i18n } = useTranslation();
  const isAvailable = useIsTextRefinementAvailable();
  const language = i18n.language;
  const callback = useCallback<DescriptionGenerationCallback>(
    ({ name, topics }, signal) =>
      generateDescription(entityType, name, topics, language, signal),
    [entityType, language],
  );
  return isAvailable ? callback : undefined;
};
