import {
  CelebrationDeliveryMode,
  type CatalogCreationPermissionsDto,
  type ClientConfigDto,
  type ClientConfigResponseDto,
} from '@epam/ai-dial-chat-api-client';
import {
  type AnnouncementListItem,
  mapAnnouncementSeverity,
} from '@epam/ai-dial-chat-hooks/conversation';
import {
  DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
  DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
  DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
  resolveByteLimit,
  resolveExtensionList,
} from '@epam/ai-dial-chat-hooks/project';
import {
  parseSpendingLimitsMode,
  SpendingLimitsMode,
} from '@epam/ai-dial-chat-hooks/usage-limits';
import type {
  ApplicationVisualizerRegistry,
  CustomVisualizer,
} from '@epam/ai-dial-chat-shared';
import {
  createContext,
  FC,
  memo,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  scheduleFromResponse,
  useClientConfigRefresh,
  type ClientConfigRefreshSchedule,
} from '../hooks/useClientConfigRefresh/useClientConfigRefresh';
import { getClientConfig } from '../server-api/app-config.api';
import { AuthStatus } from '../types/auth-status';
import { UserConfigStatus } from '../types/user-config-status';
import {
  toAccountMenuSections,
  type AccountMenuLinkSection,
} from '../utils/account-menu';
import { parseAllowedOrigins } from '../utils/allowed-origins';
import {
  getCatalogCreationIdentity,
  parseCatalogCreationPermissions,
} from '../utils/catalog-creation';
import { useUser } from './auth/UserContext';

/*
 * `config` fields the context holds in a shape of its own. Every other field
 * is typed by the generated `ClientConfigDto`.
 */
interface AppConfigOverrides {
  aiTextRefinementAvailable?: boolean;
  iconGenerationAvailable?: boolean;
  projectInstructionsMaxLength?: number;
  projectContextMaxFiles?: number;
  skillUploadMaxFiles?: number;
  skillFileUploadMaxBytes?: number;
  skillUploadMaxTotalBytes?: number;
  /** Base URL of the themes service; absolute icon URLs under it load through the icon proxy. */
  themesBaseUrl: string | null;
  announcements: AnnouncementListItem[];
  customVisualizers: CustomVisualizer[];
  applicationVisualizers: ApplicationVisualizerRegistry;
  /** DIAL Core's spending limits mode as the operator declares it; `Off` before the config loads. */
  spendingLimitsMode: SpendingLimitsMode;
  /** Product and help links of the account menu, from `customVariables.launchpad.accountMenu`. */
  accountMenuSections: AccountMenuLinkSection[];
  /**
   * Origins whose images message content may load: Markdown, attachments and
   * HTML previews. Read from the v1 response field `markdownImageAllowedOrigins`,
   * whose name is kept for compatibility. Empty until a valid list arrives.
   */
  contentImageAllowedOrigins: string[];
}

/*
 * Response fields the context does not expose: the provider state holds the
 * permissions apart, no caller reads the next two, and the v1 image origin
 * field is read through `contentImageAllowedOrigins`.
 */
type HiddenConfigFields =
  | 'catalogCreationPermissions'
  | 'customVariables'
  | 'modelCatalogAvailable'
  | 'markdownImageAllowedOrigins';

/** The `config` part of the context value. */
export type AppConfigValues = Required<
  Omit<ClientConfigDto, keyof AppConfigOverrides | HiddenConfigFields>
> &
  AppConfigOverrides;

/*
 * Every `config` default, used before the response arrives and for each field
 * the response leaves `null` or out. A DTO field missing here fails to compile.
 */
