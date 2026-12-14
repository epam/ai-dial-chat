import {
  ApiExtraModels,
  ApiProperty,
  ApiPropertyOptional,
  getSchemaPath,
} from '@nestjs/swagger';
import { LOCALIZED_TEXT_SCHEMA } from '../common/types/localized-text';
import type { LocalizedText } from '../common/types/localized-text';
import { ConversationMessageDto } from '../conversations/dto/conversation-message.dto';

export class ProviderInfoDto {
  @ApiProperty({ example: 'local' })
  id!: string;

  @ApiProperty({ example: 'Local' })
  label!: string;
}

export class UserProfileDto {
  @ApiProperty({ example: 'user@example.com' })
  sub!: string;

  @ApiProperty({ example: 'local' })
  providerId!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description:
      'Allowlisted claims keyed by claim name. A dot-notation rolesClaim ' +
      '(e.g. "realm_access.roles") is stored under one flat key equal to ' +
      'that literal string, never as a nested object.',
  })
  claims!: Record<string, unknown>;

  @ApiProperty({ example: 'default-bucket' })
  bucket!: string;

  @ApiProperty({
    example: false,
    description:
      "Whether the user's roles claim intersects the provider's configured adminRoles",
  })
  isAdmin!: boolean;

  @ApiPropertyOptional({
    example: '/api/v1/auth/me/picture?u=Zm9vYmFyYmF6cXV4',
    description:
      "URL of the user's profile picture: the IdP's absolute http(s) " +
      '`picture` claim, or the same-origin `GET /auth/me/picture` path when ' +
      'the IdP supplied the image inline. The inline path carries a per-user ' +
      '`u` query so a browser-cached picture is never reused for another ' +
      'user. Omitted when there is no picture.',
  })
  pictureUrl?: string;
}

export class DialModelFeaturesDto {
  @ApiPropertyOptional({ example: false })
  rate?: boolean;

  @ApiPropertyOptional({ example: false })
  tokenize?: boolean;

  @ApiPropertyOptional({ example: false })
  truncate_prompt?: boolean;

  @ApiPropertyOptional({ example: false })
  configuration?: boolean;

  @ApiPropertyOptional({ example: true })
  system_prompt?: boolean;

  @ApiPropertyOptional({ example: true })
  tools?: boolean;

  @ApiPropertyOptional({ example: false })
  seed?: boolean;

  @ApiPropertyOptional({ example: false })
  url_attachments?: boolean;

  @ApiPropertyOptional({ example: false })
  folder_attachments?: boolean;

  @ApiPropertyOptional({ example: true })
  allow_resume?: boolean;

  @ApiPropertyOptional({ example: true })
  accessible_by_per_request_key?: boolean;

  @ApiPropertyOptional({ example: false })
  content_parts?: boolean;

  @ApiPropertyOptional({ example: true })
  temperature?: boolean;

  @ApiPropertyOptional({ example: false })
  cache?: boolean;

  @ApiPropertyOptional({ example: false })
  auto_caching?: boolean;

  @ApiPropertyOptional({ example: true })
  parallel_tool_calls?: boolean;

  @ApiPropertyOptional({ example: true })
  assistant_attachments_in_request?: boolean;

  @ApiPropertyOptional({ example: false })
  mcp?: boolean;

  @ApiPropertyOptional({ example: false })
  chat_completion?: boolean;

  @ApiPropertyOptional({ example: false })
  responses_api?: boolean;

  @ApiPropertyOptional({ example: true })
  max_tokens_supported?: boolean;

  @ApiPropertyOptional({ example: false })
  max_completion_tokens_supported?: boolean;

  @ApiPropertyOptional({ example: true })
  custom_temperature_supported?: boolean;

  @ApiPropertyOptional({ type: [String], example: [] })
  reasoning_efforts?: string[];
}

export class DialModelCapabilitiesDto {
  @ApiPropertyOptional({ type: [String], example: ['standard'] })
  scale_types?: string[];

  @ApiPropertyOptional({ example: false })
  completion?: boolean;

  @ApiPropertyOptional({ example: true })
  chat_completion?: boolean;

  @ApiPropertyOptional({ example: false })
  embeddings?: boolean;

