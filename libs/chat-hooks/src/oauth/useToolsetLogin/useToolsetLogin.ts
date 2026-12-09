import type {
  DialToolsetDto,
  ToolsetLoginBodyDto,
  ToolsetLogoutBodyDto,
} from '@epam/ai-dial-chat-api-client';
import { useCallback } from 'react';
import { emitToolsetLoginSuccess } from '../../shared/toolset-login-events';
import { toToolsetOAuthSettings } from '../authorize-url';
import {
  type CreateToolsetOAuthBatchSessionOptions,
  createToolsetOAuthBatchSession,
  type ToolsetOAuthBatchSession,
  waitForToolsetOAuthResult,
} from '../handshake';
import type { ToolsetOAuthSettings } from '../models';
import {
  initiateOAuthLogin,
  navigateToolsetOAuthPopup,
  openToolsetOAuthPopup,
} from '../popup';
import { selectToolsetAuthStatus } from '../toolset-id';
import {
  OAuthResourceKind,
  ToolsetAuthStatus,
  ToolsetAuthTypes,
  ToolsetCredentialsLevel,
  ToolsetOAuthBatchStepOutcomeType,
  ToolsetOAuthInitiationResultType,
  ToolsetOAuthResultType,
} from '../types';

/** Terminal outcome kinds `login` can resolve. */
export enum ToolsetLoginOutcomeType {
  Success = 'success',
  Failure = 'failure',
  PopupBlocked = 'popup-blocked',
  Cancelled = 'cancelled',
  /** A bulk sign-in window was lost before the step's result, and the toolset is not signed in. */
  WindowLost = 'window-lost',
}

/** Discriminated outcome of one login attempt. */
export interface ToolsetLoginOutcome {
  /** Which terminal branch the attempt resolved through. */
  type: ToolsetLoginOutcomeType;
}

/** Arguments for one `login` call. */
export interface ToolsetLoginParams {
  /** Already-encoded toolset id/url, as returned by `listToolsets`/`getToolset`. */
  toolsetId: string;
  /** Credentials level the submitted credentials apply to. */
  credentialsLevel: ToolsetCredentialsLevel;
  /** Authentication mechanism the toolset requires. */
  authenticationType: ToolsetAuthTypes;
  /** Required for `ToolsetAuthTypes.ApiKey`. */
  apiKey?: string;
  /** Required for `ToolsetAuthTypes.OAuth`. */
  oauthSettings?: ToolsetOAuthSettings;
  /**
   * Whether the target level's cached status is currently `FAILED` — API key
   * logins log that level out first when true. Ignored when `forceStale` is
   * set, and never consulted for OAuth (OAuth does not log out before
   * retrying).
   */
  isCurrentlyFailed?: boolean;
  /**
   * Always logs out the target level first (for both API key and OAuth)
   * regardless of the cached status — set by callers reacting to a
   * DIAL-Core-pushed `toolset/signin` event, which is proof the cached
   * status may be stale even when it still reads `SIGNED_IN`.
   */
  forceStale?: boolean;
  /**
   * Whether the user agreed an application may use this credential while they
   * are away. DIAL Core gates every on-behalf-of mint on it, so a toolset
   * signed in without it works interactively and still fails with
   * `consent-required` in the background. Absent means not granted.
   */
  offlineUsageConsent?: boolean;
  /**
   * Bulk sign-in run to run an OAuth login in, instead of opening a popup of
   * its own. Ignored for API key logins.
   */
  batchSession?: ToolsetOAuthBatchSession;
  /**
   * Stops an OAuth login: its popup is closed and the login resolves
   * `Cancelled` without re-reading the toolset. Ignored for API key logins
   * and for a login run in `batchSession`.
   */
  signal?: AbortSignal;
}

