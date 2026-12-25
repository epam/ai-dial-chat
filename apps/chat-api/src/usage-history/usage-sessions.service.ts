import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { DialAnalyticsClientService } from '../dial/dial-analytics-client.service';
import type { UserUsageSessionsResponseDto } from './dto/user-usage-sessions-response.dto';
import {
  buildDailySessionBoundsQuery,
  buildDailySessionCountsQuery,
  buildDailySessionMcpCallsQuery,
  buildDailySessionPageQuery,
  buildDailySessionTotalsQuery,
  buildSessionDailyQuery,
  buildSessionDayBoundsQuery,
  buildSessionMcpCallsQuery,
  buildSessionPageQuery,
  buildSessionTotalsQuery,
  sessionModelCall,
  SESSION_DAY_BOUNDS_LIMIT,
  SESSION_DAY_BOUNDS_MAX_RANGES,
  SESSION_PAGE_SIZE,
  USAGE_LOG_ENTITY,
  USAGE_SESSIONS_DAILY_ENTITY,
  type UsageBudgetRequest,
  type UsageQuery,
} from './queries/usage-history.queries';
import { UsageHistoryUnavailableReason } from './types/usage-history-unavailable-reason';
import { UsageSessionsModelCall } from './types/usage-sessions-model-call';
import { UsageSessionsSort } from './types/usage-sessions-sort';
import { UsageSessionsSource } from './types/usage-sessions-source';
import type { UsageSessionsSpan } from './types/usage-sessions-span';
import { UsageSessionsUnavailableReason } from './types/usage-sessions-unavailable-reason';
import {
  ANALYTICS_REQUEST_CONCURRENCY,
  type AnalyticsCallLimiter,
  chooseSessionSource,
  createAnalyticsCallLimiter,
  describeAnalyticsOutcome,
  describeMissingBudgetColumns,
  discoverSessionSchema,
  readUsageSchema,
  reportQueryFailure,
  reportSchemaFailure,
  runUsageQuery,
  type SessionSchemaDiscovery,
  type SessionSourceChoice,
  type SessionsDailySchemaDiscovery,
  type StructuredQueryResultDto,
} from './usage-analytics';
import { UsageHistoryMappingError } from './usage-history.mapper';
import {
  resolveUsageDayWindow,
  resolveUsageWindow,
  type UsageWindow,
} from './usage-period';
import {
  checkSessionsCursor,
  encodeSessionsCursor,
  isDecodableSessionsCursor,
  sessionsCursorScope,
  sessionsCursorWindowEnd,
  type UsageSessionsCursor,
} from './usage-sessions-cursor';
import {
  buildAvailableSessions,
  buildLaterSessionsPage,
  mapMcpCalls,
  mapSessionDaily,
  mapSessionDayBounds,
  mapSessionDays,
  mapSessionPage,
  mapSessionTotals,
  planSessionDayBounds,
  sessionSortKey,
  type SessionDayCount,
  type SessionDays,
  type SessionPage,
  type SessionPageShape,
  type SessionTotals,
} from './usage-sessions.mapper';

/**
 * The paging inputs of a sessions request; an omitted one takes its default
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D5).
 */
export interface UsageSessionsPaging {
  sort?: UsageSessionsSort;
  /** Sessions per page, 1 to SESSION_PAGE_MAX. */
  limit?: number;
  /** A decoded `nextCursor`: the request reads the page after it. */
  cursor?: UsageSessionsCursor;
}

/* What a page's `nextCursor` carries beside its last session. */
interface CursorBase {
  source: UsageSessionsSource;
  tokens: boolean;
  mcp: boolean;
  /* The log's model-call rule; `Full` on the rollup, which has none. */
  modelCall: UsageSessionsModelCall;
}

/* What every ADAS call of one sessions request needs. */
interface SessionsCaller {
  accessToken: string;
  /* At most ANALYTICS_REQUEST_CONCURRENCY calls of this request in flight. */
  limiter: AnalyticsCallLimiter;
}

/* One sessions request after its source was chosen. */
interface SessionsRequest {
  caller: SessionsCaller;
  subject: string;
  span: UsageSessionsSpan;
  window: UsageWindow;
  budget?: UsageBudgetRequest;
  /* The sort and size of the page. */
  shape: SessionPageShape;
}

