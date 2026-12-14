import type { CatalogItem } from '@epam/ai-dial-catalog';
import {
  getCatalogPublishDirectAvailability,
  NO_DIRECT_AVAILABILITY,
} from '@epam/ai-dial-chat-hooks/utils';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import { PublishDependencyType } from '@epam/ai-dial-publish-panel';
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogI18nKeys } from '../../../constants/translation-keys';
import {
  useAppConfig,
  useFeatureFlag,
  usePublishAccessRulesEnabled,
} from '../../../context/AppConfigContext';
import { useOrgUnitFolderGuards } from '../../publish/useOrgUnitFolderGuards';
import { useResourceVersionHistory } from '../../publish/useResourceVersionHistory';
import { useUnpublishDirectCheck } from '../../publish/useUnpublishDirectCheck';
import { useCatalogPublishing } from '../../useCatalogPublishing/useCatalogPublishing';
import {
  useCatalogPublishController,
  type UseCatalogPublishControllerParams,
} from '../useCatalogPublishController';

vi.mock('@epam/ai-dial-chat-hooks/utils', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getCatalogPublishDirectAvailability: vi.fn(),
}));

vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);

vi.mock('../../../context/OrgUnitsContext', () => ({
  useOrgUnitsContext: vi.fn(() => ({})),
}));

vi.mock('../../publish/useOrgUnitFolderGuards', () => ({
  useOrgUnitFolderGuards: vi.fn(),
}));

vi.mock('../../publish/usePublishFolders', () => ({
  usePublishFolders: () => ({
    folderItems: [],
    expandedPaths: [],
    loadingPaths: [],
    onExpandedPathsChange: vi.fn(),
    onCreatePublishFolder: vi.fn(),
    rememberPublishFolder: vi.fn(),
    hasPublishWriteAccess: true,
  }),
}));

vi.mock('../../publish/usePublishErrorNotification', () => ({
  usePublishErrorNotification: () => vi.fn(),
}));

vi.mock('../../publish/useResourceVersionHistory', () => ({
  useResourceVersionHistory: vi.fn(),
}));

vi.mock('../../publish/useUnpublishDirectCheck', () => ({
  useUnpublishDirectCheck: vi.fn(),
}));

vi.mock('../../useCatalogPublishing/useCatalogPublishing', () => ({
  useCatalogPublishing: vi.fn(),
}));

vi.mock('../../user-profile/useUserProfile', () => ({
  useUserProfile: () => ({ displayName: 'Ada Lovelace' }),
}));

const ITEM = {
  id: 'applications/u/agent',
  name: 'Agent',
  type: CatalogEntityType.Agent,
} as CatalogItem;

const DEPENDENCIES = [
  { type: PublishDependencyType.Toolset, id: 't', name: 'T' },
] as never[];

const getPublishHistory = vi.fn();
const isUnpublishVisible = vi.fn();
const handleFetchExistingRules = vi.fn();

const PARAMS: UseCatalogPublishControllerParams = {
  isSelectorMode: false,
  isAdmin: false,
  deployments: [],
  toolsets: [],
  schemas: [],
  notifyOperationSuccess: vi.fn(),
  showSuccessNotification: vi.fn(),
  refetchToolsets: vi.fn(),
  refetchSkills: vi.fn(),
  refetchPrompts: vi.fn(),
  refetchDeployments: vi.fn(),
};

const renderController = (
  overrides: Partial<UseCatalogPublishControllerParams> = {},
) =>
  renderHook(
    (params: UseCatalogPublishControllerParams) =>
      useCatalogPublishController(params),
    { initialProps: { ...PARAMS, ...overrides } },
  );

const lastGuardsActive = () =>
  vi.mocked(useOrgUnitFolderGuards).mock.lastCall?.[0].isActive;
const lastHistoryEnabled = () =>
  vi.mocked(useResourceVersionHistory).mock.lastCall?.[2];
const lastUnpublishCheckActive = () =>
  vi.mocked(useUnpublishDirectCheck).mock.lastCall?.[0].isActive;

