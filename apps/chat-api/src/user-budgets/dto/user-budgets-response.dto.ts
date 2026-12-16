import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const UNLIMITED_NOTE =
  'A `total` at or above 2^53 (9007199254740992) is DIAL Core\'s "unlimited" sentinel ' +
  '(`Long.MAX_VALUE`, which JSON parsing turns into 9223372036854776000); treat it as unlimited ' +
  'and never compare it for equality with 9223372036854775807.';

/**
 * Limit and spend of one budget window. Kept apart from the shared `LimitStatsDto`, whose
 * `resetsAt` promises UTC boundaries: DIAL Core anchors budget windows to its configured
 * rate-limit schedule time zone, which defaults to UTC but need not be UTC.
 */
export class UserBudgetWindowStatsDto {
  @ApiProperty({ example: 100 })
  total!: number;

  @ApiProperty({ example: 10 })
  used!: number;

  @ApiPropertyOptional({
    example: '2026-12-04T00:00:00Z',
    description:
      'Optional ISO-8601 instant, forwarded as DIAL Core sends it, at which this window ends and ' +
      'a fresh one begins. The offset is that of the rate-limit schedule time zone configured in ' +
      'DIAL Core: `Z` when the schedule is UTC (the default), otherwise the zone offset, for ' +
      'example `2026-12-04T00:00:00+01:00`. The window boundary follows that zone and its reset ' +
      'time, so it is not necessarily UTC midnight. DIAL Core may omit the field. The BFF never ' +
      'parses, reformats, converts, drops or synthesizes it.',
  })
  resetsAt?: string;
}

export class UserBudgetWindowsDto {
  @ApiProperty({
    type: () => UserBudgetWindowStatsDto,
    description: `Spend in the current day of DIAL Core's rate-limit schedule time zone (not necessarily UTC). ${UNLIMITED_NOTE}`,
  })
  day!: UserBudgetWindowStatsDto;

  @ApiProperty({
    type: () => UserBudgetWindowStatsDto,
    description: `Spend in the current month of DIAL Core's rate-limit schedule time zone (not necessarily UTC). ${UNLIMITED_NOTE}`,
  })
  month!: UserBudgetWindowStatsDto;
}

export class UserBudgetSliceDto {
  @ApiProperty({
    example: 'gpt-4o',
    description: 'The value of the dimension the budget is split by.',
  })
  slice!: string;

  @ApiProperty({ type: () => UserBudgetWindowsDto })
  windows!: UserBudgetWindowsDto;
}

export class UserBudgetCapDto {
  @ApiProperty({ example: 'weekend-guard', description: 'The cap id.' })
  cap!: string;

  @ApiPropertyOptional({
    example: 'Weekend guard',
    description: 'Human-readable cap name; absent when none is set.',
  })
  displayName?: string;

  @ApiProperty({
    description:
      'True when the cap hangs on the budget of this entry rather than on the cost object.',
  })
  attached!: boolean;

  @ApiPropertyOptional({
    type: [String],
    description: 'Deployments or groups the cap applies to.',
  })
  packages?: string[];

  @ApiPropertyOptional({
    type: [String],
    description: 'Dimensions the cap is split by.',
  })
  per?: string[];

  @ApiPropertyOptional({
    type: () => UserBudgetWindowsDto,
    description: 'Spend windows. Mutually exclusive with `slices`.',
  })
  windows?: UserBudgetWindowsDto;

  @ApiPropertyOptional({
    type: () => [UserBudgetSliceDto],
    description: 'Per-slice spend windows. Mutually exclusive with `windows`.',
  })
  slices?: UserBudgetSliceDto[];
}

export class UserBudgetDto {
  @ApiProperty({
    example: 'ORG/team-a',
    description:
      'The exact `X-DIAL-BUDGET` value for this budget, `<costObject>/<id>`.',
  })
  budget!: string;

  @ApiProperty({
    example: 'ORG',
    description: 'The cost object the budget belongs to.',
  })
  costObject!: string;

  @ApiPropertyOptional({
    example: 'Team A',
    description: 'Human-readable budget name; absent when none is set.',
  })
  displayName?: string;

  @ApiProperty({
    description: "True when this budget is the caller's default budget.",
  })
  default!: boolean;

  @ApiPropertyOptional({
    type: [String],
    example: ['*'],
    description: 'Deployments or groups the budget applies to.',
  })
  packages?: string[];

  @ApiPropertyOptional({
    type: [String],
    example: ['object'],
    description: 'Dimensions the budget is split by.',
  })
  per?: string[];

  @ApiPropertyOptional({
    type: () => UserBudgetWindowsDto,
    description: 'Spend windows. Mutually exclusive with `slices`.',
  })
  windows?: UserBudgetWindowsDto;

  @ApiPropertyOptional({
    type: () => [UserBudgetSliceDto],
    description: 'Per-slice spend windows. Mutually exclusive with `windows`.',
  })
  slices?: UserBudgetSliceDto[];

  @ApiPropertyOptional({
    type: () => [UserBudgetCapDto],
    description: 'Caps that further limit this budget.',
  })
  caps?: UserBudgetCapDto[];
}

export class UserBudgetsResponseDto {
  @ApiProperty({
    description:
      'When true and a call names no budget and no default applies, DIAL Core picks the payer ' +
      'itself, walking the budgets by priority; when false it refuses such a call.',
  })
  autoBudgetSelection!: boolean;

  @ApiProperty({
    description:
      'When true, DIAL Core refuses a call to a model that does not carry the `X-DIAL-BUDGET` ' +
      'header, with `400`. A default budget does not satisfy it.',
  })
  budgetMandatory!: boolean;

  @ApiPropertyOptional({
    example: 'ORG',
    description:
      "The cost object the caller's model calls are charged to, with the same meaning as the " +
      'top-level `costObject` of `GET /api/v1/user/limits`. Sent by DIAL Core from ' +
      'epam/ai-dial-core#2523 and omitted when spending limits are off. The BFF forwards it ' +
      'verbatim.',
  })
  costObject?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'ORG/team-a',
    description:
      "The `budget` of the caller's default; DIAL Core sends `null` when none of the returned budgets is the default.",
  })
  defaultBudget?: string | null;

  @ApiProperty({
    type: () => [UserBudgetDto],
    description:
      'Every budget instance the caller holds, in the order DIAL Core returns them ' +
      '(cost object, then priority, then id). Empty when spending limits are off.',
  })
  budgets!: UserBudgetDto[];
}
