import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** One selectable theme in the canonical catalog. */
export class ThemeCatalogThemeDto {
  @ApiProperty({
    description: 'Unique theme ID. Duplicates are dropped; the first wins.',
    example: 'dark',
  })
  id!: string;

  @ApiProperty({
    description: 'Human-readable theme name shown in the theme picker.',
    example: 'Dark',
  })
  displayName!: string;

  @ApiProperty({
    description:
      'CSS custom-property values keyed by token name (without the `--` prefix). Token names are not camel-cased.',
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { 'bg-layer-0': '#090D13', 'text-primary': '#F3F4F6' },
  })
  colors!: Record<string, string>;

  @ApiPropertyOptional({
    description:
      'Theme logo file name, usable with GET /api/themes/icon. From the legacy `app-logo` key.',
    example: 'logo-dark.svg',
  })
  appLogo?: string;
}

/**
 * Global images shared by every theme. An allowlist: keys Chat does not read
 * (Model Garden, admin) are not part of the canonical catalog.
 */
export class ThemeCatalogImagesDto {
  @ApiPropertyOptional({
    description: 'Logo file name for light themes. From `chat-logo-light`.',
    example: 'chat-logo-light.svg',
  })
  chatLogoLight?: string;

  @ApiPropertyOptional({
    description: 'Logo file name for the dark theme. From `chat-logo-dark`.',
    example: 'chat-logo-dark.svg',
  })
  chatLogoDark?: string;

  @ApiPropertyOptional({
    description: 'Favicon file name. From `chat-favicon`.',
    example: 'chat-favicon.png',
  })
  chatFavicon?: string;

  @ApiPropertyOptional({
    description:
      'Icon file name shown above the greeting on the empty-chat screen. From `chat-welcome-icon`.',
    example: 'chat-welcome-icon.svg',
  })
  chatWelcomeIcon?: string;

  @ApiPropertyOptional({
    description: 'Fallback add-on icon file name. From `default-addon`.',
    example: 'default-addon.svg',
  })
  defaultAddon?: string;

  @ApiPropertyOptional({
    description: 'Fallback model icon file name. From `default-model`.',
    example: 'default-model.svg',
  })
  defaultModel?: string;

  @ApiPropertyOptional({
    description: 'Legacy favicon file name. From `favicon`.',
    example: 'favicon.png',
  })
  favicon?: string;
}

/**
 * The canonical camelCase theme catalog, normalized from the themes host's
 * legacy `config.json`.
 */
export class ThemeCatalogDto {
  @ApiProperty({
    description: 'Every valid configured theme, in configuration order.',
    type: [ThemeCatalogThemeDto],
  })
  themes!: ThemeCatalogThemeDto[];

  @ApiProperty({
    description: 'Global images shared by every theme.',
    type: ThemeCatalogImagesDto,
  })
  images!: ThemeCatalogImagesDto;
}
