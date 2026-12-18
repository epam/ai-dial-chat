import { findPickedPackage } from '@epam/ai-dial-chat-hooks/usage-limits';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useUserBudgetsContext } from '../../context/UserBudgetsContext';
import { listScheduledTaskBudgets } from '../../server-api/scheduled-tasks.api';

/** Inputs of `useScheduledTaskBudgetSummary`. */
export interface ScheduledTaskBudgetSummaryOptions {
  /** Also count the live schedules, which reads DIAL Scheduler. Defaults to `false`. */
  includeTaskCount?: boolean;
  /** Whether to read at all; nothing loads while it is `false`. Defaults to `true`. */
  isEnabled?: boolean;
}

/** What the task form and the Settings dialog still need to know about the Scheduled tasks default. */
export interface ScheduledTaskBudgetSummary {
  /** The stored Scheduled tasks default; always `null` until the app reads it from the user config. */
  defaultBudget: string | null;
  /** The budget a Default task is paid from for display: the Chats budget while it is held, else `null`. */
  effectiveDefaultBudget: string | null;
  /** Number of live schedules; present only with `includeTaskCount`. */
  taskCount?: number;
}

/** The scheduled-tasks budget summary and the state of its request. */
export interface ScheduledTaskBudgetSummaryState {
  /** The last summary; `undefined` until a read that needs the network succeeds. */
  summary: ScheduledTaskBudgetSummary | undefined;
  /** Whether a read is in flight. Starts `true` while a network read is wanted. */
  isLoading: boolean;
  /** The failure of the last read; `undefined` when it succeeded or none ran. */
  error: Error | undefined;
  /** Reads the task count again. */
  reload: () => void;
}

/**
 * Interim summary for the task form and the Settings dialog while the Scheduled tasks default is
 * not yet stored in the user config: the BFF summary route is gone, so the effective default comes
 * from the Chats budget and the task count from the per-task budget list.
 */
export const useScheduledTaskBudgetSummary = ({
  includeTaskCount = false,
  isEnabled = true,
}: ScheduledTaskBudgetSummaryOptions = {}): ScheduledTaskBudgetSummaryState => {
  const { budgets, selectedBudget } = useUserBudgetsContext();
  const [taskCount, setTaskCount] = useState<number | undefined>();
  const isCountWanted = isEnabled && includeTaskCount;
  const [isLoading, setIsLoading] = useState(isCountWanted);
  const [error, setError] = useState<Error | undefined>();
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    if (!isCountWanted) {
      setIsLoading(false);
      return;
    }
    const cancelled = { value: false };

    const load = async () => {
      setIsLoading(true);
      setError(undefined);
      try {
        const { tasks } = await listScheduledTaskBudgets();
        if (!cancelled.value) setTaskCount(tasks.length);
      } catch (err) {
        if (!cancelled.value) {
          setError(
            err instanceof Error
              ? err
              : new Error('Failed to load the scheduled tasks'),
          );
        }
      } finally {
        if (!cancelled.value) setIsLoading(false);
      }
    };
    void load();

    return () => {
      cancelled.value = true;
    };
  }, [isCountWanted, reloadToken]);

  const effectiveDefaultBudget = findPickedPackage(budgets, selectedBudget)
    ? selectedBudget
    : null;

  const summary = useMemo(
    (): ScheduledTaskBudgetSummary | undefined =>
      !isEnabled || (isCountWanted && taskCount === undefined)
        ? undefined
        : {
            defaultBudget: null,
            effectiveDefaultBudget,
            ...(isCountWanted ? { taskCount } : {}),
          },
    [isEnabled, isCountWanted, taskCount, effectiveDefaultBudget],
  );

  return { summary, isLoading, error, reload };
};
