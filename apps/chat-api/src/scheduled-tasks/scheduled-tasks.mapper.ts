import { BadRequestException } from '@nestjs/common';
import { BUDGET_HEADER } from '../common/utils/budget-header';
import {
  encodeDialResourcePath,
  encodePlainDialResourcePath,
} from '../common/utils/encode-dial-path';
import {
  buildBudgetHeaders,
  findBudgetHeader,
} from '../common/utils/header-value';
import type { CreateScheduledTaskBodyDto } from './dto/create-scheduled-task.dto';
import type {
  ScheduleCronDto,
  ScheduleTriggerDto,
} from './dto/schedule-trigger.dto';
import {
  areBoundariesComparable,
  toWindowOrderMs,
} from './dto/schedule-window';
import {
  type ScheduledTaskRunDto,
  ScheduledTaskRunStatus,
} from './dto/scheduled-task-run.dto';
import type { ScheduledTaskDto } from './dto/scheduled-task.dto';
import { ScheduleTriggerType } from './dto/scheduled-task.dto';

export const DEFAULT_SCHEDULE_TIMEZONE = 'UTC';

interface UpstreamScheduleTrigger {
  date?: string;
  cron?: {
    fields: Record<string, string>;
    start_date?: string;
    end_date?: string;
  };
}

/** DIAL-specific run settings the Scheduler keeps under `properties.dial`. */
interface UpstreamDialProperties {
  budget: string | null;
  create_conversation: true;
  [key: string]: unknown;
}

interface UpstreamSchedulePayload {
  display_name: string;
  service_id: string;
  trigger: UpstreamScheduleTrigger;
  timezone: string;
  /*
   * Not confirmed against a live DIAL Scheduler response or its
   * openapi.json — assumed to mirror display_name/service_id as a
   * top-level field per `openspec/changes/archive/2026-07-23-add-scheduled-tasks-api/design.md`. Verify before relying on this in
   * production and update this comment once confirmed.
   */
  description?: string;
  metadata?: Record<string, unknown>;
  properties: {
    target_type: 'chat_completion';
    api_version: string;
    create_conversation: true;
    dial?: UpstreamDialProperties;
    extra_headers: Record<string, string>;
    retry: null;
    timeout: null;
    payload: {
      stream: true;
      messages: {
        role: 'user';
        content: string;
        custom_content?: { skills: { url: string }[] };
      }[];
      model: string;
    };
  };
}

export interface UpstreamScheduleResponse {
  id: string;
  display_name: string;
  trigger: UpstreamScheduleTrigger;
  timezone?: string;
  next_run_time?: string;
  created_at?: string;
  updated_at?: string;
  /*
   * List items only carry `trigger_type` (no nested `trigger`); GET responses
   * carry the nested `trigger` with no `trigger_type`, and create/update
   * responses carry both — so `triggerType` is derived from whichever source
   * is present (see `deriveTriggerType`).
   */
  trigger_type?: string;
  service_id?: string;
  created_by?: string;
  description?: string;
  /*
   * List items expose the model as a top-level field (no nested
   * `properties`); GET/create/update responses carry it under
   * `properties.payload.model` — see `fromUpstreamSchedule`.
   */
  model?: string;
  is_deleted?: boolean;
  /** Free-form schedule data; the Scheduler replaces it on every `PUT`. */
  metadata?: Record<string, unknown> | null;
  properties?: {
    /** DIAL settings of a run; absent on schedules stored before it existed. */
    dial?: { budget?: string | null; [key: string]: unknown } | null;
    /** Headers the Scheduler adds to each run; carries `X-DIAL-BUDGET` for an explicit budget. */
    extra_headers?: Record<string, string>;
    payload?: {
      model?: string;
      messages?: {
        role: string;
        content: string;
        custom_content?: { skills?: { url: string }[] };
      }[];
    };
  };
  [key: string]: unknown;
}

/*
 * DIAL Scheduler only allows exactly one trigger variant per schedule, and the
 * start_date/end_date activity window only applies to a cron trigger — both
 * invariants can't be expressed declaratively with class-validator across two
 * optional sibling fields, so they're enforced here and covered by mapper
 * unit tests instead.
 */
const assertExactlyOneTriggerVariant = (trigger: ScheduleTriggerDto): void => {
  const hasDate = trigger.date != null;
  const hasCron = trigger.cron != null;
  if (hasDate === hasCron) {
    throw new BadRequestException(
      'trigger must specify exactly one of "date" or "cron"',
    );
  }
};

