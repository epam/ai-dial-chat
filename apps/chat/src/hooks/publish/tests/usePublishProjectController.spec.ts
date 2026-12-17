import * as chatHooks from '@epam/ai-dial-chat-hooks/catalog';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublishRules } from '../../../server-api/publish-rules.api';
import {
  CatalogPublishEntityType,
  getCatalogPublishDependencies,
  getCatalogPublishHistory,
  publishApiClient,
  publishCatalogEntity,
} from '../../../server-api/publish.api';
import { usePublishDependencyIconResolver } from '../usePublishDependencyIconResolver';
import { usePublishProjectController } from '../usePublishProjectController';

vi.mock('@epam/ai-dial-chat-hooks/catalog', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('@epam/ai-dial-chat-hooks/catalog')
  >()),
  usePublishHistory: vi.fn(() => []),
  usePublishDependencies: vi.fn(() => ({ dependencies: [], isLoading: false })),
  usePublishTargetGuard: vi.fn(() => ({})),
}));
vi.mock('../../../server-api/publish.api', () => ({
  CatalogPublishEntityType: { Project: 'project' },
  getCatalogPublishDependencies: vi.fn(),
  getCatalogPublishHistory: vi.fn(),
  publishApiClient: { checkPublishTarget: vi.fn() },
  publishCatalogEntity: vi.fn(),
}));
vi.mock('../../../server-api/publish-rules.api', () => ({
  getPublishRules: vi.fn(),
}));
vi.mock('../usePublishDependencyIconResolver', () => ({
  usePublishDependencyIconResolver: vi.fn(),
}));

const resolveIcon = vi.fn(() => 'icon.svg');

const renderController = () =>
  renderHook(() =>
    usePublishProjectController({ isOpen: true, projectId: 'project-1' }),
  );

describe('usePublishProjectController', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePublishDependencyIconResolver).mockReturnValue(resolveIcon);
  });

  it('loads the project history from the catalog publish history', async () => {
    vi.mocked(getCatalogPublishHistory).mockResolvedValue([
      { folderPath: 'Org/A', status: 'APPROVED' },
    ] as never);
    renderController();

    const { isOpen, entityId, loadHistory } = vi.mocked(
      chatHooks.usePublishHistory,
    ).mock.calls[0][0];
    const entries = await loadHistory('project-1');

    expect(isOpen).toBe(true);
    expect(entityId).toBe('project-1');
    expect(getCatalogPublishHistory).toHaveBeenCalledWith(
      CatalogPublishEntityType.Project,
      'project-1',
    );
    expect(entries).toHaveLength(1);
  });

  it('loads the project dependencies with the app icon resolver', async () => {
    vi.mocked(getCatalogPublishDependencies).mockResolvedValue({
      dependencies: [{ id: 'skills/a', name: 'A', type: 'skill' }],
    } as never);
    renderController();

    const { loadDependencies } = vi.mocked(chatHooks.usePublishDependencies)
      .mock.calls[0][0];
    const dependencies = await loadDependencies('project-1');

    expect(getCatalogPublishDependencies).toHaveBeenCalledWith(
      CatalogPublishEntityType.Project,
      'project-1',
    );
    expect(dependencies).toHaveLength(1);
    expect(resolveIcon).toHaveBeenCalled();
  });

  it('checks targets with the publish client for the project entity', () => {
    renderController();

    const { client, getEntity } = vi.mocked(chatHooks.usePublishTargetGuard)
      .mock.calls[0][0];

    expect(client).toBe(publishApiClient);
    expect(getEntity({})).toEqual({
      entityType: CatalogPublishEntityType.Project,
      entityId: 'project-1',
    });
  });

  it('publishes with a trimmed author and the mapped rules', async () => {
    const { result } = renderController();

    await result.current.publishProject(['Org', 'A'], '  Ann  ', [
      { source: 'roles', function: 'Equal', targets: ['admin'] },
    ] as never);

    expect(publishCatalogEntity).toHaveBeenCalledWith(
      CatalogPublishEntityType.Project,
      'project-1',
      {
        folderPath: 'Org/A',
        author: 'Ann',
        rules: [{ source: 'roles', function: 'Equal', targets: ['admin'] }],
      },
    );
  });

  it('omits a blank author and absent rules so the folder keeps its stored rules', async () => {
    const { result } = renderController();

    await result.current.publishProject(['Org'], '   ', undefined);

    expect(publishCatalogEntity).toHaveBeenCalledWith(
      CatalogPublishEntityType.Project,
      'project-1',
      { folderPath: 'Org' },
    );
  });

  it('reads the existing rules of a folder by its joined path', () => {
    const { result } = renderController();

    result.current.fetchExistingRules(['Org', 'A']);

    expect(getPublishRules).toHaveBeenCalledWith('Org/A');
  });
});
