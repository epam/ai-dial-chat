import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvironmentVariables } from '../config/environment.config';
import { DialAnalyticsClientService } from '../dial/dial-analytics-client.service';
import type {
  UsageHistoryClientEntryDto,
  UserUsageHistoryResponseDto,
} from './dto/user-usage-history-response.dto';
import {
  budgetFields,
  buildClientSplitQuery,
  buildDailyClientsQuery,
  buildDailyClientSplitQuery,
  buildDailyGroupsQuery,
  buildDailyTopModelsQuery,
  buildDailyTotalsQuery,
  buildDailyUnattributedQuery,
  buildModelRankingQuery,
  buildServedByQuery,
  buildServedModelsQuery,
  buildTokenTotalsQuery,
  hourlyHistoryFields,
  isRootBreakdown,
  isRootNestedBreakdown,
  ROOT_DEPLOYMENT_FIELD,
  TOKEN_FIELDS,
  USAGE_HOURLY_ENTITY,
  type UsageBudget,
  type UsageBudgetRequest,
  type UsageQuery,
  type UsageSource,
} from './queries/usage-history.queries';
import { UsageHistoryBudgetBreakdown } from './types/usage-history-budget-breakdown';
import type { UsageHistorySpan } from './types/usage-history-span';
import { UsageHistoryUnavailableReason } from './types/usage-history-unavailable-reason';
import {
  type AnalyticsCallLimiter,
  ANALYTICS_REQUEST_CONCURRENCY,
  chooseUsageSource,
  createAnalyticsCallLimiter,
  describeAnalyticsOutcome,
  describeMissingBudgetColumns,
  discoverUsageSchema,
  type HourlySchemaDiscovery,
  readUsageSchema,
  reportQueryFailure,
  reportSchemaFailure,
  runUsageQuery,
  type SchemaDiscovery,
  type StructuredQueryResultDto,
  type UsageSourceChoice,
} from './usage-analytics';
import {
  assembleHistory,
  buildAvailableHistory,
  type ClientBreakdown,
  combineDailyClients,
  combineDailyGroups,
  type GroupFigures,
  isFullCombinedPage,
  mapClientBreakdown,
  mapClientSplit,
  mapSeparateGroups,
  mapServedBy,
  mapTokenTotals,
  namesOf,
  needsUnattributedQuery,
  rankDeployments,
  selectServedModels,
  selectTopClients,
  selectTopDeployments,
  type ServedByRows,
  type UsageClientBreakdownSources,
  UsageHistoryMappingError,
  type UsageHistorySources,
  type UsageTokens,
} from './usage-history.mapper';
import {
  resolveUsageRangeWindow,
  resolveUsageWindow,
  type UsageWindow,
} from './usage-period';

const unavailable = (
  reason: UsageHistoryUnavailableReason,
): UserUsageHistoryResponseDto => ({ available: false, reason });

/* The log prefix of one history request: its period, or its two dates. */
const subjectOf = (span: UsageHistorySpan): string =>
  `Usage history (${typeof span === 'string' ? span : `${span.from}..${span.to}`})`;

/* The window a span names, as of `now`. */
const resolveSpanWindow = (span: UsageHistorySpan, now: Date): UsageWindow =>
  typeof span === 'string'
    ? resolveUsageWindow(span, now)
    : resolveUsageRangeWindow(span, now);

/* One history request: what every ADAS call of it needs. */
interface HistoryRequest {
  accessToken: string;
  /* The prefix of every log line of the request. */
  subject: string;
  span: UsageHistorySpan;
  window: UsageWindow;
  budget: UsageBudget | undefined;
  source: UsageSource;
  /* At most ANALYTICS_REQUEST_CONCURRENCY calls of this request in flight. */
  limiter: AnalyticsCallLimiter;
  /* Set once ADAS has run a required query with the own-rows caller value. */
  hasAcceptedOwnRows: boolean;
}

