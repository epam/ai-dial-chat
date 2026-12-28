import type { DeploymentConfigurationSchema } from '@epam/ai-dial-chat-shared';
import { NotificationVariant } from '@epam/ai-dial-ui-kit';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeploymentSelectorI18nKeys } from '../../constants/translation-keys';
import { useDefaultAgentPreference } from '../../hooks/default-agent/useDefaultAgentPreference';
import * as applicationSchemasApi from '../../server-api/application-schemas';
import * as deploymentDetailsApi from '../../server-api/deployments';
import * as deploymentsApi from '../../server-api/deployments.api';
import * as toolsetsApi from '../../server-api/toolsets';
import { DefaultAgentMode } from '../../types/default-agent';
import { StorageKey } from '../../types/storage-key';
import { DeploymentsProvider, useDeployments } from '../DeploymentsContext';
import {
  useAppConfig as mockUseAppConfig,
  useFeatureFlag as mockUseFeatureFlag,
} from './app-config-context-mock';
import { createNotificationContextValue } from './notification-context-mock';

const contextMocks = vi.hoisted(() => ({
  defaultDeploymentId: null as string | null,
  selectedDeploymentId: null as string | null,
  isDefaultDeploymentPinned: false,
  setSelectedDeployment: vi.fn(),
  showNotification: vi.fn(),
  userSub: 'user-1' as string | undefined,
  overlayModelId: undefined as string | null | undefined,
}));

vi.mock('../../server-api/deployments.api');
vi.mock('../../server-api/deployments');
vi.mock('../../server-api/application-schemas');
vi.mock('../../server-api/toolsets');
vi.mock('../auth/UserContext', () => ({
  useUser: () => ({
    user: contextMocks.userSub ? { sub: contextMocks.userSub } : null,
  }),
}));
vi.mock('../AppConfigContext', async () => import('./app-config-context-mock'));
mockUseAppConfig.mockImplementation(() => ({
  config: {
    defaultDeploymentId: contextMocks.defaultDeploymentId,
  },
}));
mockUseFeatureFlag.mockImplementation((key?: string) => {
  if (key === 'defaultDeploymentPinned') {
    return contextMocks.isDefaultDeploymentPinned;
  }
  return false;
});
vi.mock('../UserConfigContext', () => ({
  useUserConfig: () => ({
    selectedDeploymentId: contextMocks.selectedDeploymentId,
    setSelectedDeployment: contextMocks.setSelectedDeployment,
  }),
}));
/* `undefined` renders outside overlay mode, as useOptionalOverlay does. */
vi.mock('../overlay/OverlayContext', () => ({
  useOptionalOverlay: () =>
    contextMocks.overlayModelId === undefined
      ? undefined
      : { modelId: contextMocks.overlayModelId },
}));
vi.mock('../NotificationContext', () => ({
  useNotification: () =>
    createNotificationContextValue(contextMocks.showNotification),
}));

const mockItem1 = {
  id: 'gpt-4o',
  displayName: 'GPT-4o',
  type: 'model' as const,
};
const mockItem2 = {
  id: 'my-app',
  displayName: 'My App',
  type: 'application' as const,
};
const mockResponse = { deployments: [mockItem1, mockItem2] };
const emptySchemas = { schemas: [] };
const mockDeploymentDetails = {
  id: mockItem1.id,
  type: 'model' as const,
};

