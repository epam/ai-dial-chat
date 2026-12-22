import { Transform } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
} from 'class-validator';
import {
  DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
  DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
  DEFAULT_PROJECT_CONTEXT_MAX_FILES,
  DEFAULT_PROJECT_INSTRUCTIONS_MAX_LENGTH,
  PROJECT_INSTRUCTIONS_MAX_LENGTH,
  DEFAULT_PROJECT_ARCHIVE_READ_MAX_BYTES,
  DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
  parseProjectContextExtensions,
  PROJECT_CONTEXT_EXTENSION_PATTERN,
} from '../../projects/constants/project-context.constants';
import { UsageHistoryBudgetBreakdown } from '../../usage-history/types/usage-history-budget-breakdown';

/** DIAL Scheduler, DIAL Analytics, custom Core API and project-context limits. */
export class IntegrationsEnv {
  /*
   * Server-only allowlist of exact GET Core paths exposed through
   * GET /api/v1/custom-api/:operationId (see
   * openspec/changes/archive/2026-10-02-add-configured-core-api-operations/design.md). JSON object,
   * `{"version":1,"operations":[{"id":...,"method":"GET","corePath":...}]}`.
   * Unset, empty or whitespace-only values mean no operations are enabled.
   * Parsed and bounded by CustomApiRegistryService, not by this schema, so an
   * invalid value fails startup there rather than here; this field is kept a
   * permissive string so the registry service controls the exact error. Never
   * exposed through client-config, CUSTOM_CLIENT_VARIABLES or browser build
   * variables. Restart chat-api after changing.
   */
  @IsOptional()
  @IsString()
  CUSTOM_CORE_API_CONFIG?: string;

  /*
   * Server-only registry of GitHub/GitLab content sources served through
   * GET /api/v1/content-sources/:sourceId (see
   * openspec/changes/archive/2026-11-24-add-content-sources-proxy/design.md). JSON object,
   * `{"version":1,"sources":[...]}`. Unset, empty or whitespace-only values
   * mean no sources are configured. Parsed by ContentSourcesRegistryService,
   * not by this schema, so an invalid value fails startup there with a
   * field-identifying message. Never exposed through client-config,
   * CUSTOM_CLIENT_VARIABLES or browser build variables.
   */
  @IsOptional()
  @IsString()
  CONTENT_SOURCES_CONFIG?: string;

  /*
   * Secret JSON map `{"<credentialId>":"<token>"}` referenced by a source's
   * `credentialId`. Server-only; never logged, never sent to the browser.
   */
  @IsOptional()
  @IsString()
  CONTENT_SOURCES_CREDENTIALS?: string;

  /* How long a fetched content-source document, listing or date stays fresh. */
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(1000)
  CONTENT_SOURCES_CACHE_TTL_MS?: number = 30 * 60 * 1000;

  /* Deadline of each upstream GitHub/GitLab request. */
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(1000)
  CONTENT_SOURCES_TIMEOUT_MS?: number = 10_000;

  /* Concurrent upstream calls per content-source `baseUrl` + `credentialId`. */
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(1)
  @Max(64)
  CONTENT_SOURCES_UPSTREAM_CONCURRENCY?: number = 8;

  /* Upstream calls that may wait for a slot per pool; 0 refuses at once (429). */
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(0)
  @Max(1024)
  CONTENT_SOURCES_UPSTREAM_QUEUE_SIZE?: number = 64;

  /* Concurrent content-source requests per user that start upstream work. */
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(1)
  @Max(64)
  CONTENT_SOURCES_PRINCIPAL_MISS_CONCURRENCY?: number = 8;

  @IsInt()
  @Min(1)
  PROJECT_CONTEXT_MAX_FILES: number = DEFAULT_PROJECT_CONTEXT_MAX_FILES;

  @IsInt()
  @Min(1)
  @Max(PROJECT_INSTRUCTIONS_MAX_LENGTH)
  PROJECT_INSTRUCTIONS_MAX_LENGTH: number =
    DEFAULT_PROJECT_INSTRUCTIONS_MAX_LENGTH;

  @IsInt()
  @Min(1)
  PROJECT_ARCHIVE_READ_MAX_BYTES: number =
    DEFAULT_PROJECT_ARCHIVE_READ_MAX_BYTES;

  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(1)
  PROJECT_CONTEXT_FILE_MAX_BYTES?: number =
    DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES;

  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(1)
  PROJECT_CONTEXT_TOTAL_MAX_BYTES?: number =
    DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES;

  @IsOptional()
  @Transform(({ value }) => parseProjectContextExtensions(value))
  @IsArray()
  @Matches(PROJECT_CONTEXT_EXTENSION_PATTERN, {
    each: true,
    message:
      'PROJECT_CONTEXT_ALLOWED_EXTENSIONS entries must be 1-16 lower-case letters or digits',
  })
  PROJECT_CONTEXT_ALLOWED_EXTENSIONS?: string[] = [
    ...DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
  ];

  @IsOptional()
  @IsString()
  SCHEDULER_APP_ID?: string;

  @IsOptional()
  @IsString()
  SCHEDULER_SERVICE_ID?: string;

  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(1000)
  SCHEDULER_SERVICE_TIMEOUT_MS?: number = 10_000;

  /*
   * Base URL of DIAL Analytics (ADAS), read by GET /api/v1/user/usage/history
   * (see openspec/changes/archive/2026-11-20-add-user-usage-history-api/design.md). Unset turns
   * the route off: it answers `not_configured` and makes no outbound call.
   * Server-only: never exposed through client-config, CUSTOM_CLIENT_VARIABLES
   * or browser build variables.
   */
  @IsOptional()
  @IsUrl({ require_tld: false })
  ANALYTICS_URL?: string;

  /*
   * Timeout of each ADAS call made for one usage-history, usage-totals or
   * usage-sessions request. Server-only. The default sits above ADAS's own
   * 20-second query budget, so ADAS refuses an over-budget query itself
   * instead of computing an answer the BFF has stopped waiting for.
   */
  @IsOptional()
  @Transform(({ value }) => parseInt(value, 10))
  @IsInt()
  @Min(1000)
  ANALYTICS_TIMEOUT_MS?: number = 25_000;

  /*
   * How a usage history narrowed to a budget groups its spend: `model` (by
   * the model that served each call), `root` (by the `root_deployment` the
   * user called; needs DIAL Analytics 0.24) or `root_nested` (`root` with the
   * models that served each root). An empty value reads as unset. Server-only
   * (see openspec/changes/archive/2026-12-01-add-usage-history-root-breakdown/design.md D2).
   */
  @IsOptional()
  @Transform(({ value }) => (value == null || value === '' ? undefined : value))
  @IsEnum(UsageHistoryBudgetBreakdown, {
    message: 'ANALYTICS_BUDGET_BREAKDOWN must be model, root or root_nested',
  })
  ANALYTICS_BUDGET_BREAKDOWN?: UsageHistoryBudgetBreakdown =
    UsageHistoryBudgetBreakdown.Model;
}
