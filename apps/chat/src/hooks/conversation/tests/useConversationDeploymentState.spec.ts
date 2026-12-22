import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDeployments } from '../../../context/DeploymentsContext';
import { createDeploymentsContextValue } from '../../../context/tests/deployments-context-mock';
import { useConversationDeploymentState } from '../useConversationDeploymentState';

vi.mock('../../../context/DeploymentsContext');
vi.mock('../../language/useLanguage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../language/useLanguage')>()),
  useLanguage: () => ({ language: 'en' }),
}));
vi.mock('../../catalog/useResolveCatalogIconUrl', () => ({
  useResolveCatalogIconUrl: () => (url: string) => url,
}));

const items: DeploymentItemDto[] = [
  { id: 'model', displayName: 'Model', type: 'model' },
  {
    id: 'quick-app',
    displayName: 'Quick App',
    type: 'application',
    applicationTypeSchemaId: 'schemas/quickapps2',
  },
  {
    id: 'named-quick-app',
    displayName: 'Named Quick App',
    type: 'application',
    applicationTypeSchemaId: 'schema-1',
  },
  { id: 'custom-app', displayName: 'Custom App', type: 'application' },
  {
    id: 'code-app',
    displayName: 'Code App',
    type: 'application',
    applicationTypeSchemaId: 'custom_app',
  },
];

describe('useConversationDeploymentState', () => {
  beforeEach(() => {
    vi.mocked(useDeployments).mockReturnValue(
      createDeploymentsContextValue({
        items,
        schemas: [{ id: 'schema-1', displayName: 'Quick app 2.0' }],
        selectedItemId: 'quick-app',
      }),
    );
  });

  it('filters project chat selectors to models and Quick Apps and exposes the same overlay filter', () => {
    const { result } = renderHook(() =>
      useConversationDeploymentState({
        fixedModel: undefined,
        isProjectConversation: true,
      }),
    );
    expect(result.current.deploymentItems.map(({ id }) => id)).toEqual([
      'model',
      'quick-app',
      'named-quick-app',
    ]);
    expect(
      items
        .filter((item) => result.current.deploymentFilter?.(item))
        .map(({ id }) => id),
    ).toEqual(['model', 'quick-app', 'named-quick-app']);
    expect(result.current.activeDeploymentId).toBe('quick-app');
  });

  it('restores the unrestricted selector when switching to a regular chat', () => {
    const { result, rerender } = renderHook(
      ({ isProjectConversation }) =>
        useConversationDeploymentState({
          fixedModel: undefined,
          isProjectConversation,
        }),
      { initialProps: { isProjectConversation: true } },
    );
    rerender({ isProjectConversation: false });
    expect(result.current.deploymentItems.map(({ id }) => id)).toEqual(
      items.map(({ id }) => id),
    );
    expect(result.current.deploymentFilter).toBeUndefined();
  });

  it.each(['custom-app', 'code-app'])(
    'does not expose %s as the selected deployment of a project chat',
    (selectedItemId) => {
      vi.mocked(useDeployments).mockReturnValue(
        createDeploymentsContextValue({ items, selectedItemId }),
      );
      const { result } = renderHook(() =>
        useConversationDeploymentState({
          fixedModel: undefined,
          isProjectConversation: true,
        }),
      );
      expect(result.current.activeDeploymentId).toBeNull();
      expect(result.current.selectedDeployment).toBeUndefined();
    },
  );

  it('keeps a selected model available in a project chat', () => {
    vi.mocked(useDeployments).mockReturnValue(
      createDeploymentsContextValue({ items, selectedItemId: 'model' }),
    );
    const { result } = renderHook(() =>
      useConversationDeploymentState({
        fixedModel: undefined,
        isProjectConversation: true,
      }),
    );
    expect(result.current.activeDeploymentId).toBe('model');
    expect(result.current.selectedDeployment?.id).toBe('model');
  });

  it('does not resolve an excluded application id through a compatible model reference', () => {
    vi.mocked(useDeployments).mockReturnValue(
      createDeploymentsContextValue({
        items: [
          ...items,
          {
            id: 'other-model',
            displayName: 'Other Model',
            type: 'model',
            reference: 'custom-app',
          },
        ],
        selectedItemId: 'custom-app',
      }),
    );
    const { result } = renderHook(() =>
      useConversationDeploymentState({
        fixedModel: undefined,
        isProjectConversation: true,
      }),
    );

    expect(result.current.activeDeploymentId).toBeNull();
    expect(result.current.selectedDeployment).toBeUndefined();
  });

  it('does not change the fixed-model app preview', () => {
    const { result } = renderHook(() =>
      useConversationDeploymentState({
        fixedModel: { id: 'custom-app' },
        isProjectConversation: true,
      }),
    );
    expect(result.current.deploymentFilter).toBeUndefined();
    expect(result.current.activeDeploymentId).toBe('custom-app');
    expect(result.current.fixedDeploymentItems).toEqual([
      { id: 'custom-app', displayName: undefined, iconUrl: undefined },
    ]);
  });
});
