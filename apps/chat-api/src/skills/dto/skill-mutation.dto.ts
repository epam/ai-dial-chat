import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { MoveResourceDto } from '../../common/dto/resource-folder.dto';
import { IsDialCorePath } from '../../common/validators/dial-core-path.validator';
import { IsPlainDialResourceId } from '../../common/validators/dial-resource-id.validator';
import { IsValidFilePath } from '../../files/dto/file-path.validator';
import {
  SkillBucketQueryDto,
  SkillFileResourceQueryDto,
  SkillResourceQueryDto,
} from './skill-resource-query.dto';

/** Query params for `DELETE /api/v1/skills` (whole-skill deletion). */
export class DeleteSkillDto extends SkillResourceQueryDto {}

/** Query params for `DELETE /api/v1/skills/files` (single-file deletion). */
export class DeleteSkillFileDto extends SkillFileResourceQueryDto {}

/**
 * Query params for `POST /api/v1/skills/grouping-folders` and
 * `DELETE /api/v1/skills/grouping-folders`. The verified SDK schema declares
 * no request headers at all for `createSkillGroupingFolder` (`openspec/changes/archive/2026-08-10-add-skills-bff-api/design.md` D2),
 * so `If-Match` is only ever read by the delete route — that asymmetry is
 * handled in `SkillsMutationService`/`SkillsController`, not here.
 */
export class SkillGroupingFolderDto extends SkillBucketQueryDto {
  @IsString()
  @IsNotEmpty()
  @IsDialCorePath()
  @MaxLength(1024)
  @ApiProperty({
    description:
      'The existing grouping folder path within the bucket (a trailing slash is allowed)',
    example: 'team-a/',
  })
  path!: string;
}

/**
 * Query params for `POST /api/v1/skills/grouping-folders`. The path names a
 * folder this application creates, so it keeps the rule for new names
 * (`IsValidFilePath`), the same one the client applies when a user types it.
 */
export class CreateSkillGroupingFolderDto extends SkillBucketQueryDto {
  @IsString()
  @IsNotEmpty()
  @IsValidFilePath()
  @MaxLength(1024)
  @ApiProperty({
    description:
      'The path of the grouping folder to create within the bucket (a trailing slash is allowed)',
    example: 'team-a/',
  })
  path!: string;
}

/** Response body for `DELETE /api/v1/skills/files` (single-file deletion). */
export class SkillFileDeleteResponseDto {
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    description:
      'New ETag of the skill after file deletion, when DIAL Core returns one',
    example: '"ghi789"',
  })
  etag?: string;
}

/** Response body for `POST /api/v1/skills/grouping-folders` (grouping-folder creation). */
export class SkillGroupingFolderResponseDto {
  @IsOptional()
  @IsString()
  @ApiPropertyOptional({
    description:
      'ETag of the created grouping folder, when DIAL Core returns one',
    example: '"jkl012"',
  })
  etag?: string;
}

/** Response body for `DELETE /api/v1/skills` and `DELETE /api/v1/skills/grouping-folders`. */
export class SkillOperationResultDto {
  @IsBoolean()
  @ApiPropertyOptional({ description: 'Always true on success', example: true })
  success!: boolean;
}

/** Body for `POST /api/v1/skills/move`: moves one of the caller's skills into another of their folders. */
export class MoveSkillDto extends MoveResourceDto {
  @IsString()
  @IsNotEmpty()
  @IsPlainDialResourceId()
  @MaxLength(1024)
  @ApiProperty({
    description: "The skill's resource path within the caller's own bucket",
    example: 'team-a/docs-helper',
  })
  path!: string;
}
