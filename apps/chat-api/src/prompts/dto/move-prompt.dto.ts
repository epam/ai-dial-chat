import { ApiProperty } from '@nestjs/swagger';
import { IsString, ValidateIf } from 'class-validator';
import { IsDialResourceId } from '../../common/validators/dial-resource-id.validator';

export class MovePromptDto {
  @ApiProperty({
    description: 'Target folder path. Empty string to move to root.',
    example: 'Work/AI',
  })
  @ValidateIf((_object, value) => value !== '')
  @IsString()
  @IsDialResourceId()
  targetFolderId!: string;
}
