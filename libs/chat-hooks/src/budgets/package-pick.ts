import type { UserBudgetDto } from '@epam/ai-dial-chat-api-client';

/**
 * Returns the listed package whose `budget` is `budgetId`, or `undefined` when there is no such package.
 * @param budgets - the packages DIAL Core listed
 * @param budgetId - the `budget` id to look up, or `null` for no pick
 */
export const findPickedPackage = (
  budgets: readonly UserBudgetDto[],
  budgetId: string | null,
): UserBudgetDto | undefined =>
  budgetId == null
    ? undefined
    : budgets.find((entry) => entry.budget === budgetId);
