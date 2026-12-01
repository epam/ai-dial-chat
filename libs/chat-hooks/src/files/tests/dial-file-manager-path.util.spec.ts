import { DialFileManagerActionProfile } from '@epam/ai-dial-chat-shared';
import type { DialFile } from '@epam/ai-dial-react-file-manager';
import {
  DialFileManagerTabs,
  DialFileNodeType,
  DialFilePermission,
} from '@epam/ai-dial-react-file-manager';
import { describe, expect, it } from 'vitest';
import {
  buildSharedItemVirtualPath,
  dialCorePathToRelative,
  findDialFileByPath,
  findFolderByVirtualPath,
  formatOperationFolderName,
  getSharedRootPathInBucket,
  getVirtualPathName,
  hasDialFileWritePermission,
  hasForbiddenNameSymbols,
  isCopyMoveDuplicateAllowed,
  isShareActionsAllowed,
  normalizeVirtualPath,
  parseNewFolderVirtualPath,
  resolveOwnerCoords,
  hasSamePaths,
  resolveSectionByPath,
  unionPathSets,
  withRoutableRootLabels,
} from '../dial-file-manager-path.util';
import type { SharedRootMeta } from '../dial-file-manager.model';

const makeFile = (overrides: Partial<DialFile>): DialFile => ({
  id: 'id',
  name: 'name',
  path: '/My files/name',
  parentPath: '/My files',
  nodeType: DialFileNodeType.ITEM,
  folderId: 'bucket',
  bucket: 'bucket',
  ...overrides,
});

describe('hasForbiddenNameSymbols', () => {
  it('rejects names containing a path separator', () => {
    expect(hasForbiddenNameSymbols('a/b')).toBe(true);
    expect(hasForbiddenNameSymbols('a\\b')).toBe(true);
  });

  it('accepts names with no forbidden regexp supplied', () => {
    expect(hasForbiddenNameSymbols('report.pdf')).toBe(false);
  });

  it('rejects names matching the supplied forbidden-symbols regexp', () => {
    expect(hasForbiddenNameSymbols('a:b', /[:]/g)).toBe(true);
    expect(hasForbiddenNameSymbols('ab', /[:]/g)).toBe(false);
  });

  it('resets a global regexp lastIndex so repeated calls are stateless', () => {
    const regexp = /[:]/g;
    expect(hasForbiddenNameSymbols('a:b', regexp)).toBe(true);
    expect(regexp.lastIndex).toBe(0);
    expect(hasForbiddenNameSymbols('a:b', regexp)).toBe(true);
  });
});

describe('normalizeVirtualPath', () => {
  it('strips trailing slashes', () => {
    expect(normalizeVirtualPath('/My files/reports/')).toBe(
      '/My files/reports',
    );
  });

  it('returns "/" when the trimmed value is empty', () => {
    expect(normalizeVirtualPath('/')).toBe('/');
    expect(normalizeVirtualPath('')).toBe('/');
  });
});

describe('formatOperationFolderName', () => {
  it('returns the root label for an empty destination folder', () => {
    expect(formatOperationFolderName('', 'My files')).toBe('My files');
  });

  it('strips the leading slash from a nested destination folder', () => {
    expect(formatOperationFolderName('/My files/reports', 'My files')).toBe(
      'My files/reports',
    );
  });
});

describe('findFolderByVirtualPath', () => {
  const tree: DialFile[] = [
    makeFile({
      name: 'reports',
      path: '/My files/reports/',
      nodeType: DialFileNodeType.FOLDER,
      items: [
        makeFile({
          name: 'q1',
          path: '/My files/reports/q1/',
          nodeType: DialFileNodeType.FOLDER,
        }),
      ],
    }),
  ];

  it('finds a top-level folder by virtual path', () => {
    expect(findFolderByVirtualPath(tree, '/My files/reports/')?.name).toBe(
      'reports',
    );
  });

  it('finds a nested folder by virtual path', () => {
    expect(findFolderByVirtualPath(tree, '/My files/reports/q1/')?.name).toBe(
      'q1',
    );
  });

  it('returns undefined for a path with no matching folder', () => {
    expect(findFolderByVirtualPath(tree, '/My files/missing/')).toBeUndefined();
  });
});

describe('hasDialFileWritePermission', () => {
  it('returns true when WRITE is present', () => {
    expect(
      hasDialFileWritePermission(
        makeFile({ permissions: [DialFilePermission.WRITE] }),
      ),
    ).toBe(true);
  });

  it('returns false when WRITE is absent', () => {
    expect(
      hasDialFileWritePermission(
        makeFile({ permissions: [DialFilePermission.READ] }),
      ),
    ).toBe(false);
  });

  it('returns false for undefined folder', () => {
    expect(hasDialFileWritePermission(undefined)).toBe(false);
  });
});

