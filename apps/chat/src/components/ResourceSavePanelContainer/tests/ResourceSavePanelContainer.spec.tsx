import { ResourceNameConflictCode } from '@epam/ai-dial-chat-api-client';
import {
  ResourceSaveError,
  ResourceSaveOutcome,
  ResourceSaveVersionError,
  useResourceSavePanel,
  type ResourceSaveAdapter,
  type ResourceSaveChoice,
  type UseResourceSavePanelParams,
} from '@epam/ai-dial-chat-hooks/catalog';
import {
  OrgUnitsStatus,
  SaveDestinationRoot,
} from '@epam/ai-dial-chat-hooks/utils';
import { CatalogEntityType, OrgUnitNamespace } from '@epam/ai-dial-chat-shared';
import { SaveVersionMode } from '@epam/ai-dial-publish-panel';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AppsEditorI18nKeys,
  CatalogI18nKeys,
  PublishAccessRulesI18nKeys,
  ResourceSavePanelI18nKeys,
} from '../../../constants/translation-keys';
import {
  useFeatureFlag,
  usePublishAccessRulesEnabled,
} from '../../../context/AppConfigContext';
import { useOrgUnitsContext } from '../../../context/OrgUnitsContext';
import { usePublishFolders } from '../../../hooks/publish/usePublishFolders';
import { useResourceVersionHistory } from '../../../hooks/publish/useResourceVersionHistory';
import { NotifiableEntity } from '../../../types/entity-notification';
import ResourceSavePanelContainer from '../ResourceSavePanelContainer';

const panelProps = vi.fn();
const notifySaved = vi.fn();

vi.mock('@epam/ai-dial-publish-panel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@epam/ai-dial-publish-panel')>()),
  StandaloneSaveToFolderPanel: (props: Record<string, unknown>) => {
    panelProps(props);
    return null;
  },
}));

vi.mock('@epam/ai-dial-chat-hooks/catalog', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-chat-hooks/catalog')
  >()),
  useResourceSavePanel: vi.fn(),
}));

vi.mock('../../../context/AppConfigContext', () => ({
  useAppConfig: () => ({
    config: { publicationFilterSources: ['title', 'role', 'dial_roles'] },
  }),
  useFeatureFlag: vi.fn(),
  usePublishAccessRulesEnabled: vi.fn(() => false),
}));
vi.mock('../../../server-api/publish-rules.api', () => ({
  getPublishRules: vi.fn(),
}));
vi.mock('../../../context/OrgUnitsContext', () => ({
  useOrgUnitsContext: vi.fn(),
}));
vi.mock('../../../server-api/publish.api', () => ({
  publishCatalogEntity: vi.fn(),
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
  useResourceSaveNotification: () => notifySaved,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params == null ? key : `${key}|${JSON.stringify(params)}`,
  }),
}));

const adapter: ResourceSaveAdapter = {
  publishEntityType: 'application',
  isVersioned: true,
  saveInPlace: vi.fn(),
  saveAsNewVersion: vi.fn(),
  move: vi.fn(),
};

const flowPanelProps = {
  onSubmit: vi.fn(),
  roots: [],
  destination: { rootKey: SaveDestinationRoot.Personal, path: [] },
  onDestinationChange: vi.fn(),
  onCreateFolder: vi.fn(),
};

const organizationFolders = {
  folderItems: [],
  expandedPaths: new Set<string>(),
  loadedPaths: new Set<string>(),
  loadingPaths: new Set<string>(),
  onExpandedPathsChange: vi.fn(),
  onCreatePublishFolder: vi.fn(),
  rememberPublishFolder: vi.fn(),
  hasPublishWriteAccess: vi.fn(),
};

const renderContainer = (
  props: Partial<Parameters<typeof ResourceSavePanelContainer>[0]> = {},
) =>
  render(
    <ResourceSavePanelContainer
      isOpen
      onClose={vi.fn()}
      adapter={adapter}
      listPersonalFolders={vi.fn()}
      resourceId="applications/b1/agent__1.0.0"
      currentFolderPath={[]}
      resourceName="Agent"
      currentVersion="1.0.0"
      resourceType={CatalogEntityType.Agent}
      typeLabel="QuickApp"
      notifiableEntity={NotifiableEntity.QuickApp}
      canPublish
      onSaved={vi.fn()}
      {...props}
    />,
  );

