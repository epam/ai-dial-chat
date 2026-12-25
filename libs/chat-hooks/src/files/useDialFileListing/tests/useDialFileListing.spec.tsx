import type { ListFilesItemDto } from '@epam/ai-dial-chat-api-client';
import { ListFilesItemDtoNodeTypeEnum } from '@epam/ai-dial-chat-api-client';
import { DialFileManagerTabs } from '@epam/ai-dial-react-file-manager';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act, renderHook, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileManagerNotificationReason } from '../../dial-file-manager.types';
import type { DialFilesApi } from '../../dial-files-api';
import type {
  UseDialFileListingOptions,
  UseDialFileListingResult,
} from '../useDialFileListing';
import { useDialFileListing } from '../useDialFileListing';

const makeFilesApi = (overrides: Partial<DialFilesApi> = {}): DialFilesApi =>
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
    renameFiles: vi.fn(),
    copyFiles: vi.fn(),
    moveFiles: vi.fn(),
    downloadFile: vi.fn(),
    downloadArchive: vi.fn(),
    revokeAccess: vi.fn(),
    discardShared: vi.fn(),
    ...overrides,
  }) as DialFilesApi;

const BUCKET = 'test-bucket';
const OWNER_BUCKET = 'owner-bucket';

const emptySharedListResponse = { bucket: '', path: '', items: [] };
const emptyPublicListResponse = { bucket: 'public', path: '', items: [] };
const emptySharedByMeResponse = { bucket: BUCKET, path: '', items: [] };

let filesApi: DialFilesApi;

const renderListing = (overrides: Partial<UseDialFileListingOptions> = {}) =>
  renderHook(() =>
    useDialFileListing({
      filesApi,
      bucket: BUCKET,
      rootLabel: 'My files',
      activeTab: DialFileManagerTabs.MyFiles,
      ...overrides,
    }),
  );

