import type {
  ScheduledTaskBudgetItemDto,
  UserBudgetDto,
} from '@epam/ai-dial-chat-api-client';
import {
  findPickedPackage,
  toTaskBudgetDraft,
  type TaskBudgetChange,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** Inputs of `useTaskBudgetDrafts`. */
export interface TaskBudgetDraftsOptions {
  /** The tasks as the BFF listed them; empty until the list loads. */
  tasks: readonly ScheduledTaskBudgetItemDto[];
  /** The budgets the user holds; a draft naming another budget is dropped. */
  budgets: readonly UserBudgetDto[];
}

/** The per-task budget drafts of the Settings dialog. */
export interface TaskBudgetDrafts {
  /** One row per task, in list order, with its drafted budget id (`null` for Default). */
  rows: { id: string; name: string; value: string | null }[];
  /** The tasks whose draft differs from their loaded value. */
  changes: TaskBudgetChange[];
  /** Drafts a budget for one task; `null` is Default. */
  setTaskDraft: (taskId: string, budgetId: string | null) => void;
  /** Drafts Default for every task. */
  resetToDefault: () => void;
  /** Makes the drafts of the given tasks their loaded values after the BFF saved them. */
  applySaved: (taskIds: readonly string[]) => void;
}

/**
 * Holds the per-task budget drafts on top of the loaded list, so they survive leaving the view
 * and drop to the loaded value when the budget they name is no longer held.
 * @param options - the loaded tasks and the budgets the user holds
 */
export const useTaskBudgetDrafts = ({
  tasks,
  budgets,
}: TaskBudgetDraftsOptions): TaskBudgetDrafts => {
  const [drafts, setDrafts] = useState<Record<string, string | null>>({});
  const [saved, setSaved] = useState<Record<string, string | null>>({});
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;

  useEffect(() => {
    setDrafts((previous) => {
      const kept = Object.entries(previous).filter(
        ([, budget]) => budget == null || findPickedPackage(budgets, budget),
      );
      return kept.length === Object.keys(previous).length
        ? previous
        : Object.fromEntries(kept);
    });
  }, [budgets]);

  const loadedOf = useCallback(
    (task: ScheduledTaskBudgetItemDto): string | null =>
      task.id in saved ? saved[task.id] : toTaskBudgetDraft(task),
    [saved],
  );

  const rows = useMemo(
    () =>
      tasks.map((task) => ({
        id: task.id,
        name: task.displayName,
        value: task.id in drafts ? drafts[task.id] : loadedOf(task),
      })),
    [tasks, drafts, loadedOf],
  );

  const changes = useMemo(
    (): TaskBudgetChange[] =>
      tasks.flatMap((task) => {
        if (!(task.id in drafts)) return [];
        const budget = drafts[task.id];
        return budget === loadedOf(task) ? [] : [{ id: task.id, budget }];
      }),
    [tasks, drafts, loadedOf],
  );

  const setTaskDraft = useCallback(
    (taskId: string, budgetId: string | null) =>
      setDrafts((previous) => ({ ...previous, [taskId]: budgetId })),
    [],
  );

  const resetToDefault = useCallback(
    () => setDrafts(Object.fromEntries(tasks.map((task) => [task.id, null]))),
    [tasks],
  );

  const applySaved = useCallback((taskIds: readonly string[]) => {
    const current = draftsRef.current;
    const applied = taskIds.filter((id) => id in current);
    setSaved((previous) => ({
      ...previous,
      ...Object.fromEntries(applied.map((id) => [id, current[id]])),
    }));
    setDrafts((previous) =>
      Object.fromEntries(
        Object.entries(previous).filter(([id]) => !applied.includes(id)),
      ),
    );
  }, []);

  return { rows, changes, setTaskDraft, resetToDefault, applySaved };
};
