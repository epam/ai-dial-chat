import type { MetadataGenerationEntityType } from '@epam/ai-dial-chat-api-client';
import type { TextRefinementCallback } from '@epam/ai-dial-chat-shared';
import { useMemo } from 'react';
import { generateDescription } from '../../server-api/metadata-generation.api';

/** The editor's current, possibly unsaved, metadata that a Description is generated from. */
export interface DescriptionGenerationInputs {
  name: string;
  topics: readonly string[];
}

interface Params {
  /** Kind of entity the editor edits. */
  entityType: MetadataGenerationEntityType;
  /**
   * The editor's refine callback from `useTextRefinementCallback`. It is
   * `undefined` while refinement is unavailable, and generation shares that
   * availability rule instead of reading the config flag a second way.
   */
  onRefine: TextRefinementCallback | undefined;
  /** Reads the editor's current name and tags at call time; keep its identity stable. */
  getInputs: () => DescriptionGenerationInputs;
}

/**
 * Lets one Description field both generate and refine, so it keeps a single
 * pending, error and Undo state in `useTextRefinement`: an empty value
 * generates from the editor's name and tags, any text is refined by the host's
 * existing callback. The returned callback keeps its identity while the entity
 * type and `onRefine` stay the same, because the field adapter resets on a
 * new callback. The signal from `useTextRefinement` is forwarded, so it also
 * cancels generation on unmount, reset and edit.
 */
export const useDescriptionGeneration = ({
  entityType,
  onRefine,
  getInputs,
}: Params): {
  onRefineDescription: TextRefinementCallback | undefined;
  isGenerationAvailable: boolean;
} =>
  useMemo(() => {
    if (!onRefine)
      return { onRefineDescription: undefined, isGenerationAvailable: false };
    const onRefineDescription: TextRefinementCallback = (value, signal) => {
      if (value.trim()) return onRefine(value, signal);
      const { name, topics } = getInputs();
      return generateDescription(entityType, name, topics, signal);
    };
    return { onRefineDescription, isGenerationAvailable: true };
  }, [entityType, onRefine, getInputs]);
