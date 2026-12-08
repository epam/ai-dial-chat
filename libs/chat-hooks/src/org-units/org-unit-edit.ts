import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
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
}

/**
 * Whether the user may edit, in place, an application, toolset, prompt or skill
 * published into an org unit: the units are `Ready`, the URL lies in the public
 * bucket, and the user holds `write` on the type's namespace in the owning unit.
 * A DIAL admin holds every right in `canSaveDirectlyAt`, so the same rule
 * serves an admin and a unit editor.
 * Reads no flag, context or endpoint: the host resolves its feature flag and
 * passes the units' answers in.
 * @param params - the entity and the answers of `useOrgUnits`
 */
export const canEditOrgUnitEntity = ({
  entityUrl,
  entityType,
  status,
  canSaveDirectlyAt,
}: CanEditOrgUnitEntityParams): boolean => {
  if (status !== OrgUnitsStatus.Ready) return false;
  if (!isPublicCatalogEntityId(entityUrl)) return false;
  const publishType = toPublishEntityType(entityType);
  const namespace =
    publishType == null ? undefined : getOrgUnitNamespace(publishType);
  if (namespace == null) return false;
  return canSaveDirectlyAt(
    getPublicCatalogEntityFolderPath(entityUrl).join('/'),
    namespace,
  );
};