/*
 * The optional columns a source lacks, as both discoveries report them; only
 * the log's has model-call columns.
 */
type OptionalColumns = Pick<
  SessionSchemaDiscovery | SessionsDailySchemaDiscovery,
  'missingTokenColumns' | 'missingMcpColumns'
> &
  Partial<Pick<SessionSchemaDiscovery, 'missingModelCallColumns'>>;

/*
 * What a narrowed model-call rule leaves out, for the warn line; the whole
 * rule leaves out nothing
 * (openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md, D4).
 */
const MODEL_CALL_LOSS: Readonly<
  Partial<Record<UsageSessionsModelCall, string>>
> = {
  [UsageSessionsModelCall.PricedOrOutcome]:
    'failed calls without a price are not counted',
  [UsageSessionsModelCall.Priced]:
    'failed calls without a price are not counted, nor refused calls',
};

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
 * It reads the per-user daily sessions rollup when the caller's schema lists
 * its columns, and the usage log otherwise
 * (openspec/changes/archive/2026-12-18-read-sessions-from-daily-rollup/design.md, D1-D6).
 */
@Injectable()
export class UsageSessionsService {
  private readonly logger = new Logger(UsageSessionsService.name);

  constructor(private readonly analytics: DialAnalyticsClientService) {}

  /**
   * @param span the period or the one date whose rows every figure counts.
   * @param budget narrows every session figure to the model calls this budget
   * paid for; without it every model call with a session id counts.
   * Sessions group by session, so ANALYTICS_BUDGET_BREAKDOWN does not apply.
   * @param paging the sort and size of the page, and the cursor of a later
   * page; a request without them gets the 100 sessions with the latest request.
   * @throws BadRequestException when the cursor belongs to another window,
   * budget or sort, before any ADAS call and before the configuration check.
   */
  async getUsageSessions(
    accessToken: string,
    span: UsageSessionsSpan,
    budget?: UsageBudgetRequest,
    {
      sort = UsageSessionsSort.LatestDesc,
      limit = SESSION_PAGE_SIZE,
      cursor,
    }: UsageSessionsPaging = {},
  ): Promise<UserUsageSessionsResponseDto> {
    const name = 'date' in span ? span.date : span.period;
    const subject = `Usage sessions (${name}${cursor ? ' page' : ''})`;
    /* One request instant for the window, the cursor check and the documents. */
    const window = resolveSpanWindow(span, new Date());
    if (cursor) {
      const refusal = checkSessionsCursor(
        cursor,
        { span, from: window.from, budget, sort },
        window,
      );
      if (refusal) throw new BadRequestException([refusal]);
    }
    if (!this.analytics.isConfigured) {
      this.logger.debug(`${subject} not configured: ANALYTICS_URL is unset`);
      return unavailable(UsageSessionsUnavailableReason.NotConfigured);
    }
    const caller: SessionsCaller = {
      accessToken,
      limiter: createAnalyticsCallLimiter(ANALYTICS_REQUEST_CONCURRENCY),
    };
    const request: SessionsRequest = {
      caller,
      subject,
      span,
      window,
      budget,
      shape: { sort, limit },
    };
    if (cursor) return this.getLaterSessionsPage(request, cursor);

    /*
     * Step 0: the rollup when the caller's schema of it lists the request's
     * columns; a refused or failing read ends the request, so the log scan is
     * never the answer to a struggling ADAS (design D1).
     */
    let choice: SessionSourceChoice;
    try {
      choice = await chooseSessionSource(
        this.analytics,
        accessToken,
        caller.limiter,
        this.logger,
        subject,
        budget,
      );
    } catch (error) {
      return unavailable(
        toSessionsReason(
          reportSchemaFailure(
            this.logger,
            subject,
            USAGE_SESSIONS_DAILY_ENTITY,
            error,
          ),
        ),
      );
    }
    return choice.source === UsageSessionsSource.Rollup
      ? this.getRollupSessions(request, choice.discovery)
      : this.getLogSessions(request);
  }

