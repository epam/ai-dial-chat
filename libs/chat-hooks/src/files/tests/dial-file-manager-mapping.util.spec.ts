import {
  ListFilesItemDtoNodeTypeEnum,
  type ListFilesItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  FileUploadFailureReason,
  FileUploadStatus,
} from '@epam/ai-dial-chat-shared';
import type { FileUploadBatchState } from '@epam/ai-dial-chat-shared';
import {
  DialFileManagerTabs,
  DialFileNodeType,
  type DialFile,
} from '@epam/ai-dial-react-file-manager';
import { describe, expect, it, vi } from 'vitest';
import {
  buildFromCache,
  fetchByTab,
  fetchForSearch,
  findFirstSuccessfulCopyMoveItem,
  mapCorePermissions,
  mapFileMetadataToDialFile,
  buildSharedSearchScope,
  mapSearchItem,
  mergeCreatedFolderIntoCache,
  resolveTransferFailureReason,
  resolveUploadFailureReason,
  updateEntry,
} from '../dial-file-manager-mapping.util';
import type {
  PreparedCopyMoveItem,
  SharedRootMeta,
} from '../dial-file-manager.model';
import type { DialFilesApi } from '../dial-files-api';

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

describe('mapCorePermissions', () => {
  it('maps known core permission strings, case-insensitively', () => {
    expect(mapCorePermissions(['read', 'WRITE'])).toEqual(['READ', 'WRITE']);
  });

  it('drops unrecognized permission strings', () => {
    expect(mapCorePermissions(['read', 'unknown'])).toEqual(['READ']);
  });

  it('returns undefined for an empty or missing list', () => {
    expect(mapCorePermissions(undefined)).toBeUndefined();
    expect(mapCorePermissions([])).toBeUndefined();
  });

  it('returns undefined when every entry is unrecognized', () => {
    expect(mapCorePermissions(['unknown'])).toBeUndefined();
  });
});

describe('findFirstSuccessfulCopyMoveItem', () => {
  const items: PreparedCopyMoveItem<{
    sourcePath: string;
    destinationPath: string;
  }>[] = [
    {
      dto: { sourcePath: 'a.pdf', destinationPath: 'b/a.pdf' },
      destinationName: 'a.pdf',
    },
    {
      dto: { sourcePath: 'c.pdf', destinationPath: 'b/c.pdf' },
      destinationName: 'c.pdf',
    },
  ];

  it('matches the item whose source and destination both match the successful result', () => {
    const result = findFirstSuccessfulCopyMoveItem(items, [
      { success: true, sourcePath: 'c.pdf', destinationPath: 'b/c.pdf' },
    ]);
    expect(result?.destinationName).toBe('c.pdf');
  });

  it('falls back to a destination-only match when source paths were rewritten', () => {
    const result = findFirstSuccessfulCopyMoveItem(items, [
      { success: true, sourcePath: 'renamed.pdf', destinationPath: 'b/a.pdf' },
    ]);
    expect(result?.destinationName).toBe('a.pdf');
  });

  it('returns undefined when no result succeeded', () => {
    expect(
      findFirstSuccessfulCopyMoveItem(items, [{ success: false }]),
    ).toBeUndefined();
  });
});

