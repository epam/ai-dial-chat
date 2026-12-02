import type { UseMetadataFormResult } from '@epam/ai-dial-builder-form';
import { TextRefinementPurpose } from '@epam/ai-dial-chat-api-client';
import {
  TextRefinementField,
  type TextRefinementResult,
  useTextRefinement,
} from '@epam/ai-dial-chat-shared';
import type { ReactNode } from 'react';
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
 * Wires "Refine with AI" to the Description of `ApplicationFormEditor`'s
 * Metadata form. The refinement callback exists only while the host enables
 * refinement, so without it the Description renders as a plain textarea.
 * The refinement writes its result back through the form's `setValues` and
 * is disabled while the editor saves.
 */
export const useApplicationDescriptionRefinement = ({
  metadata,
  isSaving,
  appId,
  descriptionLabel,
}: Params): ApplicationDescriptionRefinement => {
  const onRefineDescription = useTextRefinementCallback(
    TextRefinementPurpose.ApplicationDescription,
  );
  const refinementLabels = useTextRefinementLabels();
  const { setValues: setMetadataValues } = metadata;
  const descriptionRefinement = useTextRefinement({
    value: metadata.values.description,
    onChange: (description) => setMetadataValues({ description }),
    onRefine: onRefineDescription,
    disabled: isSaving,
    resetKey: appId,
  });
  const renderRefinableDescription = onRefineDescription
    ? (textarea: ReactNode, fieldId: string) => (
        <TextRefinementField
          isEnabled
          fieldId={fieldId}
          label={descriptionLabel}
          labels={refinementLabels}
          refinement={descriptionRefinement}
          disabled={descriptionRefinement.isPending || isSaving}
        >
          {textarea}
        </TextRefinementField>
      )
    : undefined;

  return { descriptionRefinement, renderRefinableDescription };
};
