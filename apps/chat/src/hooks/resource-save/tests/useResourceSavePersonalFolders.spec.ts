import type { ResourceFoldersResponseDto } from '@epam/ai-dial-chat-api-client';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listFileFolders } from '../../../server-api/files.api';
import { useUiFeature } from '../../useUiFeature';
import { useResourceSavePersonalFolders } from '../useResourceSavePersonalFolders';

vi.mock('../../../server-api/files.api', () => ({
  listFileFolders: vi.fn(),
}));
vi.mock('../../useUiFeature', () => ({
  useUiFeature: vi.fn(),
}));

const typeFolders: ResourceFoldersResponseDto = {
  folders: [{ name: 'prompts-folder', path: 'team/prompts-folder' }],
};
const fileFolders: ResourceFoldersResponseDto = {
  folders: [{ name: 'files-folder', path: 'team/files-folder' }],
};

describe('useResourceSavePersonalFolders', () => {
  const listPersonalFolders = vi.fn(async () => typeFolders);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listFileFolders).mockResolvedValue(fileFolders);
  });

  it('returns the type lister unchanged while the File Manager is off', () => {
    vi.mocked(useUiFeature).mockReturnValue(false);

    const { result } = renderHook(() =>
      useResourceSavePersonalFolders(listPersonalFolders),
    );

    expect(useUiFeature).toHaveBeenCalledWith(OverlayFeature.FileManager);
    expect(result.current).toBe(listPersonalFolders);
  });

  it('lists the type and File Manager folders of a level while the File Manager is on', async () => {
    vi.mocked(useUiFeature).mockReturnValue(true);

    const { result } = renderHook(() =>
      useResourceSavePersonalFolders(listPersonalFolders),
    );
    const response = await result.current('team');

    expect(listPersonalFolders).toHaveBeenCalledWith('team');
    expect(listFileFolders).toHaveBeenCalledWith('team');
    expect(response.folders.map((folder) => folder.name)).toEqual([
      'files-folder',
      'prompts-folder',
    ]);
  });

  it('keeps the merged lister identical across a re-render with the same inputs', () => {
    vi.mocked(useUiFeature).mockReturnValue(true);

    const { result, rerender } = renderHook(() =>
      useResourceSavePersonalFolders(listPersonalFolders),
    );
    const first = result.current;
    rerender();

    expect(result.current).toBe(first);
  });
});
