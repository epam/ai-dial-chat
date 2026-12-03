/** Name of the request header that carries the picked DIAL Core budget (package). */
export const BUDGET_HEADER = 'X-DIAL-BUDGET';

let _selectedBudget: string | null = null;

/**
 * Mirrors the picked package for transports that run outside React, as
 * `base.ts` does for the CSRF token. `UserBudgetsContext` is the only writer.
 * @param budget - the `budget` id of the picked package, or `null` when none is picked
 */
export const setSelectedBudget = (budget: string | null): void => {
  _selectedBudget = budget;
};

/** Returns the picked package id, or `null` when none is picked. */
export const getSelectedBudget = (): string | null => _selectedBudget;
