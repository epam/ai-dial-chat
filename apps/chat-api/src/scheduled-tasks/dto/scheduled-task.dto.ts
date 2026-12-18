import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { ScheduleTriggerDto } from './schedule-trigger.dto';

export enum ScheduleTriggerType {
  Cron = 'cron',
  Date = 'date',
}

export class ScheduledTaskDto {
  @ApiProperty({ example: 'sched_123' })
  id!: string;

  @ApiProperty({ example: 'Daily summary' })
  displayName!: string;

  @ApiProperty({ type: ScheduleTriggerDto })
  @ValidateNested()
  @Type(() => ScheduleTriggerDto)
  trigger!: ScheduleTriggerDto;

  @ApiPropertyOptional({
    example: 'Europe/Berlin',
    description:
      'IANA time zone the trigger is evaluated in. Always present on responses (UTC for tasks saved without one); declared optional so existing clients and fixtures stay valid.',
  })
  timezone?: string;

  @ApiPropertyOptional({ example: '2026-07-28T12:00:00.000Z' })
  @IsOptional()
  @IsISO8601()
  nextRunTime?: string;

  @ApiPropertyOptional({ example: '2026-07-23T21:27:07.000Z' })
  @IsOptional()
  @IsISO8601()
  createdAt?: string;

  @ApiPropertyOptional({ example: '2026-07-23T21:27:07.000Z' })
  @IsOptional()
  @IsISO8601()
  updatedAt?: string;

  @ApiPropertyOptional({ enum: ScheduleTriggerType, example: 'cron' })
  @IsOptional()
  @IsEnum(ScheduleTriggerType)
  triggerType?: ScheduleTriggerType;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    example: true,
    description:
      'True when the schedule can no longer produce a future run: either a ' +
      'one-time (date-trigger) schedule whose newest run terminated with ' +
      'Success or Error, or a recurring schedule whose cron activity window ' +
      'has closed with no upcoming run. Undefined when the run-history check ' +
      'failed; computed by ScheduledTasksService, not by ' +
      'fromUpstreamSchedule (which cannot see runs).',
  })
  @IsOptional()
  @IsBoolean()
  isCompleted?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  isDeleted?: boolean;

  @ApiPropertyOptional({ example: 'dial-oauth' })
  @IsOptional()
  @IsString()
  serviceId?: string;

  @ApiPropertyOptional({ example: '70e570e9-cc23-4ffd-9182-078d09f116ac' })
  @IsOptional()
  @IsString()
  createdBy?: string;

  @ApiPropertyOptional({
    example: 'Summarizes unread inbox items every morning',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'gpt-4.1-mini-2025-04-14' })
  @IsOptional()
  @IsString()
  model?: string;

  @ApiPropertyOptional({ example: 'Summarize my inbox' })
  @IsOptional()
  @IsString()
  prompt?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['skills/public/daily-summary'],
  })
  @IsOptional()
  skillUrls?: string[];
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'PRJ/team-a',
    description:
      'The `X-DIAL-BUDGET` value stored in the schedule, `null` when it holds none. Absent on list items, which carry no stored properties.',
  })
  @IsOptional()
  @IsString()
  budget?: string | null;

  @ApiPropertyOptional({
    example: false,
    description:
      'True when the task follows Default (the scheduled-tasks default budget), false when it is pinned to its own budget. Absent on list items.',
  })
  @IsOptional()
  @IsBoolean()
  budgetFollowsDefault?: boolean;

  @ApiPropertyOptional({
    example: true,
    description:
      'Set to true only on an update response when the task was paused before the update and the BFF could not pause it again, so it is active.',
  })
  @IsOptional()
  @IsBoolean()
  repauseFailed?: boolean;
}
