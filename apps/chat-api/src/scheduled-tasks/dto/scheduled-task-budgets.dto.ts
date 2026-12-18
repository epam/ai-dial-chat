import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  BUDGET_MAX_LENGTH,
  BUDGET_PATTERN,
} from '../../common/utils/budget-header';
import { IsBudgetId } from './budget-id.validator';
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

/** Why one schedule of a budget save was not (fully) written. */
export enum ScheduledTaskBudgetFailureCode {
  SignInRequired = 'signInRequired',
  SignInStateUnknown = 'signInStateUnknown',
  NotFound = 'notFound',
  RepauseFailed = 'repauseFailed',
  UpstreamError = 'upstreamError',
}

export class ScheduledTaskBudgetSummaryQueryDto {
  @ApiPropertyOptional({
    description:
      "When true the summary also counts the caller's live schedules, which reads DIAL Scheduler. Without it the route makes no DIAL Scheduler call.",
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  includeTaskCount?: boolean;
}

export class ScheduledTaskBudgetSummaryDto {
  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description:
      'The stored scheduled-tasks default, unchanged. It may name a budget the caller no longer holds.',
  })
  defaultBudget!: string | null;

  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description:
      "The budget a Default task is written with now: the stored default when held, else DIAL Core's default when held, else `null`.",
  })
  effectiveDefaultBudget!: string | null;

  @ApiProperty({
    example: false,
    description:
      'True while Default tasks could not be moved to the current default because DIAL Scheduler could not be written.',
  })
  syncPending!: boolean;

  @ApiPropertyOptional({
    example: 6,
    description:
      'Number of live schedules (not deleted, not finished). Present only with `includeTaskCount=true`.',
  })
  taskCount?: number;
}

export class ScheduledTaskBudgetItemDto {
  @ApiProperty({ example: 'sched_1' })
  id!: string;

  @ApiProperty({ example: 'Urgent Issues Summary' })
  displayName!: string;

  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description: 'The `X-DIAL-BUDGET` value the schedule stores, or `null`.',
  })
  budget!: string | null;

  @ApiProperty({
    example: true,
    description: 'True when the task follows Default.',
  })
  budgetFollowsDefault!: boolean;
}

export class ScheduledTaskBudgetListDto {
  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description: 'The budget a Default task is written with now, or `null`.',
  })
  effectiveDefaultBudget!: string | null;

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
      '`null` makes the task follow Default; a string pins it to a budget the caller holds.',
  })
  @ValidateIf((_object, value) => value !== null)
  @IsDefined()
  @IsBudgetId()
  budget!: string | null;
}

export class SaveScheduledTaskBudgetsRequestDto {
  @ApiPropertyOptional({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description:
      'Absent leaves the stored scheduled-tasks default unchanged; `null` clears it; a string sets it to a budget the caller holds.',
  })
  @ValidateIf((_object, value) => value != null)
  @IsBudgetId()
  defaultBudget?: string | null;

  @ApiPropertyOptional({
    type: () => [ScheduledTaskBudgetChoiceDto],
    maxItems: SAVE_BUDGETS_MAX_TASKS,
    description: 'Tasks whose budget changes. At most 500 entries per request.',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(SAVE_BUDGETS_MAX_TASKS)
  @ValidateNested({ each: true })
  @Type(() => ScheduledTaskBudgetChoiceDto)
  tasks?: ScheduledTaskBudgetChoiceDto[];
}

export class ScheduledTaskBudgetFailureDto {
  @ApiProperty({ example: 'sched_9' })
  id!: string;

  @ApiProperty({
    enum: ScheduledTaskBudgetFailureCode,
    enumName: 'ScheduledTaskBudgetFailureCode',
    example: ScheduledTaskBudgetFailureCode.SignInRequired,
  })
  code!: ScheduledTaskBudgetFailureCode;
}

export class SaveScheduledTaskBudgetsResponseDto {
  @ApiProperty({
    ...BUDGET_SCHEMA,
    example: 'PRJ/team-a',
    description: 'The stored scheduled-tasks default after the save.',
  })
  defaultBudget!: string | null;

  @ApiProperty({
    example: false,
    description:
      'The stored pending-repair flag after the save: true while Default tasks could not be rewritten.',
  })
  syncPending!: boolean;

  @ApiProperty({
    type: [String],
    example: ['sched_2', 'sched_5'],
    description: 'Schedules written and, when needed, paused again.',
  })
  updated!: string[];

  @ApiProperty({ type: () => [ScheduledTaskBudgetFailureDto] })
  failed!: ScheduledTaskBudgetFailureDto[];
}
