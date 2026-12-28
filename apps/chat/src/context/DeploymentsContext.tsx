import {
  ListDeploymentsInterfaceTypeEnum,
  type ApplicationSchemaSummaryDto,
  type DeploymentDetailsDto,
  type DeploymentItemDto,
  type DialToolsetDto,
} from '@epam/ai-dial-chat-api-client';
import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import { getApiErrorDetails } from '@epam/ai-dial-chat-hooks/utils';
import type { DeploymentConfigurationSchema } from '@epam/ai-dial-chat-shared';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { DeploymentSelectorI18nKeys } from '../constants/translation-keys';
import { useDefaultAgentPreference } from '../hooks/default-agent/useDefaultAgentPreference';
import { useLanguage } from '../hooks/language/useLanguage';
import { getApplicationSchemas } from '../server-api/application-schemas';
import {
  getDeploymentConfiguration,
  getDeploymentDetails,
} from '../server-api/deployments';
import { getDeployments } from '../server-api/deployments.api';
import { listToolsets } from '../server-api/toolsets';
import { DefaultAgentMode } from '../types/default-agent';
import { resolveLocalizedText } from '../utils/locale';
import { useAppConfig, useFeatureFlag } from './AppConfigContext';
import { useUser } from './auth/UserContext';
import { useNotification } from './NotificationContext';
import { useOptionalOverlay } from './overlay/OverlayContext';
import { useUserConfig } from './UserConfigContext';

export interface DeploymentsContextType {
  /** Full list of deployment items from the API, enriched with schema icon fallback. */
  items: DeploymentItemDto[];
  /** ID of the currently selected deployment, or null if none. */
  selectedItemId: string | null;
  /** Updates the selected deployment and persists the choice to user config. Use for user-initiated selections. */
  setSelectedItemId: (id: string | null) => void;
  /**
   * Restores the selected deployment without persisting to user config.
   * Use when loading a conversation to reflect its last-used model without
   * overwriting the user's own model preference for new chats.
   * Returns the normalised catalog id that was actually selected, so callers
   * can bind side effects (e.g. tool-config restore) to the same id.
   */
  restoreSelectedItemId: (id: string) => string;
  /**
   * Re-resolves `selectedItemId` back to the default for a new chat (the
   * overlay host's `modelId` in overlay mode, otherwise the user's own
   * preference: persisted `selectedDeploymentId`, falling back to the
   * operator default, falling back to the first item), ignoring whatever the
   * in-memory `selectedItemId` currently holds. Use when landing on the New Chat screen, so a value left
   * behind by `restoreSelectedItemId` (from having viewed a different
   * conversation) never becomes the next new chat's model. Does not persist.
   */
  restoreDefaultSelection: () => void;
  /** JSON Schema configuration for the currently selected deployment, or null if none selected or unsupported. */
  selectedDeploymentConfiguration: DeploymentConfigurationSchema | null;
  /** True after the selected deployment's configuration request settles, including a failed or unsupported request. */
  isSelectedDeploymentConfigurationSettled?: boolean;
  /** Full per-entity details (model/application/toolset) for the currently selected deployment, or null if none selected or the fetch failed. */
  selectedDeploymentDetails: DeploymentDetailsDto | null;
  /** True while selectedDeploymentDetails is being fetched for the current selection. */
  isDeploymentDetailsLoading: boolean;
  /** True while deployments are being fetched. */
  isLoading: boolean;
  /** Non-null if the deployments fetch failed. */
  error: Error | null;
  /** List of application type schemas fetched in parallel with deployments. Empty when the fetch failed. */
  schemas: ApplicationSchemaSummaryDto[];
  /** Toolsets fetched from the dedicated toolsets API for catalog surfaces. */
  toolsets: DialToolsetDto[];
  /** Re-fetches toolsets from the API and updates the catalog list. Call after creating/updating a toolset. */
  refetchToolsets: () => Promise<void>;
  /**
   * Re-fetches deployments from the API and updates the catalog list. Call
   * after creating/deleting an application.
   * @param refresh Bypasses the 30s server-side cache when true (default).
   * Pass `false` for a refetch that only needs to reflect a mutation the
   * backend already invalidated its own cache for (e.g. after this app's own
   * PATCH endpoint ran), or for a best-effort intermediate refresh where
   * brief staleness is acceptable because a later refetch will correct it.
   */
  refetchDeployments: (refresh?: boolean) => Promise<void>;
  /**
   * Synchronously upserts a single deployment or toolset into local state,
   * without issuing any request. Use right after accepting a share
   * invitation so the shared item is immediately visible — waiting on
   * `refetchDeployments`/`refetchToolsets` to reflect a just-granted share
   * would race DIAL Core's own propagation of that grant.
   */
  mergeSharedItem: (item: DeploymentItemDto | DialToolsetDto) => void;
}

