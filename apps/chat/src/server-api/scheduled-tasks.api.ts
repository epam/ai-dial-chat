import type {
  CreateScheduledTaskBodyDto,
  CreatedScheduledTaskDto,
  ListScheduledTaskRunsResponseDto,
  ListScheduledTasksResponseDto,
  SaveScheduledTaskBudgetsRequestDto,
  SaveScheduledTaskBudgetsResponseDto,
  ScheduledTaskBudgetListDto,
  ScheduledTaskBudgetSummaryDto,
  ScheduledTaskRunDto,
  ScheduledTaskDto,
  UpdateScheduledTaskBodyDto,
  UpdatedScheduledTaskDto,
} from '@epam/ai-dial-chat-api-client';
import {
  createScheduledTasksApiClient,
  type ScheduledTaskRunsListRequest,
  type ScheduledTasksListRequest,
} from '@epam/ai-dial-chat-hooks/scheduled-tasks';
import { scheduledTasksApi } from './api-client';

/* The app owns generated-client configuration; chat-hooks owns scheduler API composition. */
export const schedulerClient = createScheduledTasksApiClient(scheduledTasksApi);

export const listScheduledTasks = (
  request: ScheduledTasksListRequest = {},
): Promise<ListScheduledTasksResponseDto> =>
  schedulerClient.listScheduledTasks(request);

export const createScheduledTask = (
  body: CreateScheduledTaskBodyDto,
): Promise<CreatedScheduledTaskDto> =>
  schedulerClient.createScheduledTask(body);

export const getScheduledTask = (
  scheduleId: string,
): Promise<ScheduledTaskDto> => schedulerClient.getScheduledTask(scheduleId);

export const updateScheduledTask = (
  scheduleId: string,
  body: UpdateScheduledTaskBodyDto,
): Promise<UpdatedScheduledTaskDto> =>
  schedulerClient.updateScheduledTask(scheduleId, body);

export const pauseScheduledTask = (
  scheduleId: string,
): Promise<ScheduledTaskDto> => schedulerClient.pauseScheduledTask(scheduleId);

export const resumeScheduledTask = (
  scheduleId: string,
): Promise<ScheduledTaskDto> => schedulerClient.resumeScheduledTask(scheduleId);

export const deleteScheduledTask = (scheduleId: string): Promise<void> =>
  schedulerClient.deleteScheduledTask(scheduleId);

export const startScheduledTask = (
  scheduleId: string,
): Promise<ScheduledTaskRunDto> =>
  scheduledTasksApi.startScheduledTask({ scheduleId });

/** Gets the latest state of one accepted scheduled-task run. */
export const getScheduledTaskRun = (
  scheduleId: string,
  runId: string,
  signal?: AbortSignal,
): Promise<ScheduledTaskRunDto> =>
  scheduledTasksApi.getScheduledTaskRun(
    { scheduleId, runId },
    signal ? { signal } : undefined,
  );

export const listScheduledTaskRuns = (
  request: ScheduledTaskRunsListRequest,
): Promise<ListScheduledTaskRunsResponseDto> =>
  schedulerClient.listScheduledTaskRuns(request);

/**
 * Reads the scheduled-tasks budget summary. Without `includeTaskCount` the
 * BFF makes no DIAL Scheduler call, so the light read works during a
 * Scheduler outage.
 * @param includeTaskCount - also count the live schedules
 * @param signal - aborts the request
 */
export const getScheduledTaskBudgetSummary = (
  includeTaskCount = false,
  signal?: AbortSignal,
): Promise<ScheduledTaskBudgetSummaryDto> =>
  scheduledTasksApi.getScheduledTaskBudgetSummary(
    includeTaskCount ? { includeTaskCount } : {},
    signal ? { signal } : undefined,
  );

/**
 * Lists the budget of every live scheduled task.
 * @param signal - aborts the request
 */
export const listScheduledTaskBudgets = (
  signal?: AbortSignal,
): Promise<ScheduledTaskBudgetListDto> =>
  scheduledTasksApi.listScheduledTaskBudgets(signal ? { signal } : undefined);

/**
 * Saves the scheduled-tasks default and the per-task budget choices.
 * @param body - requested default and task choices; `{}` only repairs Default tasks
 */
export const saveScheduledTaskBudgets = (
  body: SaveScheduledTaskBudgetsRequestDto,
): Promise<SaveScheduledTaskBudgetsResponseDto> =>
  scheduledTasksApi.saveScheduledTaskBudgets({
    saveScheduledTaskBudgetsRequestDto: body,
  });