describe('findDialFileByPath', () => {
  const tree: DialFile[] = [
    makeFile({ id: 'a', path: '/My files/a' }),
    makeFile({
      id: 'b',
      path: '/My files/b/',
      nodeType: DialFileNodeType.FOLDER,
      items: [makeFile({ id: 'c', path: '/My files/b/c' })],
    }),
  ];

  it('finds a node by its path', () => {
    expect(findDialFileByPath(tree, '/My files/a')?.id).toBe('a');
  });

  it('finds a node by its id when path differs', () => {
    expect(findDialFileByPath(tree, 'c')?.path).toBe('/My files/b/c');
  });

  it('returns undefined when nothing matches', () => {
    expect(findDialFileByPath(tree, '/My files/missing')).toBeUndefined();
  });
});

describe('isCopyMoveDuplicateAllowed', () => {
  it('disallows for the Attach profile', () => {
    expect(
      isCopyMoveDuplicateAllowed(DialFileManagerActionProfile.Attach),
    ).toBe(false);
  });

  it('allows for the Browse profile', () => {
    expect(
      isCopyMoveDuplicateAllowed(DialFileManagerActionProfile.Browse),
    ).toBe(true);
  });

  it('allows for the Full profile', () => {
    expect(isCopyMoveDuplicateAllowed(DialFileManagerActionProfile.Full)).toBe(
      true,
    );
  });
});

describe('isShareActionsAllowed', () => {
  it('allows only the Full profile', () => {
    expect(isShareActionsAllowed(DialFileManagerActionProfile.Full)).toBe(true);
    expect(isShareActionsAllowed(DialFileManagerActionProfile.Browse)).toBe(
      false,
    );
    expect(isShareActionsAllowed(DialFileManagerActionProfile.Attach)).toBe(
      false,
    );
  });
});

describe('parseNewFolderVirtualPath', () => {
  it('parses a top-level new-folder path', () => {
    expect(parseNewFolderVirtualPath('/newFolder', 'My files')).toEqual({
      parentVirtualPath: '/My files',
      name: 'newFolder',
    });
  });

  it('parses a nested new-folder path', () => {
    expect(
      parseNewFolderVirtualPath('/My files/reports/newFolder', 'My files'),
    ).toEqual({
      parentVirtualPath: '/My files/reports',
      name: 'newFolder',
    });
  });
});

describe('dialCorePathToRelative', () => {
  it('strips the files/{bucket}/ prefix', () => {
    expect(
      dialCorePathToRelative('files/user-bucket/reports/q1.pdf', 'user-bucket'),
    ).toBe('reports/q1.pdf');
  });

  it('returns the input unchanged when the prefix does not match', () => {
    expect(
      dialCorePathToRelative(
        'files/other-bucket/reports/q1.pdf',
        'user-bucket',
      ),
    ).toBe('files/other-bucket/reports/q1.pdf');
  });
});

describe('getVirtualPathName', () => {
  it.each([
    [
      'returns the last segment of a virtual path',
      { path: '/My files/reports/q1.pdf', expected: 'q1.pdf' },
    ],
    [
      'keeps a percent escape that is part of the name',
      { path: '/My files/reports/a%20b.pdf', expected: 'a%20b.pdf' },
    ],
    [
      'falls back when the path has no segments',
      { path: '', expected: 'fallback' },
    ],
  ])('%s', (_name, { path, expected }) => {
    expect(getVirtualPathName(path, 'fallback')).toBe(expected);
  });
});

describe('buildSharedItemVirtualPath', () => {
  it('builds a file virtual path with decoded segments', () => {
    expect(
      buildSharedItemVirtualPath('reports/q1%20final.pdf', 'My files', false),
    ).toBe('/My files/reports/q1 final.pdf');
  });

  it('builds a trailing-slashed folder virtual path', () => {
    expect(buildSharedItemVirtualPath('reports', 'My files', true)).toBe(
      '/My files/reports/',
    );
  });

  it('returns the bare root when the relative path is empty', () => {
    expect(buildSharedItemVirtualPath('', 'My files', false)).toBe('/My files');
  });
});

describe('resolveOwnerCoords', () => {
  const sharedRootMeta = new Map<string, SharedRootMeta>([
    [
      'sharedFolder',
      { bucket: 'owner-bucket', dialCorePath: 'files/owner-bucket/reports/' },
    ],
  ]);

  it.each([
    [
      'returns the fallback bucket for an empty path',
      { path: '', expected: { bucket: 'my-bucket', path: '' } },
    ],
    [
      'returns the fallback bucket when no shared root matches',
      {
        path: 'unknown/sub',
        expected: { bucket: 'my-bucket', path: 'unknown/sub' },
      },
    ],
    [
      'resolves the owner bucket and path for a matching shared root',
      {
        path: 'sharedFolder/sub',
        expected: { bucket: 'owner-bucket', path: 'reports/sub' },
      },
    ],
  ])('%s', (_name, { path, expected }) => {
    expect(resolveOwnerCoords(path, sharedRootMeta, 'my-bucket')).toEqual(
      expected,
    );
  });

  it('decodes a percent-encoded shared root path', () => {
    const encodedMeta = new Map<string, SharedRootMeta>([
      [
        'Q1 plan',
        {
          bucket: 'owner-bucket',
          dialCorePath: 'files/owner-bucket/Q1%20plan/',
        },
      ],
    ]);
    expect(resolveOwnerCoords('Q1 plan/sub', encodedMeta, 'my-bucket')).toEqual(
      { bucket: 'owner-bucket', path: 'Q1 plan/sub' },
    );
  });
});