/* The answers to the required separate queries: Q1, Q2, Q3, Q5 and Q6. */
type SeparateRows = Pick<
  UsageHistorySources,
  'dailyTotals' | 'ranked' | 'dailyTopModels' | 'dailyUnattributed' | 'servedBy'
>;

/* A query whose failure is looked at later, so it is never an unhandled rejection. */
type SettledQuery = Promise<PromiseSettledResult<StructuredQueryResultDto>>;

const settle = async (
  query: Promise<StructuredQueryResultDto>,
): SettledQuery => {
  const [result] = await Promise.allSettled([query]);
  return result;
};

/*
 * The rollup's discovery in the log discovery's shape: its required columns
 * (the budget and root ones included) are already listed, so only the client
 * field and the token columns remain optional.
 */
const fromHourly = (hourly: HourlySchemaDiscovery): SchemaDiscovery => ({
  exposed: hourly.clientColumn,
  missingBudgetColumns: [],
  rootColumn: true,
  missingTokenColumns: hourly.missingTokenColumns,
});

/**
 * Builds the signed-in user's usage history from DIAL Analytics (ADAS) with
 * the caller's own token. Every query is confined to the caller's own rows by
 * the ADAS caller value `caller.user_hash`, on top of the caller's row
 * policies. Every failure becomes an `available: false` body with a reason,
 * never an HTTP error, and partial data is never returned. See
 * openspec/changes/archive/2026-11-20-add-user-usage-history-api/design.md (D4, D6) and
 * openspec/changes/archive/2026-11-20-filter-usage-history-own-rows/design.md (D2, D3).
 * ADAS is reached through the shared DIAL Analytics SDK client
 * (openspec/changes/archive/2026-11-26-integrate-dial-analytics-sdk/design.md D6), with the
 * calls and failure mapping it shares with the usage totals route
 * (openspec/changes/archive/2026-12-01-add-usage-spend-totals/design.md D4).
 * A budget's breakdown mode (`ANALYTICS_BUDGET_BREAKDOWN`) and its root-column
 * check follow openspec/changes/archive/2026-12-01-add-usage-history-root-breakdown/design.md (D7).
 * The optional token totals follow
 * openspec/changes/archive/2026-12-02-add-usage-history-freshness-and-tokens/design.md (D4).
 * It reads the hourly rollup when the caller's schema lists the request's
 * columns, otherwise the usage log, with at most four ADAS calls in flight
 * (openspec/changes/archive/2026-12-16-read-usage-from-hourly-rollup/design.md, D1, D4, D7).
 * On the rollup the rows come from combined queries sent in one step, and from
 * the separate ones only where a combined page is full
 * (openspec/changes/archive/2026-12-17-reduce-usage-history-queries/design.md, D4, D5).
 */
@Injectable()
export class UsageHistoryService {
  private readonly logger = new Logger(UsageHistoryService.name);
  /* How a budget's history groups its spend; read once, at startup. */
  private readonly breakdown: UsageHistoryBudgetBreakdown;

  constructor(
    private readonly analytics: DialAnalyticsClientService,
    configService: ConfigService<EnvironmentVariables>,
  ) {
    this.breakdown =
      configService.get('ANALYTICS_BUDGET_BREAKDOWN', { infer: true }) ??
      UsageHistoryBudgetBreakdown.Model;
  }

