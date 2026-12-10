import {
  canUnpublishDirectly,
  useOrgUnitsActivation,
} from '@epam/ai-dial-chat-hooks/utils';
import { useCallback } from 'react';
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
  const { status, ensureUnits, refreshUnits, canApprovePublicationsAt } =
    useOrgUnitsContext();

  useOrgUnitsActivation({
    isActive,
    isEnabled: isOrgUnitsEnabled,
    orgUnits: { ensureUnits, refreshUnits },
    shouldRefreshOnOpen,
  });

  return useCallback(
    (folderPaths: readonly string[]) =>
      canUnpublishDirectly({
        isAdmin,
        isOrgUnitsEnabled,
        orgUnits: { status, canApprovePublicationsAt },
        folderPaths,
      }),
    [isAdmin, isOrgUnitsEnabled, status, canApprovePublicationsAt],
  );
};