  @ApiPropertyOptional({ example: false })
  fine_tune?: boolean;

  @ApiPropertyOptional({ example: false })
  inference?: boolean;
}

export class DialModelLimitsDto {
  @ApiPropertyOptional({ example: 1048576 })
  max_prompt_tokens?: number;

  @ApiPropertyOptional({ example: 65535 })
  max_completion_tokens?: number;
}

export class DialModelPricingDto {
  @ApiPropertyOptional({ example: 'char_without_whitespace' })
  unit?: string;

  @ApiPropertyOptional({ example: '0.0000005' })
  prompt?: string;

  @ApiPropertyOptional({ example: '0.000003' })
  completion?: string;
}

export class DialModelDto {
  @ApiProperty({ example: 'dial.gemini-3-flash-preview' })
  id!: string;

  @ApiProperty({ example: 'model' })
  object!: string;

  @ApiPropertyOptional({ example: 'dial.gemini-3-flash-preview' })
  model?: string;

  @ApiPropertyOptional({
    example: 'Gemini 3 Flash',
    ...LOCALIZED_TEXT_SCHEMA,
  })
  display_name?: LocalizedText;

  @ApiPropertyOptional({ example: 'test' })
  display_version?: string;

  @ApiPropertyOptional({ example: 'Gemini.svg' })
  icon_url?: string;

  @ApiPropertyOptional({
    example: 'A multimodal model combining reasoning and efficiency.',
    ...LOCALIZED_TEXT_SCHEMA,
  })
  description?: LocalizedText;

  @ApiPropertyOptional({ example: 'dial.gemini-3-flash-preview' })
  reference?: string;

  @ApiPropertyOptional({ example: 'organization-owner' })
  owner?: string;

  @ApiPropertyOptional({ example: 'succeeded' })
  status?: string;

  @ApiPropertyOptional({ example: 1779372048383 })
  created_at?: number;

  @ApiPropertyOptional({ example: 1779372138434 })
  updated_at?: number;

  @ApiPropertyOptional({ type: () => DialModelFeaturesDto })
  features?: DialModelFeaturesDto;

  @ApiPropertyOptional({
    type: [String],
    example: ['image/png', 'application/pdf'],
  })
  input_attachment_types?: string[];

  @ApiPropertyOptional({ example: 5 })
  max_input_attachments?: number;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  defaults?: Record<string, unknown>;

  @ApiPropertyOptional({ type: 'object', additionalProperties: true })
  responses_defaults?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    description:
      'Curated catalog display metadata from DIAL Core, forwarded as sent',
  })
  catalog_properties?: Record<string, unknown>;

  @ApiPropertyOptional({
    type: [String],
    example: ['Text Generation', 'Image Recognition'],
  })
  description_keywords?: string[];

  @ApiPropertyOptional({ example: 1 })
  max_retry_attempts?: number;

  @ApiPropertyOptional({ example: 'generally-available' })
  lifecycle_status?: string;

  @ApiPropertyOptional({
    description:
      'Provider that hosts the model, free-form text forwarded from DIAL Core unvalidated',
    example: 'Azure',
  })
  provider?: string;

  @ApiPropertyOptional({
    description:
      'Date the model is deprecated but still served, documented by DIAL Core as YYYY-MM-DD and forwarded unvalidated',
    example: '2026-12-31',
  })
  deprecation_date?: string;

  @ApiPropertyOptional({
    description:
      'Date the provider stops serving the model, documented by DIAL Core as YYYY-MM-DD and forwarded unvalidated',
    example: '2027-03-31',
  })
  end_of_service?: string;

  @ApiPropertyOptional({ type: () => DialModelCapabilitiesDto })
  capabilities?: DialModelCapabilitiesDto;

  @ApiPropertyOptional({ example: 'gpt-4' })
  tokenizer_model?: string;

  @ApiPropertyOptional({ type: () => DialModelLimitsDto })
  limits?: DialModelLimitsDto;

  @ApiPropertyOptional({ type: () => DialModelPricingDto })
  pricing?: DialModelPricingDto;

  @ApiPropertyOptional({ type: [String], example: [] })
  interfaces?: string[];
}