const isDialToolsetDto = (
  item: DeploymentItemDto | DialToolsetDto,
): item is DialToolsetDto => 'toolset' in item;

export const DeploymentsContext = createContext<
  DeploymentsContextType | undefined
>(undefined);

const sortDeployments = (
  deployments: DeploymentItemDto[],
  activeLocale: string,
  pinnedId?: string | null,
): DeploymentItemDto[] => {
  const sorted = [...deployments].sort((a, b) => {
    const nameCompare = (
      resolveLocalizedText(a.displayName, activeLocale) || a.id
    ).localeCompare(
      resolveLocalizedText(b.displayName, activeLocale) || b.id,
      undefined,
      { sensitivity: 'accent' },
    );
    if (nameCompare !== 0) {
      return nameCompare;
    }
    return a.id.localeCompare(b.id, undefined, { sensitivity: 'accent' });
  });
  if (pinnedId != null) {
    const idx = sorted.findIndex((d) => d.id === pinnedId);
    if (idx > 0) {
      sorted.unshift(sorted.splice(idx, 1)[0]);
    }
  }
  return sorted;
};

const sortToolsets = (
  toolsets: DialToolsetDto[],
  activeLocale: string,
): DialToolsetDto[] => {
  return [...toolsets].sort((a, b) => {
    const nameCompare = (
      resolveLocalizedText(a.displayName, activeLocale) || a.id
    ).localeCompare(
      resolveLocalizedText(b.displayName, activeLocale) || b.id,
      undefined,
      { sensitivity: 'accent' },
    );
    if (nameCompare !== 0) {
      return nameCompare;
    }
    return a.id.localeCompare(b.id, undefined, { sensitivity: 'accent' });
  });
};

const isDefaultAgentSentinel = (value: string): boolean =>
  value === DefaultAgentMode.DefaultAgent ||
  value === DefaultAgentMode.LastUsedAgent;

/*
 * A deployment the operator hid via HIDDEN_ENTITY_TAGS must not become a new
 * chat's model through a stored or configured preference ([#9150](https://github.com/epam/ai-dial-chat/issues/9150)).
 */
const isDeploymentSelectable = (
  deployments: DeploymentItemDto[],
  id: string | null,
): boolean => id != null && deployments.some((d) => d.id === id && !d.isHidden);

/*
 * `pinnedDefaultId` is the operator default only when `defaultDeploymentPinned`
 * is on; `configuredDefaultId` is that default regardless of pinning. They are
 * separate parameters because the two new preference steps need opposite
 * things: a user who explicitly asks for "Default agent" should get it whether
 * or not the operator pinned it, while the pre-existing step 4 must stay gated
 * on the pin.
 *
 * `defaultAgent` is the *stored* preference, `null` while the user has never
 * picked one. The distinction is load-bearing: an explicitly chosen
 * `DefaultAgentMode.LastUsedAgent` gets a step of its own above the pin, while
 * a `null` preference keeps falling through to the pin, which is the
 * precedence `DEFAULT_DEPLOYMENT_PINNED` documents. Without that step the
 * option would be inert — the control that writes it is offered only where an
 * agent is pinned, so the pin would always win ([#8889](https://github.com/epam/ai-dial-chat/issues/8889)).
 *
 * `overlayModelId` is the `modelId` the embedding host sent through
 * `SET_OVERLAY_OPTIONS`. It outranks every user and operator preference: the
 * host embeds the overlay for one specific agent, so a new overlay chat must
 * open on it for a first-time user too, not only for one whose own persisted
 * selection happens to match. It is matched by id or by reference, and an
 * unknown value falls through to the normal resolution.
 */
