import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

/** Entity types shown in the catalog picker modal: models and agents only. */
export const PICKER_VISIBLE_TYPES: ReadonlySet<CatalogEntityType> = new Set([
  CatalogEntityType.Model,
  CatalogEntityType.Agent,
]);
