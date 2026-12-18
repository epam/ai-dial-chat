import type { ReactNode } from 'react';
import type { BudgetIconTint } from './budget-card-list-props';

/** One budget the assignment selectors offer; every value is prepared by the host. */
export interface BudgetOption {
  /** The budget id: the option value and what the callbacks receive. */
  id: string;
  /** Title of the budget. */
  title: string;
  /** Cost object of the budget, shown after the title in secondary text. */
  costObject: string;
  /** Tile colours of the budget's package icon. */
  iconTint: BudgetIconTint;
}

/** State of one assignment row. */
export interface BudgetAssignmentRow {
  /** The drafted budget id, or `null` when none is picked. An id that is not in `options` is shown as its raw id with no icon. */
  value: string | null;
  /** When `true` the row shows its value as text instead of a selector. Defaults to `false`. */
  isReadOnly?: boolean;
}

/** State of the Scheduled tasks row. */
export interface BudgetScheduledTasksRow extends BudgetAssignmentRow {
  /** When `true` the value is a placeholder bar with no selector, link or caption. Defaults to `false`. */
  isLoading?: boolean;
  /** When `true` the "Change for each task" link shows beside the selector. Defaults to `false`. */
  isChangeForEachTaskVisible?: boolean;
  /** Prepared text under the row, such as why the value will follow later; omitted shows none. */
  caption?: string;
}

/** Localized strings of the budget assignments; every one has an English default. */
export interface BudgetAssignmentsLabels {
  /** Heading of the section. Defaults to `'Assignments'`. */
  title?: string;
  /** Label of the Chats row, also the accessible name of its selector. Defaults to `'Chats'`. */
  chats?: string;
  /** Label of the Scheduled tasks row, also the accessible name of its selector. Defaults to `'Scheduled tasks'`. */
  scheduledTasks?: string;
  /** Label of the link that opens the per-task view. Defaults to `'Change for each task'`. */
  changeForEachTask?: string;
  /** Selector text while no budget is picked. Defaults to `'Select budget'`. */
  selectBudget?: string;
  /** Announced while the Scheduled tasks value is a placeholder (`isLoading`). Defaults to `'Loading scheduled tasks budget'`. */
  loadingLabel?: string;
}

/** Color overrides for `BudgetAssignments`, applied as CSS custom properties. */
export interface BudgetAssignmentsColors {
  /** Heading and row label colour. Fallback: `--text-primary`. */
  titleColor?: string;
  /** Budget title colour. Fallback: `--text-primary`. */
  valueColor?: string;
  /** Cost object colour. Fallback: `--text-secondary`. */
  costObjectColor?: string;
  /** Caption colour. Fallback: `--text-secondary`. */
  captionColor?: string;
  /** Divider under each row. Fallback: `--stroke-tertiary`. */
  rowDivider?: string;
  /** Background of a selector while its list is open. Fallback: `--bg-accent-primary-alpha`. */
  selectorOpenBackground?: string;
}

/** Typography class overrides for `BudgetAssignments`. */
export interface BudgetAssignmentsTypography {
  /** CSS class for the section heading. Defaults to `'dial-h3-text'`. */
  headingClassName?: string;
  /** CSS class for the row labels. Defaults to `'dial-small-text'`. */
  rowLabelClassName?: string;
  /** CSS class for budget titles in selectors and read-only values. Defaults to `'dial-small-text'`. */
  valueClassName?: string;
  /** CSS class for cost objects. Defaults to `'dial-small-text'`. */
  costObjectClassName?: string;
  /** CSS class for the caption under a row. Defaults to `'dial-tiny-text'`. */
  captionClassName?: string;
}

/** Style overrides accepted by `BudgetAssignments`. */
export interface BudgetAssignmentsStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: BudgetAssignmentsColors;
  /** Typography class overrides. */
  typography?: BudgetAssignmentsTypography;
}

/** Props for `BudgetAssignments`. */
export interface BudgetAssignmentsProps {
  /** The budgets the user holds, in the order the selectors list them. */
  options: BudgetOption[];
  /** The Chats row. */
  chats: BudgetAssignmentRow;
  /** The Scheduled tasks row; omitted renders no such row. */
  scheduledTasks?: BudgetScheduledTasksRow;
  /** Called with the budget id the user picks in the Chats selector. */
  onChatsChange: (budgetId: string) => void;
  /** Called with the budget id the user picks in the Scheduled tasks selector. */
  onScheduledTasksChange: (budgetId: string) => void;
  /** Called when the user activates "Change for each task". */
  onOpenTaskList?: () => void;
  /** Host content rendered above the heading, such as an access banner. */
  banner?: ReactNode;
  /** Localized strings. */
  labels?: BudgetAssignmentsLabels;
  /** Style overrides applied as CSS custom properties and typography class overrides. */
  styles?: BudgetAssignmentsStyles;
  /** Extra classes merged onto the section root. */
  className?: string;
}