const resolveInitialSelection = (
  deployments: DeploymentItemDto[],
  inMemoryId: string | null,
  userConfigId: string | null,
  pinnedDefaultId: string | null,
  defaultAgent: string | null,
  configuredDefaultId: string | null,
  overlayModelId: string | null,
): string | null => {
  /*
   * A conversation restored before the catalog loaded keeps its stored value,
   * which may be a `reference` or a differently encoded id. Resolve it to the
   * catalog `id` instead of discarding it for the default ([#9275](https://github.com/epam/ai-dial-chat/issues/9275)).
   */
  const inMemoryDeployment = findDeploymentByIdOrReference(
    deployments,
    inMemoryId,
  );
  if (inMemoryDeployment) {
    return inMemoryDeployment.id;
  }
  const overlayDeployment = findDeploymentByIdOrReference(
    deployments,
    overlayModelId,
  );
  if (overlayDeployment) {
    return overlayDeployment.id;
  }
  if (
    defaultAgent != null &&
    !isDefaultAgentSentinel(defaultAgent) &&
    isDeploymentSelectable(deployments, defaultAgent)
  ) {
    return defaultAgent;
  }
  if (
    defaultAgent === DefaultAgentMode.DefaultAgent &&
    isDeploymentSelectable(deployments, configuredDefaultId)
  ) {
    return configuredDefaultId;
  }
  if (
    defaultAgent === DefaultAgentMode.LastUsedAgent &&
    isDeploymentSelectable(deployments, userConfigId)
  ) {
    return userConfigId;
  }
  if (isDeploymentSelectable(deployments, pinnedDefaultId)) {
    return pinnedDefaultId;
  }
  if (isDeploymentSelectable(deployments, userConfigId)) {
    return userConfigId;
  }
  return (deployments.find((d) => !d.isHidden) ?? deployments[0])?.id ?? null;
};

