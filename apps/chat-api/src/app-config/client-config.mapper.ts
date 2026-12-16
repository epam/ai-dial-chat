import {
  DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
  DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
  DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
} from '../projects/constants/project-context.constants';
import { normalizeAnnouncements } from './announcements.normalizer';
import type { ApplicationVisualizerDto } from './dto/application-visualizer.dto';
import type {
  CelebrationDeliveryDto,
  CelebrationExternalSceneDto,
} from './dto/celebration-delivery.dto';
import type { ClientConfigDto } from './dto/client-config-response.dto';
import { normalizeEnabledUiFeatures } from './enabled-ui-features.normalizer';
import { normalizeFileManagerTabs } from './file-manager-tabs.normalizer';
import { sanitizeAnnouncementHtml, sanitizeFooterHtml } from './html-sanitizer';
import { normalizeOnboardingHints } from './onboarding-hints.normalizer';
import { toNullableText } from './text.util';
import {
  CELEBRATION_EVENT_NONE,
  CelebrationDeliveryMode,
} from './types/celebration-delivery';
import { FILE_MANAGER_ALLOWED_TABS } from './types/file-manager-tabs';
import { SpendingLimitsMode } from './types/spending-limits-mode';

const DEFAULT_TRANSCRIBE_SIZE_LIMIT_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_ATTACHMENT_FILE_SIZE_BYTES = 536_870_912;
const DEFAULT_USAGE_LIMITS_WARNING_THRESHOLD_PERCENT = 75;
const DEFAULT_PUBLICATION_FILTER_SOURCES: readonly string[] = [
  'title',
  'role',
  'dial_roles',
];

const SPENDING_LIMITS_MODES: ReadonlySet<unknown> = new Set(
  Object.values(SpendingLimitsMode),
);

const isSpendingLimitsMode = (value: unknown): value is SpendingLimitsMode =>
  SPENDING_LIMITS_MODES.has(value);

/**
 * The `config` fields of the client-config response that are derived from a
 * single registry key. `appVersion` (resolved ahead of the loop),
 * the skill upload limits, `aiTextRefinementAvailable`, `iconGenerationAvailable` and `modelCatalogAvailable` (read from
 * `ConfigService`) and `catalogCreationPermissions` (evaluated from the
 * server-only `CATALOG_CREATION_ROLES`, which is not a registry key) are
 * assembled by `AppConfigService` itself. `Required` keeps
 * `allowedConnectOrigins` and `markdownImageAllowedOrigins`, which are optional
 * in the DTO, always present, as the response always emits them.
 */
export type MappedClientConfig = Required<
  Omit<
    ClientConfigDto,
    | 'aiTextRefinementAvailable'
    | 'iconGenerationAvailable'
    | 'appVersion'
    | 'catalogCreationPermissions'
    | 'modelCatalogAvailable'
    | 'themesBaseUrl'
    | 'projectContextMaxFiles'
    | 'skillUploadMaxFiles'
    | 'skillFileUploadMaxBytes'
    | 'skillUploadMaxTotalBytes'
  >
>;

/**
 * What a mapping entry receives: the registry key's value after
 * `value ?? definition.defaultValue`, the version already resolved for this
 * request (for `%%VERSION%%` in the footer), the service's warning callback
 * for the normalizers, and the startup-normalized extra onboarding hint
 * targets (server-only, never part of the response).
 */
export interface ClientConfigMappingInput {
  resolved: unknown;
  appVersion: string;
  warn: (message: string) => void;
  /** `ONBOARDING_HINT_EXTRA_TARGETS`: hint targets accepted beyond the built-in ones. */
  onboardingHintExtraTargets: ReadonlySet<string>;
}

export interface ClientConfigMapping {
  readonly field: keyof MappedClientConfig;
  /** The part of an object field the entry owns, when several keys share one field. */
  readonly part?: string;
  readonly apply: (
    config: MappedClientConfig,
    input: ClientConfigMappingInput,
  ) => void;
}

/* Ties each entry to one field so the compiler checks the converter's return
 * type against that field's DTO type without a cast. */
const defineMapping = <K extends keyof MappedClientConfig>(
  field: K,
  convert: (input: ClientConfigMappingInput) => MappedClientConfig[K],
): ClientConfigMapping => ({
  field,
  apply: (config, input) => {
    config[field] = convert(input);
  },
});

