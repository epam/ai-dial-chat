import { OrgUnitNamespace } from '@epam/ai-dial-chat-shared';
import {
  PublicationRuleFunction,
  PublishDependencyType,
  SaveVersionMode,
  type PublicationRule,
} from '@epam/ai-dial-publish-panel';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ResourceSaveOutcome,
  ResourceSaveVersionError,
  SaveDestinationRoot,
  type ResourceEditSaveAdapter,
} from '../../resource-save';
import type { UsePublishFoldersResult } from '../../usePublishFolders/usePublishFolders';
import {
  useResourceSavePanel,
  type UseResourceSavePanelParams,
} from '../useResourceSavePanel';

const personalFolders = {
  folderItems: [],
  expandedPaths: new Set<string>(),
  loadingPaths: new Set<string>(),
  onExpandedPathsChange: vi.fn(),
  onCreateFolder: vi.fn(),
  hasError: false,
  retry: vi.fn(),
};

vi.mock('../../useResourceFolders/useResourceFolders', () => ({
  useResourceFolders: vi.fn(() => personalFolders),
}));

const ID = 'applications/b1/agent__1.0.0';
const EPAM = { rootKey: SaveDestinationRoot.Organization, path: ['EPAM'] };

const makeAdapter = (
  overrides: Partial<ResourceEditSaveAdapter> = {},
): ResourceEditSaveAdapter => ({
  publishEntityType: 'application',
  isVersioned: true,
  saveInPlace: vi.fn().mockResolvedValue({ id: ID }),
  saveAsNewVersion: vi
    .fn()
    .mockResolvedValue({ id: 'applications/b1/agent__1.1.0' }),
  move: vi.fn(),
  ...overrides,
});

const makeOrganization = (): UsePublishFoldersResult => ({
  folderItems: [{ path: ['EPAM'], name: 'EPAM' }],
  expandedPaths: new Set<string>(),
  loadedPaths: new Set<string>(),
  loadingPaths: new Set(['EPAM']),
  onExpandedPathsChange: vi.fn(),
  onCreatePublishFolder: vi.fn().mockResolvedValue(undefined),
  rememberPublishFolder: vi.fn(),
  hasPublishWriteAccess: vi.fn(),
});

const renderPanel = (overrides: Partial<UseResourceSavePanelParams> = {}) => {
  const params: UseResourceSavePanelParams = {
    isOpen: true,
    adapter: makeAdapter(),
    resourceId: ID,
    currentFolderPath: [],
    currentVersion: '1.0.0',
    versionPattern: /^\d+(\.\d+)*$/,
    listPersonalFolders: vi.fn(),
    organizationFolders: makeOrganization(),
    publishClient: {
      publishCatalogEntity: vi.fn().mockResolvedValue({}),
    },
    labels: {
      personalRoot: 'Personal',
      organizationRoot: 'Organization',
      foldersLoadError: 'Folders failed',
      saveError: 'Save failed',
      getVersionError: (error, version) => `${error}:${version}`,
    },
    onSaved: vi.fn(),
    ...overrides,
  };
  return { params, ...renderHook(() => useResourceSavePanel(params)) };
};

const DEPENDENCY = {
  id: 'prompts/b1/Hi',
  name: 'Hi',
  type: PublishDependencyType.Prompt,
  location: '',
};
const PERSONAL = { rootKey: SaveDestinationRoot.Personal, path: [] };

describe('useResourceSavePanel — private dependencies', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists nothing for a Personal destination and never reads', () => {
    const loadDependencies = vi.fn().mockResolvedValue([DEPENDENCY]);
    const { result } = renderPanel({ loadDependencies });
    expect(result.current.panelProps.dependencies).toEqual([]);
    expect(loadDependencies).not.toHaveBeenCalled();
  });

  it('lists them for an Organization destination that goes through a publication request', async () => {
    const loadDependencies = vi.fn().mockResolvedValue([DEPENDENCY]);
    const { result } = renderPanel({ loadDependencies });

    act(() => result.current.panelProps.onDestinationChange(EPAM));

    await waitFor(() =>
      expect(result.current.panelProps.dependencies).toEqual([DEPENDENCY]),
    );
    expect(loadDependencies).toHaveBeenCalledOnce();
  });

  it('lists them for a direct write into an org unit too', async () => {
    const UNIT = {
      rootKey: SaveDestinationRoot.Organization,
      path: ['Acme', 'Teams'],
    };
    const loadDependencies = vi.fn().mockResolvedValue([DEPENDENCY]);
    const { result } = renderPanel({
      loadDependencies,
      adapter: makeAdapter({
        saveIntoOrgUnit: vi.fn().mockResolvedValue({ id: ID }),
      }),
      canSaveDirectlyTo: (path) => path[0] === 'Acme',
    });

    act(() => result.current.panelProps.onDestinationChange(UNIT));

    await waitFor(() =>
      expect(result.current.panelProps.dependencies).toEqual([DEPENDENCY]),
    );
  });

  it('clears the list when the destination goes back to Personal', async () => {
    const loadDependencies = vi.fn().mockResolvedValue([DEPENDENCY]);
    const { result } = renderPanel({ loadDependencies });
    act(() => result.current.panelProps.onDestinationChange(EPAM));
    await waitFor(() =>
      expect(result.current.panelProps.dependencies).toHaveLength(1),
    );

    act(() => result.current.panelProps.onDestinationChange(PERSONAL));

    expect(result.current.panelProps.dependencies).toEqual([]);
  });

  it('leaves the list empty and Save enabled when the read fails', async () => {
    const loadDependencies = vi.fn().mockRejectedValue(new Error('boom'));
    const { result } = renderPanel({ loadDependencies });

    act(() => result.current.panelProps.onDestinationChange(EPAM));
    await waitFor(() => expect(loadDependencies).toHaveBeenCalledOnce());

    expect(result.current.panelProps.dependencies).toEqual([]);
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('ignores a read that finishes after the destination left Organization', async () => {
    let resolve!: (value: (typeof DEPENDENCY)[]) => void;
    const loadDependencies = vi.fn(
      () => new Promise<(typeof DEPENDENCY)[]>((r) => (resolve = r)),
    );
    const { result } = renderPanel({ loadDependencies });
    act(() => result.current.panelProps.onDestinationChange(EPAM));
    act(() => result.current.panelProps.onDestinationChange(PERSONAL));

    await act(async () => resolve([DEPENDENCY]));

    expect(result.current.panelProps.dependencies).toEqual([]);
  });

  it('reads again each time the panel opens', async () => {
    const loadDependencies = vi.fn().mockResolvedValue([DEPENDENCY]);
    const { result, rerender, params } = renderPanel({ loadDependencies });
    act(() => result.current.panelProps.onDestinationChange(EPAM));
    await waitFor(() => expect(loadDependencies).toHaveBeenCalledOnce());

    params.isOpen = false;
    rerender();
    expect(result.current.panelProps.dependencies).toEqual([]);
    params.isOpen = true;
    rerender();
    act(() => result.current.panelProps.onDestinationChange(EPAM));

    await waitFor(() =>
      expect(result.current.panelProps.dependencies).toEqual([DEPENDENCY]),
    );
    expect(loadDependencies.mock.calls.length).toBeGreaterThan(1);
  });

  it('shows nothing without a provider', () => {
    const { result } = renderPanel();
    act(() => result.current.panelProps.onDestinationChange(EPAM));
    expect(result.current.panelProps.dependencies).toEqual([]);
  });
});

