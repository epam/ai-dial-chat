import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';
import { THEME_ASSET_ID_PATTERN } from '../types/theme-catalog';

export class GetThemeAssetDto {
  @ApiProperty({
    description:
      'Branding asset ID: lowercase letters, digits and dashes, at most 96 characters, ending with the first 16 hex characters of its SHA-256.',
    example: 'acme-logo-3f9a1c2b7d4e5f60',
    type: String,
  })
  @IsString()
  @Matches(THEME_ASSET_ID_PATTERN, {
    message: 'assetId must be a lowercase asset identifier',
  })
  assetId!: string;
}
