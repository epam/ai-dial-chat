import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsObject, IsOptional, IsUUID } from 'class-validator';
import { ConversationResponseDto } from '../../openapi/openapi-response.dto';
import { ConversationPathDto } from './conversation-path.dto';

export class SaveConversationQueryDto extends ConversationPathDto {}

export class SaveConversationBodyDto {
  @ApiProperty({
    description: 'Full conversation object to persist',
    type: ConversationResponseDto,
  })
  @IsObject()
  conversation!: ConversationResponseDto;

  @ApiPropertyOptional({
    description:
      "Id of the generation whose rejected terminal save this request recovers. When the stored conversation still holds that generation's live foreground marker, the body's copy of the marked message is stored and the marker is removed; otherwise the field is ignored.",
    example: 'cfeaf733-4ecd-4898-ad3b-d6835c0b5fc8',
    format: 'uuid',
  })
  @IsOptional()
  @IsUUID('4')
  settlesGenerationId?: string;
}
