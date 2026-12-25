import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UsageHistoryBudgetBreakdown } from '../types/usage-history-budget-breakdown';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageHistoryUnavailableReason } from '../types/usage-history-unavailable-reason';
import { UsageHistoryWindowKind } from '../types/usage-history-window-kind';

const SPEND_DESCRIPTION =
  'Spend in USD, rounded to 6 decimal places (half away from zero). For the whole history, summed ' +
  "from the root span's chain-inclusive price: a call to an application includes the models it " +
  'called; when the history is read from the DIAL Analytics hourly rollup, from the own price of ' +
  'every call of the chain. Narrowed to a budget, summed from the own price of the model calls that ' +
  'budget paid for.';

const REQUESTS_SCOPE =
  'Failed requests count. For the whole history, every user request that reached a deployment counts ' +
  'once (root spans only), one that spending limits refused and an MCP or feature call included; ' +
  'narrowed to a budget, every model call the budget paid for, so a refused call does not count. A request ' +
  'without a price (a failed one, or a call to a model without pricing) adds no spend.';

export class UsageHistoryBudgetDto {
  @ApiPropertyOptional({
    description:
      'Instance id of the budget the history is narrowed to. Sent exactly when the request named ' +
      '`budget`, without `costObject` and `policy`.',
    example: 'engineering/alice',
  })
  budget?: string;

  @ApiPropertyOptional({
    description:
      'Cost object of the budget the history is narrowed to. Always sent when the request named ' +
      '`costObject` and `policy`, never when it named `budget`.',
    example: 'engineering',
  })
  costObject?: string;

  @ApiPropertyOptional({
    description:
      'Policy of the budget the history is narrowed to. Sent exactly when `costObject` is.',
    example: 'policies/company/pro',
  })
  policy?: string;

  @ApiPropertyOptional({
    enum: UsageHistoryBudgetBreakdown,
    enumName: 'UsageHistoryBudgetBreakdown',
    description:
      "How the budget's paid model calls are grouped, from the server setting " +
      'ANALYTICS_BUDGET_BREAKDOWN. `model`: `byModel` names the model that served each call. ' +
      '`root`: `byModel` names the deployment or route the user called (`root_deployment`), and ' +
      '`unattributed` holds the calls whose rows have no root. `root_nested`: as `root`, and ' +
      'every named root lists the models that served it in `servedBy`. Always sent by this ' +
      'server for a budget; optional so that a client also reads a server without it.',
    example: UsageHistoryBudgetBreakdown.RootNested,
  })
  breakdown?: UsageHistoryBudgetBreakdown;
}

export class UsageHistoryWindowDto {
  @ApiPropertyOptional({
    enum: UsageHistoryPeriod,
    enumName: 'UsageHistoryPeriod',
    description:
      'The requested period; present exactly when the request named `period`.',
  })
  name?: UsageHistoryPeriod;

  @ApiPropertyOptional({
    enum: UsageHistoryWindowKind,
    enumName: 'UsageHistoryWindowKind',
    description:
      '`range`; present exactly when the request named `from` and `to`, instead of `name`.',
  })
  kind?: UsageHistoryWindowKind;

  @ApiProperty({
    description:
      'Inclusive window start: 00:00:00.000Z of the current UTC day, ISO week Monday, or month ' +
      '1st, or of the requested `from`.',
    example: '2026-11-01T00:00:00.000Z',
  })
  from!: string;

  @ApiProperty({
    description:
      'Exclusive window end: the request time, or, for a range that ended before the current UTC ' +
      'date, the 00:00:00.000Z after its last date (the `to` parameter, which is inclusive).',
    example: '2026-11-18T14:05:09.120Z',
  })
  to!: string;
}

export class UsageHistoryTotalsDto {
  @ApiProperty({ description: SPEND_DESCRIPTION, example: 1.234568 })
  spend!: number;

  @ApiProperty({
    description: `Number in the window. ${REQUESTS_SCOPE}`,
    example: 42,
  })
  requests!: number;
}

