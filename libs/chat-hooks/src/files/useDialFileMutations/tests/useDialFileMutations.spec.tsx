import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SharedRootMeta } from '../../dial-file-manager.model';
import type { UseDialFileMutationsOptions } from '../useDialFileMutations';
import { useDialFileMutations } from '../useDialFileMutations';
import {
  BUCKET,
  makeDownloadDestination,
  makeFilesApi,
} from './dial-file-mutations-harness';

/* Hoisted once, so every option keeps its identity across re-renders. */
const makeStableOptions = (): UseDialFileMutationsOptions => ({
  filesApi: makeFilesApi(),
  bucket: BUCKET,
  rootLabel: 'My files',
  activeTab: DialFileManagerTabs.MyFiles,
  folderPath: '',
  currentFolder: undefined,
  sharedRootMetaRef: { current: new Map<string, SharedRootMeta>() },
  listingPermissionsCache: new Map(),
  invalidateFolders: vi.fn(),
  bumpRetry: vi.fn(),
  mergeCreatedFolder: vi.fn(),
  setFolderPath: vi.fn(),
  onNotification: vi.fn(),
  onOperationSuccess: vi.fn(),
  downloadDestination: makeDownloadDestination(),
  forbiddenSymbolsRegExp: /[:]/,
});

describe('useDialFileMutations', () => {
  it('returns exactly the 18 documented fields', () => {
    const options = makeStableOptions();
    const { result } = renderHook(() => useDialFileMutations(options));

    expect(Object.keys(result.current).sort()).toEqual(
      [
        'cancelAllDownloads',
        'cancelCopyMove',
        'cancelDownloadFile',
        'clearDownloadBatch',
        'downloadBatchState',
        'isCopying',
        'isCreatingFolder',
        'isDeleting',
        'isDownloading',
        'isMoving',
        'isRenaming',
        'onCopyFiles',
        'onCreateFolder',
        'onCreateFolderValidate',
        'onDeleteFiles',
        'onDownloadFiles',
        'onMoveToFiles',
        'onRenameValidate',
      ].sort(),
    );
  });

  it('returns a new object whose callbacks keep their identity across a re-render with unchanged options', () => {
    const options = makeStableOptions();
    const { result, rerender } = renderHook(() =>
      useDialFileMutations(options),
    );
    const first = result.current;

    rerender();

    // A fresh result object per render, as before the split (design D4).
    expect(result.current).not.toBe(first);

    const functionKeys = Object.keys(first).filter(
      (key) => typeof first[key as keyof typeof first] === 'function',
    ) as (keyof typeof first)[];
    expect(functionKeys).toHaveLength(11);
    for (const key of functionKeys) {
      expect(result.current[key]).toBe(first[key]);
    }
  });
});
