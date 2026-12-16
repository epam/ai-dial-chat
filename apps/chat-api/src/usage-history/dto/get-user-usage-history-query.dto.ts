import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { IsNotCombinedWith } from './is-not-combined-with.validator';

/** Longest accepted cost object, policy path or instance id; DIAL Core paths are far shorter. */
export const BUDGET_KEY_MAX_LENGTH = 1024;

/* `costObject` and `policy` are validated as soon as either is present, so one alone is a 400. */
const hasBudget = (query: GetUserUsageHistoryQueryDto): boolean =>
  query.costObject !== undefined || query.policy !== undefined;

/**
 * Query of `GET /user/usage/history`: the period, and optionally one budget
 * (`budget`, or `costObject` with `policy`) to narrow the history to.
 */
export class GetUserUsageHistoryQueryDto {
  @ApiProperty({
    description:
      'Calendar period, in UTC: `today` is the current day, `week` the current ISO week ' +
      '(Monday start) and `month` the current month, each from its start to the request time.',
    enum: UsageHistoryPeriod,
    enumName: 'UsageHistoryPeriod',
    example: UsageHistoryPeriod.Month,
  })
  @IsEnum(UsageHistoryPeriod)
  period!: UsageHistoryPeriod;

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