/** Parameters for {@link useToolsetLogin}. */
export interface UseToolsetLoginParams {
  /**
   * The host's OAuth callback route. Resolved against `window.location.origin`
   * for the `redirect_uri`, and compared against the popup's pathname when
   * reading a completion marker out of its URL.
   */
  callbackPath: string;
  /** Submits credentials for one toolset at one credentials level. */
  loginToolset: (
    toolsetId: string,
    body: ToolsetLoginBodyDto,
  ) => Promise<unknown>;
  /** Clears stored credentials for one toolset at one credentials level. */
  logoutToolset: (
    toolsetId: string,
    body: ToolsetLogoutBodyDto,
  ) => Promise<unknown>;
  /** Re-reads a toolset so a reported cancellation can be checked against the backend. */
  getToolset: (toolsetId: string) => Promise<DialToolsetDto>;
  /**
   * Whether an OAuth login reads the toolset's current OAuth settings with
   * `getToolset` after opening the popup, instead of using
   * `ToolsetLoginParams.oauthSettings`. Defaults to `false`.
   */
  shouldFetchOAuthSettings?: boolean;
}

/** Result returned by {@link useToolsetLogin}. */
export interface UseToolsetLoginResult {
  /** Runs one API-key or OAuth login attempt and resolves its outcome. */
  login: (params: ToolsetLoginParams) => Promise<ToolsetLoginOutcome>;
  /** Creates a bulk sign-in run on this host's callback route, for `ToolsetLoginParams.batchSession`. */
  createBatchSession: (
    options?: Omit<CreateToolsetOAuthBatchSessionOptions, 'callbackPath'>,
  ) => ToolsetOAuthBatchSession;
}

/**
 * Shared toolset API-key/OAuth login orchestration, so no two surfaces fork
 * the popup/`BroadcastChannel` handshake or the stale-credential-clearing
 * rule. Every backend call arrives as an injected callback: the hook
 * constructs no client instance and reads no app context. It resolves an
 * outcome and shows nothing itself — mapping an outcome to notifications is
 * the caller's job.
 */
