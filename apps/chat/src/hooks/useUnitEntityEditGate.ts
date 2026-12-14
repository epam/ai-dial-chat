import {
  resolveUnitEditGate,
  type UnitEditGate,
} from '@epam/ai-dial-chat-hooks/utils';
import type { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { useEffect } from 'react';
import { useCanEditUnitEntity } from './useCanEditUnitEntity';

/**
 * The gate every editor applies to an entity that may be published into an org
 * unit: it asks `useCanEditUnitEntity`, resolves `isPublic`, `isUnitEdit` and
 * `isSaveBlocked` with the library's `resolveUnitEditGate`, and reads the unit
 * rights again when a public entity opens, so a role change shows without a
 * reload. While the edit feature is off an editor behaves as before.
 * @param entityUrl - full resource URL of the edited entity
 * @param entityType - catalog type of the entity
 * @param isEditMode - whether an existing entity is being edited
 */
export const useUnitEntityEditGate = (
  entityUrl: string,
  entityType: CatalogEntityType,
  isEditMode: boolean,
): UnitEditGate => {
  const { canEdit, isEnabled, refresh } = useCanEditUnitEntity();
  const gate = resolveUnitEditGate({
    isEnabled,
    isEditMode,
    entityUrl,
    canEdit: () => canEdit(entityUrl, entityType),
  });
  const { isPublic } = gate;

  useEffect(() => {
    if (isPublic) refresh();
  }, [isPublic, refresh]);

  return gate;
};