export class DialModelListResponseDto {
  @ApiProperty({ type: () => [DialModelDto] })
  data!: DialModelDto[];
}

export class DialToolsetFeaturesDto {
  @ApiPropertyOptional({ example: false })
  rate?: boolean;

  @ApiPropertyOptional({ example: false })
  tokenize?: boolean;

  @ApiPropertyOptional({ example: false })
  truncatePrompt?: boolean;

  @ApiPropertyOptional({ example: false })
  configuration?: boolean;

  @ApiPropertyOptional({ example: true })
  systemPrompt?: boolean;

  @ApiPropertyOptional({ example: true })
  tools?: boolean;

  @ApiPropertyOptional({ example: false })
  seed?: boolean;

  @ApiPropertyOptional({ example: false })
  urlAttachments?: boolean;

  @ApiPropertyOptional({ example: false })
  folderAttachments?: boolean;

  @ApiPropertyOptional({ example: true })
  allowResume?: boolean;

  @ApiPropertyOptional({ example: true })
  accessibleByPerRequestKey?: boolean;

  @ApiPropertyOptional({ example: false })
  contentParts?: boolean;

  @ApiPropertyOptional({ example: true })
  temperature?: boolean;

  @ApiPropertyOptional({ example: false })
  cache?: boolean;

  @ApiPropertyOptional({ example: false })
  autoCaching?: boolean;

  @ApiPropertyOptional({ example: true })
  parallelToolCalls?: boolean;

  @ApiPropertyOptional({ example: true })
  assistantAttachmentsInRequest?: boolean;

  @ApiPropertyOptional({ example: false })
  mcp?: boolean;

  @ApiPropertyOptional({ example: false })
  chatCompletion?: boolean;

  @ApiPropertyOptional({ example: false })
  responsesApi?: boolean;

  @ApiPropertyOptional({ example: false })
  maxTokensSupported?: boolean;

  @ApiPropertyOptional({ example: false })
  maxCompletionTokensSupported?: boolean;

  @ApiPropertyOptional({ example: false })
  customTemperatureSupported?: boolean;

  @ApiPropertyOptional({ type: [String], example: ['low', 'medium', 'high'] })
  reasoningEfforts?: string[];
}

export class DialToolsetAuthSettingsDto {
  @ApiProperty({ example: 'OAUTH', enum: ['OAUTH', 'API_KEY', 'NONE'] })
  authenticationType!: string;

  @ApiPropertyOptional({
    description:
      'Whether DIAL Core dynamically registered the OAuth client instead of using user-provided client configuration',
    example: true,
  })
  dynamicallyRegistered?: boolean;

  @ApiPropertyOptional({ example: 'X-Api-Key' })
  apiKeyHeader?: string;

  @ApiPropertyOptional({ example: 'my-client-id' })
  clientId?: string;

  @ApiPropertyOptional({
    description:
      'Last characters of the stored OAuth client secret, as returned by DIAL Core. Never the secret itself.',
    example: 'd4c6',
  })
  clientSecretHint?: string;

  @ApiPropertyOptional({ example: '' })
  redirectUri?: string;

  @ApiPropertyOptional({ example: '' })
  authorizationEndpoint?: string;

  @ApiPropertyOptional({ example: '' })
  tokenEndpoint?: string;

  @ApiPropertyOptional({ example: 'base64-url-code-challenge' })
  codeChallenge?: string;

  @ApiPropertyOptional({ example: 'S256' })
  codeChallengeMethod?: string;

  @ApiPropertyOptional({ type: [String], example: ['scope1', 'scope2'] })
  scopesSupported?: string[];

  @ApiPropertyOptional({
    description:
      'RFC 8707 resource indicator DIAL Core sends on the token exchange; the client puts the same value on the authorization URL.',
    example: 'https://mcp.example.com/mcp',
  })
  resource?: string;

  @ApiPropertyOptional({
    example: 'SIGNED_OUT',
    enum: ['SIGNED_IN', 'SIGNED_OUT'],
  })
  globalAuthStatus?: string;

  @ApiPropertyOptional({
    example: 'SIGNED_OUT',
    enum: ['SIGNED_IN', 'SIGNED_OUT'],
  })
  userLevelAuthStatus?: string;
}

