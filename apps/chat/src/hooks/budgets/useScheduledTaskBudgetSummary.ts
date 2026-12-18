import type { ScheduledTaskBudgetSummaryDto } from '@epam/ai-dial-chat-api-client';
import { useCallback, useEffect, useState } from 'react';
import { getScheduledTaskBudgetSummary } from '../../server-api/scheduled-tasks.api';

/** Inputs of `useScheduledTaskBudgetSummary`. */
export interface ScheduledTaskBudgetSummaryOptions {
  /** Also count the live schedules, which makes the BFF read DIAL Scheduler. Defaults to `false`, the light read that touches no Scheduler. */
  includeTaskCount?: boolean;
  /** Whether to read at all; nothing loads while it is `false`. Defaults to `true`. */
  isEnabled?: boolean;
}

/** The scheduled-tasks budget summary and the state of its request. */
export interface ScheduledTaskBudgetSummaryState {
  /** The last summary read; `undefined` until one succeeds. */
  summary: ScheduledTaskBudgetSummaryDto | undefined;
  /** Whether a read is in flight. Starts `true` while the hook is enabled. */
  isLoading: boolean;
  /** The failure of the last read; `undefined` when it succeeded or none ran. */
  error: Error | undefined;
  /** Reads the summary again. */
  reload: () => void;
}

/**
 * Reads `GET /api/v1/scheduled-tasks/budgets` for the task form and the Settings dialog, so
 * neither imports `server-api`. A read starts on mount and whenever its inputs or `reload`
 * change; a superseded read never writes state.
 */
export const useScheduledTaskBudgetSummary = ({
  includeTaskCount = false,
  isEnabled = true,
}: ScheduledTaskBudgetSummaryOptions = {}): ScheduledTaskBudgetSummaryState => {
  const [summary, setSummary] = useState<
    ScheduledTaskBudgetSummaryDto | undefined
  >();
  const [isLoading, setIsLoading] = useState(isEnabled);
  const [error, setError] = useState<Error | undefined>();
  const [reloadToken, setReloadToken] = useState(0);

  const reload = useCallback(() => setReloadToken((token) => token + 1), []);

  useEffect(() => {
    if (!isEnabled) {
      setIsLoading(false);
      return;
    }
    const cancelled = { value: false };

    const load = async () => {
      setIsLoading(true);
      setError(undefined);
      try {
        const result = await getScheduledTaskBudgetSummary(includeTaskCount);
        if (!cancelled.value) setSummary(result);
      } catch (err) {
        if (!cancelled.value) {
          setError(
            err instanceof Error
              ? err
              : new Error('Failed to load the scheduled tasks budget summary'),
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
  }, [includeTaskCount, isEnabled, reloadToken]);

  return { summary, isLoading, error, reload };
};
