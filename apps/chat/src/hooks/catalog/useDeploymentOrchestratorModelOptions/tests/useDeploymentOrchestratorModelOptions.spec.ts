import { ResponseError } from '@epam/ai-dial-chat-api-client';
import { act, renderHook, waitFor } from '@testing-library/react';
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
  const mockGetDeploymentConfiguration = vi.mocked(getDeploymentConfiguration);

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

  it('caches a 404 as a deployment with no orchestrator options', async () => {
    mockGetDeploymentConfiguration.mockRejectedValueOnce(
      new ResponseError(new Response(null, { status: 404 })),
    );
    const { result, rerender } = renderHook(
      ({ isEnabled }) =>
        useDeploymentOrchestratorModelOptions(['plain-model'], isEnabled),
      { initialProps: { isEnabled: true } },
    );

    await waitFor(() => {
      expect(result.current['plain-model']).toEqual({ options: [] });
    });

    rerender({ isEnabled: false });
    rerender({ isEnabled: true });

    expect(mockGetDeploymentConfiguration).toHaveBeenCalledOnce();
  });

  it('retries a transient configuration failure after the picker closes and reopens', async () => {
    mockGetDeploymentConfiguration.mockRejectedValueOnce(
      new ResponseError(new Response(null, { status: 503 })),
    );
    const initialIds = ['agent-1'];
    const { result, rerender } = renderHook(
      ({ deploymentIds, isEnabled }) =>
        useDeploymentOrchestratorModelOptions(deploymentIds, isEnabled),
      { initialProps: { deploymentIds: initialIds, isEnabled: true } },
    );

    await waitFor(() => {
      expect(mockGetDeploymentConfiguration).toHaveBeenCalledOnce();
    });
    await act(async () => {
      await Promise.resolve();
    });

    rerender({ deploymentIds: [...initialIds], isEnabled: true });
    expect(mockGetDeploymentConfiguration).toHaveBeenCalledOnce();

    rerender({ deploymentIds: initialIds, isEnabled: false });
    rerender({ deploymentIds: initialIds, isEnabled: true });

    await waitFor(() => {
      expect(mockGetDeploymentConfiguration).toHaveBeenCalledTimes(2);
      expect(result.current['agent-1'].options).toHaveLength(2);
    });
  });
});
