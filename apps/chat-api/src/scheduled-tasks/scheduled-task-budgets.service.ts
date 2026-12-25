import { HttpException, Injectable, Logger } from '@nestjs/common';
import { redactStackForLog } from '../common/utils/log-safe';
import { mapWithConcurrency } from '../common/utils/map-with-concurrency';
import { UserBudgetsService } from '../user-budgets/user-budgets.service';
import { ScheduledTasksSortKey } from './dto/list-scheduled-tasks-query.dto';
import {
  ScheduledTaskBudgetFailureCode,
  type SaveScheduledTaskBudgetsRequestDto,
  type SaveScheduledTaskBudgetsResponseDto,
  type ScheduledTaskBudgetChoiceDto,
  type ScheduledTaskBudgetFailureDto,
  type ScheduledTaskBudgetListDto,
} from './dto/scheduled-task-budgets.dto';
import type { ScheduledTaskDto } from './dto/scheduled-task.dto';
import {
  isExpiredRecurring,
  ScheduledTaskCompletionService,
} from './scheduled-task-completion.service';
import { ScheduledTaskPreconditionsService } from './scheduled-task-preconditions.service';
import {
  buildBudgetProperties,
  extractScheduleListItems,
  extractScheduleListPagination,
  fromUpstreamSchedule,
  readTaskBudget,
  type UpstreamScheduleResponse,
} from './scheduled-tasks.mapper';
import { SchedulerUpstreamClient } from './scheduler-upstream.client';

const LIST_PAGE_SIZE = 100;
/** Upper bound on list pages read in one call, so a Scheduler that never ends a list cannot loop forever. */
const MAX_LIST_PAGES = 50;
const SCHEDULER_CONCURRENCY = 4;

/** A live schedule as the Scheduler stores it, with its derived DTO. */
interface LiveSchedule {
  upstream: UpstreamScheduleResponse;
  task: ScheduledTaskDto;
}

/** What happened to one schedule a save named. */
interface RewriteOutcome {
  id: string;
  isWritten: boolean;
  repauseFailed?: boolean;
  failure?: ScheduledTaskBudgetFailureCode;
}

/** The result of a save and whether any schedule was written. */
export interface SaveBudgetsResult {
  response: SaveScheduledTaskBudgetsResponseDto;
  hasWritten: boolean;
}

const idOf = ({ id }: { id: string }): string => id;

const isNotFound = (error: unknown): boolean =>
  error instanceof HttpException && error.getStatus() === 404;

/**
 * Maps a Scheduler error to the failure code a budget save reports.
 * @param error - what the upstream call threw
 */
const toFailureCode = (error: unknown): ScheduledTaskBudgetFailureCode =>
  error instanceof HttpException && error.getStatus() === 403
    ? ScheduledTaskBudgetFailureCode.SignInRequired
    : ScheduledTaskBudgetFailureCode.UpstreamError;

/**
 * Reads and rewrites the budgets of a user's schedules: the per-task list and
 * the save of the tasks the caller named. Works on live schedules only (not
 * deleted, not finished).
 */
@Injectable()
export class ScheduledTaskBudgetsService {
  private readonly logger = new Logger(ScheduledTaskBudgetsService.name);

  constructor(
    private readonly upstream: SchedulerUpstreamClient,
    private readonly completion: ScheduledTaskCompletionService,
    private readonly preconditions: ScheduledTaskPreconditionsService,
    private readonly userBudgets: UserBudgetsService,
  ) {}

  /**
   * Answers the per-task budget list. A schedule whose full read answers 404 was deleted while the list was
   * read and is dropped; any other failing read fails the call, so there is no partial list. The list is read
   * until a bare array, `next: null`, a reached `count` or a short page, or after 50 pages (logged, and the
   * list is then truncated); a schedule listed twice counts once.
   * @param accessToken - the caller's DIAL Core token
   */
  async listTaskBudgets(
    accessToken: string,
  ): Promise<ScheduledTaskBudgetListDto> {
    const live = await this.loadLiveSchedules(accessToken);
    return {
      tasks: live.map(({ upstream, task }) => ({
        id: task.id,
        displayName: task.displayName,
        budget: readTaskBudget(upstream),
      })),
    };
  }

  /**
   * Writes the budget of every task the body names, leaving all other
   * schedules alone. A schedule that cannot be written is reported in
   * `failed` instead of failing the save.
   * @param accessToken - the caller's DIAL Core token
   * @param body - tasks and the budget each one is written with
   */
  async saveBudgets(
    accessToken: string,
    body: SaveScheduledTaskBudgetsRequestDto,
  ): Promise<SaveBudgetsResult> {
    await this.preconditions.assertSchedulerConsent(accessToken);
    const explicit = new Set(
      body.tasks.flatMap(({ budget }) => (budget === null ? [] : [budget])),
    );
    await this.userBudgets.assertBudgetsHeld(accessToken, [...explicit]);

    const outcomes = await mapWithConcurrency(
      body.tasks,
      SCHEDULER_CONCURRENCY,
      (choice) => this.rewriteSchedule(accessToken, choice),
    );

    return {
      hasWritten: outcomes.some(({ isWritten }) => isWritten),
      response: {
        updated: outcomes.filter(({ isWritten }) => isWritten).map(idOf),
        repauseFailed: outcomes
          .filter(({ repauseFailed }) => repauseFailed)
          .map(idOf),
        failed: outcomes.flatMap<ScheduledTaskBudgetFailureDto>(
          ({ id, failure }) => (failure ? [{ id, code: failure }] : []),
        ),
      },
    };
  }

