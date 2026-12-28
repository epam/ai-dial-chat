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

/**
 * Inputs of {@link reconcilePackageDraft}.
 * @deprecated The Settings dialog no longer drafts a default package. Kept for hosts on 1.4.19; removed in a future release.
 */
export interface PackageDraftState {
  /** The pick the user drafted in the dialog, or `null`. */
  draft: string | null;
  /** The saved pick before the list was read again. */
  previousPick: string | null;
  /** The saved pick after the list was read again. */
  pick: string | null;
  /** The packages DIAL Core listed in the new read. */
  budgets: readonly UserBudgetDto[];
}

/**
 * Returns the draft to keep after the package list was read again: an untouched draft follows a new
 * saved pick, an edited draft is kept, and a draft whose package is gone falls back to the listed pick,
 * else to no pick.
 * @param state - the draft, the saved pick before and after the read, and the new list
 * @deprecated The Settings dialog no longer drafts a default package. Kept for hosts on 1.4.19; removed in a future release.
 */
export const reconcilePackageDraft = ({
  draft,
  previousPick,
  pick,
  budgets,
}: PackageDraftState): string | null => {
  const next = draft === previousPick ? pick : draft;
  if (next == null || findPickedPackage(budgets, next)) return next;
  return findPickedPackage(budgets, pick) ? pick : null;
};
