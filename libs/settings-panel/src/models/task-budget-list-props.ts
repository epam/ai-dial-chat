import type { ReactNode } from 'react';
import type { BudgetOption } from './budget-assignments-props';

/** One scheduled task of the per-task view; every value is prepared by the host. */
export interface TaskBudgetRow {
  /** Stable id of the task; passed to `onTaskChange`. */
  id: string;
  /** Task name; long names wrap. */
  name: string;
  /** The drafted budget id, or `null` for the Default option. An id that is not in `options` is shown as its raw id with no icon. */
  value: string | null;
  /** Absolute URL of the task's page, opened in a new browser tab by the row's link. */
  taskHref: string;
}

/** Localized strings of the per-task view; every one has an English default. */
export interface TaskBudgetListLabels {
  /** Title of the view. Defaults to `'Budget for each task'`. */
  title?: string;
  /** Accessible name of the back control. Defaults to `'Back to budget assignments'`. */
  back?: string;
  /** Counter text for the number of tasks off Default. Defaults to `` `${changed}/${total} changed` ``. */
  changedCount?: (changed: number, total: number) => string;
  /** Label of the action that sets every task to Default. Defaults to `'Reset to default'`. */
  resetToDefault?: string;
  /** Accessible name of a row's open-in-new-tab link. Defaults to `` `Open ${name} in a new tab` ``. */
  openTask?: (name: string) => string;
  /** Text before the Default budget's name in the Default option. Defaults to `'Default ('`. */
  defaultOptionPrefix?: string;
  /** Text after the Default budget's cost object in the Default option. Defaults to `')'`. */
  defaultOptionSuffix?: string;
  /** Text of the Default option when no Default budget resolves. Defaults to `'Default'`. */
  defaultOptionNone?: string;
  /** Announced while the rows are a placeholder (`isLoading`). Defaults to `'Loading scheduled tasks'`. */
  loadingLabel?: string;
  /** Text shown when the tasks could not be loaded (`hasError`). Defaults to `'Could not load scheduled tasks.'`. */
  errorText?: string;
  /** Label of the button that asks for the tasks again. Defaults to `'Retry'`. */
  retry?: string;
  /** Text shown when there are no tasks. Defaults to `'No scheduled tasks to assign.'`. */
  emptyText?: string;
}

/** Color overrides for `TaskBudgetList`, applied as CSS custom properties. */
export interface TaskBudgetListColors {
  /** Title colour. Fallback: `--text-primary`. */
  titleColor?: string;
  /** Counter colour. Fallback: `--text-secondary`. */
  counterColor?: string;
  /** Task name colour. Fallback: `--text-primary`. */
  taskNameColor?: string;
  /** Budget title colour. Fallback: `--text-primary`. */
  valueColor?: string;
  /** Cost object colour. Fallback: `--text-secondary`. */
  costObjectColor?: string;
  /** Divider under each row. Fallback: `--stroke-tertiary`. */
  rowDivider?: string;
  /** Background of a row under the pointer or holding focus. Fallback: `--bg-layer-base`. */
  rowHoverBackground?: string;
  /** Background of a selector under the pointer, on keyboard focus or while its list is open. Fallback: `--bg-accent-primary-alpha`. */
  selectorOpenBackground?: string;
}

/** Typography class overrides for `TaskBudgetList`. */
export interface TaskBudgetListTypography {
  /** CSS class for the title. Defaults to `'dial-h3-text'`. */
  titleClassName?: string;
  /** CSS class for the counter. Defaults to `'dial-small-text'`. */
  counterClassName?: string;
  /** CSS class for task names. Defaults to `'dial-small-text'`. */
  taskNameClassName?: string;
  /** CSS class for budget titles. Defaults to `'dial-small-text'`. */
  valueClassName?: string;
  /** CSS class for cost objects. Defaults to `'dial-small-text'`. */
  costObjectClassName?: string;
}

/** Style overrides accepted by `TaskBudgetList`. */
export interface TaskBudgetListStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: TaskBudgetListColors;
  /** Typography class overrides. */
  typography?: TaskBudgetListTypography;
}

/** Props for `TaskBudgetList`. */
export interface TaskBudgetListProps {
  /** The budgets the user holds, in the order the selectors list them after the Default option. */
  options: BudgetOption[];
  /** The budget the Default option stands for; omitted shows `labels.defaultOptionNone`. */
  defaultBudget?: BudgetOption;
  /** The tasks, in display order. */
  tasks: TaskBudgetRow[];
  /** When `true` the rows are a placeholder and the counter and reset action are hidden. Defaults to `false`. */
  isLoading?: boolean;
  /** When `true` (and not loading) the body shows `labels.errorText` with a retry button. Defaults to `false`. */
  hasError?: boolean;
  /** When `true` every task's value is text: no selector and no reset action. Defaults to `false`. */
  isReadOnly?: boolean;
  /** Host content rendered between the header and the rows, such as an access banner. */
  banner?: ReactNode;
  /** Called with the task id and the budget id the user picked, or `null` for the Default option. */
  onTaskChange: (taskId: string, budgetId: string | null) => void;
  /** Called when the user activates the reset action. */
  onResetToDefault: () => void;
  /** Called when the user activates the back control. */
  onBack: () => void;
  /** Called when the user activates the retry button. */
  onRetry: () => void;
  /** Localized strings. */
  labels?: TaskBudgetListLabels;
  /** Style overrides applied as CSS custom properties and typography class overrides. */
  styles?: TaskBudgetListStyles;
  /** Extra classes merged onto the root. */
  className?: string;
}
