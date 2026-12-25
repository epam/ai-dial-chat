import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsUnavailableReason } from '../types/usage-sessions-unavailable-reason';
import { USAGE_DATE_PATTERN } from '../usage-period';

/*
 * The response of `GET /user/usage/sessions`. See
 * openspec/changes/archive/2026-12-03-add-usage-sessions-api/design.md (D9).
 */

const COUNTED_ROWS =
  "Counted rows are the caller's model calls of the window at every depth of the call chain, with " +
  'a session id from the `usage_client_identity` enrichment of DIAL Analytics: calls with a ' +
  '`deployment_price` or a budget outcome, and chat-completions, Messages, Responses or embedding ' +
  'calls that failed outside an application, the rule of the `user_sessions_daily` rollup. Narrowed ' +
  'to a budget, the calls that budget paid for, failed ones included. Application, router, MCP, ' +
  'route and token-count rows are not model calls and are not counted. Every figure comes from the ' +
  "`user_sessions_daily` rollup when the caller's DIAL Analytics schema of it lists the request's " +
  'columns, and from the usage log otherwise. The rollup does not count a priced call without a ' +
  'budget outcome whose `event_kind` is neither `llm_call` nor `embedding` (Messages and Responses ' +
  "calls ingested before DIAL Analytics 0.24.0) as a request or a turn. When the caller's schema " +
  'of the usage log does not list `event_kind`, `success`, `deployment` or `budget_outcome`, the ' +
  'usage log counts no failed call without a price, nor, without `budget_outcome`, a refused one.';

const SPEND_DESCRIPTION =
  'Spend in USD, the sum of `deployment_price` over the counted rows, rounded on its own to 6 ' +
  'decimal places (half away from zero). Without a budget it can differ from the usage history, ' +
  "which sums root spans' chain-inclusive `total_price`.";

const REQUESTS_DESCRIPTION =
  'Number of counted rows: model calls, including those an application or router made, ' +
  'embedding calls, and failed and refused calls, which add no spend. The usage history counts a ' +
  'user request to an application once; here each model call it made counts.';

const TURNS_DESCRIPTION =
  'Number of distinct turns (`trace_id`) with a counted row.';

/**
 * The window of a sessions response: the period or the one date the request
 * named, and its bounds. Its own schema: the history's
 * `UsageHistoryWindowDto` has a range of dates instead of one date.
 */
export class UsageSessionsWindowDto {
  @ApiPropertyOptional({
    enum: UsageHistoryPeriod,
    enumName: 'UsageHistoryPeriod',
    description:
      'The requested period; present exactly when the request named `period`.',
  })
  name?: UsageHistoryPeriod;

  @ApiPropertyOptional({
    type: String,
    pattern: USAGE_DATE_PATTERN.source,
    description:
      'The requested UTC calendar date, `YYYY-MM-DD`; present exactly when the request named `date`.',
    example: '2026-12-09',
  })
  date?: string;

  @ApiProperty({
    description:
      'Inclusive window start: 00:00:00.000Z of the current UTC day, ISO week Monday or month ' +
      '1st, or of the requested date.',
    example: '2026-12-09T00:00:00.000Z',
  })
  from!: string;

  @ApiProperty({
    description:
      'Exclusive window end: the request time, or the next 00:00:00.000Z for a date before the ' +
      'current one.',
    example: '2026-12-10T00:00:00.000Z',
  })
  to!: string;
}

export class UsageSessionsBudgetDto {
  @ApiPropertyOptional({
    description:
      'Instance id of the budget the sessions are narrowed to. Sent exactly when the request named ' +
      '`budget`, without `costObject` and `policy`.',
    example: 'engineering/alice',
  })
  budget?: string;

  @ApiPropertyOptional({
    description:
      'Cost object of the budget the sessions are narrowed to. Always sent when the request named ' +
      '`costObject` and `policy`, never when it named `budget`.',
    example: 'engineering',
  })
  costObject?: string;

  @ApiPropertyOptional({
    description:
      'Policy of the budget the sessions are narrowed to. Sent exactly when `costObject` is.',
    example: 'policies/company/pro',
  })
  policy?: string;
}

