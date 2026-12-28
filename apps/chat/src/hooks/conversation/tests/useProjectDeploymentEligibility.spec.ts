import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDeployments } from '../../../context/DeploymentsContext';
import { createDeploymentsContextValue } from '../../../context/tests/deployments-context-mock';
import { useProjectDeploymentEligibility } from '../useProjectDeploymentEligibility';

vi.mock('../../../context/DeploymentsContext');

const projectId = 'projects/bucket/project/.conversations/chat';
const items: DeploymentItemDto[] = [
  { id: 'model', displayName: 'Model', type: 'model' },
  {
    id: 'quick',
    displayName: 'Quick App',
    type: 'application',
    applicationTypeSchemaId: 'schemas/quickapps2',
  },
  { id: 'custom', displayName: 'Custom App', type: 'application' },
];

describe('useProjectDeploymentEligibility', () => {
  beforeEach(() => {
    vi.mocked(useDeployments).mockReturnValue(
      createDeploymentsContextValue({ items, selectedItemId: 'custom' }),
    );
  });

  it('gives the handler and picker the same incompatible selection and filter', () => {
    const { result } = renderHook(() =>
      useProjectDeploymentEligibility({ conversationId: projectId }),
    );
    expect(result.current.items.map(({ id }) => id)).toEqual([
      'model',
      'quick',
    ]);
    expect(result.current.selectedDeployment).toBeUndefined();
    expect(result.current.activeDeploymentId).toBeNull();
    expect(result.current.isGenerationDisabled).toBe(true);
  });

  it('uses explicit project scope for the new-project composer', () => {
    const { result } = renderHook(() =>
      useProjectDeploymentEligibility({ isProjectConversation: true }),
    );
    expect(result.current.isGenerationDisabled).toBe(true);
    expect(result.current.deploymentFilter?.(items[2])).toBe(false);
  });

  it('preserves unrestricted regular chats and fixed app-editor previews', () => {
    const { result: regularResult } = renderHook(() =>
      useProjectDeploymentEligibility({ conversationId: 'bucket/chat' }),
    );
    const { result: fixedResult } = renderHook(() =>
      useProjectDeploymentEligibility({
        conversationId: projectId,
        fixedModelId: 'custom',
      }),
    );
    for (const result of [regularResult, fixedResult]) {
      expect(result.current.isGenerationDisabled).toBe(false);
      expect(result.current.selectedDeployment?.id).toBe('custom');
      expect(result.current.deploymentFilter).toBeUndefined();
    }
  });

  it('uses an additional host filter without project-specific logic in the picker', () => {
    const { result } = renderHook(() =>
      useProjectDeploymentEligibility({
        deploymentFilter: (item) => item.id === 'model',
      }),
    );
    expect(result.current.items.map(({ id }) => id)).toEqual(['model']);
    expect(result.current.isGenerationDisabled).toBe(true);
  });
});
