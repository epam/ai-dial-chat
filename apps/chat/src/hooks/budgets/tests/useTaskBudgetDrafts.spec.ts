import type {
  ScheduledTaskBudgetItemDto,
  UserBudgetDto,
} from '@epam/ai-dial-chat-api-client';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useTaskBudgetDrafts } from '../useTaskBudgetDrafts';

const task = (
  id: string,
  budget: string | null,
  budgetFollowsDefault = budget === null,
): ScheduledTaskBudgetItemDto => ({
  id,
  displayName: `Task ${id}`,
  budget,
  budgetFollowsDefault,
});

const held = (...ids: string[]) =>
  ids.map((budget) => ({ budget }) as UserBudgetDto);

const TASKS = [task('t1', null), task('t2', 'ORG/personal'), task('t3', null)];
const BUDGETS = held('ORG/personal', 'PRJ/team-a');

const render = (tasks = TASKS, budgets = BUDGETS) =>
  renderHook(
    (props: { tasks: typeof TASKS; budgets: UserBudgetDto[] }) =>
      useTaskBudgetDrafts(props),
    { initialProps: { tasks, budgets } },
  );

describe('useTaskBudgetDrafts', () => {
  it('starts every row from the loaded value, Default for a task that follows it', () => {
    const { result } = render();

    expect(result.current.rows).toEqual([
      { id: 't1', name: 'Task t1', value: null },
      { id: 't2', name: 'Task t2', value: 'ORG/personal' },
      { id: 't3', name: 'Task t3', value: null },
    ]);
    expect(result.current.changes).toEqual([]);
  });

  it('lists a changed draft once, and nothing when it is set back to the loaded value', () => {
    const { result } = render();

    act(() => result.current.setTaskDraft('t1', 'PRJ/team-a'));
    expect(result.current.changes).toEqual([
      { id: 't1', budget: 'PRJ/team-a' },
    ]);
    expect(result.current.rows[0].value).toBe('PRJ/team-a');

    act(() => result.current.setTaskDraft('t1', null));
    expect(result.current.changes).toEqual([]);
  });

  it('resets every task to Default and lists only those that were not', () => {
    const { result } = render();
    act(() => result.current.setTaskDraft('t3', 'PRJ/team-a'));

    act(() => result.current.resetToDefault());

    expect(result.current.rows.map((row) => row.value)).toEqual([
      null,
      null,
      null,
    ]);
    expect(result.current.changes).toEqual([{ id: 't2', budget: null }]);
  });

  it('keeps an untouched revoked budget as its loaded value and sends nothing for it', () => {
    const { result } = render([task('t1', 'PRJ/old')], BUDGETS);

    expect(result.current.rows[0].value).toBe('PRJ/old');
    expect(result.current.changes).toEqual([]);
  });

  it('returns a draft to its loaded value when the budget it names is no longer held', () => {
    const { result, rerender } = render();
    act(() => result.current.setTaskDraft('t1', 'PRJ/team-a'));
    act(() => result.current.setTaskDraft('t3', null));

    rerender({ tasks: TASKS, budgets: held('ORG/personal') });

    expect(result.current.rows[0].value).toBeNull();
    expect(result.current.changes).toEqual([]);
  });

  it('makes the saved drafts the loaded values, keeping the others as drafts', () => {
    const { result } = render();
    act(() => result.current.setTaskDraft('t1', 'PRJ/team-a'));
    act(() => result.current.setTaskDraft('t3', 'ORG/personal'));

    act(() => result.current.applySaved(['t1']));

    expect(result.current.changes).toEqual([
      { id: 't3', budget: 'ORG/personal' },
    ]);
    expect(result.current.rows[0].value).toBe('PRJ/team-a');

    act(() => result.current.setTaskDraft('t1', null));
    expect(result.current.changes).toContainEqual({ id: 't1', budget: null });
  });

  it('ignores a saved id that has no draft', () => {
    const { result } = render();

    act(() => result.current.applySaved(['t1', 'unknown']));

    expect(result.current.rows[0].value).toBeNull();
    expect(result.current.changes).toEqual([]);
  });
});
