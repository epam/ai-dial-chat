import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';
import { findPickedPackage } from './package-pick';

/** Inputs of {@link resolveChatsBudget}. */
export interface ChatsBudgetState {
  /** `chat.budget` of the user config, or `null` when none is stored. */
  chatBudget: string | null;
  /** DIAL Core's default budget, or `null` when it has none. */
  defaultBudget: string | null;
  /** The budgets the user holds. */
  budgets: readonly UserBudgetDto[];
}

/** Inputs of {@link resolveTasksDefaultBudget}. */
export interface TasksDefaultBudgetState {
  /** `scheduler.budget` of the user config (or the Settings draft of it), or `null` when none is set. */
  schedulerBudget: string | null;
  /** DIAL Core's default budget, or `null` when it has none. */
  defaultBudget: string | null;
  /** The budgets the user holds. */
  budgets: readonly UserBudgetDto[];
}

/**
 * Resolves the Chats budget: the stored `chat.budget` while the user still holds it, else DIAL Core's default budget.
 * @param state - the stored Chats budget, DIAL Core's default and the held budgets
 */
export const resolveChatsBudget = ({
  chatBudget,
  defaultBudget,
  budgets,
}: ChatsBudgetState): string | null =>
  findPickedPackage(budgets, chatBudget) ? chatBudget : defaultBudget;

/**
 * Resolves the budget a task on Default is shown with: the Scheduled tasks default (`scheduler.budget`) while the
 * user holds it, else DIAL Core's default budget while the user holds it, else none.
 * @param state - the Scheduled tasks default, DIAL Core's default and the held budgets
 */
export const resolveTasksDefaultBudget = ({
  schedulerBudget,
  defaultBudget,
  budgets,
}: TasksDefaultBudgetState): string | null => {
  if (findPickedPackage(budgets, schedulerBudget)) return schedulerBudget;
  if (findPickedPackage(budgets, defaultBudget)) return defaultBudget;
  return null;
};