export class DialToolsetDto {
  @ApiProperty({
    example: 'toolsets/encrypted-bucket/folder/toolset-name',
  })
  id!: string;

  @ApiProperty({
    example: 'toolsets/encrypted-bucket/folder/toolset-name',
  })
  toolset!: string;

  @ApiPropertyOptional({
    description:
      'Human-readable name. In `listToolsets` results this is always populated: `displayName` when set, otherwise the last path segment of `id`. Either a plain string, or a map of locale code to translated value when additional locales are configured.',
    example: 'Toolset display name',
    ...LOCALIZED_TEXT_SCHEMA,
  })
  displayName?: LocalizedText;

  @ApiPropertyOptional({ example: '0.0.1' })
  displayVersion?: string;

  @ApiPropertyOptional({
    description:
      'Identifies the versions of one toolset saved by one owner in one folder: the owner bucket, the folder and the base name without the `__<version>` suffix of the stored id. Absent for an id without a version suffix.',
    example: 'abc/Search/Web search',
  })
  versionGroupId?: string;

  @ApiPropertyOptional({
    example: 'My toolset description',
    ...LOCALIZED_TEXT_SCHEMA,
  })
  description?: LocalizedText;

  @ApiPropertyOptional({ example: '' })
  iconUrl?: string;

  @ApiPropertyOptional({ example: "Owner's name" })
  owner?: string;

  @ApiPropertyOptional({ example: 'toolset' })
  object?: string;

  @ApiPropertyOptional({ example: 'succeeded' })
  status?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['keyword1', 'keyword2'],
  })
  descriptionKeywords?: string[];

  @ApiPropertyOptional({
    example: 'ff5584b7-a82b-4f4f-bf42-5bf74a3893d6',
  })
  reference?: string;

  @ApiPropertyOptional({ example: 2 })
  maxRetryAttempts?: number;

  @ApiPropertyOptional({ example: 1672534800 })
  createdAt?: number;

  @ApiPropertyOptional({ example: 1672534900 })
  updatedAt?: number;

  @ApiPropertyOptional({ type: () => DialToolsetFeaturesDto })
  features?: DialToolsetFeaturesDto;

  @ApiPropertyOptional({ example: 'https://my-toolset.example.com/mcp' })
  endpoint?: string;

  @ApiPropertyOptional({ example: 'HTTP' })
  transport?: string;

  @ApiPropertyOptional({ type: [String], example: ['tool1', 'tool2'] })
  allowedTools?: string[];

  @ApiPropertyOptional({ type: () => DialToolsetAuthSettingsDto })
  authSettings?: DialToolsetAuthSettingsDto;

  @ApiPropertyOptional({
    description:
      'Whether this toolset is hidden (its description keywords carry a HIDDEN_ENTITY_TAGS tag)',
  })
  isHidden?: boolean;

  @ApiPropertyOptional({
    description: 'Whether this toolset is installed by the current user',
  })
  isInstalled?: boolean;

  @ApiPropertyOptional({
    description:
      'True when the toolset id/path belongs to the current session user bucket',
  })
  isMy?: boolean;

  @ApiPropertyOptional({
    description:
      'True when the current user may edit this toolset — owns it, or was granted WRITE access via a share invitation',
  })
  canEdit?: boolean;

  @ApiPropertyOptional({
    description:
      'True when this toolset is shared with the current user (READ or WRITE) and not owned by them',
  })
  sharedWithMe?: boolean;
}

export class DialToolsetListResponseDto {
  @ApiProperty({ type: () => [DialToolsetDto] })
  data!: DialToolsetDto[];
}

export class LimitStatsDto {
  @ApiProperty({ example: 100 })
  total!: number;

  @ApiProperty({ example: 10 })
  used!: number;

  @ApiPropertyOptional({
    example: '2026-09-16T00:00:00Z',
    description:
      'Optional ISO-8601 instant with an explicit UTC designator marking the exclusive end of this ' +
      "stat's current calendar accumulation period — at that instant the period rolls over and DIAL " +
      'Core begins reporting against a fresh window. Its presence establishes that the day, week, and ' +
      'month stats are calendar periods anchored to UTC boundaries (UTC midnight, UTC week start, UTC ' +
      'month start), not trailing windows. DIAL Core may omit it on a given stat, and its absence is ' +
      'not an error. The BFF forwards the value verbatim and never parses, reformats, converts, ' +
      'clamps, drops, or synthesizes it.',
  })
  resetsAt?: string;
}

