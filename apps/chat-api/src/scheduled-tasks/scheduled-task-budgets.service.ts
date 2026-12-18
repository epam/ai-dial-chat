import { HttpException, Injectable, Logger } from '@nestjs/common';
import { buildBudgetHeaders } from '../common/utils/header-value';
import { redactStackForLog } from '../common/utils/log-safe';
import { mapWithConcurrency } from '../common/utils/map-with-concurrency';
import { UserConfigService } from '../user-config/user-config.service';
import { ScheduledTasksSortKey } from './dto/list-scheduled-tasks-query.dto';
import {
  ScheduledTaskBudgetFailureCode,
  type SaveScheduledTaskBudgetsRequestDto,
  type SaveScheduledTaskBudgetsResponseDto,
  type ScheduledTaskBudgetFailureDto,
  type ScheduledTaskBudgetListDto,
  type ScheduledTaskBudgetSummaryDto,
} from './dto/scheduled-task-budgets.dto';
import type { ScheduledTaskDto } from './dto/scheduled-task.dto';
import {
  buildBudgetMetadata,
  readStoredTaskBudget,
  type TaskBudget,
} from './scheduled-task-budget-mark';
import { ScheduledTaskBudgetResolverService } from './scheduled-task-budget-resolver.service';
import {
  isExpiredRecurring,
  ScheduledTaskCompletionService,
} from './scheduled-task-completion.service';
import { ScheduledTaskPreconditionsService } from './scheduled-task-preconditions.service';
import {
  extractScheduleListItems,
  fromUpstreamSchedule,
  type UpstreamScheduleResponse,
} from './scheduled-tasks.mapper';
import { SchedulerUpstreamClient } from './scheduler-upstream.client';

const LIST_PAGE_SIZE = 100;
const SCHEDULER_CONCURRENCY = 4;

/** A live schedule as the Scheduler stores it, with its derived DTO. */
interface LiveSchedule {
  upstream: UpstreamScheduleResponse;
  task: ScheduledTaskDto;
}

/** One schedule a save has to write, and what it is written with. */
interface RewritePlanItem {
  id: string;
  target: TaskBudget;
  wasFollower: boolean;
}

interface RewriteOutcome {
  id: string;
  wasFollower: boolean;
  isWritten: boolean;
  failure?: ScheduledTaskBudgetFailureCode;
}

/** The result of a save and whether any schedule was written. */
export interface SaveBudgetsResult {
  response: SaveScheduledTaskBudgetsResponseDto;
  hasWritten: boolean;
}

const SIGN_IN_FAILURES: ScheduledTaskBudgetFailureCode[] = [
  ScheduledTaskBudgetFailureCode.SignInRequired,
  ScheduledTaskBudgetFailureCode.SignInStateUnknown,
];

/**
 * Maps a Scheduler error to the failure code a budget save reports.
 * @param error - what the upstream call threw
 */
const toFailureCode = (error: unknown): ScheduledTaskBudgetFailureCode => {
  const status = error instanceof HttpException ? error.getStatus() : 0;
  if (status === 403) return ScheduledTaskBudgetFailureCode.SignInRequired;
  if (status === 502) return ScheduledTaskBudgetFailureCode.SignInStateUnknown;
  if (status === 404 || status === 409) {
    return ScheduledTaskBudgetFailureCode.NotFound;
  }
  return ScheduledTaskBudgetFailureCode.UpstreamError;
};

/**
 * Reads and rewrites the budgets of a user's schedules: the budget summary,
 * the per-task list and the bulk save. Works on the live schedules only
 * (not deleted, not finished).
 */
@Injectable()
export class ScheduledTaskBudgetsService {
  private readonly logger = new Logger(ScheduledTaskBudgetsService.name);

  constructor(
    private readonly upstream: SchedulerUpstreamClient,
    private readonly completion: ScheduledTaskCompletionService,
    private readonly resolver: ScheduledTaskBudgetResolverService,
    private readonly preconditions: ScheduledTaskPreconditionsService,
    private readonly userConfig: UserConfigService,
  ) {}

