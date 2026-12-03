import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { IsDialResourceId } from '../../common/validators/dial-resource-id.validator';

export class RequiredPromptPathDto {
  @ApiProperty({
    description: 'Prompt path within the prompts namespace',
    example: 'Work/AI/my-prompt',
    maxLength: 2048,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  @IsDialResourceId()
  path!: string;
}
