import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';
import { renderHook } from '@testing-library/react';
import { useState } from 'react';
import { type Mock, vi } from 'vitest';
import type { SharedRootMeta } from '../../dial-file-manager.model';
import type { DialFilesApi } from '../../dial-files-api';
import { DownloadDestinationType } from '../../download-destination';
import type { DownloadDestinationHandlers } from '../../download-destination';
import type { UseDialFileMutationsOptions } from '../useDialFileMutations';
import { useDialFileMutations } from '../useDialFileMutations';

/*
 * Shared fixtures of the `useDialFileMutations` specs: the bucket, a
 * `DialFilesApi` mock, a download destination, and a harness that renders the
 * public hook against component state for `folderPath`.
 */

export const BUCKET = 'test-bucket';

export const makeFilesApi = (): DialFilesApi =>
  ({
    listFiles: vi.fn(),
    listPublicFiles: vi.fn(),
    listSharedFiles: vi.fn(),
    listSharedByMe: vi.fn(),
    getFileMetadata: vi.fn(),
    uploadFile: vi.fn(),
    uploadArchive: vi.fn(),
    createFolder: vi.fn(),
    deleteFiles: vi.fn(),
    renameFiles: vi.fn().mockResolvedValue({ results: [] }),
    copyFiles: vi.fn(),
    moveFiles: vi.fn(),
    downloadFile: vi.fn(),
    downloadArchive: vi.fn(),
    revokeAccess: vi.fn(),
    discardShared: vi.fn(),
  }) as unknown as DialFilesApi;

export const makeDownloadDestination = (): DownloadDestinationHandlers => ({
  resolveDestination: vi
    .fn()
    .mockResolvedValue({ type: DownloadDestinationType.Blob }),
  triggerDownload: vi
    .fn()
    .mockImplementation((_response: Response, fallbackName: string) =>
      Promise.resolve(fallbackName),
    ),
});

export interface RenderMutationsOverrides extends Partial<
  Omit<UseDialFileMutationsOptions, 'folderPath'>
> {
  folderPath?: string;
}

export const renderMutations = (overrides: RenderMutationsOverrides = {}) => {
  const invalidateFolders: Mock<
    UseDialFileMutationsOptions['invalidateFolders']
  > = vi.fn();
  const bumpRetry: Mock<UseDialFileMutationsOptions['bumpRetry']> = vi.fn();
  const mergeCreatedFolder: Mock<
    UseDialFileMutationsOptions['mergeCreatedFolder']
  > = vi.fn();
  const onNotification: Mock<
    NonNullable<UseDialFileMutationsOptions['onNotification']>
  > = vi.fn();
  const onOperationSuccess: Mock<
    NonNullable<UseDialFileMutationsOptions['onOperationSuccess']>
  > = vi.fn();
  const sharedRootMetaRef = { current: new Map<string, SharedRootMeta>() };
  const filesApi = overrides.filesApi ?? makeFilesApi();
  const downloadDestination =
    overrides.downloadDestination ?? makeDownloadDestination();

  const { result } = renderHook(() => {
    const [folderPath, setFolderPath] = useState(overrides.folderPath ?? '');
    const mutations = useDialFileMutations({
      filesApi,
      bucket: BUCKET,
      rootLabel: 'My files',
      activeTab: DialFileManagerTabs.MyFiles,
      currentFolder: undefined,
      sharedRootMetaRef,
      listingPermissionsCache: new Map(),
      invalidateFolders,
      bumpRetry,
      mergeCreatedFolder,
      onNotification,
      onOperationSuccess,
      downloadDestination,
      ...overrides,
      folderPath,
      setFolderPath,
    });
    return { ...mutations, folderPath };
  });

  return {
    result,
    invalidateFolders,
    bumpRetry,
    mergeCreatedFolder,
    onNotification,
    onOperationSuccess,
    filesApi,
    downloadDestination,
  };
};
