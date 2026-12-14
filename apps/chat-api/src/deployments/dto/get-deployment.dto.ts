import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength } from 'class-validator';
import { IsPlainDialResourceId } from '../../common/validators/dial-resource-id.validator';

export class GetDeploymentDto {
  @ApiProperty({
    description:
      'DIAL deployment identifier. Slash-separated identifiers must be percent-encoded as one request path parameter.',
    example: 'applications/bucket/My App',
    maxLength: 2048,
  })
  @IsString()
  @MaxLength(2048)
  @IsPlainDialResourceId()
  deployment!: string;
}