  /**
   * Answers the Scheduled tasks budget summary.
   * @param accessToken - the caller's DIAL Core token
   * @param bucket - the caller's bucket
   * @param includeTaskCount - also count the live schedules (reads DIAL Scheduler)
   */
  async getSummary(
    accessToken: string,
    bucket: string,
    includeTaskCount: boolean,
  ): Promise<ScheduledTaskBudgetSummaryDto> {
    const [held, config] = await Promise.all([
      this.resolver.getHeldBudgets(accessToken),
      this.userConfig.readConfig(accessToken, bucket),
    ]);
    const { scheduledTasksDefault, scheduledTasksSyncPending } = config.budgets;
    const summary: ScheduledTaskBudgetSummaryDto = {
      defaultBudget: scheduledTasksDefault,
      effectiveDefaultBudget:
        this.resolver.resolveEffectiveDefault(held, scheduledTasksDefault) ??
        null,
      syncPending: scheduledTasksSyncPending,
    };
    if (includeTaskCount) {
      summary.taskCount = (await this.listLiveListItems(accessToken)).length;
    }
    return summary;
  }

  /**
   * Answers the per-task budget list; any failing schedule read fails the call.
   * @param accessToken - the caller's DIAL Core token
   * @param bucket - the caller's bucket
   */
  async listTaskBudgets(
    accessToken: string,
    bucket: string,
  ): Promise<ScheduledTaskBudgetListDto> {
    const [held, storedDefault] = await Promise.all([
      this.resolver.getHeldBudgets(accessToken),
      this.resolver.readStoredDefault(accessToken, bucket),
    ]);
    const live = await this.loadLiveSchedules(accessToken);
    return {
      effectiveDefaultBudget:
        this.resolver.resolveEffectiveDefault(held, storedDefault) ?? null,
      tasks: live.map(({ upstream, task }) => {
        const stored = readStoredTaskBudget(upstream);
        return {
          id: task.id,
          displayName: task.displayName,
          budget: stored.budget ?? null,
          budgetFollowsDefault: stored.followsDefault,
        };
      }),
    };
  }

  /**
   * Saves the scheduled-tasks default and rewrites the schedules it affects.
   * @param accessToken - the caller's DIAL Core token
   * @param bucket - the caller's bucket
   * @param body - requested default and per-task choices
   */
  async saveBudgets(
    accessToken: string,
    bucket: string,
    body: SaveScheduledTaskBudgetsRequestDto,
  ): Promise<SaveBudgetsResult> {
    const choices = new Map(
      (body.tasks ?? []).map((choice) => [choice.id, choice.budget]),
    );
    const isEmptyBody = body.defaultBudget === undefined && choices.size === 0;

    if (!isEmptyBody) {
      await this.preconditions.assertSchedulerConsent(accessToken);
    } else if (
      await this.preconditions.isSchedulerConsentMissing(accessToken)
    ) {
      const budgets = await this.userConfig.updateBudgets(
        { scheduledTasksSyncPending: true },
        accessToken,
        bucket,
      );
      return {
        hasWritten: false,
        response: {
          defaultBudget: budgets.scheduledTasksDefault,
          syncPending: true,
          updated: [],
          failed: [],
        },
      };
    }

    const held = await this.resolver.getHeldBudgets(accessToken);
    if (body.defaultBudget != null) {
      this.resolver.assertHeld(held, body.defaultBudget);
    }
    choices.forEach((budget) => {
      if (budget != null) this.resolver.assertHeld(held, budget);
    });

    const stored =
      body.defaultBudget === undefined
        ? (await this.userConfig.readConfig(accessToken, bucket)).budgets
        : await this.userConfig.updateBudgets(
            { scheduledTasksDefault: body.defaultBudget },
            accessToken,
            bucket,
          );
    const effectiveDefault = this.resolver.resolveEffectiveDefault(
      held,
      stored.scheduledTasksDefault,
    );

    const planning = await this.planRewrites(
      accessToken,
      choices,
      effectiveDefault,
    );
    const outcomes = await mapWithConcurrency(
      planning.plan,
      SCHEDULER_CONCURRENCY,
      (item) => this.rewriteSchedule(accessToken, item),
    );
    const allOutcomes = [...planning.failed, ...outcomes];

    const failed = allOutcomes.flatMap<ScheduledTaskBudgetFailureDto>(
      ({ id, failure }) => (failure ? [{ id, code: failure }] : []),
    );
    const hasFollowerSignInFailure = allOutcomes.some(
      ({ wasFollower, failure }) =>
        wasFollower && failure != null && SIGN_IN_FAILURES.includes(failure),
    );
    let syncPending = stored.scheduledTasksSyncPending;
    if (hasFollowerSignInFailure) syncPending = true;
    else if (failed.length === 0) syncPending = false;
    if (syncPending !== stored.scheduledTasksSyncPending) {
      syncPending = await this.storeSyncPending(
        accessToken,
        bucket,
        syncPending,
        stored.scheduledTasksSyncPending,
      );
    }

    return {
      hasWritten: allOutcomes.some(({ isWritten }) => isWritten),
      response: {
        defaultBudget: stored.scheduledTasksDefault,
        syncPending,
        updated: allOutcomes
          .filter(({ isWritten, failure }) => isWritten && failure == null)
          .map(({ id }) => id),
        failed,
      },
    };
  }

