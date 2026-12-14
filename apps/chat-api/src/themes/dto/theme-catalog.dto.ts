import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { ThemeAssetMediaType, ThemeColorScheme } from '../types/theme-catalog';

/** The theme pair `System` follows: one theme per operating-system scheme. */
export class ThemeCatalogSystemThemeIdsDto {
  @ApiProperty({
    description: 'Theme ID used while the OS prefers a light scheme.',
    example: 'light',
  })
  light!: string;

  @ApiProperty({
    description: 'Theme ID used while the OS prefers a dark scheme.',
    example: 'dark',
  })
  dark!: string;
}

/**
 * A registered branding asset. Its bytes are served by
 * `GET /api/v1/themes/assets/{assetId}`; the upstream path is never exposed.
 */
export class ThemeCatalogAssetDto {
  @ApiProperty({
    description: 'Media type the asset is served with.',
    enum: ThemeAssetMediaType,
    enumName: 'ThemeAssetMediaType',
    example: ThemeAssetMediaType.Svg,
  })
  mediaType!: ThemeAssetMediaType;

  @ApiProperty({
    description: 'Exact byte length of the asset.',
    example: 6287,
  })
  bytes!: number;

  @ApiProperty({
    description: 'Lowercase hex SHA-256 of the asset bytes.',
    example: '3f9a1c2b7d4e5f60a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718',
  })
  sha256!: string;
}

/** Per-theme branding; each field names a registered asset. */
export class ThemeCatalogBrandingDto {
  @ApiPropertyOptional({
    description: 'Asset ID of the header logo for this theme.',
    example: 'acme-logo-3f9a1c2b7d4e5f60',
  })
  logoAssetId?: string;

  @ApiPropertyOptional({
    description: 'Asset ID of the favicon for this theme.',
    example: 'acme-favicon-0b1c2d3e4f5a6b7c',
  })
  faviconAssetId?: string;

  @ApiPropertyOptional({
    description: 'Asset ID of the empty-chat welcome icon for this theme.',
    example: 'acme-welcome-8e2d4a6c0f1b3957',
  })
  welcomeIconAssetId?: string;
}

/** A celebration pack version a theme prefers for one event. */
export class ThemeCatalogPackRefDto {
  @ApiProperty({
    description: 'Pack ID, lowercase kebab-case.',
    example: 'new-year-default',
  })
  packId!: string;

  @ApiProperty({
    description: 'Pack version, strict semver.',
    example: '1.5.1',
  })
  version!: string;
}

/**
 * One selectable theme in the canonical catalog.
 *
 * `ThemeCatalogPackRefDto` is reachable only through an `additionalProperties`
 * `$ref`, which Swagger does not follow when collecting schemas.
 */
@ApiExtraModels(ThemeCatalogPackRefDto)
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

  @ApiPropertyOptional({
    description:
      'Whether the theme paints light or dark surfaces. Absent: the client infers it.',
    enum: ThemeColorScheme,
    enumName: 'ThemeColorScheme',
    example: ThemeColorScheme.Dark,
  })
  colorScheme?: ThemeColorScheme;

  @ApiPropertyOptional({
    description:
      'Theme-specific branding. Only references to registered assets are kept.',
    type: ThemeCatalogBrandingDto,
  })
  branding?: ThemeCatalogBrandingDto;

  @ApiPropertyOptional({
    description:
      'Preferred celebration pack per event ID. Shape-checked only; the client uses a binding only when the celebration index lists it.',
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(ThemeCatalogPackRefDto) },
    example: { 'new-year': { packId: 'new-year-default', version: '1.5.1' } },
  })
  celebrationPacks?: Record<string, ThemeCatalogPackRefDto>;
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
 * legacy `config.json`. `ThemeCatalogAssetDto` is registered explicitly for
 * the same `$ref` reason as `ThemeCatalogPackRefDto`.
 */
@ApiExtraModels(ThemeCatalogAssetDto)
export class ThemeCatalogDto {
  @ApiPropertyOptional({
    description: 'Catalog schema version. Absent: a legacy catalog.',
    example: 1,
  })
  schemaVersion?: number;

  @ApiPropertyOptional({
    description: 'Catalog revision published by the themes host.',
    example: '2026-12-10.1',
  })
  revision?: string;

  @ApiPropertyOptional({
    description:
      'Theme a user who has never chosen gets. Always names a served theme.',
    example: 'light',
  })
  defaultThemeId?: string;

  @ApiPropertyOptional({
    description:
      'Themes the System option follows. Both name served themes and differ.',
    type: ThemeCatalogSystemThemeIdsDto,
  })
  systemThemeIds?: ThemeCatalogSystemThemeIdsDto;

  @ApiPropertyOptional({
    description:
      'Registered branding assets keyed by asset ID. Upstream paths are not exposed.',
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(ThemeCatalogAssetDto) },
  })
  assets?: Record<string, ThemeCatalogAssetDto>;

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
