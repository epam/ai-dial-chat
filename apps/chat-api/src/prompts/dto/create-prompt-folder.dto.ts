import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, ValidateIf } from 'class-validator';
import {
  DIAL_RESOURCE_NAME_DESCRIPTION,
  IsDialResourceName,
} from '../../common/validators/dial-entity-name.validator';
import { IsDialResourceId } from '../../common/validators/dial-resource-id.validator';

export class CreatePromptFolderDto {
  @ApiProperty({
    description: `Folder name. ${DIAL_RESOURCE_NAME_DESCRIPTION}`,
    example: 'AI',
  })
  @IsString()
  @IsDialResourceName()
  name!: string;

  @ApiPropertyOptional({
    description: 'Parent folder path. Omit or leave empty to create at root.',
    example: 'Work',
  })
  @IsOptional()
  @ValidateIf((_object, value) => value !== '')
  @IsString()
  @IsDialResourceId()
  parentId?: string;
}
