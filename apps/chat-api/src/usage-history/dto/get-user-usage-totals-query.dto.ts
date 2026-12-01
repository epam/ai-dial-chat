import { ApiProperty } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { UsageHistoryPeriod } from '../types/usage-history-period';

/**
 * Query of `GET /user/usage/totals`: the period only. The global validation
 * pipe rejects every other parameter, so no browser input shapes a query.
 */
export class GetUserUsageTotalsQueryDto {
  @ApiProperty({
    description:
      'Calendar period, in UTC: `today` is the current day, `week` the current ISO week ' +
      '(Monday start) and `month` the current month, each from its start to the request time, ' +
      'compared with the previous day, week or month over the same elapsed time.',
    enum: UsageHistoryPeriod,
    enumName: 'UsageHistoryPeriod',
    example: UsageHistoryPeriod.Month,
  })
  @IsEnum(UsageHistoryPeriod)
  period!: UsageHistoryPeriod;
}
