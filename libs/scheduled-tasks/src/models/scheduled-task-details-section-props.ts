import type { BudgetOptionLabelColors } from '@epam/ai-dial-chat-shared';
import type { ReactNode } from 'react';
import type { ScheduledTaskBudgetDisplay } from './scheduled-task-budget-props';

/** Localized field labels used by the {@link ScheduledTaskDetailsSection} component. */
interface ScheduledTaskDetailsSectionLabels {
  /** Label for the description field. */
  descriptionLabel: string;
  /** Label for the model/agent field. */
  modelLabel: string;
  /** Label for the recurrence field, e.g. "Repeats". */
  repeatsLabel: string;
  /** Label for the activity-window field, e.g. "Active". */
  activeWindowLabel: string;
  /** Label for the completed-state field, e.g. "Status". */
  completedFieldLabel: string;
  /** Label for the budget field. Defaults to `'Budget'`. */
  budgetLabel?: string;
}

/** Props for the {@link ScheduledTaskDetailsSection} component. */
export interface ScheduledTaskDetailsSectionProps {
  /** Localized field labels. */
  labels: ScheduledTaskDetailsSectionLabels;
  /** Task description. Omit to hide the field. */
  description?: string;
  /** Resolved "Model or Agent" display value (display name, or the raw id as a fallback). Omit to hide the field. */
  modelLabel?: string;
  /** Optional host renderer for model availability and its explanation. */
  renderModelName?: (name: string) => ReactNode;
  /** When `true`, the model/agent field keeps its label and shows a placeholder bar in place of `modelLabel` while the host resolves its display name. Defaults to `false`. */
  isModelLoading?: boolean;
  /** Announced while the model/agent placeholder bar is shown. Defaults to `'Loading model or agent'`. */
  loadingLabel?: string;
  /** Pre-formatted recurrence label, e.g. "Every Monday 12:00". Omit to hide the field. */
  repeatsLabel?: string;
  /** Pre-formatted activity-window label, e.g. "Aug 1, 2026 – Dec 31, 2026". Omit to hide the field (unbounded or one-shot schedule). */
  activeWindowLabel?: string;
  /** Pre-formatted completed-state value, e.g. "Completed" — for a task that can no longer produce a future run. Omit to hide the field. */
  completedLabel?: string;
  /** The task's budget, already prepared by the host. Omit to hide the field. */
  budget?: ScheduledTaskBudgetDisplay;
  /** Color overrides of the budget value. */
  budgetColors?: BudgetOptionLabelColors;
  /** CSS class applied to each field label. Defaults to `'dial-tiny-text'`. */
  fieldLabelClassName?: string;
  /** CSS class applied to each field value, including the free-form description. Defaults to `'dial-small-text'` (14px/20px). */
  fieldValueClassName?: string;
}
