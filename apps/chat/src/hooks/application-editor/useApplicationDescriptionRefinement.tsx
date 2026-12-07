import type { UseMetadataFormResult } from '@epam/ai-dial-builder-form';
import {
  MetadataGenerationEntityType,
  TextRefinementPurpose,
} from '@epam/ai-dial-chat-api-client';
import {
  TextRefinementField,
  type TextRefinementResult,
  useTextRefinement,
} from '@epam/ai-dial-chat-shared';
import { useCallback, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useDescriptionGeneration } from '../metadata-generation/useDescriptionGeneration';
import { useTextRefinementCallback } from '../useTextRefinementCallback';
import { useTextRefinementLabels } from '../useTextRefinementLabels';

interface Params {
  /** The editor's Metadata form, whose Description is refined. */
  metadata: Pick<UseMetadataFormResult, 'values' | 'setValues'>;
  /** Whether the editor is saving; disables the refinement. */
  isSaving: boolean;
  /** The edited application's id; a new id resets the refinement. */
  appId: string;
  /** The Description field's label, which the refinement field repeats. */
  descriptionLabel: string;
}

/** The Description refinement of an application editor. */
export interface ApplicationDescriptionRefinement {
  /** The refinement state; `isPending` blocks the editor's primary button. */
  descriptionRefinement: TextRefinementResult;
  /** `MetadataForm.renderDescription`; `undefined` while refinement is unavailable. */
  renderRefinableDescription:
    ((textarea: ReactNode, fieldId: string) => ReactNode) | undefined;
}

/**
 * Wires "Refine with AI" and, on an empty Description, "Generate with AI" to
 * the Description of `ApplicationFormEditor`'s Metadata form. The callback
 * exists only while the host enables refinement, so without it the
 * Description renders as a plain textarea. The result is written back through
 * the form's `setValues`, nothing is saved, and the action is disabled while
 * the editor saves. Generating also needs a Name, so that action is disabled
 * while the Name is blank; refining is not.
 */
export const useApplicationDescriptionRefinement = ({
  metadata,
  isSaving,
  appId,
  descriptionLabel,
}: Params): ApplicationDescriptionRefinement => {
  const onRefine = useTextRefinementCallback(
    TextRefinementPurpose.ApplicationDescription,
  );
  const valuesRef = useRef(metadata.values);
  useLayoutEffect(() => {
    valuesRef.current = metadata.values;
  });
  const getInputs = useCallback(
    () => ({
      name: valuesRef.current.name,
      topics: valuesRef.current.topics,
    }),
    [],
  );
  const { onRefineDescription, isGenerationAvailable } =
    useDescriptionGeneration({
      entityType: MetadataGenerationEntityType.Application,
      onRefine,
      getInputs,
    });
  const refinementLabels = useTextRefinementLabels();
  const { setValues: setMetadataValues } = metadata;
  const descriptionRefinement = useTextRefinement({
    value: metadata.values.description,
    onChange: (description) => setMetadataValues({ description }),
    onRefine: onRefineDescription,
    allowEmptyValue: isGenerationAvailable,
    disabled: isSaving,
    resetKey: appId,
  });
  const isGenerateBlocked =
    descriptionRefinement.isGenerateMode === true &&
    !metadata.values.name.trim();
  const fieldRefinement = isGenerateBlocked
    ? { ...descriptionRefinement, canRefine: false }
    : descriptionRefinement;
  const renderRefinableDescription = onRefineDescription
    ? (textarea: ReactNode, fieldId: string) => (
        <TextRefinementField
          isEnabled
          fieldId={fieldId}
          label={descriptionLabel}
          labels={refinementLabels}
          refinement={fieldRefinement}
          disabled={descriptionRefinement.isPending || isSaving}
        >
          {textarea}
        </TextRefinementField>
      )
    : undefined;

  return { descriptionRefinement, renderRefinableDescription };
};