export class BudgetStatsDto {
  @ApiProperty({
    example: 'example-project',
    description:
      'The cost object the budget applies in. A cost object can hold several budgets, so more ' +
      'than one entry may carry the same value.',
  })
  costObject!: string;

  @ApiProperty({
    example: 'example-policy',
    description: "The path of the budget's policy.",
  })
  policy!: string;

  @ApiPropertyOptional({
    type: 'integer',
    example: 10,
    description:
      "The priority of the budget's policy, lower first; absent when the policy sets none.",
  })
  priority?: number;

  @ApiPropertyOptional({
    example: 'Example policy',
    description:
      "The human-readable name of the budget's policy. DIAL Core falls back to the policy path " +
      'when the policy sets none (epam/ai-dial-core#2283); an older DIAL Core omits the field. ' +
      'Use `policy` as the identifier — the display name need not be unique.',
  })
  displayName?: string;

  @ApiPropertyOptional({
    oneOf: [
      { type: 'string', enum: ['*'] },
      { type: 'array', items: { type: 'string' } },
    ],
    example: ['gpt-4o', 'claude-sonnet'],
    description:
      'The models the budget\'s policy covers: `"*"` for every deployment, or the sorted ' +
      'deployment names. The list is not filtered by what the caller can access. Absent from a ' +
      'DIAL Core older than epam/ai-dial-core#2284.',
  })
  object?: '*' | string[];

  @ApiProperty({
    type: () => LimitStatsDto,
    description:
      "The budget's limit and the caller's spend against it for the current day of DIAL Core's " +
      'rate-limit schedule time zone (not necessarily UTC). A `total` ' +
      'at or above 9007199254740992 (2^53) is the unlimited sentinel — see ' +
      'UserLimitStatsResponseDto.minuteCostStats.',
  })
  day!: LimitStatsDto;

  @ApiProperty({
    type: () => LimitStatsDto,
    description:
      "The budget's limit and the caller's spend against it for the current month of DIAL " +
      "Core's rate-limit schedule time zone (not necessarily UTC). A " +
      '`total` at or above 9007199254740992 (2^53) is the unlimited sentinel — see ' +
      'UserLimitStatsResponseDto.minuteCostStats.',
  })
  month!: LimitStatsDto;
}

export class DeploymentLimitsResponseDto {
  @ApiPropertyOptional({ type: () => LimitStatsDto })
  hourRequestStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  dayRequestStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  minuteTokenStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  dayTokenStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  weekTokenStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  monthTokenStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  minuteCostStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  dayCostStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  weekCostStats?: LimitStatsDto;

  @ApiPropertyOptional({ type: () => LimitStatsDto })
  monthCostStats?: LimitStatsDto;
}