describe('buildFromCache', () => {
  it('builds a flat file entry from the cache', () => {
    const cache = new Map<string, ListFilesItemDto[]>([
      [
        '',
        [
          {
            name: 'report.pdf',
            path: 'user-bucket/report.pdf',
            folderId: 'user-bucket',
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: 'user-bucket',
          },
        ],
      ],
    ]);

    const result = buildFromCache(cache, new Map(), '', '/My files', 'root');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      name: 'report.pdf',
      path: '/My files/report.pdf',
    });
  });

  it('recurses into nested folders and attaches inherited permissions', () => {
    const cache = new Map<string, ListFilesItemDto[]>([
      [
        '',
        [
          {
            name: 'reports',
            path: 'user-bucket/reports',
            folderId: 'user-bucket',
            nodeType: ListFilesItemDtoNodeTypeEnum.Folder,
            bucket: 'user-bucket',
          },
        ],
      ],
      [
        'reports/',
        [
          {
            name: 'q1.pdf',
            path: 'user-bucket/reports/q1.pdf',
            folderId: 'user-bucket',
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: 'user-bucket',
          },
        ],
      ],
    ]);
    const permissionsCache = new Map<string, string[] | undefined>([
      ['reports/', ['read', 'write']],
    ]);

    const [folder] = buildFromCache(
      cache,
      permissionsCache,
      '',
      '/My files',
      'root',
    );
    expect(folder.permissions).toEqual(['READ', 'WRITE']);
    expect(folder.items).toHaveLength(1);
    expect(folder.items?.[0].path).toBe('/My files/reports/q1.pdf');
  });

  it('returns an empty array when the path is not in the cache', () => {
    expect(
      buildFromCache(new Map(), new Map(), 'missing/', '/My files', 'root'),
    ).toEqual([]);
  });

  it('keeps percent escapes that are part of the name from DIAL Core', () => {
    const cache = new Map<string, ListFilesItemDto[]>([
      [
        '',
        [
          {
            name: 'a%20b.pdf',
            path: 'files/user-bucket/a%2520b.pdf',
            folderId: 'user-bucket',
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: 'user-bucket',
          },
        ],
      ],
    ]);

    const [file] = buildFromCache(cache, new Map(), '', '/My files', 'root');
    expect(file.name).toBe('a%20b.pdf');
    expect(file.path).toBe('/My files/a%20b.pdf');
  });

  it('derives the child cache key from the undecoded folder name', () => {
    const cache = new Map<string, ListFilesItemDto[]>([
      [
        '',
        [
          {
            name: 'a%2Fb',
            path: 'files/user-bucket/a%252Fb/',
            folderId: 'user-bucket',
            nodeType: ListFilesItemDtoNodeTypeEnum.Folder,
            bucket: 'user-bucket',
          },
        ],
      ],
      [
        'a%2Fb/',
        [
          {
            name: 'q1.pdf',
            path: 'files/user-bucket/a%252Fb/q1.pdf',
            folderId: 'user-bucket',
            nodeType: ListFilesItemDtoNodeTypeEnum.Item,
            bucket: 'user-bucket',
          },
        ],
      ],
    ]);

    const [folder] = buildFromCache(cache, new Map(), '', '/My files', 'root');
    expect(folder.name).toBe('a%2Fb');
    expect(folder.items).toHaveLength(1);
    expect(folder.items?.[0].path).toBe('/My files/a%2Fb/q1.pdf');
  });
});

describe('mergeCreatedFolderIntoCache', () => {
  it('adds the created folder to its parent entry', () => {
    const cache = new Map<string, ListFilesItemDto[]>([['', []]]);
    const next = mergeCreatedFolderIntoCache(cache, '', {
      name: 'newFolder',
      path: 'user-bucket/newFolder',
      parentPath: '',
      bucket: 'user-bucket',
      nodeType: 'folder',
      folderId: 'user-bucket',
    });
    expect(next.get('')).toHaveLength(1);
    expect(next.get('')?.[0].name).toBe('newFolder');
  });

  it('does not add a duplicate when a same-name-case-insensitive entry exists', () => {
    const cache = new Map<string, ListFilesItemDto[]>([
      [
        '',
        [
          {
            name: 'NewFolder',
            path: 'user-bucket/NewFolder',
            folderId: 'user-bucket',
            nodeType: ListFilesItemDtoNodeTypeEnum.Folder,
            bucket: 'user-bucket',
          },
        ],
      ],
    ]);
    const next = mergeCreatedFolderIntoCache(cache, '', {
      name: 'newfolder',
      path: 'user-bucket/newfolder',
      parentPath: '',
      bucket: 'user-bucket',
      nodeType: 'folder',
      folderId: 'user-bucket',
    });
    expect(next.get('')).toHaveLength(1);
  });

  it('does not mutate the original cache map', () => {
    const cache = new Map<string, ListFilesItemDto[]>([['', []]]);
    mergeCreatedFolderIntoCache(cache, '', {
      name: 'newFolder',
      path: 'user-bucket/newFolder',
      parentPath: '',
      bucket: 'user-bucket',
      nodeType: 'folder',
      folderId: 'user-bucket',
    });
    expect(cache.get('')).toHaveLength(0);
  });
});