const DEFAULT_APP_CONFIG: AppConfigValues = {
  activeEventId: null,
  aiTextRefinementAvailable: false,
  iconGenerationAvailable: false,
  appVersion: '',
  asrModelId: null,
  transcribeSizeLimitBytes: 5 * 1024 * 1024,
  defaultDeploymentId: null,
  dialCoreExternalUrl: null,
  mcpAppSandboxUrl: null,
  mcpAppTheme: null,
  mcpAppUserAgent: null,
  mcpAppHostName: null,
  themesBaseUrl: null,
  fileManagerTabs: ['all', 'my_files', 'shared', 'organization'],
  overlayEnabled: false,
  overlayAllowedOrigins: [],
  allowedConnectOrigins: [],
  contentImageAllowedOrigins: [],
  enabledUiFeatures: null,
  announcementHtml: null,
  announcementTitle: null,
  announcementDescription: null,
  announcements: [],
  onboardingHints: [],
  welcomeScreenDescription: null,
  footerHtmlMessage: '',
  customVisualizers: [],
  applicationVisualizers: {},
  publicationFilterSources: ['title', 'role', 'dial_roles'],
  additionalContentLocales: [],
  maxAttachmentFileSizeBytes: 536_870_912,
  usageLimitsWarningThresholdPercent: 75,
  spendingLimitsMode: SpendingLimitsMode.Off,
  celebrationsEnabledByDefault: true,
  /* Every scene stays bundled until the config says otherwise. */
  celebrationDelivery: {
    mode: CelebrationDeliveryMode.Bundled,
    revision: '0',
    externalScenes: [],
    externalEvents: [],
  },
  projectContextFileMaxBytes: DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
  projectContextTotalMaxBytes: DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
  projectContextAllowedExtensions: DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
  accountMenuSections: [],
};

/*
 * `config` fields the response sends in a shape of its own, so `toProviderState`
 * derives them itself instead of passing them through `withDefaults`.
 */
type DerivedConfigField =
  | 'announcements'
  | 'contentImageAllowedOrigins'
  | 'spendingLimitsMode'
  | 'projectContextFileMaxBytes'
  | 'projectContextTotalMaxBytes'
  | 'projectContextAllowedExtensions'
  | 'accountMenuSections';

/* The `config` fields copied from the response as they are. */
type PassThroughConfig = Omit<AppConfigValues, DerivedConfigField>;

/*
 * Each field of `defaults` as `source[field] ?? defaults[field]`: `null` and a
 * missing field fall back, `0`, `false` and `''` pass through. `source` is
 * typed per field, so tsc checks every response field against the context
 * type at the call site.
 */
const withDefaults = <T extends object>(
  defaults: T,
  source: { [K in keyof T]?: T[K] | null } | undefined,
): T => {
  const values: { [K in keyof T]?: T[K] | null } = source ?? {};
  return Object.fromEntries(
    Object.entries(defaults).map(([field, fallback]) => [
      field,
      values[field as keyof T] ?? fallback,
    ]),
  ) as T;
};

export interface AppConfigState {
  status: UserConfigStatus;
  features: Record<string, boolean>;
  config: AppConfigValues;
  metadata?: { resolvedAt: string; cacheTtlSeconds: number };
  /**
   * Readiness of `catalogCreationPermissions`, tracked apart from `status` so a
   * refetch or identity change makes creation unavailable without changing
   * what other config consumers see. Client-only; not part of the response.
   */
  catalogCreationStatus: UserConfigStatus;
  /**
   * The current identity's resolved creation permissions. `null` until a
   * response for that identity is accepted, and after a failed or malformed
   * one — `null` never means unrestricted.
   */
  catalogCreationPermissions: CatalogCreationPermissionsDto | null;
}

/* Client-only state the context value does not expose. */
interface ProviderState extends AppConfigState {
  /* The identity whose response produced the accepted permissions. */
  catalogCreationOwner: string | null;
  /*
   * When to refresh in the background: the server's hint, or a retry after a
   * failed background refresh; a new object per load re-arms the timer.
   * `null` keeps today's behavior: loads happen only when the identity
   * changes.
   */
  refreshSchedule: ClientConfigRefreshSchedule | null;
}

/* How long a failed background refresh waits before it is retried. */
const BACKGROUND_REFRESH_RETRY_MS = 60_000;

const INITIAL_STATE: ProviderState = {
  status: UserConfigStatus.Loading,
  catalogCreationStatus: UserConfigStatus.Loading,
  catalogCreationPermissions: null,
  catalogCreationOwner: null,
  refreshSchedule: null,
  features: {},
  config: DEFAULT_APP_CONFIG,
};

const AppConfigContext = createContext<AppConfigState | undefined>(undefined);