@ApiExtraModels(DeploymentLimitsResponseDto)
export class UserLimitStatsResponseDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { $ref: getSchemaPath(DeploymentLimitsResponseDto) },
    description:
      'Per-deployment rate-limit and calendar-period usage stats, keyed by deployment name. Contains ' +
      'only the deployment kinds selected by the request `deploymentTypes` (models and/or ' +
      'applications); when the request omits it, the server-configured default kinds are reported ' +
      '(models and applications unless USER_USAGE_DEPLOYMENT_TYPES narrows them). Toolsets and routes ' +
      'never appear here. On GET /v1/user/limits every ' +
      'deployment of those kinds visible to the caller is present, including ones never used (reported against zero ' +
      'usage). On GET /v1/user/usage only deployments the caller used within the currently reported ' +
      'calendar periods are present; absence means zero usage, not "unknown".',
  })
  deployments?: Record<string, DeploymentLimitsResponseDto>;

  @ApiPropertyOptional({
    type: () => LimitStatsDto,
    description:
      "The caller's global cost budget for the current UTC minute and spend against it. Unlike the " +
      'identically-named field nested inside a `deployments` entry (that is per-deployment attributed ' +
      'spend whose `total` is the unlimited sentinel in every payload observed to date; consumers ' +
      "detect the sentinel rather than assume it), this is the caller's actual money budget. A " +
      '`total` at or above 9007199254740992 (2^53) represents the upstream "unlimited" sentinel ' +
      '(`Long.MAX_VALUE`, which exceeds `Number.MAX_SAFE_INTEGER`) and must be treated as unlimited ' +
      'rather than rendered as a used/total ratio.',
  })
  minuteCostStats?: LimitStatsDto;

  @ApiPropertyOptional({
    type: () => LimitStatsDto,
    description:
      "The caller's global cost budget for the current UTC day and spend against it. See " +
      'minuteCostStats for the unlimited-sentinel and global-vs-per-deployment scope notes.',
  })
  dayCostStats?: LimitStatsDto;

  @ApiPropertyOptional({
    type: () => LimitStatsDto,
    description:
      "The caller's global cost budget for the current UTC week and spend against it. See " +
      'minuteCostStats for the unlimited-sentinel and global-vs-per-deployment scope notes.',
  })
  weekCostStats?: LimitStatsDto;

  @ApiPropertyOptional({
    type: () => LimitStatsDto,
    description:
      "The caller's global cost budget for the current UTC month and spend against it. See " +
      'minuteCostStats for the unlimited-sentinel and global-vs-per-deployment scope notes.',
  })
  monthCostStats?: LimitStatsDto;

  @ApiPropertyOptional({
    type: () => [BudgetStatsDto],
    description:
      "The caller's spend against each spending budget that applies to them, in DIAL Core's " +
      'order. A cost object can hold several budgets, so entries may share a `costObject`. Only ' +
      'the entries whose `costObject` equals the top-level `costObject` are charged for the ' +
      "caller's model calls. The " +
      'budgets are reported separately from, and are not merged into, the top-level ' +
      '`minuteCostStats`/`dayCostStats`/`weekCostStats`/`monthCostStats`. An empty array means ' +
      'DIAL Core reported no applicable budget (spending limits are off, no budget matches the ' +
      'caller, or the caller is an API key); an absent field means DIAL Core does not report ' +
      'budgets at all (an older DIAL Core). A window `total` at or above 9007199254740992 ' +
      '(2^53) represents the upstream "unlimited" sentinel (`Long.MAX_VALUE`, which exceeds ' +
      '`Number.MAX_SAFE_INTEGER`) and must be treated as unlimited rather than rendered as a ' +
      'used/total ratio. The BFF forwards the array verbatim.',
  })
  budgets?: BudgetStatsDto[];

  @ApiPropertyOptional({
    example: 'example-project',
    description:
      "The cost object whose budgets the caller's model calls are charged to: only the `budgets` " +
      'entries with this `costObject` can be charged (epam/ai-dial-core#2284). Absent when DIAL ' +
      'Core has spending limits off, the caller is an API key, or DIAL Core is older. The BFF ' +
      'forwards it verbatim.',
  })
  costObject?: string;
}

export class ThemeDto {
  @ApiProperty({ example: 'light' })
  id!: string;

  @ApiProperty({ example: 'Light Theme' })
  displayName!: string;

  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'string' },
    example: { 'primary-color': '#ffffff' },
  })
  colors!: Record<string, string>;

  @ApiProperty({ example: 'https://example.com/logo-light.svg' })
  'app-logo'!: string;
}

export class ThemeImagesDto {
  @ApiProperty({ example: 'https://example.com/addon.png' })
  'default-addon'!: string;

  @ApiProperty({ example: 'https://example.com/model.png' })
  'default-model'!: string;

  @ApiProperty({ example: 'https://example.com/favicon.ico' })
  favicon!: string;

  @ApiPropertyOptional({ example: 'chat-logo-light.svg' })
  'chat-logo-light'?: string;

  @ApiPropertyOptional({ example: 'chat-logo-dark.svg' })
  'chat-logo-dark'?: string;

  @ApiPropertyOptional({ example: 'https://example.com/chat-favicon.png' })
  'chat-favicon'?: string;
}