const lastFlowParams = () =>
  vi.mocked(useResourceSavePanel).mock
    .lastCall?.[0] as UseResourceSavePanelParams;

const lastPanelProps = () =>
  panelProps.mock.lastCall?.[0] as Record<string, unknown> & {
    labels: { title: string };
  };

const refreshUnits = vi.fn();
const canSaveDirectlyAt = vi.fn();

const mockOrgUnits = (status: OrgUnitsStatus, hasAdminAccess = false) =>
  vi.mocked(useOrgUnitsContext).mockReturnValue({
    status,
    ensureUnits: vi.fn(),
    refreshUnits,
    isPublicFolderVisible: vi.fn(() => true),
    canCreatePublicFolderIn: vi.fn(() => true),
    canSaveAt: vi.fn(),
    canSaveDirectlyAt,
    canPublishDirectlyAt: vi.fn(() => false),
    canApprovePublicationsAt: vi.fn(() => false),
    isInsideOrgUnit: vi.fn(() => false),
    canPublishAt: vi.fn(),
    hasAdminAccess,
  });

describe('ResourceSavePanelContainer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useFeatureFlag).mockReturnValue(false);
    mockOrgUnits(OrgUnitsStatus.Idle);
    vi.mocked(usePublishFolders).mockReturnValue(organizationFolders);
    vi.mocked(useResourceVersionHistory).mockReturnValue(undefined);
    vi.mocked(useResourceSavePanel).mockReturnValue({
      panelProps: flowPanelProps,
      submit: vi.fn(),
    });
  });

  it('runs the flow with the Organization folders and the translated labels', () => {
    renderContainer();
    const params = lastFlowParams();
    expect(params.organizationFolders).toBe(organizationFolders);
    expect(params.labels.personalRoot).toBe(CatalogI18nKeys.FolderPersonal);
    expect(params.labels.foldersLoadError).toBe(
      ResourceSavePanelI18nKeys.FoldersLoadFailed,
    );
  });

  describe('access rules', () => {
    it("turns the flow's rules on while access rules are enabled", () => {
      vi.mocked(usePublishAccessRulesEnabled).mockReturnValue(true);

      renderContainer();

      const params = lastFlowParams();
      expect(params.areAccessRulesEnabled).toBe(true);
      expect(params.ruleSourceOptions).toEqual(['title', 'role', 'dial_roles']);
      expect(params.publishClient.getPublishRules).toEqual(
        expect.any(Function),
      );
      expect(params.labels.accessRules?.heading).toBe(
        PublishAccessRulesI18nKeys.Heading,
      );
    });

    it("keeps the flow's rules off while access rules are disabled", () => {
      vi.mocked(usePublishAccessRulesEnabled).mockReturnValue(false);

      renderContainer();

      expect(lastFlowParams().areAccessRulesEnabled).toBe(false);
    });
  });

  describe('org-unit direct save', () => {
    it('gives the flow no direct-save guard while the flag is off', () => {
      mockOrgUnits(OrgUnitsStatus.Ready);

      renderContainer();

      expect(lastFlowParams().canSaveDirectlyTo).toBeUndefined();
    });

    it('gives the flow no direct-save guard until the rights are Ready', () => {
      vi.mocked(useFeatureFlag).mockReturnValue(true);
      mockOrgUnits(OrgUnitsStatus.Loading);

      renderContainer();

      expect(lastFlowParams().canSaveDirectlyTo).toBeUndefined();
    });

    it('builds the guard from the strict check and the application namespace once Ready', () => {
      vi.mocked(useFeatureFlag).mockReturnValue(true);
      mockOrgUnits(OrgUnitsStatus.Ready);
      canSaveDirectlyAt.mockReturnValue(true);

      renderContainer();

      expect(
        lastFlowParams().canSaveDirectlyTo?.(
          ['Acme', 'Teams'],
          SaveDestinationRoot.Organization,
        ),
      ).toBe(true);
      expect(canSaveDirectlyAt).toHaveBeenCalledWith(
        'Acme/Teams',
        OrgUnitNamespace.Applications,
      );
    });

    it('gives the flow the DIAL admin flag and the folder-reference note once Ready', () => {
      vi.mocked(useFeatureFlag).mockReturnValue(true);
      mockOrgUnits(OrgUnitsStatus.Ready, true);

      renderContainer();

      expect(lastFlowParams().hasAdminAccess).toBe(true);
      expect(lastFlowParams().folderReferenceNote).toBe(
        ResourceSavePanelI18nKeys.DirectUnavailableFolder,
      );
    });

    it('tells the flow a user without DIAL admin access is not one', () => {
      vi.mocked(useFeatureFlag).mockReturnValue(true);
      mockOrgUnits(OrgUnitsStatus.Ready, false);

      renderContainer();

      expect(lastFlowParams().hasAdminAccess).toBe(false);
    });

    it('leaves the folder-reference rule off while the flag is off or the rights are not Ready', () => {
      mockOrgUnits(OrgUnitsStatus.Ready, true);
      renderContainer();
      expect(lastFlowParams().hasAdminAccess).toBeUndefined();

      vi.mocked(useFeatureFlag).mockReturnValue(true);
      mockOrgUnits(OrgUnitsStatus.Loading, true);
      renderContainer();
      expect(lastFlowParams().hasAdminAccess).toBeUndefined();
    });

    it('asks the org units to load while the panel is open, and not while it is closed', () => {
      vi.mocked(useFeatureFlag).mockReturnValue(true);
      renderContainer({ isOpen: false });
      expect(refreshUnits).not.toHaveBeenCalled();

      renderContainer({ isOpen: true });

      expect(refreshUnits).toHaveBeenCalled();
    });
  });

  it('leaves out the Organization folders when the user cannot publish', () => {
    renderContainer({ canPublish: false });
    expect(lastFlowParams().organizationFolders).toBeUndefined();
  });

  it('translates each version error', () => {
    renderContainer();
    const { getVersionError } = lastFlowParams().labels;
    expect(getVersionError(ResourceSaveVersionError.Invalid, 'x')).toBe(
      ResourceSavePanelI18nKeys.VersionInvalid,
    );
    expect(getVersionError(ResourceSaveVersionError.Unchanged, '1.0.0')).toBe(
      `${ResourceSavePanelI18nKeys.VersionUnchanged}|${JSON.stringify({ version: '1.0.0' })}`,
    );
    expect(getVersionError(ResourceSaveVersionError.Exists, '1.1.0')).toBe(
      `${ResourceSavePanelI18nKeys.VersionExists}|${JSON.stringify({ version: '1.1.0' })}`,
    );
  });

  it('reports a finished save before notifying, so the toast follows the redirect', () => {
    const calls: string[] = [];
    const onSaved = vi.fn(() => calls.push('onSaved'));
    notifySaved.mockImplementation(() => calls.push('notify'));
    renderContainer({ onSaved });
    const result = {
      outcome: ResourceSaveOutcome.Saved,
      savedId: 'id',
      isCreated: false,
      isNewVersion: false,
      isPublished: false,
      isWrittenToOrgUnit: false,
    };
    const choice: ResourceSaveChoice = {
      resourceId: 'id',
      currentFolderPath: [],
      destination: flowPanelProps.destination,
      versionMode: SaveVersionMode.Keep,
      newVersion: '',
    };

    lastFlowParams().onSaved(result, choice);

    expect(notifySaved).toHaveBeenCalledWith(result, choice);
    expect(onSaved).toHaveBeenCalledWith(result);
    expect(calls).toEqual(['onSaved', 'notify']);
  });

  describe('duplicate name and version', () => {
    const conflictError = (code?: string) =>
      Object.assign(new Error('Conflict'), {
        response: new Response(JSON.stringify({ statusCode: 409, code }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
      });
    const flowAdapter = () => lastFlowParams().adapter;

    it('turns an agent duplicate on a new version into an inline panel message', async () => {
      const saveAsNewVersion = vi
        .fn()
        .mockRejectedValue(
          conflictError(ResourceNameConflictCode.NameTakenAgent),
        );
      renderContainer({
        adapter: { ...adapter, saveAsNewVersion } as ResourceSaveAdapter,
      });

      const error = await (
        flowAdapter() as {
          saveAsNewVersion: (v: string, f: string[]) => Promise<unknown>;
        }
      )
        .saveAsNewVersion('1.1.0', [])
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ResourceSaveError);
      expect((error as Error).message).toBe(
        AppsEditorI18nKeys.ErrorNameConflictAgent,
      );
    });

    it('names a toolset when the toolset holds the identity', async () => {
      const saveInPlace = vi
        .fn()
        .mockRejectedValue(
          conflictError(ResourceNameConflictCode.NameTakenToolset),
        );
      renderContainer({
        adapter: { ...adapter, saveInPlace } as ResourceSaveAdapter,
      });

      const error = await (
        flowAdapter() as { saveInPlace: () => Promise<unknown> }
      )
        .saveInPlace()
        .catch((e: unknown) => e);

      expect((error as Error).message).toBe(
        AppsEditorI18nKeys.ErrorNameConflictToolset,
      );
    });

    it('turns a create-only duplicate into the same inline message', async () => {
      const createIn = vi
        .fn()
        .mockRejectedValue(
          conflictError(ResourceNameConflictCode.NameTakenAgent),
        );
      renderContainer({
        adapter: {
          publishEntityType: 'application',
          isVersioned: false,
          createIn,
        } as ResourceSaveAdapter,
      });

      const error = await (
        flowAdapter() as { createIn: (f: string[]) => Promise<unknown> }
      )
        .createIn([])
        .catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ResourceSaveError);
    });

    it('leaves a 409 without a duplicate code to the panel', async () => {
      const failure = conflictError();
      const saveAsNewVersion = vi.fn().mockRejectedValue(failure);
      renderContainer({
        adapter: { ...adapter, saveAsNewVersion } as ResourceSaveAdapter,
      });

      await expect(
        (
          flowAdapter() as {
            saveAsNewVersion: (v: string, f: string[]) => Promise<unknown>;
          }
        ).saveAsNewVersion('1.1.0', []),
      ).rejects.toBe(failure);
    });
  });

  it('leaves a Core 400 for an over-long path to the panel submit-error path', async () => {
    const failure = Object.assign(new Error('Bad Request'), {
      response: new Response(JSON.stringify({ statusCode: 400 }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      }),
    });
    const saveAsNewVersion = vi.fn().mockRejectedValue(failure);
    renderContainer({
      adapter: { ...adapter, saveAsNewVersion } as ResourceSaveAdapter,
    });

    await expect(
      (
        lastFlowParams().adapter as {
          saveAsNewVersion: (v: string, f: string[]) => Promise<unknown>;
        }
      ).saveAsNewVersion('v'.repeat(64), []),
    ).rejects.toBe(failure);
  });

  describe('versions history', () => {
    const versionHistory = {
      rows: [{ id: 'a', version: '1.0.0' }],
    };

    it('hands the hook result to the panel as the versionHistory prop', () => {
      vi.mocked(useResourceVersionHistory).mockReturnValue(versionHistory);

      renderContainer();

      expect(lastPanelProps().versionHistory).toBe(versionHistory);
    });

    it('asks for the history of the saved resource while the panel is open', () => {
      renderContainer();

      expect(useResourceVersionHistory).toHaveBeenLastCalledWith(
        'applications/b1/agent__1.0.0',
        CatalogEntityType.Agent,
        true,
      );
    });

    it('does not load the history while the panel is closed', () => {
      renderContainer({ isOpen: false });

      expect(useResourceVersionHistory).toHaveBeenLastCalledWith(
        'applications/b1/agent__1.0.0',
        CatalogEntityType.Agent,
        false,
      );
    });

    it('does not load the history for an unversioned resource', () => {
      renderContainer({
        currentVersion: undefined,
        resourceType: CatalogEntityType.Prompt,
      });

      expect(useResourceVersionHistory).toHaveBeenLastCalledWith(
        'applications/b1/agent__1.0.0',
        CatalogEntityType.Prompt,
        false,
      );
      expect(lastPanelProps().versionHistory).toBeUndefined();
    });
  });

  it('renders the panel with the flow state and the title naming the resource type', () => {
    renderContainer();
    const props = lastPanelProps();
    expect(props.roots).toBe(flowPanelProps.roots);
    expect(props.onSubmit).toBe(flowPanelProps.onSubmit);
    expect(props.labels.title).toBe(
      `${ResourceSavePanelI18nKeys.Title}|${JSON.stringify({ type: 'QuickApp' })}`,
    );
  });
});
