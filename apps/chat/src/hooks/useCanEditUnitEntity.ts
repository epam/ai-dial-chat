import {
  getOrgUnitNamespace,
  getPublicCatalogEntityFolderPath,
  isPublicCatalogEntityId,
  OrgUnitsStatus,
  toPublishEntityType,
} from '@epam/ai-dial-chat-hooks';
import { CatalogEntityType, OrgUnitNamespace } from '@epam/ai-dial-chat-shared';
import { useCallback, useEffect, useMemo } from 'react';
import { useFeatureFlag } from '../context/AppConfigContext';
import { useOrgUnitsContext } from '../context/OrgUnitsContext';

/** Result of {@link useCanEditUnitEntity}. */
export interface UseCanEditUnitEntityResult {
  /**
   * Whether the user may edit and re-save, in place, the entity stored at `entityUrl`.
   * @param entityUrl - full resource URL, e.g. `prompts/public/Delivery/Teams/summarize`
   * @param entityType - catalog type of the entity
   */
  canEdit: (entityUrl: string, entityType: CatalogEntityType) => boolean;
  /** Whether the edit feature applies at all: the new flag and `orgUnitsEnabled` are both on. While `false`, `canEdit` is always `false` and a host keeps today's behaviour. */
  isEnabled: boolean;
  /** Reads the units again; call it when an editor opens so a role change shows without a reload. */
  refresh: () => void;
}

/**
 * Decides whether an entity already published into an org unit may be edited
 * in place. The decision is made in the host so the catalog libraries stay
 * free of flags, units and endpoints; they receive only the resolved answer.
 * DIAL Core still refuses a write it does not allow, so a stale answer is
 * harmless. A DIAL admin gets no Edit on a toolset: a toolset update carries
 * no `forward_auth_token`, which Core resets for an admin's public write.
 * Starts the units read on mount (`ensureUnits`) because the first answer is
 * needed as soon as a catalog page or an editor opens.
 */
export const useCanEditUnitEntity = (): UseCanEditUnitEntityResult => {
  const isEditPublishedEnabled = useFeatureFlag('orgUnitEditPublishedEnabled');
  const isOrgUnitsEnabled = useFeatureFlag('orgUnitsEnabled');
  const {
    status,
    ensureUnits,
    refreshUnits,
    canSaveDirectlyAt,
    hasAdminAccess,
  } = useOrgUnitsContext();
  const isActive = isEditPublishedEnabled && isOrgUnitsEnabled;

  useEffect(() => {
    if (isActive) ensureUnits();
  }, [isActive, ensureUnits]);

  const canEdit = useCallback(
    (entityUrl: string, entityType: CatalogEntityType): boolean => {
      if (!isActive || status !== OrgUnitsStatus.Ready) return false;
      if (!isPublicCatalogEntityId(entityUrl)) return false;
      const publishType = toPublishEntityType(entityType);
      const namespace =
        publishType == null ? undefined : getOrgUnitNamespace(publishType);
      if (namespace == null) return false;
      if (namespace === OrgUnitNamespace.Toolsets && hasAdminAccess) {
        return false;
      }
      return canSaveDirectlyAt(
        getPublicCatalogEntityFolderPath(entityUrl).join('/'),
        namespace,
      );
    },
    [isActive, status, hasAdminAccess, canSaveDirectlyAt],
  );

  const refresh = useCallback(() => {
    if (isActive) refreshUnits();
  }, [isActive, refreshUnits]);

  return useMemo(
    () => ({ canEdit, isEnabled: isActive, refresh }),
    [canEdit, isActive, refresh],
  );
};
