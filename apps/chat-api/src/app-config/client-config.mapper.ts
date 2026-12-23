import {
  DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
  DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
  DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
} from '../projects/constants/project-context.constants';
import { normalizeAnnouncements } from './announcements.normalizer';
import {
  DEFAULT_MAX_ATTACHMENT_FILE_SIZE_BYTES,
  DEFAULT_PUBLICATION_FILTER_SOURCES,
  DEFAULT_TRANSCRIBE_SIZE_LIMIT_BYTES,
  DEFAULT_USAGE_LIMITS_WARNING_THRESHOLD_PERCENT,
} from './config-registry/client-config-defaults';
import { CONFIG_DEFINITIONS } from './config-registry/config-registry.constants';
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
import { SpendingLimitsMode } from './types/spending-limits-mode';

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
 * `allowedConnectOrigins` and `markdownImageAllowedOrigins` (the content image origins under the unchanged v1 name), which are optional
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
    | 'projectInstructionsMaxLength'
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

/*
 * Ties each entry to one field so the compiler checks the converter's return
 * type against that field's DTO type without a cast.
 */
const defineMapping = <K extends keyof MappedClientConfig>(
  field: K,
  convert: (input: ClientConfigMappingInput) => MappedClientConfig[K],
): ClientConfigMapping => ({
  field,
  apply: (config, input) => {
    config[field] = convert(input);
  },
});

/*
 * The four ui.celebrationDelivery.* keys build one response object; each
 * entry replaces only its own part, so key order does not matter.
 */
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

const toNullableString = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

/*
 * The provider already validated every entry, so this only has to reject the
 * shapes that are not a registry at all — an array included, since
 * `typeof [] === 'object'`.
 */
const isApplicationVisualizerRegistry = (
  value: unknown,
): value is Record<string, ApplicationVisualizerDto> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isPositiveNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0;

const isCustomVariables = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/*
 * The `launchpad` object version that carries `accountMenu` (the frontend
 * parser accepts nothing else).
 */
const ACCOUNT_MENU_CONTRACT_VERSION = 1;

type AccountMenuPart = 'applications' | 'resources';

/*
 * The managed accountMenu.* lists build `customVariables.launchpad.accountMenu`,
 * the object the frontend reads. Each entry owns one list and never replaces a
 * list the environment already supplies, and never touches any other key. The
 * entries must follow the `customVariables` entry in the table. Nothing is
 * validated here: Config Studio checks the payload and the frontend parser
 * drops an invalid entry.
 */
const defineAccountMenuMapping = (
  part: AccountMenuPart,
  key: string,
): ClientConfigMapping => ({
  field: 'customVariables',
  part,
  apply: (config, { resolved, warn }) => {
    if (!Array.isArray(resolved) || resolved.length === 0) return;

    const variables = config.customVariables;
    const launchpad = variables['launchpad'];
    if (launchpad !== undefined) {
      if (
        !isCustomVariables(launchpad) ||
        launchpad['version'] !== ACCOUNT_MENU_CONTRACT_VERSION
      ) {
        warn(
          `${key} is not merged: customVariables.launchpad is not a version ${ACCOUNT_MENU_CONTRACT_VERSION} object`,
        );
        return;
      }
    }

    const accountMenu = isCustomVariables(launchpad)
      ? launchpad['accountMenu']
      : undefined;
    if (isCustomVariables(accountMenu) && Array.isArray(accountMenu[part])) {
      warn(
        `${key} is not merged: CUSTOM_CLIENT_VARIABLES already holds launchpad.accountMenu.${part}, which wins`,
      );
      return;
    }

    config.customVariables = {
      ...variables,
      launchpad: {
        ...(isCustomVariables(launchpad) ? launchpad : {}),
        version: ACCOUNT_MENU_CONTRACT_VERSION,
        accountMenu: {
          ...(isCustomVariables(accountMenu) ? accountMenu : {}),
          [part]: structuredClone(resolved),
        },
      },
    };
  },
});

/**
 * One entry per client-visible, non-feature registry key except `app.version`,
 * which `AppConfigService` resolves ahead of the loop. A `Map` rather than an
 * object literal, so a lookup never reaches `Object.prototype`.
 * `tests/client-config.mapper.spec.ts` keeps this table in sync with
 * `CONFIG_DEFINITIONS`. Entry order is the response's `config` field order,
 * because `createDefaultClientConfig` builds the defaults in this order; the
 * defaults themselves are the registry `defaultValue`s run through each entry.
 */
export const CLIENT_CONFIG_MAPPINGS: ReadonlyMap<string, ClientConfigMapping> =
  new Map<string, ClientConfigMapping>([
    [
      'ui.activeEventId',
      /*
       * `none` means off from every source. The provider returns an explicit
       * UI_EVENT=none unchanged, so it still wins over a published event.
       */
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
      'content.allowedImageOrigins',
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
      /*
       * Plain text by contract: never sanitized, never parsed as markup, so
       * an operator writing "<b>" sees those characters in the banner.
       */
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
      'customVariables',
      defineMapping('customVariables', ({ resolved }) =>
        isCustomVariables(resolved) ? resolved : {},
      ),
    ],
    [
      'accountMenu.applications',
      defineAccountMenuMapping('applications', 'accountMenu.applications'),
    ],
    [
      'accountMenu.resources',
      defineAccountMenuMapping('resources', 'accountMenu.resources'),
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

/* Registry definitions by key, for the default values of the mapped fields. */
const DEFINITIONS_BY_KEY = new Map(
  CONFIG_DEFINITIONS.map((definition) => [definition.key, definition]),
);

/**
 * Returns a fresh accumulator holding every mapped field's default: each
 * registry key's `defaultValue` run through its mapping entry, as
 * `AppConfigService` does when no provider resolves the key. Property order
 * follows `CLIENT_CONFIG_MAPPINGS` and is the response's `config` key order,
 * after `aiTextRefinementAvailable` and `appVersion`. The registry defaults are
 * cloned first, so no response shares a default array or object with another.
 * The result is built from the mapping table, so tsc cannot see a missing
 * field: the guard is the spec `covers every ClientConfigDto field together
 * with the mapped fields`, which compares these keys with the DTO's Swagger
 * metadata.
 */
export const createDefaultClientConfig = (): MappedClientConfig => {
  const config = {} as MappedClientConfig;
  for (const [key, mapping] of CLIENT_CONFIG_MAPPINGS) {
    mapping.apply(config, {
      resolved: structuredClone(DEFINITIONS_BY_KEY.get(key)?.defaultValue),
      appVersion: '',
      warn: () => undefined,
      onboardingHintExtraTargets: new Set(),
    });
  }
  return config;
};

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
