import type { Middleware } from '@epam/ai-dial-chat-api-client';

/** Name of the request header that carries the picked DIAL Core budget (package). */
export const BUDGET_HEADER = 'X-DIAL-BUDGET';

/** Host capability {@link createBudgetHeaderMiddleware} needs to read the picked package. */
export interface CreateBudgetHeaderMiddlewareDeps {
  /** Returns the picked package id, or `null` when none is picked. Read on every request. */
  getBudget: () => string | null;
}

/**
 * Builds a generated-client `Middleware` that attaches `X-DIAL-BUDGET` to
 * every request while a package is picked, and leaves requests untouched when
 * none is. Routes that do not use the header ignore it.
 */
export const createBudgetHeaderMiddleware = (
  deps: CreateBudgetHeaderMiddlewareDeps,
): Middleware => ({
  pre: async (context) => {
    const budget = deps.getBudget();
    if (budget === null) return context;
    const headers = new Headers(context.init.headers);
    headers.set(BUDGET_HEADER, budget);
    return { ...context, init: { ...context.init, headers } };
  },
});
