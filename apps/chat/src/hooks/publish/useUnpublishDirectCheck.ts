import {
  canUnpublishDirectly,
  useOrgUnitsActivation,
} from '@epam/ai-dial-chat-hooks';
import { useCallback } from 'react';
import { useFeatureFlag } from '../../context/AppConfigContext';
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
 * rule: inside an org unit and an approver of it). Starts the org-unit read
 * while `isActive`; until the rights load, the removal is described as a request.
 * @param options - activity of the surface and whether to refresh loaded rights on activation
 */
export const useUnpublishDirectCheck = ({
  isActive,
  shouldRefreshOnOpen = false,
}: Options): ((folderPaths: readonly string[]) => boolean) => {
  const isOrgUnitsEnabled = useFeatureFlag('orgUnitsEnabled');
  const {
    status,
    ensureUnits,
    refreshUnits,
    canApprovePublicationsAt,
    canCreatePublicFolderIn,
  } = useOrgUnitsContext();

  useOrgUnitsActivation({
    isActive,
    isEnabled: isOrgUnitsEnabled,
    orgUnits: { ensureUnits, refreshUnits },
    shouldRefreshOnOpen,
  });

  return useCallback(
    (folderPaths: readonly string[]) =>
      canUnpublishDirectly({
        isOrgUnitsEnabled,
        orgUnits: { status, canApprovePublicationsAt, canCreatePublicFolderIn },
        folderPaths,
      }),
    [
      isOrgUnitsEnabled,
      status,
      canApprovePublicationsAt,
      canCreatePublicFolderIn,
    ],
  );
};
