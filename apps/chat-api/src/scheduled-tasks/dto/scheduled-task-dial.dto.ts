import { ApiPropertyOptional } from '@nestjs/swagger';
import { ValidateIf } from 'class-validator';
import {
  BUDGET_MAX_LENGTH,
  BUDGET_PATTERN,
} from '../../common/utils/budget-header';
import { IsBudgetId } from '../../common/validators/budget-id.validator';

/** DIAL settings of a scheduled task, kept by DIAL Scheduler under `properties.dial`. */
export class ScheduledTaskDialDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'PRJ/team-a',
    maxLength: BUDGET_MAX_LENGTH,
    pattern: BUDGET_PATTERN.source,
    description:
      'Budget the task runs are paid from. `null` makes the task follow the Scheduled tasks default; a budget id pins the task to a budget. In a create body an omitted value means `null`; in an update body an omitted value keeps the budget the task already holds; a body budget id must be one the caller holds.',
  })
  @ValidateIf((_object, value) => value != null)
  @IsBudgetId()
  budget?: string | null;
}
