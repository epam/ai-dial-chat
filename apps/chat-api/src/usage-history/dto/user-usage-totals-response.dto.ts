import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UsageHistoryPeriod } from '../types/usage-history-period';
import { UsageHistoryUnavailableReason } from '../types/usage-history-unavailable-reason';

const COUNTED =
  'Only priced model calls a budget paid for count (`budget_outcome` `paid` with a `deployment_price`, ' +
  'whatever the cost object and policy). Failed calls, calls charged to no budget, and rows written ' +
  'before DIAL Core logged the charged budget are not counted. Read from the hourly rollup, a paid ' +
  'call without a price is counted only when it shares its hour, root, deployment, client and ' +
  'budget with a priced one.';

/** One window of `GET /user/usage/totals`. */
export class UsageTotalsWindowDto {
  @ApiProperty({
    description: 'Inclusive window start, ISO-8601 UTC with milliseconds.',
    example: '2026-10-01T00:00:00.000Z',
  })
  from!: string;

  @ApiProperty({
    description:
      'Exclusive window end, ISO-8601 UTC with milliseconds. `current`: the request time. ' +
      '`previous`: its start plus the time elapsed in `current`, or the start of `current` when ' +
      'the previous period is shorter. Read from the hourly rollup, the window counts its last UTC ' +
      'hour whole, so `previous` can include up to an hour of usage after its `to`.',
    example: '2026-10-20T14:05:09.120Z',
  })
  to!: string;

  @ApiProperty({
    description:
      "Spend in USD that budgets paid in the window, summed from each paid model call's own " +
      `price and rounded once to 6 decimal places (half away from zero). ${COUNTED}`,
    example: 318,
  })
  spend!: number;

  @ApiProperty({
    description: `Number of model calls budgets paid for in the window. ${COUNTED}`,
    example: 412,
  })
  requests!: number;
}

/**
 * `GET /user/usage/totals` response. One flattened schema with a required
 * `available` flag, as the usage history response, because OpenAPI 3.0
 * cannot discriminate a `oneOf` on a boolean (see
 * openspec/changes/archive/2026-11-20-add-user-usage-history-api/design.md, D7).
 */
export class UserUsageTotalsResponseDto {
  @ApiProperty({
    description:
      'Whether DIAL Analytics answered. `true`: `period`, `currency`, `current` and `previous` ' +
      'are present. `false`: only `reason` is present.',
    example: true,
  })
  available!: boolean;

  @ApiPropertyOptional({
    enum: UsageHistoryUnavailableReason,
    enumName: 'UsageHistoryUnavailableReason',
    description:
      'Present only when `available` is `false`. `not_configured`: ANALYTICS_URL is unset. ' +
      "`forbidden`: DIAL Analytics refused the caller's token, the caller cannot read the usage " +
      'log, or DIAL Analytics cannot run the own-rows filter. `unavailable`: timeout, network ' +
      'error, server error or an unexpected response, for either window. `budget_unsupported`: ' +
      "the caller's DIAL Analytics schema of the usage log lacks `budget_outcome` or " +
      '`deployment_price`.',
  })
  reason?: UsageHistoryUnavailableReason;

  @ApiPropertyOptional({
    enum: UsageHistoryPeriod,
    enumName: 'UsageHistoryPeriod',
    description:
      'Present only when `available` is `true`. The requested period.',
    example: UsageHistoryPeriod.Month,
  })
  period?: UsageHistoryPeriod;

  @ApiPropertyOptional({
    description:
      'Present only when `available` is `true`. Always `USD`: DIAL Analytics prices carry no currency.',
    example: 'USD',
  })
  currency?: string;

  @ApiPropertyOptional({
    type: () => UsageTotalsWindowDto,
    description:
      'Present only when `available` is `true`. The current UTC day, ISO week (Monday start) or ' +
      'month, from its start to the request time.',
  })
  current?: UsageTotalsWindowDto;

  @ApiPropertyOptional({
    type: () => UsageTotalsWindowDto,
    description:
      'Present only when `available` is `true`, always together with `current`. The previous ' +
      'day, ISO week or month over the same elapsed time, cut at its own end.',
  })
  previous?: UsageTotalsWindowDto;
}
