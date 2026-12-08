import {
  type DialToolsetDto,
  type GetExternalServiceResponseDto,
  ReportClientChannelDtoResultEnum,
} from '@epam/ai-dial-chat-api-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalServiceAuthType,
  type ExternalServiceCredentialsLevel,
  type ExternalServiceLoginOutcome,
  ExternalServiceLoginOutcomeType,
  type ExternalServiceLoginParams,
} from '../../external-services/useExternalServiceLogin';
import type {
  CreateToolsetOAuthBatchSessionOptions,
  ToolsetOAuthBatchSession,
} from '../../oauth/handshake';
import type {
  ToolsetOAuthBatchLateSuccess,
  ToolsetOAuthSettings,
} from '../../oauth/models';
import {
  ToolsetAuthTypes,
  type ToolsetCredentialsLevel,
} from '../../oauth/types';
import {
  type ToolsetLoginOutcome,
  ToolsetLoginOutcomeType,
  type ToolsetLoginParams,
} from '../../oauth/useToolsetLogin/useToolsetLogin';
import {
  type PendingExternalServiceSigninEvent,
  type PendingSigninEvent,
  PendingSigninEventKind,
  type PendingToolsetSigninEvent,
} from '../../shared/client-channel';
import { buildExternalServiceScopeId } from '../../shared/external-services';
import type {
  SigninInterruptAnnouncement,
  SigninInterruptFocusRequest,
  SigninInterruptResolvedRow,
  SigninInterruptRow,
  SigninInterruptRunState,
  SigninRowInfo,
} from '../models';
import {
  getSigninEventResourceKey,
  resolveExternalServiceSigninRowInfo,
  resolveToolsetSigninRowInfo,
} from '../signin-row-info';
import {
  SigninInterruptAnnouncementKind,
  SigninInterruptRowError,
  SigninInterruptRowStatus,
  SigninInterruptRunPhase,
} from '../types';

/** Host data and operations `useSigninInterrupt` resolves pending sign-in events with. */
export interface UseSigninInterruptOptions {
  /** Pending client-channel sign-in events, in display order. */
  pendingEvents: PendingSigninEvent[];
  /** Toolsets the host already has loaded; a listed toolset is not fetched again. */
  toolsets: DialToolsetDto[];
  /** Locale toolset display names are resolved for. */
  activeLocale: string;
  /** Locale used when a display name has no entry for `activeLocale`. */
  primaryLocale: string;
  /** Fetches a toolset that `toolsets` does not list; a rejection keeps the fallback name. */
  getToolset: (toolsetId: string) => Promise<DialToolsetDto>;
  /** Fetches an application's external service; a rejection keeps the fallback name. */
  getExternalService: (
    appId: string,
    serviceName: string,
  ) => Promise<GetExternalServiceResponseDto>;
  /** Logs in to a toolset, e.g. `useToolsetLogin().login`. */
  loginToolset: (params: ToolsetLoginParams) => Promise<ToolsetLoginOutcome>;
  /** Logs in to an external service, e.g. `useExternalServiceLogin().login`. */
  loginExternalService: (
    params: ExternalServiceLoginParams,
  ) => Promise<ExternalServiceLoginOutcome>;
  /** Refreshes the host's toolset list after a successful toolset login, before success is reported. */
  refetchToolsets: () => Promise<unknown>;
  /**
   * Reports an event's resolution on the client channel; a rejection leaves the event pending.
   * Receives the channel the event was raised on as `channelId` whenever `channelId` is given.
   */
  reportEvent: (
    eventId: string,
    result: ReportClientChannelDtoResultEnum,
    channelId?: string | null,
  ) => Promise<unknown>;
  /** Current client-channel id; reports of a login are bound to the channel current when it started. */
  channelId?: string | null;
  /** Whether Log in all is offered. Defaults to `false`. */
  isBulkLoginEnabled?: boolean;
  /** Creates a bulk sign-in run for OAuth steps, e.g. `useToolsetLogin().createBatchSession`; required for Log in all with OAuth toolsets. */
  createBatchSession?: (
    options: Omit<CreateToolsetOAuthBatchSessionOptions, 'callbackPath'>,
  ) => ToolsetOAuthBatchSession;
}

/** Rows, announcement and actions of a sign-in interrupt dialog. */
export interface UseSigninInterruptResult {
  /** One row per pending event, in `pendingEvents` order. */
  rows: SigninInterruptRow[];
  /** Latest resolution to announce, or `undefined` before the first one. */
  announcement?: SigninInterruptAnnouncement;
  /** Requests resolved since the dialog opened, in resolution order; cleared once nothing is pending. */
  resolvedRows: SigninInterruptResolvedRow[];
  /** Whether logins grant offline-use consent. Defaults to `true`. */
  offlineUsageConsent: boolean;
  /** Sets `offlineUsageConsent`. */
  setOfflineUsageConsent: (value: boolean) => void;
  /** Whether any row uses an API key or OAuth, so the offline-use consent control applies. */
  isOfflineUsageConsentShown: boolean;
  /** Stores a row's typed API key and clears its error. */
  changeApiKey: (eventId: string, value: string) => void;
  /** Starts a login for a row; synchronous up to the login call so an OAuth popup stays inside the click. */
  login: (eventId: string) => void;
  /** Reports a row as `denied`, first stopping its own waiting OAuth login. */
  decline: (eventId: string) => Promise<void>;
  /** Stops a Log in all run, then declines every pending event. */
  declineAll: () => void;
  /** Resends only the outstanding success report of a row whose login succeeded. */
  retryReport: (eventId: string) => Promise<void>;
  /** Whether Log in all can start now. */
  canLogInAll: boolean;
  /** Progress of the active Log in all run, or `undefined` without one. */
  run?: SigninInterruptRunState;
  /** Starts Log in all; synchronous up to opening the run's window, so call it inside the click. */
  logInAll: () => void;
  /** Resumes a paused run; opens a replacement window inside the click when the run needs one. */
  continueRun: () => void;
  /** Stops the run without declining any pending event. */
  stopRun: () => void;
  /** Latest request to focus a row's API key field. */
  apiKeyFocusRequest?: SigninInterruptFocusRequest;
}