const TOKENS_SCOPE =
  "Summed over the caller's priced model calls of the window (rows with a `deployment_price`) " +
  'at every depth of the call chain, whatever their DIAL Analytics `event_kind`, so Anthropic ' +
  'Messages and OpenAI Responses calls count: unlike `totals`, it includes the model calls an ' +
  "application made. Embedding calls add 0. An application's own row, failed and refused " +
  'calls, and calls to a model without pricing carry no price and add nothing. Narrowed to a budget, ' +
  "only that budget's priced paid calls.";

export class UsageHistoryTokensDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      `Prompt (input) tokens. ${TOKENS_SCOPE} DIAL Core accounts them the OpenAI way: this ` +
      'number includes `cached` and `cacheCreation`, so `cached / prompt` is the cache hit rate. ' +
      'Rows whose provider reported no cache counters add only to this number, so that rate is ' +
      'a lower bound.',
    example: 182400,
  })
  prompt!: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Prompt tokens the provider served from its cache (cache reads), a part of `prompt`. A row ' +
      'whose provider reported no cache counters adds 0.',
    example: 121600,
  })
  cached!: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Prompt tokens the provider wrote to its cache (cache writes), a part of `prompt`. A row ' +
      'whose provider reported no cache counters adds 0, and rows written by DIAL Core older ' +
      'than 0.47 never report it.',
    example: 9800,
  })
  cacheCreation!: number;
}

export class UsageHistoryDailyEntryDto {
  @ApiProperty({
    description: 'UTC calendar date, `YYYY-MM-DD`.',
    example: '2026-11-02',
  })
  date!: string;

  @ApiProperty({ description: SPEND_DESCRIPTION, example: 1 })
  spend!: number;

  @ApiProperty({
    description: `Number on that date. ${REQUESTS_SCOPE}`,
    example: 30,
  })
  requests!: number;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description:
      "That date's spend per entry, keyed by the `deployment` names of the top-level `byModel` " +
      '(including `other` and `unattributed`). Keys with no spend and no requests on that date are ' +
      'omitted, so a date without usage has an empty object.',
    example: { 'gpt-4o': 0.9, 'my-app': 0.1 },
  })
  byModel!: Record<string, number>;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'number' },
    description:
      "That date's spend per client type, present exactly when the top-level `byClient` is. Keyed by " +
      'the `client` names of the top-level `byClient` when it lists at most 10; otherwise by its first ' +
      '10 names other than `other` (fewer when a client without spend would take the place of a paid ' +
      '`other`), plus `other` for the rest of the spend of that date, the ' +
      "enrichment's own `other` label included. Keys with no spend and no requests on that date are " +
      'omitted, so a date without usage has an empty object.',
    example: { chat: 0.9, claudecode: 0.1 },
  })
  byClient?: Record<string, number>;
}

export class UsageHistoryServedByEntryDto {
  @ApiProperty({
    description:
      "Model that served the root's paid calls, or `other` for the difference when the " +
      'served-by read of the window returned its limit of 1000 (root, model) pairs.',
    example: 'gpt-4o',
  })
  deployment!: string;

  @ApiProperty({ description: SPEND_DESCRIPTION, example: 0.8 })
  spend!: number;

  @ApiProperty({
    description:
      'Number of model calls the budget paid for, of this model under the root.',
    example: 30,
  })
  requests!: number;
}

export class UsageHistoryModelEntryDto {
  @ApiProperty({
    description:
      'For the whole history: the root deployment the user called. Narrowed to a budget with `breakdown` ' +
      '`model`: the model the budget paid for. With `breakdown` `root` or `root_nested`: the ' +
      "deployment or route the user called (DIAL Core's `root_deployment`). Reserved names: " +
      '`other` holds the remainder beyond the top 10 by spend; `unattributed` (a budget with a root ' +
      'breakdown, or the whole history read from the hourly rollup; always last) holds the calls ' +
      'whose rows carry no root, for example rows written before DIAL Core recorded it. In a root ' +
      'breakdown, and in the whole history read from the hourly rollup, a real root named `other` ' +
      'or `unattributed` is never listed by name: it is counted in `other`, so both names always ' +
      'mean the remainder and the calls without a root.',
    example: 'gpt-4o',
  })
  deployment!: string;

