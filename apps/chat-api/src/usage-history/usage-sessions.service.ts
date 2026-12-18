import { Injectable, Logger } from '@nestjs/common';
import { DialAnalyticsClientService } from '../dial/dial-analytics-client.service';
import type { UserUsageSessionsResponseDto } from './dto/user-usage-sessions-response.dto';
import {
  buildSessionDailyQuery,
  buildSessionDayBoundsQuery,
  buildSessionMcpCallsQuery,
  buildSessionPageQuery,
  buildSessionTotalsQuery,
  SESSION_DAY_BOUNDS_LIMIT,
  SESSION_DAY_BOUNDS_MAX_RANGES,
  USAGE_LOG_ENTITY,
  type UsageBudgetRequest,
  type UsageQuery,
} from './queries/usage-history.queries';
import { UsageHistoryUnavailableReason } from './types/usage-history-unavailable-reason';
import type { UsageSessionsSpan } from './types/usage-sessions-span';
import { UsageSessionsUnavailableReason } from './types/usage-sessions-unavailable-reason';
import {
  ANALYTICS_REQUEST_CONCURRENCY,
  type AnalyticsCallLimiter,
  createAnalyticsCallLimiter,
  describeAnalyticsOutcome,
  describeMissingBudgetColumns,
  discoverSessionSchema,
  readUsageSchema,
  reportQueryFailure,
  reportSchemaFailure,
  runUsageQuery,
  type SessionSchemaDiscovery,
  type StructuredQueryResultDto,
} from './usage-analytics';
import { UsageHistoryMappingError } from './usage-history.mapper';
import {
  resolveUsageDayWindow,
  resolveUsageWindow,
  type UsageInterval,
  type UsageWindow,
} from './usage-period';
import {
  buildAvailableSessions,
  mapMcpCalls,
  mapSessionDaily,
  mapSessionDayBounds,
  mapSessionPage,
  mapSessionTotals,
  planSessionDayBounds,
  type SessionDayCount,
  type SessionPage,
  type SessionTotals,
} from './usage-sessions.mapper';

/* What every ADAS call of one sessions request needs. */
interface SessionsCaller {
  accessToken: string;
  /* At most ANALYTICS_REQUEST_CONCURRENCY calls of this request in flight. */
  limiter: AnalyticsCallLimiter;
}

const unavailable = (
  reason: UsageSessionsUnavailableReason,
): UserUsageSessionsResponseDto => ({ available: false, reason });

/*
 * The shared reporters answer the reasons of the history and totals routes;
 * the sessions route has an enum of its own with the same values plus
 * `sessions_unsupported` (openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md, D7).
 */
const toSessionsReason = (
  reason: UsageHistoryUnavailableReason,
): UsageSessionsUnavailableReason => {
  switch (reason) {
    case UsageHistoryUnavailableReason.NotConfigured:
      return UsageSessionsUnavailableReason.NotConfigured;
    case UsageHistoryUnavailableReason.Unavailable:
      return UsageSessionsUnavailableReason.Unavailable;
    case UsageHistoryUnavailableReason.Forbidden:
      return UsageSessionsUnavailableReason.Forbidden;
    case UsageHistoryUnavailableReason.BudgetUnsupported:
      return UsageSessionsUnavailableReason.BudgetUnsupported;
  }
};

/* The window a span names, as of `now`. */
const resolveSpanWindow = (span: UsageSessionsSpan, now: Date): UsageWindow =>
  'date' in span
    ? resolveUsageDayWindow(span.date, now)
    : resolveUsageWindow(span.period, now);

/**
 * The signed-in user's sessions of the current UTC day, ISO week or month, or
 * of one UTC calendar date, from DIAL Analytics (ADAS) with the caller's own
 * token, optionally narrowed to one budget. It shares the other usage routes' ADAS calls, own-rows
 * predicate and failure mapping: every failure becomes an `available: false`
 * body with a reason, and the page, totals and daily series are returned
 * together or not at all. See openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md (D6).
 * It keeps at most four ADAS calls in flight, as the other usage routes do
 * (openspec/changes/archive/2026-12-17-reduce-usage-history-queries/design.md, D6).
 */
@Injectable()
export class UsageSessionsService {
  private readonly logger = new Logger(UsageSessionsService.name);

