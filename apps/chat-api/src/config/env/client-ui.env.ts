import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';
import {
  CONTENT_LOCALE_MAX_LENGTH,
  CONTENT_LOCALE_PATTERN,
  IsBcp47LocaleList,
  parseContentLocaleList,
} from '../content-locales';
import { CHAT_APP_ID, canonicalAppId } from './app-ids';
import {
  APP_ID_PATTERN,
  IFRAME_ORIGIN_PATTERN,
  ONBOARDING_HINT_TARGET_PATTERN,
} from './env-patterns';

/** The identifiers a deployment serves when `CLIENT_CONFIG_APP_IDS` is absent or blank. */
export const DEFAULT_CLIENT_CONFIG_APP_IDS: readonly string[] = [CHAT_APP_ID];

/** The most identifiers one deployment may serve. */
export const MAX_CLIENT_CONFIG_APP_IDS = 16;

/** The most extra onboarding hint targets one deployment may accept. */
export const MAX_ONBOARDING_HINT_EXTRA_TARGETS = 100;

/** The longest extra onboarding hint target name. */
export const MAX_ONBOARDING_HINT_TARGET_LENGTH = 64;

/*
 * Parses `ONBOARDING_HINT_EXTRA_TARGETS`: unset or blank is `[]`; a JSON
 * array has its string entries trimmed and de-duplicated, keeping the first
 * position. Anything else — unparsable JSON, a non-array — is returned as-is
 * so `@IsArray` rejects it and startup names the variable.
 */
const parseOnboardingHintExtraTargets = (value: unknown): unknown => {
  if (value == null) {
    return [];
  }
  if (Array.isArray(value)) {
    return value;
  }
  const raw = String(value).trim();
  if (raw.length === 0) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return raw;
  }
  if (!Array.isArray(parsed)) {
    return raw;
  }
  return [
    ...new Set(
      parsed.map((entry: unknown) =>
        typeof entry === 'string' ? entry.trim() : entry,
      ),
    ),
  ];
};

/*
 * Splits a comma-separated list, trims each entry, and drops blank and
 * repeated entries while keeping the first occurrence's position.
 */
const parseUniqueCommaList = (value: unknown): string[] => [
  ...new Set(
    String(value)
      .split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0),
  ),
];

/** Values forwarded to the client: announcements, deployment defaults, visualizers, overlay and UI features. */
export class ClientUiEnv {
  @IsOptional()
  @IsString()
  DEFAULT_DEPLOYMENT?: string;

  @IsOptional()
  @IsString()
  CUSTOM_CLIENT_VARIABLES?: string;

  @IsOptional()
  @IsString()
  ANNOUNCEMENT_HTML_MESSAGE?: string;

  @IsOptional()
  @IsString()
  ANNOUNCEMENT_TITLE?: string;

  @IsOptional()
  @IsString()
  ANNOUNCEMENT_DESCRIPTION?: string;

  @IsOptional()
  @IsString()
  ANNOUNCEMENTS?: string;

  @IsOptional()
  @IsString()
  ONBOARDING_HINTS?: string;

  /*
   * Target names `ONBOARDING_HINTS` accepts beyond the built-in
   * `OnboardingHintTarget` values, for a custom chat application that
   * resolves its own elements. Server-only; validated here so a malformed
   * list fails startup instead of silently dropping the hints that use it.
   */
  @IsOptional()
  @Transform(({ value }) => parseOnboardingHintExtraTargets(value))
  @IsArray({
    message:
      'ONBOARDING_HINT_EXTRA_TARGETS must be a JSON array of target names, for example ["models","models-search"]',
  })
  @ArrayMaxSize(MAX_ONBOARDING_HINT_EXTRA_TARGETS, {
    message: `ONBOARDING_HINT_EXTRA_TARGETS must list at most ${MAX_ONBOARDING_HINT_EXTRA_TARGETS} target names`,
  })
  @IsString({
    each: true,
    message: 'Each ONBOARDING_HINT_EXTRA_TARGETS entry must be a string',
  })
  @MaxLength(MAX_ONBOARDING_HINT_TARGET_LENGTH, {
    each: true,
    message: `Each ONBOARDING_HINT_EXTRA_TARGETS entry must be at most ${MAX_ONBOARDING_HINT_TARGET_LENGTH} characters`,
  })
  @Matches(ONBOARDING_HINT_TARGET_PATTERN, {
    each: true,
    message:
      'Each ONBOARDING_HINT_EXTRA_TARGETS entry must be lowercase kebab-case (a-z and 0-9 words joined by single hyphens)',
  })
  ONBOARDING_HINT_EXTRA_TARGETS?: string[] = [];