describe('useResourceSavePanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts at the current Personal folder, keeping the version', () => {
    const { result } = renderPanel({ currentFolderPath: ['Design'] });
    const { panelProps } = result.current;
    expect(panelProps.destination).toEqual({
      rootKey: SaveDestinationRoot.Personal,
      path: ['Design'],
    });
    expect(panelProps.version?.versionMode).toBe(SaveVersionMode.Keep);
    expect(panelProps.isSubmitDisabled).toBe(false);
  });

  it('offers Personal then Organization, with plain loading keys on Organization', () => {
    const { result } = renderPanel();
    const [personal, organization] = result.current.panelProps.roots;
    expect([personal.key, personal.label]).toEqual([
      SaveDestinationRoot.Personal,
      'Personal',
    ]);
    expect(organization.key).toBe(SaveDestinationRoot.Organization);
    expect(organization.loadingPaths).toEqual(new Set(['EPAM']));
  });

  it('offers only the Personal root without Organization folders', () => {
    const { result } = renderPanel({ organizationFolders: undefined });
    expect(result.current.panelProps.roots.map((root) => root.key)).toEqual([
      SaveDestinationRoot.Personal,
    ]);
  });

  it('creates a folder under the root it was asked for', async () => {
    const { result, params } = renderPanel();
    await act(() =>
      result.current.panelProps.onCreateFolder(
        SaveDestinationRoot.Organization,
        ['EPAM'],
        'Team',
      ),
    );
    await act(() =>
      result.current.panelProps.onCreateFolder(
        SaveDestinationRoot.Personal,
        [],
        'Mine',
      ),
    );
    expect(
      params.organizationFolders?.onCreatePublishFolder,
    ).toHaveBeenCalledWith(['EPAM'], 'Team');
    expect(personalFolders.onCreateFolder).toHaveBeenCalledWith([], 'Mine');
  });

  it('saves in place and reports the result with its choice', async () => {
    const adapter = makeAdapter();
    const { result, params } = renderPanel({ adapter });
    await act(() => result.current.submit());

    expect(adapter.saveInPlace).toHaveBeenCalledOnce();
    expect(params.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: ResourceSaveOutcome.Saved }),
      expect.objectContaining({ resourceId: ID }),
    );
  });

  it('blocks Save for an invalid new version and shows the error once visited', () => {
    const { result } = renderPanel();
    act(() =>
      result.current.panelProps.version?.onVersionModeChange(
        SaveVersionMode.New,
      ),
    );
    act(() => result.current.panelProps.version?.onNewVersionChange('abc'));

    expect(result.current.panelProps.isSubmitDisabled).toBe(true);
    expect(result.current.panelProps.version?.newVersionError).toBeUndefined();

    act(() => result.current.panelProps.version?.onNewVersionBlur?.());
    expect(result.current.panelProps.version?.newVersionError).toBe(
      `${ResourceSaveVersionError.Invalid}:abc`,
    );
  });

  it('rejects the current version as the new one', () => {
    const { result } = renderPanel();
    act(() =>
      result.current.panelProps.version?.onVersionModeChange(
        SaveVersionMode.New,
      ),
    );
    act(() => result.current.panelProps.version?.onNewVersionChange('1.0.0'));
    act(() => result.current.panelProps.version?.onNewVersionBlur?.());

    expect(result.current.panelProps.version?.newVersionError).toBe(
      `${ResourceSaveVersionError.Unchanged}:1.0.0`,
    );
  });

  it('shows a 409 as an existing version and keeps the panel open', async () => {
    const conflict = Object.assign(new Error('taken'), {
      response: new Response(null, { status: 409 }),
    });
    const adapter = makeAdapter({
      saveAsNewVersion: vi.fn().mockRejectedValue(conflict),
    });
    const { result, params } = renderPanel({ adapter });
    act(() =>
      result.current.panelProps.version?.onVersionModeChange(
        SaveVersionMode.New,
      ),
    );
    act(() => result.current.panelProps.version?.onNewVersionChange('1.1.0'));

    await act(() => result.current.submit());

    await waitFor(() =>
      expect(result.current.panelProps.version?.newVersionError).toBe(
        `${ResourceSaveVersionError.Exists}:1.1.0`,
      ),
    );
    expect(params.onSaved).not.toHaveBeenCalled();
    expect(result.current.panelProps.isSubmitting).toBe(false);
  });

  it('shows the Core 400 message for an over-long path as a submit error, not as an existing version', async () => {
    const tooLong = Object.assign(new Error('bad request'), {
      response: new Response(
        JSON.stringify({ statusCode: 400, message: 'Path is too long' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    });
    const adapter = makeAdapter({
      saveAsNewVersion: vi.fn().mockRejectedValue(tooLong),
    });
    const { result, params } = renderPanel({ adapter });
    act(() =>
      result.current.panelProps.version?.onVersionModeChange(
        SaveVersionMode.New,
      ),
    );
    act(() =>
      result.current.panelProps.version?.onNewVersionChange('1'.repeat(64)),
    );

    await act(() => result.current.submit());

    await waitFor(() =>
      expect(result.current.panelProps.submitError).toBe('Path is too long'),
    );
    expect(result.current.panelProps.version?.newVersionError).toBeUndefined();
    expect(params.onSaved).not.toHaveBeenCalled();
  });

  it('shows a submit error for a failed first step and does not report a save', async () => {
    const adapter = makeAdapter({
      saveInPlace: vi.fn().mockRejectedValue(new Error('boom')),
    });
    const { result, params } = renderPanel({ adapter });

    await act(() => result.current.submit());

    expect(result.current.panelProps.submitError).toBeTruthy();
    expect(params.onSaved).not.toHaveBeenCalled();
  });

  it('publishes to an Organization folder and remembers it', async () => {
    const { result, params } = renderPanel();
    act(() => result.current.panelProps.onDestinationChange(EPAM));

    await act(() => result.current.submit());

    expect(params.publishClient.publishCatalogEntity).toHaveBeenCalledWith(
      'application',
      ID,
      { folderPath: 'EPAM', version: '1.0.0' },
    );
    expect(
      params.organizationFolders?.rememberPublishFolder,
    ).toHaveBeenCalledWith(['EPAM']);
  });

  it('sends a publish body without access rules for an Organization destination', async () => {
    const publishCatalogEntity = vi.fn().mockResolvedValue({});
    const { result } = renderPanel({ publishClient: { publishCatalogEntity } });
    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));
    act(() => result.current.panelProps.onDestinationChange(EPAM));

    await act(() => result.current.submit());

    expect(publishCatalogEntity).toHaveBeenCalledOnce();
    const [, , body] = publishCatalogEntity.mock.calls[0];
    expect(body).not.toHaveProperty('rules');
  });

  it('enables Save for an Organization destination without fetching any rules', () => {
    const publishClient = {
      publishCatalogEntity: vi.fn().mockResolvedValue({}),
      checkPublishTarget: vi.fn().mockResolvedValue(false),
    };
    const { result } = renderPanel({ publishClient });
    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));
    act(() => result.current.panelProps.onDestinationChange(EPAM));

    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  describe('direct write into an org unit', () => {
    const UNIT = {
      rootKey: SaveDestinationRoot.Organization,
      path: ['Acme', 'Teams'],
    };
    const makeDirectAdapter = () =>
      makeAdapter({
        saveIntoOrgUnit: vi
          .fn()
          .mockResolvedValue({ id: 'applications/public/Acme/Teams/agent' }),
      });

    it('writes into the unit folder with no publish request', async () => {
      const adapter = makeDirectAdapter();
      const { result, params } = renderPanel({
        adapter,
        canSaveDirectlyTo: (path) => path[0] === 'Acme',
      });
      act(() => result.current.panelProps.onPendingDestinationChange?.(UNIT));
      act(() => result.current.panelProps.onDestinationChange(UNIT));

      await act(() => result.current.submit());

      expect(adapter.saveIntoOrgUnit).toHaveBeenCalledWith(ID, [
        'Acme',
        'Teams',
      ]);
      expect(params.publishClient.publishCatalogEntity).not.toHaveBeenCalled();
      expect(params.onSaved).toHaveBeenCalledWith(
        expect.objectContaining({ isWrittenToOrgUnit: true }),
        expect.objectContaining({ isDirectWrite: true }),
      );
    });

    it('keeps a Personal folder named like a unit on the normal path', async () => {
      const adapter = makeDirectAdapter();
      const { result, params } = renderPanel({
        adapter,
        canSaveDirectlyTo: () => true,
      });
      act(() =>
        result.current.panelProps.onDestinationChange({
          rootKey: SaveDestinationRoot.Personal,
          path: ['Acme', 'Teams'],
        }),
      );

      await act(() => result.current.submit());

      expect(adapter.saveIntoOrgUnit).not.toHaveBeenCalled();
      expect(params.onSaved).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ isDirectWrite: false }),
      );
    });

    it.each([
      [
        'no direct-save guard (flag off, rights not loaded or Core off)',
        undefined,
      ],
      [
        'a guard that refuses the folder (outside units, a reader, or a DIAL admin outside units)',
        () => false,
      ],
    ])('takes the publish path with %s', async (_label, canSaveDirectlyTo) => {
      const adapter = makeDirectAdapter();
      const { result, params } = renderPanel({ adapter, canSaveDirectlyTo });
      act(() => result.current.panelProps.onDestinationChange(UNIT));

      await act(() => result.current.submit());

      expect(adapter.saveIntoOrgUnit).not.toHaveBeenCalled();
      expect(params.publishClient.publishCatalogEntity).toHaveBeenCalledOnce();
    });

    it('takes the publish path when the adapter has no direct write', async () => {
      const { result, params } = renderPanel({
        canSaveDirectlyTo: () => true,
      });
      act(() => result.current.panelProps.onDestinationChange(UNIT));

      await act(() => result.current.submit());

      expect(params.publishClient.publishCatalogEntity).toHaveBeenCalledOnce();
    });

    it('reports a failed direct write as a partial outcome', async () => {
      const adapter = makeAdapter({
        saveIntoOrgUnit: vi.fn().mockRejectedValue(new Error('denied')),
      });
      const { result, params } = renderPanel({
        adapter,
        canSaveDirectlyTo: () => true,
      });
      act(() => result.current.panelProps.onDestinationChange(UNIT));

      await act(() => result.current.submit());

      expect(params.onSaved).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: ResourceSaveOutcome.SavedButOrgUnitWriteFailed,
        }),
        expect.anything(),
      );
    });
  });

  it('reports a failed publish after a successful save as a partial outcome', async () => {
    const { result, params } = renderPanel({
      publishClient: {
        publishCatalogEntity: vi.fn().mockRejectedValue(new Error('denied')),
      },
    });
    act(() => result.current.panelProps.onDestinationChange(EPAM));

    await act(() => result.current.submit());

    expect(
      params.organizationFolders?.rememberPublishFolder,
    ).not.toHaveBeenCalled();
    expect(params.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: ResourceSaveOutcome.SavedButPublishFailed,
      }),
      expect.objectContaining({ destination: EPAM }),
    );
  });

  it('shows the folder load error from the Personal listing', () => {
    personalFolders.hasError = true;
    const { result } = renderPanel();
    expect(result.current.panelProps.foldersError).toBe('Folders failed');
    personalFolders.hasError = false;
  });

  describe('disabled destinations', () => {
    const LOCKED = {
      rootKey: SaveDestinationRoot.Organization,
      path: ['Acme', 'Locked'],
    };
    const getDisabledReason = (
      folderPath: string[],
      root: SaveDestinationRoot,
    ) =>
      root === SaveDestinationRoot.Organization && folderPath[1] === 'Locked'
        ? 'No access'
        : undefined;

    it('offers no reason callback while the host passes none', () => {
      const { result } = renderPanel();

      expect(result.current.panelProps.getDisabledReason).toBeUndefined();
    });

    it('maps a destination to the host callback with its root', () => {
      const { result } = renderPanel({ getDisabledReason });

      expect(result.current.panelProps.getDisabledReason?.(LOCKED)).toBe(
        'No access',
      );
      expect(
        result.current.panelProps.getDisabledReason?.({
          rootKey: SaveDestinationRoot.Personal,
          path: ['Acme', 'Locked'],
        }),
      ).toBeUndefined();
    });

    it('disables Save and does nothing on submit for a committed destination with a reason', async () => {
      const adapter = makeAdapter();
      const { result, params } = renderPanel({ adapter, getDisabledReason });
      act(() => result.current.panelProps.onDestinationChange(LOCKED));

      expect(result.current.panelProps.isSubmitDisabled).toBe(true);
      await act(() => result.current.submit());

      expect(adapter.saveInPlace).not.toHaveBeenCalled();
      expect(params.onSaved).not.toHaveBeenCalled();
    });

    it('offers no reason for a destination whose root is not one of the panel roots', () => {
      const { result } = renderPanel({ getDisabledReason });

      expect(
        result.current.panelProps.getDisabledReason?.({
          rootKey: 'shared',
          path: ['Acme', 'Locked'],
        }),
      ).toBeUndefined();
    });

    it('keeps Save enabled for a destination without a reason', () => {
      const { result } = renderPanel({ getDisabledReason });
      act(() =>
        result.current.panelProps.onDestinationChange({
          rootKey: SaveDestinationRoot.Organization,
          path: ['Acme', 'Open'],
        }),
      );

      expect(result.current.panelProps.isSubmitDisabled).toBe(false);
    });
  });
});

