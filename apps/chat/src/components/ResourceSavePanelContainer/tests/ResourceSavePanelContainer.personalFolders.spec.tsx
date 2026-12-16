import type {
  ResourceEditSaveAdapter,
  ResourceSaveAdapter,
} from '@epam/ai-dial-chat-hooks/catalog';
import { OrgUnitsStatus } from '@epam/ai-dial-chat-hooks/utils';
import { OverlayFeature } from '@epam/ai-dial-chat-overlay';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import {
  toFolderPathKey,
  type FolderDestinationRoot,
  type PublishFolderNode,
  type StandaloneSaveToFolderPanelProps,
} from '@epam/ai-dial-publish-panel';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FC } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ButtonsI18nKeys,
  CatalogI18nKeys,
  ResourceSavePanelI18nKeys,
} from '../../../constants/translation-keys';
import { useFeatureFlag } from '../../../context/AppConfigContext';
import { useOrgUnitsContext } from '../../../context/OrgUnitsContext';
import { usePublishFolders } from '../../../hooks/publish/usePublishFolders';
import { useResourceVersionHistory } from '../../../hooks/publish/useResourceVersionHistory';
import { useUiFeature } from '../../../hooks/useUiFeature';
import { listFileFolders } from '../../../server-api/files.api';
import { NotifiableEntity } from '../../../types/entity-notification';
import ResourceSavePanelContainer from '../ResourceSavePanelContainer';

const LOADING_ROW = 'Loading folders';

interface FolderRowsProps {
  root: FolderDestinationRoot;
  items: PublishFolderNode[];
  level: number;
  onSelect: (path: string[]) => void;
}

/* Stands in for the file manager's folder tree: one treeitem per loaded folder, a loading row per fetching level. */
const FolderRows: FC<FolderRowsProps> = ({ root, items, level, onSelect }) => (
  <>
    {items.map(({ path, name, children: subfolders }) => {
      const key = toFolderPathKey(path);
      return (
        <li key={key} role="treeitem" aria-label={name} aria-level={level}>
          <button
            type="button"
            onClick={() =>
              root.onExpandedPathsChange?.(
                new Set([...(root.expandedPaths ?? []), key]),
              )
            }
          >
            Expand {name}
          </button>
          <button type="button" onClick={() => onSelect(path)}>
            Select {name}
          </button>
          <ul role="group">
            {root.loadingPaths?.has(key) && <li>{LOADING_ROW}</li>}
            {subfolders && (
              <FolderRows
                root={root}
                items={subfolders}
                level={level + 1}
                onSelect={onSelect}
              />
            )}
          </ul>
        </li>
      );
    })}
  </>
);

