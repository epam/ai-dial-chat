import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import {
  DIAL_RESOURCE_NAME_DESCRIPTION,
  IsDialResourceName,
} from '../../common/validators/dial-entity-name.validator';

export class UpdatePromptDto {
  @ApiPropertyOptional({
    description: `New display name. ${DIAL_RESOURCE_NAME_DESCRIPTION}`,
  })
  @IsOptional()
  @IsString()
  @IsDialResourceName()
  name?: string;

  @ApiPropertyOptional({ description: 'Updated description', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiPropertyOptional({
    description: 'Updated prompt text',
    maxLength: 50000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(50000)
  content?: string;
}