describe('updateEntry', () => {
  const batch: FileUploadBatchState = {
    isOpen: true,
    files: [
      { id: '1', name: 'a.pdf', status: FileUploadStatus.Queued },
      { id: '2', name: 'b.pdf', status: FileUploadStatus.Queued },
    ],
  };

  it('returns null unchanged when prev is null', () => {
    expect(updateEntry(null, '1', FileUploadStatus.Uploading)).toBeNull();
  });

  it('patches only the entry with the given id with a status shorthand', () => {
    const result = updateEntry(batch, '1', FileUploadStatus.Uploading);
    expect(result?.files[0].status).toBe(FileUploadStatus.Uploading);
    expect(result?.files[1].status).toBe(FileUploadStatus.Queued);
  });

  it('patches with a partial object', () => {
    const result = updateEntry(batch, '2', { percent: 42 });
    expect(result?.files[1].percent).toBe(42);
    expect(result?.files[1].status).toBe(FileUploadStatus.Queued);
  });
});

describe('mapSearchItem on the Shared tab', () => {
  const nested: ListFilesItemDto = {
    name: 'a.pdf',
    path: 'owner/folder/a.pdf',
    folderId: 'owner',
    nodeType: ListFilesItemDtoNodeTypeEnum.Item,
    bucket: 'owner',
    url: 'files/owner/folder/a.pdf',
  };

  it('places a file nested in the owner bucket directly under the root, like the listing row', () => {
    const scope = buildSharedSearchScope('Shared with me', '', new Map());
    const result = mapSearchItem(nested, 'me', 'Shared with me', scope);
    expect(result.path).toBe('/Shared with me/a.pdf');
    expect(result.parentPath).toBe('/Shared with me');
  });

  it('maps a nested shared-folder result relative to the shared folder', () => {
    const meta = new Map([
      ['shared', { bucket: 'owner', dialCorePath: 'files/owner/x/shared/' }],
    ]);
    const item: ListFilesItemDto = {
      ...nested,
      path: 'owner/x/shared/sub/b.pdf',
      name: 'b.pdf',
      url: 'files/owner/x/shared/sub/b.pdf',
    };
    const scope = buildSharedSearchScope('Shared with me', 'shared/', meta);
    expect(mapSearchItem(item, 'me', 'Shared with me', scope).path).toBe(
      '/Shared with me/shared/sub/b.pdf',
    );
  });
});

describe('mapSearchItem', () => {
  it('maps a search result item to a virtual-path DialFile', () => {
    const item: ListFilesItemDto = {
      name: 'q1.pdf',
      path: 'user-bucket/reports/q1.pdf',
      folderId: 'user-bucket',
      nodeType: ListFilesItemDtoNodeTypeEnum.Item,
      bucket: 'user-bucket',
      url: 'files/user-bucket/reports/q1.pdf',
    };
    const result = mapSearchItem(item, 'user-bucket', 'My files');
    expect(result.path).toBe('/My files/reports/q1.pdf');
    expect(result.parentPath).toBe('/My files/reports');
  });

  it('falls back to the root virtual path for a top-level item', () => {
    const item: ListFilesItemDto = {
      name: 'report.pdf',
      path: 'user-bucket/report.pdf',
      folderId: 'user-bucket',
      nodeType: ListFilesItemDtoNodeTypeEnum.Item,
      bucket: 'user-bucket',
      url: 'files/user-bucket/report.pdf',
    };
    const result = mapSearchItem(item, 'user-bucket', 'My files');
    expect(result.parentPath).toBe('/My files');
    expect(result.path).toBe('/My files/report.pdf');
  });

  it('decodes the url-derived parent path while keeping the name verbatim', () => {
    const item: ListFilesItemDto = {
      name: 'a%20b.pdf',
      path: 'files/user-bucket/New%20folder/a%2520b.pdf',
      folderId: 'user-bucket',
      nodeType: ListFilesItemDtoNodeTypeEnum.Item,
      bucket: 'user-bucket',
      url: 'files/user-bucket/New%20folder/a%2520b.pdf',
    };
    const result = mapSearchItem(item, 'user-bucket', 'My files');
    expect(result.parentPath).toBe('/My files/New folder');
    expect(result.path).toBe('/My files/New folder/a%20b.pdf');
  });
});

