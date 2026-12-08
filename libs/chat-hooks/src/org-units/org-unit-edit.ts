import { CatalogEntityType, OrgUnitNamespace } from '@epam/ai-dial-chat-shared';
import {
  getPublicCatalogEntityFolderPath,
  isPublicCatalogEntityId,
  toPublishEntityType,
} from '../catalog/publish';
import { getOrgUnitNamespace } from './org-unit-guards';
import { OrgUnitsStatus } from './types';
import type { OrgUnitRightCheck } from './useOrgUnits/useOrgUnits';

/** Inputs of {@link canEditOrgUnitEntity}. */
export interface CanEditOrgUnitEntityParams {
  /** Full resource URL of the entity, e.g. `prompts/public/Delivery/Teams/summarize`. */
  entityUrl: string;
  /** Catalog type of the entity. */
  entityType: CatalogEntityType;
  /** Load status from `useOrgUnits`. */
  status: OrgUnitsStatus;
  /** Strict direct-write check from `useOrgUnits`. */
  canSaveDirectlyAt: OrgUnitRightCheck;
  /** Whether the user is a DIAL admin, from `useOrgUnits`. */
  hasAdminAccess: boolean;
}

/**
 * Whether the user may edit, in place, an application, toolset, prompt or skill
 * published into an org unit: the units are `Ready`, the URL lies in the public
 * bucket, and the user holds `write` on the type's namespace in the owning unit.
 * A DIAL admin never gets Edit on a toolset, because a toolset update carries no
 * `forward_auth_token`, which DIAL Core resets for an admin's public write.
 * Reads no flag, context or endpoint: the host resolves its feature flag and
 * passes the units' answers in.
 * @param params - the entity and the answers of `useOrgUnits`
 */
export const canEditOrgUnitEntity = ({
  entityUrl,
  entityType,
  status,
  canSaveDirectlyAt,
  hasAdminAccess,
}: CanEditOrgUnitEntityParams): boolean => {
  if (status !== OrgUnitsStatus.Ready) return false;
  if (!isPublicCatalogEntityId(entityUrl)) return false;
  const publishType = toPublishEntityType(entityType);
  const namespace =
    publishType == null ? undefined : getOrgUnitNamespace(publishType);
  if (namespace == null) return false;
  if (namespace === OrgUnitNamespace.Toolsets && hasAdminAccess) return false;
  return canSaveDirectlyAt(
    getPublicCatalogEntityFolderPath(entityUrl).join('/'),
    namespace,
  );
};