  constructor(private readonly analytics: DialAnalyticsClientService) {}

  /**
   * @param span the period or the one date whose rows every figure counts.
   * @param budget narrows every session figure to the model calls this budget
   * paid for; without it every priced model call with a session id counts.
   * Sessions group by session, so ANALYTICS_BUDGET_BREAKDOWN does not apply.
   */
  async getUsageSessions(
    accessToken: string,
    span: UsageSessionsSpan,
    budget?: UsageBudgetRequest,
  ): Promise<UserUsageSessionsResponseDto> {
    const subject = `Usage sessions (${'date' in span ? span.date : span.period})`;
    if (!this.analytics.isConfigured) {
      this.logger.debug(`${subject} not configured: ANALYTICS_URL is unset`);
      return unavailable(UsageSessionsUnavailableReason.NotConfigured);
    }
    const window = resolveSpanWindow(span, new Date());
    const caller: SessionsCaller = {
      accessToken,
      limiter: createAnalyticsCallLimiter(ANALYTICS_REQUEST_CONCURRENCY),
    };

    /*
     * Step 1: every query names a `usage_client_identity` field, so the schema
     * must list the session columns before any query is sent, or ADAS would
     * answer 400, which the own-rows rule reads as `forbidden`.
     */
    let discovery: SessionSchemaDiscovery;
    try {
      discovery = discoverSessionSchema(
        await caller.limiter.run(() =>
          readUsageSchema(this.analytics, accessToken),
        ),
        budget,
      );
    } catch (error) {
      return unavailable(
        toSessionsReason(
          reportSchemaFailure(this.logger, subject, USAGE_LOG_ENTITY, error),
        ),
      );
    }
    if (discovery.missingSessionColumns.length > 0) {
      this.logger.warn(
        `${subject} unsupported: the caller's DIAL Analytics schema of dial_usage_log does not ` +
          `list ${discovery.missingSessionColumns.join(', ')}; import the recommended catalog's ` +
          'usage_client_identity enrichment, arm usage-client-identity-live, and add the columns ' +
          'to the columns allowlist of the `*` grant, if it has one',
      );
      return unavailable(UsageSessionsUnavailableReason.SessionsUnsupported);
    }
    if (budget && discovery.missingBudgetColumns.length > 0) {
      this.logger.warn(
        `${subject} for a budget unsupported: ` +
          describeMissingBudgetColumns(budget, discovery.missingBudgetColumns),
      );
      return unavailable(UsageSessionsUnavailableReason.BudgetUnsupported);
    }

    /*
     * The token sums are columns of the page and the MCP count is its own
     * query; each is sent only when the schema lists its columns, so no query
     * names a column an allowlist hides (design D4).
     */
    const hasTokens = discovery.missingTokenColumns.length === 0;
    const hasMcp = discovery.missingMcpColumns.length === 0;
    this.warnOptionalFieldsOmitted(subject, discovery);

    /*
     * Step 2: the page, the window totals and the daily series at once. All
     * three are first queries, so a 400 to any of them means ADAS cannot run
     * the own-rows filter; any failure, or an unexpected row, makes the whole
     * answer unavailable.
     */
    let page: SessionPage;
    let totals: SessionTotals;
    let daily: SessionDayCount[];
    try {
      const [pageBody, totalsBody, dailyBody] = await Promise.all([
        this.runQuery(
          caller,
          buildSessionPageQuery(window, budget, { tokens: hasTokens }),
        ),
        this.runQuery(caller, buildSessionTotalsQuery(window, budget)),
        this.runQuery(caller, buildSessionDailyQuery(window, budget)),
      ]);
      page = mapSessionPage(pageBody, window, hasTokens);
      totals = mapSessionTotals(totalsBody);
      daily = mapSessionDaily(dailyBody, window);
    } catch (error) {
      return unavailable(
        toSessionsReason(
          reportQueryFailure(
            this.logger,
            subject,
            USAGE_LOG_ENTITY,
            error,
            false,
          ),
        ),
      );
    }

    /*
     * Step 3: the day-bounds ranges the daily series plans, together with the
     * optional MCP count, which needs the page's ids. When the pairs do not
     * fit, the answer is unavailable before any range is read
     * (openspec/changes/archive/2026-12-10-add-daily-usage-groups/design.md, D5).
     */
    const { pairs, ranges } = planSessionDayBounds(daily, window);
    if (ranges === undefined) {
      this.logger.error(
        `${subject} unavailable: the window has ${pairs} (day, session) pairs, more than its ` +
          `day-bounds reads hold (at most ${SESSION_DAY_BOUNDS_MAX_RANGES} ranges of whole days, ` +
          `each under ${SESSION_DAY_BOUNDS_LIMIT} pairs)`,
      );
      return unavailable(UsageSessionsUnavailableReason.Unavailable);
    }
    const sessionIds = page.sessions.map((session) => session.id);
    const mcpCalls =
      hasMcp && sessionIds.length > 0
        ? this.queryMcpCalls(caller, subject, window, sessionIds)
        : Promise.resolve(undefined);
    let durations: Map<string, number>;
    try {
      durations = await this.queryDayBounds(caller, budget, ranges);
    } catch (error) {
      /* S1-S3 have run the own-rows filter, so a 400 here is not `forbidden`. */
      return unavailable(
        toSessionsReason(
          reportQueryFailure(
            this.logger,
            subject,
            USAGE_LOG_ENTITY,
            error,
            true,
          ),
        ),
      );
    }
    return buildAvailableSessions({
      span,
      window,
      budget,
      page,
      totals,
      daily,
      durations,
      mcpCalls: await mcpCalls,
    });
  }

