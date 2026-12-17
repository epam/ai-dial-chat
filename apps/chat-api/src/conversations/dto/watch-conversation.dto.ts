import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches, MinLength } from 'class-validator';
import {
  CONVERSATION_PATH_VALIDATION_MESSAGE,
  IsConversationPath,
} from '../../common/validators/conversation-path.validator';
import { IsNotProjectConversationLocator } from './not-project-conversation-locator.validator';

export class WatchConversationBodyDto {
  @ApiProperty({
    description:
      'Plain conversation sub-path (not percent-encoded, bucket-stripped), e.g. "gpt-4o__My Chat".',
    example: 'gpt-4o__My Chat',
  })
  @IsString()
  @MinLength(1)
  @IsConversationPath()
  @Matches(/^[^\\]*$/, { message: CONVERSATION_PATH_VALIDATION_MESSAGE })
  @IsNotProjectConversationLocator()
  path!: string;
}