  /**
   * Lists every page of the caller's schedules and drops the deleted and the
   * finished one-time ones. Pages by offset: the upstream `next` link is built
   * from the Scheduler's own base path, so it is not followed.
   * @param accessToken - the caller's DIAL Core token
   */
  private async listLiveListItems(
    accessToken: string,
  ): Promise<ScheduledTaskDto[]> {
    const tasks: ScheduledTaskDto[] = [];
    for (let offset = 0; ; offset += LIST_PAGE_SIZE) {
      const page = await this.upstream.request(
        this.upstream.schedulesListUrl({
          limit: LIST_PAGE_SIZE,
          offset,
          sort: ScheduledTasksSortKey.Newest,
        }),
        'GET',
        accessToken,
        'list scheduled task budgets',
      );
      const items = extractScheduleListItems(page);
      tasks.push(...items.map(fromUpstreamSchedule));
      if (items.length < LIST_PAGE_SIZE) break;
    }
    const candidates = tasks.filter((task) => !task.isDeleted);
    const isFinished = await mapWithConcurrency(
      candidates,
      SCHEDULER_CONCURRENCY,
      async (task) =>
        (await this.completion.resolveIsCompleted(task, accessToken)) === true,
    );
    return candidates.filter((_task, index) => !isFinished[index]);
  }

  /**
   * Loads the live schedules with their stored properties and metadata, which
   * list items do not carry. A recurring schedule whose window has closed only
   * shows that in its full form, so it is dropped here.
   * @param accessToken - the caller's DIAL Core token
   */
  private async loadLiveSchedules(
    accessToken: string,
  ): Promise<LiveSchedule[]> {
    const items = await this.listLiveListItems(accessToken);
    const loaded = await mapWithConcurrency(
      items,
      SCHEDULER_CONCURRENCY,
      async (item): Promise<LiveSchedule> => {
        const upstream = await this.getSchedule(accessToken, item.id);
        return { upstream, task: fromUpstreamSchedule(upstream) };
      },
    );
    return loaded.filter(({ task }) => !isExpiredRecurring(task));
  }