  /**
   * @param span the period or the range of dates whose rows every figure counts.
   * @param budgetRequest narrows every figure to the model calls this budget
   * paid for, grouped by the configured `ANALYTICS_BUDGET_BREAKDOWN`; without
   * it the history covers all of the caller's root requests.
   */
  async getUsageHistory(
    accessToken: string,
    span: UsageHistorySpan,
    budgetRequest?: UsageBudgetRequest,
  ): Promise<UserUsageHistoryResponseDto> {
    const budget: UsageBudget | undefined =
      budgetRequest === undefined
        ? undefined
        : { ...budgetRequest, breakdown: this.breakdown };
    const subject = subjectOf(span);
    if (!this.analytics.isConfigured) {
      this.logger.debug(`${subject} not configured: ANALYTICS_URL is unset`);
      return unavailable(UsageHistoryUnavailableReason.NotConfigured);
    }
    const window = resolveSpanWindow(span, new Date());
    const limiter = createAnalyticsCallLimiter(ANALYTICS_REQUEST_CONCURRENCY);

    /*
     * Step 0: the source. The rollup is read when the caller's schema of it
     * lists every column of this request; otherwise the usage log, exactly as
     * before. A refused or failed rollup schema read answers here.
     */
    let choice: UsageSourceChoice;
    try {
      choice = await chooseUsageSource(
        this.analytics,
        accessToken,
        limiter,
        this.logger,
        subject,
        hourlyHistoryFields(budget),
      );
    } catch (error) {
      return unavailable(
        reportSchemaFailure(this.logger, subject, USAGE_HOURLY_ENTITY, error),
      );
    }
    const request: HistoryRequest = {
      accessToken,
      subject,
      span,
      window,
      budget,
      source: choice.source,
      limiter,
      hasAcceptedOwnRows: false,
    };

    /*
     * There is no permissions pre-check: every query carries
     * OWN_ROWS_PREDICATE, so it is safe whether or not the caller's view is
     * row-restricted, and a caller who cannot read the table is refused by
     * the queries themselves. On the log, schema discovery starts first; its
     * rejection is captured here so it is never unhandled. The rollup's was
     * read in Step 0.
     */
    const discovery =
      choice.hourly === undefined
        ? this.readLogSchema(request)
        : Promise.resolve(fromHourly(choice.hourly));

    /*
     * Step 1, budget scope only: the budget columns must be visible, or the
     * queries would fail on an unknown field instead of saying the narrowing
     * is unsupported; then a root breakdown needs the root column, with no
     * fallback to `model` and no query that names a missing column.
     */
    if (budget) {
      const { missingBudgetColumns, rootColumn, error } = await discovery;
      if (error !== undefined) {
        return unavailable(
          reportSchemaFailure(
            this.logger,
            subject,
            request.source.entity,
            error,
          ),
        );
      }
      if (missingBudgetColumns.length > 0) {
        this.logger.warn(
          `${subject} for a budget unsupported: ` +
            describeMissingBudgetColumns(budget, missingBudgetColumns),
        );
        return unavailable(UsageHistoryUnavailableReason.BudgetUnsupported);
      }
      if (isRootBreakdown(budget, request.source) && !rootColumn) {
        this.logger.warn(
          `${subject} for a budget unavailable: ANALYTICS_BUDGET_BREAKDOWN=` +
            `${budget.breakdown} groups by ${ROOT_DEPLOYMENT_FIELD}, which the caller's DIAL ` +
            'Analytics schema of dial_usage_log does not list (ADAS 0.24, ai-dial-analytics#107)',
        );
        return unavailable(UsageHistoryUnavailableReason.Unavailable);
      }
    }

    try {
      return request.source.hasCombinedReads
        ? await this.readCombined(request, discovery)
        : await this.readSeparately(request, discovery);
    } catch (error) {
      return unavailable(
        reportQueryFailure(
          this.logger,
          subject,
          request.source.entity,
          error,
          request.hasAcceptedOwnRows,
        ),
      );
    }
  }

  /*
   * The log path. The daily totals and the model ranking start at once; the
   * optional client split and token totals follow discovery on their own, and
   * the per-day client split follows the client split. Without a budget, a slow
   * schema read of `dial_usage_log` therefore never delays the required
   * queries; in budget scope Step 1 has already awaited it. The rollup's schema
   * read (Step 0) delays every request, by up to ANALYTICS_TIMEOUT_MS: the
   * source must be known before any query.
   */
  private async readSeparately(
    request: HistoryRequest,
    discovery: Promise<SchemaDiscovery>,
  ): Promise<UserUsageHistoryResponseDto> {
    const { span, window, budget, source } = request;
    const clientBreakdown = this.queryClientBreakdown(request, discovery);
    const tokens = this.queryTokenTotals(request, discovery);
    const rows = await this.querySeparateRows(
      request,
      isRootNestedBreakdown(budget, source),
    );
    const clientBreakdownSources = await clientBreakdown;
    if (clientBreakdownSources instanceof UsageHistoryMappingError) {
      throw clientBreakdownSources;
    }
    return buildAvailableHistory({
      period: span,
      window,
      budget,
      source,
      ...rows,
      clientBreakdown: clientBreakdownSources,
      tokens: await tokens,
    });
  }