describe('getSharedRootPathInBucket', () => {
  it.each([
    ['files/owner/reports/', 'reports/'],
    ['files/owner/New%20folder/', 'New folder/'],
    ['files/owner/a%2520b/', 'a%20b/'],
    ['files/owner/x/report%20(1).pdf', 'x/report (1).pdf'],
  ])('maps %s to %s', (dialCorePath, expected) => {
    expect(getSharedRootPathInBucket({ bucket: 'owner', dialCorePath })).toBe(
      expected,
    );
  });
});

describe('resolveSectionByPath', () => {
  const sections = [
    { tab: DialFileManagerTabs.MyFiles, rootLabel: 'My files' },
    { tab: DialFileManagerTabs.Shared, rootLabel: 'Shared' },
    { tab: DialFileManagerTabs.Organization, rootLabel: 'Organization' },
  ];

  it('resolves a section root path', () => {
    expect(resolveSectionByPath('/Shared', sections)?.tab).toBe(
      DialFileManagerTabs.Shared,
    );
  });

  it('resolves a nested path with or without a leading slash', () => {
    expect(resolveSectionByPath('/Organization/docs/', sections)?.tab).toBe(
      DialFileManagerTabs.Organization,
    );
    expect(resolveSectionByPath('My files/reports/q1.pdf', sections)?.tab).toBe(
      DialFileManagerTabs.MyFiles,
    );
  });

  it('does not match a root label that is only a prefix of the first segment', () => {
    expect(resolveSectionByPath('/Shared stuff/a', sections)).toBeUndefined();
    expect(resolveSectionByPath('/My files/Shared stuff/', sections)?.tab).toBe(
      DialFileManagerTabs.MyFiles,
    );
  });

  it('returns undefined for a path outside every section', () => {
    expect(resolveSectionByPath('/Elsewhere/a', sections)).toBeUndefined();
    expect(resolveSectionByPath('/', sections)).toBeUndefined();
  });
});

describe('hasSamePaths', () => {
  it('treats two empty sets as equal', () => {
    expect(hasSamePaths(new Set(), new Set())).toBe(true);
  });

  it('compares contents regardless of insertion order', () => {
    expect(hasSamePaths(new Set(['/a', '/b']), new Set(['/b', '/a']))).toBe(
      true,
    );
  });

  it('rejects a strict subset and a same-size set with different paths', () => {
    expect(hasSamePaths(new Set(['/a']), new Set(['/a', '/b']))).toBe(false);
    expect(hasSamePaths(new Set(['/a']), new Set(['/b']))).toBe(false);
  });
});

describe('unionPathSets', () => {
  it('returns an empty set for no inputs', () => {
    expect(unionPathSets([]).size).toBe(0);
  });

  it('merges overlapping sets without duplicates and without mutating them', () => {
    const first = new Set(['/a', '/b']);
    const union = unionPathSets([first, new Set(['/b', '/c'])]);

    expect([...union].sort()).toEqual(['/a', '/b', '/c']);
    expect(first.size).toBe(2);
  });
});

describe('withRoutableRootLabels', () => {
  it('keeps unique slash-free labels, returning the same section objects', () => {
    const sections = [
      { tab: DialFileManagerTabs.MyFiles, rootLabel: 'My files' },
      { tab: DialFileManagerTabs.Shared, rootLabel: 'Shared' },
    ];

    expect(withRoutableRootLabels(sections)).toEqual(sections);
    expect(withRoutableRootLabels(sections)[0]).toBe(sections[0]);
  });

  it('falls back to the tab id for an empty, slash-containing or repeated label', () => {
    const labels = withRoutableRootLabels([
      { tab: DialFileManagerTabs.MyFiles, rootLabel: 'Files' },
      { tab: DialFileManagerTabs.Shared, rootLabel: 'Files' },
      { tab: DialFileManagerTabs.Organization, rootLabel: 'Org/Public' },
    ]).map((section) => section.rootLabel);

    expect(labels).toEqual([
      'Files',
      DialFileManagerTabs.Shared,
      DialFileManagerTabs.Organization,
    ]);
    expect(
      withRoutableRootLabels([
        { tab: DialFileManagerTabs.MyFiles, rootLabel: '  ' },
      ])[0].rootLabel,
    ).toBe(DialFileManagerTabs.MyFiles);
  });
});
