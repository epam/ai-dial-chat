import type {
  TextRefinementFieldProps,
  TextRefinementResult,
} from '@epam/ai-dial-chat-shared';
import type { EditorThemes } from '@epam/ai-dial-ui-kit';
import type { RefObject } from 'react';
import type { SkillEditorLabels } from './skill-editor-props';

/** Props for `SkillInstructionsField`. */
export interface SkillInstructionsFieldProps {
  /** Id of the Markdown editor control, which the label targets. */
  fieldId: string;
  /** Id of the error text, which the editor control references. */
  errorId: string;
  /** Ref of the height-capped editor wrapper, from `useAvailableHeightCap` in the parent. */
  capRef: RefObject<HTMLDivElement | null>;
  /** The Instructions Markdown. */
  value: string;
  /** Called with the edited Markdown. */
  onChange: (value: string) => void;
  /** Refinement of the Instructions field. */
  refinement: TextRefinementResult;
  /** Whether the refinement action is shown; without it the field renders its own label. */
  isRefinementEnabled: boolean;
  /** Disables the refinement actions. */
  disabled: boolean;
  /** Host labels: `instructionsLabel` (default `'Instructions'`), `instructionsPlaceholder` (default `'Write the skill instructions in Markdown'`), `instructionsLoadingAriaLabel` (default `'Loading instructions editor'`) and the refinement labels. */
  labels: SkillEditorLabels;
  /** Host error under the editor; nothing renders while it is `undefined`. */
  error: string | undefined;
  /** Markdown editor theme. */
  theme: EditorThemes;
  /** Class of the field label, merged by the parent from its module class and the helper-text typography (default `'dial-tiny-semi-text'`). */
  labelClassName: string;
  /** Feedback and error classes of the refinement field. */
  refinementStyles: Pick<
    TextRefinementFieldProps,
    'feedbackClassName' | 'errorClassName'
  >;
}
