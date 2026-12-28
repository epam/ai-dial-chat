import { useOfflineCredentialsGate as useLibOfflineCredentialsGate } from '@epam/ai-dial-chat-hooks/offline-credentials';
import { offlineCredentialsApi } from '../../server-api/api-client';

/** Options of `useOfflineCredentialsGate`. */
export interface OfflineCredentialsGateOptions {
  /** Whether the status check runs. Defaults to `true`; while `false` no request is sent. */
  isEnabled?: boolean;
}

/**
 * App wiring for the shared offline-credentials gate: pre-wires the lib hook
 * with the app's configured generated client. Fires the status check on
 * mount, aborts it in flight on unmount; re-run any time via `refetch`.
 */
export const useOfflineCredentialsGate = ({
  isEnabled,
}: OfflineCredentialsGateOptions = {}) =>
  useLibOfflineCredentialsGate({
    offlineCredentialsClient: offlineCredentialsApi,
    isEnabled,
  });