  @IsOptional()
  @IsString()
  FOOTER_HTML_MESSAGE?: string;

  @IsOptional()
  @IsString()
  WELCOME_SCREEN_DESCRIPTION?: string;

  /*
   * Deliberately unconstrained: this is an opaque display string, and CI
   * stamps take many shapes (0.45.0, 0.45.0-rc.3, 2026.08.10+a1b2c3d).
   * Outbound HTTP metadata uses a separately normalized representation.
   */
  @IsOptional()
  @IsString()
  CHAT_VERSION?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value == null || value === '') return [];
    return String(value)
      .split(',')
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0);
  })
  @IsString({ each: true })
  FEATURED_MODEL_IDS?: string[] = [];

  @IsOptional()
  @Transform(({ value }) => {
    if (value == null || value === '') return [];
    return String(value)
      .split(',')
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0);
  })
  @IsString({ each: true })
  HIDDEN_ENTITY_TAGS?: string[] = [];

  /*
   * The application identifiers `GET /api/v1/client-config` accepts as
   * `appId`. A blank value means the default, so an empty Helm value cannot
   * lock every frontend out.
   */
  @IsOptional()
  @Transform(({ value }) => {
    if (value == null) return [...DEFAULT_CLIENT_CONFIG_APP_IDS];
    /*
     * The legacy identifier is replaced before de-duplication, so listing
     * both spellings serves one identifier.
     */
    const ids = [...new Set(parseUniqueCommaList(value).map(canonicalAppId))];
    return ids.length > 0 ? ids : [...DEFAULT_CLIENT_CONFIG_APP_IDS];
  })
  @IsArray()
  @ArrayMaxSize(MAX_CLIENT_CONFIG_APP_IDS, {
    message: `CLIENT_CONFIG_APP_IDS must list at most ${MAX_CLIENT_CONFIG_APP_IDS} application identifiers`,
  })
  @Matches(APP_ID_PATTERN, {
    each: true,
    message:
      'Each CLIENT_CONFIG_APP_IDS entry must be a lowercase application identifier of 1-63 characters (a-z, 0-9 and hyphens, not starting with a hyphen)',
  })
  CLIENT_CONFIG_APP_IDS?: string[] = [...DEFAULT_CLIENT_CONFIG_APP_IDS];

  @IsOptional()
  @IsUrl({ require_tld: false })
  DEV_QUICKAPPS_EDITOR_URL?: string;

  @IsOptional()
  @IsUrl({ require_tld: false })
  DEV_DIAL_LOOP_EDITOR_URL?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value == null || value === '') return [];
    return String(value)
      .split(',')
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0);
  })
  @Matches(IFRAME_ORIGIN_PATTERN, {
    each: true,
    message:
      'Each allowed iframe origin must be an origin URL (scheme://host[:port], no path or query string) or a single leading-wildcard-label pattern (scheme://*.host[:port])',
  })
  ALLOWED_IFRAME_ORIGINS?: string[] = [];

  @IsOptional()
  @Transform(({ obj, key }) => {
    /*
     * Reads the raw source value (not `value`, which class-transformer's
     * `enableImplicitConversion` may have already coerced to `true` for any
     * non-empty string, including the literal string "false") so an env var
     * explicitly set to "false"/"0"/"no" parses to `false` as intended.
     */
    const raw = (obj as Record<string, unknown>)[key];
    if (raw == null) return undefined;
    if (typeof raw === 'boolean') return raw;
    return !['false', '0', 'no'].includes(String(raw).toLowerCase());
  })
  @IsBoolean()
  OVERLAY_ENABLED?: boolean = false;

  @IsOptional()
  @Transform(({ obj, key }) => {
    const raw = (obj as Record<string, unknown>)[key];
    if (raw == null) return undefined;
    if (typeof raw === 'boolean') return raw;
    return !['false', '0', 'no'].includes(String(raw).toLowerCase());
  })
  @IsBoolean()
  OVERLAY_SANDBOX_ENABLED?: boolean = false;

  @IsOptional()
  @Transform(({ value }) => {
    if (value == null || value === '') return [];
    return String(value)
      .split(',')
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0);
  })
  @IsString({ each: true })
  FILE_MANAGER_AVAILABLE_TABS?: string[] = [];

  @IsOptional()
  @Transform(({ value }) => {
    if (value == null || value === '') return null;
    const parts = String(value)
      .split(',')
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0);
    return parts.length > 0 ? parts : null;
  })
  @IsString({ each: true })
  ENABLED_UI_FEATURES?: string[] | null = null;

  @IsOptional()
  @Transform(({ obj, key }) => {
    const raw = (obj as Record<string, unknown>)[key];
    if (raw == null) return undefined;
    if (typeof raw === 'boolean') return raw;
    return !['false', '0', 'no'].includes(String(raw).toLowerCase());
  })
  @IsBoolean()
  DEFAULT_DEPLOYMENT_PINNED?: boolean = false;

  @IsOptional()
  @Transform(({ obj, key }) => {
    const raw = (obj as Record<string, unknown>)[key];
    if (raw == null) return undefined;
    if (typeof raw === 'boolean') return raw;
    /*
     * Fail closed: this flag lets an iframe send messages as the user, so
     * only an explicit truthy value turns it on.
     */
    return ['true', '1', 'yes'].includes(String(raw).trim().toLowerCase());
  })
  @IsBoolean()
  ALLOW_VISUALIZER_SEND_MESSAGES?: boolean = false;

  @IsOptional()
  @Transform(({ obj, key }) => {
    const raw = (obj as Record<string, unknown>)[key];
    if (raw == null) return undefined;
    if (typeof raw === 'boolean') return raw;
    /*
     * Fail closed: this flag makes the chat run agent-supplied HTML and
     * scripts inline in a message, so only an explicit truthy value turns it
     * on.
     */
    return ['true', '1', 'yes'].includes(String(raw).trim().toLowerCase());
  })
  @IsBoolean()
  INLINE_HTML_WIDGETS_ENABLED?: boolean = false;

  @IsOptional()
  @IsString()
  CUSTOM_VISUALIZERS?: string;

  @IsOptional()
  @IsString()
  APPLICATION_VISUALIZERS?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value == null || value === '') return [];
    return String(value)
      .split(',')
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0);
  })
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  PUBLICATION_FILTER_SOURCES?: string[] = [];

  /*
   * Additional content locales authors can translate a toolset's or
   * application's Name/Description into (comma-separated BCP-47 tags).
   * No property initialiser on purpose: an absent value stays `undefined` so
   * the deprecated AVAILABLE_LOCALES fallback can apply, while a present but
   * empty value (`[]`) switches the list off and wins over the legacy one.
   */
  @IsOptional()
  @Transform(({ value }) => parseContentLocaleList(value))
  @IsArray()
  @Matches(CONTENT_LOCALE_PATTERN, { each: true })
  @MaxLength(CONTENT_LOCALE_MAX_LENGTH, { each: true })
  @IsBcp47LocaleList()
  ADDITIONAL_CONTENT_LOCALES?: string[];

  /*
   * Deprecated 0.x name for ADDITIONAL_CONTENT_LOCALES, read only when the new
   * variable is absent. Brackets and quotes are stripped the way 0.x did, so
   * `["ar","en"]` and `ar,en` are equivalent. Content locales only — 1.0 UI
   * languages and the primary locale are not configured here.
   */
  @IsOptional()
  @Transform(({ value }) =>
    parseContentLocaleList(value, { stripLegacyDecoration: true }),
  )
  @IsArray()
  @Matches(CONTENT_LOCALE_PATTERN, { each: true })
  @MaxLength(CONTENT_LOCALE_MAX_LENGTH, { each: true })
  @IsBcp47LocaleList()
  AVAILABLE_LOCALES?: string[];
}
