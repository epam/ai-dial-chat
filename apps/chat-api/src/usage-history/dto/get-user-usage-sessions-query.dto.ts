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
import { BUDGET_KEY_MAX_LENGTH } from './get-user-usage-history-query.dto';
import { IsNotCombinedWith } from './is-not-combined-with.validator';
import {
  IsUsageSessionsDate,
  USAGE_DATE_PATTERN,
} from './usage-sessions-date.validator';

/* `costObject` and `policy` are validated as soon as either is present, so one alone is a 400. */
const hasBudget = (query: GetUserUsageSessionsQueryDto): boolean =>
  query.costObject !== undefined || query.policy !== undefined;

/**
 * Query of `GET /user/usage/sessions`: exactly one of the period and the date
 * naming the window, and optionally one budget (`budget`, or `costObject` with
 * `policy`) to narrow the sessions to, validated exactly as on `GET /user/usage/history`.
 * The global validation pipe rejects every other parameter, so there is no
 * search, sort or offset input.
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
  @IsUsageSessionsDate()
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
}
