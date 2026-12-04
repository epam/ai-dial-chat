import { canUnpublishDirectly, OrgUnitsStatus } from '@epam/ai-dial-chat-hooks';
import { useCallback, useEffect, useRef } from 'react';
import { useFeatureFlag } from '../../context/AppConfigContext';
import { useUser } from '../../context/auth/UserContext';
import { useOrgUnitsContext } from '../../context/OrgUnitsContext';

interface Options {
  /** Whether an unpublish surface is showing; the org-unit read starts only while it is true. */
  isActive: boolean;
  /** Re-reads already loaded rights each time the surface activates. Defaults to `false`. */
  shouldRefreshOnOpen?: boolean;
}

/**
 * Answers, for the unpublish confirmation copy, whether an unpublish from the
 * given folders is approved in the same call (the client half of the server's
 * approver rule). Starts the org-unit read while `isActive`; until the rights
 * load, a non-administrator is told the removal is a request.
 * @param options - activity of the surface and whether to refresh loaded rights on activation
 */
export const useUnpublishDirectCheck = ({
  isActive,
  shouldRefreshOnOpen = false,
}: Options): ((folderPaths: readonly string[]) => boolean) => {
  const isOrgUnitsEnabled = useFeatureFlag('orgUnitsEnabled');
  const { user } = useUser();
  const isAdmin = user?.isAdmin ?? false;
  const orgUnits = useOrgUnitsContext();
  const { status, ensureUnits, refreshUnits, hasAdminAccess } = orgUnits;
  const { canApprovePublicationsAt } = orgUnits;

  const latestRef = useRef({ status, refreshUnits });
  useEffect(() => {
    latestRef.current = { status, refreshUnits };
  }, [status, refreshUnits]);

  useEffect(() => {
    if (isActive && isOrgUnitsEnabled) ensureUnits();
  }, [isActive, isOrgUnitsEnabled, ensureUnits]);

  useEffect(() => {
    if (!isActive || !isOrgUnitsEnabled || !shouldRefreshOnOpen) return;
    const { status: current, refreshUnits: refresh } = latestRef.current;
    if (current === OrgUnitsStatus.Ready) refresh();
  }, [isActive, isOrgUnitsEnabled, shouldRefreshOnOpen]);

  return useCallback(
    (folderPaths: readonly string[]) =>
      canUnpublishDirectly({
        isAdmin,
        isOrgUnitsEnabled,
        orgUnits: { status, hasAdminAccess, canApprovePublicationsAt },
        folderPaths,
      }),
    [
      isAdmin,
      isOrgUnitsEnabled,
      status,
      hasAdminAccess,
      canApprovePublicationsAt,
    ],
  );
};
