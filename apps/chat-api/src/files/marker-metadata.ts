import { HIDDEN_FILE } from '../constants/dial.constants';
import { fileMetadataMatchesPath } from './file-metadata-match';

/** True only when DIAL returned metadata for this exact marker object. */
export const markerMetadataMatches = (
  data: unknown,
  bucket: string,
  markerPath: string,
): boolean => {
  if (data == null || typeof data !== 'object') return false;
  if ((data as { name?: string }).name !== HIDDEN_FILE) return false;

  return fileMetadataMatchesPath(data, bucket, markerPath);
};
