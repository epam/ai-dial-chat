import type { ResourceFoldersResponseDto } from '@epam/ai-dial-chat-api-client';
import { createMergedFolderLister } from '@epam/ai-dial-chat-hooks/catalog';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { useMemo } from 'react';
import { listFileFolders } from '../../server-api/files.api';
import { useUiFeature } from '../useUiFeature';

type FolderLister = (path: string) => Promise<ResourceFoldersResponseDto>;

/**
 * Owns the Save panel's File Manager folder listing, so
 * `ResourceSavePanelContainer` never imports `server-api`. Returns a lister
 * that merges the resource type's Personal folders with the user's File
 * Manager folders while the File Manager UI feature is on, and the type's
 * lister unchanged while it is off. The result is memoized on its inputs, so
 * `useResourceFolders` receives a stable listing function.
 */
export const useResourceSavePersonalFolders = (
  listPersonalFolders: FolderLister,
): FolderLister => {
  // File Manager folders join Personal only where the File Manager itself is reachable.
  const isFileManagerEnabled = useUiFeature(OverlayFeature.FileManager);

  return useMemo(
    () =>
      isFileManagerEnabled
        ? createMergedFolderLister([listPersonalFolders, listFileFolders])
        : listPersonalFolders,
    [isFileManagerEnabled, listPersonalFolders],
  );
};
