import type { ScheduledTaskDto } from '@epam/ai-dial-chat-api-client';
import { useMemo } from 'react';
import {
  deleteScheduledTask,
  pauseScheduledTask,
  resumeScheduledTask,
} from '../../server-api/scheduled-tasks.api';

/** The detail page's requests for one task. */
export interface ScheduledTaskDetailActions {
  /** Resumes (`true`) or pauses (`false`) the task and resolves with the updated task. */
  setTaskActive: (isActive: boolean) => Promise<ScheduledTaskDto>;
  /** Deletes the task. */
  deleteTask: () => Promise<void>;
}

/**
 * The scheduled-task detail page's mutations, bound to one schedule, so the
 * page never imports `server-api`. The page keeps the optimistic state,
 * stale guards and feedback around them.
 */
export const useScheduledTaskDetailActions = (
  scheduleId: string,
): ScheduledTaskDetailActions =>
  useMemo(
    () => ({
      setTaskActive: (isActive: boolean) =>
        isActive
          ? resumeScheduledTask(scheduleId)
          : pauseScheduledTask(scheduleId),
      deleteTask: () => deleteScheduledTask(scheduleId),
    }),
    [scheduleId],
  );
