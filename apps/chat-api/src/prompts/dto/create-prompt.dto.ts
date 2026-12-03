import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import {
  DIAL_RESOURCE_NAME_DESCRIPTION,
  IsDialResourceName,
} from '../../common/validators/dial-entity-name.validator';
import { IsDialResourceId } from '../../common/validators/dial-resource-id.validator';

export class CreatePromptDto {
  @ApiProperty({
    description: `Prompt name. ${DIAL_RESOURCE_NAME_DESCRIPTION}`,
    example: 'My Prompt',
  })
  @IsString()
  @IsDialResourceName()
  name!: string;

  @ApiPropertyOptional({
    description: 'Optional description',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({
    description: 'Prompt text. May contain {{variableName}} placeholders.',
    maxLength: 50000,
  })
  @IsString()
  @MaxLength(50000)
  content!: string;

  @ApiPropertyOptional({
    description: 'Parent folder path. Empty string or omit for root.',
    example: 'Work/AI',
  })
  @IsOptional()
  @ValidateIf((_object, value) => value !== '')
  @IsString()
  @IsDialResourceId()
  folderId?: string;
}
