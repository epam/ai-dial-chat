import {
  DEFAULT_METADATA_FORM_LABELS,
  type DeploymentCreationFormFieldErrors,
  type DeploymentCreationFormValues,
  type MetadataFormLabels,
  type MetadataFormProps,
} from '@epam/ai-dial-builder-form';
import {
  TextRefinementField,
  type TextRefinementFieldProps,
  type TextRefinementResult,
} from '@epam/ai-dial-chat-shared';
import { type ReactNode, useMemo } from 'react';
import type {
  SkillEditorLabels,
  SkillEditorProps,
  SkillEditorValues,
} from '../models/skill-editor-props';

/** Options accepted by `useSkillMetadataFields`. */
export interface UseSkillMetadataFieldsOptions {
  /** The current field values. */
  values: SkillEditorValues;
  /** Host field errors. */
  errors: SkillEditorProps['errors'];
  /** Host labels; each falls back to its English default. */
  labels: SkillEditorLabels;
  /** Merges a patch onto the field values, from `useSkillEditorValues`. */
  updateValues: (patch: Partial<SkillEditorValues>) => void;
  /** Refinement of the Description field. */
  descriptionRefinement: TextRefinementResult;
  /** Host Description rewrite; without it the Description renders unwrapped. */
  onRefineDescription: SkillEditorProps['onRefineDescription'];
  /** Whether either field has a refinement in flight. */
  isRefining: boolean;
  /** Whether the host is saving. */
  isSubmitting: boolean;
  /** Feedback and error classes of the refinement field. */
  refinementStyles: Pick<
    TextRefinementFieldProps,
    'feedbackClassName' | 'errorClassName'
  >;
}

/** Return value of `useSkillMetadataFields`. */
export interface UseSkillMetadataFieldsResult {
  /** `MetadataForm` values: Name and Description, with empty deployment fields. */
  metadataValues: DeploymentCreationFormValues;
  /** `MetadataForm` errors for Name and Description. */
  metadataErrors: DeploymentCreationFormFieldErrors;
  /** `MetadataForm` labels with the skill's Name and Description wording. */
  metadataLabels: MetadataFormLabels;
  /** `MetadataForm` `onChange`. */
  handleMetadataChange: MetadataFormProps['onChange'];
  /** `MetadataForm` `renderDescription`; `undefined` without `onRefineDescription`. */
  renderRefinableDescription: MetadataFormProps['renderDescription'];
}

/** Wires `SkillEditor`'s Name and Description to the shared `MetadataForm`. */
export const useSkillMetadataFields = ({
  values,
  errors,
  labels: t,
  updateValues,
  descriptionRefinement,
  onRefineDescription,
  isRefining,
  isSubmitting,
  refinementStyles,
}: UseSkillMetadataFieldsOptions): UseSkillMetadataFieldsResult => {
  /* MetadataForm edits the shared deployment shape; the skill keeps only Name and Description. */
  const metadataValues = useMemo<DeploymentCreationFormValues>(
    () => ({
      name: values.name,
      description: values.description,
      iconUrl: '',
      version: '',
      topics: [],
      otherLocales: [],
    }),
    [values.name, values.description],
  );
  const metadataErrors = useMemo(
    () => ({ name: errors?.name, description: errors?.description }),
    [errors?.name, errors?.description],
  );
  const metadataLabels = useMemo<MetadataFormLabels>(
    () => ({
      form: {
        ...DEFAULT_METADATA_FORM_LABELS,
        name: {
          label: t.nameLabel ?? 'Name',
          placeholder: t.namePlaceholder ?? 'good-morning-breakfast',
        },
        description: {
          label: t.descriptionLabel ?? 'Description',
          placeholder:
            t.descriptionPlaceholder ??
            'What this skill does and when to use it',
        },
        // The SKILL.md heading above the fields already names them.
        ariaLabel: undefined,
      },
    }),
    [
      t.nameLabel,
      t.namePlaceholder,
      t.descriptionLabel,
      t.descriptionPlaceholder,
    ],
  );
  const handleMetadataChange = (
    patch: Partial<DeploymentCreationFormValues>,
  ) => {
    if (patch.name !== undefined) updateValues({ name: patch.name });
    if (patch.description !== undefined) {
      descriptionRefinement.reset();
      updateValues({ description: patch.description });
    }
  };
  const fieldDescriptionRefinement =
    descriptionRefinement.isGenerateMode === true && !values.name.trim()
      ? { ...descriptionRefinement, canRefine: false }
      : descriptionRefinement;
  const renderRefinableDescription = onRefineDescription
    ? (textarea: ReactNode, fieldId: string) => (
        <TextRefinementField
          isEnabled
          fieldId={fieldId}
          required
          label={t.descriptionLabel ?? 'Description'}
          labels={t}
          refinement={fieldDescriptionRefinement}
          disabled={isRefining || isSubmitting}
          {...refinementStyles}
        >
          {textarea}
        </TextRefinementField>
      )
    : undefined;

  return {
    metadataValues,
    metadataErrors,
    metadataLabels,
    handleMetadataChange,
    renderRefinableDescription,
  };
};