export class UsageSessionsTotalsDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Number of distinct sessions of the window, every session and not only the listed page.',
    example: 3,
  })
  sessions!: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: `${TURNS_DESCRIPTION} Over every session of the window.`,
    example: 41,
  })
  turns!: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: `${REQUESTS_DESCRIPTION} Over every session of the window.`,
    example: 118,
  })
  requests!: number;

  @ApiProperty({
    description: `${SPEND_DESCRIPTION} Over every session of the window.`,
    example: 4.183201,
  })
  spend!: number;
}

export class UsageSessionsWithoutSessionDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Number of counted model calls of the window, in the same scope, that have no session id: ' +
      'from clients that send no conversation or session id, model calls an application made ' +
      'below a coding-agent session (DIAL Core does not pass the harness header on), and calls ' +
      'ingested in the last minute or so, which the enrichment has not reached yet.',
    example: 6,
  })
  requests!: number;

  @ApiProperty({
    description:
      'Spend in USD of those calls, the sum of `deployment_price`, rounded to 6 decimal places.',
    example: 0.052,
  })
  spend!: number;
}

export class UsageSessionsDailyEntryDto {
  @ApiProperty({
    description: 'UTC calendar date, `YYYY-MM-DD`.',
    example: '2026-12-02',
  })
  date!: string;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Number of distinct sessions with a counted row on that date. A session active on two ' +
      'dates counts on both, so the entries can sum to more than `totals.sessions`.',
    example: 2,
  })
  sessions!: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description:
      'Time in sessions on that date, in milliseconds: for each session counted on that date, the ' +
      'time from its first to its last counted request on that date (pauses included), summed over ' +
      'those sessions. It covers every session of the window, not only the listed ones; a session ' +
      'active across midnight adds its span on each date, never the gap across midnight. Read from ' +
      'the rollup, the span covers every call other than MCP calls of the rollup rows the session ' +
      'counts, so it can be a little longer.',
    example: 8731698,
  })
  durationMs!: number;
}

export class UsageSessionEntryDto {
  @ApiProperty({
    description:
      "The client's own session id, as the `usage_client_identity` enrichment normalises it: the " +
      'DIAL conversation id for chat traffic, else the Claude Code, Codex or OpenCode session ' +
      'header. Id spaces differ per client: read it with `source` and `client`.',
    example: '2f6d1c3e-8a7b-4c19-9e55-0b1d2a3c4e5f',
  })
  id!: string;

  @ApiProperty({
    description:
      'Which field the id was taken from, as DIAL Analytics labels it (for example `chat_id`, ' +
      '`x-claude-code-session-id`, `thread-id`, `x-session-id`): the largest value over the ' +
      "session's rows, as the DIAL Analytics sessions rollup takes it.",
    example: 'x-claude-code-session-id',
  })
  source!: string;

  @ApiProperty({
    description:
      'Client type from the `usage_client_identity` enrichment (for example `chat`, `claudecode`, ' +
      '`claudedesktop`, `codex`, `opencode`, `dialcli`): the largest value over the ' +
      "session's rows, so a session whose hops are labelled `chat` and a harness reads as the " +
      'harness; `unknown` when the enrichment has no value. Read from the `user_sessions_daily` ' +
      'rollup, it is the largest client that started a chain (`root_client_type`): a nested call ' +
      'with a conversation id reads `chat`, or `scheduler` for a scheduled task.',
    example: 'claudecode',
  })
  client!: string;

  @ApiProperty({
    format: 'date-time',
    description:
      "`request_time` of the session's earliest counted row in the window, ISO-8601 UTC with " +
      'milliseconds. A session that started before the window (with `date`, before that date) ' +
      'starts here at its first request in the window. Read from the rollup, it is the earliest ' +
      'call other than an MCP call of the rollup rows the session counts, such as the own call of ' +
      'an application that shares a row with its model call, so it can be a little earlier.',
    example: '2026-12-02T08:11:03.120Z',
  })
  firstRequestAt!: string;

