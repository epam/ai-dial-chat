import { ApiProperty } from '@nestjs/swagger';
import { UnpublishOutcome } from '../../publish/dto/unpublish-outcome.enum';

/**
 * Response body for `POST /api/v1/conversations/unpublish`.
 *
 * The field names deliberately differ from
 * {@link PublishConversationResultDto}'s `publishedAt`/`publishedBy`: DIAL
 * Core files a removal request. Only `outcome` says whether it was approved
 * in the same call (`removed`) or still awaits an administrator
 * (`requested`); no other field may assert removal.
 */
export class UnpublishConversationResultDto {
  @ApiProperty({ example: 'conversations/bucket-123/my-conversation-abc' })
  path!: string;

  @ApiProperty({ example: 'Organization/Data Science/Shared chats' })
  folderPath!: string;

  @ApiProperty({ example: '2026-08-13T10:00:00.000Z' })
  requestedAt!: string;

  @ApiProperty({ example: 'Test User' })
  requestedBy!: string;

  @ApiProperty({
    description:
      '`removed` when the caller may approve and the removal was approved in the same call; `requested` when the request awaits an administrator.',
    enum: UnpublishOutcome,
    enumName: 'UnpublishOutcome',
    example: UnpublishOutcome.Requested,
  })
  outcome!: UnpublishOutcome;
}
