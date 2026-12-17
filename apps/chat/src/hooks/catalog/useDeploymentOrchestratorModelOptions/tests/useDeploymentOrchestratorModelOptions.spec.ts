import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDeploymentConfiguration } from '../../../../server-api/deployments';
import { useDeploymentOrchestratorModelOptions } from '../useDeploymentOrchestratorModelOptions';

vi.mock('../../../../server-api/deployments', () => ({
  getDeploymentConfiguration: vi.fn(),
}));

const configuration = {
  properties: {
    orchestrator_model: {
      oneOf: [
        { const: 'model-a', title: 'Model A' },
        { const: 'model-b', title: 'Model B' },
      ],
      default: 'model-a',
    },
  },
};

describe('useDeploymentOrchestratorModelOptions', () => {
  const mockGetDeploymentConfiguration = vi.mocked(
    getDeploymentConfiguration,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDeploymentConfiguration.mockResolvedValue(configuration);
  });

  it('fetches each missing deployment once as the favorites list changes', async () => {
    const initialIds = ['agent-1', 'agent-2'];
    const { result, rerender } = renderHook(
      ({ deploymentIds }) =>
        useDeploymentOrchestratorModelOptions(deploymentIds, true),
      { initialProps: { deploymentIds: initialIds } },
    );

    await waitFor(() => {
      expect(mockGetDeploymentConfiguration).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(Object.keys(result.current)).toHaveLength(2);
    });

    rerender({ deploymentIds: [...initialIds] });
    expect(mockGetDeploymentConfiguration).toHaveBeenCalledTimes(2);

    rerender({ deploymentIds: [...initialIds, 'agent-3'] });

    await waitFor(() => {
      expect(mockGetDeploymentConfiguration).toHaveBeenCalledTimes(3);
    });
    expect(mockGetDeploymentConfiguration).toHaveBeenLastCalledWith('agent-3');
  });
});
