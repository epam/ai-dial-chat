import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { IsDialResourceId } from '../../common/validators/dial-resource-id.validator';

/** Query of `GET /api/v1/share/invitations/:invitationId`. */
export class AcceptInvitationQueryDto {
  @ApiPropertyOptional({
    description:
      'DIAL Core resource id of the item the link was created for (the `item` parameter of the share link). Used to pick the item when the invitation holds several resources; ignored when it names none of them.',
    example: 'applications/bucket-1/Helper__1.0.0',
  })
  @IsOptional()
  @IsString()
  @IsDialResourceId()
  itemId?: string;
}