  @ApiProperty({ description: SPEND_DESCRIPTION, example: 1.134568 })
  spend!: number;

  @ApiProperty({
    description:
      `Number for this entry. ${REQUESTS_SCOPE} With a root breakdown, the paid model calls ` +
      'under this root, wherever they sit in its call chain.',
    example: 39,
  })
  requests!: number;

  @ApiPropertyOptional({
    type: () => [UsageHistoryServedByEntryDto],
    description:
      'Present only when narrowed to a budget with `breakdown` `root_nested`, on every named root (never on ' +
      '`other` or `unattributed`). The models that served the paid calls of this root in the ' +
      'window, by spend descending, then requests descending, then name. Their exact spend and ' +
      "requests sum to this entry's, except for paid calls that become visible between the two DIAL " +
      'Analytics reads, which can make them sum slightly above it or, on the hourly rollup, below ' +
      'it. Each spend is rounded on its ' +
      "own, so the rounded values may differ from this entry's by up to 0.0000005 each. When the " +
      'served-by read returns its limit of 1000 (root, model) pairs, the lowest-spend pairs may be ' +
      'cut, and a final `other` entry holds what the listed models leave of this entry.',
  })
  servedBy?: UsageHistoryServedByEntryDto[];
}

export class UsageHistoryClientEntryDto {
  @ApiProperty({
    description:
      "Client type from DIAL Analytics' `usage_client_identity` enrichment (for example `chat`, " +
      '`claudecode`, `claudedesktop`, `codex`, `opencode`, `dialcli`, `other`), or `unknown` when ' +
      'the enrichment has no value for the request.',
    example: 'chat',
  })
  client!: string;

  @ApiProperty({ description: SPEND_DESCRIPTION, example: 1 })
  spend!: number;

  @ApiProperty({
    description: `Number from this client. ${REQUESTS_SCOPE}`,
    example: 35,
  })
  requests!: number;
}

/**
 * `GET /user/usage/history` response. One flattened schema with a required
 * `available` flag, because OpenAPI 3.0 cannot discriminate a `oneOf` on a
 * boolean (see openspec/changes/archive/2026-11-20-add-user-usage-history-api/design.md, D7).
 */
export class UserUsageHistoryResponseDto {
  @ApiProperty({
    description:
      'Whether DIAL Analytics answered. `true`: `period`, `currency`, `totals`, `daily` and ' +
      '`byModel` are present (and `byClient` and every `daily[].byClient` when the client-identity ' +
      'enrichment is available, ' +
      '`latestRequestAt` when the window has a counted row and the history is read from the usage ' +
      'log, `tokens` when the token totals were read). `false`: only `reason` is present.',
    example: true,
  })
  available!: boolean;

  @ApiPropertyOptional({
    enum: UsageHistoryUnavailableReason,
    enumName: 'UsageHistoryUnavailableReason',
    description:
      'Present only when `available` is `false`. `not_configured`: ANALYTICS_URL is unset. ' +
      "`forbidden`: DIAL Analytics refused the caller's token, the caller cannot read the usage " +
      'log, or DIAL Analytics cannot run the own-rows filter (no query caller values, or `user_hash` ' +
      'hidden from the caller). `unavailable`: timeout, ' +
      'network error, server error, or, for a budget in a root breakdown, a caller schema of ' +
      'the usage log without `root_deployment` (needs DIAL Analytics 0.24). ' +
      "`budget_unsupported`: a budget was requested, but the caller's DIAL Analytics schema of the " +
      'usage log does not list its columns. The `budget` parameter also needs `budget_assignment`, so ' +
      '`costObject` with `policy` can still be available when it is not.',
  })
  reason?: UsageHistoryUnavailableReason;

