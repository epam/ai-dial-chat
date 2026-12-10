import { OrgUnitsStatus } from './types';
import type { UseOrgUnitsResult } from './useOrgUnits/useOrgUnits';

/** What {@link canUnpublishDirectly} reads from `useOrgUnits`. */
export type UnpublishDirectOrgUnits = Pick<
  UseOrgUnitsResult,
  'status' | 'canApprovePublicationsAt' | 'canCreatePublicFolderIn'
>;

/** Parameters of {@link canUnpublishDirectly}. */
export interface CanUnpublishDirectlyParams {
  /** Whether the host's `orgUnitsEnabled` feature flag is on. */
  isOrgUnitsEnabled: boolean;
  /** The result of `useOrgUnits` (the host usually shares one through a context). */
  orgUnits: UnpublishDirectOrgUnits;
  /** Plain public-relative folders the copy is being removed from. */
  folderPaths: readonly string[];
}

/**
 * Whether an unpublish from every given folder is approved in the same call, so
 * the host can say "removed" instead of "request submitted". Only while the flag
 * is on and the rights are `Ready`, and only when every folder lies inside an org
 * unit and passes `canApprovePublicationsAt` (which already counts DIAL admin
 * access). A plain public folder is never direct, even for an administrator,
 * because nothing can be published there directly either. An empty folder list is
 * never direct.
 * @param params - flag, org-unit result and folders
 */
export const canUnpublishDirectly = ({
  isOrgUnitsEnabled,
  orgUnits,
  folderPaths,
}: CanUnpublishDirectlyParams): boolean => {
  if (!isOrgUnitsEnabled || orgUnits.status !== OrgUnitsStatus.Ready) {
    return false;
  }
  if (folderPaths.length === 0) return false;
  return folderPaths.every(
    (folderPath) =>
      orgUnits.canCreatePublicFolderIn(folderPath) &&
      orgUnits.canApprovePublicationsAt(folderPath),
  );
};