/* The real hook drives these roots; only the file manager's tree and drawer are replaced. */
vi.mock('@epam/ai-dial-publish-panel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-publish-panel')>()),
  StandaloneSaveToFolderPanel: (props: StandaloneSaveToFolderPanelProps) => (
    <div>
      {props.roots.map((root) => (
        <ul key={root.key} role="tree" aria-label={root.label}>
          {root.loadingPaths?.has('') && <li>{LOADING_ROW}</li>}
          <FolderRows
            root={root}
            items={root.items}
            level={1}
            onSelect={(path) =>
              props.onDestinationChange({ rootKey: root.key, path })
            }
          />
        </ul>
      ))}
      {props.foldersError && <p role="alert">{props.foldersError}</p>}
      <button type="button" onClick={props.onRetryFolders}>
        {ButtonsI18nKeys.Retry}
      </button>
      <button
        type="button"
        disabled={props.isSubmitDisabled}
        onClick={props.onSubmit}
      >
        {ButtonsI18nKeys.Save}
      </button>
    </div>
  ),
}));
vi.mock('../../../server-api/files.api', () => ({
  listFileFolders: vi.fn(),
}));
vi.mock('../../../context/AppConfigContext', () => ({
  useAppConfig: () => ({ config: {} }),
  useFeatureFlag: vi.fn(),
  usePublishAccessRulesEnabled: vi.fn(() => false),
}));
vi.mock('../../../context/OrgUnitsContext', () => ({
  useOrgUnitsContext: vi.fn(),
}));
vi.mock('../../../server-api/publish.api', () => ({
  publishCatalogEntity: vi.fn(),
  publishApiClient: {},
}));
vi.mock('../../../server-api/publish-rules.api', () => ({
  getPublishRules: vi.fn(),
}));
vi.mock('../../../hooks/useUiFeature', () => ({
  useUiFeature: vi.fn(() => true),
}));
vi.mock('../../../hooks/publish/usePublishFolders');
vi.mock('../../../hooks/publish/useResourceVersionHistory');
vi.mock('../../../hooks/publish/usePublishDependencyIconResolver', () => ({
  usePublishDependencyIconResolver: () => undefined,
}));
vi.mock('../../../hooks/resource-save/useResourceSaveNotification', () => ({
  useResourceSaveNotification: () => vi.fn(),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const APP_ID = 'applications/b1/agent__1.0.0';

const folder = (path: string) => ({
  name: path.split('/').pop() ?? path,
  path,
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
};

const makeAdapter = (): ResourceEditSaveAdapter => ({
  publishEntityType: 'application',
  isVersioned: true,
  saveInPlace: vi.fn().mockResolvedValue({ id: APP_ID }),
  saveAsNewVersion: vi.fn(),
  move: vi
    .fn()
    .mockResolvedValue({ id: 'applications/b1/Reports/agent__1.0.0' }),
});

const renderContainer = ({
  listPersonalFolders,
  adapter = makeAdapter(),
}: {
  listPersonalFolders: (path: string) => Promise<{
    folders: { name: string; path: string }[];
  }>;
  adapter?: ResourceSaveAdapter;
}) =>
  render(
    <ResourceSavePanelContainer
      isOpen
      onClose={vi.fn()}
      adapter={adapter}
      listPersonalFolders={listPersonalFolders}
      resourceId={APP_ID}
      currentFolderPath={[]}
      resourceName="Agent"
      currentVersion="1.0.0"
      resourceType={CatalogEntityType.Agent}
      typeLabel="QuickApp"
      notifiableEntity={NotifiableEntity.QuickApp}
      canPublish={false}
      onSaved={vi.fn()}
    />,
  );

const personalTree = () =>
  screen.getByRole('tree', { name: CatalogI18nKeys.FolderPersonal });

const rootFolderNames = () =>
  within(personalTree())
    .queryAllByRole('treeitem')
    .filter((row) => row.getAttribute('aria-level') === '1')
    .map((row) => row.getAttribute('aria-label'));

describe('ResourceSavePanelContainer — Personal folders', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useFeatureFlag).mockReturnValue(false);
    vi.mocked(useUiFeature).mockReturnValue(true);
    vi.mocked(useResourceVersionHistory).mockReturnValue(undefined);
    vi.mocked(usePublishFolders).mockReturnValue({
      folderItems: [],
      expandedPaths: new Set<string>(),
      loadedPaths: new Set<string>(),
      loadingPaths: new Set<string>(),
      onExpandedPathsChange: vi.fn(),
      onCreatePublishFolder: vi.fn(),
      rememberPublishFolder: vi.fn(),
      hasPublishWriteAccess: vi.fn(),
    });
    vi.mocked(useOrgUnitsContext).mockReturnValue({
      status: OrgUnitsStatus.Idle,
      ensureUnits: vi.fn(),
      refreshUnits: vi.fn(),
      isPublicFolderVisible: vi.fn(() => true),
      canCreatePublicFolderIn: vi.fn(() => true),
      canSaveAt: vi.fn(),
      canSaveDirectlyAt: vi.fn(),
      canPublishDirectlyAt: vi.fn(() => false),
      canApprovePublicationsAt: vi.fn(() => false),
      isInsideOrgUnit: vi.fn(() => false),
      canPublishAt: vi.fn(),
      hasAdminAccess: false,
    });
  });

  it("lists the type's folders and the File Manager folders once each, by name", async () => {
    const listPersonalFolders = vi.fn().mockResolvedValue({
      folders: [folder('Design'), folder('Agents')],
    });
    vi.mocked(listFileFolders).mockResolvedValue({
      folders: [folder('Reports'), folder('Design')],
    });

    renderContainer({ listPersonalFolders });

    await waitFor(() =>
      expect(rootFolderNames()).toEqual(['Agents', 'Design', 'Reports']),
    );
    expect(listPersonalFolders).toHaveBeenCalledWith('');
    expect(listFileFolders).toHaveBeenCalledWith('');
  });

  it("lists only the type's folders when the File Manager feature is off", async () => {
    vi.mocked(useUiFeature).mockReturnValue(false);
    const listPersonalFolders = vi.fn().mockResolvedValue({
      folders: [folder('Agents')],
    });

    renderContainer({ listPersonalFolders });

    await waitFor(() => expect(rootFolderNames()).toEqual(['Agents']));
    expect(useUiFeature).toHaveBeenCalledWith(OverlayFeature.FileManager);
    expect(listFileFolders).not.toHaveBeenCalled();
  });

  it('lists only the folders the backend returns, adding none of its own', async () => {
    vi.mocked(listFileFolders).mockResolvedValue({
      folders: [folder('Reports')],
    });

    renderContainer({
      listPersonalFolders: vi.fn().mockResolvedValue({ folders: [] }),
    });

    await waitFor(() => expect(rootFolderNames()).toEqual(['Reports']));
    expect(screen.queryByRole('treeitem', { name: 'clientdata' })).toBeNull();
    expect(screen.queryByRole('treeitem', { name: '.client_data' })).toBeNull();
  });

  it('lists the children of an expanded folder from both sources', async () => {
    const listPersonalFolders = vi.fn((path: string) =>
      Promise.resolve({
        folders: path === 'Design' ? [folder('Design/Audit Agents')] : [],
      }),
    );
    vi.mocked(listFileFolders).mockImplementation((path: string) =>
      Promise.resolve({
        folders:
          path === 'Design' ? [folder('Design/Mockups')] : [folder('Design')],
      }),
    );
    renderContainer({ listPersonalFolders });
    await screen.findByRole('treeitem', { name: 'Design' });

    await userEvent.click(
      screen.getByRole('button', { name: 'Expand Design' }),
    );

    const design = screen.getByRole('treeitem', { name: 'Design' });
    await waitFor(() =>
      expect(
        within(design)
          .getAllByRole('treeitem')
          .map((row) => row.getAttribute('aria-label')),
      ).toEqual(['Audit Agents', 'Mockups']),
    );
    expect(listPersonalFolders).toHaveBeenCalledWith('Design');
    expect(listFileFolders).toHaveBeenCalledWith('Design');
  });

  it('saves into a folder that exists only in File Manager by moving the resource there', async () => {
    const adapter = makeAdapter();
    vi.mocked(listFileFolders).mockResolvedValue({
      folders: [folder('Reports')],
    });
    renderContainer({
      listPersonalFolders: vi.fn().mockResolvedValue({ folders: [] }),
      adapter,
    });
    await screen.findByRole('treeitem', { name: 'Reports' });

    await userEvent.click(
      screen.getByRole('button', { name: 'Select Reports' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Save }),
    );

    await waitFor(() =>
      expect(adapter.move).toHaveBeenCalledWith(APP_ID, ['Reports']),
    );
    expect(adapter.saveInPlace).toHaveBeenCalledOnce();
  });

  it('announces a failed File Manager listing, and Retry asks both sources again', async () => {
    const listPersonalFolders = vi
      .fn()
      .mockResolvedValue({ folders: [folder('Agents')] });
    vi.mocked(listFileFolders)
      .mockRejectedValueOnce(new Error('files down'))
      .mockResolvedValueOnce({ folders: [folder('Reports')] });
    renderContainer({ listPersonalFolders });

    expect((await screen.findByRole('alert')).textContent).toBe(
      ResourceSavePanelI18nKeys.FoldersLoadFailed,
    );
    expect(rootFolderNames()).toEqual([]);

    await userEvent.click(
      screen.getByRole('button', { name: ButtonsI18nKeys.Retry }),
    );

    await waitFor(() =>
      expect(rootFolderNames()).toEqual(['Agents', 'Reports']),
    );
    expect(listPersonalFolders).toHaveBeenCalledTimes(2);
    expect(listFileFolders).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  /* The loading row is the file manager tree's own, driven by `loadingPaths`, not a kit skeleton with `useSkeletonTiming`. */
  describe('loading row of a Personal level (not a kit skeleton)', () => {
    it('keeps the loading row until both sources answer, then shows their folders together', async () => {
      const own = deferred<{ folders: { name: string; path: string }[] }>();
      const files = deferred<{ folders: { name: string; path: string }[] }>();
      vi.mocked(listFileFolders).mockReturnValue(files.promise);
      renderContainer({ listPersonalFolders: vi.fn(() => own.promise) });

      expect(within(personalTree()).getByText(LOADING_ROW)).toBeTruthy();

      await act(async () => {
        own.resolve({ folders: [folder('Agents')] });
      });

      expect(within(personalTree()).getByText(LOADING_ROW)).toBeTruthy();
      expect(rootFolderNames()).toEqual([]);

      await act(async () => {
        files.resolve({ folders: [folder('Reports')] });
      });

      expect(within(personalTree()).queryByText(LOADING_ROW)).toBeNull();
      expect(rootFolderNames()).toEqual(['Agents', 'Reports']);
    });

    it('shows no error and no empty level while a source is still loading', async () => {
      const files = deferred<{ folders: { name: string; path: string }[] }>();
      vi.mocked(listFileFolders).mockReturnValue(files.promise);
      renderContainer({
        listPersonalFolders: vi.fn().mockResolvedValue({ folders: [] }),
      });

      await act(async () => undefined);

      expect(within(personalTree()).getByText(LOADING_ROW)).toBeTruthy();
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });
});
