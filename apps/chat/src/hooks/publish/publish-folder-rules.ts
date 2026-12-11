import { getPublishRules } from '../../server-api/publish-rules.api';

/** Reads the access rules DIAL Core stores on a publish folder, for the publish flows' `onFetchExistingRules`. */
export const fetchPublishFolderRules = (folderPath: string[]) =>
  getPublishRules(folderPath.join('/'));
