import {
  type CatalogItem,
  getCatalogItemTabs,
  ToolsetAuthenticationType,
} from '@epam/ai-dial-catalog';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

/** A toolset's OAuth state and the current user's relation to it, the input of {@link canRepairToolset}. */
export interface ToolsetRepairAccess {
  /** Authentication type DIAL Core reports for the toolset. */
  authenticationType: ToolsetAuthenticationType | undefined;
  /** Whether DIAL Core registered the toolset's OAuth client dynamically. */
  isDynamicallyRegistered: boolean | undefined;
  /** Whether the current user is an administrator. */
  isAdmin: boolean;
  /** Whether the toolset is stored in the public bucket. */
  isPublic: boolean;
  /** Whether the host lets the current user edit this public toolset in place, e.g. through a writing role in its org unit. */
  canEditPublic: boolean;
  /** Whether the current user owns the toolset. */
  isMy: boolean;
  /** Whether the toolset is shared with the current user with write access. */
  hasSharedWriteAccess: boolean;
  /** Whether the toolset is signed in at any credentials level. */
  isSignedIn: boolean;
  /** Whether the toolset is signed in at the global (organization) level. */
  isGlobalSignedIn: boolean;
}

/**
 * Whether the current user may re-register a toolset's dynamically registered
 * OAuth client: an administrator of a public toolset, an editor of a public
 * toolset (such as one with a writing role in its org unit) while it has no
 * global credentials, the owner of a toolset that is signed out, or a user it
 * is shared with for writing.
 */
export const canRepairToolset = ({
  authenticationType,
  isDynamicallyRegistered,
  isAdmin,
  isPublic,
  canEditPublic,
  isMy,
  hasSharedWriteAccess,
  isSignedIn,
  isGlobalSignedIn,
}: ToolsetRepairAccess): boolean => {
  if (
    authenticationType !== ToolsetAuthenticationType.OAuth ||
    isDynamicallyRegistered !== true
  ) {
    return false;
  }
  return (
    /* A repair deletes the global credentials, and only an administrator can sign a public toolset in at that level again. */
    (isPublic && (isAdmin || (canEditPublic && !isGlobalSignedIn))) ||
    (isMy && !isSignedIn) ||
    hasSharedWriteAccess
  );
};

/**
 * Filters catalog items to those listed under at least one tab in `visibleTypes` (see `getCatalogItemTabs`) and whose `supportsChat` is not `false`.
 * Call only when selector mode is active; otherwise pass through the original array.
 */
export const filterCatalogItemsBySelector = (
  items: readonly CatalogItem[],
  visibleTypes: ReadonlySet<CatalogEntityType>,
): CatalogItem[] =>
  items.filter(
    (item) =>
      getCatalogItemTabs(item).some((tab) => visibleTypes.has(tab)) &&
      item.supportsChat !== false,
  );

/**
 * Filters out items owned by the current user when `hideOwned` is true.
 * Always returns a new array so callers may safely assign to mutable collections.
 */
export const filterHiddenOwnedItems = (
  items: readonly CatalogItem[],
  hideOwned: boolean,
): CatalogItem[] =>
  hideOwned ? items.filter((item) => !item.isMyApp) : [...items];

/**
 * Returns items marked as a user favorite that are not hidden, in original order.
 */
export const deriveFavoriteItems = (
  items: readonly CatalogItem[],
): CatalogItem[] =>
  items.filter((item) => item.isUserFavorite && !item.isHidden);

/**
 * Returns the subset of `tabOrder` entries that at least one item in `items`
 * is listed under (see `getCatalogItemTabs`), preserving tab order.
 */
export const deriveAvailableTabIds = <T extends CatalogEntityType>(
  items: readonly CatalogItem[],
  tabOrder: readonly T[],
): T[] => {
  const presentTypes = new Set(items.flatMap(getCatalogItemTabs));
  return tabOrder.filter((type) => presentTypes.has(type));
};

/**
 * Returns the intersection of `persistedTopics` with topics that appear in
 * `items`. Returns a new Set and never mutates either input.
 */
export const reconcileFilterTopics = (
  persistedTopics: ReadonlySet<string>,
  items: readonly CatalogItem[],
): Set<string> => {
  const availableTopics = new Set(items.flatMap((item) => item.topics));
  return new Set(
    Array.from(persistedTopics).filter((topic) => availableTopics.has(topic)),
  );
};

/*
 * Agent-tab entities (Agent + Application, both shown under the "Agents"
 * catalog tab — see libs/catalog/src/utils/catalog-tabs.ts), Skill, Toolset,
 * and Prompt support edit access. Model can only ever be shared view-only, so
 * its access control is a static label, not a dropdown.
 */
const EDITABLE_ACCESS_TYPES = new Set<CatalogEntityType>([
  CatalogEntityType.Agent,
  CatalogEntityType.Prompt,
  CatalogEntityType.Skill,
  CatalogEntityType.Toolset,
]);

/** Whether a share link for a catalog entity of this type may grant edit access. */
export const canEditShareAccess = (type: CatalogEntityType): boolean =>
  EDITABLE_ACCESS_TYPES.has(type);