describe('mapFileMetadataToDialFile', () => {
  const makeOriginal = (overrides: Partial<DialFile> = {}): DialFile => ({
    id: 'report.pdf',
    name: 'report.pdf',
    path: '/My files/report.pdf',
    parentPath: '/My files',
    nodeType: DialFileNodeType.ITEM,
    folderId: 'user-bucket',
    bucket: 'user-bucket',
    ...overrides,
  });

  it('overlays metadata fields onto the original row, preserving virtual identity', () => {
    const original = makeOriginal();

    const result = mapFileMetadataToDialFile(
      { bucket: 'user-bucket', contentLength: 100, author: 'me' },
      original,
    );

    expect(result.path).toBe('/My files/report.pdf');
    expect(result.contentLength).toBe(100);
    expect(result.author).toBe('me');
  });

  it('keeps the original bucket when metadata omits it', () => {
    const original = makeOriginal({ bucket: 'original-bucket' });

    const result = mapFileMetadataToDialFile({}, original);
    expect(result.bucket).toBe('original-bucket');
  });
});

describe('fetchByTab', () => {
  it('rejects the All tab without calling the files API', async () => {
    const filesApi = makeFilesApi();

    await expect(
      fetchByTab(filesApi, DialFileManagerTabs.All, 'bucket', '', new Map()),
    ).rejects.toThrow(Error);
    expect(filesApi.listFiles).not.toHaveBeenCalled();
    expect(filesApi.listSharedFiles).not.toHaveBeenCalled();
    expect(filesApi.listPublicFiles).not.toHaveBeenCalled();
  });

  it('dispatches to listPublicFiles for the Organization tab', async () => {
    const filesApi = makeFilesApi({
      listPublicFiles: vi.fn().mockResolvedValue({ items: [] }),
    });
    await fetchByTab(
      filesApi,
      DialFileManagerTabs.Organization,
      'bucket',
      'reports/',
      new Map(),
    );
    expect(filesApi.listPublicFiles).toHaveBeenCalledWith({
      path: 'reports/',
    });
  });

  it('dispatches to listFiles for the MyFiles tab with permissions requested', async () => {
    const filesApi = makeFilesApi({
      listFiles: vi.fn().mockResolvedValue({ items: [], permissions: [] }),
    });
    await fetchByTab(
      filesApi,
      DialFileManagerTabs.MyFiles,
      'bucket',
      'reports/',
      new Map(),
    );
    expect(filesApi.listFiles).toHaveBeenCalledWith({
      bucket: 'bucket',
      path: 'reports/',
      permissions: true,
    });
  });

  it('dispatches to listSharedFiles for the Shared root', async () => {
    const filesApi = makeFilesApi({
      listSharedFiles: vi.fn().mockResolvedValue({ items: [] }),
    });
    await fetchByTab(
      filesApi,
      DialFileManagerTabs.Shared,
      'bucket',
      '',
      new Map(),
    );
    expect(filesApi.listSharedFiles).toHaveBeenCalledWith({
      path: undefined,
    });
  });

  it('resolves the owner bucket for a nested Shared folder', async () => {
    const filesApi = makeFilesApi({
      listFiles: vi.fn().mockResolvedValue({ items: [], permissions: [] }),
    });
    const sharedRootMeta = new Map<string, SharedRootMeta>([
      [
        'sharedFolder',
        { bucket: 'owner-bucket', dialCorePath: 'files/owner-bucket/reports/' },
      ],
    ]);
    await fetchByTab(
      filesApi,
      DialFileManagerTabs.Shared,
      'bucket',
      'sharedFolder/sub',
      sharedRootMeta,
    );
    expect(filesApi.listFiles).toHaveBeenCalledWith({
      bucket: 'owner-bucket',
      path: 'reports/sub',
      permissions: true,
    });
  });

  it('lists a Shared folder whose name DIAL Core percent-encodes by its decoded path', async () => {
    const filesApi = makeFilesApi({
      listFiles: vi.fn().mockResolvedValue({ items: [], permissions: [] }),
    });
    const sharedRootMeta = new Map<string, SharedRootMeta>([
      [
        'New folder',
        {
          bucket: 'owner-bucket',
          dialCorePath: 'files/owner-bucket/Team%20docs/New%20folder/',
        },
      ],
    ]);
    await fetchByTab(
      filesApi,
      DialFileManagerTabs.Shared,
      'bucket',
      'New folder',
      sharedRootMeta,
    );
    expect(filesApi.listFiles).toHaveBeenCalledWith({
      bucket: 'owner-bucket',
      path: 'Team docs/New folder/',
      permissions: true,
    });
  });

  it('resolves to an empty list for an unknown Shared root', async () => {
    const filesApi = makeFilesApi();
    const result = await fetchByTab(
      filesApi,
      DialFileManagerTabs.Shared,
      'bucket',
      'unknown/sub',
      new Map(),
    );
    expect(result).toEqual({ items: [] });
  });
});

