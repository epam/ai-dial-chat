import type { UpdateScheduledTaskBodyDto } from '@epam/ai-dial-chat-api-client';
import { useCallback } from 'react';
import {
  createScheduledTask,
  updateScheduledTask,
} from '../../server-api/scheduled-tasks.api';

/**
 * The create page's save request for `useScheduledTaskSubmit`, so the page
 * never imports `server-api`.
 */
export const useCreateScheduledTaskRequest = (): typeof createScheduledTask =>
  createScheduledTask;

/**
 * The edit page's save request for `useScheduledTaskSubmit`, bound to one
 * schedule, so the page never imports `server-api`.
 */
export const useUpdateScheduledTaskRequest = (scheduleId: string) =>
  useCallback(
    (body: UpdateScheduledTaskBodyDto) => updateScheduledTask(scheduleId, body),
    [scheduleId],
  );
