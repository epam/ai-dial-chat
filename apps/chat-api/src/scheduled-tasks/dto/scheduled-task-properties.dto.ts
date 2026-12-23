import { ApiProperty } from '@nestjs/swagger';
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
 * `budget` is required whenever `dial` is present, so the presence of `properties`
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

/** Schedule properties a scheduled task exposes, in the shape DIAL Scheduler stores them. */
export class ScheduledTaskPropertiesDto {
  @ApiProperty({
    type: ScheduledTaskDialDto,
    description:
      'DIAL settings of the task (`properties.dial` of the schedule). Required whenever `properties` is present.',
  })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ScheduledTaskDialDto)
  dial!: ScheduledTaskDialDto;
}