describe('useCatalogPublishController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useAppConfig).mockReturnValue({
      config: { publicationFilterSources: ['source-a'] },
    } as never);
    vi.mocked(useFeatureFlag).mockReturnValue(true);
    vi.mocked(usePublishAccessRulesEnabled).mockReturnValue(false);
    vi.mocked(useOrgUnitFolderGuards).mockReturnValue({
      isDestinationUsable: () => true,
      getDisabledReason: () => undefined,
      canCreateFolderIn: () => true,
    } as never);
    vi.mocked(useUnpublishDirectCheck).mockReturnValue(() => false);
    vi.mocked(useCatalogPublishing).mockReturnValue({
      getPublishHistory,
      isUnpublishVisible,
      handleFetchExistingRules,
    } as never);
  });

  describe('direct-publish note', () => {
    it('names the folder reference first', () => {
      vi.mocked(getCatalogPublishDirectAvailability).mockReturnValue({
        ...NO_DIRECT_AVAILABILITY,
        hasFolderReference: true,
        missingTypes: [PublishDependencyType.Toolset],
      });
      const { result } = renderController();

      expect(
        result.current.getPublishDirectUnavailableNote?.(
          ITEM,
          ['folder'],
          DEPENDENCIES,
        ),
      ).toBe(CatalogI18nKeys.PublishDirectUnavailableFolder);
    });

    it('names the dependency types that block a direct write', () => {
      vi.mocked(getCatalogPublishDirectAvailability).mockReturnValue({
        ...NO_DIRECT_AVAILABILITY,
        missingTypes: [PublishDependencyType.Toolset],
      });
      const { result } = renderController();

      expect(
        result.current.getPublishDirectUnavailableNote?.(
          ITEM,
          ['folder'],
          DEPENDENCIES,
        ),
      ).toBe(CatalogI18nKeys.PublishDirectUnavailableDependencies);
    });

    it('returns no note when nothing is missing', () => {
      vi.mocked(getCatalogPublishDirectAvailability).mockReturnValue({
        ...NO_DIRECT_AVAILABILITY,
        isDirect: true,
      });
      const { result } = renderController();

      expect(
        result.current.getPublishDirectUnavailableNote?.(
          ITEM,
          ['folder'],
          DEPENDENCIES,
        ),
      ).toBeUndefined();
      expect(
        result.current.canPublishDirectlyTo?.(ITEM, ['folder'], DEPENDENCIES),
      ).toBe(true);
    });

    it('never publishes directly while org units are off', () => {
      vi.mocked(useFeatureFlag).mockReturnValue(false);
      const { result } = renderController();

      expect(
        result.current.canPublishDirectlyTo?.(ITEM, ['folder'], DEPENDENCIES),
      ).toBe(false);
      expect(getCatalogPublishDirectAvailability).not.toHaveBeenCalled();
    });
  });

  describe('panel gating', () => {
    it('keeps the guards and the version history idle until a panel opens', () => {
      const { result } = renderController();

      expect(lastGuardsActive()).toBe(false);
      expect(lastHistoryEnabled()).toBe(false);

      act(() => result.current.onPublishOpenChange?.(true, ITEM));

      expect(lastGuardsActive()).toBe(true);
      expect(lastHistoryEnabled()).toBe(true);
      expect(vi.mocked(useResourceVersionHistory).mock.lastCall?.[0]).toBe(
        ITEM.id,
      );

      act(() => result.current.onPublishOpenChange?.(false, ITEM));

      expect(lastGuardsActive()).toBe(false);
      expect(lastHistoryEnabled()).toBe(false);
    });

    it('keeps the guards idle in selector mode even with a panel open', () => {
      const { result } = renderController({ isSelectorMode: true });

      act(() => result.current.onPublishOpenChange?.(true, ITEM));

      expect(lastGuardsActive()).toBe(false);
    });
  });

  describe('unpublish rights', () => {
    it('loads the rights once an unpublishable item has a published folder', async () => {
      getPublishHistory.mockResolvedValue([{ folderPath: ['a'] }]);
      isUnpublishVisible.mockReturnValue(true);
      const { result } = renderController();

      expect(lastUnpublishCheckActive()).toBe(false);

      await act(async () => {
        await result.current.getPublishHistory?.(ITEM);
      });

      expect(lastUnpublishCheckActive()).toBe(true);
    });

    it('does not load the rights for an item without a publication', async () => {
      getPublishHistory.mockResolvedValue([]);
      isUnpublishVisible.mockReturnValue(true);
      const { result } = renderController();

      await act(async () => {
        await result.current.getPublishHistory?.(ITEM);
      });

      expect(lastUnpublishCheckActive()).toBe(false);
    });

    it('never loads the rights in selector mode', async () => {
      getPublishHistory.mockResolvedValue([{ folderPath: ['a'] }]);
      isUnpublishVisible.mockReturnValue(true);
      const { result } = renderController({ isSelectorMode: true });

      await act(async () => {
        await result.current.getPublishHistory?.(ITEM);
      });

      expect(lastUnpublishCheckActive()).toBe(false);
    });
  });

  describe('access rules', () => {
    it('offers no rule sources or rule fetching while access rules are off', () => {
      const { result } = renderController();

      expect(result.current.ruleSourceOptions).toBeUndefined();
      expect(result.current.onFetchExistingRules).toBeUndefined();
      expect(result.current.publishLabels?.accessRulesLabels).toBeUndefined();
    });

    it('passes the configured sources and the rule fetcher while access rules are on', () => {
      vi.mocked(usePublishAccessRulesEnabled).mockReturnValue(true);
      const { result } = renderController();

      expect(result.current.ruleSourceOptions).toEqual(['source-a']);
      expect(result.current.onFetchExistingRules).toBe(
        handleFetchExistingRules,
      );
      expect(result.current.publishLabels?.accessRulesLabels).toBeDefined();
    });
  });

  it('keeps the props and labels identical across a re-render with the same inputs', () => {
    const { result, rerender } = renderController();
    const first = result.current;

    rerender({ ...PARAMS });

    expect(result.current.publishLabels).toBe(first.publishLabels);
    expect(result.current.getPublishDisabledReason).toBe(
      first.getPublishDisabledReason,
    );
    expect(result.current.resolvePublishDependenciesLabels).toBe(
      first.resolvePublishDependenciesLabels,
    );
    expect(result.current.publishDefaultAuthor).toBe('Ada Lovelace');
  });
});
