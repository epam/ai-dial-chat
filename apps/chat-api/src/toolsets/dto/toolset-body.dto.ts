import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
  ValidateNested,
  MaxLength,
} from 'class-validator';
import { LocaleTextEntryDto } from '../../common/dto/locale-text-entry.dto';
import { IsDialCorePath } from '../../common/validators/dial-core-path.validator';
import {
  DISPLAY_NAME_PATTERN,
  DISPLAY_NAME_VALIDATION_MESSAGE,
} from '../../common/validators/display-name.pattern';
import {
  ENTITY_DESCRIPTION_MAX_LENGTH,
  ENTITY_NAME_MAX_LENGTH,
} from '../../common/validators/entity-field-limits';
import {
  LOCALE_CODE_PATTERN,
  LOCALE_CODE_VALIDATION_MESSAGE,
} from '../../common/validators/locale-code.pattern';
import {
  OAUTH_RESOURCE_MAX_LENGTH,
  OAUTH_RESOURCE_PATTERN,
  OAUTH_RESOURCE_VALIDATION_MESSAGE,
} from '../../common/validators/oauth-resource.pattern';
import {
  RESOURCE_FOLDER_PATH_PATTERN,
  RESOURCE_FOLDER_PATH_VALIDATION_MESSAGE,
} from '../../common/validators/resource-folder-path.pattern';
import { IsValidResourceReference } from '../../common/validators/resource-reference.validator';
import {
  RESOURCE_VERSION_PATTERN,
  RESOURCE_VERSION_VALIDATION_MESSAGE,
  STORED_RESOURCE_VERSION_PATTERN,
  STORED_RESOURCE_VERSION_VALIDATION_MESSAGE,
} from '../../common/validators/resource-version.pattern';

export enum ToolsetTransport {
  Http = 'HTTP',
  Sse = 'SSE',
}

export enum ToolsetAuthType {
  None = 'NONE',
  ApiKey = 'API_KEY',
  OAuth = 'OAUTH',
}

/*
 * http(s) URL — allowlist regex so endpoint/URL strings that hit a proxied
 * request or a log line cannot carry unexpected characters. DIAL Core
 * validates the scheme of the endpoint it stores and accepts only http/https
 * ("invalid URI scheme <x>" otherwise); the SSE transport is an ordinary
 * http(s) endpoint chosen through `transport`, not through the URL scheme.
 */
const ENDPOINT_URL_PATTERN = /^https?:\/\/[^\s]+$/;
const ENDPOINT_URL_MESSAGE = 'Must be a valid http(s) URL';

export class ToolsetAuthSettingsBodyDto {
  @ApiProperty({ enum: ToolsetAuthType, example: ToolsetAuthType.None })
  @IsEnum(ToolsetAuthType)
  authenticationType!: ToolsetAuthType;

  @ApiPropertyOptional({ example: 'X-Api-Key' })
  @IsString()
  @IsOptional()
  apiKeyHeader?: string;

  @ApiPropertyOptional({ example: 'my-client-id' })
  @IsString()
  @IsOptional()
  clientId?: string;

  @ApiPropertyOptional({ example: 'my-client-secret' })
  @IsString()
  @IsOptional()
  clientSecret?: string;

  @ApiPropertyOptional({ example: 'https://auth.example.com/authorize' })
  @IsString()
  @IsOptional()
  @Matches(ENDPOINT_URL_PATTERN, { message: ENDPOINT_URL_MESSAGE })
  authorizationEndpoint?: string;

  @ApiPropertyOptional({ example: 'https://auth.example.com/token' })
  @IsString()
  @IsOptional()
  @Matches(ENDPOINT_URL_PATTERN, { message: ENDPOINT_URL_MESSAGE })
  tokenEndpoint?: string;

