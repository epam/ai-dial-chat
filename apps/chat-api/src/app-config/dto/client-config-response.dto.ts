import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { ManagedConfigState } from '../managed-runtime/managed-runtime.types';
import { SpendingLimitsMode } from '../types/spending-limits-mode';
import { AnnouncementItemDto } from './announcement-item.dto';
import { ApplicationVisualizerDto } from './application-visualizer.dto';
import { CatalogCreationPermissionsDto } from './catalog-creation-permissions.dto';
import { CelebrationDeliveryDto } from './celebration-delivery.dto';
import { CustomVisualizerDto } from './custom-visualizer.dto';
import { OnboardingHintDto } from './onboarding-hint.dto';

/*
 * ApplicationVisualizerDto is reachable only through an additionalProperties
 * $ref, which Swagger does not follow when collecting schemas, so the model
 * has to be registered explicitly or the reference dangles.
 */
@ApiExtraModels(ApplicationVisualizerDto)
export class ClientConfigDto {
  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Whether a text refinement model is configured. Missing means unavailable.',
    example: false,
  })
  aiTextRefinementAvailable?: boolean;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Whether an icon generation model is configured. Independent of the text refinement model. Missing means unavailable.',
    example: false,
  })
  iconGenerationAvailable?: boolean;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    description: 'Maximum files per skill, including the root SKILL.md.',
    example: 100,
  })
  skillUploadMaxFiles?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    description:
      'Maximum number of context files in a project, including retained files on edit.',
    example: 100,
  })
  projectContextMaxFiles?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 100000,
    description:
      'Maximum Unicode code points in project instructions for saving and refinement.',
    example: 32000,
  })
  projectInstructionsMaxLength?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    description: 'Maximum bytes per skill file, including SKILL.md.',
  })
  skillFileUploadMaxBytes?: number;

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    description: 'Maximum total bytes per skill, including SKILL.md.',
  })
  skillUploadMaxTotalBytes?: number;

  @ApiProperty({
    description:
      'Active start-page celebration module ID selected by UI_EVENT. Null when UI_EVENT is absent or none. Event IDs are open-ended; clients ignore IDs not present in their local registry.',
    type: String,
    nullable: true,
    example: 'new-year',
  })
  activeEventId!: string | null;

  @ApiProperty({
    description:
      'Version string of the running chat application. Sourced from CHAT_VERSION; falls back to the workspace root package.json version — the one the release pipeline stamps — when that env var is unset or blank. Always a non-empty string.',
    type: String,
    example: '0.45.0',
  })
  appVersion!: string;

  @ApiProperty({
    description:
      'Deployment ID of the ASR model. Null when ASR is not configured.',
    type: String,
    nullable: true,
    example: 'whisper-1',
  })
  asrModelId!: string | null;

  @ApiProperty({
    description:
      'Maximum audio file size in bytes accepted by the transcription endpoint.',
    example: 5242880,
  })
  transcribeSizeLimitBytes!: number;

  @ApiPropertyOptional({
    description:
      'Operator-configured default deployment ID. Null when not configured.',
    example: 'gpt-4o',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  defaultDeploymentId!: string | null;

  @ApiPropertyOptional({
    description:
      'Public-facing DIAL Core base URL reachable from the browser. Null when DIAL_CORE_EXTERNAL_URL is not configured.',
    example: 'https://dial.example.com',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  dialCoreExternalUrl!: string | null;

  @ApiPropertyOptional({
    description:
      'Isolated-origin URL of the deployed MCP Apps sandbox-proxy app. Null when MCP_APP_SANDBOX_URL is not configured.',
    example: 'https://mcp-app-sandbox.example.com',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  mcpAppSandboxUrl!: string | null;

  @ApiPropertyOptional({
    description:
      'Admin-controlled color theme override for MCP App Views. Null when MCP_APP_THEME is not configured — each client uses its own active theme.',
    enum: ['light', 'dark'],
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  mcpAppTheme!: 'light' | 'dark' | null;

  @ApiPropertyOptional({
    description:
      "Host application identifier sent to MCP App Views in hostContext.userAgent. Null when MCP_APP_USER_AGENT is not configured — the client then falls back to the browser's navigator.userAgent.",
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  mcpAppUserAgent!: string | null;

  @ApiPropertyOptional({
    description:
      'Host application identifier sent to every mounted MCP App as hostInfo.name during its ui/initialize handshake. Null when MCP_APP_HOST_NAME is not configured — defaults to "ai-dial-chat" on the client.',
    type: String,
    nullable: true,
  })
  @IsOptional()
  @IsString()
  mcpAppHostName!: string | null;

  @ApiProperty({
    description:
      'Which File Manager tabs are shown to users, as a set in the fixed order all, my_files, shared, organization. all is present only with at least two source tabs; a configured list with no source tab falls back to all four. Defaults to the All tab plus the three source tabs.',
    type: [String],
    example: ['all', 'my_files', 'shared', 'organization'],
  })
  fileManagerTabs!: string[];

  @ApiProperty({
    description:
      'Whether the chat-overlay embedded runtime mode is enabled. Sourced from OVERLAY_ENABLED.',
    example: false,
  })
  overlayEnabled!: boolean;

  @ApiProperty({
    description:
      'Host origins allowed to embed this app. Sourced from ALLOWED_IFRAME_ORIGINS, the same list used for CSP frame-ancestors/frame-src.',
    type: [String],
    example: ['https://partner.example.com'],
  })
  overlayAllowedOrigins!: string[];

  @ApiPropertyOptional({
    description:
      'Trusted HTTP(S) connection origins from ALLOWED_CONNECT_ORIGINS, including leading *. subdomain patterns. PDF previews use browser credentials for matching external origins and reject redirects. Empty by default; upstream credentialed CORS and browser cookie policy still apply.',
    type: [String],
    default: [],
    example: ['https://documents.example.com'],
  })
  allowedConnectOrigins?: string[];

  @ApiPropertyOptional({
    description:
      'Cross-origin image origins from CONTENT_IMAGE_ALLOWED_ORIGINS, including leading *. subdomain patterns, that Markdown messages and message attachment previews may fetch. The v1 property name is kept for compatibility; the app exposes it as contentImageAllowedOrigins. Empty by default: every external content image is blocked and shown as a placeholder. Server-only UI image hosts are never included.',
    type: [String],
    default: [],
    example: ['https://img.example.com'],
  })
  markdownImageAllowedOrigins?: string[];

  @ApiProperty({
    description:
      'When set, the complete list of OverlayFeature values that are enabled (replace semantics). Sourced from ENABLED_UI_FEATURES, filtered to recognized values. When null, the compiled-in DEFAULT_ENABLED_UI_FEATURES baseline is used. Does not affect an overlay host that supplies its own enabledFeatures.',
    type: [String],
    nullable: true,
    example: [
      'header',
      'likes',
      'conversations-sharing',
      'hide-new-conversation',
    ],
  })
  enabledUiFeatures!: string[] | null;

  @ApiPropertyOptional({
    description:
      'Operator-authored HTML announcement message shown in a dismissible top-of-app banner. Null when ANNOUNCEMENT_HTML_MESSAGE is not configured.',
    example: 'Welcome to <a href="https://your-site.example.com">DIAL</a>!',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  announcementHtml!: string | null;

  @ApiPropertyOptional({
    description:
      'Plain-text heading shown in bold at the start of the announcement banner line. Never interpreted as markup. Null when ANNOUNCEMENT_TITLE is not configured or is blank.',
    example: '🎉 Welcome to DIAL! 🎉',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  announcementTitle!: string | null;

  @ApiPropertyOptional({
    description:
      'Supporting copy shown after the announcement banner title. Sanitized server-side to a safe HTML subset; anchors are forced to target="_blank" with rel="noopener noreferrer". Null when ANNOUNCEMENT_DESCRIPTION is not configured, is blank, or sanitizes away entirely.',
    example: 'Explore our AI offerings with your data.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  announcementDescription!: string | null;

  @ApiProperty({
    description:
      'Announcements listed in the popover behind the banner\'s "+N announcements" pill, in configured order. Empty when ANNOUNCEMENTS is unset or contained no valid entries. Sourced from ANNOUNCEMENTS.',
    type: [AnnouncementItemDto],
  })
  announcements!: AnnouncementItemDto[];

  @ApiProperty({
    description:
      'Onboarding hints the client shows once, step by step, to a user who has not seen them, in configured order. Empty when ONBOARDING_HINTS is unset or contained no valid entries.',
    type: [OnboardingHintDto],
  })
  onboardingHints!: OnboardingHintDto[];

  @ApiPropertyOptional({
    description:
      'Plain-text copy shown below the greeting heading on the new-chat start screen. Never interpreted as markup. Null when WELCOME_SCREEN_DESCRIPTION is not configured or is blank.',
    example:
      'Your secure, all-in-one AI assistant for web search, document analysis, research, brainstorming, and more.',
    nullable: true,
    type: String,
  })
  @IsOptional()
  @IsString()
  welcomeScreenDescription!: string | null;

  @ApiProperty({
    description:
      'Operator-authored HTML footer message shown below the chat input (desktop) and in the mobile user panel. Empty string when FOOTER_HTML_MESSAGE is not configured. Sanitized server-side; supports %%VERSION%% token.',
    example: 'v%%VERSION%% — <a href="https://example.com">Learn more</a>',
    type: String,
  })
  footerHtmlMessage!: string;

  @ApiProperty({
    description:
      'Registry of MIME → visualizer iframe mappings. Sourced from CUSTOM_VISUALIZERS. Empty when unset — the feature is dark by default.',
    type: [CustomVisualizerDto],
  })
  customVisualizers!: CustomVisualizerDto[];

  @ApiProperty({
    description:
      "Registry of application id → grouped visualizer mappings, keyed by a message's effective deployment id. Sourced from APPLICATION_VISUALIZERS. Every attachment an entry claims is delivered to one iframe together; an entry takes precedence over customVisualizers for the attachments it claims. The origin of each entry URL must also appear in ALLOWED_IFRAME_ORIGINS or the browser blocks the iframe. Each entry's passAuthInfo and passExplicitToken are accepted for configuration parity and are not consumed — auth is server-side and the browser holds no access token. Empty when unset — the feature is dark by default.",
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(ApplicationVisualizerDto) },
  })
  applicationVisualizers!: Record<string, ApplicationVisualizerDto>;

  @ApiProperty({
    description:
      'Public client-owned variables from CUSTOM_CLIENT_VARIABLES. Arbitrary JSON object; empty when unset or invalid. The BFF does not interpret its keys. Never put secrets here.',
    type: 'object',
    additionalProperties: true,
    default: {},
  })
  customVariables!: Record<string, unknown>;

  @ApiProperty({
    description:
      "Allowed claim/category names selectable as a publication access rule's source. Sourced from PUBLICATION_FILTER_SOURCES; falls back to the legacy default when unset or empty.",
    type: [String],
    example: ['title', 'role', 'dial_roles'],
  })
  publicationFilterSources!: string[];

  @ApiProperty({
    description:
      "Additional content locales (canonical BCP-47 tags) a toolset's or application's Name/Description can be translated into. Sourced from ADDITIONAL_CONTENT_LOCALES, or the deprecated AVAILABLE_LOCALES when that is absent; empty when neither is set. May include the primary locale, which the client drops.",
    type: [String],
    example: ['de', 'fr-FR'],
  })
  additionalContentLocales!: string[];

  @ApiProperty({
    description:
      'Maximum attachment/upload file size in bytes. Sourced from FILE_UPLOAD_MAX_BYTES — the same variable that bounds the POST /api/v1/files Multer limit — so the client can reject an oversized file before attempting to upload it.',
    example: 536870912,
  })
  maxAttachmentFileSizeBytes!: number;

  @ApiProperty({
    description:
      'Percentage (1–99) of a capped day/week/month usage limit at which the composer shows its usage banner. Sourced from USAGE_LIMITS_WARNING_THRESHOLD_PERCENT; governs the banner only, not the usage dial.',
    example: 75,
  })
  usageLimitsWarningThresholdPercent!: number;

  @ApiProperty({
    enum: SpendingLimitsMode,
    enumName: 'SpendingLimitsMode',
    description:
      "DIAL Core's spendingLimits.mode as the operator declares it (DIAL Core does not report it). Sourced from SPENDING_LIMITS_MODE or managed config; off by default. off: Settings → Usage shows no budgets and presents the role cost limit as today. shadow: budgets are shown as not yet enforced, and the role cost limit still decides. enforce: Settings → Usage shows only the budgets, and the role cost limit is withheld from the usage banner and dial. The client falls back to off when the usage response carries no costObject.",
    example: SpendingLimitsMode.Off,
  })
  spendingLimitsMode!: SpendingLimitsMode;

  @ApiProperty({
    type: Boolean,
    description:
      'Operator default for the seasonal-celebrations switch, applied to users who have not saved a choice of their own; a saved choice overrides it. Sourced from UI_EVENT_ENABLED_BY_DEFAULT; true unless it is false, 0 or no. Has no visible effect while activeEventId is null.',
    example: true,
  })
  celebrationsEnabledByDefault!: boolean;

  @ApiProperty({
    description:
      'Operator policy for external celebration packs, from UI_EVENT_DELIVERY_MODE, UI_EVENT_DELIVERY_REVISION, UI_EVENT_EXTERNAL_SCENES and UI_EVENT_EXTERNAL_EVENTS. The default is bundled with empty lists, in which case the client makes no celebration request.',
    type: CelebrationDeliveryDto,
  })
  celebrationDelivery!: CelebrationDeliveryDto;

  @ApiProperty({
    description:
      'Maximum size in bytes of one project context file. Sourced from PROJECT_CONTEXT_FILE_MAX_BYTES, which POST /api/v1/projects enforces.',
    example: 5242880,
  })
  projectContextFileMaxBytes!: number;

  @ApiProperty({
    description:
      "Maximum combined size in bytes of a project's context files. Sourced from PROJECT_CONTEXT_TOTAL_MAX_BYTES, which POST /api/v1/projects enforces.",
    example: 66060288,
  })
  projectContextTotalMaxBytes!: number;

  @ApiProperty({
    description:
      'Lower-case file extensions, without a dot, accepted as project context files. Sourced from PROJECT_CONTEXT_ALLOWED_EXTENSIONS, which POST /api/v1/projects enforces.',
    type: [String],
    example: ['csv', 'pdf', 'xlsx'],
  })
  projectContextAllowedExtensions!: string[];

  @ApiProperty({
    description:
      "The caller's resolved catalog creation permissions, evaluated from the server-only CATALOG_CREATION_ROLES and the session roles. Independent of enabledUiFeatures, which it never filters. Never carries role names or the raw policy.",
    type: CatalogCreationPermissionsDto,
  })
  catalogCreationPermissions!: CatalogCreationPermissionsDto;

  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Whether GET /api/v1/model-catalog is configured (MODEL_CATALOG_API_KEY is set). Missing means unavailable. Never carries the key.',
    example: false,
  })
  modelCatalogAvailable?: boolean;

  @ApiPropertyOptional({
    type: String,
    description:
      'Public base URL of the themes host (THEMES_PUBLIC_URL without a trailing slash). Clients recognise absolute deployment icon URLs under it and load them through GET /api/themes/icon instead, so one icon is requested under one URL. Missing when THEMES_PUBLIC_URL is not configured; the in-cluster THEMES_CONFIG_URL is never exposed.',
    example: 'https://themes.example.com',
  })
  themesBaseUrl?: string;
}

/** Which published Config Studio snapshot a response was resolved from. */
export class ClientConfigManagedMetadataDto {
  @ApiProperty({
    description:
      'The Config Studio instance this deployment maps the application identifier to.',
    example: 'chat-dev',
  })
  instanceId!: string;

  @ApiProperty({
    description:
      'The managed state at resolution: `fresh` and `degraded` are usable; `stale`, `unavailable` and `not_published` mean no managed value or policy applied.',
    enum: ManagedConfigState,
    enumName: 'ManagedConfigState',
  })
  state!: ManagedConfigState;

  @ApiPropertyOptional({
    description: 'The applied revision; present only in a usable state.',
    example: '20261120T095500000Z-0123456789abcdef',
  })
  revisionId?: string;

  @ApiPropertyOptional({
    description:
      'The schema version of the applied revision; present only in a usable state.',
    example: '1.0.0',
  })
  schemaVersion?: string;

  @ApiPropertyOptional({
    description:
      'When the applied revision was published; present only in a usable state.',
    example: '2026-11-20T09:55:00.000Z',
  })
  publishedAt?: string;
}

/** A foreign application's published payload, delivered unchanged. */
export class ClientAppConfigDto {
  @ApiProperty({ example: '2.0.0' })
  schemaVersion!: string;

  @ApiProperty({
    description:
      'Canonical SHA-256 of the schema the payload was published against.',
  })
  schemaSha256!: string;

  @ApiProperty({ example: '20261120T090000000Z-fedcba9876543210' })
  revisionId!: string;

  @ApiProperty({ example: '2026-11-20T09:00:00.000Z' })
  publishedAt!: string;

  @ApiProperty({
    description:
      "The application's published payload. Chat does not validate it against the application's schema; the application does.",
    type: 'object',
    additionalProperties: true,
  })
  payload!: Record<string, unknown>;
}

export class ClientConfigMetadataDto {
  @ApiProperty({ description: 'ISO timestamp when the config was resolved.' })
  resolvedAt!: string;

  @ApiProperty({
    description: 'Cache TTL in seconds applied to this response.',
  })
  cacheTtlSeconds!: number;

  @ApiPropertyOptional({
    description:
      'When the browser should refresh this response while its tab is visible. Present only when the deployment applies managed configuration; without it, the browser does not refresh on a timer.',
    example: '2026-11-20T10:02:00.000Z',
  })
  nextRefreshAt?: string;

  @ApiPropertyOptional({
    description:
      'The managed snapshot state behind this response, when the deployment applies managed configuration for this application identifier.',
    type: ClientConfigManagedMetadataDto,
  })
  managed?: ClientConfigManagedMetadataDto;
}

export class ClientConfigResponseDto {
  @ApiProperty({
    description: 'Application identifier.',
    example: 'ai-dial-chat',
  })
  appId!: string;

  @ApiProperty({
    description: 'Feature flags — boolean per feature key.',
    example: { asrEnabled: false },
  })
  features!: Record<string, boolean>;

  @ApiProperty({
    description: 'Non-boolean configuration values.',
    type: ClientConfigDto,
  })
  config!: ClientConfigDto;

  @ApiPropertyOptional({
    description: 'Resolution metadata.',
    type: ClientConfigMetadataDto,
  })
  metadata?: ClientConfigMetadataDto;

  @ApiPropertyOptional({
    description:
      'The published Config Studio payload of an application other than ai-dial-chat, unchanged. Present only when the deployment applies managed configuration and the snapshot is usable.',
    type: ClientAppConfigDto,
  })
  appConfig?: ClientAppConfigDto;
}
