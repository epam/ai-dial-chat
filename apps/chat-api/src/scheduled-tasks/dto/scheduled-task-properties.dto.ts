import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsObject,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  BUDGET_MAX_LENGTH,
  BUDGET_PATTERN,
} from '../../common/utils/budget-header';
import { IsBudgetId } from '../../common/validators/budget-id.validator';

/**
 * DIAL settings of a scheduled task, kept by DIAL Scheduler under `properties.dial`.
 * `budget` is required whenever `dial` is present, so the presence of `properties.dial`
 * alone says whether a body sets the budget.
 */
export class ScheduledTaskDialDto {
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'PRJ/team-a',
    maxLength: BUDGET_MAX_LENGTH,
    pattern: BUDGET_PATTERN.source,
    description:
      'Budget the task runs are paid from. `null` makes the task follow the Scheduled tasks default; a budget id pins the task to a budget, which in a request body must be one the caller holds. Required whenever `dial` is present.',
  })
  /* Only `null` skips the id rule, so an omitted `budget` (`dial: {}`) is refused. */
  @ValidateIf((_object, value) => value !== null)
  @IsBudgetId()
  budget!: string | null;
}

/**
 * Schedule properties a create or update body may set. Only `dial` exists today; each field is optional and
 * keyed on its own presence, so a field added here later does not make clients resend the budget.
 */
export class ScheduledTaskPropertiesBodyDto {
  @ApiPropertyOptional({
    type: ScheduledTaskDialDto,
    description:
      'DIAL settings of the task (`properties.dial` of the schedule). Present, it sets the budget; omitted, ' +
      'a new task follows the Scheduled tasks default and an updated task keeps its budget.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ScheduledTaskDialDto)
  dial?: ScheduledTaskDialDto;
}

/** Schedule properties a scheduled task response carries: today only its DIAL settings. */
export class ScheduledTaskPropertiesDto {
  @ApiProperty({
    type: ScheduledTaskDialDto,
    description:
      'DIAL settings of the task (`properties.dial` of the schedule).',
  })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ScheduledTaskDialDto)
  dial!: ScheduledTaskDialDto;
}
