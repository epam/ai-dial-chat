import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { findBudgetHeader } from '../common/utils/header-value';
import { redactStackForLog } from '../common/utils/log-safe';
import { withCachedDialRequest } from '../dial/cached-dial-request.helper';
import { DialClientService } from '../dial/dial-client.service';
import { UserBudgetsService } from '../user-budgets/user-budgets.service';
import type { CreateScheduledTaskBodyDto } from './dto/create-scheduled-task.dto';
import type { ListScheduledTaskRunsQueryDto } from './dto/list-scheduled-task-runs-query.dto';
import type { ListScheduledTaskRunsResponseDto } from './dto/list-scheduled-task-runs.dto';
import type { ListScheduledTasksQueryDto } from './dto/list-scheduled-tasks-query.dto';
import type { ListScheduledTasksResponseDto } from './dto/list-scheduled-tasks.dto';
import type {
  SaveScheduledTaskBudgetsRequestDto,
  SaveScheduledTaskBudgetsResponseDto,
  ScheduledTaskBudgetListDto,
} from './dto/scheduled-task-budgets.dto';
import type { ScheduledTaskRunDto } from './dto/scheduled-task-run.dto';
import type { ScheduledTaskDto } from './dto/scheduled-task.dto';
import type { UpdateScheduledTaskBodyDto } from './dto/update-scheduled-task.dto';
import { ScheduledTaskBudgetsService } from './scheduled-task-budgets.service';
import { ScheduledTaskCompletionService } from './scheduled-task-completion.service';
import { ScheduledTaskPreconditionsService } from './scheduled-task-preconditions.service';
import { ScheduledTaskRunsService } from './scheduled-task-runs.service';
import {
  LIST_CACHE_TTL_MS,
  ScheduledTasksListCacheService,
} from './scheduled-tasks-list-cache.service';
import {
  extractScheduleListItems,
  extractScheduleListPagination,
  fromUpstreamRun,
  fromUpstreamSchedule,
  readTaskBudget,
  TaskBudgetStorage,
  toUpstreamSchedulePayload,
  type UpstreamScheduleResponse,
  type UpstreamScheduleRun,
} from './scheduled-tasks.mapper';
import { SchedulerUpstreamClient } from './scheduler-upstream.client';
import { ScheduleAction } from './types/schedule-action.enum';

/** How a create or update request carries the task's budget. */
export interface TaskBudgetRequest {
  /** Whether `features.scheduledTaskBudgetsEnabled` is on for the caller. */
  isBudgetsEnabled: boolean;
  /** The validated `X-DIAL-BUDGET` request header; used only while the flag is off. */
  budgetHeader?: string;
}

/** The request shape that stores the budget in `properties.dial`; the controller always passes its own. */
const BUDGETS_ENABLED_REQUEST: TaskBudgetRequest = { isBudgetsEnabled: true };

/** Body field a `budgetNotHeld` refusal of create or update names. */
const TASK_BUDGET_FIELD = 'properties.dial.budget';

/**
 * Scheduled-tasks operations proxied to DIAL Scheduler. Owns the order of
 * each operation (consent, configuration check, upstream call, list cache
 * invalidation) and delegates transport, caching, completion and run reads
 * to its collaborators.
 */
