import type { DeploymentDetailsDto } from '@epam/ai-dial-chat-api-client';
import { useEffect, useState } from 'react';
import { getDeploymentDetails } from '../../server-api/deployments';

/** The previewed app's own deployment details and their request state. */
export interface AppDeploymentDetails {
  /** The app's details; `null` until the request resolves, and after it fails. */
  appDeploymentDetails: DeploymentDetailsDto | null;
  /** Whether the request is in flight. Starts `true`. */
  isAppDetailsLoading: boolean;
}

/**
 * Fetches one app's deployment details directly, so the app preview chat need
 * not wait for the full deployments list to resolve the app, and never
 * imports `server-api`. Best effort: a failure leaves the details `null`.
 * A new `appId` discards the previous details and any late response.
 */
export const useAppDeploymentDetails = (
  appId: string,
): AppDeploymentDetails => {
  const [appDeploymentDetails, setAppDeploymentDetails] =
    useState<DeploymentDetailsDto | null>(null);
  const [isAppDetailsLoading, setIsAppDetailsLoading] = useState(true);
  useEffect(() => {
    let isCancelled = false;
    setAppDeploymentDetails(null);
    setIsAppDetailsLoading(true);
    getDeploymentDetails(appId)
      .then((details) => {
        if (!isCancelled) setAppDeploymentDetails(details);
      })
      .catch(() => {
        // Best-effort early fallback — appDeployment (from the full list) still resolves normally.
      })
      .finally(() => {
        if (!isCancelled) setIsAppDetailsLoading(false);
      });
    return () => {
      isCancelled = true;
    };
  }, [appId]);

  return { appDeploymentDetails, isAppDetailsLoading };
};
