import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  SESSION_PAGE_MAX,
  SESSION_PAGE_SIZE,
} from '../queries/usage-history.queries';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageSessionsSort } from '../types/usage-sessions-sort';
import { SESSIONS_CURSOR_MAX_LENGTH } from '../usage-sessions-cursor';
import { BUDGET_KEY_MAX_LENGTH } from './get-user-usage-history-query.dto';
import { IsNotCombinedWith } from './is-not-combined-with.validator';
import { IsUsageDate, USAGE_DATE_PATTERN } from './usage-date.validator';
import {
  IsUsageSessionsCursor,
  IsUsageSessionsPageSize,
} from './usage-sessions-paging.validator';

/* `costObject` and `policy` are validated as soon as either is present, so one alone is a 400. */
const hasBudget = (query: GetUserUsageSessionsQueryDto): boolean =>
  query.costObject !== undefined || query.policy !== undefined;

/*
 * Only a string of digits becomes a number, so `1.5`, `abc`, an empty value
 * and a repeated parameter all stay non-integers and fail the page-size check.
 */
const toPageSize = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && /^\d{1,4}$/.test(value) ? Number(value) : value;

/**
 * Query of `GET /user/usage/sessions`: exactly one of the period and the date
 * naming the window, optionally one budget (`budget`, or `costObject` with
 * `policy`) to narrow the sessions to, validated exactly as on `GET /user/usage/history`,
 * and the paging parameters `cursor`, `limit` and `sort`
 * (openspec/changes/archive/2026-12-22-add-usage-sessions-paging/design.md, D5).
 * The global validation pipe rejects every other parameter, so there is no
 * search, title filter or offset input.
 */
export class GetUserUsageSessionsQueryDto {
  @ApiPropertyOptional({
    description:
      'Calendar period, in UTC: `today` is the current day, `week` the current ISO week ' +
      '(Monday start) and `month` the current month, each from its start to the request time. ' +
      'Required unless `date` is given; cannot be combined with `date`.',
    enum: UsageHistoryPeriod,
    enumName: 'UsageHistoryPeriod',
    example: UsageHistoryPeriod.Week,
  })
  /* Validated when present, and when `date` is absent, so a request with neither is a 400. */
  @ValidateIf(
    (query: GetUserUsageSessionsQueryDto) =>
      query.period !== undefined || query.date === undefined,
  )
  @IsEnum(UsageHistoryPeriod)
  period?: UsageHistoryPeriod;

  @ApiPropertyOptional({
    description:
      'One UTC calendar date, `YYYY-MM-DD`, from the first day of the previous UTC month through ' +
      'the current UTC date: the window runs from its 00:00:00.000Z to the next one, or to the ' +
      'request time for the current date, and every figure counts only that date. Cannot be ' +
      'combined with `period`.',
    type: String,
    pattern: USAGE_DATE_PATTERN.source,
    example: '2026-12-09',
  })
  @ValidateIf((query: GetUserUsageSessionsQueryDto) => query.date !== undefined)
  @IsString()
  @Matches(USAGE_DATE_PATTERN, { message: 'date must be written YYYY-MM-DD' })
  @IsUsageDate()
  @IsNotCombinedWith('period')
  date?: string;

  @ApiPropertyOptional({
    description:
      'Cost object of the budget to narrow the sessions to, as `costObject` of a `budgets` entry ' +
      'of `GET /user/limits`. Requires `policy`.',
    example: 'engineering',
    maxLength: BUDGET_KEY_MAX_LENGTH,
  })
  @ValidateIf(hasBudget)
  @IsString()
  @IsNotEmpty()
  @MaxLength(BUDGET_KEY_MAX_LENGTH)
  costObject?: string;

  @ApiPropertyOptional({
    description:
      'Policy of the budget to narrow the sessions to, as `policy` of a `budgets` entry of ' +
      '`GET /user/limits`. Requires `costObject`.',
    example: 'policies/company/pro',
    maxLength: BUDGET_KEY_MAX_LENGTH,
  })
  @ValidateIf(hasBudget)
  @IsString()
  @IsNotEmpty()
  @MaxLength(BUDGET_KEY_MAX_LENGTH)
  policy?: string;

  @ApiPropertyOptional({
    description:
      'Instance id of the budget to narrow the sessions to, as `budget` of a `budgets` entry of ' +
      '`GET /user/budgets`. It stays the same when the assignment behind the budget is pointed at ' +
      'another policy, so the sessions keep the calls made before the change. Cannot be combined ' +
      'with `costObject` or `policy`.',
    example: 'engineering/alice',
    maxLength: BUDGET_KEY_MAX_LENGTH,
  })
  @ValidateIf(
    (query: GetUserUsageSessionsQueryDto) => query.budget !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(BUDGET_KEY_MAX_LENGTH)
  @IsNotCombinedWith('costObject')
  @IsNotCombinedWith('policy')
  budget?: string;

  @ApiPropertyOptional({
    description:
      `Sessions per page, from 1 to ${SESSION_PAGE_MAX}; ${SESSION_PAGE_SIZE} when omitted. ` +
      '`truncated` and `nextCursor` say whether the window has more sessions after the page.',
    type: 'integer',
    minimum: 1,
    maximum: SESSION_PAGE_MAX,
    default: SESSION_PAGE_SIZE,
    example: SESSION_PAGE_SIZE,
  })
  @ValidateIf(
    (query: GetUserUsageSessionsQueryDto) => query.limit !== undefined,
  )
  @Transform(toPageSize)
  /* One check, one message, whatever is wrong with the value. */
  @IsUsageSessionsPageSize()
  limit?: number;

  @ApiPropertyOptional({
    description:
      'Order of the sessions over the whole window, before the page is cut: by the latest ' +
      'request (`latest_*`), the spend (`spend_*`) or the model calls (`requests_*`), descending ' +
      'or ascending. Sessions with equal keys are ordered by `id`, ascending. A session without ' +
      'a priced call ranks with spend `0`. `latest_desc` when omitted. There is no duration sort: ' +
      'DIAL Analytics cannot subtract timestamps.',
    enum: UsageSessionsSort,
    enumName: 'UsageSessionsSort',
    default: UsageSessionsSort.LatestDesc,
    example: UsageSessionsSort.SpendDesc,
  })
  @ValidateIf((query: GetUserUsageSessionsQueryDto) => query.sort !== undefined)
  @IsEnum(UsageSessionsSort)
  sort?: UsageSessionsSort;

  @ApiPropertyOptional({
    description:
      '`nextCursor` of the previous page, to read the page after it. Send it with the same ' +
      '`period` or `date`, budget and `sort` as that page; `limit` may change. The cursor is ' +
      "opaque; it keeps the first page's window end, so every later page reads the same window, " +
      'and a later page leaves out `totals`, `withoutSession` and `daily`. A malformed cursor, ' +
      'or one of another window (a week or month that has rolled over included), budget or ' +
      'sort, is a `400`.',
    type: String,
    pattern: '^[A-Za-z0-9_-]+$',
    maxLength: SESSIONS_CURSOR_MAX_LENGTH,
    example: 'eyJ2IjoxLCJoIjoi',
  })
  @ValidateIf(
    (query: GetUserUsageSessionsQueryDto) => query.cursor !== undefined,
  )
  /* One check, one message: the decoder also refuses a non-string and any other character. */
  @IsUsageSessionsCursor()
  cursor?: string;
}
