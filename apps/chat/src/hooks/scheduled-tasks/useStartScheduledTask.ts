import {
  type StartScheduledTaskApi,
  useStartScheduledTask as useStartScheduledTaskState,
} from '@epam/ai-dial-chat-hooks/scheduled-tasks';
import {
  getScheduledTaskRun,
  startScheduledTask,
} from '../../server-api/scheduled-tasks.api';

/* Module-level so the hook's polling effects keep a stable dependency. */
const START_SCHEDULED_TASK_API: StartScheduledTaskApi = {
  startScheduledTask,
  getScheduledTaskRun,
};

/** Options of the app's `useStartScheduledTask`: the lib's, without the requests. */
export type StartScheduledTaskOptions = Omit<
  Parameters<typeof useStartScheduledTaskState>[0],
  'api'
>;

/**
 * App-edge wrapper around the lib's `useStartScheduledTask`: supplies the
 * app's start and run-status requests, so the detail page never imports
 * `server-api`.
 */
export const useStartScheduledTask = (
  options: StartScheduledTaskOptions,
): ReturnType<typeof useStartScheduledTaskState> =>
  useStartScheduledTaskState({ ...options, api: START_SCHEDULED_TASK_API });
