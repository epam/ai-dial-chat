import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import { IsPlainDialResourceId } from '../../common/validators/dial-resource-id.validator';
import {
  SKILL_RESOURCE_URL_PATTERN,
  SKILL_RESOURCE_URL_VALIDATION_MESSAGE,
} from '../../skills/constants/skill-resource.constants';

/*
 * The url is the skill's catalog id, `skills/{bucket}/{path}` as built from
 * the decoded names Core returns; a skill called `Hi... there` is valid, and
 * only a whole `.` or `..` segment is traversal.
 *
 * A skill referenced from `custom_content.skills` — DIAL Core's `RequestSkill`
 * schema ([ai-dial-core#1956](https://github.com/epam/ai-dial-core/pull/1956)): an object with a non-blank `url`.
 */
export class RequestSkillDto {
  @ApiProperty({
    description: "The skill's resource URL (skills/{bucket}/{path})",
    example: 'skills/my-bucket/team-a/docs-helper',
    maxLength: 1024,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1024)
  @Matches(SKILL_RESOURCE_URL_PATTERN, {
    message: SKILL_RESOURCE_URL_VALIDATION_MESSAGE,
  })
  @IsPlainDialResourceId()
  url!: string;
}
