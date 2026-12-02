import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import {
  DIAL_RESOURCE_NAME_DESCRIPTION,
  IsDialResourceName,
} from '../../common/validators/dial-entity-name.validator';

export class RenamePromptFolderDto {
  @ApiProperty({
    description: `New folder name. ${DIAL_RESOURCE_NAME_DESCRIPTION}`,
    example: 'Machine Learning',
  })
  @IsString()
  @IsDialResourceName()
  name!: string;
}
