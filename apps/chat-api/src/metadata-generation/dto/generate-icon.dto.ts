import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { MaxCodePoints } from '../../common/validators/max-code-points.validator';
import {
  DESCRIPTION_NAME_MAX_CODE_POINTS,
  TOPIC_MAX_CODE_POINTS,
  TOPICS_MAX_ITEMS,
} from './generate-description.dto';
import { MetadataGenerationIconEntityType } from './metadata-generation-icon-entity-type.enum';

export const ICON_DESCRIPTION_MAX_CODE_POINTS = 2000;

export class GenerateIconRequestDto {
  @ApiProperty({
    enum: MetadataGenerationIconEntityType,
    enumName: 'MetadataGenerationIconEntityType',
    description:
      'Kind of entity the icon is for; prompts and skills have no icon',
    example: MetadataGenerationIconEntityType.Toolset,
  })
  @IsEnum(MetadataGenerationIconEntityType)
  entityType!: MetadataGenerationIconEntityType;

  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: DESCRIPTION_NAME_MAX_CODE_POINTS,
    description:
      'Nonblank entity name as typed in the editor, at most 256 Unicode code points',
    example: 'GitHub Tools',
  })
  @IsString()
  @Matches(/\S/u, { message: 'name must contain non-whitespace characters' })
  @MaxCodePoints(DESCRIPTION_NAME_MAX_CODE_POINTS)
  name!: string;

  @ApiPropertyOptional({
    type: String,
    maxLength: ICON_DESCRIPTION_MAX_CODE_POINTS,
    description:
      'Description as typed in the editor, at most 2000 Unicode code points',
    example: 'Search repositories and review pull requests.',
  })
  @IsOptional()
  @IsString()
  @MaxCodePoints(ICON_DESCRIPTION_MAX_CODE_POINTS)
  description?: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: TOPICS_MAX_ITEMS,
    description:
      'Tags as typed in the editor: at most 20 items of at most 64 Unicode code points each',
    example: ['git'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TOPICS_MAX_ITEMS)
  @IsString({ each: true })
  @MaxCodePoints(TOPIC_MAX_CODE_POINTS, { each: true })
  topics?: string[];
}

export class GeneratedIconDto {
  @ApiProperty({
    type: String,
    description:
      'DIAL file reference of the newly written icon in the caller bucket, in the form an entity icon field stores',
    example: 'files/ExampleBucketId/uploads/generated-icons/0b7c2e4a/icon.svg',
  })
  iconUrl!: string;
}
