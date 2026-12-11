import * as chatHooks from '@epam/ai-dial-chat-hooks';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createScheduledTask,
  deleteScheduledTask,
  getScheduledTaskRun,
  pauseScheduledTask,
  resumeScheduledTask,
  startScheduledTask,
  updateScheduledTask,
} from '../../../server-api/scheduled-tasks.api';
import { useScheduledTaskDetailActions } from '../useScheduledTaskDetailActions';
import {
  useCreateScheduledTaskRequest,
  useUpdateScheduledTaskRequest,
} from '../useScheduledTaskSaveRequest';
import { useStartScheduledTask } from '../useStartScheduledTask';

vi.mock('@epam/ai-dial-chat-hooks', () => ({
  useStartScheduledTask: vi.fn(),
}));
vi.mock('../../../server-api/scheduled-tasks.api', () => ({
  createScheduledTask: vi.fn(),
  deleteScheduledTask: vi.fn(),
  getScheduledTaskRun: vi.fn(),
  pauseScheduledTask: vi.fn(),
  resumeScheduledTask: vi.fn(),
  startScheduledTask: vi.fn(),
  updateScheduledTask: vi.fn(),
}));

describe('scheduled task requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('resumes, pauses and deletes the bound schedule', async () => {
    const { result } = renderHook(() =>
      useScheduledTaskDetailActions('task-1'),
    );

    await result.current.setTaskActive(true);
    await result.current.setTaskActive(false);
    await result.current.deleteTask();

    expect(resumeScheduledTask).toHaveBeenCalledWith('task-1');
    expect(pauseScheduledTask).toHaveBeenCalledWith('task-1');
    expect(deleteScheduledTask).toHaveBeenCalledWith('task-1');
  });

  it('keeps the detail actions stable for one schedule', () => {
    const { result, rerender } = renderHook(
      ({ id }) => useScheduledTaskDetailActions(id),
      { initialProps: { id: 'task-1' } },
    );
    const first = result.current;
    rerender({ id: 'task-1' });
    expect(result.current).toBe(first);

    rerender({ id: 'task-2' });
    expect(result.current).not.toBe(first);
  });

  it('creates through the create request and updates the bound schedule', async () => {
    const { result: create } = renderHook(() =>
      useCreateScheduledTaskRequest(),
    );
    const { result: update } = renderHook(() =>
      useUpdateScheduledTaskRequest('task-1'),
    );
    const body = { name: 'Daily' } as never;

    await create.current(body);
    await update.current(body);

    expect(createScheduledTask).toHaveBeenCalledWith(body);
    expect(updateScheduledTask).toHaveBeenCalledWith('task-1', body);
  });

  it('starts runs through one stable start and run-status API', () => {
    const options = {
      scheduleId: 'task-1',
      enabled: true,
    } as unknown as Parameters<typeof useStartScheduledTask>[0];
    const { rerender } = renderHook(() => useStartScheduledTask(options));
    rerender();

    const calls = vi.mocked(chatHooks.useStartScheduledTask).mock.calls;
    expect(calls[0][0]).toEqual({
      ...options,
      api: { startScheduledTask, getScheduledTaskRun },
    });
    expect(calls[1][0].api).toBe(calls[0][0].api);
  });
});
