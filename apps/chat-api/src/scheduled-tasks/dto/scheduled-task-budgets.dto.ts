import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDefined,
  IsString,
  Matches,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  BUDGET_MAX_LENGTH,
  BUDGET_PATTERN,
} from '../../common/utils/budget-header';
import { IsBudgetId } from '../../common/validators/budget-id.validator';
import {
  SCHEDULE_ID_PATTERN,
  SCHEDULE_ID_VALIDATION_MESSAGE,
} from './get-scheduled-task.dto';

export const SAVE_BUDGETS_MAX_TASKS = 500;

const BUDGET_SCHEMA = {
  type: String,
  nullable: true,
  maxLength: BUDGET_MAX_LENGTH,
  pattern: BUDGET_PATTERN.source,
} as const;

/** Why one schedule of a budget save was not written. */
export enum ScheduledTaskBudgetFailureCode {
  SignInRequired = 'signInRequired',
  UpstreamError = 'upstreamError',
}

export class ScheduledTaskBudgetItemDto {
  @ApiProperty({ example: 'sched_1' })
  id!: string;

  @ApiProperty({ example: 'Urgent Issues Summary' })
  displayName!: string;

  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description:
      "The task's explicit budget, or `null` when it follows the Scheduled tasks default.",
  })
  budget!: string | null;
}

export class ScheduledTaskBudgetListDto {
  @ApiProperty({ type: () => [ScheduledTaskBudgetItemDto] })
  tasks!: ScheduledTaskBudgetItemDto[];
}

export class ScheduledTaskBudgetChoiceDto {
  @ApiProperty({
    example: 'sched_2',
    pattern: SCHEDULE_ID_PATTERN.source,
  })
  @IsString()
  @Matches(SCHEDULE_ID_PATTERN, { message: SCHEDULE_ID_VALIDATION_MESSAGE })
  id!: string;

  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'ORG/personal',
    description:
      '`null` makes the task follow the Scheduled tasks default; a string pins it to a budget the caller holds.',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @IsBudgetId()
  budget!: string | null;
}

export class SaveScheduledTaskBudgetsRequestDto {
  @ApiProperty({
    type: () => [ScheduledTaskBudgetChoiceDto],
    minItems: 1,
    maxItems: SAVE_BUDGETS_MAX_TASKS,
    description:
      'Tasks whose budget changes, 1 to 500 per request, each task id at most once.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(SAVE_BUDGETS_MAX_TASKS)
  @ArrayUnique((choice: ScheduledTaskBudgetChoiceDto) => choice.id, {
    message: 'tasks must not name the same task id more than once',
  })
  @ValidateNested({ each: true })
  @Type(() => ScheduledTaskBudgetChoiceDto)
  tasks!: ScheduledTaskBudgetChoiceDto[];
}

export class ScheduledTaskBudgetFailureDto {
  @ApiProperty({ example: 'sched_9' })
  id!: string;

  @ApiProperty({
    enum: ScheduledTaskBudgetFailureCode,
    enumName: 'ScheduledTaskBudgetFailureCode',
    example: ScheduledTaskBudgetFailureCode.SignInRequired,
    description:
      '`signInRequired` when DIAL Scheduler answered 403; `upstreamError` for anything else, including a schedule that is missing, deleted meanwhile or finished.',
  })
  code!: ScheduledTaskBudgetFailureCode;
}

export class SaveScheduledTaskBudgetsResponseDto {
  @ApiProperty({
    type: [String],
    example: ['sched_2', 'sched_5'],
    description:
      'Schedules whose budget was written, including one whose re-pause then failed.',
  })
  updated!: string[];

  @ApiProperty({
    type: [String],
    example: [],
    description:
      'The subset of `updated` that was paused and is active now because pausing it again failed. Their budget is saved.',
  })
  repauseFailed!: string[];

  @ApiProperty({ type: () => [ScheduledTaskBudgetFailureDto] })
  failed!: ScheduledTaskBudgetFailureDto[];
}
