import { FormControlSkeletonFallback } from '@epam/ai-dial-builder-form';
import {
  MARKDOWN_EDITOR_FILL_HEIGHT_CLASS_NAME,
  MARKDOWN_EDITOR_MAX_HEIGHT_CLASS_NAME,
  MARKDOWN_EDITOR_PREVIEW_LIST_CLASS_NAME,
  mergeClasses,
  TextRefinementField,
} from '@epam/ai-dial-chat-shared';
import { EditorThemes, ErrorText, Label } from '@epam/ai-dial-ui-kit';
import { LazyMarkdownEditor } from '@epam/ai-dial-ui-kit/editors';
import { ComponentType, FC, Suspense, lazy } from 'react';
import type { SkillInstructionsFieldProps } from '../../models/skill-instructions-field-props';

type MarkdownEditorComponent = ComponentType<{
  value: string;
  onChange: (value: string) => void;
  height?: number;
  className?: string;
  placeholder?: string;
  theme?: EditorThemes;
  id?: string;
  ariaLabel?: string;
  showDragbar?: boolean;
}>;

const LazyMarkdown = lazy(async () => {
  const { MarkdownEditor } = await LazyMarkdownEditor();
  return { default: MarkdownEditor as MarkdownEditorComponent };
});

/** Starts fetching the instructions editor chunk ahead of the field; a failure is left to the field's own lazy load to report. */
export const preloadSkillInstructionsEditor = async () => {
  try {
    await LazyMarkdownEditor();
  } catch {
    // `LazyMarkdown` retries the import and surfaces the failure when it renders.
  }
};

/** The skill's Instructions field: a lazily loaded Markdown editor with its label, refinement actions and error. */
export const SkillInstructionsField: FC<SkillInstructionsFieldProps> = ({
  fieldId: instructionsId,
  errorId: instructionsErrorId,
  capRef: instructionsCapRef,
  value,
  onChange,
  refinement: instructionsRefinement,
  isRefinementEnabled,
  disabled,
  labels: t,
  error,
  theme: instructionsEditorTheme,
  labelClassName,
  refinementStyles,
}) => (
  <TextRefinementField
    isEnabled={isRefinementEnabled}
    fieldId={instructionsId}
    required
    labelClassName={labelClassName}
    label={t.instructionsLabel ?? 'Instructions'}
    labels={t}
    refinement={instructionsRefinement}
    disabled={disabled}
    {...refinementStyles}
  >
    <div className="flex flex-1 flex-col gap-2">
      {!isRefinementEnabled && (
        <Label
          htmlFor={instructionsId}
          className={labelClassName}
          label={t.instructionsLabel ?? 'Instructions'}
          required
        />
      )}
      <div
        ref={instructionsCapRef}
        className={mergeClasses(
          MARKDOWN_EDITOR_MAX_HEIGHT_CLASS_NAME,
          MARKDOWN_EDITOR_FILL_HEIGHT_CLASS_NAME,
          MARKDOWN_EDITOR_PREVIEW_LIST_CLASS_NAME,
        )}
      >
        <Suspense
          fallback={
            <FormControlSkeletonFallback
              loadingLabel={
                t.instructionsLoadingAriaLabel ?? 'Loading instructions editor'
              }
            />
          }
        >
          <LazyMarkdown
            id={instructionsId}
            ariaLabel={t.instructionsLabel ?? 'Instructions'}
            value={value}
            onChange={onChange}
            theme={instructionsEditorTheme}
            showDragbar={false}
            placeholder={
              t.instructionsPlaceholder ??
              'Write the skill instructions in Markdown'
            }
          />
        </Suspense>
      </div>
      {error != null && <ErrorText id={instructionsErrorId} text={error} />}
    </div>
  </TextRefinementField>
);