interface RowState {
  status: SigninInterruptRowStatus;
  error?: SigninInterruptRowError;
  apiKey: string;
  /** Channel the row's confirmed login must be reported on, once its report failed. */
  confirmedChannelId?: string | null;
  isLoginConfirmed?: boolean;
  /** Whether the in-flight action is a login, not a decline or a report retry. */
  isLoggingIn?: boolean;
  /** Whether the row's own OAuth login is waiting, so a decline stops it. */
  canStopLogin?: boolean;
}

const DEFAULT_ROW_STATE: RowState = {
  status: SigninInterruptRowStatus.Idle,
  apiKey: '',
};

/** One toolset and credentials level a run signs in to. */
interface BulkTarget {
  key: string;
  toolsetId: string;
  credentialsLevel: ToolsetCredentialsLevel;
  authenticationType: ToolsetAuthTypes;
  displayName: string;
  oauthSettings?: ToolsetOAuthSettings;
  apiKey: string;
}

interface BulkRun {
  token: symbol;
  channelId: string | null | undefined;
  targets: BulkTarget[];
  index: number;
  consent: boolean;
  session?: ToolsetOAuthBatchSession;
  /* A run logs each target's stale level out at most once. */
  staleApplied: Set<string>;
  confirmed: Set<string>;
  processingIds: Set<string>;
  lateReports: Set<Promise<void>>;
  isLooping: boolean;
  isPaused: boolean;
}

enum StepResultType {
  Confirmed = 'confirmed',
  Failed = 'failed',
  WindowLost = 'window-lost',
  Stopped = 'stopped',
}

interface StepResult {
  type: StepResultType;
  error?: SigninInterruptRowError;
}

const BULK_AUTH_TYPES = new Set<string>([
  ToolsetAuthTypes.ApiKey,
  ToolsetAuthTypes.OAuth,
]);

const resolveFallbackInfo = (
  event: PendingSigninEvent,
  primaryLocale: string,
): SigninRowInfo =>
  event.kind === PendingSigninEventKind.Toolset
    ? resolveToolsetSigninRowInfo(
        event.toolsetId,
        undefined,
        primaryLocale,
        primaryLocale,
      )
    : resolveExternalServiceSigninRowInfo(event.serviceName, undefined);

const getTargetKey = (event: PendingSigninEvent, info: SigninRowInfo): string =>
  `${getSigninEventResourceKey(event)}::${info.credentialsLevel}`;

