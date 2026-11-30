import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsArray, IsObject, IsOptional, ValidateNested } from 'class-validator';
import { AnnotationDto } from './annotation.dto';
import { AttachmentDto } from './attachment.dto';
import { IsShallowObject } from './is-shallow-object.validator';
import { RequestSkillDto } from './request-skill.dto';
import { StageDto } from './stage.dto';

/** Optional DIAL extra payload attached to a user or assistant message. */
export class MessageCustomContentDto {
  @ApiPropertyOptional({
    description: 'DIAL API attachments to include with the message',
    type: [AttachmentDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttachmentDto)
  attachments?: AttachmentDto[];

  @ApiPropertyOptional({
    description:
      'Assistant "thinking step" output streamed alongside the message text',
    type: [StageDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StageDto)
  stages?: StageDto[];

  @ApiPropertyOptional({
    description: 'Citations/annotations attached to the message text',
    type: [AnnotationDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AnnotationDto)
  annotations?: AnnotationDto[];

  @ApiPropertyOptional({
    description: 'JSON schema describing an embedded form widget',
  })
  @IsOptional()
  @IsObject()
  @IsShallowObject({ maxDepth: 10, maxKeys: 500 })
  form_schema?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Form/button submission value (e.g. `{ button: 1 }`).',
    example: { button: 1 },
  })
  @IsOptional()
  @IsObject()
  configuration_value?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'JSON schema the `configuration_value` was submitted against, as the earlier DIAL Chat stored it on user messages. Accepted so a conversation holding such messages can be saved and resubmitted; a completion request does not copy it onto the user message it creates.',
  })
  @IsOptional()
  @IsObject()
  @IsShallowObject({ maxDepth: 10, maxKeys: 500 })
  configuration_schema?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Key-value map of form field values submitted via an embedded form widget.',
    example: { field1: 'value', field2: 42 },
  })
  @IsOptional()
  @IsObject()
  form_value?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Opaque app-managed state to echo back verbatim on the next turn, per the DIAL stateful-app contract.',
  })
  @IsOptional()
  @IsObject()
  state?: Record<string, unknown>;

  @ApiPropertyOptional({
    description:
      'Skills used with this message, each entry carrying the skill resource URL (DIAL Core PR #1956)',
    type: [RequestSkillDto],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RequestSkillDto)
  skills?: RequestSkillDto[];
}