describe('fetchForSearch', () => {
  it('requests a recursive listing for the Organization tab', async () => {
    const filesApi = makeFilesApi({
      listPublicFiles: vi.fn().mockResolvedValue({ items: [] }),
    });
    await fetchForSearch(
      filesApi,
      DialFileManagerTabs.Organization,
      'bucket',
      'reports/',
      new Map(),
    );
    expect(filesApi.listPublicFiles).toHaveBeenCalledWith({
      path: 'reports/',
      recursive: true,
    });
  });

  it('requests a recursive listing for the MyFiles tab', async () => {
    const filesApi = makeFilesApi({
      listFiles: vi.fn().mockResolvedValue({ items: [] }),
    });
    await fetchForSearch(
      filesApi,
      DialFileManagerTabs.MyFiles,
      'bucket',
      'reports/',
      new Map(),
    );
    expect(filesApi.listFiles).toHaveBeenCalledWith({
      bucket: 'bucket',
      path: 'reports/',
      permissions: true,
      recursive: true,
    });
  });

  it('returns an empty list for an unresolved Shared root', async () => {
    const filesApi = makeFilesApi();
    const result = await fetchForSearch(
      filesApi,
      DialFileManagerTabs.Shared,
      'bucket',
      'unknown/sub',
      new Map(),
    );
    expect(result).toEqual({ items: [] });
  });
});

describe('resolveUploadFailureReason', () => {
  /* The shape `getApiErrorDetails` reads: an error carrying a response. */
  const httpError = (status: number) =>
    Object.assign(new Error(`status ${status}`), {
      response: { status, json: async () => ({}) },
    });

  it.each([
    [403, FileUploadFailureReason.Forbidden],
    [409, FileUploadFailureReason.Conflict],
    [413, FileUploadFailureReason.TooLarge],
    [502, FileUploadFailureReason.Unavailable],
    [503, FileUploadFailureReason.Unavailable],
    [400, FileUploadFailureReason.Unknown],
    [411, FileUploadFailureReason.Unknown],
    [415, FileUploadFailureReason.Unknown],
    [500, FileUploadFailureReason.Unknown],
  ])('maps HTTP %s to %s', async (status, expected) => {
    await expect(resolveUploadFailureReason(httpError(status))).resolves.toBe(
      expected,
    );
  });

  it('treats an error without a response as unknown', async () => {
    await expect(
      resolveUploadFailureReason(
        new Error('Upload response was not valid JSON'),
      ),
    ).resolves.toBe(FileUploadFailureReason.Unknown);
  });
});

describe('resolveTransferFailureReason', () => {
  it('treats a request that never got a response as a network failure', async () => {
    const fetchError = Object.assign(new Error('The request failed'), {
      name: 'FetchError',
    });

    await expect(resolveTransferFailureReason(fetchError)).resolves.toBe(
      FileUploadFailureReason.Network,
    );
    await expect(
      resolveTransferFailureReason(new TypeError('Failed to fetch')),
    ).resolves.toBe(FileUploadFailureReason.Network);
  });

  it('maps a download response error by its status', async () => {
    const responseError = Object.assign(
      new Error('Response returned an error code'),
      {
        response: { status: 403, json: async () => ({}) },
      },
    );

    await expect(resolveTransferFailureReason(responseError)).resolves.toBe(
      FileUploadFailureReason.Forbidden,
    );
  });
});