  private getSchedule(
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

  /**
   * Works out which live schedules a save writes: every schedule the body
   * names, and every other Default follower whose header differs from the
   * effective default. A schedule that cannot be read, and a named schedule
   * that is not live, are reported as failed instead of failing the save.
   */
  private async planRewrites(
    accessToken: string,
    choices: Map<string, string | null>,
    effectiveDefault: string | undefined,
  ): Promise<{ plan: RewritePlanItem[]; failed: RewriteOutcome[] }> {
    const items = await this.listLiveListItems(accessToken);
    const read = await mapWithConcurrency(
      items,
      SCHEDULER_CONCURRENCY,
      async (item): Promise<LiveSchedule | RewriteOutcome> => {
        try {
          const upstream = await this.getSchedule(accessToken, item.id);
          return { upstream, task: fromUpstreamSchedule(upstream) };
        } catch (error) {
          this.logger.warn(
            `Could not read scheduled task "${item.id}" to plan a budget save`,
            redactStackForLog(error),
          );
          return {
            id: item.id,
            wasFollower: true,
            isWritten: false,
            failure: toFailureCode(error),
          };
        }
      },
    );

    const plan: RewritePlanItem[] = [];
    const failed: RewriteOutcome[] = [];
    const liveIds = new Set(items.map(({ id }) => id));
    read.forEach((entry) => {
      if (!('task' in entry)) {
        failed.push(entry);
        return;
      }
      if (isExpiredRecurring(entry.task)) {
        liveIds.delete(entry.task.id);
        return;
      }
      const stored = readStoredTaskBudget(entry.upstream);
      const choice = choices.get(entry.task.id);
      if (choice !== undefined) {
        plan.push({
          id: entry.task.id,
          target:
            choice === null
              ? { budget: effectiveDefault, followsDefault: true }
              : { budget: choice, followsDefault: false },
          wasFollower: stored.followsDefault,
        });
      } else if (stored.followsDefault && stored.budget !== effectiveDefault) {
        plan.push({
          id: entry.task.id,
          target: { budget: effectiveDefault, followsDefault: true },
          wasFollower: true,
        });
      }
    });
    choices.forEach((_budget, id) => {
      if (!liveIds.has(id)) {
        failed.push({
          id,
          wasFollower: false,
          isWritten: false,
          failure: ScheduledTaskBudgetFailureCode.NotFound,
        });
      }
    });
    return { plan, failed };
  }

  /**
   * Reloads one schedule, writes it back with only the budget header and
   * mark changed and the legacy `properties.url` removed, and pauses it
   * again if it was paused.
   */
  private async rewriteSchedule(
    accessToken: string,
    item: RewritePlanItem,
  ): Promise<RewriteOutcome> {
    const base = { id: item.id, wasFollower: item.wasFollower };
    try {
      const stored = await this.getSchedule(accessToken, item.id);
      const wasPaused = await this.completion.resolveIsPaused(
        fromUpstreamSchedule(stored),
        accessToken,
      );
      const { repauseFailed } = await this.upstream.putSchedule(
        accessToken,
        item.id,
        this.buildRewriteBody(stored, item.target),
        wasPaused,
      );
      return {
        ...base,
        isWritten: true,
        failure: repauseFailed
          ? ScheduledTaskBudgetFailureCode.RepauseFailed
          : undefined,
      };
    } catch (error) {
      this.logger.warn(
        `Could not rewrite the budget of scheduled task "${item.id}"`,
        redactStackForLog(error),
      );
      return { ...base, isWritten: false, failure: toFailureCode(error) };
    }
  }

  /**
   * Rebuilds the Scheduler write body from the stored schedule, field by
   * field, so fields the chat does not model survive the `PUT`.
   */
  private buildRewriteBody(
    stored: UpstreamScheduleResponse,
    target: TaskBudget,
  ): Record<string, unknown> {
    const { url: _legacyUrl, ...properties } = (stored.properties ??
      {}) as Record<string, unknown>;
    const otherHeaders = Object.fromEntries(
      Object.entries(stored.properties?.extra_headers ?? {}).filter(
        ([name]) => name.toLowerCase() !== 'x-dial-budget',
      ),
    );
    return {
      display_name: stored.display_name,
      service_id: stored.service_id ?? this.upstream.getSchedulerServiceId(),
      ...(stored.description ? { description: stored.description } : {}),
      trigger: stored.trigger,
      timezone: stored.timezone,
      properties: {
        ...properties,
        extra_headers: {
          ...otherHeaders,
          ...buildBudgetHeaders(target.budget),
        },
      },
      metadata: buildBudgetMetadata(stored.metadata, target.followsDefault),
    };
  }

  /**
   * Stores the pending-repair flag. A failed write is logged and the old
   * value is reported, because the schedules were already written.
   */
  private async storeSyncPending(
    accessToken: string,
    bucket: string,
    next: boolean,
    previous: boolean,
  ): Promise<boolean> {
    try {
      await this.userConfig.updateBudgets(
        { scheduledTasksSyncPending: next },
        accessToken,
        bucket,
      );
      return next;
    } catch (error) {
      this.logger.warn(
        'Could not store the scheduled-tasks sync-pending flag',
        redactStackForLog(error),
      );
      return previous;
    }
  }
}