  /*
   * The rollup path: every query in one step, as none needs the names another
   * one ranks. A combined page that is full is not read; the separate queries
   * answer for its part (design D4).
   */
  private async readCombined(
    request: HistoryRequest,
    discovery: Promise<SchemaDiscovery>,
  ): Promise<UserUsageHistoryResponseDto> {
    const { span, window, budget, source } = request;
    const groupsQuery = this.runQuery(
      request,
      buildDailyGroupsQuery(window, budget),
    );
    const modelsQuery = isRootNestedBreakdown(budget, source)
      ? settle(this.runQuery(request, buildServedModelsQuery(window, budget)))
      : undefined;
    const clientBreakdown = this.queryCombinedClients(request, discovery);
    const tokens = this.queryTokenTotals(request, discovery);

    /*
     * The rows by day and group decide the reason first, whichever query is
     * refused first: only once ADAS has run them is a 400 to another query a
     * BFF defect and not an ADAS without the own-rows filter (design D5).
     */
    const groupsBody = await groupsQuery;
    request.hasAcceptedOwnRows = true;
    const { groups, servedBy } = await this.readGroupsAndModels(
      request,
      groupsBody,
      await modelsQuery,
    );
    const clients = await clientBreakdown;
    if (clients instanceof UsageHistoryMappingError) throw clients;
    return assembleHistory({
      period: span,
      window,
      budget,
      groups,
      servedBy,
      clientBreakdown: clients,
      tokens: await tokens,
    });
  }

  /*
   * H1 and H3 as figures, each part from its separate queries when its page is
   * full. Those of H3 need the listed roots, so they go out with the per-day
   * queries when H1 is full too. Without a root listed by name no model is
   * served, so a failed H3 then changes nothing.
   */
  private async readGroupsAndModels(
    request: HistoryRequest,
    groupsBody: StructuredQueryResultDto,
    models: PromiseSettledResult<StructuredQueryResultDto> | undefined,
  ): Promise<{ groups: GroupFigures; servedBy?: ServedByRows }> {
    const { window, budget, source } = request;
    const dates = new Set(window.dates);
    const areGroupsFull = isFullCombinedPage(groupsBody);
    const areModelsFull =
      models?.status === 'fulfilled' && isFullCombinedPage(models.value);
    if (areGroupsFull) this.logFullPage(request, 'day and group');
    if (areModelsFull) this.logFullPage(request, 'root and deployment');

    const rows = areGroupsFull
      ? await this.querySeparateRows(request, areModelsFull)
      : undefined;
    const groups =
      rows === undefined
        ? combineDailyGroups(groupsBody, dates, budget, source)
        : mapSeparateGroups(rows, dates, budget, source);
    const names = namesOf(groups.top);
    if (models === undefined || names.size === 0) return { groups };
    if (models.status === 'rejected') throw models.reason;
    if (!areModelsFull) {
      return { groups, servedBy: selectServedModels(models.value, names) };
    }
    const servedByBody =
      rows?.servedBy ??
      (await this.runQuery(
        request,
        buildServedByQuery(window, [...names], budget, source),
      ));
    return { groups, servedBy: mapServedBy(servedByBody, names) };
  }

  /*
   * One line when a combined page is full and the separate queries answer for it.
   * At `log`, the production default: the request then costs up to twelve calls.
   */
  private logFullPage({ subject }: HistoryRequest, keys: string): void {
    this.logger.log(
      `${subject}: the combined query by ${keys} fills its page, its part is read with separate queries`,
    );
  }

