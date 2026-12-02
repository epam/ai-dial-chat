import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LimitStatsDto } from '../../openapi/openapi-response.dto';

const UNLIMITED_NOTE =
  'A `total` at or above 2^53 (9007199254740992) is DIAL Core\'s "unlimited" sentinel ' +
  '(`Long.MAX_VALUE`, which JSON parsing turns into 9223372036854776000); treat it as unlimited ' +
  'and never compare it for equality with 9223372036854775807.';

export class UserBudgetWindowsDto {
  @ApiProperty({
    type: () => LimitStatsDto,
    description: `Spend in the current day of DIAL Core's rate-limit schedule time zone (not necessarily UTC). ${UNLIMITED_NOTE}`,
  })
  day!: LimitStatsDto;

  @ApiProperty({
    type: () => LimitStatsDto,
    description: `Spend in the current month of DIAL Core's rate-limit schedule time zone (not necessarily UTC). ${UNLIMITED_NOTE}`,
  })
  month!: LimitStatsDto;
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