  @ApiPropertyOptional({ type: [String], example: ['read', 'write'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  scopesSupported?: string[];

  @ApiPropertyOptional({
    example: 'https://chat.example.com/auth/toolset-signin',
  })
  @IsString()
  @IsOptional()
  redirectUri?: string;

  @ApiPropertyOptional({ example: 'S256' })
  @IsString()
  @IsOptional()
  codeChallengeMethod?: string;

  @ApiPropertyOptional({ example: 'abc123' })
  @IsString()
  @IsOptional()
  codeChallenge?: string;

  @ApiPropertyOptional({
    example: 'https://mcp.example.com/mcp',
    maxLength: OAUTH_RESOURCE_MAX_LENGTH,
    description:
      'OAUTH with a static client: the RFC 8707 resource indicator DIAL Core ' +
      'sends on the token exchange. Omitted keeps the stored value, an empty ' +
      'string clears it. DIAL Core rejects it for a dynamically registered client.',
  })
  @IsString()
  @IsOptional()
  @MaxLength(OAUTH_RESOURCE_MAX_LENGTH)
  @Matches(OAUTH_RESOURCE_PATTERN, {
    message: OAUTH_RESOURCE_VALIDATION_MESSAGE,
  })
  resource?: string;
}

export class ToolsetBodyDto {
  @ApiProperty({ example: 'My toolset', maxLength: ENTITY_NAME_MAX_LENGTH })
  @IsString()
  @IsNotEmpty()
  @Matches(DISPLAY_NAME_PATTERN, { message: DISPLAY_NAME_VALIDATION_MESSAGE })
  name!: string;

  @ApiPropertyOptional({ example: '0.0.1' })
  @IsString()
  @IsOptional()
  @Matches(STORED_RESOURCE_VERSION_PATTERN, {
    message: STORED_RESOURCE_VERSION_VALIDATION_MESSAGE,
  })
  version?: string;

  @ApiPropertyOptional({
    example: 'My toolset description',
    maxLength: ENTITY_DESCRIPTION_MAX_LENGTH,
  })
  @IsString()
  @IsOptional()
  @MaxLength(ENTITY_DESCRIPTION_MAX_LENGTH)
  description?: string;

  @ApiPropertyOptional({
    example: 'files/6FEup.../uploads/2026-06/icon.png',
    description:
      'An absolute https?:// URL, or a DIAL file id (files/{bucket}/{path}) ' +
      'picked through the file manager.',
  })
  @IsString()
  @IsOptional()
  @IsValidResourceReference()
  iconUrl?: string;

  @ApiPropertyOptional({ type: [String], example: ['keyword1', 'keyword2'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  topics?: string[];

  /*
   * Additional (non-primary) locale translations for `name`/`description`.
   * Absent/empty means DIAL Core stores plain strings, unchanged from today.
   */
  @ApiPropertyOptional({ type: () => [LocaleTextEntryDto] })
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LocaleTextEntryDto)
  @IsOptional()
  locales?: LocaleTextEntryDto[];

  /*
   * Locale that `name`/`description` are written in. Required when `locales`
   * is non-empty so the backend knows which map key seeds from them;
   * defaults to `'en'` when `locales` is absent.
   */
  @ApiPropertyOptional({ example: 'en' })
  @ValidateIf((o: ToolsetBodyDto) => o.locales != null && o.locales.length > 0)
  @IsString()
  @Matches(LOCALE_CODE_PATTERN, { message: LOCALE_CODE_VALIDATION_MESSAGE })
  primaryLocale?: string;

  /*
   * Empty string is allowed: the toolset editor creates a draft toolset
   * right after its first (General) step, before the endpoint is collected
   * on the second (Settings) step. `ValidateIf` makes every validator below
   * conditional, so a missing `endpoint` (not the same as an empty string)
   * still fails `@IsString()` and is rejected.
   */
  @ApiProperty({ example: 'https://my-toolset.example.com/mcp' })
  @IsString()
  @ValidateIf((o: ToolsetBodyDto) => o.endpoint !== '')
  @Matches(ENDPOINT_URL_PATTERN, { message: ENDPOINT_URL_MESSAGE })
  endpoint!: string;

  @ApiProperty({ enum: ToolsetTransport, example: ToolsetTransport.Http })
  @IsEnum(ToolsetTransport)
  transport!: ToolsetTransport;

  @ApiPropertyOptional({ type: [String], example: ['tool1', 'tool2'] })
  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  allowedTools?: string[];

  @ApiPropertyOptional({ example: 'ff5584b7-a82b-4f4f-bf42-5bf74a3893d6' })
  @IsString()
  @IsOptional()
  reference?: string;

  @ApiProperty({ type: () => ToolsetAuthSettingsBodyDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => ToolsetAuthSettingsBodyDto)
  authSettings!: ToolsetAuthSettingsBodyDto;
}

/** Create body: the shared toolset fields plus where and how to create it. */
export class CreateToolsetBodyDto extends ToolsetBodyDto {
  /* A create writes a new path `{name}__{version}`, so it takes the strict rule on top of the stored one an update uses. */
  @ApiPropertyOptional({ example: '0.0.1' })
  @IsString()
  @IsOptional()
  @Matches(RESOURCE_VERSION_PATTERN, {
    message: RESOURCE_VERSION_VALIDATION_MESSAGE,
  })
  override version?: string;

  @ApiPropertyOptional({
    example: 'Search',
    description:
      "Plain-text personal folder to create the toolset in, relative to the caller's bucket. Omit or leave empty for the root.",
  })
  @IsString()
  @IsOptional()
  @IsDialCorePath()
  @Matches(RESOURCE_FOLDER_PATH_PATTERN, {
    message: RESOURCE_FOLDER_PATH_VALIDATION_MESSAGE,
  })
  folderPath?: string;

  @ApiPropertyOptional({
    default: false,
    description:
      'Never overwrite an existing toolset: answer 409 when `{name}__{version}` is already taken in the folder.',
  })
  @IsBoolean()
  @IsOptional()
  createOnly?: boolean;
}

export class MutatedToolsetDto {
  @ApiProperty({
    example: 'toolsets/encrypted-bucket/My%20toolset__0.0.1',
  })
  id!: string;
}