describe('useDialFileListing', () => {
  beforeEach(() => {
    filesApi = makeFilesApi();
    vi.mocked(filesApi.listFiles).mockResolvedValue({
      bucket: BUCKET,
      path: '',
      items: [],
      nextToken: undefined,
    });
    vi.mocked(filesApi.listSharedFiles).mockResolvedValue(
      emptySharedListResponse,
    );
    vi.mocked(filesApi.listPublicFiles).mockResolvedValue(
      emptyPublicListResponse,
    );
    vi.mocked(filesApi.listSharedByMe).mockResolvedValue(
      emptySharedByMeResponse,
    );
  });

  it('switching tabs resets folderPath to root and clears the listing cache', async () => {
    vi.mocked(filesApi.listFiles).mockResolvedValue({
      bucket: BUCKET,
      path: 'reports/',
      items: [],
      permissions: ['READ', 'WRITE'],
    });

    const { result, rerender } = renderHook(
      ({ tab }: { tab: DialFileManagerTabs }) =>
        useDialFileListing({
          filesApi,
          bucket: BUCKET,
          rootLabel: 'My files',
          activeTab: tab,
        }),
      { initialProps: { tab: DialFileManagerTabs.MyFiles } },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.onPathChange('/My files/reports/'));
    await waitFor(() => expect(result.current.path).toBe('/My files/reports/'));

    vi.mocked(filesApi.listPublicFiles).mockClear();

    rerender({ tab: DialFileManagerTabs.Organization });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.path).toBe('/My files');
    expect(filesApi.listPublicFiles).toHaveBeenCalled();
  });

  describe('isActive', () => {
    it('issues no request and reports not loading while inactive', async () => {
      const { result } = renderListing({ isActive: false });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(filesApi.listFiles).not.toHaveBeenCalled();
      expect(filesApi.listSharedByMe).not.toHaveBeenCalled();
      expect(result.current.items).toHaveLength(1);
      expect(result.current.items[0].path).toBe('/My files');
    });

    it('loads the root once when it becomes active', async () => {
      const { result, rerender } = renderHook(
        ({ isActive }: { isActive: boolean }) =>
          useDialFileListing({
            filesApi,
            bucket: BUCKET,
            rootLabel: 'My files',
            activeTab: DialFileManagerTabs.MyFiles,
            isActive,
          }),
        { initialProps: { isActive: false } },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(filesApi.listFiles).not.toHaveBeenCalled();

      rerender({ isActive: true });

      await waitFor(() => expect(filesApi.listFiles).toHaveBeenCalledOnce());
      expect(filesApi.listFiles).toHaveBeenCalledWith(
        expect.objectContaining({ bucket: BUCKET, path: '' }),
      );
    });

    it('commits the activating render as loading, before the listing effect runs', async () => {
      const committed: { isActive: boolean; isLoading: boolean }[] = [];
      const { rerender } = renderHook(
        ({ isActive }: { isActive: boolean }) => {
          const listing = useDialFileListing({
            filesApi,
            bucket: BUCKET,
            rootLabel: 'My files',
            activeTab: DialFileManagerTabs.MyFiles,
            isActive,
          });
          /* A layout effect sees each committed value before the hook's own passive effects run. */
          useLayoutEffect(() => {
            committed.push({ isActive, isLoading: listing.isLoading });
          });
          return listing;
        },
        { initialProps: { isActive: false } },
      );
      rerender({ isActive: true });

      expect(committed).toContainEqual({ isActive: true, isLoading: true });
      expect(committed).not.toContainEqual({
        isActive: true,
        isLoading: false,
      });
      await waitFor(() => expect(filesApi.listFiles).toHaveBeenCalledOnce());
    });

    it('ignores folder expansion while inactive', async () => {
      const { result } = renderListing({ isActive: false });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      act(() =>
        result.current.onExpandedPathsChange(new Set(['/My files/reports'])),
      );

      expect(filesApi.listFiles).not.toHaveBeenCalled();
      expect(result.current.expandedPaths.size).toBe(0);
    });
  });

  describe('sessionKey', () => {
    it('resets navigation and cache when the session key changes', async () => {
      const { result, rerender } = renderHook(
        ({ sessionKey }: { sessionKey: string }) =>
          useDialFileListing({
            filesApi,
            bucket: BUCKET,
            rootLabel: 'My files',
            activeTab: DialFileManagerTabs.MyFiles,
            sessionKey,
          }),
        { initialProps: { sessionKey: 'all' } },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      act(() => result.current.onPathChange('/My files/reports/'));
      await waitFor(() =>
        expect(result.current.path).toBe('/My files/reports/'),
      );
      act(() =>
        result.current.onExpandedPathsChange(new Set(['/My files/reports'])),
      );
      await waitFor(() => expect(result.current.expandedPaths.size).toBe(1));

      rerender({ sessionKey: 'my_files' });

      await waitFor(() => expect(result.current.path).toBe('/My files'));
      expect(result.current.expandedPaths.size).toBe(0);
      expect(result.current.cache.has('reports/')).toBe(false);
    });

    it('reloads the root listing when the session key changes while at the root', async () => {
      const rootItem: ListFilesItemDto = {
        name: 'reports',
        path: `${BUCKET}/reports/`,
        folderId: `${BUCKET}:`,
        nodeType: ListFilesItemDtoNodeTypeEnum.Folder,
        bucket: BUCKET,
      };
      vi.mocked(filesApi.listFiles).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: [rootItem],
      });
      const { result, rerender } = renderHook(
        ({ sessionKey }: { sessionKey: string }) =>
          useDialFileListing({
            filesApi,
            bucket: BUCKET,
            rootLabel: 'My files',
            activeTab: DialFileManagerTabs.MyFiles,
            sessionKey,
          }),
        { initialProps: { sessionKey: 'all' } },
      );
      await waitFor(() => expect(result.current.cache.has('')).toBe(true));
      vi.mocked(filesApi.listFiles).mockClear();

      rerender({ sessionKey: 'my_files' });

      await waitFor(() => expect(filesApi.listFiles).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(result.current.items[0].items).toHaveLength(1),
      );
      expect(result.current.isLoading).toBe(false);
    });

    it('keeps navigation when re-rendered with the same session key', async () => {
      const { result, rerender } = renderHook(
        ({ sessionKey }: { sessionKey: string }) =>
          useDialFileListing({
            filesApi,
            bucket: BUCKET,
            rootLabel: 'My files',
            activeTab: DialFileManagerTabs.MyFiles,
            sessionKey,
          }),
        { initialProps: { sessionKey: 'all' } },
      );
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      act(() => result.current.onPathChange('/My files/reports/'));
      await waitFor(() =>
        expect(result.current.path).toBe('/My files/reports/'),
      );

      rerender({ sessionKey: 'all' });

      expect(result.current.path).toBe('/My files/reports/');
      expect(result.current.cache.has('')).toBe(true);
    });
  });

  it('falls back to the parent folder when the current folder 404s (e.g. emptied and removed)', async () => {
    vi.mocked(filesApi.listFiles).mockImplementation((query) => {
      if (query.path === 'reports/') {
        return Promise.reject(
          Object.assign(new Error('Not Found'), {
            response: { status: 404, json: () => Promise.resolve({}) },
          }),
        );
      }
      return Promise.resolve({
        bucket: BUCKET,
        path: '',
        items: [],
        nextToken: undefined,
      });
    });

    const { result } = renderListing();
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => result.current.onPathChange('/My files/reports/'));

    await waitFor(() => expect(result.current.folderPath).toBe(''));
    expect(result.current.error).toBeNull();
    expect(result.current.path).toBe('/My files');
  });

  describe('onSearchFiles', () => {
    it('debounces search and calls listFiles only once after 300ms', async () => {
      vi.mocked(filesApi.listFiles).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: [
          {
            name: 'report.pdf',
            path: 'report.pdf',
            folderId: `${BUCKET}:`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: BUCKET,
          },
        ],
        nextToken: undefined,
      });

      const { result } = renderListing();
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      const initialCallCount = vi.mocked(filesApi.listFiles).mock.calls.length;

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'rep'));
        act(() => result.current.onSearchFiles('/', 'repo'));
        act(() => result.current.onSearchFiles('/', 'repor'));

        expect(filesApi.listFiles).toHaveBeenCalledTimes(initialCallCount);

        act(() => {
          vi.advanceTimersByTime(300);
        });
        await act(() => Promise.resolve());

        expect(filesApi.listFiles).toHaveBeenCalledTimes(initialCallCount + 1);
        const lastCall = vi.mocked(filesApi.listFiles).mock.calls[
          vi.mocked(filesApi.listFiles).mock.calls.length - 1
        ][0];
        expect(lastCall).toMatchObject({ recursive: true });
        expect(result.current.searchResults).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('re-runs the active search on bumpRetry so a deleted file leaves the results', async () => {
      const reportItem = {
        name: 'report.pdf',
        path: 'report.pdf',
        folderId: `${BUCKET}:`,
        nodeType: ListFilesItemDtoNodeTypeEnum.Item,
        bucket: BUCKET,
      };
      vi.mocked(filesApi.listFiles).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: [reportItem],
        nextToken: undefined,
      });

      const { result } = renderListing();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'report'));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        await act(() => Promise.resolve());
        expect(result.current.searchResults).toHaveLength(1);

        vi.mocked(filesApi.listFiles).mockResolvedValue({
          bucket: BUCKET,
          path: '',
          items: [],
          nextToken: undefined,
        });
        act(() => result.current.bumpRetry());
        await act(() => Promise.resolve());

        expect(result.current.searchResults).toEqual([]);
        expect(result.current.isSearching).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the shown results when a refresh after bumpRetry fails', async () => {
      vi.mocked(filesApi.listFiles).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: [
          {
            name: 'report.pdf',
            path: 'report.pdf',
            folderId: `${BUCKET}:`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: BUCKET,
          },
        ],
        nextToken: undefined,
      });

      const { result } = renderListing();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'report'));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        await act(() => Promise.resolve());

        vi.mocked(filesApi.listFiles).mockRejectedValue(new Error('boom'));
        act(() => result.current.bumpRetry());
        await act(() => Promise.resolve());

        expect(result.current.searchResults).toHaveLength(1);
        expect(result.current.isSearching).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not run a search on bumpRetry when none is active', async () => {
      const { result } = renderListing();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      act(() => result.current.bumpRetry());
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      const recursiveCalls = vi
        .mocked(filesApi.listFiles)
        .mock.calls.filter(([params]) => params.recursive === true);
      expect(recursiveCalls).toHaveLength(0);
      expect(result.current.searchResults).toBeNull();
    });

    describe('bumpRetry re-runs only the current search', () => {
      const reportResponse = {
        bucket: BUCKET,
        path: '',
        items: [
          {
            name: 'report.pdf',
            path: 'report.pdf',
            folderId: `${BUCKET}:`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: BUCKET,
          },
        ],
        nextToken: undefined,
      };

      const countRecursiveCalls = (): number =>
        vi
          .mocked(filesApi.listFiles)
          .mock.calls.filter(([params]) => params.recursive === true).length;

      /**
       * Starts a search on the current listing and waits for its results.
       * @param search - returns the hook's current result
       */
      const runSearch = async (
        search: () => UseDialFileListingResult,
      ): Promise<void> => {
        vi.useFakeTimers();
        try {
          act(() => search().onSearchFiles('/', 'report'));
          act(() => {
            vi.advanceTimersByTime(300);
          });
          await act(() => Promise.resolve());
        } finally {
          vi.useRealTimers();
        }
        expect(search().searchResults).toHaveLength(1);
      };

      beforeEach(() => {
        vi.mocked(filesApi.listFiles).mockResolvedValue(reportResponse);
      });

      it('ends the search when the folder changes', async () => {
        const { result } = renderListing();
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await runSearch(() => result.current);

        act(() => result.current.onPathChange('/My files/reports/'));
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        const callsBefore = countRecursiveCalls();
        act(() => result.current.bumpRetry());
        await waitFor(() => expect(result.current.isLoading).toBe(false));

        expect(countRecursiveCalls()).toBe(callsBefore);
        expect(result.current.searchResults).toBeNull();
      });

      it('ends the search when the hook becomes inactive', async () => {
        const { result, rerender } = renderHook(
          ({ isActive }: { isActive: boolean }) =>
            useDialFileListing({
              filesApi,
              bucket: BUCKET,
              rootLabel: 'My files',
              activeTab: DialFileManagerTabs.MyFiles,
              isActive,
            }),
          { initialProps: { isActive: true } },
        );
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await runSearch(() => result.current);

        rerender({ isActive: false });
        const callsBefore = countRecursiveCalls();
        act(() => result.current.bumpRetry());
        await act(() => Promise.resolve());

        expect(countRecursiveCalls()).toBe(callsBefore);
        expect(result.current.searchResults).toBeNull();
      });

      it('ends the search on unmount', async () => {
        const { result, unmount } = renderListing();
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        await runSearch(() => result.current);

        const { bumpRetry } = result.current;
        unmount();
        const callsBefore = countRecursiveCalls();
        bumpRetry();
        await Promise.resolve();

        expect(countRecursiveCalls()).toBe(callsBefore);
      });

      it('refreshes the current tab search when a mutation from the previous tab settles', async () => {
        const { result, rerender } = renderHook(
          ({ tab }: { tab: DialFileManagerTabs }) =>
            useDialFileListing({
              filesApi,
              bucket: BUCKET,
              rootLabel: 'My files',
              activeTab: tab,
            }),
          { initialProps: { tab: DialFileManagerTabs.MyFiles } },
        );
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        const myFilesBumpRetry = result.current.bumpRetry;

        rerender({ tab: DialFileManagerTabs.Organization });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        vi.mocked(filesApi.listPublicFiles).mockResolvedValue({
          ...emptyPublicListResponse,
          items: [
            {
              name: 'policy.pdf',
              path: 'policy.pdf',
              folderId: 'public:',
              nodeType: ListFilesItemDtoNodeTypeEnum.Item,
              bucket: 'public',
            },
          ],
        });
        await runSearch(() => result.current);
        const callsBefore = countRecursiveCalls();

        act(() => myFilesBumpRetry());
        await waitFor(() => expect(result.current.isSearching).toBe(false));

        expect(countRecursiveCalls()).toBe(callsBefore);
        expect(result.current.searchResults?.map((file) => file.name)).toEqual([
          'policy.pdf',
        ]);
      });
    });

    it('reports FolderLoadFailed when a refresh after bumpRetry fails', async () => {
      vi.mocked(filesApi.listFiles).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: [
          {
            name: 'report.pdf',
            path: 'report.pdf',
            folderId: `${BUCKET}:`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: BUCKET,
          },
        ],
        nextToken: undefined,
      });
      const onNotification = vi.fn();
      const { result } = renderListing({ onNotification });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'report'));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        await act(() => Promise.resolve());
        expect(onNotification).not.toHaveBeenCalled();

        vi.mocked(filesApi.listFiles).mockRejectedValue(new Error('boom'));
        act(() => result.current.bumpRetry());
        await act(() => Promise.resolve());

        expect(onNotification).toHaveBeenCalledWith({
          variant: NotificationVariant.Error,
          reason: FileManagerNotificationReason.FolderLoadFailed,
        });
        expect(result.current.searchResults).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('drops unshared root items from a Shared root search', async () => {
      vi.mocked(filesApi.listSharedFiles).mockResolvedValue({
        bucket: '',
        path: '',
        items: [
          {
            name: 'team-docs',
            path: `files/${OWNER_BUCKET}/team-docs/`,
            folderId: `${OWNER_BUCKET}:files/${OWNER_BUCKET}/team-docs/`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Folder,
            bucket: OWNER_BUCKET,
          },
          {
            name: 'plan.pdf',
            path: `files/${OWNER_BUCKET}/plan.pdf`,
            folderId: `${OWNER_BUCKET}:files/${OWNER_BUCKET}/`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: OWNER_BUCKET,
          },
        ],
      });
      const { result } = renderListing({
        activeTab: DialFileManagerTabs.Shared,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'p'));
        act(() => {
          vi.advanceTimersByTime(300);
        });
      } finally {
        vi.useRealTimers();
      }
      expect(result.current.searchResults).toHaveLength(2);

      act(() => result.current.removeSharedRootItems(['plan.pdf']));

      expect(result.current.searchResults?.map((file) => file.name)).toEqual([
        'team-docs',
      ]);
    });

    describe('refresh while the first search is still in flight', () => {
      type ListFilesResponse = Awaited<ReturnType<DialFilesApi['listFiles']>>;

      const makeListResponse = (names: string[]): ListFilesResponse => ({
        bucket: BUCKET,
        path: '',
        items: names.map((name) => ({
          name,
          path: name,
          folderId: `${BUCKET}:`,
          nodeType: ListFilesItemDtoNodeTypeEnum.Item,
          bucket: BUCKET,
        })),
        nextToken: undefined,
      });

      /** Starts a search whose first recursive request stays pending, then calls `bumpRetry`. */
      const startSearchAndRefresh = async (
        refreshResponse: () => Promise<ListFilesResponse>,
      ) => {
        let resolveFirst!: (value: ListFilesResponse) => void;
        let recursiveCallCount = 0;
        vi.mocked(filesApi.listFiles).mockImplementation((params) => {
          if (params.recursive !== true) {
            return Promise.resolve(makeListResponse([]));
          }
          recursiveCallCount += 1;
          if (recursiveCallCount === 1) {
            return new Promise<ListFilesResponse>((resolve) => {
              resolveFirst = resolve;
            });
          }
          return refreshResponse();
        });

        const { result } = renderListing();
        await waitFor(() => expect(result.current.isLoading).toBe(false));

        act(() => result.current.onSearchFiles('/', 'pdf'));
        await act(async () => {
          await vi.advanceTimersByTimeAsync(300);
        });
        act(() => result.current.bumpRetry());
        await act(async () => {
          await vi.advanceTimersByTimeAsync(0);
        });

        return { result, resolveFirst };
      };

      it('does not let the slower first search overwrite the refreshed results', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        try {
          const { result, resolveFirst } = await startSearchAndRefresh(() =>
            Promise.resolve(makeListResponse(['fresh.pdf'])),
          );
          expect(result.current.searchResults?.map((r) => r.name)).toEqual([
            'fresh.pdf',
          ]);

          await act(async () => {
            resolveFirst(makeListResponse(['stale.pdf']));
            await vi.advanceTimersByTimeAsync(0);
          });

          expect(result.current.searchResults?.map((r) => r.name)).toEqual([
            'fresh.pdf',
          ]);
        } finally {
          vi.useRealTimers();
        }
      });

      it('shows an empty list when the refresh fails before any result was shown', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        try {
          const { result } = await startSearchAndRefresh(() =>
            Promise.reject(new Error('boom')),
          );

          expect(result.current.searchResults).toEqual([]);
          expect(result.current.isSearching).toBe(false);
        } finally {
          vi.useRealTimers();
        }
      });
    });

    it('cancels in-flight search when a second query arrives before the first resolves', async () => {
      const { result } = renderListing();
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      const initialCallCount = vi.mocked(filesApi.listFiles).mock.calls.length;

      let resolveFirst!: (value: {
        bucket: string;
        path: string;
        items: ListFilesItemDto[];
        nextToken: undefined;
      }) => void;
      const firstPromise = new Promise<{
        bucket: string;
        path: string;
        items: ListFilesItemDto[];
        nextToken: undefined;
      }>((res) => {
        resolveFirst = res;
      });
      vi.mocked(filesApi.listFiles)
        .mockReturnValueOnce(firstPromise)
        .mockResolvedValue({
          bucket: BUCKET,
          path: '',
          items: [],
          nextToken: undefined,
        });

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'first'));
        act(() => {
          vi.advanceTimersByTime(300);
        });

        act(() => result.current.onSearchFiles('/', 'second'));
        act(() => {
          vi.advanceTimersByTime(300);
        });

        // Flush second fetch (empty result)
        await act(() => Promise.resolve());

        expect(filesApi.listFiles).toHaveBeenCalledTimes(initialCallCount + 2);
        expect(result.current.isSearching).toBe(false);

        // Resolve the stale first fetch — its result should be ignored
        resolveFirst({
          bucket: BUCKET,
          path: '',
          items: [
            {
              name: 'first-only.pdf',
              path: 'first-only.pdf',
              folderId: `${BUCKET}:`,
              nodeType: ListFilesItemDtoNodeTypeEnum.Item,
              bucket: BUCKET,
            },
          ],
          nextToken: undefined,
        });
        await act(() => Promise.resolve());

        expect(
          result.current.searchResults?.some(
            (r) => r.name === 'first-only.pdf',
          ),
        ).toBe(false);
      } finally {
        vi.useRealTimers();
      }
    });

    it('returns the unfiltered recursive listing so a replacement query can still match', async () => {
      vi.mocked(filesApi.listFiles).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: ['A.svg', 'B.svg'].map((name) => ({
          name,
          path: name,
          folderId: `${BUCKET}:`,
          nodeType: ListFilesItemDtoNodeTypeEnum.Item,
          bucket: BUCKET,
        })),
        nextToken: undefined,
      });

      const { result } = renderListing();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'A.svg'));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        await act(() => Promise.resolve());

        expect(result.current.searchResults?.map((r) => r.name)).toEqual([
          'A.svg',
          'B.svg',
        ]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('reconstructs virtual path for a nested file returned by search', async () => {
      const nestedItem: ListFilesItemDto = {
        name: 'summary.pdf',
        path: 'reports/q1/summary.pdf',
        url: `files/${BUCKET}/reports/q1/summary.pdf`,
        folderId: `${BUCKET}:reports/q1/`,
        nodeType: ListFilesItemDtoNodeTypeEnum.Item,
        bucket: BUCKET,
      };
      vi.mocked(filesApi.listFiles).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: [nestedItem],
        nextToken: undefined,
      });

      const { result } = renderListing();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'summary'));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        await act(() => Promise.resolve());

        const found = result.current.searchResults?.find(
          (r) => r.name === 'summary.pdf',
        );
        expect(found).toBeDefined();
        expect(found?.path).toBe('/My files/reports/q1/summary.pdf');
        expect(found?.parentPath).toBe('/My files/reports/q1');
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('isPublicFolderVisible', () => {
    const ORG = 'Organization';
    /* `Shared` and everything under it is a plain public folder. */
    const isPublicFolderVisible = vi.fn(
      (publicPath: string) => !publicPath.startsWith('Shared'),
    );
    const publicItem = (
      relativePath: string,
      nodeType: ListFilesItemDtoNodeTypeEnum = ListFilesItemDtoNodeTypeEnum.Folder,
    ): ListFilesItemDto => {
      const name = relativePath.replace(/\/$/, '').split('/').at(-1) ?? '';
      return {
        name,
        path: `files/public/${relativePath}`,
        url: `files/public/${relativePath}`,
        folderId: 'public:',
        nodeType,
        bucket: 'public',
      };
    };
    const renderOrganization = (
      overrides: Partial<UseDialFileListingOptions> = {},
    ) =>
      renderListing({
        rootLabel: ORG,
        activeTab: DialFileManagerTabs.Organization,
        isPublicFolderVisible,
        ...overrides,
      });
    const rootNames = (items: { items?: { name: string }[] }[]) =>
      items[0]?.items?.map((file) => file.name);

    beforeEach(() => {
      vi.mocked(filesApi.listPublicFiles).mockResolvedValue({
        bucket: 'public',
        path: '',
        items: [
          publicItem('Acme/'),
          publicItem('Shared/'),
          publicItem('root.txt', ListFilesItemDtoNodeTypeEnum.Item),
        ],
      });
    });

    it('drops a hidden public folder and keeps files and visible folders', async () => {
      const { result } = renderOrganization();

      await waitFor(() =>
        expect(rootNames(result.current.items)).toEqual(
          expect.arrayContaining(['Acme', 'root.txt']),
        ),
      );
      expect(rootNames(result.current.items)).not.toContain('Shared');
      expect(isPublicFolderVisible).toHaveBeenCalledWith('Shared');
    });

    it('lists every folder of another tab', async () => {
      vi.mocked(filesApi.listFiles).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: [
          {
            name: 'Shared',
            path: 'Shared/',
            folderId: `${BUCKET}:`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Folder,
            bucket: BUCKET,
          },
        ],
        nextToken: undefined,
      });

      const { result } = renderListing({ isPublicFolderVisible });

      await waitFor(() =>
        expect(rootNames(result.current.items)).toEqual(['Shared']),
      );
    });

    it('shows the root instead of a current folder inside a hidden one', async () => {
      const { result } = renderOrganization();
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      act(() => result.current.onPathChange(`/${ORG}/Shared/Reports`));

      expect(result.current.folderPath).toBe('');
      expect(result.current.path).toBe(`/${ORG}`);
    });

    it('drops search results inside a hidden folder', async () => {
      const { result } = renderOrganization();
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      vi.mocked(filesApi.listPublicFiles).mockResolvedValue({
        bucket: 'public',
        path: '',
        items: [
          publicItem('Acme/report.pdf', ListFilesItemDtoNodeTypeEnum.Item),
          publicItem('Shared/report.pdf', ListFilesItemDtoNodeTypeEnum.Item),
          publicItem('Shared/Old/'),
        ],
      });

      vi.useFakeTimers();
      try {
        act(() => result.current.onSearchFiles('/', 'report'));
        act(() => {
          vi.advanceTimersByTime(300);
        });
        await act(() => Promise.resolve());

        expect(result.current.searchResults?.map((r) => r.path)).toEqual([
          `/${ORG}/Acme/report.pdf`,
        ]);
      } finally {
        vi.useRealTimers();
      }
    });

    it('lists every public folder without the rule', async () => {
      const { result } = renderOrganization({
        isPublicFolderVisible: undefined,
      });

      await waitFor(() =>
        expect(rootNames(result.current.items)).toContain('Shared'),
      );
    });
  });

  describe('sharedWithMeIds', () => {
    const sharedRootItem: ListFilesItemDto = {
      name: 'team-docs',
      path: `files/${OWNER_BUCKET}/team-docs/`,
      folderId: `${OWNER_BUCKET}:files/${OWNER_BUCKET}/team-docs/`,
      nodeType: ListFilesItemDtoNodeTypeEnum.Folder,
      bucket: OWNER_BUCKET,
      permissions: ['READ', 'WRITE'],
      author: 'Owner User',
    };

    it('is populated with virtual DialFile paths matching root Shared listing items', async () => {
      vi.mocked(filesApi.listSharedFiles).mockResolvedValue({
        bucket: '',
        path: '',
        items: [sharedRootItem],
      });

      const { result } = renderListing({
        activeTab: DialFileManagerTabs.Shared,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      expect(result.current.sharedWithMeIds).toEqual(['/My files/team-docs/']);
    });

    it('is undefined on MyFiles tab', async () => {
      const { result } = renderListing({
        activeTab: DialFileManagerTabs.MyFiles,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.sharedWithMeIds).toBeUndefined();
    });

    it('is undefined on Organization tab', async () => {
      const { result } = renderListing({
        activeTab: DialFileManagerTabs.Organization,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.sharedWithMeIds).toBeUndefined();
    });

    it('matches the actual root item virtual path exposed via items', async () => {
      vi.mocked(filesApi.listSharedFiles).mockResolvedValue({
        bucket: '',
        path: '',
        items: [sharedRootItem],
      });

      const { result } = renderListing({
        activeTab: DialFileManagerTabs.Shared,
        rootLabel: 'Shared with me',
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      const rootFolder = result.current.items[0];
      const teamDocsNode = rootFolder.items?.find(
        (i) => i.name === 'team-docs',
      );
      expect(teamDocsNode).toBeDefined();
      expect(result.current.sharedWithMeIds).toEqual([teamDocsNode?.path]);
    });
  });

  describe('sharedByMePaths', () => {
    it('is populated with virtual DialFile paths matching listSharedByMe items', async () => {
      vi.mocked(filesApi.listSharedByMe).mockResolvedValue({
        bucket: BUCKET,
        path: '',
        items: [
          {
            name: 'a.pdf',
            path: `files/${BUCKET}/a.pdf`,
            folderId: `${BUCKET}:`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: BUCKET,
          },
          {
            name: 'nested.pdf',
            path: `files/${BUCKET}/reports/2024/nested.pdf`,
            folderId: `${BUCKET}:`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: BUCKET,
          },
          {
            name: 'shared-folder',
            path: `files/${BUCKET}/shared-folder/`,
            folderId: `${BUCKET}:`,
            nodeType: ListFilesItemDtoNodeTypeEnum.Folder,
            bucket: BUCKET,
          },
        ],
      });

      const { result } = renderListing({
        activeTab: DialFileManagerTabs.MyFiles,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      await waitFor(() => expect(result.current.sharedByMePaths.size).toBe(3));

      expect(result.current.sharedByMePaths).toEqual(
        new Set([
          '/My files/a.pdf',
          '/My files/reports/2024/nested.pdf',
          '/My files/shared-folder/',
        ]),
      );
    });

    it('is empty on the Shared tab', async () => {
      const { result } = renderListing({
        activeTab: DialFileManagerTabs.Shared,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.sharedByMePaths.size).toBe(0);
      expect(filesApi.listSharedByMe).not.toHaveBeenCalled();
    });

    it('is empty on the Organization tab', async () => {
      const { result } = renderListing({
        activeTab: DialFileManagerTabs.Organization,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.sharedByMePaths.size).toBe(0);
    });
  });
});