  /*
   * The time in sessions per date: every planned range, as many at once as the
   * limiter lets through, mapped together. Rejects on any failed read or
   * unexpected row.
   */
  private async queryDayBounds(
    caller: SessionsCaller,
    budget: UsageBudgetRequest | undefined,
    ranges: readonly UsageWindow[],
  ): Promise<Map<string, number>> {
    const reads = await Promise.all(
      ranges.map(async (range) => ({
        range,
        body: await this.runQuery(
          caller,
          buildSessionDayBoundsQuery(range, budget),
        ),
      })),
    );
    return mapSessionDayBounds(reads);
  }

  /*
   * One warn line for every optional field the caller's schema leaves out,
   * naming each missing column once, so a hidden `event_kind`, which both
   * fields read, is reported once.
   */
  private warnOptionalFieldsOmitted(
    subject: string,
    { missingTokenColumns, missingMcpColumns }: SessionSchemaDiscovery,
  ): void {
    const fields = [
      ...(missingTokenColumns.length > 0
        ? ['promptTokens', 'cachedPromptTokens']
        : []),
      ...(missingMcpColumns.length > 0 ? ['mcpCalls'] : []),
    ];
    if (fields.length === 0) return;
    const columns = [
      ...new Set([...missingTokenColumns, ...missingMcpColumns]),
    ];
    this.logger.warn(
      `${subject}: ${fields.join(', ')} omitted, the caller's DIAL Analytics schema of ` +
        `dial_usage_log does not list ${columns.join(', ')}; add them to the columns ` +
        'allowlist of its `*` grant to read them',
    );
  }

  /*
   * The optional MCP count: never rejects, resolving to undefined (and
   * logging one warn) when its query failed or its rows are malformed, so no
   * MCP outcome can make the sessions unavailable, and a 400 to it is never
   * read as `forbidden` (design D6).
   */
  private async queryMcpCalls(
    caller: SessionsCaller,
    subject: string,
    window: UsageInterval,
    sessionIds: readonly string[],
  ): Promise<Map<string, number> | undefined> {
    try {
      return mapMcpCalls(
        await this.runQuery(
          caller,
          buildSessionMcpCallsQuery(window, sessionIds),
        ),
        sessionIds,
      );
    } catch (queryError) {
      const cause =
        queryError instanceof UsageHistoryMappingError
          ? 'its response was malformed'
          : `its query failed: ${describeAnalyticsOutcome(queryError)}`;
      this.logger.warn(`${subject}: MCP calls omitted, ${cause}`);
      return undefined;
    }
  }

  private runQuery(
    { accessToken, limiter }: SessionsCaller,
    query: UsageQuery,
  ): Promise<StructuredQueryResultDto> {
    return limiter.run(() => runUsageQuery(this.analytics, accessToken, query));
  }
}
