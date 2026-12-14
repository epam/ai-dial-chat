import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import {
  BUCKET_NAME_PATTERN,
  BUCKET_NAME_VALIDATION_MESSAGE,
} from '../../common/validators/bucket-name.pattern';
import { IsPlainDialResourceId } from '../../common/validators/dial-resource-id.validator';
import { SkillFilePathField } from './skill-file-path.dto';

/** The bucket every skill request names; a request adds the path it addresses. */
export class SkillBucketQueryDto {
  @IsString()
  @IsNotEmpty()
  @Matches(BUCKET_NAME_PATTERN, { message: BUCKET_NAME_VALIDATION_MESSAGE })
  @MaxLength(256)
  @ApiProperty({ description: 'DIAL Core bucket name', example: 'my-bucket' })
  bucket!: string;
}

/** Query params for `GET /api/v1/skills/download` (whole-skill download). */
export class SkillResourceQueryDto extends SkillBucketQueryDto {
  @IsString()
  @IsNotEmpty()
  @IsPlainDialResourceId()
  @MaxLength(1024)
  @ApiProperty({
    description: "The skill's resource path within the bucket",
    example: 'team-a/docs-helper',
  })
  path!: string;
}

/** Query params for `GET /api/v1/skills/files/download` (single-file download). */
export class SkillFileResourceQueryDto extends SkillResourceQueryDto {
  @SkillFilePathField()
  filePath!: string;
}
