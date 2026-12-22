import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { USAGE_RANGE_MAX_DATES } from '../usage-period';
import { IsNotCombinedWith } from './is-not-combined-with.validator';
import { IsUsageRangeEnd } from './is-usage-range-end.validator';
import { IsUsageDate, USAGE_DATE_PATTERN } from './usage-date.validator';

/** Longest accepted cost object, policy path or instance id; DIAL Core paths are far shorter. */
export const BUDGET_KEY_MAX_LENGTH = 1024;

/* `costObject` and `policy` are validated as soon as either is present, so one alone is a 400. */
const hasBudget = (query: GetUserUsageHistoryQueryDto): boolean =>
  query.costObject !== undefined || query.policy !== undefined;

/* `from` and `to` are validated as soon as either is present, so one alone is a 400. */
const hasRange = (query: GetUserUsageHistoryQueryDto): boolean =>
  query.from !== undefined || query.to !== undefined;

const RANGE_RULES =
  `The range holds at most ${USAGE_RANGE_MAX_DATES} dates, from the first day of the previous UTC month through the ` +
  'current UTC date. Cannot be combined with `period`.';

/**
 * Query of `GET /user/usage/history`: exactly one of the period and the range
 * of dates naming the window, and optionally one budget (`budget`, or
 * `costObject` with `policy`) to narrow the history to.
 */
export class GetUserUsageHistoryQueryDto {
  @ApiPropertyOptional({
    description:
      'Calendar period, in UTC: `today` is the current day, `week` the current ISO week ' +
      '(Monday start) and `month` the current month, each from its start to the request time. ' +
      'Required unless `from` and `to` are given; cannot be combined with them.',
    enum: UsageHistoryPeriod,
    enumName: 'UsageHistoryPeriod',
    example: UsageHistoryPeriod.Month,
  })
  /* Validated when present, and when there is no range, so a request with neither is a 400. */
  @ValidateIf(
    (query: GetUserUsageHistoryQueryDto) =>
      query.period !== undefined || !hasRange(query),
  )
  @IsEnum(UsageHistoryPeriod)
  period?: UsageHistoryPeriod;

  @ApiPropertyOptional({
    description:
      'First UTC calendar date of a range, `YYYY-MM-DD`, inclusive: the window starts at its ' +
      `00:00:00.000Z. Requires \`to\`. ${RANGE_RULES}`,
    type: String,
    pattern: USAGE_DATE_PATTERN.source,
    example: '2026-11-27',
  })
  @ValidateIf(hasRange)
  @IsString()
  @Matches(USAGE_DATE_PATTERN, { message: 'from must be written YYYY-MM-DD' })
  @IsUsageDate()
  @IsNotCombinedWith('period')
  from?: string;

  @ApiPropertyOptional({
    description:
      'Last UTC calendar date of a range, `YYYY-MM-DD`, inclusive, not before `from`: the window ' +
      'ends at the next 00:00:00.000Z, or at the request time for the current date. The `period.to` ' +
      `of the response is that instant, exclusive. Requires \`from\`. ${RANGE_RULES}`,
    type: String,
    pattern: USAGE_DATE_PATTERN.source,
    example: '2026-12-03',
  })
  @ValidateIf(hasRange)
  @IsString()
  @Matches(USAGE_DATE_PATTERN, { message: 'to must be written YYYY-MM-DD' })
  @IsUsageDate()
  @IsUsageRangeEnd('from')
  @IsNotCombinedWith('period')
  to?: string;

  @ApiPropertyOptional({
    description:
      'Cost object of the budget to narrow the history to, as `costObject` of a `budgets` entry ' +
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
      'Policy of the budget to narrow the history to, as `policy` of a `budgets` entry of ' +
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
      'Instance id of the budget to narrow the history to, as `budget` of a `budgets` entry of ' +
      '`GET /user/budgets`. It stays the same when the assignment behind the budget is pointed at ' +
      'another policy, so the history keeps the calls made before the change. Cannot be combined ' +
      'with `costObject` or `policy`.',
    example: 'engineering/alice',
    maxLength: BUDGET_KEY_MAX_LENGTH,
  })
  @ValidateIf(
    (query: GetUserUsageHistoryQueryDto) => query.budget !== undefined,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(BUDGET_KEY_MAX_LENGTH)
  @IsNotCombinedWith('costObject')
  @IsNotCombinedWith('policy')
  budget?: string;
}
