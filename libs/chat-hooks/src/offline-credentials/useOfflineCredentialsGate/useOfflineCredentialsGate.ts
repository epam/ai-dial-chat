import { SchedulerServiceConsentStatus } from '@epam/ai-dial-chat-api-client';
import type { OfflineCredentialsApi } from '@epam/ai-dial-chat-api-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { mapOfflineCredentialsResponse } from '../map-offline-credentials-response';

export enum OfflineCredentialsGateStatus {
  /** The status check is in flight (including before the first check resolves). */
  Checking = 'checking',
  /** A stored offline-credentials grant exists — no service-row login affordance is needed. */
  Hidden = 'hidden',
  /** The deployment has an offline OAuth client configured and no stored grant — a login is possible. */
  Available = 'available',
  /** The deployment has no offline OAuth client configured — no login is possible. */
  Unavailable = 'unavailable',
  /** The status check failed — no connection state is asserted. */
  Error = 'error',
}

export interface OfflineCredentialsConnectSettings {
  /** OAuth client id of the configured offline OAuth client. */
  clientId: string;
  /** Authorization endpoint of the configured offline OAuth client. */
  authorizationEndpoint: string;
  /** OAuth scopes requested for the offline grant. */
  scopes: string[];
}

export interface OfflineCredentialsStatusResult {
  /** Whether the deployment has an offline OAuth client configured. */
  available: boolean;
  /** Whether a stored offline-credentials grant exists. */
  connected: boolean;
  /** OAuth client settings usable for a login — present only while available and not connected. */
  connect?: OfflineCredentialsConnectSettings;
  /** Consent state of the scheduler external service; `unknown` when the response omitted it (older BFF). */
  schedulerServiceConsent: SchedulerServiceConsentStatus;
}

export interface UseOfflineCredentialsGateResult {
  status: OfflineCredentialsGateStatus;
  /** OAuth client settings from the most recent check — set only while `status` is `Available`. */
  connect: OfflineCredentialsConnectSettings | undefined;
  /** Whether the most recent successful check reported a stored offline-credentials grant; a failed check keeps the last resolved value. `false` before the first check resolves. */
  connected: boolean;
  /** Scheduler service consent from the most recent check; `unknown` before the first check resolves or while it failed. The hook parses and exposes the field only — each surface decides its UI. */
  schedulerServiceConsent: SchedulerServiceConsentStatus;
  /**
   * Re-runs the status check and returns its freshly resolved
   * `{ available, connected }` result (or `null` on failure/abort), so a
   * caller such as `useOfflineCredentialsLogin` can decide a login outcome
   * from the same authoritative call that also updates `status`.
   */
  refetch: () => Promise<OfflineCredentialsStatusResult | null>;
}

/** Options for `useOfflineCredentialsGate`. */
export interface UseOfflineCredentialsGateOptions {
  /** Host-configured offline-credentials API. */
  offlineCredentialsClient: Pick<
    OfflineCredentialsApi,
    'getOfflineCredentials'
  >;
  /** Whether the check runs. While `false` the hook sends no request and `status` stays as it was (`Checking` before any check settled); turning it off aborts an in-flight request. Defaults to `true`. */
  isEnabled?: boolean;
}

/**
 * Offline-credentials status check behind a host's offline-credentials
 * surfaces (a login banner, a settings tab): fires when `isEnabled` is `true`
 * (on mount, and again when it turns `true` or the client changes), and never
 * collapses a fetch failure into `connected: false` — a failed check must not
 * incorrectly trigger a login-required surface. While `isEnabled` is `false`
 * the hook sends no request. Turning it off, like unmounting, aborts the
 * in-flight request and keeps the last status the hook holds (`Checking` when
 * no check has settled). `refetch` re-fires the check at any time, whatever
 * `isEnabled` says.
 */
export const useOfflineCredentialsGate = ({
  offlineCredentialsClient,
  isEnabled = true,
}: UseOfflineCredentialsGateOptions): UseOfflineCredentialsGateResult => {
  const [status, setStatus] = useState<OfflineCredentialsGateStatus>(
    OfflineCredentialsGateStatus.Checking,
  );
  const [connect, setConnect] = useState<
    OfflineCredentialsConnectSettings | undefined
  >(undefined);
  const [connected, setConnected] = useState(false);
  const [schedulerServiceConsent, setSchedulerServiceConsent] =
    useState<SchedulerServiceConsentStatus>(
      SchedulerServiceConsentStatus.Unknown,
    );
  const abortControllerRef = useRef<AbortController | null>(null);

  const fetchStatus =
    useCallback(async (): Promise<OfflineCredentialsStatusResult | null> => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setStatus(OfflineCredentialsGateStatus.Checking);

      try {
        const response = await offlineCredentialsClient.getOfflineCredentials({
          signal: controller.signal,
        });
        if (controller.signal.aborted) return null;

        const {
          available,
          connected,
          connect: connectSettings,
          schedulerServiceConsent,
        } = mapOfflineCredentialsResponse(response);

        if (connected) {
          setStatus(OfflineCredentialsGateStatus.Hidden);
        } else {
          setStatus(
            available
              ? OfflineCredentialsGateStatus.Available
              : OfflineCredentialsGateStatus.Unavailable,
          );
        }
        setConnect(connectSettings);
        setConnected(connected);
        setSchedulerServiceConsent(schedulerServiceConsent);
        return {
          available,
          connected,
          connect: connectSettings,
          schedulerServiceConsent,
        };
      } catch {
        if (controller.signal.aborted) return null;
        setStatus(OfflineCredentialsGateStatus.Error);
        setConnect(undefined);
        /*
         * A failed check asserts no connection state, so the consent resets
         * rather than surfacing a stale limited-access value.
         */
        setSchedulerServiceConsent(SchedulerServiceConsentStatus.Unknown);
        return null;
      }
    }, [offlineCredentialsClient]);

  useEffect(() => {
    if (!isEnabled) return;
    void fetchStatus();

    return () => {
      abortControllerRef.current?.abort();
    };
  }, [fetchStatus, isEnabled]);

  return {
    status,
    connect,
    connected,
    schedulerServiceConsent,
    refetch: fetchStatus,
  };
};
