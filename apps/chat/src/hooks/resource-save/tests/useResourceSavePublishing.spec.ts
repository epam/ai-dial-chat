import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublishRules } from '../../../server-api/publish-rules.api';
import {
  publishApiClient,
  publishCatalogEntity,
} from '../../../server-api/publish.api';
import { usePublishDependencyIconResolver } from '../../publish/usePublishDependencyIconResolver';
import { useResourceSavePublishing } from '../useResourceSavePublishing';

vi.mock('../../../server-api/publish.api', () => ({
  publishApiClient: {
    checkPublishTarget: vi.fn(),
    getApplicationValuesPublishDependencies: vi.fn(),
  },
  publishCatalogEntity: vi.fn(),
}));
vi.mock('../../../server-api/publish-rules.api', () => ({
  getPublishRules: vi.fn(),
}));
vi.mock('../../publish/usePublishDependencyIconResolver', () => ({
  usePublishDependencyIconResolver: vi.fn(),
}));

const resolveIcon = vi.fn(() => 'icon.svg');

describe('useResourceSavePublishing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(usePublishDependencyIconResolver).mockReturnValue(resolveIcon);
  });

  it('exposes one stable publish client over the app publish requests', () => {
    const { result, rerender } = renderHook(() =>
      useResourceSavePublishing(undefined),
    );
    const first = result.current.publishClient;
    rerender();

    expect(result.current.publishClient).toBe(first);
    expect(first.publishCatalogEntity).toBe(publishCatalogEntity);
    expect(first.getPublishRules).toBe(getPublishRules);

    first.checkPublishTarget('applications' as never, 'app-1', 'Org/A');
    expect(publishApiClient.checkPublishTarget).toHaveBeenCalledWith(
      'applications',
      'app-1',
      'Org/A',
    );
  });

  it('lists no dependencies without form values', () => {
    const { result } = renderHook(() => useResourceSavePublishing(undefined));

    expect(result.current.loadDependencies).toBeUndefined();
  });

  it('lists the private dependencies of the given form values', async () => {
    const values = { schemaId: 'schema-1', values: {} } as never;
    vi.mocked(
      publishApiClient.getApplicationValuesPublishDependencies,
    ).mockResolvedValue({
      dependencies: [{ id: 'toolsets/t', name: 'T', type: 'toolset' }],
    } as never);

    const { result } = renderHook(() => useResourceSavePublishing(values));
    const dependencies = await result.current.loadDependencies?.();

    expect(
      publishApiClient.getApplicationValuesPublishDependencies,
    ).toHaveBeenCalledWith(values);
    expect(dependencies).toHaveLength(1);
    expect(resolveIcon).toHaveBeenCalled();
  });
});
