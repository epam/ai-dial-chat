import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';
import { IsNotProjectConversationLocator } from './not-project-conversation-locator.validator';

export class ConversationPathDto {
  @ApiProperty({
    description:
      'Plain conversation path (not percent-encoded): the listed id decoded once. May contain slashes.',
    example: 'gpt-4o__My Conversation__UUID',
  })
  @IsString()
  @MinLength(1)
  @IsNotProjectConversationLocator()
  path!: string;
}