  /*
   * The required separate queries: the daily totals and the model ranking, then,
   * sent together, the per-day split of the ranked top groups, in a root
   * breakdown the per-day rows without a root, and, when asked for, the models
   * that served the top roots.
   */
  private async querySeparateRows(
    request: HistoryRequest,
    shouldReadServedBy: boolean,
  ): Promise<SeparateRows> {
    const { window, budget, source } = request;
    const [dailyTotals, ranking] = await Promise.all([
      this.runQuery(request, buildDailyTotalsQuery(window, budget, source)),
      this.runQuery(request, buildModelRankingQuery(window, budget, source)),
    ]);
    request.hasAcceptedOwnRows = true;
    const ranked = rankDeployments(ranking, budget, source);
    const topNames = [...namesOf(selectTopDeployments(ranked, budget, source))];
    const [dailyTopModels, dailyUnattributed, servedBy] = await Promise.all([
      topNames.length > 0
        ? this.runQuery(
            request,
            buildDailyTopModelsQuery(window, topNames, budget, source),
          )
        : undefined,
      needsUnattributedQuery(ranked, budget, source)
        ? this.runQuery(
            request,
            buildDailyUnattributedQuery(window, budget, source),
          )
        : undefined,
      shouldReadServedBy && topNames.length > 0
        ? this.runQuery(
            request,
            buildServedByQuery(window, topNames, budget, source),
          )
        : undefined,
    ]);
    return { dailyTotals, ranked, dailyTopModels, dailyUnattributed, servedBy };
  }

  /* The log path's schema discovery; never rejects, a failure is in `error`. */
  private async readLogSchema(
    request: HistoryRequest,
  ): Promise<SchemaDiscovery> {
    try {
      return discoverUsageSchema(
        await request.limiter.run(() =>
          readUsageSchema(this.analytics, request.accessToken),
        ),
        request.budget,
      );
    } catch (error) {
      return {
        exposed: false,
        missingBudgetColumns: request.budget
          ? [...budgetFields(request.budget)]
          : [],
        rootColumn: false,
        missingTokenColumns: [...TOKEN_FIELDS],
        error,
      };
    }
  }

  private runQuery(
    request: HistoryRequest,
    query: UsageQuery,
  ): Promise<StructuredQueryResultDto> {
    return request.limiter.run(() =>
      runUsageQuery(this.analytics, request.accessToken, query),
    );
  }

  /*
   * The optional client breakdown: the client split (Q4), mapped and ranked
   * once here, then its per-day split (Q8) of the listed client types. Never
   * rejects: it resolves to undefined (and logs why) when discovery failed,
   * the field is absent or either query failed, so `byClient` and
   * `daily[].byClient` are left out together; and to the mapping error of a
   * malformed Q4 row, which its caller rethrows, so the history is
   * unavailable as for any malformed row
   * (openspec/changes/archive/2026-12-10-add-daily-usage-groups/design.md, D3).
   */
  private async queryClientBreakdown(
    request: HistoryRequest,
    discovery: Promise<SchemaDiscovery>,
  ): Promise<
    UsageClientBreakdownSources | UsageHistoryMappingError | undefined
  > {
    const { exposed, error } = await discovery;
    if (error !== undefined) {
      this.logger.warn(
        `${request.subject}: client breakdown omitted, schema discovery failed: ${describeAnalyticsOutcome(error)}`,
      );
      return undefined;
    }
    return exposed ? this.querySeparateClients(request) : undefined;
  }