describe('DeploymentsContext', () => {
  const mockGetDeployments = vi.mocked(deploymentsApi.getDeployments);
  const mockGetApplicationSchemas = vi.mocked(
    applicationSchemasApi.getApplicationSchemas,
  );
  const mockListToolsets = vi.mocked(toolsetsApi.listToolsets);
  const mockGetDeploymentConfiguration = vi.mocked(
    deploymentDetailsApi.getDeploymentConfiguration,
  );
  const mockGetDeploymentDetails = vi.mocked(
    deploymentDetailsApi.getDeploymentDetails,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    contextMocks.defaultDeploymentId = null;
    contextMocks.selectedDeploymentId = null;
    contextMocks.isDefaultDeploymentPinned = false;
    contextMocks.setSelectedDeployment.mockResolvedValue(undefined);
    contextMocks.userSub = 'user-1';
    contextMocks.overlayModelId = undefined;
    mockGetDeployments.mockResolvedValue(mockResponse);
    mockGetApplicationSchemas.mockResolvedValue(emptySchemas);
    mockListToolsets.mockResolvedValue({ data: [] });
    mockGetDeploymentConfiguration.mockResolvedValue({});
    mockGetDeploymentDetails.mockResolvedValue(mockDeploymentDetails);
  });

  describe('identity-keyed refetch', () => {
    it('refetches deployments/schemas/toolsets when the authenticated identity changes', async () => {
      const { result, rerender } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(mockGetDeployments).toHaveBeenCalledOnce();
      expect(mockListToolsets).toHaveBeenCalledOnce();
      expect(mockGetApplicationSchemas).toHaveBeenCalledOnce();

      mockGetDeployments.mockResolvedValueOnce({ deployments: [mockItem1] });
      contextMocks.userSub = 'user-2';
      rerender();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(mockGetDeployments).toHaveBeenCalledTimes(2);
      expect(mockListToolsets).toHaveBeenCalledTimes(2);
      expect(mockGetApplicationSchemas).toHaveBeenCalledTimes(2);
      expect(result.current.items.map((item) => item.id)).toEqual([
        mockItem1.id,
      ]);
    });

    it('does not refetch when the identity object changes but sub stays the same', async () => {
      const { result, rerender } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(mockGetDeployments).toHaveBeenCalledOnce();

      // Same sub value, simulating an in-place UserContext profile refresh.
      contextMocks.userSub = 'user-1';
      rerender();

      expect(mockGetDeployments).toHaveBeenCalledOnce();
      expect(mockListToolsets).toHaveBeenCalledOnce();
      expect(mockGetApplicationSchemas).toHaveBeenCalledOnce();
    });

    it('clears items while an identity-triggered refetch is in flight, instead of serving the previous identity snapshot', async () => {
      const { result, rerender } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.items).toEqual(mockResponse.deployments);

      let resolveRefetch: (value: typeof mockResponse) => void;
      const refetchPromise = new Promise<typeof mockResponse>((resolve) => {
        resolveRefetch = resolve;
      });
      mockGetDeployments.mockReturnValueOnce(refetchPromise);
      contextMocks.userSub = 'user-2';

      rerender();

      expect(result.current.isLoading).toBe(true);
      expect(result.current.items).toEqual([]);

      await act(async () => {
        resolveRefetch({ deployments: [mockItem1] });
        await refetchPromise;
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.items.map((item) => item.id)).toEqual([
        mockItem1.id,
      ]);
    });
  });

  it('loads items on mount and sets isLoading false on completion', async () => {
    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    expect(result.current.isLoading).toBe(true);

    await waitFor(() => {
      expect(result.current.items).toEqual(mockResponse.deployments);
      expect(result.current.isLoading).toBe(false);
    });
  });

  it('requests chat, MCP and custom-viewer deployments so viewer-only applications are listed', async () => {
    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockGetDeployments).toHaveBeenCalledWith([
      'chat',
      'mcp',
      'custom_ui',
    ]);
  });

  it('sets selectedItemId to first item on successful load', async () => {
    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBe(mockItem1.id);
    });
  });

  it('sorts deployments by displayName and selects first sorted item', async () => {
    const zebra = {
      id: 'zebra',
      displayName: 'Zebra',
      type: 'model' as const,
    };
    const alpha = {
      id: 'alpha',
      displayName: 'Alpha',
      type: 'model' as const,
    };
    mockGetDeployments.mockResolvedValueOnce({
      deployments: [zebra, alpha],
    });

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.items.map((item) => item.id)).toEqual([
        alpha.id,
        zebra.id,
      ]);
      expect(result.current.selectedItemId).toBe(alpha.id);
    });
  });

  describe('sort pinning', () => {
    it('hoists the operator-default deployment to position 0 when it sorts after other items alphabetically', async () => {
      contextMocks.isDefaultDeploymentPinned = true;
      const zAgent = {
        id: 'z-agent',
        displayName: 'Z Agent',
        type: 'model' as const,
      };
      const mAgent = {
        id: 'm-agent',
        displayName: 'M Agent',
        type: 'model' as const,
      };
      const aAgent = {
        id: 'a-agent',
        displayName: 'A Agent',
        type: 'model' as const,
      };
      mockGetDeployments.mockResolvedValueOnce({
        deployments: [zAgent, mAgent, aAgent],
      });
      contextMocks.defaultDeploymentId = 'm-agent';

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.items.map((item) => item.id)).toEqual([
          'm-agent',
          'a-agent',
          'z-agent',
        ]),
      );
    });

    it('returns a purely alphabetical list when defaultDeploymentId is null', async () => {
      contextMocks.isDefaultDeploymentPinned = true;
      const zebra = {
        id: 'z-agent',
        displayName: 'Z Agent',
        type: 'model' as const,
      };
      const alpha = {
        id: 'a-agent',
        displayName: 'A Agent',
        type: 'model' as const,
      };
      mockGetDeployments.mockResolvedValueOnce({ deployments: [zebra, alpha] });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.items.map((item) => item.id)).toEqual([
          'a-agent',
          'z-agent',
        ]),
      );
    });

    it('returns a purely alphabetical list when defaultDeploymentId is not in the catalog', async () => {
      contextMocks.isDefaultDeploymentPinned = true;
      const zebra = {
        id: 'z-agent',
        displayName: 'Z Agent',
        type: 'model' as const,
      };
      const alpha = {
        id: 'a-agent',
        displayName: 'A Agent',
        type: 'model' as const,
      };
      mockGetDeployments.mockResolvedValueOnce({ deployments: [zebra, alpha] });
      contextMocks.defaultDeploymentId = 'removed-agent';

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.items.map((item) => item.id)).toEqual([
          'a-agent',
          'z-agent',
        ]),
      );
    });
  });

  it('allows updating selectedItemId via setSelectedItemId', async () => {
    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.items.length).toBe(2));

    act(() => {
      result.current.setSelectedItemId(mockItem2.id);
    });

    expect(result.current.selectedItemId).toBe(mockItem2.id);
    expect(contextMocks.setSelectedDeployment).toHaveBeenCalledWith(
      mockItem2.id,
    );
  });

  it('does not refetch deployments/schemas/toolsets when the user selects a new deployment', async () => {
    /*
     * Mirrors UserConfigContext.setSelectedDeployment, which optimistically
     * updates its own selectedDeploymentId before the persist call resolves.
     */
    contextMocks.setSelectedDeployment.mockImplementation(
      async (id: string | null) => {
        contextMocks.selectedDeploymentId = id;
      },
    );

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(mockGetDeployments).toHaveBeenCalledOnce();
    expect(mockListToolsets).toHaveBeenCalledOnce();
    expect(mockGetApplicationSchemas).toHaveBeenCalledOnce();

    await act(async () => {
      result.current.setSelectedItemId(mockItem2.id);
    });

    expect(result.current.selectedItemId).toBe(mockItem2.id);
    expect(result.current.isLoading).toBe(false);
    expect(mockGetDeployments).toHaveBeenCalledOnce();
    expect(mockListToolsets).toHaveBeenCalledOnce();
    expect(mockGetApplicationSchemas).toHaveBeenCalledOnce();
  });

  it('does not recreate restoreDefaultSelection when a manual selection updates user config', async () => {
    contextMocks.isDefaultDeploymentPinned = true;
    contextMocks.defaultDeploymentId = mockItem1.id;
    contextMocks.setSelectedDeployment.mockImplementation(
      async (id: string | null) => {
        contextMocks.selectedDeploymentId = id;
      },
    );

    const { result, rerender } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    const restoreDefaultSelection = result.current.restoreDefaultSelection;

    await act(async () => {
      result.current.setSelectedItemId(mockItem2.id);
    });
    rerender();

    expect(result.current.restoreDefaultSelection).toBe(
      restoreDefaultSelection,
    );
    expect(result.current.selectedItemId).toBe(mockItem2.id);
  });

  /*
   * The new-chat route calls restoreDefaultSelection from an effect keyed on
   * the callback's identity. A refetch rebuilds `items`, so an identity change
   * here re-fires that effect and resets the selection to the operator default
   * behind the user's back.
   */
  it('does not recreate restoreDefaultSelection when a deployments refetch rebuilds items', async () => {
    contextMocks.isDefaultDeploymentPinned = true;
    contextMocks.defaultDeploymentId = mockItem1.id;
    contextMocks.setSelectedDeployment.mockImplementation(
      async (id: string | null) => {
        contextMocks.selectedDeploymentId = id;
      },
    );

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      result.current.setSelectedItemId(mockItem2.id);
    });
    expect(result.current.selectedItemId).toBe(mockItem2.id);

    const restoreDefaultSelection = result.current.restoreDefaultSelection;

    await act(async () => {
      await result.current.refetchDeployments();
    });

    expect(result.current.restoreDefaultSelection).toBe(
      restoreDefaultSelection,
    );
    expect(result.current.selectedItemId).toBe(mockItem2.id);
  });

  it('restoreSelectedItemId updates selectedItemId without persisting user config', async () => {
    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.items.length).toBe(2));

    act(() => {
      result.current.restoreSelectedItemId(mockItem2.id);
    });

    expect(result.current.selectedItemId).toBe(mockItem2.id);
    expect(contextMocks.setSelectedDeployment).not.toHaveBeenCalled();
  });

  it('restoreSelectedItemId returns the normalised catalog id when called with a reference', async () => {
    const appWithReference = {
      id: 'applications/bucket/My%20App__1.0',
      reference: 'my-app-ref',
      displayName: 'My App',
      type: 'application' as const,
    };
    mockGetDeployments.mockResolvedValueOnce({
      deployments: [mockItem1, appWithReference],
    });
    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.items.length).toBe(2));

    let returned: string | undefined;
    act(() => {
      returned = result.current.restoreSelectedItemId('my-app-ref');
    });

    expect(returned).toBe('applications/bucket/My%20App__1.0');
    expect(result.current.selectedItemId).toBe(
      'applications/bucket/My%20App__1.0',
    );
  });

  it('restoreDefaultSelection re-applies the operator default over a stale in-memory value when operator default is configured', async () => {
    contextMocks.isDefaultDeploymentPinned = true;
    contextMocks.defaultDeploymentId = mockItem1.id;

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() =>
      expect(result.current.selectedItemId).toBe(mockItem1.id),
    );

    act(() => {
      result.current.restoreSelectedItemId(mockItem2.id);
    });
    expect(result.current.selectedItemId).toBe(mockItem2.id);

    act(() => {
      result.current.restoreDefaultSelection();
    });

    expect(result.current.selectedItemId).toBe(mockItem1.id);
    expect(contextMocks.setSelectedDeployment).not.toHaveBeenCalled();
  });

  it('restoreDefaultSelection uses the user-persisted preference when no operator default is configured', async () => {
    contextMocks.selectedDeploymentId = mockItem1.id;

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() =>
      expect(result.current.selectedItemId).toBe(mockItem1.id),
    );

    act(() => {
      result.current.restoreSelectedItemId(mockItem2.id);
    });
    expect(result.current.selectedItemId).toBe(mockItem2.id);

    act(() => {
      result.current.restoreDefaultSelection();
    });

    expect(result.current.selectedItemId).toBe(mockItem1.id);
    expect(contextMocks.setSelectedDeployment).not.toHaveBeenCalled();
  });

  it('keeps alphabetical order and user preference when default pinning is disabled', async () => {
    contextMocks.defaultDeploymentId = mockItem2.id;
    contextMocks.selectedDeploymentId = mockItem1.id;

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.items.map((item) => item.id)).toEqual([
        mockItem1.id,
        mockItem2.id,
      ]);
      expect(result.current.selectedItemId).toBe(mockItem1.id);
    });

    act(() => {
      result.current.restoreSelectedItemId(mockItem2.id);
      result.current.restoreDefaultSelection();
    });

    expect(result.current.selectedItemId).toBe(mockItem1.id);
  });

  it('restoreDefaultSelection falls back to the operator default when there is no persisted preference', async () => {
    contextMocks.isDefaultDeploymentPinned = true;
    contextMocks.defaultDeploymentId = mockItem2.id;

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() =>
      expect(result.current.selectedItemId).toBe(mockItem2.id),
    );

    act(() => {
      result.current.restoreSelectedItemId(mockItem1.id);
    });
    expect(result.current.selectedItemId).toBe(mockItem1.id);

    act(() => {
      result.current.restoreDefaultSelection();
    });

    expect(result.current.selectedItemId).toBe(mockItem2.id);
  });

  it('uses selected deployment from user config when it exists in the list', async () => {
    contextMocks.selectedDeploymentId = mockItem2.id;

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });
  });

  it('prefers the operator default over the user-persisted preference when both are set', async () => {
    contextMocks.isDefaultDeploymentPinned = true;
    contextMocks.defaultDeploymentId = mockItem2.id;
    contextMocks.selectedDeploymentId = mockItem1.id;

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });
  });

  it('applies pinning when app config arrives after deployments', async () => {
    contextMocks.selectedDeploymentId = mockItem1.id;

    const { result, rerender } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBe(mockItem1.id);
    });

    contextMocks.defaultDeploymentId = mockItem2.id;
    contextMocks.isDefaultDeploymentPinned = true;
    rerender();

    await waitFor(() => {
      expect(result.current.items.map((item) => item.id)).toEqual([
        mockItem2.id,
        mockItem1.id,
      ]);
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });
  });

  it.each([
    [
      'user selection',
      (setSelection: (id: string) => void) => setSelection(mockItem2.id),
    ],
    [
      'conversation restoration',
      (
        _setSelection: (id: string) => void,
        restoreSelection: (id: string) => void,
      ) => restoreSelection(mockItem2.id),
    ],
  ])(
    'does not override an explicit %s when app config arrives late',
    async (_name, select) => {
      const { result, rerender } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));

      act(() => {
        select(
          result.current.setSelectedItemId,
          result.current.restoreSelectedItemId,
        );
      });

      contextMocks.defaultDeploymentId = mockItem1.id;
      contextMocks.isDefaultDeploymentPinned = true;
      rerender();

      await waitFor(() => {
        expect(result.current.selectedItemId).toBe(mockItem2.id);
      });
    },
  );

  it('uses operator default when user config selected deployment is absent', async () => {
    contextMocks.isDefaultDeploymentPinned = true;
    contextMocks.defaultDeploymentId = mockItem2.id;

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });
  });

  it('falls back to first sorted deployment when configured ids are stale', async () => {
    contextMocks.selectedDeploymentId = 'missing-user-selection';
    contextMocks.defaultDeploymentId = 'missing-default';

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBe(mockItem1.id);
    });
  });

  it('skips hidden deployments when resolving the pinned default, the stored preference and the first-item fallback', async () => {
    contextMocks.isDefaultDeploymentPinned = true;
    contextMocks.defaultDeploymentId = mockItem1.id;
    contextMocks.selectedDeploymentId = mockItem1.id;
    mockGetDeployments.mockResolvedValue({
      deployments: [{ ...mockItem1, isHidden: true }, mockItem2],
    });

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });
  });

  it('keeps an explicitly restored hidden deployment selected', async () => {
    mockGetDeployments.mockResolvedValue({
      deployments: [mockItem1, { ...mockItem2, isHidden: true }],
    });

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    act(() => {
      result.current.restoreSelectedItemId(mockItem2.id);
    });

    expect(result.current.selectedItemId).toBe(mockItem2.id);
  });

  it('throws when useDeployments is called outside DeploymentsProvider', () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    expect(() => {
      renderHook(() => useDeployments());
    }).toThrow('useDeployments must be used within a DeploymentsProvider');

    consoleError.mockRestore();
  });

  it('unmount before fetch completes — no setState called', async () => {
    let resolve: ((v: typeof mockResponse) => void) | undefined;
    mockGetDeployments.mockImplementationOnce(
      () =>
        new Promise<typeof mockResponse>((res) => {
          resolve = res;
        }),
    );

    const { result, unmount } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    expect(result.current.isLoading).toBe(true);
    unmount();

    await act(async () => {
      resolve?.(mockResponse);
    });

    // State should not have updated after unmount (no error thrown)
    expect(result.current.isLoading).toBe(true);
    expect(result.current.items).toEqual([]);
  });

  describe('conversation restored before the catalog loads (#9275)', () => {
    const loopAgent = {
      id: 'applications/bucket/My%20Loop%20Agent__1.0',
      reference: 'loop-agent-ref',
      displayName: 'My Loop Agent',
      type: 'application' as const,
    };

    const renderWithPendingCatalog = () => {
      let resolveDeployments: (value: { deployments: unknown[] }) => void;
      const pending = new Promise<{ deployments: unknown[] }>((resolve) => {
        resolveDeployments = resolve;
      });
      mockGetDeployments.mockReturnValueOnce(
        pending as ReturnType<typeof deploymentsApi.getDeployments>,
      );
      const view = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });
      const resolveCatalog = async () => {
        await act(async () => {
          resolveDeployments({ deployments: [mockItem1, loopAgent] });
          await pending;
        });
        await waitFor(() => expect(view.result.current.isLoading).toBe(false));
      };
      return { ...view, resolveCatalog };
    };

    it.each([
      ['reference', loopAgent.reference],
      ['raw, unencoded id', 'applications/bucket/My Loop Agent__1.0'],
      ['catalog id', loopAgent.id],
    ])(
      'keeps the conversation agent addressed by its %s instead of falling back to the default',
      async (_label, storedId) => {
        contextMocks.defaultDeploymentId = mockItem1.id;
        const { result, resolveCatalog } = renderWithPendingCatalog();

        act(() => {
          result.current.restoreSelectedItemId(storedId);
        });
        await resolveCatalog();

        expect(result.current.selectedItemId).toBe(loopAgent.id);
      },
    );
  });

  it('resets selectedItemId when previously selected id is not in new items', async () => {
    mockGetDeployments.mockResolvedValueOnce({
      deployments: [mockItem2],
    });

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });
  });

  it('sets error on fetch failure and isLoading to false', async () => {
    mockGetDeployments.mockRejectedValueOnce(new Error('Network error'));

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(Error);
      expect(result.current.error?.message).toBe('Network error');
      expect(result.current.isLoading).toBe(false);
    });
  });

  it('resolves selection from a later-populated list once user config is known, without a full reload', async () => {
    mockGetDeployments.mockResolvedValueOnce({ deployments: [] });

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => expect(result.current.selectedItemId).toBeNull());
    expect(mockGetDeployments).toHaveBeenCalledOnce();

    contextMocks.selectedDeploymentId = mockItem2.id;
    mockGetDeployments.mockResolvedValueOnce({
      deployments: [mockItem1, mockItem2],
    });

    await act(async () => {
      await result.current.refetchDeployments();
    });

    await waitFor(() =>
      expect(result.current.selectedItemId).toBe(mockItem2.id),
    );
    /*
     * refetchDeployments accounts for the second getDeployments call — the
     * fix must not additionally re-trigger the full loadDeployments sequence.
     */
    expect(mockGetDeployments).toHaveBeenCalledTimes(2);
    expect(mockListToolsets).toHaveBeenCalledOnce();
    expect(mockGetApplicationSchemas).toHaveBeenCalledOnce();
  });

  it('sets null selectedItemId when deployments list is empty', async () => {
    mockGetDeployments.mockResolvedValueOnce({ deployments: [] });

    const { result } = renderHook(() => useDeployments(), {
      wrapper: DeploymentsProvider,
    });

    await waitFor(() => {
      expect(result.current.selectedItemId).toBeNull();
    });
  });

  describe('schema icon enrichment', () => {
    it('uses schema iconUrl as fallback for application deployment without own icon', async () => {
      const appWithSchema = {
        id: 'app-no-icon',
        displayName: 'App',
        type: 'application' as const,
        applicationTypeSchemaId: 'schema-abc',
      };
      mockGetDeployments.mockResolvedValueOnce({
        deployments: [appWithSchema],
      });
      mockGetApplicationSchemas.mockResolvedValueOnce({
        schemas: [
          {
            id: 'schema-abc',
            displayName: 'Quick App',
            iconUrl: 'files/bucket/icon.png',
          },
        ],
      });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.items[0].iconUrl).toBe('files/bucket/icon.png');
      });
    });

    it('leaves iconUrl undefined when no matching schema exists', async () => {
      const appWithSchema = {
        id: 'app-no-icon',
        displayName: 'App',
        type: 'application' as const,
        applicationTypeSchemaId: 'schema-xyz',
      };
      mockGetDeployments.mockResolvedValueOnce({
        deployments: [appWithSchema],
      });
      mockGetApplicationSchemas.mockResolvedValueOnce({
        schemas: [{ id: 'schema-abc', displayName: 'Other Schema' }],
      });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.items[0].iconUrl).toBeUndefined();
      });
    });

    it('own iconUrl always wins over matching schema iconUrl', async () => {
      const appWithOwnIcon = {
        id: 'app-own-icon',
        displayName: 'App',
        type: 'application' as const,
        iconUrl: 'own.svg',
        applicationTypeSchemaId: 'schema-abc',
      };
      mockGetDeployments.mockResolvedValueOnce({
        deployments: [appWithOwnIcon],
      });
      mockGetApplicationSchemas.mockResolvedValueOnce({
        schemas: [
          {
            id: 'schema-abc',
            displayName: 'Quick App',
            iconUrl: 'schema-icon.png',
          },
        ],
      });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.items[0].iconUrl).toBe('own.svg');
      });
    });

    it('model deployments are never enriched with schema iconUrl', async () => {
      const model = {
        id: 'gpt-4o',
        displayName: 'GPT-4o',
        type: 'model' as const,
      };
      mockGetDeployments.mockResolvedValueOnce({ deployments: [model] });
      mockGetApplicationSchemas.mockResolvedValueOnce({
        schemas: [{ id: 'schema-abc', iconUrl: 'schema-icon.png' }],
      });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.items[0].iconUrl).toBeUndefined();
      });
    });

    it('toolset deployments are never enriched with schema iconUrl', async () => {
      const toolset = {
        id: 'search-tool',
        displayName: 'Search Tool',
        type: 'toolset' as const,
      };
      mockGetDeployments.mockResolvedValueOnce({ deployments: [toolset] });
      mockGetApplicationSchemas.mockResolvedValueOnce({
        schemas: [{ id: 'schema-abc', iconUrl: 'schema-icon.png' }],
      });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.items[0].iconUrl).toBeUndefined();
      });
    });

    it('schema fetch failure does not set error and deployments still load', async () => {
      mockGetApplicationSchemas.mockRejectedValueOnce(
        new Error('Schema fetch failed'),
      );

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.error).toBeNull();
        expect(result.current.items).toEqual(mockResponse.deployments);
      });
    });
  });

  describe('schemas in context', () => {
    it('exposes schemas from successful fetch in context value', async () => {
      const schemaList = [
        { id: 'schema-abc', displayName: 'Quick App 2.0' },
        { id: 'schema-xyz', displayName: 'Toolset' },
      ];
      mockGetApplicationSchemas.mockResolvedValueOnce({ schemas: schemaList });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.schemas).toEqual(schemaList);
      });
    });

    it('exposes empty schemas array when fetch fails', async () => {
      mockGetApplicationSchemas.mockRejectedValueOnce(
        new Error('Schema fetch failed'),
      );

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.schemas).toEqual([]);
      });
    });

    it('initial schemas value is an empty array', () => {
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      expect(result.current.schemas).toEqual([]);
    });
  });

  describe('toolsets in context', () => {
    it('exposes sorted toolsets from the dedicated toolsets API', async () => {
      const zebra = {
        id: 'toolsets/b/zebra__0.0.1',
        toolset: 'toolsets/b/zebra__0.0.1',
        displayName: 'Zebra Toolset',
      };
      const alpha = {
        id: 'toolsets/b/alpha__0.0.1',
        toolset: 'toolsets/b/alpha__0.0.1',
        displayName: 'Alpha Toolset',
      };
      mockListToolsets.mockResolvedValueOnce({ data: [zebra, alpha] });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.toolsets.map((item) => item.id)).toEqual([
          alpha.id,
          zebra.id,
        ]);
      });
    });

    it('keeps deployments available when toolsets fetch fails', async () => {
      mockListToolsets.mockRejectedValueOnce(new Error('Toolsets failed'));

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.isLoading).toBe(false);
        expect(result.current.error).toBeNull();
        expect(result.current.items).toEqual(mockResponse.deployments);
        expect(result.current.toolsets).toEqual([]);
      });
    });

    it('refetchToolsets re-fetches and exposes the newly created toolset', async () => {
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.toolsets).toEqual([]);

      const created = {
        id: 'toolsets/b/new-tool__0.0.1',
        toolset: 'toolsets/b/new-tool__0.0.1',
        displayName: 'New Tool',
      };
      mockListToolsets.mockResolvedValueOnce({ data: [created] });

      await act(async () => {
        await result.current.refetchToolsets();
      });

      expect(result.current.toolsets.map((item) => item.id)).toEqual([
        created.id,
      ]);
    });

    it('ignores a stale initial-load response that resolves after refetchToolsets', async () => {
      let resolveInitialLoad: (
        value: Awaited<ReturnType<typeof toolsetsApi.listToolsets>>,
      ) => void;
      const initialLoadPromise = new Promise<
        Awaited<ReturnType<typeof toolsetsApi.listToolsets>>
      >((resolve) => {
        resolveInitialLoad = resolve;
      });
      mockListToolsets.mockReturnValueOnce(initialLoadPromise);

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      const created = {
        id: 'toolsets/b/new-tool__0.0.1',
        toolset: 'toolsets/b/new-tool__0.0.1',
        displayName: 'New Tool',
      };
      // The initial load is still in flight when refetch is triggered.
      mockListToolsets.mockResolvedValueOnce({ data: [created] });
      await act(async () => {
        await result.current.refetchToolsets();
      });

      expect(result.current.toolsets.map((item) => item.id)).toEqual([
        created.id,
      ]);

      /*
       * The slower initial-load response arrives afterwards and must not
       * clobber the fresher refetch result.
       */
      await act(async () => {
        resolveInitialLoad({ data: [] });
        await initialLoadPromise;
      });

      expect(result.current.toolsets.map((item) => item.id)).toEqual([
        created.id,
      ]);
    });

    it('refetchToolsets leaves toolsets unchanged when the re-fetch fails', async () => {
      const existing = {
        id: 'toolsets/b/alpha__0.0.1',
        toolset: 'toolsets/b/alpha__0.0.1',
        displayName: 'Alpha Toolset',
      };
      mockListToolsets.mockResolvedValueOnce({ data: [existing] });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.toolsets.map((item) => item.id)).toEqual([
          existing.id,
        ]),
      );

      mockListToolsets.mockRejectedValueOnce(new Error('Toolsets failed'));

      await act(async () => {
        await result.current.refetchToolsets();
      });

      expect(result.current.toolsets.map((item) => item.id)).toEqual([
        existing.id,
      ]);
      expect(contextMocks.showNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        message: DeploymentSelectorI18nKeys.RefetchToolsetsFailed,
      });
    });

    it('refetchDeployments re-fetches and exposes the updated deployment list', async () => {
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.items).toEqual(mockResponse.deployments);

      mockGetDeployments.mockResolvedValueOnce({ deployments: [mockItem1] });

      await act(async () => {
        await result.current.refetchDeployments();
      });

      expect(result.current.items.map((item) => item.id)).toEqual([
        mockItem1.id,
      ]);
    });

    it('ignores a stale initial-load response that resolves after refetchDeployments', async () => {
      let resolveInitialLoad: (value: typeof mockResponse) => void;
      const initialLoadPromise = new Promise<typeof mockResponse>((resolve) => {
        resolveInitialLoad = resolve;
      });
      mockGetDeployments.mockReturnValueOnce(initialLoadPromise);

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      // The initial load is still in flight when refetch is triggered.
      mockGetDeployments.mockResolvedValueOnce({ deployments: [mockItem1] });
      await act(async () => {
        await result.current.refetchDeployments();
      });

      expect(result.current.items.map((item) => item.id)).toEqual([
        mockItem1.id,
      ]);

      /*
       * The slower initial-load response arrives afterwards and must not
       * clobber the fresher refetch result.
       */
      await act(async () => {
        resolveInitialLoad(mockResponse);
        await initialLoadPromise;
      });

      expect(result.current.items.map((item) => item.id)).toEqual([
        mockItem1.id,
      ]);
    });

    it('refetchDeployments leaves deployments unchanged when the re-fetch fails', async () => {
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.items).toEqual(mockResponse.deployments);

      mockGetDeployments.mockRejectedValueOnce(new Error('Deployments failed'));

      await act(async () => {
        await result.current.refetchDeployments();
      });

      expect(result.current.items).toEqual(mockResponse.deployments);
      expect(contextMocks.showNotification).toHaveBeenCalledWith({
        variant: NotificationVariant.Error,
        message: DeploymentSelectorI18nKeys.RefetchDeploymentsFailed,
      });
    });
  });

  describe('selectedDeploymentDetails', () => {
    it('fetches configuration and details in parallel when a deployment is selected', async () => {
      let resolveConfiguration: (value: DeploymentConfigurationSchema) => void;
      const configurationPromise = new Promise<DeploymentConfigurationSchema>(
        (resolve) => {
          resolveConfiguration = resolve;
        },
      );
      let resolveDetails: (value: typeof mockDeploymentDetails) => void;
      const detailsPromise = new Promise<typeof mockDeploymentDetails>(
        (resolve) => {
          resolveDetails = resolve;
        },
      );
      mockGetDeploymentConfiguration.mockReturnValueOnce(configurationPromise);
      mockGetDeploymentDetails.mockReturnValueOnce(detailsPromise);

      renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(mockGetDeploymentConfiguration).toHaveBeenCalledWith(
          mockItem1.id,
        );
        expect(mockGetDeploymentDetails).toHaveBeenCalledWith(mockItem1.id);
      });

      await act(async () => {
        resolveConfiguration({});
        resolveDetails(mockDeploymentDetails);
        await Promise.all([configurationPromise, detailsPromise]);
      });
    });

    it('clears the previous configuration as soon as the selected deployment changes', async () => {
      mockGetDeploymentConfiguration.mockResolvedValueOnce({
        title: 'First deployment config',
      });
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.selectedDeploymentConfiguration).toEqual({
          title: 'First deployment config',
        }),
      );
      expect(result.current.isSelectedDeploymentConfigurationSettled).toBe(
        true,
      );

      let resolveNextConfiguration: (
        value: DeploymentConfigurationSchema,
      ) => void;
      const nextConfigurationPromise =
        new Promise<DeploymentConfigurationSchema>((resolve) => {
          resolveNextConfiguration = resolve;
        });
      mockGetDeploymentConfiguration.mockReturnValueOnce(
        nextConfigurationPromise,
      );

      act(() => result.current.setSelectedItemId(mockItem2.id));

      expect(result.current.selectedItemId).toBe(mockItem2.id);
      expect(result.current.selectedDeploymentConfiguration).toBeNull();
      expect(result.current.isSelectedDeploymentConfigurationSettled).toBe(
        false,
      );
      await waitFor(() =>
        expect(mockGetDeploymentConfiguration).toHaveBeenLastCalledWith(
          mockItem2.id,
        ),
      );

      await act(async () => {
        resolveNextConfiguration({ title: 'Second deployment config' });
        await nextConfigurationPromise;
      });

      expect(result.current.selectedDeploymentConfiguration).toEqual({
        title: 'Second deployment config',
      });
      expect(result.current.isSelectedDeploymentConfigurationSettled).toBe(
        true,
      );
    });

    it('marks configuration settled when the selected deployment request fails', async () => {
      mockGetDeploymentConfiguration.mockRejectedValueOnce(
        new Error('Configuration unavailable'),
      );

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.selectedItemId).toBe(mockItem1.id),
      );
      await waitFor(() =>
        expect(result.current.isSelectedDeploymentConfigurationSettled).toBe(
          true,
        ),
      );
      expect(result.current.selectedDeploymentConfiguration).toBeNull();
    });

    it('sets selectedDeploymentDetails on successful fetch', async () => {
      mockGetDeploymentDetails.mockResolvedValue(mockDeploymentDetails);

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => {
        expect(result.current.selectedDeploymentDetails).toEqual(
          mockDeploymentDetails,
        );
        expect(result.current.isDeploymentDetailsLoading).toBe(false);
      });
    });

    it('sets selectedDeploymentDetails to null on fetch failure without affecting configuration', async () => {
      mockGetDeploymentDetails.mockRejectedValue(new Error('Details failed'));
      mockGetDeploymentConfiguration.mockResolvedValue({
        title: 'GPT-4o config',
      });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.selectedItemId).toBe(mockItem1.id),
      );
      await waitFor(() =>
        expect(result.current.selectedDeploymentConfiguration).toEqual({
          title: 'GPT-4o config',
        }),
      );
      expect(result.current.isDeploymentDetailsLoading).toBe(false);
      expect(result.current.selectedDeploymentDetails).toBeNull();
    });

    it('clears details and skips the request when no deployment is selected', async () => {
      mockGetDeployments.mockResolvedValueOnce({ deployments: [] });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() => expect(result.current.selectedItemId).toBeNull());

      expect(result.current.selectedDeploymentConfiguration).toBeNull();
      expect(result.current.selectedDeploymentDetails).toBeNull();
      expect(result.current.isDeploymentDetailsLoading).toBe(false);
      expect(mockGetDeploymentConfiguration).not.toHaveBeenCalled();
      expect(mockGetDeploymentDetails).not.toHaveBeenCalled();
    });

    it('hides the previous deployment schema during render on selection change, before the new fetch resolves', async () => {
      // First selection's schema loads immediately.
      mockGetDeploymentConfiguration.mockResolvedValueOnce({
        title: 'GPT-4o config',
      });

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.selectedItemId).toBe(mockItem1.id),
      );
      await waitFor(() =>
        expect(result.current.selectedDeploymentConfiguration).toEqual({
          title: 'GPT-4o config',
        }),
      );

      // Switch selection while the new configuration fetch is still pending.
      let resolveSecondConfig: (value: DeploymentConfigurationSchema) => void;
      const secondConfigPromise = new Promise<DeploymentConfigurationSchema>(
        (resolve) => {
          resolveSecondConfig = resolve;
        },
      );
      mockGetDeploymentConfiguration.mockReturnValueOnce(secondConfigPromise);
      act(() => {
        result.current.setSelectedItemId(mockItem2.id);
      });

      /*
       * Same commit: the exposed schema must already be null (render-time
       * mismatch guard), not the previous deployment's schema.
       */
      expect(result.current.selectedDeploymentConfiguration).toBeNull();

      // When the new fetch resolves, the new schema is exposed.
      await act(async () => {
        resolveSecondConfig!({ title: 'My App config' });
        await secondConfigPromise;
      });
      await waitFor(() =>
        expect(result.current.selectedDeploymentConfiguration).toEqual({
          title: 'My App config',
        }),
      );
    });

    it('discards a stale details response after the selection changes again', async () => {
      let resolveFirstDetails: (value: typeof mockDeploymentDetails) => void;
      const firstDetailsPromise = new Promise<typeof mockDeploymentDetails>(
        (resolve) => {
          resolveFirstDetails = resolve;
        },
      );
      mockGetDeploymentDetails.mockReturnValueOnce(firstDetailsPromise);

      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.selectedItemId).toBe(mockItem1.id),
      );

      const secondDetails = { id: mockItem2.id, type: 'application' as const };
      mockGetDeploymentDetails.mockResolvedValueOnce(secondDetails);

      act(() => {
        result.current.setSelectedItemId(mockItem2.id);
      });

      await waitFor(() =>
        expect(result.current.selectedDeploymentDetails).toEqual(secondDetails),
      );

      await act(async () => {
        resolveFirstDetails(mockDeploymentDetails);
        await firstDetailsPromise;
      });

      // The stale first-selection response must not clobber the newer one.
      expect(result.current.selectedDeploymentDetails).toEqual(secondDetails);
    });

    it('does not refetch details when the selected deployment id is unchanged', async () => {
      const { result, rerender } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });

      await waitFor(() =>
        expect(result.current.selectedDeploymentDetails).toEqual(
          mockDeploymentDetails,
        ),
      );
      expect(mockGetDeploymentDetails).toHaveBeenCalledOnce();

      rerender();

      expect(mockGetDeploymentDetails).toHaveBeenCalledOnce();
    });
  });

  describe('mergeSharedItem', () => {
    it('adds a new deployment item without issuing any request', async () => {
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      mockGetDeployments.mockClear();

      const shared = {
        id: 'shared-app',
        displayName: 'Shared App',
        type: 'application' as const,
      };

      act(() => {
        result.current.mergeSharedItem(shared);
      });

      expect(result.current.items.map((item) => item.id)).toContain(shared.id);
      expect(mockGetDeployments).not.toHaveBeenCalled();
    });

    it('adds a new toolset item without issuing any request', async () => {
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      mockListToolsets.mockClear();

      const shared = {
        id: 'toolsets/b/shared__0.0.1',
        toolset: 'toolsets/b/shared__0.0.1',
        displayName: 'Shared Toolset',
      };

      act(() => {
        result.current.mergeSharedItem(shared);
      });

      expect(result.current.toolsets.map((item) => item.id)).toContain(
        shared.id,
      );
      expect(mockListToolsets).not.toHaveBeenCalled();
    });

    it('replaces an existing deployment entry with the same id rather than duplicating it', async () => {
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });
      await waitFor(() => expect(result.current.items.length).toBe(2));

      const updated = { ...mockItem1, displayName: 'GPT-4o Updated' };

      act(() => {
        result.current.mergeSharedItem(updated);
      });

      expect(result.current.items.length).toBe(2);
      expect(
        result.current.items.find((item) => item.id === mockItem1.id)
          ?.displayName,
      ).toBe('GPT-4o Updated');
    });

    it('does not disturb an in-flight refetchDeployments request-id check', async () => {
      const { result } = renderHook(() => useDeployments(), {
        wrapper: DeploymentsProvider,
      });
      await waitFor(() => expect(result.current.isLoading).toBe(false));

      let resolveRefetch: (value: typeof mockResponse) => void;
      const refetchPromise = new Promise<typeof mockResponse>((resolve) => {
        resolveRefetch = resolve;
      });
      mockGetDeployments.mockReturnValueOnce(refetchPromise);

      const refetch = result.current.refetchDeployments();

      act(() => {
        result.current.mergeSharedItem({
          id: 'shared-app',
          displayName: 'Shared App',
          type: 'application' as const,
        });
      });
      expect(result.current.items.map((item) => item.id)).toContain(
        'shared-app',
      );

      await act(async () => {
        resolveRefetch(mockResponse);
        await refetch;
      });

      /*
       * The in-flight refetch still applies its own (later) result, per the
       * existing requestId sequencing — unaffected by the merge in between.
       */
      expect(result.current.items.map((item) => item.id)).toEqual([
        mockItem1.id,
        mockItem2.id,
      ]);
    });
  });

  describe('start chat with preference', () => {
    /*
     * The preference is read through the real useDefaultAgentPreference hook,
     * so these drive it via localStorage rather than mocking the hook — that
     * keeps the storage key, the default and the precedence under one test.
     */
    beforeEach(() => {
      localStorage.clear();
    });

    afterEach(() => {
      localStorage.clear();
    });

    const renderDeployments = () =>
      renderHook(() => useDeployments(), { wrapper: DeploymentsProvider });

    it('prefers a named agent over a pinned operator default', async () => {
      localStorage.setItem(StorageKey.DefaultAgent, mockItem2.id);
      contextMocks.isDefaultDeploymentPinned = true;
      contextMocks.defaultDeploymentId = mockItem1.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('resolves DefaultAgent to the operator default even when it is not pinned', async () => {
      localStorage.setItem(
        StorageKey.DefaultAgent,
        DefaultAgentMode.DefaultAgent,
      );
      contextMocks.isDefaultDeploymentPinned = false;
      contextMocks.defaultDeploymentId = mockItem1.id;
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem1.id);
    });

    it('falls through to the persisted user-config selection by default', async () => {
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    /*
     * [#8889](https://github.com/epam/ai-dial-chat/issues/8889): the control that writes this preference is offered only
     * where an agent is pinned, so an explicitly chosen "Last used agent" has
     * to outrank the pin — otherwise picking the mode does nothing.
     */
    it('prefers the last used agent over a pinned operator default when the mode is chosen explicitly', async () => {
      localStorage.setItem(
        StorageKey.DefaultAgent,
        DefaultAgentMode.LastUsedAgent,
      );
      contextMocks.isDefaultDeploymentPinned = true;
      contextMocks.defaultDeploymentId = mockItem1.id;
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    /*
     * The counterpart: an untouched preference is not a choice, so the pin
     * still beats the implicit last-used selection — the precedence
     * DEFAULT_DEPLOYMENT_PINNED documents.
     */
    it('keeps the pinned operator default ahead of the last used agent while nothing is stored', async () => {
      contextMocks.isDefaultDeploymentPinned = true;
      contextMocks.defaultDeploymentId = mockItem1.id;
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem1.id);
    });

    it('falls back to the pinned operator default when LastUsedAgent is chosen but nothing was ever used', async () => {
      localStorage.setItem(
        StorageKey.DefaultAgent,
        DefaultAgentMode.LastUsedAgent,
      );
      contextMocks.isDefaultDeploymentPinned = true;
      contextMocks.defaultDeploymentId = mockItem2.id;
      contextMocks.selectedDeploymentId = null;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    /*
     * The new-chat screen resolves through restoreDefaultSelection, so the
     * explicit mode has to survive the round trip through the refs that
     * callback reads — not just the post-fetch resolution.
     */
    it('resolves a new chat to the last used agent over the pin on restoreDefaultSelection', async () => {
      localStorage.setItem(
        StorageKey.DefaultAgent,
        DefaultAgentMode.LastUsedAgent,
      );
      contextMocks.isDefaultDeploymentPinned = true;
      contextMocks.defaultDeploymentId = mockItem1.id;
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));

      act(() => result.current.restoreSelectedItemId(mockItem1.id));
      act(() => result.current.restoreDefaultSelection());

      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('applies a mid-session switch to LastUsedAgent on the next restoreDefaultSelection', async () => {
      contextMocks.isDefaultDeploymentPinned = true;
      contextMocks.defaultDeploymentId = mockItem1.id;
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderHook(
        () => ({
          deployments: useDeployments(),
          defaultAgent: useDefaultAgentPreference(),
        }),
        { wrapper: DeploymentsProvider },
      );

      await waitFor(() =>
        expect(result.current.deployments.isLoading).toBe(false),
      );
      expect(result.current.deployments.selectedItemId).toBe(mockItem1.id);

      act(() =>
        result.current.defaultAgent.setPreference(
          DefaultAgentMode.LastUsedAgent,
        ),
      );
      act(() => result.current.deployments.restoreDefaultSelection());

      expect(result.current.deployments.selectedItemId).toBe(mockItem2.id);
    });

    it('falls through when the preference names a deployment that no longer exists', async () => {
      localStorage.setItem(StorageKey.DefaultAgent, 'retired-model');
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
      expect(localStorage.getItem(StorageKey.DefaultAgent)).toBe(
        'retired-model',
      );
    });

    it('falls through when DefaultAgent is set but no operator default is configured', async () => {
      localStorage.setItem(
        StorageKey.DefaultAgent,
        DefaultAgentMode.DefaultAgent,
      );
      contextMocks.defaultDeploymentId = null;
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('keeps an in-session pick over the preference across a refetch', async () => {
      localStorage.setItem(StorageKey.DefaultAgent, mockItem1.id);
      contextMocks.setSelectedDeployment.mockImplementation(
        async (id: string | null) => {
          contextMocks.selectedDeploymentId = id;
        },
      );

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      await act(async () => {
        result.current.setSelectedItemId(mockItem2.id);
      });

      await act(async () => {
        await result.current.refetchDeployments();
      });

      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('does not recreate restoreDefaultSelection when the preference changes', async () => {
      const { result } = renderHook(
        () => ({
          deployments: useDeployments(),
          defaultAgent: useDefaultAgentPreference(),
        }),
        { wrapper: DeploymentsProvider },
      );

      await waitFor(() =>
        expect(result.current.deployments.isLoading).toBe(false),
      );
      const restoreDefaultSelection =
        result.current.deployments.restoreDefaultSelection;

      act(() => result.current.defaultAgent.setPreference(mockItem2.id));

      expect(result.current.defaultAgent.preference).toBe(mockItem2.id);
      expect(result.current.deployments.restoreDefaultSelection).toBe(
        restoreDefaultSelection,
      );
    });

    it('applies a preference changed mid-session on the next restoreDefaultSelection', async () => {
      const { result } = renderHook(
        () => ({
          deployments: useDeployments(),
          defaultAgent: useDefaultAgentPreference(),
        }),
        { wrapper: DeploymentsProvider },
      );

      await waitFor(() =>
        expect(result.current.deployments.isLoading).toBe(false),
      );

      act(() => result.current.defaultAgent.setPreference(mockItem2.id));
      act(() => result.current.deployments.restoreDefaultSelection());

      expect(result.current.deployments.selectedItemId).toBe(mockItem2.id);
    });
  });

  /*
   * The embedding host's `modelId` (SET_OVERLAY_OPTIONS) must be the default
   * for every new overlay chat. It used to be applied once and then clobbered
   * by restoreDefaultSelection, so only users whose persisted selection
   * happened to match saw the host's agent.
   */
  describe('overlay modelId', () => {
    beforeEach(() => {
      localStorage.clear();
    });

    afterEach(() => {
      localStorage.clear();
    });

    const renderDeployments = () =>
      renderHook(() => useDeployments(), { wrapper: DeploymentsProvider });

    it('selects the overlay model for a first-time user over the pinned operator default', async () => {
      contextMocks.overlayModelId = mockItem2.id;
      contextMocks.isDefaultDeploymentPinned = true;
      contextMocks.defaultDeploymentId = mockItem1.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('prefers the overlay model over the persisted selection and the named preference', async () => {
      contextMocks.overlayModelId = mockItem2.id;
      contextMocks.selectedDeploymentId = mockItem1.id;
      localStorage.setItem(StorageKey.DefaultAgent, mockItem1.id);

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('restoreDefaultSelection returns to the overlay model after another model was restored', async () => {
      contextMocks.overlayModelId = mockItem2.id;
      contextMocks.selectedDeploymentId = mockItem1.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      act(() => result.current.restoreSelectedItemId(mockItem1.id));
      expect(result.current.selectedItemId).toBe(mockItem1.id);

      act(() => result.current.restoreDefaultSelection());

      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('matches the overlay model by deployment reference', async () => {
      mockGetDeployments.mockResolvedValue({
        deployments: [mockItem1, { ...mockItem2, reference: 'my-app-ref' }],
      });
      contextMocks.overlayModelId = 'my-app-ref';

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('falls through to the normal resolution when the overlay model is unknown', async () => {
      contextMocks.overlayModelId = 'missing-model';
      contextMocks.selectedDeploymentId = mockItem2.id;

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('re-resolves to an overlay model that arrives after the catalog loaded', async () => {
      contextMocks.overlayModelId = null;

      const { result, rerender } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.selectedItemId).toBe(mockItem1.id);

      contextMocks.overlayModelId = mockItem2.id;
      rerender();

      await waitFor(() =>
        expect(result.current.selectedItemId).toBe(mockItem2.id),
      );
    });

    /*
     * useOverlayPendingModel clears pendingModelId even when the first fetch
     * failed; the persistent modelId is what still lands the host's agent
     * once a later refetch populates the catalog.
     */
    it('selects the overlay model after a failed initial fetch is followed by a successful refetch', async () => {
      contextMocks.overlayModelId = mockItem2.id;
      mockGetDeployments.mockRejectedValueOnce(new Error('Network error'));

      const { result } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.error).toBeInstanceOf(Error);
      expect(result.current.selectedItemId).toBeNull();

      await act(async () => {
        await result.current.refetchDeployments();
      });

      expect(result.current.selectedItemId).toBe(mockItem2.id);
    });

    it('keeps an explicit in-session pick over the overlay model', async () => {
      contextMocks.overlayModelId = mockItem2.id;

      const { result, rerender } = renderDeployments();

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      act(() => result.current.setSelectedItemId(mockItem1.id));
      rerender();

      expect(result.current.selectedItemId).toBe(mockItem1.id);
    });
  });
});
