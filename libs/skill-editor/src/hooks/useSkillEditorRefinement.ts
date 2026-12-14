import {
  useTextRefinement,
  bindDescriptionGeneration,
  type DescriptionGenerationCallback,
  type TextRefinementCallback,
  type TextRefinementResult,
} from '@epam/ai-dial-chat-shared';
import { useRef } from 'react';
import type {
  SkillEditorProps,
  SkillEditorValues,
} from '../models/skill-editor-props';

/** Options accepted by `useSkillEditorRefinement`. */
export interface UseSkillEditorRefinementOptions {
  /** The current field values. */
  values: SkillEditorValues;
  /** Merges a patch onto the field values, from `useSkillEditorValues`. */
  updateValues: (patch: Partial<SkillEditorValues>) => void;
  /** Seed values; a new identity resets both refinements. */
  initialValues: SkillEditorProps['initialValues'];
  /** Host Description rewrite; omission disables its refinement. */
  onRefineDescription: SkillEditorProps['onRefineDescription'];
  /** Host Description generation for an empty Description; omission keeps the field refine-only. */
  onGenerateDescription?: SkillEditorProps['onGenerateDescription'];
  /** Host Instructions rewrite; omission disables its refinement. */
  onRefineInstructions: SkillEditorProps['onRefineInstructions'];
  /** Whether the host is saving. */
  isSubmitting: boolean;
  /** Whether the skill is loading. */
  isLoading: boolean;
  /** Whether loading the skill failed. */
  hasLoadError: boolean;
  /** Host submit, called with the current values. */
  onSubmit: SkillEditorProps['onSubmit'];
  /** Host Cancel. */
  onCancel: SkillEditorProps['onCancel'];
  /** Host Back. */
  onBack: SkillEditorProps['onBack'];
}

/** Return value of `useSkillEditorRefinement`. */
export interface UseSkillEditorRefinementResult {
  /** Refinement of the Description field. */
  descriptionRefinement: TextRefinementResult;
  /** Refinement of the Instructions field. */
  instructionsRefinement: TextRefinementResult;
  /** Whether either field has a refinement in flight. */
  isRefining: boolean;
  /** Resets both refinements, then calls the host Cancel. */
  handleCancel: () => void;
  /** Resets both refinements, then calls the host Back. */
  handleBack: () => void;
  /** Submits the values unless saving, loading, failed or a refinement is in flight. */
  handleSubmit: () => void;
}

/** AI refinement of `SkillEditor`'s Description and Instructions, one field at a time, and the actions that respect it. */
export const useSkillEditorRefinement = ({
  values,
  updateValues,
  initialValues,
  onRefineDescription,
  onGenerateDescription,
  onRefineInstructions,
  isSubmitting,
  isLoading,
  hasLoadError,
  onSubmit,
  onCancel,
  onBack,
}: UseSkillEditorRefinementOptions): UseSkillEditorRefinementResult => {
  const refinementLock = useRef<AbortSignal | undefined>(undefined);
  const runGuarded = async (
    signal: AbortSignal,
    run: () => Promise<string>,
  ): Promise<string> => {
    if (refinementLock.current && !refinementLock.current.aborted)
      throw new DOMException('Busy', 'AbortError');
    refinementLock.current = signal;
    try {
      return await run();
    } finally {
      if (refinementLock.current === signal) refinementLock.current = undefined;
    }
  };
  const guardRefinement = (
    callback?: TextRefinementCallback,
  ): TextRefinementCallback | undefined =>
    callback
      ? (value, signal) => runGuarded(signal, () => callback(value, signal))
      : undefined;
  const generateDescription: DescriptionGenerationCallback | undefined =
    onGenerateDescription
      ? (inputs, signal) =>
          runGuarded(signal, () => onGenerateDescription(inputs, signal))
      : undefined;
  const descriptionRefinement = useTextRefinement({
    value: values.description,
    onChange: (description) => updateValues({ description }),
    onRefine: guardRefinement(onRefineDescription),
    ...bindDescriptionGeneration(generateDescription, {
      name: values.name,
      topics: [],
    }),
    disabled: isSubmitting || isLoading || hasLoadError,
    resetKey: initialValues,
  });
  const instructionsRefinement = useTextRefinement({
    value: values.instructions,
    onChange: (instructions) => updateValues({ instructions }),
    onRefine: guardRefinement(onRefineInstructions),
    disabled: isSubmitting || isLoading || hasLoadError,
    resetKey: initialValues,
  });
  const isRefining =
    descriptionRefinement.isPending || instructionsRefinement.isPending;
  const resetRefinement = () => {
    descriptionRefinement.reset();
    instructionsRefinement.reset();
  };
  const handleCancel = () => {
    resetRefinement();
    onCancel();
  };
  const handleBack = () => {
    resetRefinement();
    onBack();
  };
  const handleSubmit = () => {
    if (
      isSubmitting ||
      isLoading ||
      hasLoadError ||
      (refinementLock.current && !refinementLock.current.aborted)
    )
      return;
    onSubmit(values);
  };

  return {
    descriptionRefinement,
    instructionsRefinement,
    isRefining,
    handleCancel,
    handleBack,
    handleSubmit,
  };
};