/* The four ui.celebrationDelivery.* keys build one response object; each
 * entry replaces only its own part, so key order does not matter. */
const defineCelebrationDeliveryMapping = <
  K extends keyof CelebrationDeliveryDto,
>(
  part: K,
  convert: (input: ClientConfigMappingInput) => CelebrationDeliveryDto[K],
): ClientConfigMapping => ({
  field: 'celebrationDelivery',
  part,
  apply: (config, input) => {
    config.celebrationDelivery = {
      ...config.celebrationDelivery,
      [part]: convert(input),
    };
  },
});

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

/* The env schema already validated each pair, so a split always yields two parts. */
const toExternalScenes = (value: unknown): CelebrationExternalSceneDto[] =>
  isStringList(value)
    ? value.map((pair) => {
        const [eventId, sceneId] = pair.split('/');
        return { eventId, sceneId };
      })
    : [];

const createDefaultCelebrationDelivery = (): CelebrationDeliveryDto => ({
  mode: CelebrationDeliveryMode.Bundled,
  revision: '0',
  externalScenes: [],
  externalEvents: [],
});

const toNullableString = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

/* The provider already validated every entry, so this only has to reject the
 * shapes that are not a registry at all — an array included, since
 * `typeof [] === 'object'`. */
const isApplicationVisualizerRegistry = (
  value: unknown,
): value is Record<string, ApplicationVisualizerDto> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPositiveNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const isCustomVariables = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Returns a fresh accumulator holding every mapped field's default, so no
 * response ever shares a default array or object with another one. Property
 * order is the response's `config` key order, after `aiTextRefinementAvailable`
 * and `appVersion`.
 */
export const createDefaultClientConfig = (): MappedClientConfig => ({
  activeEventId: null,
  asrModelId: null,
  transcribeSizeLimitBytes: DEFAULT_TRANSCRIBE_SIZE_LIMIT_BYTES,
  defaultDeploymentId: null,
  dialCoreExternalUrl: null,
  mcpAppSandboxUrl: null,
  mcpAppTheme: null,
  mcpAppUserAgent: null,
  mcpAppHostName: null,
  fileManagerTabs: [...FILE_MANAGER_ALLOWED_TABS],
  overlayEnabled: false,
  overlayAllowedOrigins: [],
  allowedConnectOrigins: [],
  markdownImageAllowedOrigins: [],
  announcementHtml: null,
  announcementTitle: null,
  announcementDescription: null,
  announcements: [],
  onboardingHints: [],
  welcomeScreenDescription: null,
  footerHtmlMessage: '',
  enabledUiFeatures: null,
  customVisualizers: [],
  applicationVisualizers: {},
  customVariables: {},
  publicationFilterSources: [...DEFAULT_PUBLICATION_FILTER_SOURCES],
  additionalContentLocales: [],
  maxAttachmentFileSizeBytes: DEFAULT_MAX_ATTACHMENT_FILE_SIZE_BYTES,
  usageLimitsWarningThresholdPercent:
    DEFAULT_USAGE_LIMITS_WARNING_THRESHOLD_PERCENT,
  spendingLimitsMode: SpendingLimitsMode.Off,
  celebrationsEnabledByDefault: true,
  celebrationDelivery: createDefaultCelebrationDelivery(),
  projectContextFileMaxBytes: DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
  projectContextTotalMaxBytes: DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
  projectContextAllowedExtensions: [
    ...DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
  ],
});

/**
 * One entry per client-visible, non-feature registry key except `app.version`,
 * which `AppConfigService` resolves ahead of the loop. A `Map` rather than an
 * object literal, so a lookup never reaches `Object.prototype`.
 * `tests/client-config.mapper.spec.ts` keeps this table in sync with
 * `CONFIG_DEFINITIONS`.
 */