  /* Q4, then Q8, once the client field is known to be listed. */
  private async querySeparateClients(
    request: HistoryRequest,
  ): Promise<
    UsageClientBreakdownSources | UsageHistoryMappingError | undefined
  > {
    const { subject, window, budget, source } = request;
    let clientSplit: StructuredQueryResultDto;
    try {
      clientSplit = await this.runQuery(
        request,
        buildClientSplitQuery(window, budget, source),
      );
    } catch (queryError) {
      this.logger.warn(
        `${subject}: client breakdown omitted, its query failed: ${describeAnalyticsOutcome(queryError)}`,
      );
      return undefined;
    }
    let byClient: UsageHistoryClientEntryDto[];
    try {
      byClient = mapClientSplit(clientSplit);
    } catch (mappingError) {
      return mappingError instanceof UsageHistoryMappingError
        ? mappingError
        : new UsageHistoryMappingError('The client split could not be read');
    }
    const top = selectTopClients(byClient);
    if (top.listed.length === 0) return { byClient, top };
    try {
      return {
        byClient,
        top,
        dailyClientSplit: await this.runQuery(
          request,
          buildDailyClientSplitQuery(window, top.listed, budget, source),
        ),
      };
    } catch (queryError) {
      this.logger.warn(
        `${subject}: client breakdown omitted, its per-day query failed: ${describeAnalyticsOutcome(queryError)}`,
      );
      return undefined;
    }
  }

  /*
   * The optional client breakdown on the rollup: one query by day and client
   * type (H2), or Q4 and Q8 when its page is full. It ends as
   * queryClientBreakdown does: never rejected, undefined when a query failed,
   * the mapping error of a malformed row.
   */
  private async queryCombinedClients(
    request: HistoryRequest,
    discovery: Promise<SchemaDiscovery>,
  ): Promise<ClientBreakdown | UsageHistoryMappingError | undefined> {
    const { subject, window, budget } = request;
    const { exposed } = await discovery;
    if (!exposed) return undefined;
    let body: StructuredQueryResultDto;
    try {
      body = await this.runQuery(
        request,
        buildDailyClientsQuery(window, budget),
      );
    } catch (queryError) {
      this.logger.warn(
        `${subject}: client breakdown omitted, its query failed: ${describeAnalyticsOutcome(queryError)}`,
      );
      return undefined;
    }
    try {
      const dates = new Set(window.dates);
      if (!isFullCombinedPage(body)) return combineDailyClients(body, dates);
      this.logFullPage(request, 'day and client type');
      const sources = await this.querySeparateClients(request);
      return sources === undefined ||
        sources instanceof UsageHistoryMappingError
        ? sources
        : mapClientBreakdown(sources, dates);
    } catch (mappingError) {
      return mappingError instanceof UsageHistoryMappingError
        ? mappingError
        : new UsageHistoryMappingError('The client rows could not be read');
    }
  }

  /*
   * The optional token totals: never rejects, resolving to undefined (and
   * logging one warn) when discovery failed, a token column is hidden from
   * the caller, the query failed or its row is malformed. The row is mapped
   * here, not in buildAvailableHistory, so that no token outcome can make the
   * history unavailable.
   */
  private async queryTokenTotals(
    request: HistoryRequest,
    discovery: Promise<SchemaDiscovery>,
  ): Promise<UsageTokens | undefined> {
    const { subject, window, budget, source } = request;
    const { missingTokenColumns, error } = await discovery;
    if (error !== undefined) {
      this.logger.warn(
        `${subject}: tokens omitted, schema discovery failed: ${describeAnalyticsOutcome(error)}`,
      );
      return undefined;
    }
    if (missingTokenColumns.length > 0) {
      this.logger.warn(
        `${subject}: tokens omitted, the caller's DIAL Analytics schema of ` +
          `${source.entity} does not list ${missingTokenColumns.join(', ')}; add them to the ` +
          'columns allowlist of its `*` grant to read the token totals',
      );
      return undefined;
    }
    try {
      return mapTokenTotals(
        await this.runQuery(
          request,
          buildTokenTotalsQuery(window, budget, source),
        ),
      );
    } catch (queryError) {
      const cause =
        queryError instanceof UsageHistoryMappingError
          ? 'its response was malformed'
          : `its query failed: ${describeAnalyticsOutcome(queryError)}`;
      this.logger.warn(`${subject}: tokens omitted, ${cause}`);
      return undefined;
    }
  }
}
