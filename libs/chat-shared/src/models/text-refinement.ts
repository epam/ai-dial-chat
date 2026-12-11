/** Translatable copy for `TextRefinementField`; every key has an English default. */
export interface TextRefinementLabels {
  /** Refinement copy. Defaults to 'Refine with AI'. */
  refineWithAiLabel?: string;
  /** Label of the action while a request is pending. Defaults to 'Refining'. */
  refineRefiningLabel?: string;
  /** Label of the action that refines the original draft again after a result. Defaults to 'Regenerate'. */
  refineRegenerateLabel?: string;
  /** Label of the action that restores the pre-refine draft. Defaults to 'Restore original'. */
  refineUndoLabel?: string;
  /** Refinement copy. Defaults to 'Could not refine this text. Please try again.'. */
  refineErrorLabel?: string;
  /** Refinement copy. Defaults to 'Refining text'. */
  refinePendingAriaLabel?: string;
  /** Refinement copy. Defaults to 'Text refined'. */
  refineSuccessAriaLabel?: string;
  /** Refinement copy. Defaults to 'Original text restored.'. */
  refineUndoAriaLabel?: string;
  /** Refinement copy. Defaults to 'No changes were needed.'. */
  refineUnchangedAriaLabel?: string;
  /** Generate copy for an empty field. Defaults to 'Generate with AI'. */
  generateWithAiLabel?: string;
  /** Label of the action while a generation is pending. Defaults to 'Generating'. */
  generateGeneratingLabel?: string;
  /** Error copy after a failed generation. Defaults to 'Could not generate this text. Please try again.'. */
  generateErrorLabel?: string;
  /** Announcement while a generation is pending. Defaults to 'Generating text'. */
  generatePendingAriaLabel?: string;
  /** Announcement after a generation succeeds. Defaults to 'Text generated'. */
  generateSuccessAriaLabel?: string;
}

/** The editor's current, possibly unsaved, metadata a Description is generated from. */
export interface DescriptionGenerationInputs {
  /** Name as typed in the editor. */
  name: string;
  /** Tags as typed in the editor; empty for entities without tags. */
  topics: string[];
}

/** Host callback that writes a Description for an empty field from the editor's current metadata. */
export type DescriptionGenerationCallback = (
  inputs: DescriptionGenerationInputs,
  signal: AbortSignal,
) => Promise<string>;
