import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

/** Query of `GET /api/v1/share/invitations/:invitationId`. */
export class AcceptInvitationQueryDto {
  @ApiPropertyOptional({
    description:
      'Resource id of the item the link was created for (the `item` parameter of the share link). Used to pick the item when the invitation holds several resources. It is only compared with the invitation’s own resources, so a value that names none of them, is not a resource id at all, or is too long to have come from a share link is ignored and the item is chosen by kind. It never fails the request.',
    example: 'applications/bucket-1/Helper__1.0.0',
  })
  @IsOptional()
  @IsString()
  itemId?: string;
}
