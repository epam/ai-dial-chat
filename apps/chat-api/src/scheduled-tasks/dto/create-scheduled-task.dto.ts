import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDefined,
  IsArray,
  ValidateIf,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  BUDGET_MAX_LENGTH,
  BUDGET_PATTERN,
} from '../../common/utils/budget-header';
import { IsPlainDialResourceId } from '../../common/validators/dial-resource-id.validator';
import {
  ENTITY_INSTRUCTIONS_MAX_LENGTH,
  ENTITY_NAME_MAX_LENGTH,
} from '../../common/validators/entity-field-limits';
import { ScheduleTriggerDto } from './schedule-trigger.dto';
import { ScheduledTaskDto } from './scheduled-task.dto';
import { IsValidSkillPathLength } from './skill-path-length.validator';
import {
  IsIanaTimezone,
  TIMEZONE_ID_MAX_LENGTH,
  TIMEZONE_ID_PATTERN,
} from './timezone.validator';

export class CreateScheduledTaskBodyDto {
  @ApiProperty({ example: 'Daily summary', maxLength: ENTITY_NAME_MAX_LENGTH })
  @IsString()
  @IsNotEmpty()
  @MaxLength(ENTITY_NAME_MAX_LENGTH)
  @Matches(/^[^\p{Cc}]*$/u, {
    message: 'displayName must not contain control characters',
  })
  displayName!: string;

  @ApiProperty({ type: ScheduleTriggerDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => ScheduleTriggerDto)
  trigger!: ScheduleTriggerDto;

  @ApiPropertyOptional({
    example: 'Europe/Berlin',
    default: 'UTC',
    maxLength: TIMEZONE_ID_MAX_LENGTH,
    description:
      'IANA time zone the trigger is evaluated in. Cron fields and offset-less datetimes are local wall time in this zone. Omission means UTC; an update that omits it resets the zone to UTC.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(TIMEZONE_ID_MAX_LENGTH)
  @Matches(TIMEZONE_ID_PATTERN, {
    message: 'timezone must contain only IANA identifier characters',
  })
  @IsIanaTimezone()
  timezone?: string;

  @ApiProperty({ example: 'gpt-4.1-mini-2025-04-14' })
  @IsString()
  @IsNotEmpty()
  model!: string;

  @ApiProperty({
    example: 'Summarize my inbox',
    description:
      'Instructions; may be empty when the effective task has a skill.',
    maxLength: ENTITY_INSTRUCTIONS_MAX_LENGTH,
  })
  @IsString()
  @MaxLength(ENTITY_INSTRUCTIONS_MAX_LENGTH)
  prompt!: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['skills/public/daily-summary'],
    description:
      'DIAL skill references with paths of at most 1024 decoded characters each. Omission preserves saved skills on update; an empty array removes them.',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @IsString({ each: true })
  @IsValidSkillPathLength({ each: true })
  @IsPlainDialResourceId({ each: true })
  @Matches(/^skills\/[\w.-]{1,256}\/(?=.*\S).+$/u, {
    message:
      'skillUrls must contain skills/{bucket}/{path} resource references',
    each: true,
  })
  @Matches(/^[^\p{Cc}]*$/u, { each: true })
  @Matches(/^(?!.*%(?:0[0-9a-f]|1[0-9a-f]|7f)).*$/i, { each: true })
  skillUrls?: string[];

  @ApiPropertyOptional({
    example: 'Summarizes unread inbox items every morning',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: 'PRJ/team-a',
    maxLength: BUDGET_MAX_LENGTH,
    pattern: BUDGET_PATTERN.source,
    description:
      'Budget the task runs are paid from. `null` makes the task follow Default (the scheduled-tasks default budget); a budget id pins the task to a budget the caller holds. On create an omitted value means `null`; on update an omitted value keeps the budget and mark the task already holds.',
  })
  @ValidateIf((_object, value) => value != null)
  @IsString()
  @MaxLength(BUDGET_MAX_LENGTH)
  @Matches(BUDGET_PATTERN)
  budget?: string | null;
}

export class CreatedScheduledTaskDto extends ScheduledTaskDto {}