  @ApiProperty({
    format: 'date-time',
    description:
      "`request_time` of the session's latest counted row in the window (with `date`, on that " +
      'date), ISO-8601 UTC with milliseconds. The elapsed time is `lastRequestAt − firstRequestAt`. DIAL Analytics stores ' +
      'a call minutes after it is made, and the enrichment adds about a minute, so newer calls ' +
      'may exist; the rollup adds up to 5 minutes more. Read from the rollup, it is the latest ' +
      'call other than an MCP call of the rollup rows the session counts, so it can be a little later.',
    example: '2026-12-02T09:58:41.007Z',
  })
  lastRequestAt!: string;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: TURNS_DESCRIPTION,
    example: 27,
  })
  turns!: number;

  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: REQUESTS_DESCRIPTION,
    example: 96,
  })
  requests!: number;

  @ApiProperty({ description: SPEND_DESCRIPTION, example: 3.912 })
  spend!: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description:
      "Prompt (input) tokens of the session's priced rows other than embedding calls, including " +
      'the Anthropic Messages and OpenAI Responses calls of coding agents. DIAL Core accounts them ' +
      'the OpenAI way: this number includes `cachedPromptTokens`, so `cachedPromptTokens / ' +
      'promptTokens` is the cache hit rate, a lower bound when a provider reports no cache ' +
      'counters. Applications are not counted on top of their models. Present on every session ' +
      "only when the caller's DIAL Analytics schema of the source lists the token columns: " +
      '`prompt_tokens`, `cached_prompt_tokens` and `event_kind` on the usage log, ' +
      '`prompt_tokens` and `cached_prompt_tokens` on the `user_sessions_daily` rollup; absent ' +
      'otherwise, not zero-filled.',
    example: 2840000,
  })
  promptTokens?: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description:
      'Prompt tokens the provider served from its cache (cache reads), a part of `promptTokens`, ' +
      'over the same rows. A row whose provider reported no cache counters adds 0. Present ' +
      'exactly when `promptTokens` is.',
    example: 2556000,
  })
  cachedPromptTokens?: number;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 0,
    description:
      "Number of the caller's own MCP tool calls through DIAL in the window (with `date`, on that " +
      'date) that carried this ' +
      "session's id: DIAL Analytics rows with `event_kind` `mcp` and `mcp_method` `tools/call` " +
      '(on the `user_sessions_daily` rollup, the sum of its `mcp_tool_calls`), ' +
      'whatever their price. MCP protocol requests (`initialize`, `tools/list`, notifications) ' +
      'are not counted, and neither is a call whose request DIAL Analytics could not read the ' +
      'method from. MCP calls carry no budget, so this is never narrowed to one: a session ' +
      "can show tool calls that no budget paid for. Present on every session only when the caller's " +
      'DIAL Analytics schema of the source lists its columns (`event_kind` and `mcp_method` on the ' +
      'usage log, `mcp_tool_calls` on the rollup) and the count was read; absent otherwise, not ' +
      'zero-filled.',
    example: 14,
  })
  mcpCalls?: number;
}

/**
 * `GET /user/usage/sessions` response. One flattened schema with a required
 * `available` flag, as the other usage responses (see
 * openspec/changes/archive/2026-11-20-add-user-usage-history-api/design.md, D7).
 */
export class UserUsageSessionsResponseDto {
  @ApiProperty({
    description:
      'Whether DIAL Analytics answered. `true`: `period`, `currency`, `sessions` and `truncated` ' +
      'are present; `totals`, `withoutSession` and `daily` on a first page (a request without ' +
      '`cursor`); `nextCursor` when `truncated` is `true`; and `budget` when the request ' +
      'named one. `false`: only `reason` is present.',
    example: true,
  })
  available!: boolean;

