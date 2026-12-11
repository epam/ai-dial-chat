import { listApplicationFolders } from '../../server-api/applications';

/**
 * The Save panel's Personal folder lister for applications, so the
 * application editor page never imports `server-api`. Stable.
 */
export const useApplicationFolderLister = (): typeof listApplicationFolders =>
  listApplicationFolders;
