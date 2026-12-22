import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import {
  BUDGET_MAX_LENGTH,
  BUDGET_PATTERN,
} from '../../common/utils/budget-header';
import { IsBudgetId } from '../../common/validators/budget-id.validator';

const BUDGET_SCHEMA = {
  type: String,
  nullable: true,
  maxLength: BUDGET_MAX_LENGTH,
  pattern: BUDGET_PATTERN.source,
} as const;

export class UpdateBudgetsDto {
  @ApiPropertyOptional({
    ...BUDGET_SCHEMA,
    example: 'ORG/personal',
    description:
      "Chats budget: the budget Chat's own DIAL Core calls are charged to. A string sets it (a budget the caller holds), `null` clears it, an omitted field is left unchanged.",
  })
  @IsOptional()
  @IsBudgetId()
  chat?: string | null;

  @ApiPropertyOptional({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description:
      'Scheduled tasks default: the budget DIAL Scheduler charges a task that follows Default. A string sets it (a budget the caller holds), `null` clears it, an omitted field is left unchanged.',
  })
  @IsOptional()
  @IsBudgetId()
  scheduler?: string | null;
}

export class UpdateBudgetsResponseDto {
  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'ORG/personal',
    description: 'The stored Chats budget after the write, `null` when unset.',
  })
  chat!: string | null;

  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description:
      'The stored Scheduled tasks default after the write, `null` when unset.',
  })
  scheduler!: string | null;
}