describe('useResourceSavePanel — dependency namespaces and notes', () => {
  const UNIT = {
    rootKey: SaveDestinationRoot.Organization,
    path: ['Acme', 'Teams'],
  };
  const TOOLSET = {
    ...DEPENDENCY,
    id: 'toolsets/b1/Tools',
    name: 'Tools',
    type: PublishDependencyType.Toolset,
  };
  const FILE = {
    ...DEPENDENCY,
    id: 'files/b1/a.txt',
    name: 'a.txt',
    type: PublishDependencyType.File,
  };
  const directWrite = () => ({
    adapter: makeAdapter({
      saveIntoOrgUnit: vi.fn().mockResolvedValue({ id: ID }),
    }),
    canSaveDirectlyTo: (path: string[]) => path[0] === 'Acme',
    getDisabledReason: () => undefined,
    getMissingNamespacesReason: (missing: string[]) =>
      `No write access: ${missing.join(', ')}`,
  });
  const loadAndChoose = async (
    result: ReturnType<typeof renderPanel>['result'],
    dependencies: unknown[],
  ) => {
    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await waitFor(() =>
      expect(result.current.panelProps.dependencies).toHaveLength(
        dependencies.length,
      ),
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('leaves the unit folder usable when every dependency namespace is writable', async () => {
    const getMissingNamespaces = vi.fn().mockReturnValue([]);
    const { result } = renderPanel({
      ...directWrite(),
      loadDependencies: vi.fn().mockResolvedValue([DEPENDENCY, TOOLSET]),
      getMissingNamespaces,
    });

    await loadAndChoose(result, [DEPENDENCY, TOOLSET]);

    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBeUndefined();
    expect(getMissingNamespaces).toHaveBeenCalledWith(UNIT.path, [
      'prompts',
      'toolsets',
    ]);
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('disables the unit folder with a reason naming the missing namespaces', async () => {
    const { result } = renderPanel({
      ...directWrite(),
      loadDependencies: vi.fn().mockResolvedValue([DEPENDENCY, TOOLSET]),
      getMissingNamespaces: (_path, namespaces) =>
        namespaces.filter((namespace) => namespace === 'toolsets'),
    });

    await loadAndChoose(result, [DEPENDENCY, TOOLSET]);

    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBe(
      'No write access: toolsets',
    );
    expect(result.current.panelProps.isSubmitDisabled).toBe(true);
  });

  it('ignores a file dependency', async () => {
    const getMissingNamespaces = vi.fn().mockReturnValue(['files']);
    const { result } = renderPanel({
      ...directWrite(),
      loadDependencies: vi.fn().mockResolvedValue([FILE]),
      getMissingNamespaces,
    });

    await loadAndChoose(result, [FILE]);

    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBeUndefined();
    expect(getMissingNamespaces).not.toHaveBeenCalled();
  });

  it('disables nothing while no dependencies are known', () => {
    const getMissingNamespaces = vi.fn().mockReturnValue(['toolsets']);
    const { result } = renderPanel({
      ...directWrite(),
      getMissingNamespaces,
    });

    act(() => result.current.panelProps.onDestinationChange(UNIT));

    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBeUndefined();
    expect(getMissingNamespaces).not.toHaveBeenCalled();
  });

  it('does not judge a folder that is not a direct write', async () => {
    const getMissingNamespaces = vi.fn().mockReturnValue(['toolsets']);
    const { result } = renderPanel({
      ...directWrite(),
      loadDependencies: vi.fn().mockResolvedValue([TOOLSET]),
      getMissingNamespaces,
    });

    act(() => result.current.panelProps.onDestinationChange(EPAM));
    await waitFor(() =>
      expect(result.current.panelProps.dependencies).toHaveLength(1),
    );

    expect(result.current.panelProps.getDisabledReason?.(EPAM)).toBeUndefined();
    expect(getMissingNamespaces).not.toHaveBeenCalled();
  });

  it('keeps a Personal destination free of dependency reasons and notes', () => {
    const { result } = renderPanel({
      ...directWrite(),
      loadDependencies: vi.fn().mockResolvedValue([TOOLSET]),
      getMissingNamespaces: () => [OrgUnitNamespace.Toolsets],
      dependenciesNote: 'Saved together.',
      iconNote: 'Icon not copied.',
    });

    expect(
      result.current.panelProps.getDisabledReason?.(PERSONAL),
    ).toBeUndefined();
    expect(result.current.panelProps.dependenciesNote).toBeUndefined();
    expect(result.current.panelProps.destinationNote).toBeUndefined();
  });

  it('reads the dependencies while an Organization folder is only being browsed', async () => {
    const loadDependencies = vi.fn().mockResolvedValue([TOOLSET]);
    const { result } = renderPanel({
      ...directWrite(),
      loadDependencies,
    });

    act(() => result.current.panelProps.onPendingDestinationChange?.(UNIT));

    await waitFor(() => expect(loadDependencies).toHaveBeenCalledOnce());
    expect(result.current.panelProps.dependencies).toEqual([]);
  });

  it('passes the dependencies note only under the Organization root', () => {
    const { result } = renderPanel({ dependenciesNote: 'Saved together.' });

    expect(result.current.panelProps.dependenciesNote).toBeUndefined();

    act(() => result.current.panelProps.onDestinationChange(EPAM));

    expect(result.current.panelProps.dependenciesNote).toBe('Saved together.');
  });

  it('shows the icon note only on a direct write where files are not writable', () => {
    const { result } = renderPanel({
      ...directWrite(),
      getMissingNamespaces: (_path, namespaces) =>
        namespaces.filter((namespace) => namespace === 'files'),
      iconNote: 'Icon not copied.',
    });

    act(() => result.current.panelProps.onDestinationChange(EPAM));
    expect(result.current.panelProps.destinationNote).toBeUndefined();

    act(() => result.current.panelProps.onDestinationChange(UNIT));
    expect(result.current.panelProps.destinationNote).toBe('Icon not copied.');
  });

  it('shows no icon note when files are writable', () => {
    const { result } = renderPanel({
      ...directWrite(),
      getMissingNamespaces: () => [],
      iconNote: 'Icon not copied.',
    });

    act(() => result.current.panelProps.onDestinationChange(UNIT));

    expect(result.current.panelProps.destinationNote).toBeUndefined();
  });

  it('shows no icon note when the host gives none', () => {
    const { result } = renderPanel({
      ...directWrite(),
      getMissingNamespaces: () => [OrgUnitNamespace.Files],
    });

    act(() => result.current.panelProps.onDestinationChange(UNIT));

    expect(result.current.panelProps.destinationNote).toBeUndefined();
  });
});

describe('useResourceSavePanel — taken name in a direct-write folder', () => {
  const UNIT = {
    rootKey: SaveDestinationRoot.Organization,
    path: ['Acme', 'Teams'],
  };
  const TAKEN_REASON = 'Already exists in Acme / Teams';
  const checkPublishTarget = vi.fn();
  const renderDirect = (overrides: Partial<UseResourceSavePanelParams> = {}) =>
    renderPanel({
      adapter: makeAdapter({
        saveIntoOrgUnit: vi.fn().mockResolvedValue({ id: ID }),
      }),
      canSaveDirectlyTo: (path) => path[0] === 'Acme',
      publishClient: {
        publishCatalogEntity: vi.fn().mockResolvedValue({}),
        checkPublishTarget,
      },
      getDisabledReason: () => undefined,
      getTargetTakenReason: () => TAKEN_REASON,
      ...overrides,
    });
  const settle = () => act(async () => vi.advanceTimersByTimeAsync(450));

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    checkPublishTarget.mockResolvedValue({ taken: false });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks without a version for "keep version" and disables Save with the reason when the name is taken', async () => {
    checkPublishTarget.mockResolvedValue({ taken: true });
    const { result } = renderDirect();

    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();

    expect(checkPublishTarget).toHaveBeenCalledOnce();
    expect(checkPublishTarget).toHaveBeenCalledWith(
      'application',
      ID,
      'Acme/Teams',
      undefined,
    );
    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBe(
      TAKEN_REASON,
    );
    expect(result.current.panelProps.isSubmitDisabled).toBe(true);
  });

  it('keeps Save enabled when the name is free', async () => {
    const { result } = renderDirect();

    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();

    expect(checkPublishTarget).toHaveBeenCalledOnce();
    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBeUndefined();
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('gives the typed version to the reason when the new version is the taken one', async () => {
    checkPublishTarget.mockResolvedValue({ taken: true });
    const getTargetTakenReason = vi.fn().mockReturnValue(TAKEN_REASON);
    const { result } = renderDirect({ getTargetTakenReason });
    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();
    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBe(
      TAKEN_REASON,
    );
    expect(getTargetTakenReason).toHaveBeenLastCalledWith(
      ['Acme', 'Teams'],
      undefined,
    );

    act(() =>
      result.current.panelProps.version?.onVersionModeChange(
        SaveVersionMode.New,
      ),
    );
    act(() => result.current.panelProps.version?.onNewVersionChange('2.0.0'));
    await settle();

    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBe(
      TAKEN_REASON,
    );
    expect(getTargetTakenReason).toHaveBeenLastCalledWith(
      ['Acme', 'Teams'],
      '2.0.0',
    );
  });

  it('asks with the typed version once it is valid and settled, and re-enables Save when the next version is free', async () => {
    checkPublishTarget.mockImplementation(
      async (_type, _id, _folder, version) => ({ taken: version === '2.0.0' }),
    );
    const { result } = renderDirect();
    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();
    checkPublishTarget.mockClear();

    act(() =>
      result.current.panelProps.version?.onVersionModeChange(
        SaveVersionMode.New,
      ),
    );
    act(() => result.current.panelProps.version?.onNewVersionChange('2.0.0'));
    expect(checkPublishTarget).not.toHaveBeenCalled();
    await settle();

    expect(checkPublishTarget).toHaveBeenCalledOnce();
    expect(checkPublishTarget).toHaveBeenCalledWith(
      'application',
      ID,
      'Acme/Teams',
      '2.0.0',
    );
    expect(result.current.panelProps.isSubmitDisabled).toBe(true);

    act(() => result.current.panelProps.version?.onNewVersionChange('2.1.0'));
    await settle();

    expect(checkPublishTarget).toHaveBeenLastCalledWith(
      'application',
      ID,
      'Acme/Teams',
      '2.1.0',
    );
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('asks only after 400 ms without typing', async () => {
    const { result } = renderDirect();
    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();
    act(() =>
      result.current.panelProps.version?.onVersionModeChange(
        SaveVersionMode.New,
      ),
    );
    checkPublishTarget.mockClear();

    act(() => result.current.panelProps.version?.onNewVersionChange('2.0.0'));
    await act(async () => vi.advanceTimersByTimeAsync(300));
    act(() => result.current.panelProps.version?.onNewVersionChange('2.0.1'));
    await act(async () => vi.advanceTimersByTimeAsync(300));
    expect(checkPublishTarget).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(150));

    expect(checkPublishTarget).toHaveBeenCalledOnce();
    expect(checkPublishTarget).toHaveBeenCalledWith(
      'application',
      ID,
      'Acme/Teams',
      '2.0.1',
    );
  });

  it('does not ask for an invalid version or for the current one', async () => {
    const { result } = renderDirect();
    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();
    act(() =>
      result.current.panelProps.version?.onVersionModeChange(
        SaveVersionMode.New,
      ),
    );
    checkPublishTarget.mockClear();

    act(() => result.current.panelProps.version?.onNewVersionChange('abc'));
    await settle();
    act(() => result.current.panelProps.version?.onNewVersionChange('1.0.0'));
    await settle();

    expect(checkPublishTarget).not.toHaveBeenCalled();
    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBeUndefined();
  });

  it('keeps Save enabled when the check fails', async () => {
    checkPublishTarget.mockRejectedValue(new Error('boom'));
    const { result } = renderDirect();

    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();

    expect(checkPublishTarget).toHaveBeenCalledOnce();
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('discards an answer that arrives after the destination changed', async () => {
    let resolveCheck: (value: { taken: boolean }) => void = () => undefined;
    checkPublishTarget.mockReturnValue(
      new Promise((resolve) => {
        resolveCheck = resolve;
      }),
    );
    const { result } = renderDirect();

    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();
    act(() => result.current.panelProps.onDestinationChange(PERSONAL));
    await act(async () => resolveCheck({ taken: true }));
    act(() => result.current.panelProps.onDestinationChange(UNIT));

    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('asks nothing for Personal, a folder created in this session or a publication-request destination', async () => {
    checkPublishTarget.mockResolvedValue({ taken: true });
    const { result } = renderDirect();

    await settle();
    act(() => result.current.panelProps.onDestinationChange(EPAM));
    await settle();
    await act(async () =>
      result.current.panelProps.onCreateFolder(
        SaveDestinationRoot.Organization,
        ['Acme'],
        'Fresh',
      ),
    );
    act(() =>
      result.current.panelProps.onDestinationChange({
        rootKey: SaveDestinationRoot.Organization,
        path: ['Acme', 'Fresh', 'Inner'],
      }),
    );
    await settle();

    expect(checkPublishTarget).not.toHaveBeenCalled();
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('asks nothing for a resource that does not exist yet', async () => {
    const { result } = renderDirect({
      adapter: {
        publishEntityType: 'application',
        isVersioned: false,
        createIn: vi.fn(),
        saveIntoOrgUnit: vi.fn(),
      } as never,
    });

    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();

    expect(checkPublishTarget).not.toHaveBeenCalled();
  });

  it('asks nothing without a reason callback', async () => {
    const { result } = renderDirect({ getTargetTakenReason: undefined });

    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();

    expect(checkPublishTarget).not.toHaveBeenCalled();
  });

  it('asks nothing when the client has no check', async () => {
    const { result } = renderDirect({
      publishClient: {
        publishCatalogEntity: vi.fn().mockResolvedValue({}),
      },
    });

    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await settle();

    expect(checkPublishTarget).not.toHaveBeenCalled();
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });
});

describe('useResourceSavePanel — folder reference', () => {
  const UNIT = {
    rootKey: SaveDestinationRoot.Organization,
    path: ['Acme', 'Teams'],
  };
  const FOLDER = {
    ...DEPENDENCY,
    id: 'files/b1/agent__1.0.0/',
    name: 'agent__1.0.0',
    type: PublishDependencyType.File,
    isFolder: true,
  };
  const PLAIN_FILE = {
    ...FOLDER,
    id: 'files/b1/a.txt',
    name: 'a.txt',
    isFolder: false,
  };
  const NOTE = 'Refers to a folder of files, a request is sent.';
  const setup = (
    overrides: Partial<UseResourceSavePanelParams> = {},
    dependencies: unknown[] = [FOLDER],
  ) => {
    const adapter = makeAdapter({
      saveIntoOrgUnit: vi.fn().mockResolvedValue({ id: ID }),
    });
    return {
      adapter,
      ...renderPanel({
        adapter,
        canSaveDirectlyTo: (path) => path[0] === 'Acme',
        loadDependencies: vi.fn().mockResolvedValue(dependencies),
        hasAdminAccess: false,
        folderReferenceNote: NOTE,
        ...overrides,
      }),
    };
  };
  const chooseUnit = async (
    result: ReturnType<typeof renderPanel>['result'],
    count: number,
  ) => {
    act(() => result.current.panelProps.onDestinationChange(UNIT));
    await waitFor(() =>
      expect(result.current.panelProps.dependencies).toHaveLength(count),
    );
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('takes the publish rows for a user who is not a DIAL admin and shows the note', async () => {
    const { result, params, adapter } = setup();
    await chooseUnit(result, 1);

    expect(result.current.panelProps.destinationNote).toBe(NOTE);
    await act(() => result.current.submit());

    expect(adapter.saveIntoOrgUnit).not.toHaveBeenCalled();
    expect(params.publishClient.publishCatalogEntity).toHaveBeenCalledTimes(1);
    expect(params.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ isPublished: true }),
      expect.objectContaining({ isDirectWrite: false }),
    );
  });

  it('keeps the unit folder selectable', async () => {
    const getDisabledReason = vi.fn(() => undefined);
    const { result } = setup({ getDisabledReason });
    await chooseUnit(result, 1);

    expect(result.current.panelProps.getDisabledReason?.(UNIT)).toBeUndefined();
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('writes directly for a DIAL admin and shows no note', async () => {
    const { result, params, adapter } = setup({ hasAdminAccess: true });
    await chooseUnit(result, 1);

    expect(result.current.panelProps.destinationNote).toBeUndefined();
    await act(() => result.current.submit());

    expect(adapter.saveIntoOrgUnit).toHaveBeenCalledTimes(1);
    expect(params.publishClient.publishCatalogEntity).not.toHaveBeenCalled();
  });

  it('writes directly when the dependencies hold only a plain file', async () => {
    const { result, adapter } = setup({}, [PLAIN_FILE]);
    await chooseUnit(result, 1);

    expect(result.current.panelProps.destinationNote).toBeUndefined();
    await act(() => result.current.submit());

    expect(adapter.saveIntoOrgUnit).toHaveBeenCalledTimes(1);
  });

  it('shows no note and keeps the direct write while the list is empty or the read failed', async () => {
    const { result, adapter } = setup({
      loadDependencies: vi.fn().mockRejectedValue(new Error('down')),
    });
    act(() => result.current.panelProps.onDestinationChange(UNIT));

    expect(result.current.panelProps.destinationNote).toBeUndefined();
    await act(() => result.current.submit());

    expect(adapter.saveIntoOrgUnit).toHaveBeenCalledTimes(1);
  });

  it('applies only to the entity type that can refer to a folder', async () => {
    const adapter = makeAdapter({
      publishEntityType: 'toolset',
      saveIntoOrgUnit: vi.fn().mockResolvedValue({ id: ID }),
    });
    const { result } = renderPanel({
      adapter,
      canSaveDirectlyTo: (path) => path[0] === 'Acme',
      loadDependencies: vi.fn().mockResolvedValue([FOLDER]),
      hasAdminAccess: false,
      folderReferenceNote: NOTE,
    });
    await chooseUnit(result, 1);

    expect(result.current.panelProps.destinationNote).toBeUndefined();
    await act(() => result.current.submit());

    expect(adapter.saveIntoOrgUnit).toHaveBeenCalledTimes(1);
  });

  it('is unchanged when the host passes no admin flag', async () => {
    const { result, adapter } = setup({ hasAdminAccess: undefined });
    await chooseUnit(result, 1);

    expect(result.current.panelProps.destinationNote).toBeUndefined();
    await act(() => result.current.submit());

    expect(adapter.saveIntoOrgUnit).toHaveBeenCalledTimes(1);
  });

  it('shows no note for a folder that is not a direct-write folder', async () => {
    const { result } = setup();
    await chooseUnit(result, 1);
    act(() => result.current.panelProps.onDestinationChange(EPAM));

    expect(result.current.panelProps.destinationNote).toBeUndefined();
  });

  it('shows no note when the host passes none', async () => {
    const { result } = setup({ folderReferenceNote: undefined });
    await chooseUnit(result, 1);

    expect(result.current.panelProps.destinationNote).toBeUndefined();
  });
});

describe('useResourceSavePanel — access rules', () => {
  const RULE: PublicationRule = {
    source: 'roles',
    function: PublicationRuleFunction.Equal,
    targets: ['dev'],
  };
  const UNIT = {
    rootKey: SaveDestinationRoot.Organization,
    path: ['Acme', 'Teams'],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderWithRules = (
    getPublishRules = vi.fn().mockResolvedValue([RULE]),
    overrides: Partial<UseResourceSavePanelParams> = {},
  ) => {
    const publishCatalogEntity = vi.fn().mockResolvedValue({});
    const utils = renderPanel({
      areAccessRulesEnabled: true,
      ruleSourceOptions: ['roles'],
      publishClient: { publishCatalogEntity, getPublishRules },
      ...overrides,
    });
    return { ...utils, publishCatalogEntity, getPublishRules };
  };

  it('offers no rules, reads none and sends none while rules are disabled', async () => {
    const getPublishRules = vi.fn().mockResolvedValue([RULE]);
    const publishCatalogEntity = vi.fn().mockResolvedValue({});
    const { result } = renderPanel({
      publishClient: { publishCatalogEntity, getPublishRules },
    });

    const organization = result.current.panelProps.roots.find(
      (root) => root.key === SaveDestinationRoot.Organization,
    );
    expect(organization?.hasAccessRules).toBe(false);
    expect(result.current.panelProps.accessRules).toBeUndefined();

    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));
    act(() => result.current.panelProps.onDestinationChange(EPAM));
    await act(() => result.current.submit());

    expect(getPublishRules).not.toHaveBeenCalled();
    const [, , body] = publishCatalogEntity.mock.calls[0];
    expect(body).not.toHaveProperty('rules');
  });

  it('marks the Organization root as taking rules', () => {
    const { result } = renderWithRules();

    const organization = result.current.panelProps.roots.find(
      (root) => root.key === SaveDestinationRoot.Organization,
    );
    expect(organization?.hasAccessRules).toBe(true);
    expect(result.current.panelProps.accessRules?.sourceOptions).toEqual([
      'roles',
    ]);
  });

  it('loads the pending Organization folder rules once and publishes the edited ones', async () => {
    const edited = { ...RULE, targets: ['qa'] };
    const { result, getPublishRules, publishCatalogEntity } = renderWithRules();

    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));
    await waitFor(() =>
      expect(result.current.panelProps.accessRules?.rules).toEqual([RULE]),
    );
    expect(getPublishRules).toHaveBeenCalledWith('EPAM');

    act(() => result.current.panelProps.accessRules?.onRulesChange([edited]));
    act(() =>
      result.current.panelProps.onPendingDestinationChange?.({
        rootKey: SaveDestinationRoot.Personal,
        path: [],
      }),
    );
    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));
    expect(getPublishRules).toHaveBeenCalledOnce();
    expect(result.current.panelProps.accessRules?.rules).toEqual([edited]);

    act(() => result.current.panelProps.onDestinationChange(EPAM));
    await act(() => result.current.submit());

    expect(publishCatalogEntity).toHaveBeenCalledWith(
      'application',
      ID,
      expect.objectContaining({
        rules: [{ source: 'roles', function: 'EQUAL', targets: ['qa'] }],
      }),
    );
  });

  it('reads the committed folder again after another folder was browsed', async () => {
    const getPublishRules = vi.fn().mockResolvedValue([RULE]);
    const { result } = renderWithRules(getPublishRules);

    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));
    act(() => result.current.panelProps.onDestinationChange(EPAM));
    await waitFor(() =>
      expect(result.current.panelProps.isSubmitDisabled).toBe(false),
    );
    act(() =>
      result.current.panelProps.onPendingDestinationChange?.({
        rootKey: SaveDestinationRoot.Organization,
        path: ['Other'],
      }),
    );
    /* The user cancels the folder view: the committed destination stays EPAM. */
    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));

    await waitFor(() =>
      expect(getPublishRules).toHaveBeenLastCalledWith('EPAM'),
    );
    expect(getPublishRules).toHaveBeenCalledTimes(3);
  });

  it('flags a failed rules fetch', async () => {
    const { result } = renderWithRules(
      vi.fn().mockRejectedValue(new Error('boom')),
    );

    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));

    await waitFor(() =>
      expect(result.current.panelProps.accessRules?.hasLoadError).toBe(true),
    );
    expect(result.current.panelProps.accessRules?.isLoading).toBe(false);
  });

  it('blocks Save on an Organization folder while its rules load or after they fail', async () => {
    let rejectRules: (error: Error) => void = () => undefined;
    const adapter = makeAdapter();
    const { result, publishCatalogEntity } = renderWithRules(
      vi.fn(
        () =>
          new Promise<PublicationRule[]>((_resolve, reject) => {
            rejectRules = reject;
          }),
      ),
      { adapter },
    );

    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));
    act(() => result.current.panelProps.onDestinationChange(EPAM));
    expect(result.current.panelProps.isSubmitDisabled).toBe(true);

    act(() => rejectRules(new Error('boom')));
    await waitFor(() =>
      expect(result.current.panelProps.accessRules?.hasLoadError).toBe(true),
    );
    expect(result.current.panelProps.isSubmitDisabled).toBe(true);

    await act(() => result.current.submit());
    expect(adapter.saveInPlace).not.toHaveBeenCalled();
    expect(publishCatalogEntity).not.toHaveBeenCalled();
  });

  it('keeps Save enabled on a Personal folder when the last Organization rules failed', async () => {
    const { result } = renderWithRules(
      vi.fn().mockRejectedValue(new Error('boom')),
    );

    act(() => result.current.panelProps.onPendingDestinationChange?.(EPAM));
    await waitFor(() =>
      expect(result.current.panelProps.accessRules?.hasLoadError).toBe(true),
    );
    act(() => result.current.panelProps.onDestinationChange(PERSONAL));

    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('hides the rules and reads none for a direct destination', () => {
    const { result, getPublishRules } = renderWithRules(undefined, {
      adapter: makeAdapter({
        saveIntoOrgUnit: vi.fn().mockResolvedValue({ id: 'x' }),
      }),
      canSaveDirectlyTo: (path) => path[0] === 'Acme',
    });
    const isHiddenFor = result.current.panelProps.accessRules?.isHiddenFor;

    act(() => result.current.panelProps.onPendingDestinationChange?.(UNIT));
    act(() => result.current.panelProps.onDestinationChange(UNIT));

    expect(isHiddenFor?.(UNIT)).toBe(true);
    expect(isHiddenFor?.(EPAM)).toBe(false);
    expect(getPublishRules).not.toHaveBeenCalled();
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });
});

describe('useResourceSavePanel — locked in-place mode', () => {
  const UNIT_FOLDER = ['Acme', 'Teams'];
  const UNIT = { rootKey: SaveDestinationRoot.Organization, path: UNIT_FOLDER };
  const checkPublishTarget = vi.fn().mockResolvedValue({ taken: false });
  const getPublishRules = vi.fn().mockResolvedValue([]);
  const loadDependencies = vi.fn().mockResolvedValue([DEPENDENCY]);
  const renderLocked = (overrides: Partial<UseResourceSavePanelParams> = {}) =>
    renderPanel({
      adapter: makeAdapter({
        saveIntoOrgUnit: vi.fn().mockResolvedValue({ id: ID }),
      }),
      lockedInPlaceFolderPath: UNIT_FOLDER,
      canSaveDirectlyTo: () => true,
      publishClient: {
        publishCatalogEntity: vi.fn().mockResolvedValue({}),
        checkPublishTarget,
        getPublishRules,
      },
      areAccessRulesEnabled: true,
      getDisabledReason: () => 'Not here',
      getTargetTakenReason: () => 'Taken',
      loadDependencies,
      ...overrides,
    });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('starts at the Organization root with the entity folder', () => {
    const { result } = renderLocked({ currentFolderPath: ['Mine'] });

    expect(result.current.panelProps.destination).toEqual(UNIT);
  });

  it('offers no version choice and no new-version value', () => {
    const { result } = renderLocked();

    expect(result.current.panelProps.version).toBeUndefined();
    expect(result.current.panelProps.isSubmitDisabled).toBe(false);
  });

  it('reads no target, rules, dependencies or reason, and shows no note', async () => {
    const { result } = renderLocked({
      iconNote: 'Icon',
      dependenciesNote: 'x',
    });
    await act(async () => {
      await Promise.resolve();
    });

    expect(checkPublishTarget).not.toHaveBeenCalled();
    expect(getPublishRules).not.toHaveBeenCalled();
    expect(loadDependencies).not.toHaveBeenCalled();
    expect(result.current.panelProps.getDisabledReason).toBeUndefined();
    expect(result.current.panelProps.accessRules).toBeUndefined();
    expect(result.current.panelProps.dependencies).toEqual([]);
    expect(result.current.panelProps.dependenciesNote).toBeUndefined();
    expect(result.current.panelProps.destinationNote).toBeUndefined();
  });

  it('writes in place only and reports an edit, calling neither saveIntoOrgUnit nor publish', async () => {
    const { result, params } = renderLocked();

    await act(() => result.current.submit());

    const adapter = params.adapter as ResourceEditSaveAdapter;
    expect(adapter.saveInPlace).toHaveBeenCalledOnce();
    expect(adapter.saveIntoOrgUnit).not.toHaveBeenCalled();
    expect(params.publishClient.publishCatalogEntity).not.toHaveBeenCalled();
    expect(params.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ isEdited: true }),
      expect.objectContaining({ isInPlace: true, destination: UNIT }),
    );
  });

  it('keeps the panel open with the error when the write fails', async () => {
    const adapter = makeAdapter({
      saveInPlace: vi.fn().mockRejectedValue(new Error('boom')),
    });
    const { result, params } = renderLocked({ adapter });

    await act(() => result.current.submit());

    expect(params.onSaved).not.toHaveBeenCalled();
    expect(result.current.panelProps.submitError).toBe('boom');
    expect(result.current.panelProps.isSubmitting).toBe(false);
  });

  it('leaves the other modes unchanged: no in-place field and Personal start', async () => {
    const { result, params } = renderPanel();

    expect(result.current.panelProps.destination).toEqual(PERSONAL);
    await act(() => result.current.submit());

    expect(params.onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: ResourceSaveOutcome.Saved }),
      expect.not.objectContaining({ isInPlace: true }),
    );
  });
});