  @ApiPropertyOptional({
    enum: UsageSessionsUnavailableReason,
    enumName: 'UsageSessionsUnavailableReason',
    description:
      'Present only when `available` is `false`. `not_configured`: ANALYTICS_URL is unset. ' +
      "`forbidden`: DIAL Analytics refused the caller's token, the caller cannot read the usage " +
      'log or the `user_sessions_daily` rollup it has, or DIAL Analytics cannot run the own-rows filter. `unavailable`: timeout, network ' +
      "error, server error or an unexpected response. `sessions_unsupported`: the caller's DIAL " +
      'Analytics schema of the usage log does not list the session columns (the recommended ' +
      "catalog's `usage_client_identity` enrichment and `trace_id`). `budget_unsupported`: a " +
      'budget was requested, but that schema does not list its columns. The `budget` parameter also needs ' +
      '`budget_assignment`, so `costObject` with `policy` can still be available when it is not.',
  })
  reason?: UsageSessionsUnavailableReason;

  @ApiPropertyOptional({
    type: () => UsageSessionsWindowDto,
    description:
      'Present only when `available` is `true`. The half-open window `[from, to)`, with `name` for ' +
      'a `period` request or `date` for a `date` request. Every figure counts only the rows of ' +
      'this window.',
  })
  period?: UsageSessionsWindowDto;

  @ApiPropertyOptional({
    type: () => UsageSessionsBudgetDto,
    description:
      'Present only when `available` is `true` and the request named a budget: every figure is ' +
      "then that budget's, from the model calls it paid for.",
  })
  budget?: UsageSessionsBudgetDto;

  @ApiPropertyOptional({
    description:
      'Present only when `available` is `true`. Always `USD`: DIAL Analytics prices carry no currency.',
    example: 'USD',
  })
  currency?: string;

  @ApiPropertyOptional({
    type: () => UsageSessionsTotalsDto,
    description: `Present only when \`available\` is \`true\` on a first page (a request without \`cursor\`). Every session of the window. ${COUNTED_ROWS}`,
  })
  totals?: UsageSessionsTotalsDto;

  @ApiPropertyOptional({
    type: () => UsageSessionsWithoutSessionDto,
    description:
      'Present only when `available` is `true` on a first page (a request without `cursor`). The ' +
      'counted model calls of the window that no session lists, so a client can say what the ' +
      'list leaves out.',
  })
  withoutSession?: UsageSessionsWithoutSessionDto;

  @ApiPropertyOptional({
    type: () => [UsageSessionsDailyEntryDto],
    description:
      'Present only when `available` is `true` on a first page (a request without `cursor`). One ' +
      'entry per UTC date of the window, ascending, zero-filled (exactly one with `date`); the ' +
      'busiest day is the entry with the most sessions.',
  })
  daily?: UsageSessionsDailyEntryDto[];

  @ApiPropertyOptional({
    type: () => [UsageSessionEntryDto],
    description:
      'Present only when `available` is `true`. At most `limit` sessions (100 by default) of the ' +
      'whole window in the order of `sort`: by default the latest `lastRequestAt` first, then by ' +
      "`id`. Every figure of a session counts only its rows of the window: with `date`, that date's, " +
      "so the sessions add up to the date's `totals`. There is no search, title filter or offset: " +
      'read `truncated` to know whether the page is partial.',
  })
  sessions?: UsageSessionEntryDto[];

  @ApiPropertyOptional({
    description:
      'Present only when `available` is `true`. Whether the window has more sessions after ' +
      "`sessions` in the order of `sort`; the first page's `totals` and `daily` cover them all.",
    example: false,
  })
  truncated?: boolean;

  @ApiPropertyOptional({
    description:
      'Present when `truncated` is `true`, unless the cursor would be longer than 8192 ' +
      'characters: the last listed session id takes about 6000 bytes of its UTF-8 (fewer where ' +
      'JSON escapes a character). Send it back as `cursor`, with the same `period` or `date`, ' +
      "budget and `sort`, to read the page after this one. Opaque: it keeps the first page's " +
      'window end, so every later page reads the same window. A walk lists every session of a ' +
      'window that no longer changes. While calls still arrive on the sessions rollup, a ' +
      'session whose key changes moves: in a descending sort it moves in front of the cursor ' +
      'and is skipped for the rest of the walk, in an ascending sort it can be listed twice. Key ' +
      'sessions by `id`, and read the first page again when the walk must be complete. A week or ' +
      'month that rolls over ends the walk (`400`).',
    example: 'eyJ2IjoxLCJoIjoi',
  })
  nextCursor?: string;
}
