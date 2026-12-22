import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, Matches, MaxLength } from 'class-validator';
import {
  DEFAULT_PROJECT_INSTRUCTIONS_MAX_LENGTH,
  PROJECT_INSTRUCTIONS_MAX_LENGTH,
} from '../../projects/constants/project-context.constants';

export enum TextRefinementPurpose {
  SkillDescription = 'skill-description',
  SkillInstructions = 'skill-instructions',
  ScheduledTaskDescription = 'scheduled-task-description',
  ScheduledTaskInstructions = 'scheduled-task-instructions',
  ApplicationDescription = 'application-description',
  ApplicationName = 'application-name',
  ToolsetDescription = 'toolset-description',
  PromptDescription = 'prompt-description',
  PromptInstructions = 'prompt-instructions',
  ProjectDescription = 'project-description',
  ProjectInstructions = 'project-instructions',
}

export const TEXT_REFINEMENT_LIMITS: Record<TextRefinementPurpose, number> = {
  [TextRefinementPurpose.SkillDescription]: 4000,
  [TextRefinementPurpose.SkillInstructions]: 32000,
  [TextRefinementPurpose.ScheduledTaskDescription]: 500,
  [TextRefinementPurpose.ScheduledTaskInstructions]: 32000,
  [TextRefinementPurpose.ApplicationDescription]: 2000,
  [TextRefinementPurpose.ApplicationName]: 256,
  [TextRefinementPurpose.ToolsetDescription]: 2000,
  [TextRefinementPurpose.PromptDescription]: 2000,
  [TextRefinementPurpose.PromptInstructions]: 32000,
  [TextRefinementPurpose.ProjectDescription]: 4000,
  [TextRefinementPurpose.ProjectInstructions]:
    DEFAULT_PROJECT_INSTRUCTIONS_MAX_LENGTH,
};

export class RefineTextRequestDto {
  @ApiProperty({
    enum: TextRefinementPurpose,
    enumName: 'TextRefinementPurpose',
    description: 'Server-owned rewriting purpose',
    example: TextRefinementPurpose.SkillDescription,
  })
  @IsEnum(TextRefinementPurpose)
  purpose!: TextRefinementPurpose;

  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: PROJECT_INSTRUCTIONS_MAX_LENGTH,
    description:
      'Exact nonblank draft. Unicode code point limits: skill/project Description 4000, task Description 500, application/toolset/prompt Description 2000, application Name 256, skill/task/prompt Instructions 32000, project Instructions use projectInstructionsMaxLength (default 32000, maximum 100000).',
    example: 'Use this skill to explain project documentation.',
  })
  @IsString()
  @Matches(/\S/u, { message: 'text must contain non-whitespace characters' })
  @MaxLength(PROJECT_INSTRUCTIONS_MAX_LENGTH)
  text!: string;
}

export class RefineTextResponseDto {
  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: PROJECT_INSTRUCTIONS_MAX_LENGTH,
    description:
      'Complete refined draft, bounded by the same purpose-specific Unicode limits as the input.',
    example:
      'Use this skill when you need an explanation of the project documentation.',
  })
  text!: string;
}