/* The provider state a successful response produces for `requestIdentity`. */
const toProviderState = (
  response: ClientConfigResponseDto,
  requestIdentity: string,
): ProviderState => {
  const catalogCreationPermissions = parseCatalogCreationPermissions(
    response.config?.catalogCreationPermissions,
  );
  return {
    status: UserConfigStatus.Ready,
    catalogCreationStatus: catalogCreationPermissions
      ? UserConfigStatus.Ready
      : UserConfigStatus.Error,
    catalogCreationPermissions,
    catalogCreationOwner: requestIdentity,
    features: (response.features ?? {}) as Record<string, boolean>,
    config: {
      ...withDefaults<PassThroughConfig>(DEFAULT_APP_CONFIG, response.config),
      projectInstructionsMaxLength:
        response.config?.projectInstructionsMaxLength ?? undefined,
      projectContextMaxFiles: response.config?.projectContextMaxFiles,
      skillUploadMaxFiles: response.config?.skillUploadMaxFiles,
      skillFileUploadMaxBytes: response.config?.skillFileUploadMaxBytes,
      skillUploadMaxTotalBytes: response.config?.skillUploadMaxTotalBytes,
      announcements: Array.isArray(response.config?.announcements)
        ? response.config.announcements.map((item) => ({
            ...item,
            severity: mapAnnouncementSeverity(item.severity),
          }))
        : [],
      onboardingHints: Array.isArray(response.config?.onboardingHints)
        ? response.config.onboardingHints
        : [],
      contentImageAllowedOrigins: parseAllowedOrigins(
        response.config?.markdownImageAllowedOrigins,
      ),
      spendingLimitsMode: parseSpendingLimitsMode(
        response.config?.spendingLimitsMode,
      ),
      projectContextFileMaxBytes: resolveByteLimit(
        response.config?.projectContextFileMaxBytes,
        DEFAULT_PROJECT_CONTEXT_FILE_MAX_BYTES,
      ),
      projectContextTotalMaxBytes: resolveByteLimit(
        response.config?.projectContextTotalMaxBytes,
        DEFAULT_PROJECT_CONTEXT_TOTAL_MAX_BYTES,
      ),
      projectContextAllowedExtensions: resolveExtensionList(
        response.config?.projectContextAllowedExtensions,
        DEFAULT_PROJECT_CONTEXT_ALLOWED_EXTENSIONS,
      ),
      accountMenuSections: toAccountMenuSections(
        response.config?.customVariables,
        window.location.origin,
      ),
    },
    metadata: response.metadata,
    refreshSchedule: scheduleFromResponse(response.metadata),
  };
};

const isSameJson = (left: unknown, right: unknown): boolean =>
  JSON.stringify(left) === JSON.stringify(right);

/*
 * Keeps the previous reference of every value a refresh returned unchanged,
 * so consumers of an unchanged field do not re-render.
 */
const keepUnchanged = (
  previous: ProviderState,
  next: ProviderState,
): ProviderState => {
  const config = { ...next.config };
  for (const key of Object.keys(config) as (keyof AppConfigState['config'])[]) {
    if (isSameJson(previous.config[key], config[key])) {
      (config as Record<string, unknown>)[key] = previous.config[key];
    }
  }
  return {
    ...next,
    features: isSameJson(previous.features, next.features)
      ? previous.features
      : next.features,
    catalogCreationPermissions: isSameJson(
      previous.catalogCreationPermissions,
      next.catalogCreationPermissions,
    )
      ? previous.catalogCreationPermissions
      : next.catalogCreationPermissions,
    config,
  };
};

interface Props {
  children: ReactNode;
}

