import type { ScheduledTaskBudgetItemDto } from '@epam/ai-dial-chat-api-client';
import { useCallback, useEffect, useState } from 'react';
import {
  listScheduledTaskBudgets,
  saveScheduledTaskBudgets,
} from '../../server-api/scheduled-tasks.api';

/** Inputs of `useScheduledTaskBudgetList`. */
export interface ScheduledTaskBudgetListOptions {
  /** Whether to read; the read starts when it turns `true` and is not repeated while it stays `true`. */
  isEnabled: boolean;
}

/** The per-task budget list and the state of its request. */
export interface ScheduledTaskBudgetListState {
  /** The tasks last read, in the BFF's order; empty until a read succeeds. */
  tasks: ScheduledTaskBudgetItemDto[];
  /** Whether the first read, or a retry, is in flight; `true` from the render that enables the hook. */
  isLoading: boolean;
  /** Whether the last read failed. */
  hasError: boolean;
  /** Reads the list again after a failure. */
  retry: () => void;
  /** Saves the budgets of the named tasks in one request; no other task is written. */
  saveBudgets: typeof saveScheduledTaskBudgets;
}

const NO_TASKS: ScheduledTaskBudgetItemDto[] = [];

enum ListStatus {
  Idle = 'idle',
  Loaded = 'loaded',
  Failed = 'failed',
}

/**
 * Reads `GET /api/v1/scheduled-tasks/budgets/tasks` for the Settings dialog's per-task view, once
 * when `isEnabled` turns on, and offers its save call. A superseded or unmounted read is aborted and never writes state.
 */
export const useScheduledTaskBudgetList = ({
  isEnabled,
}: ScheduledTaskBudgetListOptions): ScheduledTaskBudgetListState => {
  const [tasks, setTasks] = useState<ScheduledTaskBudgetItemDto[]>(NO_TASKS);
  const [status, setStatus] = useState(ListStatus.Idle);
  const [reloadToken, setReloadToken] = useState(0);

  const retry = useCallback(() => {
    setStatus(ListStatus.Idle);
    setReloadToken((token) => token + 1);
  }, []);

  useEffect(() => {
    if (!isEnabled) return;
    const cancelled = { value: false };
    const controller = new AbortController();

    const load = async () => {
      try {
        const result = await listScheduledTaskBudgets(controller.signal);
        if (cancelled.value) return;
        setTasks(result.tasks);
        setStatus(ListStatus.Loaded);
      } catch {
        if (!cancelled.value) setStatus(ListStatus.Failed);
      }
    };
    void load();

    return () => {
      cancelled.value = true;
      controller.abort();
    };
  }, [isEnabled, reloadToken]);

  return {
    tasks,
    isLoading: isEnabled && status === ListStatus.Idle,
    hasError: status === ListStatus.Failed,
    retry,
    saveBudgets: saveScheduledTaskBudgets,
  };
};
