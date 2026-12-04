import { Injectable, Logger } from '@nestjs/common';
import { DialAnalyticsClientService } from '../dial/dial-analytics-client.service';
import type { UserUsageSessionsResponseDto } from './dto/user-usage-sessions-response.dto';
import {
  buildSessionDailyQuery,
  buildSessionMcpCallsQuery,
  buildSessionPageQuery,
  buildSessionTotalsQuery,
  type UsageBudgetRequest,
  type UsageQuery,
} from './queries/usage-history.queries';
import type { UsageHistoryPeriod } from './types/usage-history-period';
import { UsageHistoryUnavailableReason } from './types/usage-history-unavailable-reason';
import { UsageSessionsUnavailableReason } from './types/usage-sessions-unavailable-reason';
import {
  BUDGET_COLUMNS_HINT,
  describeError,
  discoverSessionSchema,
  readUsageSchema,
  reportQueryFailure,
  reportSchemaFailure,
  runUsageQuery,
  type SessionSchemaDiscovery,
  type StructuredQueryResultDto,
} from './usage-analytics';
import { UsageHistoryMappingError } from './usage-history.mapper';
import { resolveUsageWindow, type UsageInterval } from './usage-period';
import {
  buildAvailableSessions,
  mapMcpCalls,
  mapSessionDaily,
  mapSessionPage,
  mapSessionTotals,
} from './usage-sessions.mapper';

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

/**
 * The signed-in user's sessions of the current UTC day, ISO week or month,
 * from DIAL Analytics (ADAS) with the caller's own token, optionally narrowed
 * to one budget. It shares the other usage routes' ADAS calls, own-rows
 * predicate and failure mapping: every failure becomes an `available: false`
 * body with a reason, and the page, totals and daily series are returned
 * together or not at all. See openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md (D6).
 */
@Injectable()
export class UsageSessionsService {
  private readonly logger = new Logger(UsageSessionsService.name);

  constructor(private readonly analytics: DialAnalyticsClientService) {}

  /**
   * @param budget narrows every session figure to the model calls this budget
   * paid for; without it every priced model call with a session id counts.
   * Sessions group by session, so ANALYTICS_BUDGET_BREAKDOWN does not apply.
   */
  async getUsageSessions(
    accessToken: string,
    period: UsageHistoryPeriod,
    budget?: UsageBudgetRequest,
  ): Promise<UserUsageSessionsResponseDto> {
    const subject = `Usage sessions (${period})`;
    if (!this.analytics.isConfigured) {
      this.logger.debug(`${subject} not configured: ANALYTICS_URL is unset`);
      return unavailable(UsageSessionsUnavailableReason.NotConfigured);
    }
    const window = resolveUsageWindow(period, new Date());

    /*
     * Step 1: every query names a `usage_client_identity` field, so the schema
     * must list the session columns before any query is sent, or ADAS would
     * answer 400, which the own-rows rule reads as `forbidden`.
     */
    let discovery: SessionSchemaDiscovery;
    try {
      discovery = discoverSessionSchema(
        await readUsageSchema(this.analytics, accessToken),
      );
    } catch (error) {
      return unavailable(
        toSessionsReason(reportSchemaFailure(this.logger, subject, error)),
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
    if (budget && !discovery.budgetColumns) {
      this.logger.warn(
        `${subject} for a budget unsupported: the caller's DIAL Analytics schema of ` +
          'dial_usage_log has no budget columns (ai-dial-analytics V18, ai-dial-core#2308); ' +
          BUDGET_COLUMNS_HINT,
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
     * answer unavailable. Step 3, the optional MCP count, needs the page's
     * ids, so it follows.
     */
    try {
      const [pageBody, totalsBody, dailyBody] = await Promise.all([
        this.runQuery(
          accessToken,
          buildSessionPageQuery(window, budget, { tokens: hasTokens }),
        ),
        this.runQuery(accessToken, buildSessionTotalsQuery(window, budget)),
        this.runQuery(accessToken, buildSessionDailyQuery(window, budget)),
      ]);
      const page = mapSessionPage(pageBody, window, hasTokens);
      const totals = mapSessionTotals(totalsBody);
      const daily = mapSessionDaily(dailyBody, window);
      const sessionIds = page.sessions.map((session) => session.id);
      const mcpCalls =
        hasMcp && sessionIds.length > 0
          ? await this.queryMcpCalls(accessToken, subject, window, sessionIds)
          : undefined;
      return buildAvailableSessions({
        period,
        window,
        budget,
        page,
        totals,
        daily,
        mcpCalls,
      });
    } catch (error) {
      return unavailable(
        toSessionsReason(
          reportQueryFailure(this.logger, subject, error, false),
        ),
      );
    }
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
    accessToken: string,
    subject: string,
    window: UsageInterval,
    sessionIds: readonly string[],
  ): Promise<Map<string, number> | undefined> {
    try {
      return mapMcpCalls(
        await this.runQuery(
          accessToken,
          buildSessionMcpCallsQuery(window, sessionIds),
        ),
        sessionIds,
      );
    } catch (queryError) {
      const cause =
        queryError instanceof UsageHistoryMappingError
          ? 'its response was malformed'
          : `its query failed with ${describeError(queryError)}`;
      this.logger.warn(`${subject}: MCP calls omitted, ${cause}`);
      return undefined;
    }
  }

  private runQuery(
    accessToken: string,
    query: UsageQuery,
  ): Promise<StructuredQueryResultDto> {
    return runUsageQuery(this.analytics, accessToken, query);
  }
}
