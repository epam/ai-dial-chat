import { findBudgetHeader } from '../common/utils/header-value';

/** Schedule `metadata` key holding the budget mark; only this BFF reads it. */
export const BUDGET_MARK_KEY = 'dial_chat_budget';

export enum BudgetMark {
  Default = 'default',
  Explicit = 'explicit',
}

/** A task's budget as stored in its schedule: the header value and the mark. */
export interface TaskBudget {
  budget?: string;
  followsDefault: boolean;
}

/** The parts of an upstream schedule that hold the budget. */
interface UpstreamBudgetSource {
  properties?: { extra_headers?: Record<string, string> };
  metadata?: Record<string, unknown> | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads a task's budget from its stored schedule. A schedule without a valid
 * mark (created before the mark existed, or by another client) follows
 * Default when it holds no budget header and is explicit otherwise.
 * @param upstream - schedule as the Scheduler returned it (GET, create or update)
 */
export const readStoredTaskBudget = (
  upstream: UpstreamBudgetSource,
): TaskBudget => {
  const budget = findBudgetHeader(upstream.properties?.extra_headers);
  const mark = isRecord(upstream.metadata)
    ? upstream.metadata[BUDGET_MARK_KEY]
    : undefined;
  if (mark === BudgetMark.Default) return { budget, followsDefault: true };
  if (mark === BudgetMark.Explicit) return { budget, followsDefault: false };
  return { budget, followsDefault: budget === undefined };
};

/**
 * Builds the `metadata` object for a Scheduler write: the stored keys carried
 * over unchanged (the Scheduler replaces `metadata` on `PUT`) with only the
 * budget mark set.
 * @param stored - `metadata` of the schedule loaded before the write, if any
 * @param followsDefault - whether the task follows Default
 */
export const buildBudgetMetadata = (
  stored: Record<string, unknown> | null | undefined,
  followsDefault: boolean,
): Record<string, unknown> => ({
  ...(isRecord(stored) ? stored : {}),
  [BUDGET_MARK_KEY]: followsDefault ? BudgetMark.Default : BudgetMark.Explicit,
});