export const useToolsetLogin = ({
  callbackPath,
  loginToolset,
  logoutToolset,
  getToolset,
  shouldFetchOAuthSettings = false,
}: UseToolsetLoginParams): UseToolsetLoginResult => {
  const logoutLevel = useCallback(
    async (
      toolsetId: string,
      credentialsLevel: ToolsetCredentialsLevel,
      authenticationType: ToolsetAuthTypes,
    ): Promise<void> => {
      try {
        await logoutToolset(toolsetId, {
          url: toolsetId,
          credentialsLevel:
            credentialsLevel as ToolsetLogoutBodyDto['credentialsLevel'],
          authenticationType:
            authenticationType as ToolsetLogoutBodyDto['authenticationType'],
        });
      } catch {
        // Best-effort: a failed pre-emptive logout should not block the retry.
      }
    },
    [logoutToolset],
  );

  const loginWithOAuth = useCallback(
    async (params: ToolsetLoginParams): Promise<ToolsetLoginOutcome> => {
      const {
        toolsetId,
        credentialsLevel,
        oauthSettings,
        forceStale,
        offlineUsageConsent,
        signal,
      } = params;
      const authSettings: ToolsetOAuthSettings = oauthSettings ?? {};

      /*
       * When a pre-emptive logout is needed, the popup must still be opened
       * as the first, fully synchronous statement so the browser treats it
       * as user-triggered — `initiateOAuthLogin` does that internally, but
       * only when it runs with no `await` ahead of it. Opening the popup
       * blank first and navigating it after the logout (via
       * `navigateToolsetOAuthPopup`) preserves that guarantee even though a
       * network call now has to happen before the provider URL is known.
       */
      let initiation: ReturnType<typeof initiateOAuthLogin>;
      if (forceStale || shouldFetchOAuthSettings) {
        const popup = openToolsetOAuthPopup();
        if (!popup) return { type: ToolsetLoginOutcomeType.PopupBlocked };
        if (forceStale) {
          await logoutLevel(
            toolsetId,
            credentialsLevel,
            ToolsetAuthTypes.OAuth,
          );
        }
        let settings = authSettings;
        if (shouldFetchOAuthSettings) {
          /* The toolset's OAuth configuration may have changed since it was listed. */
          try {
            const { authSettings: fresh } = await getToolset(toolsetId);
            if (popup.closed)
              return { type: ToolsetLoginOutcomeType.Cancelled };
            if (fresh?.authenticationType !== ToolsetAuthTypes.OAuth) {
              popup.close();
              return { type: ToolsetLoginOutcomeType.Failure };
            }
            settings = toToolsetOAuthSettings(fresh);
          } catch {
            popup.close();
            return { type: ToolsetLoginOutcomeType.Failure };
          }
        }
        if (signal?.aborted) {
          popup.close();
          return { type: ToolsetLoginOutcomeType.Cancelled };
        }
        initiation = navigateToolsetOAuthPopup(
          popup,
          settings,
          toolsetId,
          callbackPath,
          credentialsLevel,
          OAuthResourceKind.Toolset,
          offlineUsageConsent,
        );
      } else {
        initiation = initiateOAuthLogin(
          authSettings,
          toolsetId,
          callbackPath,
          credentialsLevel,
          offlineUsageConsent,
        );
      }

      if (initiation.type === ToolsetOAuthInitiationResultType.Blocked) {
        return { type: ToolsetLoginOutcomeType.PopupBlocked };
      }
      if (initiation.type !== ToolsetOAuthInitiationResultType.Started) {
        return { type: ToolsetLoginOutcomeType.Failure };
      }

      const result = await waitForToolsetOAuthResult(
        initiation.popup,
        initiation.flowId,
        {
          toolsetId,
          credentialsLevel,
          callbackPath,
          signal,
        },
      );

      if (result.type === ToolsetOAuthResultType.Success) {
        emitToolsetLoginSuccess<ToolsetCredentialsLevel>({
          toolsetId,
          credentialsLevel,
        });
        return { type: ToolsetLoginOutcomeType.Success };
      }
      if (result.type === ToolsetOAuthResultType.Failure) {
        return { type: ToolsetLoginOutcomeType.Failure };
      }
      /* The caller stopped the login and does not wait for its status. */
      if (signal?.aborted) return { type: ToolsetLoginOutcomeType.Cancelled };

      /*
       * Treat the backend as the final authority if popup tracking or
       * cross-process message delivery ever still reports a false cancel.
       * This avoids reporting cancellation for a login that actually
       * completed server-side.
       */
      try {
        const refreshed = await getToolset(toolsetId);
        const statusField = selectToolsetAuthStatus(
          refreshed.authSettings,
          credentialsLevel,
        );
        if (statusField === ToolsetAuthStatus.SignedIn) {
          emitToolsetLoginSuccess<ToolsetCredentialsLevel>({
            toolsetId,
            credentialsLevel,
          });
          return { type: ToolsetLoginOutcomeType.Success };
        }
      } catch {
        // Best-effort verification only — a genuine cancel stays silent.
      }
      return { type: ToolsetLoginOutcomeType.Cancelled };
    },
    [callbackPath, getToolset, logoutLevel, shouldFetchOAuthSettings],
  );

  /* The backend is the final authority on whether a level is signed in. */
  const isSignedIn = useCallback(
    async (
      toolsetId: string,
      credentialsLevel: ToolsetCredentialsLevel,
    ): Promise<boolean> => {
      try {
        const refreshed = await getToolset(toolsetId);
        return (
          selectToolsetAuthStatus(refreshed.authSettings, credentialsLevel) ===
          ToolsetAuthStatus.SignedIn
        );
      } catch {
        return false;
      }
    },
    [getToolset],
  );

  const loginWithOAuthBatch = useCallback(
    async (
      params: ToolsetLoginParams,
      batchSession: ToolsetOAuthBatchSession,
    ): Promise<ToolsetLoginOutcome> => {
      const {
        toolsetId,
        credentialsLevel,
        oauthSettings,
        forceStale,
        offlineUsageConsent,
      } = params;

      if (forceStale) {
        await logoutLevel(toolsetId, credentialsLevel, ToolsetAuthTypes.OAuth);
      }
      let settings: ToolsetOAuthSettings = oauthSettings ?? {};
      if (shouldFetchOAuthSettings) {
        try {
          const { authSettings: fresh } = await getToolset(toolsetId);
          if (fresh?.authenticationType !== ToolsetAuthTypes.OAuth) {
            return { type: ToolsetLoginOutcomeType.Failure };
          }
          settings = toToolsetOAuthSettings(fresh);
        } catch {
          return { type: ToolsetLoginOutcomeType.Failure };
        }
      }

      const outcome = await batchSession.runStep({
        auth: settings,
        toolsetId,
        credentialsLevel,
        resourceKind: OAuthResourceKind.Toolset,
        offlineUsageConsent,
      });
      switch (outcome.type) {
        case ToolsetOAuthBatchStepOutcomeType.Success:
          emitToolsetLoginSuccess<ToolsetCredentialsLevel>({
            toolsetId,
            credentialsLevel,
          });
          return { type: ToolsetLoginOutcomeType.Success };
        case ToolsetOAuthBatchStepOutcomeType.Stopped:
          return { type: ToolsetLoginOutcomeType.Cancelled };
        case ToolsetOAuthBatchStepOutcomeType.WindowLost:
          /* After the run's logout, a signed-in level can only be this step's login. */
          if (await isSignedIn(toolsetId, credentialsLevel)) {
            emitToolsetLoginSuccess<ToolsetCredentialsLevel>({
              toolsetId,
              credentialsLevel,
            });
            return { type: ToolsetLoginOutcomeType.Success };
          }
          return { type: ToolsetLoginOutcomeType.WindowLost };
        default:
          return { type: ToolsetLoginOutcomeType.Failure };
      }
    },
    [getToolset, isSignedIn, logoutLevel, shouldFetchOAuthSettings],
  );

  const loginWithApiKey = useCallback(
    async (params: ToolsetLoginParams): Promise<ToolsetLoginOutcome> => {
      const {
        toolsetId,
        credentialsLevel,
        authenticationType,
        apiKey,
        isCurrentlyFailed,
        forceStale,
        offlineUsageConsent,
      } = params;

      try {
        if (forceStale || isCurrentlyFailed) {
          await logoutLevel(toolsetId, credentialsLevel, authenticationType);
        }
        const body: ToolsetLoginBodyDto = {
          url: toolsetId,
          credentialsLevel:
            credentialsLevel as ToolsetLoginBodyDto['credentialsLevel'],
          authenticationType:
            authenticationType as ToolsetLoginBodyDto['authenticationType'],
          apiKey: apiKey?.trim(),
          offlineUsageConsent,
        };
        await loginToolset(toolsetId, body);
        emitToolsetLoginSuccess<ToolsetCredentialsLevel>({
          toolsetId,
          credentialsLevel,
        });
        return { type: ToolsetLoginOutcomeType.Success };
      } catch {
        return { type: ToolsetLoginOutcomeType.Failure };
      }
    },
    [loginToolset, logoutLevel],
  );

  const login = useCallback(
    (params: ToolsetLoginParams): Promise<ToolsetLoginOutcome> => {
      if (params.authenticationType !== ToolsetAuthTypes.OAuth) {
        return loginWithApiKey(params);
      }
      return params.batchSession
        ? loginWithOAuthBatch(params, params.batchSession)
        : loginWithOAuth(params);
    },
    [loginWithOAuth, loginWithOAuthBatch, loginWithApiKey],
  );

  const createBatchSession = useCallback(
    (
      options: Omit<CreateToolsetOAuthBatchSessionOptions, 'callbackPath'> = {},
    ): ToolsetOAuthBatchSession =>
      createToolsetOAuthBatchSession({ ...options, callbackPath }),
    [callbackPath],
  );

  return { login, createBatchSession };
};