export const CLIENT_CONFIG_MAPPINGS: ReadonlyMap<string, ClientConfigMapping> =
  new Map<string, ClientConfigMapping>([
    [
      'ui.activeEventId',
      /* `none` means off from every source. The provider returns an explicit
       * UI_EVENT=none unchanged, so it still wins over a published event. */
      defineMapping('activeEventId', ({ resolved }) => {
        const eventId = toNullableString(resolved);
        return eventId === CELEBRATION_EVENT_NONE ? null : eventId;
      }),
    ],
    [
      'asr.modelId',
      defineMapping('asrModelId', ({ resolved }) => toNullableString(resolved)),
    ],
    [
      'asr.transcribeSizeLimitBytes',
      defineMapping('transcribeSizeLimitBytes', ({ resolved }) =>
        typeof resolved === 'number'
          ? resolved
          : DEFAULT_TRANSCRIBE_SIZE_LIMIT_BYTES,
      ),
    ],
    [
      'deployments.defaultDeploymentId',
      defineMapping('defaultDeploymentId', ({ resolved }) =>
        toNullableString(resolved),
      ),
    ],
    [
      'dialCore.externalUrl',
      defineMapping('dialCoreExternalUrl', ({ resolved }) =>
        toNullableString(resolved),
      ),
    ],
    [
      'mcpApps.sandboxUrl',
      defineMapping('mcpAppSandboxUrl', ({ resolved }) =>
        toNullableString(resolved),
      ),
    ],
    [
      'mcpApps.theme',
      defineMapping('mcpAppTheme', ({ resolved }) =>
        resolved === 'light' || resolved === 'dark' ? resolved : null,
      ),
    ],
    [
      'mcpApps.userAgent',
      defineMapping('mcpAppUserAgent', ({ resolved }) =>
        toNullableString(resolved),
      ),
    ],
    [
      'mcpApps.hostName',
      defineMapping('mcpAppHostName', ({ resolved }) =>
        toNullableString(resolved),
      ),
    ],
    [
      'fileManager.availableTabs',
      /* A set in the fixed tab order, from ENV and Config Studio alike. */
      defineMapping('fileManagerTabs', ({ resolved, warn }) =>
        normalizeFileManagerTabs(resolved, warn),
      ),
    ],
    [
      'overlay.enabled',
      defineMapping('overlayEnabled', ({ resolved }) => resolved === true),
    ],
    [
      'overlay.allowedOrigins',
      defineMapping('overlayAllowedOrigins', ({ resolved }) =>
        Array.isArray(resolved) ? resolved : [],
      ),
    ],
    [
      'documents.allowedConnectOrigins',
      defineMapping('allowedConnectOrigins', ({ resolved }) =>
        Array.isArray(resolved) ? resolved : [],
      ),
    ],
    [
      'markdown.allowedImageOrigins',
      defineMapping('markdownImageAllowedOrigins', ({ resolved }) =>
        Array.isArray(resolved) ? resolved : [],
      ),
    ],
    [
      'announcement.html',
      defineMapping('announcementHtml', ({ resolved }) =>
        toNullableString(resolved),
      ),
    ],
    [
      'announcement.title',
      /* Plain text by contract: never sanitized, never parsed as markup, so
       * an operator writing "<b>" sees those characters in the banner. */
      defineMapping('announcementTitle', ({ resolved }) =>
        toNullableText(resolved),
      ),
    ],
    [
      'announcement.description',
      defineMapping('announcementDescription', ({ resolved }) => {
        const raw = toNullableText(resolved);
        return raw ? sanitizeAnnouncementHtml(raw) : null;
      }),
    ],
    [
      'announcement.items',
      defineMapping('announcements', ({ resolved, warn }) =>
        normalizeAnnouncements(resolved, warn),
      ),
    ],
    [
      'onboarding.hints',
      defineMapping(
        'onboardingHints',
        ({ resolved, warn, onboardingHintExtraTargets }) =>
          normalizeOnboardingHints(resolved, warn, onboardingHintExtraTargets),
      ),
    ],
    [
      'welcomeScreen.description',
      /* Plain text by contract: never sanitized, never parsed as markup. */
      defineMapping('welcomeScreenDescription', ({ resolved }) =>
        toNullableText(resolved),
      ),
    ],
    [
      'footer.html',
      defineMapping('footerHtmlMessage', ({ resolved, appVersion }) =>
        typeof resolved === 'string'
          ? sanitizeFooterHtml(resolved, appVersion)
          : '',
      ),
    ],
    [
      'uiFeatures.enabledUiFeatures',
      defineMapping('enabledUiFeatures', ({ resolved, warn }) =>
        normalizeEnabledUiFeatures(resolved, warn),
      ),
    ],
    [
      'customVariables',
      defineMapping('customVariables', ({ resolved }) =>
        isCustomVariables(resolved) ? resolved : {},
      ),
    ],
    [
      'customVisualizers',
      defineMapping('customVisualizers', ({ resolved }) =>
        Array.isArray(resolved) ? resolved : [],
      ),
    ],
    [
      'applicationVisualizers',
      defineMapping('applicationVisualizers', ({ resolved }) =>
        isApplicationVisualizerRegistry(resolved) ? resolved : {},
      ),
    ],
    [
      'publish.publicationFilterSources',
      defineMapping('publicationFilterSources', ({ resolved }) =>
        Array.isArray(resolved)
          ? resolved
          : [...DEFAULT_PUBLICATION_FILTER_SOURCES],
      ),
    ],
    [
      'content.additionalLocales',
      defineMapping('additionalContentLocales', ({ resolved }) =>
        Array.isArray(resolved) ? resolved : [],
      ),
    ],
    [
      'attachments.maxFileSizeBytes',
      defineMapping('maxAttachmentFileSizeBytes', ({ resolved }) =>
        typeof resolved === 'number'
          ? resolved
          : DEFAULT_MAX_ATTACHMENT_FILE_SIZE_BYTES,
      ),
    ],
    [
      'usageLimits.warningThresholdPercent',
      defineMapping('usageLimitsWarningThresholdPercent', ({ resolved }) =>
        typeof resolved === 'number'
          ? resolved
          : DEFAULT_USAGE_LIMITS_WARNING_THRESHOLD_PERCENT,
      ),
    ],
    [
      'usageLimits.spendingLimitsMode',
      defineMapping('spendingLimitsMode', ({ resolved, warn }) => {
        if (isSpendingLimitsMode(resolved)) {
          return resolved;
        }
        if (resolved != null) {
          warn(
            'usageLimits.spendingLimitsMode is not off, shadow or enforce; using off',
          );
        }
        return SpendingLimitsMode.Off;
      }),
    ],
    [
      'ui.celebrationsEnabledByDefault',
      /* On unless explicitly off, matching the env default. */
      defineMapping(
        'celebrationsEnabledByDefault',
        ({ resolved }) => resolved !== false,
      ),
    ],
    [
      'ui.celebrationDelivery.mode',
      defineCelebrationDeliveryMapping('mode', ({ resolved }) =>
        resolved === CelebrationDeliveryMode.PreferExternal
          ? CelebrationDeliveryMode.PreferExternal
          : CelebrationDeliveryMode.Bundled,
      ),
    ],
    [
      'ui.celebrationDelivery.revision',
      defineCelebrationDeliveryMapping('revision', ({ resolved }) =>
        typeof resolved === 'string' && resolved.length > 0 ? resolved : '0',
      ),
    ],
    [
      'ui.celebrationDelivery.externalScenes',
      defineCelebrationDeliveryMapping('externalScenes', ({ resolved }) =>
        toExternalScenes(resolved),
      ),
    ],
    [
      'ui.celebrationDelivery.externalEvents',
      defineCelebrationDeliveryMapping('externalEvents', ({ resolved }) =>
        isStringList(resolved) ? [...resolved] : [],
      ),
    ],
    [
      'projects.contextFileMaxBytes',
      defineMapping('projectContextFileMaxBytes', ({ resolved }) =>
        isPositiveNumber(resolved)
          ? resolved
          : DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
      ),
    ],
    [
      'projects.contextTotalMaxBytes',
      defineMapping('projectContextTotalMaxBytes', ({ resolved }) =>
        isPositiveNumber(resolved)
          ? resolved
          : DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
      ),
    ],
    [
      'projects.contextAllowedExtensions',
      defineMapping('projectContextAllowedExtensions', ({ resolved }) =>
        Array.isArray(resolved) &&
        resolved.length > 0 &&
        resolved.every((entry) => typeof entry === 'string')
          ? [...resolved]
          : [...DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS],
      ),
    ],
  ]);

/**
 * Writes the field mapped to `key` into `config`. A key without an entry
 * leaves `config` untouched, with no throw and no log, as the previous inline
 * dispatch did.
 */
export const applyClientConfigValue = (
  config: MappedClientConfig,
  key: string,
  input: ClientConfigMappingInput,
): void => {
  CLIENT_CONFIG_MAPPINGS.get(key)?.apply(config, input);
};
