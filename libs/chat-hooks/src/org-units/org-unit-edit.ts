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

/** Inputs of {@link resolveUnitEditGate}. */
export interface ResolveUnitEditGateParams {
  /** Whether the host's edit feature applies at all (its own flag and the org-units flag). */
  isEnabled: boolean;
  /** Whether the editor opened an existing entity rather than a new one. */
  isEditMode: boolean;
  /** Full resource URL of the entity being edited; ignored outside edit mode. */
  entityUrl: string;
  /** The rights answer for the entity, such as `canEditOrgUnitEntity` bound to the host's units; asked only while the feature applies and the entity is public. */
  canEdit: () => boolean;
}

/** What an editor needs to gate Save for an entity published into an org unit. */
export interface UnitEditGate {
  /** Whether the edited entity is stored in the `public` bucket. */
  isPublic: boolean;
  /** Whether the entity is edited in place as a unit entity: the feature applies, it is public and the right is held. The editor then keeps the name and version read-only. */
  isUnitEdit: boolean;
  /** Whether the editor offers no Save: the feature applies and the entity is public but the right is not held (or not known yet). `false` while the feature is off, so behaviour stays as before. */
  isSaveBlocked: boolean;
}

/**
 * The editor-side decision for an entity that may be published into an org
 * unit. While the feature is off every field is `false` except `isPublic`,
 * so an editor behaves as before; while it is on, a public entity is either
 * edited as a unit entity or gets no Save. Reads no flag, context or endpoint.
 * @param params - the feature switch, the entity and the rights answer
 */
export const resolveUnitEditGate = ({
  isEnabled,
  isEditMode,
  entityUrl,
  canEdit,
}: ResolveUnitEditGateParams): UnitEditGate => {
  const isPublic = isEditMode && isPublicCatalogEntityId(entityUrl);
  const isUnitEdit = isEnabled && isPublic && canEdit();
  return {
    isPublic,
    isUnitEdit,
    isSaveBlocked: isEnabled && isPublic && !isUnitEdit,
  };
};