const assertValidCronWindow = (cron: ScheduleCronDto | undefined): void => {
  if (cron?.startDate == null || cron?.endDate == null) {
    return;
  }
  /*
   * Offset-less boundaries are wall time in the task's zone, absolute ones are
   * instants; the two cannot be ordered without a zone-aware conversion, so a
   * window must use one kind for both.
   */
  if (!areBoundariesComparable(cron.startDate, cron.endDate)) {
    throw new BadRequestException(
      'trigger.cron.startDate and trigger.cron.endDate must both include a UTC offset or both omit it',
    );
  }
  if (toWindowOrderMs(cron.endDate) <= toWindowOrderMs(cron.startDate)) {
    throw new BadRequestException(
      'trigger.cron.endDate must be strictly after trigger.cron.startDate',
    );
  }
};

const toUpstreamTrigger = (
  trigger: ScheduleTriggerDto,
): UpstreamScheduleTrigger => {
  assertExactlyOneTriggerVariant(trigger);
  if (trigger.date != null) {
    return { date: trigger.date };
  }
  assertValidCronWindow(trigger.cron);
  return {
    cron: {
      fields: trigger.cron?.fields ?? {},
      ...(trigger.cron?.startDate
        ? { start_date: trigger.cron.startDate }
        : {}),
      ...(trigger.cron?.endDate ? { end_date: trigger.cron.endDate } : {}),
    },
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Reads a task's budget from its stored schedule. An object `properties.dial`
 * decides: its string `budget` is explicit, anything else is Default. Without
 * it (a schedule stored by a Scheduler that drops `dial`, saved before it
 * existed, or written by another client) an `X-DIAL-BUDGET` entry of
 * `extra_headers`, in any letter case, is the explicit budget and no entry is
 * Default.
 * @param upstream - schedule as the Scheduler returned it (GET, create or update)
 * @returns the explicit budget id, or `null` when the task follows Default
 */
export const readTaskBudget = (
  upstream: Pick<UpstreamScheduleResponse, 'properties'>,
): string | null => {
  const dial = upstream.properties?.dial;
  if (isRecord(dial)) {
    return typeof dial.budget === 'string' && dial.budget ? dial.budget : null;
  }
  return findBudgetHeader(upstream.properties?.extra_headers) || null;
};

/**
 * Copies a header map without its `X-DIAL-BUDGET` entry, whatever its letter case.
 * @param headers - stored `extra_headers`
 */
const withoutBudgetHeader = (
  headers: Record<string, string> | undefined,
): Record<string, string> => {
  const budgetHeader = BUDGET_HEADER.toLowerCase();
  return Object.fromEntries(
    Object.entries(headers ?? {}).filter(
      ([name]) => name.toLowerCase() !== budgetHeader,
    ),
  );
};

/**
 * Builds the budget-related `properties` fields of a Scheduler write: `dial`
 * with the budget, the deprecated top-level `create_conversation` and
 * `extra_headers`. An explicit budget is also written as `X-DIAL-BUDGET`, which
 * the current Scheduler forwards; Default carries no such header.
 * @param budget - explicit budget id, or `null` to follow Default
 * @param storedDial - stored `properties.dial`, whose other keys are kept
 * @param otherHeaders - stored `extra_headers` to keep (the budget entry is replaced)
 */
export const buildBudgetProperties = (
  budget: string | null,
  storedDial?: unknown,
  otherHeaders?: Record<string, string>,
): Pick<
  UpstreamSchedulePayload['properties'],
  'create_conversation' | 'dial' | 'extra_headers'
> => ({
  create_conversation: true,
  dial: {
    ...(isRecord(storedDial) ? storedDial : {}),
    budget,
    create_conversation: true,
  },
  extra_headers: {
    ...withoutBudgetHeader(otherHeaders),
    ...(budget ? { [BUDGET_HEADER]: budget } : {}),
  },
});

/** Where a Scheduler write stores a task's budget. */
export enum TaskBudgetStorage {
  /** `properties.dial.budget`, plus the header for an explicit budget. */
  Dial = 'dial',
  /** Only the `X-DIAL-BUDGET` entry of `extra_headers`, as before `properties.dial` was used. */
  Header = 'header',
}

/**
 * Builds the budget-related `properties` fields of a write that stores the budget only as the
 * `X-DIAL-BUDGET` snapshot in `extra_headers`, with no `properties.dial`.
 * @param budget - budget id to snapshot, or `null` for none
 */
const buildHeaderBudgetProperties = (
  budget: string | null,
): Pick<
  UpstreamSchedulePayload['properties'],
  'create_conversation' | 'extra_headers'
> => ({
  create_conversation: true,
  extra_headers: buildBudgetHeaders(budget ?? undefined),
});

/**
 * Builds the Scheduler write body for a create or an update.
 * @param body - validated task body
 * @param dialApiVersion - `api-version` the run sends to DIAL Core
 * @param serviceId - configured Scheduler service id
 * @param budget - explicit budget id, or `null` when the task follows Default
 * @param storedMetadata - `metadata` of the schedule loaded before an update, carried over unchanged
 * @param storage - where the budget is written; `Header` writes no `properties.dial`
 * @param storedProperties - `properties` of the schedule loaded before an update; with `Dial` storage its other `dial` keys and non-budget `extra_headers` survive
 */
export const toUpstreamSchedulePayload = (
  body: CreateScheduledTaskBodyDto,
  dialApiVersion: string,
  serviceId: string,
  budget: string | null = null,
  storedMetadata?: Record<string, unknown> | null,
  storage: TaskBudgetStorage = TaskBudgetStorage.Dial,
  storedProperties?: Pick<
    NonNullable<UpstreamScheduleResponse['properties']>,
    'dial' | 'extra_headers'
  >,
): UpstreamSchedulePayload => ({
  display_name: body.displayName,
  service_id: serviceId,
  trigger: toUpstreamTrigger(body.trigger),
  timezone: body.timezone ?? DEFAULT_SCHEDULE_TIMEZONE,
  ...(body.description ? { description: body.description } : {}),
  ...(storedMetadata != null ? { metadata: storedMetadata } : {}),
  properties: {
    target_type: 'chat_completion',
    api_version: dialApiVersion,
    ...(storage === TaskBudgetStorage.Dial
      ? buildBudgetProperties(
          budget,
          storedProperties?.dial,
          storedProperties?.extra_headers,
        )
      : buildHeaderBudgetProperties(budget)),
    retry: null,
    timeout: null,
    payload: {
      stream: true,
      messages: [
        {
          role: 'user',
          content: body.prompt,
          ...(body.skillUrls?.length
            ? {
                custom_content: {
                  skills: [...new Set(body.skillUrls)].map((url) => ({
                    url: encodeDialResourcePath(url),
                  })),
                },
              }
            : {}),
        },
      ],
      model: body.model,
    },
  },
});

/*
 * No upstream field documenting an explicit active/paused state has been
 * confirmed against a live DIAL Scheduler response or its OpenAPI spec (see
 * `openspec/changes/archive/2026-08-11-add-scheduled-task-active-toggle/design.md` "Decision 1" / "Open Questions" for add-scheduled-task-active-toggle).
 * This derives isActive from the only currently observed signal —
 * next_run_time — as a documented assumption, not a confirmed contract.
 * Replace with an authoritative upstream field here (and only here) once
 * confirmed; do not silently swap in a different undocumented heuristic.
 */
const deriveIsActive = (
  upstream: UpstreamScheduleResponse,
): boolean | undefined => {
  if (upstream.trigger == null && upstream.trigger_type == null) {
    return undefined;
  }
  return upstream.next_run_time != null;
};

/*
 * List responses carry `trigger_type` but no nested `trigger`; GET responses
 * (observed live) carry the nested `trigger` with no `trigger_type`. Derive
 * the trigger kind from whichever source is present so the DTO always names
 * it — the completed-state derivation and the detail page's field fallbacks
 * both branch on `triggerType`.
 */
const deriveTriggerType = (
  upstream: UpstreamScheduleResponse,
): ScheduleTriggerType | undefined => {
  if (upstream.trigger?.cron != null) {
    return ScheduleTriggerType.Cron;
  }
  if (upstream.trigger?.date != null) {
    return ScheduleTriggerType.Date;
  }
  return upstream.trigger_type as ScheduleTriggerType | undefined;
};

/*
 * List items carry no `properties`, so the budget is left out for them rather
 * than reported as a made-up Default.
 */
const mapStoredProperties = (
  upstream: UpstreamScheduleResponse,
): Pick<ScheduledTaskDto, 'properties'> =>
  upstream.properties == null
    ? {}
    : { properties: { dial: { budget: readTaskBudget(upstream) } } };

export const fromUpstreamSchedule = (
  upstream: UpstreamScheduleResponse,
): ScheduledTaskDto => ({
  id: upstream.id,
  displayName: upstream.display_name,
  trigger: {
    date: upstream.trigger?.date,
    cron: upstream.trigger?.cron
      ? {
          fields: upstream.trigger.cron.fields,
          startDate: upstream.trigger.cron.start_date,
          endDate: upstream.trigger.cron.end_date,
        }
      : undefined,
  },
  timezone: upstream.timezone ?? DEFAULT_SCHEDULE_TIMEZONE,
  nextRunTime: upstream.next_run_time,
  createdAt: upstream.created_at,
  updatedAt: upstream.updated_at,
  triggerType: deriveTriggerType(upstream),
  isActive: deriveIsActive(upstream),
  isDeleted: upstream.is_deleted ?? false,
  serviceId: upstream.service_id,
  createdBy: upstream.created_by,
  description: upstream.description,
  model: upstream.model ?? upstream.properties?.payload?.model,
  prompt: upstream.properties?.payload?.messages?.[0]?.content,
  skillUrls:
    upstream.properties?.payload?.messages?.[0]?.custom_content?.skills?.map(
      (skill) => skill.url,
    ) ?? (upstream.properties?.payload ? [] : undefined),
  ...mapStoredProperties(upstream),
});

export interface UpstreamScheduleRun {
  id: string;
  status: 'success' | 'error' | 'in_progress' | 'missed' | string;
  start_time: string;
  end_time?: string | null;
  conversation_id?: string | null;
  result?:
    | ({ stage?: unknown; error_text?: unknown } & Record<string, unknown>)
    | null;
}

/* Scheduler's error_text is a raw exception string; cap what reaches the client. */
const RUN_ERROR_TEXT_MAX_LENGTH = 1000;

const UPSTREAM_RUN_STATUS_MAP: Record<string, ScheduledTaskRunStatus> = {
  success: ScheduledTaskRunStatus.Success,
  error: ScheduledTaskRunStatus.Error,
  in_progress: ScheduledTaskRunStatus.InProgress,
  missed: ScheduledTaskRunStatus.Missed,
};

const deriveDurationSeconds = (
  startTime: string,
  endTime: string | null | undefined,
): number | undefined => {
  if (!endTime) return undefined;
  const durationMs =
    new Date(endTime).getTime() - new Date(startTime).getTime();
  if (!Number.isFinite(durationMs) || durationMs < 0) return undefined;
  return Math.round(durationMs / 1000);
};

const CONVERSATION_RESOURCE_PREFIX = 'conversations/';

/*
 * DIAL Scheduler stores a run's `conversation_id` as the plain resource path,
 * while the front-end matches and routes run ids as encoded list ids. Each
 * segment after `conversations/` is encoded once, so a title that literally
 * holds `%2F` or `%25` keeps it as text. A missing or empty id stays absent.
 */
const toRunConversationId = (
  conversationId: string | null | undefined,
): string | undefined => {
  if (!conversationId) return undefined;
  if (!conversationId.startsWith(CONVERSATION_RESOURCE_PREFIX)) {
    return conversationId;
  }
  return `${CONVERSATION_RESOURCE_PREFIX}${encodePlainDialResourcePath(
    conversationId.slice(CONVERSATION_RESOURCE_PREFIX.length),
  )}`;
};

export const fromUpstreamRun = (
  upstream: UpstreamScheduleRun,
): ScheduledTaskRunDto => {
  const resultStage = upstream.result?.stage;
  const rawErrorText = upstream.result?.error_text;
  const errorText =
    typeof rawErrorText === 'string'
      ? rawErrorText.trim().slice(0, RUN_ERROR_TEXT_MAX_LENGTH)
      : undefined;

  return {
    id: upstream.id,
    status:
      UPSTREAM_RUN_STATUS_MAP[upstream.status] ?? ScheduledTaskRunStatus.Missed,
    startTime: upstream.start_time,
    endTime: upstream.end_time,
    durationSeconds: deriveDurationSeconds(
      upstream.start_time,
      upstream.end_time,
    ),
    conversationId: toRunConversationId(upstream.conversation_id),
    ...(typeof resultStage === 'string' ? { resultStage } : {}),
    ...(errorText ? { errorText } : {}),
  };
};

/*
 * The DIAL Scheduler list endpoint returns a paginated envelope
 * (`{ count, limit, offset, results, next, previous }`), not a bare array
 * or an `{ items }` wrapper — `results` is checked first since it's the
 * shape confirmed against a live instance; `items`/array are kept as
 * fallbacks in case a future Scheduler version changes the envelope.
 */
export const extractScheduleListItems = (
  result: UpstreamScheduleResponse,
): UpstreamScheduleResponse[] => {
  if (Array.isArray(result)) {
    return result as unknown as UpstreamScheduleResponse[];
  }
  const envelope = result as unknown as {
    results?: UpstreamScheduleResponse[];
    items?: UpstreamScheduleResponse[];
  };
  return envelope.results ?? envelope.items ?? [];
};

/*
 * Only present when the upstream response is the paginated envelope
 * (`{ count, limit, offset, results, next, previous }`); a bare array or
 * an `{ items }` fallback shape has none of these, so every field stays
 * `undefined` in that case.
 */
export const extractScheduleListPagination = (
  result: UpstreamScheduleResponse,
): {
  count?: number;
  limit?: number;
  offset?: number;
  next?: string | null;
  previous?: string | null;
} => {
  if (Array.isArray(result)) {
    return {};
  }
  const envelope = result as unknown as {
    count?: number;
    limit?: number;
    offset?: number;
    next?: string | null;
    previous?: string | null;
  };
  return {
    count: envelope.count,
    limit: envelope.limit,
    offset: envelope.offset,
    next: envelope.next,
    previous: envelope.previous,
  };
};