export const DeploymentsProvider = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation();
  const { language } = useLanguage();
  const { showErrorNotification } = useNotification();
  const { selectedDeploymentId: userConfigSelectedId, setSelectedDeployment } =
    useUserConfig();
  const { config: appConfig } = useAppConfig();
  const { user } = useUser();
  const userSub = user?.sub;

  const [rawDeployments, setRawDeployments] = useState<DeploymentItemDto[]>([]);
  const [schemas, setSchemas] = useState<ApplicationSchemaSummaryDto[]>([]);
  const [toolsets, setToolsets] = useState<DialToolsetDto[]>([]);
  const [selectedItemId, setSelectedItemIdState] = useState<string | null>(
    null,
  );
  /*
   * Stored together with the deployment id it was fetched for, so the exposed
   * value can be nulled during render (not in an effect) whenever the
   * selection changes — children then never see a schema that belongs to
   * another deployment in the same commit.
   */
  const [selectedDeploymentConfiguration, setSelectedDeploymentConfiguration] =
    useState<{
      deploymentId: string;
      schema: DeploymentConfigurationSchema;
    } | null>(null);
  const [
    settledDeploymentConfigurationId,
    setSettledDeploymentConfigurationId,
  ] = useState<string | null>(null);
  const [selectedDeploymentDetails, setSelectedDeploymentDetails] =
    useState<DeploymentDetailsDto | null>(null);
  const [isDeploymentDetailsLoading, setIsDeploymentDetailsLoading] =
    useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  /*
   * The initial fetch (below) and an explicit `refetchDeployments`/
   * `refetchToolsets` call (e.g. right after accepting a share invitation)
   * can be in flight at the same time. Without sequencing, whichever
   * response happens to land last wins — including the stale initial one —
   * so a share-invitation refetch can be silently clobbered by the slower
   * pre-share snapshot. These ids let each setter ignore a response that is
   * no longer the most recently issued request for that resource.
   */
  const deploymentsRequestIdRef = useRef(0);
  const toolsetsRequestIdRef = useRef(0);

  /*
   * loadDeployments only needs userConfigSelectedId/defaultDeploymentId to
   * resolve the *initial* selection on first load. Reading them through refs
   * (instead of as useCallback/useEffect dependencies) keeps loadDeployments
   * stable so picking a new deployment — which optimistically updates
   * userConfigSelectedId via setSelectedDeployment — doesn't re-trigger a
   * full deployments/schemas/toolsets refetch. Without this, isLoading flips
   * true for the whole refetch and the model icon is stuck on a loading
   * skeleton until it resolves.
   */
  const userConfigSelectedIdRef = useRef(userConfigSelectedId);
  const defaultDeploymentIdRef = useRef(appConfig.defaultDeploymentId);
  /*
   * Sorting only needs the active locale at sort time, not as a trigger to
   * re-fetch — read through a ref for the same reason as the refs above.
   */
  const languageRef = useRef(language);
  const isDefaultDeploymentPinned = useFeatureFlag('defaultDeploymentPinned');
  const isDefaultDeploymentPinnedRef = useRef(isDefaultDeploymentPinned);
  const selectionExplicitlySetRef = useRef(false);
  /*
   * The "Default agent for new chats" preference is read through a ref for the same reason
   * as the refs above, and one more: `restoreDefaultSelection` must keep a
   * stable identity (see the comment on `itemsRef` below). Adding the
   * preference to that callback's dependency array would re-fire
   * ConversationRoute's mount effect every time the user changes it.
   *
   * It is the *stored* value that resolution needs, not the display value the
   * Preferences control shows — see `resolveInitialSelection`.
   */
  const { storedPreference: defaultAgent } = useDefaultAgentPreference();
  const defaultAgentRef = useRef(defaultAgent);

  useEffect(() => {
    defaultAgentRef.current = defaultAgent;
  }, [defaultAgent]);

  /*
   * Read through a ref for the same reason as `defaultAgentRef`: a host
   * resending `SET_OVERLAY_OPTIONS` must not re-create
   * `restoreDefaultSelection`. `null` outside overlay mode.
   */
  const overlayModelId = useOptionalOverlay()?.modelId ?? null;
  const overlayModelIdRef = useRef(overlayModelId);

  useEffect(() => {
    overlayModelIdRef.current = overlayModelId;
  }, [overlayModelId]);

  useEffect(() => {
    languageRef.current = language;
    setRawDeployments((prev) =>
      sortDeployments(
        prev,
        language,
        isDefaultDeploymentPinnedRef.current
          ? defaultDeploymentIdRef.current
          : null,
      ),
    );
    setToolsets((prev) => sortToolsets(prev, language));
  }, [language]);

  useEffect(() => {
    userConfigSelectedIdRef.current = userConfigSelectedId;
  }, [userConfigSelectedId]);

  useEffect(() => {
    isDefaultDeploymentPinnedRef.current = isDefaultDeploymentPinned;
    defaultDeploymentIdRef.current = appConfig.defaultDeploymentId;
    setRawDeployments((prev) =>
      sortDeployments(
        prev,
        languageRef.current,
        isDefaultDeploymentPinned ? appConfig.defaultDeploymentId : null,
      ),
    );
  }, [appConfig.defaultDeploymentId, isDefaultDeploymentPinned]);

  const loadDeployments = useCallback(
    async (signal: { isCancelled: boolean }) => {
      setIsLoading(true);
      setError(null);
      setRawDeployments([]);
      setSchemas([]);
      setToolsets([]);
      const deploymentsRequestId = ++deploymentsRequestIdRef.current;
      const toolsetsRequestId = ++toolsetsRequestIdRef.current;

      const [deploymentsResult, schemasResult, toolsetsResult] =
        await Promise.allSettled([
          getDeployments([
            ListDeploymentsInterfaceTypeEnum.Chat,
            ListDeploymentsInterfaceTypeEnum.Mcp,
            ListDeploymentsInterfaceTypeEnum.CustomUi,
          ]),
          getApplicationSchemas(),
          listToolsets(),
        ]);

      if (signal.isCancelled) return;

      if (schemasResult.status === 'rejected') {
        console.warn(
          '[DeploymentsContext] Failed to load application schemas; schema icon fallback unavailable.',
          schemasResult.reason,
        );
      } else {
        setSchemas(schemasResult.value.schemas ?? []);
      }

      if (
        toolsetsResult.status !== 'rejected' &&
        toolsetsRequestIdRef.current === toolsetsRequestId
      ) {
        setToolsets(
          sortToolsets(toolsetsResult.value.data ?? [], languageRef.current),
        );
      }

      if (deploymentsResult.status === 'rejected') {
        const err = deploymentsResult.reason;
        setError(err instanceof Error ? err : new Error(String(err)));
        setIsLoading(false);
        return;
      }

      if (deploymentsRequestIdRef.current === deploymentsRequestId) {
        const effectivePinnedId = isDefaultDeploymentPinnedRef.current
          ? defaultDeploymentIdRef.current
          : null;
        const deployments = sortDeployments(
          deploymentsResult.value.deployments ?? [],
          languageRef.current,
          effectivePinnedId,
        );
        setRawDeployments(deployments);
        setSelectedItemIdState((prev) =>
          resolveInitialSelection(
            deployments,
            prev,
            userConfigSelectedIdRef.current,
            effectivePinnedId,
            defaultAgentRef.current,
            defaultDeploymentIdRef.current,
            overlayModelIdRef.current,
          ),
        );
      }
      setIsLoading(false);
    },
    [],
  );

  /*
   * userSub is included so that if the authenticated identity changes while
   * this provider stays mounted, the deployments/toolsets snapshot (and its
   * isMy ownership flags computed for the previous identity) is refetched
   * instead of being served indefinitely.
   */
  useEffect(() => {
    const signal = { isCancelled: false };
    loadDeployments(signal);
    return () => {
      signal.isCancelled = true;
    };
  }, [loadDeployments, userSub]);

  /*
   * Re-resolves an automatically chosen selection when user/app config becomes
   * available after the catalog. Explicit user and conversation selections are
   * preserved, while a provisional fallback can still be replaced by the
   * configured priority.
   *
   * Unlike `restoreDefaultSelection`, this is a dependency-driven effect rather
   * than a stable callback, so it reads live values and lists them as deps —
   * including the "Default agent for new chats" preference, so changing it while no explicit
   * selection has been made re-resolves immediately.
   */
  useEffect(() => {
    if (selectionExplicitlySetRef.current || rawDeployments.length === 0)
      return;
    const resolved = resolveInitialSelection(
      rawDeployments,
      null,
      userConfigSelectedId,
      isDefaultDeploymentPinned ? appConfig.defaultDeploymentId : null,
      defaultAgent,
      appConfig.defaultDeploymentId,
      overlayModelId,
    );
    if (resolved != null) setSelectedItemIdState(resolved);
  }, [
    userConfigSelectedId,
    appConfig.defaultDeploymentId,
    isDefaultDeploymentPinned,
    defaultAgent,
    overlayModelId,
    rawDeployments,
  ]);

  const refetchToolsets = useCallback(async () => {
    const requestId = ++toolsetsRequestIdRef.current;
    try {
      const { data } = await listToolsets();
      if (toolsetsRequestIdRef.current !== requestId) return;
      setToolsets(sortToolsets(data ?? [], languageRef.current));
    } catch (error) {
      if (toolsetsRequestIdRef.current !== requestId) return;
      const { traceId } = await getApiErrorDetails(error);
      showErrorNotification({
        message: t(DeploymentSelectorI18nKeys.RefetchToolsetsFailed),
        requestId: traceId,
      });
    }
  }, [showErrorNotification, t]);

  const refetchDeployments = useCallback(
    async (refresh = true) => {
      const requestId = ++deploymentsRequestIdRef.current;
      try {
        const { deployments } = await getDeployments(
          [
            ListDeploymentsInterfaceTypeEnum.Chat,
            ListDeploymentsInterfaceTypeEnum.Mcp,
            ListDeploymentsInterfaceTypeEnum.CustomUi,
          ],
          refresh,
        );
        if (deploymentsRequestIdRef.current !== requestId) return;
        setRawDeployments(
          sortDeployments(
            deployments ?? [],
            languageRef.current,
            isDefaultDeploymentPinnedRef.current
              ? defaultDeploymentIdRef.current
              : null,
          ),
        );
      } catch (error) {
        if (deploymentsRequestIdRef.current !== requestId) return;
        const { traceId } = await getApiErrorDetails(error);
        showErrorNotification({
          message: t(DeploymentSelectorI18nKeys.RefetchDeploymentsFailed),
          requestId: traceId,
        });
      }
    },
    [showErrorNotification, t],
  );

  const mergeSharedItem = useCallback(
    (item: DeploymentItemDto | DialToolsetDto) => {
      if (isDialToolsetDto(item)) {
        setToolsets((prev) =>
          sortToolsets(
            [...prev.filter((t) => t.id !== item.id), item],
            languageRef.current,
          ),
        );
        return;
      }
      setRawDeployments((prev) =>
        sortDeployments(
          [...prev.filter((d) => d.id !== item.id), item],
          languageRef.current,
          isDefaultDeploymentPinnedRef.current
            ? defaultDeploymentIdRef.current
            : null,
        ),
      );
    },
    [],
  );

  const items = useMemo<DeploymentItemDto[]>(() => {
    if (schemas.length === 0) return rawDeployments;
    const schemaById = new Map(schemas.map((s) => [s.id, s]));
    return rawDeployments.map((item) => {
      if (
        item.type === 'application' &&
        !item.iconUrl &&
        item.applicationTypeSchemaId
      ) {
        const match = schemaById.get(item.applicationTypeSchemaId);
        if (match?.iconUrl) {
          return { ...item, iconUrl: match.iconUrl };
        }
      }
      return item;
    });
  }, [rawDeployments, schemas]);

  /*
   * `restoreDefaultSelection` is a one-shot action fired when the new-chat
   * route mounts, not a reaction to the catalog changing. Reading `items`
   * through a ref keeps that callback's identity stable, so a deployments
   * refetch — which rebuilds `items` — cannot re-fire the caller's effect and
   * silently discard the selection the user just made.
   */
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const resolvedSelectedDeploymentId = useMemo(
    () =>
      selectedItemId == null
        ? null
        : (findDeploymentByIdOrReference(items, selectedItemId)?.id ??
          selectedItemId),
    [items, selectedItemId],
  );

  useEffect(() => {
    if (!resolvedSelectedDeploymentId) {
      setSelectedDeploymentConfiguration(null);
      setSettledDeploymentConfigurationId(null);
      setSelectedDeploymentDetails(null);
      setIsDeploymentDetailsLoading(false);
      return;
    }

    const signal = { isCancelled: false };
    setIsDeploymentDetailsLoading(true);

    const loadConfiguration = async () => {
      try {
        const schema = await getDeploymentConfiguration(
          resolvedSelectedDeploymentId,
        );
        if (signal.isCancelled) return;
        setSelectedDeploymentConfiguration({
          deploymentId: resolvedSelectedDeploymentId,
          schema,
        });
      } catch {
        if (signal.isCancelled) return;
        setSelectedDeploymentConfiguration(null);
      } finally {
        if (!signal.isCancelled) {
          setSettledDeploymentConfigurationId(resolvedSelectedDeploymentId);
        }
      }
    };

    const loadDetails = async () => {
      try {
        const details = await getDeploymentDetails(
          resolvedSelectedDeploymentId,
        );
        if (signal.isCancelled) return;
        setSelectedDeploymentDetails(details);
      } catch {
        if (signal.isCancelled) return;
        setSelectedDeploymentDetails(null);
      }
    };

    const loadConfigurationAndDetails = async () => {
      await Promise.allSettled([loadConfiguration(), loadDetails()]);
      if (!signal.isCancelled) setIsDeploymentDetailsLoading(false);
    };

    loadConfigurationAndDetails();

    return () => {
      signal.isCancelled = true;
    };
  }, [resolvedSelectedDeploymentId]);

  const setSelectedItemId = useCallback(
    (id: string | null) => {
      selectionExplicitlySetRef.current = true;
      setSelectedItemIdState(id);
      void setSelectedDeployment(id).catch((err) => {
        console.warn(
          '[DeploymentsContext] Failed to persist selected deployment',
          err,
        );
      });
    },
    [setSelectedDeployment],
  );

  const restoreSelectedItemId = useCallback((id: string): string => {
    selectionExplicitlySetRef.current = true;
    /*
     * A stored conversation/message may address a deployment by `reference`
     * (a scheduler run stores an application's UUID reference). The selection
     * is what the next completion sends as `model`, and the backend resolves
     * deployment details by `id` only, so normalise to the catalog `id`.
     */
    const normalisedId =
      findDeploymentByIdOrReference(itemsRef.current, id)?.id ?? id;
    setSelectedItemIdState(normalisedId);
    return normalisedId;
  }, []);

  const restoreDefaultSelection = useCallback(() => {
    selectionExplicitlySetRef.current = false;
    const effectiveDefaultDeploymentId = isDefaultDeploymentPinnedRef.current
      ? defaultDeploymentIdRef.current
      : null;
    const resolved = resolveInitialSelection(
      itemsRef.current,
      null,
      userConfigSelectedIdRef.current,
      effectiveDefaultDeploymentId,
      defaultAgentRef.current,
      defaultDeploymentIdRef.current,
      overlayModelIdRef.current,
    );
    if (resolved != null) setSelectedItemIdState(resolved);
  }, []);

  /*
   * Expose the schema only when it was fetched for the currently resolved
   * deployment; on a selection change the previous schema is hidden during
   * render (not in an effect), so no commit ever pairs a new selectedItemId
   * with the old schema.
   */
  const exposedDeploymentConfiguration = useMemo(
    () =>
      selectedDeploymentConfiguration?.deploymentId ===
      resolvedSelectedDeploymentId
        ? selectedDeploymentConfiguration.schema
        : null,
    [selectedDeploymentConfiguration, resolvedSelectedDeploymentId],
  );
  const isSelectedDeploymentConfigurationSettled =
    resolvedSelectedDeploymentId == null ||
    settledDeploymentConfigurationId === resolvedSelectedDeploymentId;

  const contextValue = useMemo(
    () => ({
      items,
      selectedItemId,
      setSelectedItemId,
      restoreSelectedItemId,
      restoreDefaultSelection,
      selectedDeploymentConfiguration: exposedDeploymentConfiguration,
      isSelectedDeploymentConfigurationSettled,
      selectedDeploymentDetails,
      isDeploymentDetailsLoading,
      isLoading,
      error,
      schemas,
      toolsets,
      refetchToolsets,
      refetchDeployments,
      mergeSharedItem,
    }),
    [
      items,
      selectedItemId,
      setSelectedItemId,
      restoreSelectedItemId,
      restoreDefaultSelection,
      exposedDeploymentConfiguration,
      isSelectedDeploymentConfigurationSettled,
      selectedDeploymentDetails,
      isDeploymentDetailsLoading,
      isLoading,
      error,
      schemas,
      toolsets,
      refetchToolsets,
      refetchDeployments,
      mergeSharedItem,
    ],
  );

  return (
    <DeploymentsContext.Provider value={contextValue}>
      {children}
    </DeploymentsContext.Provider>
  );
};

export const useDeployments = (): DeploymentsContextType => {
  const context = useContext(DeploymentsContext);
  if (!context) {
    throw new Error('useDeployments must be used within a DeploymentsProvider');
  }
  return context;
};