const AppConfigProvider: FC<Props> = ({ children }) => {
  const [state, setState] = useState<ProviderState>(INITIAL_STATE);
  const { status: authStatus, user } = useUser();
  const identity = getCatalogCreationIdentity(user);
  /* Only the latest load, for the identity it started with, is applied. */
  const loadSequenceRef = useRef(0);
  const loadControllerRef = useRef<AbortController | null>(null);
  const lastLoadStartedAtRef = useRef(0);
  /* Whether an identity (foreground) load is in flight; background refreshes wait for it. */
  const foregroundPendingRef = useRef(false);
  const identityRef = useRef(identity);
  const authStatusRef = useRef(authStatus);
  /* Declared before the load effect, so a load always sees the current identity. */
  useEffect(() => {
    identityRef.current = identity;
    authStatusRef.current = authStatus;
  }, [identity, authStatus]);

  const loadConfig = useCallback(
    async (requestIdentity: string, isBackground: boolean) => {
      /* A newer load supersedes the one in flight. */
      loadControllerRef.current?.abort();
      const controller = new AbortController();
      loadControllerRef.current = controller;
      loadSequenceRef.current += 1;
      const sequence = loadSequenceRef.current;
      lastLoadStartedAtRef.current = Date.now();
      if (!isBackground) foregroundPendingRef.current = true;
      const isCurrent = () =>
        !controller.signal.aborted &&
        sequence === loadSequenceRef.current &&
        requestIdentity === identityRef.current;
      try {
        const response = await getClientConfig(controller.signal);
        if (!isCurrent()) return;
        setState((previous) =>
          keepUnchanged(previous, toProviderState(response, requestIdentity)),
        );
      } catch {
        if (!isCurrent()) return;
        if (isBackground) {
          /* Keep every value and the ready state; try again later. */
          setState((previous) => ({
            ...previous,
            refreshSchedule: { delayMs: BACKGROUND_REFRESH_RETRY_MS },
          }));
          return;
        }
        setState((prev) => ({
          ...prev,
          status: UserConfigStatus.Error,
          catalogCreationStatus: UserConfigStatus.Error,
          catalogCreationPermissions: null,
          catalogCreationOwner: requestIdentity,
          refreshSchedule: null,
        }));
      } finally {
        if (sequence === loadSequenceRef.current && !isBackground) {
          foregroundPendingRef.current = false;
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (authStatus === AuthStatus.Loading) return;
    /*
     * A reload makes the previous permissions unusable until its own
     * response is accepted; unrelated config keeps its current values.
     */
    setState((prev) => ({
      ...prev,
      catalogCreationStatus: UserConfigStatus.Loading,
      catalogCreationPermissions: null,
      catalogCreationOwner: null,
    }));
    void loadConfig(identity, false);
    return () => {
      loadControllerRef.current?.abort();
    };
  }, [loadConfig, authStatus, identity]);

  /*
   * A background refresh keeps the ready state and the current identity. It
   * never supersedes an identity load: that load's own success or failure
   * must decide what the new identity sees.
   */
  const refresh = useCallback(() => {
    if (
      authStatusRef.current === AuthStatus.Loading ||
      foregroundPendingRef.current
    ) {
      return;
    }
    void loadConfig(identityRef.current, true);
  }, [loadConfig]);
  const getLastLoadStartedAt = useCallback(
    () => lastLoadStartedAtRef.current,
    [],
  );
  useClientConfigRefresh({
    schedule:
      state.status === UserConfigStatus.Ready ? state.refreshSchedule : null,
    refresh,
    getLastLoadStartedAt,
  });

  /*
   * Rejects permissions owned by another identity during render, so a
   * switched user never sees them — not even before the reload effect runs —
   * and withholds them while authentication itself is being resolved.
   */
  const value = useMemo<AppConfigState>(() => {
    const {
      catalogCreationOwner,
      refreshSchedule: _refreshSchedule,
      ...appConfig
    } = state;
    if (
      catalogCreationOwner === identity &&
      authStatus !== AuthStatus.Loading
    ) {
      return appConfig;
    }
    return {
      ...appConfig,
      catalogCreationStatus: UserConfigStatus.Loading,
      catalogCreationPermissions: null,
    };
  }, [state, identity, authStatus]);

  return (
    <AppConfigContext.Provider value={value}>
      {children}
    </AppConfigContext.Provider>
  );
};

export default memo(AppConfigProvider);

export const useAppConfig = (): AppConfigState => {
  const ctx = useContext(AppConfigContext);
  if (ctx == null) {
    throw new Error('useAppConfig must be used within AppConfigProvider');
  }
  return ctx;
};

export const useFeatureFlag = (key: string): boolean => {
  const { status, features } = useAppConfig();
  if (status !== UserConfigStatus.Ready) return false;
  return features[key] === true;
};

/**
 * Whether publish surfaces offer publication access rules. Rules and DIAL Core
 * org units are mutually exclusive, so they are offered only once the client
 * config is `Ready` and `orgUnitsEnabled` is off for the user. The status is
 * checked here because `useFeatureFlag` reports `false` while loading or after
 * a failed load, which would show rules to an org-units user meanwhile.
 */
export const usePublishAccessRulesEnabled = (): boolean => {
  const { status, features } = useAppConfig();
  return (
    status === UserConfigStatus.Ready && features['orgUnitsEnabled'] !== true
  );
};
