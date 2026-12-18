import type {
  ScheduledTaskBudgetItemDto,
  UserBudgetDto,
} from '@epam/ai-dial-chat-api-client';
import {
  findPickedPackage,
  toTaskBudgetDraft,
  type TaskBudgetChange,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import { useCallback, useEffect, useMemo, useState } from 'react';

/** Inputs of `useTaskBudgetDrafts`. */
export interface TaskBudgetDraftsOptions {
  /** The tasks as the BFF listed them; empty until the list loads. */
  tasks: readonly ScheduledTaskBudgetItemDto[];
  /** The budgets the user holds; a draft naming another budget is dropped. */
  budgets: readonly UserBudgetDto[];
}

/** Drafted and saved budget ids by task id; `null` is Default. */
interface DraftsState {
  drafts: Record<string, string | null>;
  saved: Record<string, string | null>;
}

const EMPTY_STATE: DraftsState = { drafts: {}, saved: {} };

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
  const [state, setState] = useState<DraftsState>(EMPTY_STATE);
  const { drafts, saved } = state;

  useEffect(() => {
    setState((previous) => {
      const kept = Object.entries(previous.drafts).filter(
        ([, budget]) => budget == null || findPickedPackage(budgets, budget),
      );
      return kept.length === Object.keys(previous.drafts).length
        ? previous
        : { ...previous, drafts: Object.fromEntries(kept) };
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
      setState((previous) => ({
        ...previous,
        drafts: { ...previous.drafts, [taskId]: budgetId },
      })),
    [],
  );

  const resetToDefault = useCallback(
    () =>
      setState((previous) => ({
        ...previous,
        drafts: Object.fromEntries(tasks.map((task) => [task.id, null])),
      })),
    [tasks],
  );

  const applySaved = useCallback((taskIds: readonly string[]) => {
    setState((previous) => {
      const applied = taskIds.filter((id) => id in previous.drafts);
      return {
        drafts: Object.fromEntries(
          Object.entries(previous.drafts).filter(
            ([id]) => !applied.includes(id),
          ),
        ),
        saved: {
          ...previous.saved,
          ...Object.fromEntries(applied.map((id) => [id, previous.drafts[id]])),
        },
      };
    });
  }, []);

  return { rows, changes, setTaskDraft, resetToDefault, applySaved };
};
