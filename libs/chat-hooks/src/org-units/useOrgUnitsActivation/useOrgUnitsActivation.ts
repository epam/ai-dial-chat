import { useEffect } from 'react';
import type { UseOrgUnitsResult } from '../useOrgUnits/useOrgUnits';

/** What {@link useOrgUnitsActivation} reads from `useOrgUnits`. */
export type OrgUnitsActivationSource = Pick<
  UseOrgUnitsResult,
  'ensureUnits' | 'refreshUnits'
>;

/** Parameters of {@link useOrgUnitsActivation}. */
export interface UseOrgUnitsActivationParams {
  /** Whether the surface needing the rights is showing; the org-unit read starts only while it is true. */
  isActive: boolean;
  /** Whether the host's `orgUnitsEnabled` feature flag is on. */
  isEnabled: boolean;
  /** The result of `useOrgUnits` (the host usually shares one through a context). */
  orgUnits: OrgUnitsActivationSource;
  /** Re-read already loaded rights each time the surface activates, so a right that changed since is honoured. Defaults to `false`. */
  shouldRefreshOnOpen?: boolean;
}

/**
 * Starts the org-unit read while a surface is active and, with
 * `shouldRefreshOnOpen`, re-reads loaded rights on each activation
 * (`refreshUnits` already falls back to `ensureUnits` until the rights are
 * `Ready`).
 * @param params - activity, flag, the org-unit result and the refresh choice
 */
export const useOrgUnitsActivation = ({
  isActive,
  isEnabled,
  orgUnits,
  shouldRefreshOnOpen = false,
}: UseOrgUnitsActivationParams): void => {
  const { ensureUnits, refreshUnits } = orgUnits;
  useEffect(() => {
    if (!isActive || !isEnabled) return;
    if (shouldRefreshOnOpen) {
      refreshUnits();
    } else {
      ensureUnits();
    }
  }, [isActive, isEnabled, shouldRefreshOnOpen, ensureUnits, refreshUnits]);
};
