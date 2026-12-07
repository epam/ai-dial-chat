import type {
  MetadataFormAvatarAction,
  UseMetadataFormResult,
} from '@epam/ai-dial-builder-form';
import { MetadataGenerationIconEntityType } from '@epam/ai-dial-chat-api-client';
import { useCallback, useLayoutEffect, useRef } from 'react';
import { useIconGeneration } from '../metadata-generation/useIconGeneration';

interface Params {
  /** The editor's Metadata form, whose icon is generated and replaced. */
  metadata: Pick<UseMetadataFormResult, 'values' | 'setValues'>;
  /** Whether the editor is saving; disables the action. */
  isSaving: boolean;
}

/**
 * Wires "Generate icon" to the Avatar of `ApplicationFormEditor`'s Metadata
 * form. The generated icon reference goes through the form's `setValues`, as a
 * file picked in the avatar picker does, so the form becomes changed and
 * nothing is saved until the author saves. The action is `undefined` while AI
 * text capability is unavailable.
 */
export const useApplicationIconGeneration = ({
  metadata,
  isSaving,
}: Params): MetadataFormAvatarAction | undefined => {
  const { setValues } = metadata;
  const valuesRef = useRef(metadata.values);
  useLayoutEffect(() => {
    valuesRef.current = metadata.values;
  });
  const getInputs = useCallback(
    () => ({
      name: valuesRef.current.name,
      description: valuesRef.current.description,
      topics: valuesRef.current.topics,
    }),
    [],
  );
  const onGenerated = useCallback(
    (iconUrl: string) => setValues({ iconUrl }),
    [setValues],
  );

  return useIconGeneration({
    entityType: MetadataGenerationIconEntityType.Application,
    getInputs,
    onGenerated,
    isNameBlank: !metadata.values.name.trim(),
    isDisabled: isSaving,
  });
};