@Injectable()
export class ScheduledTasksService {
  private readonly logger = new Logger(ScheduledTasksService.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly upstream: SchedulerUpstreamClient,
    private readonly listCache: ScheduledTasksListCacheService,
    private readonly completion: ScheduledTaskCompletionService,
    private readonly runs: ScheduledTaskRunsService,
    private readonly preconditions: ScheduledTaskPreconditionsService,
    private readonly userBudgets: UserBudgetsService,
    private readonly budgets: ScheduledTaskBudgetsService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  async listScheduledTasks(
    userSub: string,
    accessToken: string,
    query: ListScheduledTasksQueryDto = {},
  ): Promise<ListScheduledTasksResponseDto> {
    return withCachedDialRequest({
      cacheManager: this.cacheManager,
      cacheKey: await this.listCache.buildKey(userSub, query),
      ttlMs: LIST_CACHE_TTL_MS,
      context: 'list scheduled tasks',
      logger: this.logger,
      fetch: async () => {
        const result = await this.upstream.request(
          this.upstream.schedulesListUrl(query),
          'GET',
          accessToken,
          'list scheduled tasks',
        );
        const items = extractScheduleListItems(result);
        const pagination = extractScheduleListPagination(result);
        this.logger.debug(
          `list scheduled tasks: resolved ${items.length} item(s) (upstream shape was ${
            Array.isArray(result)
              ? 'array'
              : `object{${Object.keys(result).join(',')}}`
          })`,
        );
        /*
         * Completion enrichment runs inside the cache wrapper, so a cached
         * page pays no runs calls. Checks fire in parallel and only for the
         * page's candidate items (one-time schedules with no next run) —
         * one `runs?limit=1` call per candidate, so a cache miss costs up to
         * `limit` concurrent upstream calls (page size 20 in this app, hard
         * cap 100 via the DTO validation), at most once per 30s cache window
         * per query variant. No concurrency cap by design: the burst is
         * page-bounded, cron schedules never qualify, and a failed check
         * degrades per-item instead of failing the list. When DIAL Scheduler
         * gains an authoritative state field (or a batch runs endpoint),
         * replace this fan-out here in one place.
         */
        const mappedTasks = items.map(fromUpstreamSchedule);
        const completions = await Promise.all(
          mappedTasks.map((task) =>
            this.completion.resolveIsCompleted(task, accessToken),
          ),
        );
        const enrichedItems = mappedTasks.map((task, index) => ({
          ...task,
          isCompleted: completions[index],
        }));
        return { items: enrichedItems, ...pagination };
      },
    });
  }

  async createScheduledTask(
    userSub: string,
    accessToken: string,
    body: CreateScheduledTaskBodyDto,
    bucket = '',
    budgetRequest: TaskBudgetRequest = BUDGETS_ENABLED_REQUEST,
  ): Promise<ScheduledTaskDto> {
    await this.preconditions.assertSchedulerConsent(accessToken);
    await this.preconditions.validateConfiguration(body, accessToken, bucket);
    const { isBudgetsEnabled, budgetHeader } = budgetRequest;
    const budget = isBudgetsEnabled
      ? (body.properties?.dial.budget ?? null)
      : (budgetHeader ?? null);
    if (isBudgetsEnabled) await this.assertBudgetHeld(accessToken, budget);
    const payload = toUpstreamSchedulePayload(
      body,
      this.dialClient.dialApiVersion,
      this.upstream.getSchedulerServiceId(),
      budget,
      undefined,
      isBudgetsEnabled ? TaskBudgetStorage.Dial : TaskBudgetStorage.Header,
    );

    const result = await this.upstream.request(
      this.upstream.schedulesUrl(),
      'POST',
      accessToken,
      'create scheduled task',
      payload,
    );

    await this.listCache.invalidate(userSub);
    return fromUpstreamSchedule(result);
  }

  async getScheduledTask(
    accessToken: string,
    scheduleId: string,
  ): Promise<ScheduledTaskDto> {
    const task = fromUpstreamSchedule(
      await this.getUpstreamSchedule(accessToken, scheduleId),
    );
    return {
      ...task,
      isCompleted: await this.completion.resolveIsCompleted(task, accessToken),
    };
  }

  async listScheduledTaskRuns(
    accessToken: string,
    scheduleId: string,
    query: ListScheduledTaskRunsQueryDto = {},
  ): Promise<ListScheduledTaskRunsResponseDto> {
    return this.runs.listRuns(accessToken, scheduleId, query);
  }

  /** Reads one run through the caller-scoped Scheduler route without caching it. */
  async getScheduledTaskRun(
    accessToken: string,
    scheduleId: string,
    runId: string,
  ): Promise<ScheduledTaskRunDto> {
    return this.runs.getRun(accessToken, scheduleId, runId);
  }

  /** Starts a saved schedule without changing its trigger or cached list entries. */
  async startScheduledTask(
    accessToken: string,
    scheduleId: string,
  ): Promise<ScheduledTaskRunDto> {
    await this.preconditions.assertSchedulerConsent(accessToken);
    const result = await this.upstream.request<UpstreamScheduleRun>(
      this.upstream.scheduleActionUrl(scheduleId, ScheduleAction.Run),
      'POST',
      accessToken,
      `start scheduled task "${scheduleId}"`,
    );
    return fromUpstreamRun(result);
  }

  async updateScheduledTask(
    userSub: string,
    accessToken: string,
    scheduleId: string,
    body: UpdateScheduledTaskBodyDto,
    bucket = '',
    budgetRequest: TaskBudgetRequest = BUDGETS_ENABLED_REQUEST,
  ): Promise<ScheduledTaskDto> {
    const serviceId = this.upstream.getSchedulerServiceId();
    await this.preconditions.assertSchedulerConsent(accessToken);
    const savedUpstream = await this.getUpstreamSchedule(
      accessToken,
      scheduleId,
    );
    const saved = fromUpstreamSchedule(savedUpstream);
    const effectiveBody = {
      ...body,
      skillUrls:
        body.skillUrls === undefined ? saved.skillUrls : body.skillUrls,
    };
    await this.preconditions.validateConfiguration(
      effectiveBody,
      accessToken,
      bucket,
    );
    const { isBudgetsEnabled } = budgetRequest;
    const budget = this.resolveUpdateBudget(body, savedUpstream, budgetRequest);
    if (isBudgetsEnabled) {
      await this.assertBudgetHeld(
        accessToken,
        body.properties?.dial.budget ?? null,
      );
    }
    const wasPaused = await this.completion.resolveIsPaused(saved, accessToken);
    const payload = toUpstreamSchedulePayload(
      effectiveBody,
      this.dialClient.dialApiVersion,
      serviceId,
      budget,
      savedUpstream.metadata,
      isBudgetsEnabled ? TaskBudgetStorage.Dial : TaskBudgetStorage.Header,
      savedUpstream.properties,
    );

    const { schedule, repauseFailed } = await this.upstream.putSchedule(
      accessToken,
      scheduleId,
      payload,
      wasPaused,
    );

    await this.listCache.invalidate(userSub);
    const updated = fromUpstreamSchedule(schedule);
    if (!wasPaused) return updated;
    return repauseFailed
      ? { ...updated, repauseFailed: true }
      : { ...updated, isActive: false, nextRunTime: undefined };
  }

  /**
   * Picks the budget an update writes. With the flag on, a body without `properties` keeps the budget the
   * task holds (no DIAL Core read, so a Core outage does not block an edit). With it off, the request
   * header wins and an update without it keeps the stored header, because the client sends none while
   * its budget list is not loaded.
   * @param body - the update body
   * @param saved - the schedule loaded before the update
   * @param budgetRequest - the flag state and the validated header
   */
  private resolveUpdateBudget(
    body: UpdateScheduledTaskBodyDto,
    saved: UpstreamScheduleResponse,
    { isBudgetsEnabled, budgetHeader }: TaskBudgetRequest,
  ): string | null {
    if (!isBudgetsEnabled) {
      return (
        budgetHeader ??
        findBudgetHeader(saved.properties?.extra_headers) ??
        null
      );
    }
    return body.properties === undefined
      ? readTaskBudget(saved)
      : body.properties.dial.budget;
  }

  /**
   * Refuses an explicit budget the caller does not hold; `null` reads nothing.
   * @param accessToken - the caller's DIAL Core token
   * @param budget - explicit budget a body names, or `null` for Default
   */
  private assertBudgetHeld(
    accessToken: string,
    budget: string | null,
  ): Promise<void> {
    return this.userBudgets.assertBudgetsHeld(
      accessToken,
      budget === null ? [] : [budget],
      TASK_BUDGET_FIELD,
    );
  }

  /**
   * Reads one schedule from the Scheduler as it stores it, without mapping.
   * @param accessToken - the caller's DIAL Core token
   * @param scheduleId - id of the schedule to read
   */
  private async getUpstreamSchedule(
    accessToken: string,
    scheduleId: string,
  ): Promise<UpstreamScheduleResponse> {
    return this.upstream.request(
      this.upstream.schedulesUrl(scheduleId),
      'GET',
      accessToken,
      `get scheduled task "${scheduleId}"`,
    );
  }

  /*
   * The upstream pause/resume action's own response body is not confirmed to
   * contain the updated schedule (see `openspec/changes/archive/2026-08-11-add-scheduled-task-active-toggle/design.md` "Decision 2" for
   * add-scheduled-task-active-toggle) — a follow-up GET is used instead of
   * trusting the action response's shape. If that follow-up GET fails after
   * the action itself already succeeded, per `openspec/changes/archive/2026-08-11-add-scheduled-task-active-toggle/design.md` "Decision 5" the
   * mutation is NOT rolled back: the caller gets isActive reflecting the
   * action just taken, with the rest of the last-known fields, rather than
   * an error that would incorrectly suggest the action didn't happen.
   */
  private async performScheduleAction(
    userSub: string,
    accessToken: string,
    scheduleId: string,
    action: ScheduleAction,
  ): Promise<ScheduledTaskDto> {
    await this.upstream.request(
      this.upstream.scheduleActionUrl(scheduleId, action),
      'POST',
      accessToken,
      `${action} scheduled task "${scheduleId}"`,
    );

    const requestedIsActive = action === ScheduleAction.Resume;
    let refreshed: ScheduledTaskDto;
    try {
      refreshed = await this.getScheduledTask(accessToken, scheduleId);
    } catch (err) {
      this.logger.warn(
        `Failed to refresh scheduled task "${scheduleId}" after ${action}; ` +
          'returning the requested isActive without a recalculated nextRunTime.',
        redactStackForLog(err),
      );
      refreshed = { id: scheduleId } as ScheduledTaskDto;
    }

    await this.listCache.invalidate(userSub);
    return { ...refreshed, isActive: requestedIsActive };
  }

  async pauseScheduledTask(
    userSub: string,
    accessToken: string,
    scheduleId: string,
  ): Promise<ScheduledTaskDto> {
    return this.performScheduleAction(
      userSub,
      accessToken,
      scheduleId,
      ScheduleAction.Pause,
    );
  }

  async resumeScheduledTask(
    userSub: string,
    accessToken: string,
    scheduleId: string,
  ): Promise<ScheduledTaskDto> {
    await this.preconditions.assertSchedulerConsent(accessToken);
    return this.performScheduleAction(
      userSub,
      accessToken,
      scheduleId,
      ScheduleAction.Resume,
    );
  }

  async deleteScheduledTask(
    userSub: string,
    accessToken: string,
    scheduleId: string,
  ): Promise<void> {
    await this.upstream.request(
      this.upstream.schedulesUrl(scheduleId),
      'DELETE',
      accessToken,
      `delete scheduled task "${scheduleId}"`,
      undefined,
      false,
    );

    await this.listCache.invalidate(userSub);
  }

  async listScheduledTaskBudgets(
    accessToken: string,
  ): Promise<ScheduledTaskBudgetListDto> {
    return this.budgets.listTaskBudgets(accessToken);
  }

  async saveScheduledTaskBudgets(
    userSub: string,
    accessToken: string,
    body: SaveScheduledTaskBudgetsRequestDto,
  ): Promise<SaveScheduledTaskBudgetsResponseDto> {
    const { response, hasWritten } = await this.budgets.saveBudgets(
      accessToken,
      body,
    );
    if (hasWritten) await this.listCache.invalidate(userSub);
    return response;
  }
}