export class ThemeConfigResponseDto {
  @ApiProperty({ type: () => [ThemeDto] })
  themes!: ThemeDto[];

  @ApiProperty({ type: () => ThemeImagesDto })
  images!: ThemeImagesDto;
}

export class ChatCompletionChoiceDto {
  @ApiProperty({ example: 0 })
  index!: number;

  @ApiProperty({
    type: 'object',
    properties: {
      role: { type: 'string', example: 'assistant' },
      content: { type: 'string', example: 'Hello!' },
    },
  })
  message!: { role: string; content: string };
}

export class ChatCompletionResponseDto {
  @ApiProperty({ example: 'chatcmpl-123' })
  id!: string;

  @ApiProperty({ example: 'chat.completion' })
  object!: string;

  @ApiProperty({ type: () => [ChatCompletionChoiceDto] })
  choices!: ChatCompletionChoiceDto[];
}

export class ConversationModelDto {
  @ApiProperty({ example: 'anthropic.claude-v3-sonnet' })
  id!: string;
}

export class ConversationMetadataDto {
  @ApiProperty({ example: 'Hello' })
  name!: string;

  @ApiPropertyOptional({ example: 'user@example.com' })
  author?: string;

  @ApiProperty({ example: 'test-bucket' })
  parentPath!: string;

  @ApiProperty({ example: 'test-bucket' })
  bucket!: string;

  @ApiProperty({ example: 'files/test-bucket/uuid__Hello' })
  url!: string;

  @ApiProperty({ example: 'ITEM' })
  nodeType!: string;

  @ApiProperty({ example: 'Conversation' })
  resourceType!: string;

  @ApiPropertyOptional({ example: 'abc123' })
  etag?: string;

  @ApiPropertyOptional({ example: 1779206400000 })
  createdAt?: number;

  @ApiPropertyOptional({ example: 1779206400000 })
  updatedAt?: number;

  @ApiPropertyOptional({ type: [String], example: ['READ', 'WRITE'] })
  permissions?: string[];
}

export class ConversationResponseDto {
  @ApiProperty({ example: 'test-bucket/uuid__Hello' })
  id!: string;

  @ApiProperty({ example: 'test-bucket' })
  folderId!: string;

  @ApiProperty({ example: 'Hello' })
  name!: string;

  @ApiProperty({ type: () => ConversationModelDto })
  model!: ConversationModelDto;

  @ApiProperty({ example: '' })
  prompt!: string;

  @ApiProperty({ example: 1 })
  temperature!: number;

  @ApiPropertyOptional({
    example: 4096,
    description:
      'Optional Responses-API output-token cap, forwarded verbatim as ' +
      'max_output_tokens. Never derived from deployment limits or Chat ' +
      'Completions defaults. Documentation-only decorator — the actual ' +
      'positive-safe-integer check runs at the Responses request-building ' +
      'boundary (ResponsesAdapter.buildRequest via isValidMaxOutputTokens), ' +
      'not through nested DTO validation on save (see design.md Decision 4 ' +
      'of the support-responses-generation-parameters change).',
  })
  maxOutputTokens?: number;

  @ApiProperty({ type: () => [ConversationMessageDto] })
  messages!: ConversationMessageDto[];

  @ApiProperty({ example: 1779206400000 })
  lastActivityDate!: number;

  @ApiProperty({ example: 1779206400000 })
  updatedAt!: number;

  @ApiProperty({ type: [String], example: [] })
  selectedAddons!: string[];

  @ApiProperty({ example: 'anthropic.claude-v3-sonnet' })
  assistantModelId!: string;

  @ApiPropertyOptional({
    example: 'markdown',
    enum: ['markdown', 'plain_text'],
  })
  responseFormat?: string;

  @ApiPropertyOptional({
    example: false,
    description:
      'When true, automatic LLM conversation naming has already run for this conversation.',
  })
  llmNamingDone?: boolean;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    example: { annotations: [] },
    description:
      'Open, feature-keyed container for conversation-level view state. ' +
      'Currently defines exactly one key, `annotations`, holding the pool ' +
      'of html_tag citation annotations accumulated across the ' +
      'conversation. Any other key is opaque and preserved as-is.',
  })
  customViewState?: Record<string, unknown>;
}
