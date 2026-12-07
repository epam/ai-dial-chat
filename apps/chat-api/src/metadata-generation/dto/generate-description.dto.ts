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
import { MetadataGenerationEntityType } from './metadata-generation-entity-type.enum';

export const DESCRIPTION_NAME_MAX_CODE_POINTS = 256;
export const TOPICS_MAX_ITEMS = 20;
export const TOPIC_MAX_CODE_POINTS = 64;

export class GenerateDescriptionRequestDto {
  @ApiProperty({
    enum: MetadataGenerationEntityType,
    enumName: 'MetadataGenerationEntityType',
    description: 'Kind of entity the Description is for',
    example: MetadataGenerationEntityType.Application,
  })
  @IsEnum(MetadataGenerationEntityType)
  entityType!: MetadataGenerationEntityType;

  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: DESCRIPTION_NAME_MAX_CODE_POINTS,
    description:
      'Nonblank entity name as typed in the editor, at most 256 Unicode code points',
    example: 'Travel Policy Helper',
  })
  @IsString()
  @Matches(/\S/u, { message: 'name must contain non-whitespace characters' })
  @MaxCodePoints(DESCRIPTION_NAME_MAX_CODE_POINTS)
  name!: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: TOPICS_MAX_ITEMS,
    description:
      'Tags as typed in the editor: at most 20 items of at most 64 Unicode code points each',
    example: ['travel', 'hr'],
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(TOPICS_MAX_ITEMS)
  @IsString({ each: true })
  @MaxCodePoints(TOPIC_MAX_CODE_POINTS, { each: true })
  topics?: string[];
}

export class GeneratedDescriptionDto {
  @ApiProperty({
    type: String,
    minLength: 1,
    maxLength: 500,
    description:
      'Plain-text, single-line Description of at most 500 characters',
    example: 'Helps employees find and understand the company travel policy.',
  })
  description!: string;
}