  @ApiPropertyOptional({
    type: () => UsageHistoryBudgetDto,
    description:
      'Present only when `available` is `true` and the request named a budget: every figure is ' +
      "then that budget's, from the model calls it paid for, grouped as `breakdown` says. Rows " +
      'written before DIAL Core logged the charged budget carry none and are not counted.',
  })
  budget?: UsageHistoryBudgetDto;

  @ApiPropertyOptional({
    type: () => UsageHistoryWindowDto,
    description:
      'Present only when `available` is `true`. The half-open window `[from, to)`.',
  })
  period?: UsageHistoryWindowDto;

  @ApiPropertyOptional({
    format: 'date-time',
    description:
      'Present only when `available` is `true` and the window has a counted row: the `request_time` ' +
      'of the latest row that `totals` counts, in the same scope (for the whole history the latest user ' +
      'request, narrowed to a budget the latest model call it paid for), failed or not, ISO-8601 UTC with ' +
      'milliseconds. It is the time of the latest counted request, not an ingest watermark: DIAL ' +
      'Analytics stores a call minutes after it is made (usually 1 to 11, rarely up to a day), so ' +
      'calls newer than this may exist and appear on a later request. Absent when no row is counted, ' +
      'and when the history is read from the hourly rollup, which keeps no request times.',
    example: '2026-11-18T13:52:17.204Z',
  })
  latestRequestAt?: string;

  @ApiPropertyOptional({
    description:
      'Present only when `available` is `true`. Always `USD`: DIAL Analytics prices carry no currency.',
    example: 'USD',
  })
  currency?: string;

  @ApiPropertyOptional({
    type: () => UsageHistoryTotalsDto,
    description:
      'Present only when `available` is `true`. Spend and requests of the whole window.',
  })
  totals?: UsageHistoryTotalsDto;

  @ApiPropertyOptional({
    type: () => UsageHistoryTokensDto,
    description:
      "Present only when `available` is `true` and the token totals were read: the caller's DIAL " +
      'Analytics schema of the usage log lists `prompt_tokens`, `cached_prompt_tokens`, ' +
      '`cache_creation_tokens`, `event_kind` and `deployment_price`, and their query succeeded. ' +
      'Otherwise absent, not zero-filled; the other fields do not depend on it. Application rows, ' +
      "failed and refused calls, and calls to a model without pricing add nothing, so an application's " +
      'own usage report is not counted on top of its models.',
  })
  tokens?: UsageHistoryTokensDto;

  @ApiPropertyOptional({
    type: () => [UsageHistoryDailyEntryDto],
    description:
      'Present only when `available` is `true`. One entry per UTC date of the window, ascending, ' +
      'zero-filled.',
  })
  daily?: UsageHistoryDailyEntryDto[];

  @ApiPropertyOptional({
    type: () => [UsageHistoryModelEntryDto],
    description:
      'Present only when `available` is `true`. Root deployments by spend descending, at most 10, ' +
      'followed by one `other` entry with the remainder when more than 10 have usage, then, when ' +
      'the history is read from the hourly rollup, `unattributed` for calls without a root. When the ' +
      'request named a budget, the entries are the models whose calls that budget paid for, ' +
      'including models called by an application or other deployment (`breakdown` `model`), or ' +
      'the deployments or routes the user called (`root`, `root_nested`), then `other`, then ' +
      '`unattributed` for paid calls without a root.',
  })
  byModel?: UsageHistoryModelEntryDto[];

  @ApiPropertyOptional({
    type: () => [UsageHistoryClientEntryDto],
    description:
      'Present only when `available` is `true` and DIAL Analytics exposes the client-identity ' +
      'enrichment to the caller; absent (not empty) otherwise. Sorted by spend descending. When the ' +
      'request named a budget, each paid model call is classified from its own request headers, so a ' +
      "model call made by an application may count toward that application's client rather than " +
      'the client the user called the application from.',
  })
  byClient?: UsageHistoryClientEntryDto[];
}