  /* Today's reads of `dial_usage_log`, unchanged by the rollup. */
  private async getLogSessions(
    request: SessionsRequest,
  ): Promise<UserUsageSessionsResponseDto> {
    const { caller, subject, span, window, budget, shape } = request;
    const { accessToken } = caller;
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
    /*
     * Without a column of the model-call rule the documents narrow it rather
     * than name the column (design D1 of
     * openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md).
     */
    const modelCall = sessionModelCall(discovery.missingModelCallColumns);
    this.warnOptionalFieldsOmitted(subject, USAGE_LOG_ENTITY, discovery);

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
          buildSessionPageQuery(window, budget, {
            tokens: hasTokens,
            modelCall,
            ...shape,
          }),
        ),
        this.runQuery(
          caller,
          buildSessionTotalsQuery(window, budget, modelCall),
        ),
        this.runQuery(
          caller,
          buildSessionDailyQuery(window, budget, modelCall),
        ),
      ]);
      page = mapSessionPage(pageBody, window, hasTokens, shape);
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
    const ranges = this.planRanges(subject, daily, window);
    if (ranges === undefined) {
      return unavailable(UsageSessionsUnavailableReason.Unavailable);
    }
    const sessionIds = page.sessions.map((session) => session.id);
    const mcpCalls =
      hasMcp && sessionIds.length > 0
        ? this.queryMcpCalls(
            caller,
            subject,
            buildSessionMcpCallsQuery(window, sessionIds, shape.limit),
            sessionIds,
          )
        : Promise.resolve(undefined);
    let durations: Map<string, number>;
    try {
      durations = await this.queryDayBounds(caller, ranges, (range) =>
        buildSessionDayBoundsQuery(range, budget, modelCall),
      );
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
      nextCursor: this.nextCursorOf(request, page, {
        source: UsageSessionsSource.Log,
        tokens: hasTokens,
        mcp: hasMcp,
        modelCall,
      }),
    });
  }

  /*
   * The reads of `user_sessions_daily`: the page, the totals and the (day,
   * session) bounds over the whole window together, then the MCP sum. A full
   * bounds page is not used: the daily series is read beside the MCP sum and
   * its ranges after it (design D3). Failures keep the log path's reasons
   * (design D6).
   */
  private async getRollupSessions(
    request: SessionsRequest,
    discovery: SessionsDailySchemaDiscovery,
  ): Promise<UserUsageSessionsResponseDto> {
    const { caller, subject, span, window, budget, shape } = request;
    const hasTokens = discovery.missingTokenColumns.length === 0;
    const hasMcp = discovery.missingMcpColumns.length === 0;
    this.warnOptionalFieldsOmitted(
      subject,
      USAGE_SESSIONS_DAILY_ENTITY,
      discovery,
    );

    let page: SessionPage;
    let totals: SessionTotals;
    let days: SessionDays | undefined;
    try {
      const [pageBody, totalsBody, boundsBody] = await Promise.all([
        this.runQuery(
          caller,
          buildDailySessionPageQuery(window, budget, {
            tokens: hasTokens,
            ...shape,
          }),
        ),
        this.runQuery(caller, buildDailySessionTotalsQuery(window, budget)),
        this.runQuery(caller, buildDailySessionBoundsQuery(window, budget)),
      ]);
      page = mapSessionPage(pageBody, window, hasTokens, shape);
      totals = mapSessionTotals(totalsBody);
      days = mapSessionDays(boundsBody, window);
    } catch (error) {
      return this.rollupQueryFailed(subject, error, false);
    }

    const sessionIds = page.sessions.map((session) => session.id);
    const mcpCalls =
      hasMcp && sessionIds.length > 0
        ? this.queryMcpCalls(
            caller,
            subject,
            buildDailySessionMcpCallsQuery(window, sessionIds, shape.limit),
            sessionIds,
          )
        : Promise.resolve(undefined);
    let daily: SessionDayCount[];
    let durations: Map<string, number>;
    if (days) {
      ({ daily, durations } = days);
    } else {
      this.logger.log(
        `${subject}: the (day, session) bounds of the window filled their page of ` +
          `${SESSION_DAY_BOUNDS_LIMIT} rows; reading the daily series and its ranges instead`,
      );
      try {
        daily = mapSessionDaily(
          await this.runQuery(
            caller,
            buildDailySessionCountsQuery(window, budget),
          ),
          window,
        );
      } catch (error) {
        return this.rollupQueryFailed(subject, error, true);
      }
      const ranges = this.planRanges(subject, daily, window);
      if (ranges === undefined) {
        return unavailable(UsageSessionsUnavailableReason.Unavailable);
      }
      try {
        durations = await this.queryDayBounds(caller, ranges, (range) =>
          buildDailySessionBoundsQuery(range, budget),
        );
      } catch (error) {
        return this.rollupQueryFailed(subject, error, true);
      }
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
      nextCursor: this.nextCursorOf(request, page, {
        source: UsageSessionsSource.Rollup,
        tokens: hasTokens,
        mcp: hasMcp,
        modelCall: UsageSessionsModelCall.Full,
      }),
    });
  }

  /*
   * A later page: the page after the cursor on the source the cursor names,
   * over the first page's window, then the optional MCP count for its ids. No
   * schema, totals, daily or day-bounds read; a `400` is `unavailable`, as the
   * first page has already run the own-rows filter for this scope
   * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D4).
   */
  private async getLaterSessionsPage(
    request: SessionsRequest,
    cursor: UsageSessionsCursor,
  ): Promise<UserUsageSessionsResponseDto> {
    const { caller, subject, span, budget, shape } = request;
    const window: UsageWindow = {
      ...request.window,
      to: sessionsCursorWindowEnd(cursor, request.window),
    };
    const isRollup = cursor.source === UsageSessionsSource.Rollup;
    const entity = isRollup ? USAGE_SESSIONS_DAILY_ENTITY : USAGE_LOG_ENTITY;
    this.logger.debug(
      `${subject}: reading ${entity}, sorted by ${shape.sort}, ${shape.limit} per page`,
    );
    const options = {
      tokens: cursor.tokens,
      ...shape,
      after: { key: cursor.key, id: cursor.id },
    };
    /*
     * The rollup cannot cut inside a day: `day < to` returns the current day's
     * row whole, so a session can carry calls after the first page's end, up
     * to the request instant. Its instants are checked against that bound;
     * `period.to` stays the first page's (design D3).
     */
    const instants = isRollup ? request.window : window;
    let page: SessionPage;
    try {
      page = mapSessionPage(
        await this.runQuery(
          caller,
          isRollup
            ? buildDailySessionPageQuery(window, budget, options)
            : buildSessionPageQuery(window, budget, {
                ...options,
                modelCall: cursor.modelCall,
              }),
        ),
        instants,
        cursor.tokens,
        shape,
      );
    } catch (error) {
      return unavailable(
        toSessionsReason(
          reportQueryFailure(this.logger, subject, entity, error, true),
        ),
      );
    }
    const sessionIds = page.sessions.map((session) => session.id);
    const buildMcp = isRollup
      ? buildDailySessionMcpCallsQuery
      : buildSessionMcpCallsQuery;
    const mcpCalls =
      cursor.mcp && sessionIds.length > 0
        ? await this.queryMcpCalls(
            caller,
            subject,
            buildMcp(window, sessionIds, shape.limit),
            sessionIds,
          )
        : undefined;
    return buildLaterSessionsPage({
      span,
      window,
      budget,
      page,
      mcpCalls,
      nextCursor: this.nextCursorOf({ ...request, window }, page, cursor),
    });
  }

  /*
   * The cursor of the page after `page`, present when it is truncated: its
   * last session, the request's scope and window end, and the source and
   * optional fields every later page keeps (design D2). A session id too long
   * for a cursor leaves it out, with one `warn` that names no id, rather than
   * hand out a cursor the route would refuse.
   */
  private nextCursorOf(
    { subject, span, window, budget, shape }: SessionsRequest,
    page: SessionPage,
    { source, tokens, mcp, modelCall }: CursorBase,
  ): string | undefined {
    const last = page.sessions.at(-1);
    if (!page.truncated || !last) return undefined;
    const cursor = encodeSessionsCursor({
      scope: sessionsCursorScope({
        span,
        from: window.from,
        budget,
        sort: shape.sort,
      }),
      to: window.to.getTime(),
      source,
      tokens,
      mcp,
      modelCall,
      key: sessionSortKey(shape.sort, last),
      id: last.id,
    });
    if (isDecodableSessionsCursor(cursor)) return cursor;
    this.logger.warn(
      `${subject}: nextCursor omitted, the last listed session id is longer than a cursor holds`,
    );
    return undefined;
  }

  /*
   * A failed or malformed rollup query: a `400` is `forbidden` only before ADAS
   * has run the own-rows filter for this request.
   */
  private rollupQueryFailed(
    subject: string,
    error: unknown,
    ownRowsAccepted: boolean,
  ): UserUsageSessionsResponseDto {
    return unavailable(
      toSessionsReason(
        reportQueryFailure(
          this.logger,
          subject,
          USAGE_SESSIONS_DAILY_ENTITY,
          error,
          ownRowsAccepted,
        ),
      ),
    );
  }

  /*
   * The time in sessions per date: every planned range, as many at once as the
   * limiter lets through, mapped together. Rejects on any failed read or
   * unexpected row.
   */
  private async queryDayBounds(
    caller: SessionsCaller,
    ranges: readonly UsageWindow[],
    build: (range: UsageWindow) => UsageQuery,
  ): Promise<Map<string, number>> {
    const reads = await Promise.all(
      ranges.map(async (range) => ({
        range,
        body: await this.runQuery(caller, build(range)),
      })),
    );
    return mapSessionDayBounds(reads);
  }

  /*
   * The day-bounds ranges the daily series plans; undefined, with one `error`
   * line, when its pairs do not fit
   * (openspec/changes/archive/2026-12-10-add-daily-usage-groups/design.md, D5).
   */
  private planRanges(
    subject: string,
    daily: readonly SessionDayCount[],
    window: UsageWindow,
  ): UsageWindow[] | undefined {
    const { pairs, ranges } = planSessionDayBounds(daily, window);
    if (ranges === undefined) {
      this.logger.error(
        `${subject} unavailable: the window has ${pairs} (day, session) pairs, more than its ` +
          `day-bounds reads hold (at most ${SESSION_DAY_BOUNDS_MAX_RANGES} ranges of whole days, ` +
          `each under ${SESSION_DAY_BOUNDS_LIMIT} pairs)`,
      );
    }
    return ranges;
  }

  /*
   * One warn line for everything the caller's schema leaves out: the failed
   * calls a narrowed model-call rule does not count, and the optional fields.
   * It names each missing column once, so a hidden `event_kind`, which all
   * three read, is reported once (design D4 of
   * openspec/changes/archive/2026-12-22-degrade-sessions-without-model-call-columns/design.md).
   */
  private warnOptionalFieldsOmitted(
    subject: string,
    entity: string,
    {
      missingModelCallColumns = [],
      missingTokenColumns,
      missingMcpColumns,
    }: OptionalColumns,
  ): void {
    /* The rule follows from the columns, so the line cannot name one without the other. */
    const modelCallLoss =
      MODEL_CALL_LOSS[sessionModelCall(missingModelCallColumns)];
    const fields = [
      ...(missingTokenColumns.length > 0
        ? ['promptTokens', 'cachedPromptTokens']
        : []),
      ...(missingMcpColumns.length > 0 ? ['mcpCalls'] : []),
    ];
    const losses = [
      ...(modelCallLoss === undefined ? [] : [modelCallLoss]),
      ...(fields.length > 0 ? [`${fields.join(', ')} omitted`] : []),
    ];
    if (losses.length === 0) return;
    const columns = [
      ...new Set([
        ...missingModelCallColumns,
        ...missingTokenColumns,
        ...missingMcpColumns,
      ]),
    ];
    this.logger.warn(
      `${subject}: ${losses.join('; ')}, the caller's DIAL Analytics schema of ` +
        `${entity} does not list ${columns.join(', ')}; add them to the columns ` +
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
    query: UsageQuery,
    sessionIds: readonly string[],
  ): Promise<Map<string, number> | undefined> {
    try {
      return mapMcpCalls(await this.runQuery(caller, query), sessionIds);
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
