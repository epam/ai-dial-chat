import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import {
  pickAvatarColor,
  type AvatarColorEntry,
} from '@epam/ai-dial-chat-shared';
import { getPackageTitle } from './get-package-title';
import { findPickedPackage } from './package-pick';

/** Placeholder the host passes for `{{name}}` when it translates the Default option's template, so {@link splitDefaultOptionTemplate} can cut the text around it. */
export const DEFAULT_OPTION_NAME_PLACEHOLDER = '%%budget-name%%';

/** One budget as the selectors of the task form and the Settings dialog list it. */
export interface BudgetOptionData {
  /** The budget's `budget` id, the option value. */
  id: string;
  /** `displayName` when non-blank, otherwise the `budget` id. */
  title: string;
  /** The budget's cost object, shown as secondary text. */
  costObject: string;
  /** Tint of the budget's icon, keyed by its id. */
  iconTint: AvatarColorEntry;
}

/** What the task form needs to show a budget a task holds, held or not. */
export interface BudgetDisplayData {
  /** The budget id. */
  id: string;
  /** Title of a held budget, the raw id of one the user no longer holds. */
  title: string;
  /** Cost object of a held budget; `undefined` for a budget that is not held. */
  costObject?: string;
  /** Icon tint of a held budget; `undefined` for a budget that is not held. */
  iconTint?: AvatarColorEntry;
}

/** The two halves of the translated Default option text around the budget name. */
export interface DefaultOptionTemplateParts {
  /** Text before the budget name, e.g. `'Default ('`. */
  prefix: string;
  /** Text after the budget name, e.g. `')'`. */
  suffix: string;
}

/** The part of a task a selector draft is derived from. */
export interface TaskBudgetSource {
  /** The `X-DIAL-BUDGET` value the task stores, or `null`. */
  budget?: string | null;
  /** Whether the task follows Default. */
  budgetFollowsDefault?: boolean;
}

/** Inputs of {@link resolveTasksDefaultDraft}. */
export interface TasksDefaultDraftState {
  /** The budget the user picked in the Scheduled tasks row, or `undefined` while the row is untouched. */
  draft: string | undefined;
  /** The stored scheduled-tasks default, or `null` when none is stored. */
  storedDefault: string | null;
  /** The budgets the user holds. */
  budgets: readonly UserBudgetDto[];
  /** The Chats draft, which Default tasks follow while no usable default is stored. */
  chatsDraft: string | null;
}

/**
 * Maps the budgets the user holds to selector options, in DIAL Core's order.
 * @param budgets - the budgets DIAL Core listed
 */
export const mapBudgetsToOptions = (
  budgets: readonly UserBudgetDto[],
): BudgetOptionData[] =>
  budgets.map((budget) => ({
    id: budget.budget,
    title: getPackageTitle(budget),
    costObject: budget.costObject,
    iconTint: pickAvatarColor(budget.budget),
  }));

/**
 * Describes a budget id for display: its title, cost object and tint when the user holds it, else only the raw id.
 * @param budgets - the budgets the user holds
 * @param budgetId - the id to describe, or `null`/`undefined` for none
 */
export const describeBudget = (
  budgets: readonly UserBudgetDto[],
  budgetId: string | null | undefined,
): BudgetDisplayData | undefined => {
  if (budgetId == null) return undefined;
  const held = findPickedPackage(budgets, budgetId);
  if (!held) return { id: budgetId, title: budgetId };
  return {
    id: held.budget,
    title: getPackageTitle(held),
    costObject: held.costObject,
    iconTint: pickAvatarColor(held.budget),
  };
};

/**
 * Returns the selector draft of a task: `null` (Default) when it follows Default or holds no budget, else its budget id.
 * @param task - the budget fields of the task DTO
 */
export const toTaskBudgetDraft = (task: TaskBudgetSource): string | null =>
  task.budgetFollowsDefault === true || task.budget == null
    ? null
    : task.budget;

/**
 * Returns the value the Scheduled tasks row shows: the user's pick, else the stored default when still held, else the Chats draft, the same chain the BFF resolves.
 * @param state - the row's draft, the stored default, the held budgets and the Chats draft
 */
export const resolveTasksDefaultDraft = ({
  draft,
  storedDefault,
  budgets,
  chatsDraft,
}: TasksDefaultDraftState): string | null => {
  if (draft !== undefined) return draft;
  if (findPickedPackage(budgets, storedDefault)) return storedDefault;
  return chatsDraft;
};

/**
 * Cuts the translated Default option text around the budget name.
 * @param translated - the template translated with {@link DEFAULT_OPTION_NAME_PLACEHOLDER} as `name`
 */
export const splitDefaultOptionTemplate = (
  translated: string,
): DefaultOptionTemplateParts => {
  const index = translated.indexOf(DEFAULT_OPTION_NAME_PLACEHOLDER);
  if (index === -1) return { prefix: translated, suffix: '' };
  return {
    prefix: translated.slice(0, index),
    suffix: translated.slice(index + DEFAULT_OPTION_NAME_PLACEHOLDER.length),
  };
};

/** Most per-task choices one save request may carry; the BFF rejects more. */
export const MAX_TASK_BUDGET_CHOICES = 500;

/** One task whose budget draft differs from its loaded value. */
export interface TaskBudgetChange {
  /** The task id. */
  id: string;
  /** The drafted budget id, or `null` to make the task follow Default. */
  budget: string | null;
}

/** A save request body for the scheduled-tasks budgets. */
export interface TaskBudgetSavePayload {
  /** The new scheduled-tasks default; present only when it changed. */
  defaultBudget?: string | null;
  /** The per-task choices of this request. */
  tasks?: TaskBudgetChange[];
}

/**
 * Splits the changes into save request bodies of at most {@link MAX_TASK_BUDGET_CHOICES} choices, the first carrying the new default when there is one.
 * @param defaultBudget - the new scheduled-tasks default, or `undefined` when it did not change
 * @param changes - the tasks whose draft differs from the loaded value
 */
export const buildTaskBudgetSavePayloads = (
  defaultBudget: string | null | undefined,
  changes: readonly TaskBudgetChange[],
): TaskBudgetSavePayload[] => {
  const payloads: TaskBudgetSavePayload[] = [];
  for (
    let start = 0;
    start < changes.length;
    start += MAX_TASK_BUDGET_CHOICES
  ) {
    payloads.push({
      tasks: changes.slice(start, start + MAX_TASK_BUDGET_CHOICES),
    });
  }
  if (defaultBudget === undefined) return payloads;
  if (payloads.length === 0) return [{ defaultBudget }];
  payloads[0] = { defaultBudget, ...payloads[0] };
  return payloads;
};
