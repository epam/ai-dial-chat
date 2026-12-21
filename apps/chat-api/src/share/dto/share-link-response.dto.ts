import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ShareAccess } from './create-share-link.dto';
import { ShareDependenciesDto } from './share-dependencies.dto';

/** Response body for `POST /api/v1/share`. */
export class ShareLinkResponseDto {
  @ApiProperty({
    description: 'Absolute shareable URL for the entity.',
    example: 'https://chat.dialx.ai/marketplace/share/gpt-4o',
  })
  url!: string;

  @ApiProperty({
    required: false,
    description:
      'Days until the DIAL Core invitation expires, rounded up. Omitted when DIAL Core does not report a usable expiry.',
    example: 3,
  })
  expiresInDays?: number;

  @ApiProperty({
    required: false,
    description:
      'Hours until the DIAL Core invitation expires, rounded up. Lets a client describe a TTL shorter than a day, which `expiresInDays` rounds up to 1. Omitted together with `expiresInDays`.',
    example: 72,
  })
  expiresInHours?: number;

  @ApiProperty({
    description:
      'Access levels granted to holders of the share link. Edit access implies view access, so this is `[View, Edit]` rather than `[Edit]` alone.',
    enum: ShareAccess,
    isArray: true,
    example: [ShareAccess.View],
  })
  access!: ShareAccess[];

  @ApiPropertyOptional({
    type: ShareDependenciesDto,
    description:
      'What the link grants besides the item and what it does not. Present for an application or a conversation, absent for every other kind of item.',
  })
  dependencies?: ShareDependenciesDto;
}