  /**
   * Lists the caller's schedules page by page and drops the deleted and the
   * finished one-time ones. Pages by offset: the upstream `next` link is built
   * from the Scheduler's own base path, so it is not followed. Reading stops
   * after a bare array (no paging), when the response ends the list (`next` is
   * `null`, or `offset + items >= count`), on a short page, or after
   * `MAX_LIST_PAGES` pages, which is logged. A schedule listed twice counts once.
   * @param accessToken - the caller's DIAL Core token
   */
  private async listLiveListItems(
    accessToken: string,
  ): Promise<ScheduledTaskDto[]> {
    const tasks = new Map<string, ScheduledTaskDto>();
    let isListEnded = false;
    for (let page = 0; page < MAX_LIST_PAGES && !isListEnded; page += 1) {
      const offset = page * LIST_PAGE_SIZE;
      const response = await this.upstream.request(
        this.upstream.schedulesListUrl({
          limit: LIST_PAGE_SIZE,
          offset,
          sort: ScheduledTasksSortKey.Newest,
        }),
        'GET',
        accessToken,
        'list scheduled task budgets',
      );
      const items = extractScheduleListItems(response);
      for (const item of items) {
        if (!tasks.has(item.id)) tasks.set(item.id, fromUpstreamSchedule(item));
      }
      const { count, next } = extractScheduleListPagination(response);
      isListEnded =
        Array.isArray(response) ||
        items.length < LIST_PAGE_SIZE ||
        next === null ||
        (count != null && offset + items.length >= count);
    }
    if (!isListEnded) {
      this.logger.warn(
        `Stopped listing scheduled tasks after ${MAX_LIST_PAGES} pages; later schedules are not included`,
      );
    }
    const candidates = [...tasks.values()].filter((task) => !task.isDeleted);
    const isFinished = await mapWithConcurrency(
      candidates,
      SCHEDULER_CONCURRENCY,
      async (task) =>
        (await this.completion.resolveIsCompleted(task, accessToken)) === true,
    );
    return candidates.filter((_task, index) => !isFinished[index]);
  }

  /**
   * Loads the live schedules with their stored properties, which list items do
   * not carry. A recurring schedule whose window has closed only shows that in
   * its full form, so it is dropped here, and so is one the Scheduler no longer
   * has (answers 404), which was deleted while the list was being read.
   * @param accessToken - the caller's DIAL Core token
   */
  private async loadLiveSchedules(
    accessToken: string,
  ): Promise<LiveSchedule[]> {
    const items = await this.listLiveListItems(accessToken);
    const loaded = await mapWithConcurrency(
      items,
      SCHEDULER_CONCURRENCY,
      async (item): Promise<LiveSchedule | undefined> => {
        try {
          const upstream = await this.getSchedule(accessToken, item.id);
          return { upstream, task: fromUpstreamSchedule(upstream) };
        } catch (error) {
          if (isNotFound(error)) return undefined;
          throw error;
        }
      },
    );
    return loaded.filter(
      (live): live is LiveSchedule =>
        live != null && !isExpiredRecurring(live.task),
    );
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
   * Reloads one schedule and, when it is live, writes it back with only the
   * budget fields changed and the legacy `properties.url` removed, then pauses
   * it again if it was paused. A deleted or finished schedule is not written.
   * @param accessToken - the caller's DIAL Core token
   * @param choice - the schedule and the budget it is written with
   */
  private async rewriteSchedule(
    accessToken: string,
    choice: ScheduledTaskBudgetChoiceDto,
  ): Promise<RewriteOutcome> {
    const { id, budget } = choice;
    try {
      const stored = await this.getSchedule(accessToken, id);
      const task = fromUpstreamSchedule(stored);
      if (
        task.isDeleted ||
        (await this.completion.resolveIsCompleted(task, accessToken)) === true
      ) {
        return {
          id,
          isWritten: false,
          failure: ScheduledTaskBudgetFailureCode.UpstreamError,
        };
      }
      const wasPaused = await this.completion.resolveIsPaused(
        task,
        accessToken,
      );
      const { repauseFailed } = await this.upstream.putSchedule(
        accessToken,
        id,
        this.buildRewriteBody(stored, budget),
        wasPaused,
      );
      return { id, isWritten: true, repauseFailed };
    } catch (error) {
      this.logger.warn(
        `Could not rewrite the budget of scheduled task "${id}"`,
        redactStackForLog(error),
      );
      return { id, isWritten: false, failure: toFailureCode(error) };
    }
  }

  /**
   * Rebuilds the Scheduler write body from the stored schedule, field by
   * field, so fields the chat does not model survive the `PUT`.
   * @param stored - the schedule as the Scheduler returned it
   * @param budget - explicit budget id, or `null` to follow the Scheduled tasks default
   */
  private buildRewriteBody(
    stored: UpstreamScheduleResponse,
    budget: string | null,
  ): Record<string, unknown> {
    const { url: _legacyUrl, ...properties } = (stored.properties ??
      {}) as Record<string, unknown>;
    return {
      display_name: stored.display_name,
      service_id: stored.service_id ?? this.upstream.getSchedulerServiceId(),
      ...(stored.description ? { description: stored.description } : {}),
      trigger: stored.trigger,
      timezone: stored.timezone,
      properties: {
        ...properties,
        ...buildBudgetProperties(
          budget,
          properties.dial,
          stored.properties?.extra_headers,
        ),
      },
      ...(stored.metadata != null ? { metadata: stored.metadata } : {}),
    };
  }
}