/** Resolves pending sign-in events into dialog rows and runs their login, decline and result reporting. */
export const useSigninInterrupt = ({
  pendingEvents,
  toolsets,
  activeLocale,
  primaryLocale,
  getToolset,
  getExternalService,
  loginToolset,
  loginExternalService,
  refetchToolsets,
  reportEvent,
  channelId,
  isBulkLoginEnabled = false,
  createBatchSession,
}: UseSigninInterruptOptions): UseSigninInterruptResult => {
  const [rowStates, setRowStates] = useState<Record<string, RowState>>({});
  const [resolvedToolsets, setResolvedToolsets] = useState<
    Record<string, DialToolsetDto>
  >({});
  const [resolvedExternalServices, setResolvedExternalServices] = useState<
    Record<string, GetExternalServiceResponseDto>
  >({});
  const [announcement, setAnnouncement] =
    useState<SigninInterruptAnnouncement>();
  const [resolvedRows, setResolvedRows] = useState<
    SigninInterruptResolvedRow[]
  >([]);
  const resolvedCountRef = useRef(0);
  /*
   * Standing permission for the application to use these credentials while the
   * user is away; Core gates every on-behalf-of mint on it. Offered checked
   * because the interrupt only appears when an application has said it needs to
   * act for the user — but shown and declinable, never attached silently to the
   * "Log in" click.
   */
  const [offlineUsageConsent, setOfflineUsageConsent] = useState(true);
  const [run, setRun] = useState<SigninInterruptRunState>();
  const [apiKeyFocusRequest, setApiKeyFocusRequest] =
    useState<SigninInterruptFocusRequest>();
  const fetchingToolsetsRef = useRef(new Set<string>());
  const fetchingExternalServicesRef = useRef(new Set<string>());
  const autoResolvedRef = useRef(new Set<string>());
  const runRef = useRef<BulkRun | null>(null);
  /* One controller per row's own in-flight OAuth login, so a decline can stop it. */
  const loginAbortsRef = useRef(new Map<string, AbortController>());

  /*
   * A run outlives the render that started it, so it reads the latest props
   * and operations through this ref instead of a captured closure.
   */
  const latestRef = useRef({
    pendingEvents,
    channelId,
    isBulkLoginEnabled,
    loginToolset,
    refetchToolsets,
    reportEvent,
  });
  latestRef.current = {
    pendingEvents,
    channelId,
    isBulkLoginEnabled,
    loginToolset,
    refetchToolsets,
    reportEvent,
  };

  const getRowState = useCallback(
    (eventId: string): RowState => rowStates[eventId] ?? DEFAULT_ROW_STATE,
    [rowStates],
  );

  /*
   * Core's RPC `id` can reappear in a later, unrelated completion, so a row's
   * local state must not survive past the event it belonged to — otherwise a
   * fresh occurrence of the same id would render with a stale leftover
   * status (e.g. permanently stuck "processing" from a prior resolved
   * decline/login) instead of starting clean.
   */
  useEffect(() => {
    const activeIds = new Set(pendingEvents.map((event) => event.id));
    setRowStates((prev) => {
      let changed = false;
      const next: Record<string, RowState> = {};
      for (const [eventId, state] of Object.entries(prev)) {
        if (activeIds.has(eventId)) {
          next[eventId] = state;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    for (const id of Array.from(autoResolvedRef.current)) {
      if (!activeIds.has(id)) autoResolvedRef.current.delete(id);
    }
  }, [pendingEvents]);

  const setRowState = useCallback(
    (eventId: string, patch: Partial<RowState>) => {
      setRowStates((prev) => ({
        ...prev,
        [eventId]: { ...(prev[eventId] ?? DEFAULT_ROW_STATE), ...patch },
      }));
    },
    [],
  );

  const setRowsState = useCallback(
    (eventIds: string[], patch: Partial<RowState>) => {
      if (eventIds.length === 0) return;
      setRowStates((prev) => {
        const next = { ...prev };
        for (const eventId of eventIds) {
          next[eventId] = { ...(prev[eventId] ?? DEFAULT_ROW_STATE), ...patch };
        }
        return next;
      });
    },
    [],
  );

  /* Best-effort fetch of metadata not yet present in the cached toolset list or resolved external-service map — the fallback name renders until this resolves. */
  useEffect(() => {
    const fetchToolset = async (toolsetId: string): Promise<void> => {
      try {
        const dto = await getToolset(toolsetId);
        setResolvedToolsets((prev) => ({ ...prev, [toolsetId]: dto }));
      } catch {
        // Best-effort — the fallback name renders until a later retry succeeds.
      } finally {
        fetchingToolsetsRef.current.delete(toolsetId);
      }
    };

    const fetchExternalService = async (
      appId: string,
      serviceName: string,
      key: string,
    ): Promise<void> => {
      try {
        const service = await getExternalService(appId, serviceName);
        setResolvedExternalServices((prev) => ({ ...prev, [key]: service }));
      } catch {
        // Best-effort — the fallback name renders until a later retry succeeds.
      } finally {
        fetchingExternalServicesRef.current.delete(key);
      }
    };

    for (const event of pendingEvents) {
      if (event.kind === PendingSigninEventKind.Toolset) {
        const known =
          toolsets.find((toolsetItem) => toolsetItem.id === event.toolsetId) ??
          resolvedToolsets[event.toolsetId];
        if (known || fetchingToolsetsRef.current.has(event.toolsetId)) continue;

        fetchingToolsetsRef.current.add(event.toolsetId);
        void fetchToolset(event.toolsetId);
      } else {
        const { appId, serviceName } = event;
        const key = buildExternalServiceScopeId(appId, serviceName);
        if (
          resolvedExternalServices[key] ||
          fetchingExternalServicesRef.current.has(key)
        ) {
          continue;
        }

        fetchingExternalServicesRef.current.add(key);
        void fetchExternalService(appId, serviceName, key);
      }
    }
  }, [
    pendingEvents,
    toolsets,
    resolvedToolsets,
    resolvedExternalServices,
    getToolset,
    getExternalService,
  ]);

  const infoByResourceKey = useMemo(() => {
    const map = new Map<string, SigninRowInfo>();
    for (const event of pendingEvents) {
      const key = getSigninEventResourceKey(event);
      if (map.has(key)) continue;
      if (event.kind === PendingSigninEventKind.Toolset) {
        const toolset =
          toolsets.find((toolsetItem) => toolsetItem.id === event.toolsetId) ??
          resolvedToolsets[event.toolsetId];
        map.set(
          key,
          resolveToolsetSigninRowInfo(
            event.toolsetId,
            toolset,
            activeLocale,
            primaryLocale,
          ),
        );
      } else {
        map.set(
          key,
          resolveExternalServiceSigninRowInfo(
            event.serviceName,
            resolvedExternalServices[key],
          ),
        );
      }
    }
    return map;
  }, [
    pendingEvents,
    toolsets,
    resolvedToolsets,
    resolvedExternalServices,
    activeLocale,
    primaryLocale,
  ]);

  const getInfo = useCallback(
    (event: PendingSigninEvent): SigninRowInfo =>
      infoByResourceKey.get(getSigninEventResourceKey(event)) ??
      resolveFallbackInfo(event, primaryLocale),
    [infoByResourceKey, primaryLocale],
  );
  const getInfoRef = useRef(getInfo);
  getInfoRef.current = getInfo;

  /*
   * Announces a resolution once and lists one resolved row per event it
   * resolved, so a login that also resolves its siblings keeps the dialog's
   * pending-plus-resolved total unchanged.
   */
  const announce = useCallback(
    (next: SigninInterruptAnnouncement, resolvedEventCount = 1) => {
      setAnnouncement(next);
      const added: SigninInterruptResolvedRow[] = [];
      for (let index = 0; index < resolvedEventCount; index += 1) {
        resolvedCountRef.current += 1;
        added.push({ id: String(resolvedCountRef.current), ...next });
      }
      setResolvedRows((previous) => [...previous, ...added]);
    },
    [],
  );

  /* The resolved list covers one dialog session: it clears once nothing is pending. */
  const hasPendingEvents = pendingEvents.length > 0;
  useEffect(() => {
    if (!hasPendingEvents && resolvedRows.length > 0) setResolvedRows([]);
  }, [hasPendingEvents, resolvedRows.length]);

  /* Reports one event, bound to `boundChannelId` when the host tracks channels. */
  const report = useCallback(
    (
      eventId: string,
      result: ReportClientChannelDtoResultEnum,
      boundChannelId: string | null | undefined,
    ): Promise<unknown> =>
      boundChannelId === undefined
        ? latestRef.current.reportEvent(eventId, result)
        : latestRef.current.reportEvent(eventId, result, boundChannelId),
    [],
  );

  const reportSuccessOnce = useCallback(
    async (eventId: string, displayName: string) => {
      await report(
        eventId,
        ReportClientChannelDtoResultEnum.Success,
        latestRef.current.channelId,
      );
      announce({
        kind: SigninInterruptAnnouncementKind.LoginSucceeded,
        name: displayName,
      });
    },
    [report, announce],
  );

  /*
   * Awaits one success report per event of a confirmed login. A failed report
   * leaves its row with a report retry that never signs in again.
   */
  const reportConfirmedLogin = useCallback(
    async (
      eventIds: string[],
      boundChannelId: string | null | undefined,
      displayName: string,
    ): Promise<void> => {
      const outcomes = await Promise.allSettled(
        eventIds.map((eventId) =>
          report(
            eventId,
            ReportClientChannelDtoResultEnum.Success,
            boundChannelId,
          ),
        ),
      );
      const failedIds = eventIds.filter(
        (_eventId, index) => outcomes[index].status === 'rejected',
      );
      setRowsState(failedIds, {
        status: SigninInterruptRowStatus.Idle,
        error: SigninInterruptRowError.ReportFailed,
        isLoginConfirmed: true,
        confirmedChannelId: boundChannelId,
      });
      if (failedIds.length < eventIds.length) {
        announce(
          {
            kind: SigninInterruptAnnouncementKind.LoginSucceeded,
            name: displayName,
          },
          eventIds.length - failedIds.length,
        );
      }
    },
    [report, setRowsState, announce],
  );

  /* A resolved-to-NONE external service needs no credentials — auto-resolve it once, rather than showing a dead-end row. */
  useEffect(() => {
    for (const event of pendingEvents) {
      if (event.kind !== PendingSigninEventKind.ExternalService) continue;
      const info = infoByResourceKey.get(getSigninEventResourceKey(event));
      if (info?.authenticationType !== ExternalServiceAuthType.None) continue;
      if (autoResolvedRef.current.has(event.id)) continue;

      autoResolvedRef.current.add(event.id);
      void reportSuccessOnce(event.id, info.displayName);
    }
  }, [pendingEvents, infoByResourceKey, reportSuccessOnce]);

  const changeApiKey = useCallback(
    (eventId: string, value: string) => {
      setRowState(eventId, { apiKey: value, error: undefined });
    },
    [setRowState],
  );

  const decline = useCallback(
    async (eventId: string) => {
      /* Stops the row's own waiting login: its window closes and its outcome is dropped. */
      loginAbortsRef.current.get(eventId)?.abort();
      loginAbortsRef.current.delete(eventId);
      setRowState(eventId, {
        status: SigninInterruptRowStatus.Processing,
        isLoggingIn: false,
        canStopLogin: false,
        error: undefined,
      });
      try {
        await report(
          eventId,
          ReportClientChannelDtoResultEnum.Denied,
          latestRef.current.channelId,
        );
        const event = pendingEvents.find((item) => item.id === eventId);
        announce({
          kind: SigninInterruptAnnouncementKind.Declined,
          name: event
            ? (infoByResourceKey.get(getSigninEventResourceKey(event))
                ?.displayName ?? '')
            : '',
        });
      } catch {
        setRowState(eventId, {
          status: SigninInterruptRowStatus.Idle,
          error: SigninInterruptRowError.DeclineFailed,
        });
      }
    },
    [report, setRowState, pendingEvents, infoByResourceKey, announce],
  );

  const resolveSiblingIds = useCallback(
    (event: PendingSigninEvent, info: SigninRowInfo): string[] =>
      pendingEvents
        .filter(
          (other) =>
            other.id !== event.id &&
            other.kind === event.kind &&
            getSigninEventResourceKey(other) ===
              getSigninEventResourceKey(event) &&
            infoByResourceKey.get(getSigninEventResourceKey(other))
              ?.credentialsLevel === info.credentialsLevel,
        )
        .map((other) => other.id),
    [pendingEvents, infoByResourceKey],
  );

  const finishLogin = useCallback(
    async (
      event: PendingSigninEvent,
      info: SigninRowInfo,
      boundChannelId: string | null | undefined,
    ) => {
      const siblingIds = resolveSiblingIds(event, info);
      await reportConfirmedLogin(
        [event.id, ...siblingIds],
        boundChannelId,
        info.displayName,
      );
    },
    [resolveSiblingIds, reportConfirmedLogin],
  );

  const failRow = useCallback(
    (eventId: string, error?: SigninInterruptRowError) => {
      setRowState(eventId, { status: SigninInterruptRowStatus.Idle, error });
    },
    [setRowState],
  );

  /*
   * Called once a row's own login resolves. Returns whether a decline stopped
   * it, in which case the decline owns the row and the outcome is dropped.
   */
  const settleOwnLogin = useCallback(
    (eventId: string, signal: AbortSignal): boolean => {
      if (signal.aborted) return true;
      if (loginAbortsRef.current.get(eventId)?.signal === signal) {
        loginAbortsRef.current.delete(eventId);
      }
      setRowState(eventId, { canStopLogin: false });
      return false;
    },
    [setRowState],
  );

  const runToolsetLogin = useCallback(
    async (
      event: PendingToolsetSigninEvent,
      info: SigninRowInfo,
      apiKey: string,
      boundChannelId: string | null | undefined,
      signal: AbortSignal,
    ): Promise<void> => {
      const outcome = await loginToolset({
        toolsetId: event.toolsetId,
        credentialsLevel: info.credentialsLevel as ToolsetCredentialsLevel,
        authenticationType: (info.authenticationType ??
          ToolsetAuthTypes.ApiKey) as ToolsetAuthTypes,
        apiKey,
        oauthSettings: info.oauthSettings,
        forceStale: true,
        offlineUsageConsent,
        signal,
      });
      if (settleOwnLogin(event.id, signal)) return;
      switch (outcome.type) {
        case ToolsetLoginOutcomeType.Success:
          await refetchToolsets();
          await finishLogin(event, info, boundChannelId);
          return;
        case ToolsetLoginOutcomeType.PopupBlocked:
          failRow(event.id, SigninInterruptRowError.PopupBlocked);
          return;
        case ToolsetLoginOutcomeType.Failure:
          failRow(event.id, SigninInterruptRowError.LoginFailed);
          return;
        default:
          failRow(event.id);
      }
    },
    [
      loginToolset,
      offlineUsageConsent,
      settleOwnLogin,
      refetchToolsets,
      finishLogin,
      failRow,
    ],
  );

  const runExternalServiceLogin = useCallback(
    async (
      event: PendingExternalServiceSigninEvent,
      info: SigninRowInfo,
      apiKey: string,
      boundChannelId: string | null | undefined,
      signal: AbortSignal,
    ): Promise<void> => {
      const outcome = await loginExternalService({
        appId: event.appId,
        serviceId: event.serviceName,
        credentialsLevel:
          info.credentialsLevel as ExternalServiceCredentialsLevel,
        authenticationType:
          info.authenticationType ?? ExternalServiceAuthType.ApiKey,
        apiKey,
        oauthSettings: info.oauthSettings,
        forceStale: true,
        offlineUsageConsent,
        signal,
      });
      if (settleOwnLogin(event.id, signal)) return;
      switch (outcome.type) {
        case ExternalServiceLoginOutcomeType.Success:
          await finishLogin(event, info, boundChannelId);
          return;
        case ExternalServiceLoginOutcomeType.AdminConsentRequired:
          failRow(event.id, SigninInterruptRowError.AdminConsentRequired);
          return;
        case ExternalServiceLoginOutcomeType.OfflineUnavailable:
          failRow(event.id, SigninInterruptRowError.OfflineUnavailable);
          return;
        case ExternalServiceLoginOutcomeType.PopupBlocked:
          failRow(event.id, SigninInterruptRowError.PopupBlocked);
          return;
        case ExternalServiceLoginOutcomeType.Failure:
          failRow(event.id, SigninInterruptRowError.LoginFailed);
          return;
        default:
          failRow(event.id);
      }
    },
    [
      loginExternalService,
      offlineUsageConsent,
      settleOwnLogin,
      finishLogin,
      failRow,
    ],
  );

  const login = useCallback(
    (eventId: string) => {
      if (runRef.current) return;
      const event = pendingEvents.find((item) => item.id === eventId);
      if (!event) return;
      const info = getInfo(event);
      const { apiKey } = getRowState(eventId);
      const boundChannelId = latestRef.current.channelId;
      /* Only an OAuth login stops on its signal; an API-key or DIAL-native one runs to its end. */
      const canStopLogin =
        info.authenticationType === ExternalServiceAuthType.OAuth;
      const controller = new AbortController();
      if (canStopLogin) loginAbortsRef.current.set(eventId, controller);
      /*
       * Must stay synchronous up to the login call for the OAuth popup-open
       * to remain inside the click's call stack — no `await` before it.
       */
      setRowState(eventId, {
        status: SigninInterruptRowStatus.Processing,
        isLoggingIn: true,
        canStopLogin,
        error: undefined,
      });
      if (event.kind === PendingSigninEventKind.Toolset) {
        void runToolsetLogin(
          event,
          info,
          apiKey,
          boundChannelId,
          controller.signal,
        );
      } else {
        void runExternalServiceLogin(
          event,
          info,
          apiKey,
          boundChannelId,
          controller.signal,
        );
      }
    },
    [
      pendingEvents,
      getInfo,
      getRowState,
      setRowState,
      runToolsetLogin,
      runExternalServiceLogin,
    ],
  );

  const retryReport = useCallback(
    async (eventId: string) => {
      const state = rowStates[eventId];
      if (!state?.isLoginConfirmed) return;
      const event = pendingEvents.find((item) => item.id === eventId);
      setRowState(eventId, {
        status: SigninInterruptRowStatus.Processing,
        isLoggingIn: false,
        error: undefined,
      });
      try {
        await report(
          eventId,
          ReportClientChannelDtoResultEnum.Success,
          state.confirmedChannelId,
        );
        announce({
          kind: SigninInterruptAnnouncementKind.LoginSucceeded,
          name: event ? getInfo(event).displayName : '',
        });
      } catch {
        setRowState(eventId, {
          status: SigninInterruptRowStatus.Idle,
          error: SigninInterruptRowError.ReportFailed,
        });
      }
    },
    [rowStates, pendingEvents, setRowState, report, getInfo, announce],
  );

  /* ---- Log in all ---- */

  const getLiveEventIds = useCallback(
    (target: BulkTarget): string[] =>
      latestRef.current.pendingEvents
        .filter(
          (event) =>
            event.kind === PendingSigninEventKind.Toolset &&
            getTargetKey(event, getInfoRef.current(event)) === target.key,
        )
        .map((event) => event.id),
    [],
  );

  const publishRun = useCallback(
    (activeRun: BulkRun, phase: SigninInterruptRunPhase) => {
      const target = activeRun.targets[activeRun.index];
      if (!target) return;
      setRun({
        phase,
        name: target.displayName,
        position: activeRun.index + 1,
        total: activeRun.targets.length,
        eventId: getLiveEventIds(target)[0],
      });
    },
    [getLiveEventIds],
  );

  const releaseProcessingRows = useCallback((activeRun: BulkRun) => {
    const ids = Array.from(activeRun.processingIds);
    activeRun.processingIds.clear();
    setRowStates((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of ids) {
        if (next[id]?.status === SigninInterruptRowStatus.Processing) {
          next[id] = { ...next[id], status: SigninInterruptRowStatus.Idle };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const endRun = useCallback(() => {
    const activeRun = runRef.current;
    if (!activeRun) return;
    runRef.current = null;
    activeRun.session?.close();
    releaseProcessingRows(activeRun);
    setRun(undefined);
  }, [releaseProcessingRows]);

  const reportTarget = useCallback(
    async (activeRun: BulkRun, target: BulkTarget) => {
      await latestRef.current.refetchToolsets();
      await reportConfirmedLogin(
        getLiveEventIds(target),
        activeRun.channelId,
        target.displayName,
      );
    },
    [getLiveEventIds, reportConfirmedLogin],
  );

  const runTargetLogin = useCallback(
    async (activeRun: BulkRun, target: BulkTarget): Promise<StepResult> => {
      const isOAuth = target.authenticationType === ToolsetAuthTypes.OAuth;
      if (isOAuth && !activeRun.session) {
        return { type: StepResultType.WindowLost };
      }
      const forceStale = !activeRun.staleApplied.has(target.key);
      activeRun.staleApplied.add(target.key);
      const outcome = await latestRef.current.loginToolset({
        toolsetId: target.toolsetId,
        credentialsLevel: target.credentialsLevel,
        authenticationType: target.authenticationType,
        apiKey: target.apiKey,
        oauthSettings: target.oauthSettings,
        forceStale,
        offlineUsageConsent: activeRun.consent,
        batchSession: isOAuth ? activeRun.session : undefined,
      });
      switch (outcome.type) {
        case ToolsetLoginOutcomeType.Success:
          return { type: StepResultType.Confirmed };
        case ToolsetLoginOutcomeType.Failure:
          return {
            type: StepResultType.Failed,
            error: SigninInterruptRowError.LoginFailed,
          };
        case ToolsetLoginOutcomeType.PopupBlocked:
        case ToolsetLoginOutcomeType.WindowLost:
          return { type: StepResultType.WindowLost };
        default:
          return { type: StepResultType.Stopped };
      }
    },
    [],
  );

  const runLoop = useCallback(
    async (token: symbol): Promise<void> => {
      const activeRun = runRef.current;
      if (!activeRun || activeRun.token !== token || activeRun.isLooping) {
        return;
      }
      const isActive = () => runRef.current?.token === token;
      activeRun.isLooping = true;
      activeRun.isPaused = false;
      try {
        while (isActive()) {
          if (
            !latestRef.current.isBulkLoginEnabled ||
            latestRef.current.channelId !== activeRun.channelId
          ) {
            endRun();
            return;
          }
          /* A late confirmation finishes before the run picks its next target. */
          await Promise.all(activeRun.lateReports);
          if (!isActive()) return;

          let target = activeRun.targets[activeRun.index];
          while (
            target &&
            (activeRun.confirmed.has(target.key) ||
              getLiveEventIds(target).length === 0)
          ) {
            activeRun.index += 1;
            target = activeRun.targets[activeRun.index];
          }
          if (!target) {
            endRun();
            return;
          }

          publishRun(activeRun, SigninInterruptRunPhase.Running);
          activeRun.session?.showProgress({
            name: target.displayName,
            position: activeRun.index + 1,
            total: activeRun.targets.length,
          });
          const stepIds = getLiveEventIds(target);
          for (const id of stepIds) activeRun.processingIds.add(id);
          setRowsState(stepIds, {
            status: SigninInterruptRowStatus.Processing,
            isLoggingIn: true,
            error: undefined,
          });

          const result = await runTargetLogin(activeRun, target);
          if (!isActive()) return;

          switch (result.type) {
            case StepResultType.Confirmed:
              if (!activeRun.confirmed.has(target.key)) {
                activeRun.confirmed.add(target.key);
                await reportTarget(activeRun, target);
              }
              activeRun.processingIds.clear();
              activeRun.index += 1;
              break;
            case StepResultType.Failed:
              releaseProcessingRows(activeRun);
              setRowsState(getLiveEventIds(target), { error: result.error });
              activeRun.index += 1;
              break;
            case StepResultType.WindowLost:
              releaseProcessingRows(activeRun);
              activeRun.isPaused = true;
              publishRun(activeRun, SigninInterruptRunPhase.Paused);
              return;
            default:
              return;
          }
        }
      } finally {
        activeRun.isLooping = false;
      }
    },
    [
      endRun,
      getLiveEventIds,
      publishRun,
      releaseProcessingRows,
      reportTarget,
      runTargetLogin,
      setRowsState,
    ],
  );

  const resumeIfPaused = useCallback(
    (token: symbol) => {
      const activeRun = runRef.current;
      if (!activeRun || activeRun.token !== token || !activeRun.isPaused) {
        return;
      }
      if (activeRun.lateReports.size > 0) return;
      void runLoop(token);
    },
    [runLoop],
  );

  const handleLateSuccess = useCallback(
    (
      token: symbol,
      { toolsetId, credentialsLevel }: ToolsetOAuthBatchLateSuccess,
    ) => {
      const activeRun = runRef.current;
      if (!activeRun || activeRun.token !== token) return;
      const target = activeRun.targets.find(
        (item) =>
          item.toolsetId === toolsetId &&
          item.credentialsLevel === credentialsLevel,
      );
      if (!target || activeRun.confirmed.has(target.key)) return;
      activeRun.confirmed.add(target.key);
      const pending = reportTarget(activeRun, target);
      activeRun.lateReports.add(pending);
      void pending.finally(() => {
        activeRun.lateReports.delete(pending);
        if (activeRun.session?.hasWindow()) resumeIfPaused(token);
      });
    },
    [reportTarget, resumeIfPaused],
  );

  const toolsetTargetEvents = useMemo(
    () =>
      pendingEvents.filter(
        (event): event is PendingToolsetSigninEvent =>
          event.kind === PendingSigninEventKind.Toolset,
      ),
    [pendingEvents],
  );

  const canLogInAll = useMemo(() => {
    if (!isBulkLoginEnabled || run) return false;
    if (
      pendingEvents.some(
        (event) =>
          getRowState(event.id).status === SigninInterruptRowStatus.Processing,
      )
    ) {
      return false;
    }
    const keys = new Set<string>();
    for (const event of toolsetTargetEvents) {
      const info = getInfo(event);
      /* Unresolved metadata leaves the target's authentication unknown. */
      if (info.authenticationType == null) return false;
      if (BULK_AUTH_TYPES.has(info.authenticationType)) {
        keys.add(getTargetKey(event, info));
      }
    }
    return keys.size >= 2;
  }, [
    isBulkLoginEnabled,
    run,
    pendingEvents,
    getRowState,
    toolsetTargetEvents,
    getInfo,
  ]);

  const logInAll = useCallback(() => {
    if (!canLogInAll || runRef.current) return;

    const targetsByKey = new Map<string, BulkTarget>();
    const firstIdByKey = new Map<string, string>();
    for (const event of toolsetTargetEvents) {
      const info = getInfo(event);
      if (!BULK_AUTH_TYPES.has(info.authenticationType ?? '')) continue;
      const key = getTargetKey(event, info);
      const typedKey = getRowState(event.id).apiKey.trim();
      const existing = targetsByKey.get(key);
      if (existing) {
        if (!existing.apiKey && typedKey) existing.apiKey = typedKey;
        continue;
      }
      firstIdByKey.set(key, event.id);
      targetsByKey.set(key, {
        key,
        toolsetId: event.toolsetId,
        credentialsLevel: info.credentialsLevel as ToolsetCredentialsLevel,
        authenticationType:
          info.authenticationType === ExternalServiceAuthType.OAuth
            ? ToolsetAuthTypes.OAuth
            : ToolsetAuthTypes.ApiKey,
        displayName: info.displayName,
        oauthSettings: info.oauthSettings,
        apiKey: typedKey,
      });
    }
    const targets = Array.from(targetsByKey.values());

    const missingKey = targets.find(
      (target) =>
        target.authenticationType === ToolsetAuthTypes.ApiKey && !target.apiKey,
    );
    if (missingKey) {
      const eventId = firstIdByKey.get(missingKey.key) ?? '';
      setRowState(eventId, { error: SigninInterruptRowError.ApiKeyRequired });
      setApiKeyFocusRequest((previous) => ({
        eventId,
        requestId: (previous?.requestId ?? 0) + 1,
      }));
      return;
    }

    const ordered = [
      ...targets.filter(
        (target) => target.authenticationType === ToolsetAuthTypes.ApiKey,
      ),
      ...targets.filter(
        (target) => target.authenticationType === ToolsetAuthTypes.OAuth,
      ),
    ];
    const token = Symbol('signin-run');
    const hasOAuth = ordered.some(
      (target) => target.authenticationType === ToolsetAuthTypes.OAuth,
    );
    /* Opened before anything awaits, so the browser treats it as part of the click. */
    const session =
      hasOAuth && createBatchSession
        ? createBatchSession({
            onLateSuccess: (result) => handleLateSuccess(token, result),
            onWindowAvailable: () => resumeIfPaused(token),
          })
        : undefined;
    session?.openWindow();

    runRef.current = {
      token,
      channelId: latestRef.current.channelId,
      targets: ordered,
      index: 0,
      consent: offlineUsageConsent,
      session,
      staleApplied: new Set(),
      confirmed: new Set(),
      processingIds: new Set(),
      lateReports: new Set(),
      isLooping: false,
      isPaused: false,
    };
    publishRun(runRef.current, SigninInterruptRunPhase.Running);
    void runLoop(token);
  }, [
    canLogInAll,
    toolsetTargetEvents,
    getInfo,
    getRowState,
    setRowState,
    createBatchSession,
    handleLateSuccess,
    resumeIfPaused,
    offlineUsageConsent,
    publishRun,
    runLoop,
  ]);

  const continueRun = useCallback(() => {
    const activeRun = runRef.current;
    if (!activeRun?.isPaused || activeRun.isLooping) return;
    const needsWindow = activeRun.targets
      .slice(activeRun.index)
      .some(
        (target) =>
          target.authenticationType === ToolsetAuthTypes.OAuth &&
          !activeRun.confirmed.has(target.key) &&
          getLiveEventIds(target).length > 0,
      );
    if (needsWindow && activeRun.session && !activeRun.session.hasWindow()) {
      /* Opened inside the Continue click, before anything awaits. */
      if (!activeRun.session.openWindow()) {
        const target = activeRun.targets[activeRun.index];
        if (target) {
          setRowsState(getLiveEventIds(target), {
            error: SigninInterruptRowError.PopupBlocked,
          });
        }
        return;
      }
    }
    void runLoop(activeRun.token);
  }, [getLiveEventIds, runLoop, setRowsState]);

  const stopRun = useCallback(() => {
    endRun();
  }, [endRun]);

  const declineAll = useCallback(() => {
    endRun();
    for (const event of pendingEvents) {
      void decline(event.id);
    }
  }, [endRun, pendingEvents, decline]);

  /* Losing eligibility or the channel stops the run; so does unmounting. */
  useEffect(() => {
    const activeRun = runRef.current;
    if (
      activeRun &&
      (!isBulkLoginEnabled || channelId !== activeRun.channelId)
    ) {
      endRun();
    }
  }, [isBulkLoginEnabled, channelId, endRun]);

  useEffect(() => {
    const loginAborts = loginAbortsRef.current;
    return () => {
      const activeRun = runRef.current;
      runRef.current = null;
      activeRun?.session?.close();
      for (const controller of loginAborts.values()) controller.abort();
      loginAborts.clear();
    };
  }, []);

  const isRunActive = run != null;
  const rows = useMemo(
    (): SigninInterruptRow[] =>
      pendingEvents.map((event) => {
        const info = getInfo(event);
        const {
          status,
          error,
          apiKey,
          isLoginConfirmed,
          isLoggingIn,
          canStopLogin,
        } = getRowState(event.id);
        const requiresApiKey =
          info.authenticationType === ExternalServiceAuthType.ApiKey;
        const isProcessing = status === SigninInterruptRowStatus.Processing;
        return {
          event,
          info,
          status,
          isProcessing,
          isLoggingIn: isProcessing && isLoggingIn === true,
          canStopLogin: isProcessing && canStopLogin === true,
          error,
          apiKey,
          requiresApiKey,
          requiresNoCredentials:
            info.authenticationType === ExternalServiceAuthType.None,
          isDialNative:
            info.authenticationType === ExternalServiceAuthType.DialNative,
          canSubmitLogin: !requiresApiKey || apiKey.trim().length > 0,
          isLoginDisabled: isRunActive,
          isReportRetry:
            isLoginConfirmed === true &&
            error === SigninInterruptRowError.ReportFailed,
        };
      }),
    [pendingEvents, getInfo, getRowState, isRunActive],
  );

  const isOfflineUsageConsentShown = useMemo(
    () =>
      pendingEvents.some((event) => {
        const authType = infoByResourceKey.get(
          getSigninEventResourceKey(event),
        )?.authenticationType;
        return (
          authType === ExternalServiceAuthType.ApiKey ||
          authType === ExternalServiceAuthType.OAuth
        );
      }),
    [pendingEvents, infoByResourceKey],
  );

  return {
    rows,
    announcement,
    resolvedRows,
    offlineUsageConsent,
    setOfflineUsageConsent,
    isOfflineUsageConsentShown,
    changeApiKey,
    login,
    decline,
    declineAll,
    retryReport,
    canLogInAll,
    run,
    logInAll,
    continueRun,
    stopRun,
    apiKeyFocusRequest,
  };
};
