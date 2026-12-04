import { OrgUnitsStatus } from './types';
import type { UseOrgUnitsResult } from './useOrgUnits/useOrgUnits';

/** What {@link canUnpublishDirectly} reads from `useOrgUnits`. */
export type UnpublishDirectOrgUnits = Pick<
  UseOrgUnitsResult,
  'status' | 'hasAdminAccess' | 'canApprovePublicationsAt'
>;

/** Parameters of {@link canUnpublishDirectly}. */
export interface CanUnpublishDirectlyParams {
  /** Whether the host counts the user as an administrator (the chat's own admin rule). */
  isAdmin: boolean;
  /** Whether the host's `orgUnitsEnabled` feature flag is on. */
  isOrgUnitsEnabled: boolean;
  /** The result of `useOrgUnits` (the host usually shares one through a context). */
  orgUnits: UnpublishDirectOrgUnits;
  /** Plain public-relative folders the copy is being removed from. */
  folderPaths: readonly string[];
}

/**
 * Whether an unpublish from every given folder is approved in the same call, so
 * the host can say "removed" instead of "request submitted". `true` for an
 * administrator, otherwise only while the flag is on, the rights are `Ready`
 * and every folder passes DIAL admin access or `canApprovePublicationsAt`.
 * An empty folder list is never direct for a non-administrator.
 * @param params - admin rule, flag, org-unit result and folders
 */
export const canUnpublishDirectly = ({
  isAdmin,
  isOrgUnitsEnabled,
  orgUnits,
  folderPaths,
}: CanUnpublishDirectlyParams): boolean => {
  if (isAdmin) return true;
  if (!isOrgUnitsEnabled || orgUnits.status !== OrgUnitsStatus.Ready) {
    return false;
  }
  if (folderPaths.length === 0) return false;
  return folderPaths.every(
    (folderPath) =>
      orgUnits.hasAdminAccess || orgUnits.canApprovePublicationsAt(folderPath),
  );
};
