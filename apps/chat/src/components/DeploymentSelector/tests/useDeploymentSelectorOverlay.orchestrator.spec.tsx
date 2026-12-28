import type { CatalogItem } from '@epam/ai-dial-catalog';
import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import type { DeploymentConfigurationSchema } from '@epam/ai-dial-chat-shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useAppConfig as mockUseAppConfig,
  useFeatureFlag as mockUseFeatureFlag,
} from '../../../context/tests/app-config-context-mock';
import {
  useDeploymentSelectorOverlay,
  type UseDeploymentSelectorOverlayParams,
} from '../useDeploymentSelectorOverlay';

const mocks = vi.hoisted(() => ({
  items: [] as DeploymentItemDto[],
  selectedItemId: null as string | null,
  setSelectedItemId: vi.fn(),
  selectedDeploymentConfiguration: null as DeploymentConfigurationSchema | null,
  favoriteIds: new Set<string>(),
  getDeploymentConfiguration: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
mockUseAppConfig.mockImplementation(() => ({
  config: { defaultDeploymentId: undefined },
}));
mockUseFeatureFlag.mockImplementation(() => false);
vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({
    items: mocks.items,
    selectedItemId: mocks.selectedItemId,
    setSelectedItemId: mocks.setSelectedItemId,
    selectedDeploymentConfiguration: mocks.selectedDeploymentConfiguration,
  }),
}));
vi.mock('../../../context/FavoriteApplicationsContext', () => ({
  useFavoriteApplications: () => ({
    favoriteIds: mocks.favoriteIds,
    toggleFavorite: vi.fn(),
  }),
}));
vi.mock('../../../hooks/useUiFeature', () => ({
  useUiFeature: () => true,
}));
vi.mock('../../../hooks/language/useLanguage', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../hooks/language/useLanguage')
  >()),
  useLanguage: () => ({ language: 'en' }),
}));
vi.mock('../../../server-api/deployments', () => ({
  getDeploymentConfiguration: (id: string) =>
    mocks.getDeploymentConfiguration(id),
}));
vi.mock('../DeploymentSelectorOverlay', () => ({
  default: ({
    favorites,
    selectedItem,
    onSelectOrchestratorModel,
  }: {
    favorites: CatalogItem[];
    selectedItem?: CatalogItem;
    onSelectOrchestratorModel?: (itemId: string, modelId: string) => void;
  }) => {
    const renderItem = (item: CatalogItem) =>
      `${item.id}:${(item.orchestratorModelOptions ?? [])
        .map((option) => option.title)
        .join(',')}:${item.selectedOrchestratorModelId ?? ''}`;
    return (
      <ul>
        {favorites.map((item) => (
          <li key={item.id}>{renderItem(item)}</li>
        ))}
        {selectedItem && <li>selected:{renderItem(selectedItem)}</li>}
        <button
          type="button"
          onClick={() => onSelectOrchestratorModel?.('agent-47', 'model-b')}
        >
          Pick Model B
        </button>
      </ul>
    );
  },
}));
vi.mock('../CatalogModal', () => ({ default: () => null }));

const makeDeployment = (id: string): DeploymentItemDto =>
  ({ id, displayName: id, type: 'application' }) as DeploymentItemDto;

const multiModelSchema: DeploymentConfigurationSchema = {
  properties: {
    orchestrator_model: {
      title: 'Model',
      type: 'string',
      default: 'model-a',
      oneOf: [
        { const: 'model-a', title: 'Model A' },
        { const: 'model-b', title: 'Model B' },
      ],
    },
  },
} as unknown as DeploymentConfigurationSchema;

/*
 * Calls the hook and renders its overlay in the same tree, so a later state
 * update inside the hook (the async configuration fetch resolving) re-renders
 * this component and the overlay's props with it.
 */
const Harness = (params?: UseDeploymentSelectorOverlayParams) => {
  const picker = useDeploymentSelectorOverlay(params);
  const { onOpenChange, renderOverlay } = picker;
  useEffect(() => {
    onOpenChange(true);
  }, [onOpenChange]);

  return <>{renderOverlay(vi.fn())}</>;
};

describe('useDeploymentSelectorOverlay — orchestrator model options', () => {
  beforeEach(() => {
    mocks.items = [makeDeployment('agent-47')];
    mocks.selectedItemId = null;
    mocks.selectedDeploymentConfiguration = null;
    mocks.favoriteIds = new Set(['agent-47']);
    mocks.getDeploymentConfiguration.mockReset();
  });

  it('populates orchestratorModelOptions for a multi-model favorite', async () => {
    mocks.getDeploymentConfiguration.mockResolvedValue(multiModelSchema);
    render(<Harness />);

    expect(
      await screen.findByText('agent-47:Model A,Model B:model-a'),
    ).toBeTruthy();
  });

  it('adds no options when the fetch fails', async () => {
    mocks.getDeploymentConfiguration.mockRejectedValue(new Error('fail'));
    render(<Harness />);

    await waitFor(() =>
      expect(mocks.getDeploymentConfiguration).toHaveBeenCalled(),
    );
    expect(await screen.findByText('agent-47::')).toBeTruthy();
  });

  it('adds no options when the configuration has no orchestrator_model property', async () => {
    mocks.getDeploymentConfiguration.mockResolvedValue({
      properties: {},
    } as DeploymentConfigurationSchema);
    render(<Harness />);

    expect(await screen.findByText('agent-47::')).toBeTruthy();
  });

  it('fetches a favorite’s configuration only once across re-renders', async () => {
    mocks.getDeploymentConfiguration.mockResolvedValue(multiModelSchema);
    const { rerender } = render(<Harness />);
    await screen.findByText('agent-47:Model A,Model B:model-a');

    rerender(<Harness />);
    rerender(<Harness />);

    expect(mocks.getDeploymentConfiguration).toHaveBeenCalledOnce();
  });

  it('shows the live pick for the currently active deployment instead of the schema default', async () => {
    mocks.selectedItemId = 'agent-47';
    mocks.selectedDeploymentConfiguration = multiModelSchema;
    mocks.favoriteIds = new Set();
    mocks.getDeploymentConfiguration.mockResolvedValue(multiModelSchema);

    render(<Harness selectedOrchestratorModelId="model-b" />);

    expect(
      await screen.findByText('selected:agent-47:Model A,Model B:model-b'),
    ).toBeTruthy();
  });

  it('does not resave an already-selected deployment when its model changes', async () => {
    const onSelectOrchestratorModel = vi.fn();
    mocks.selectedItemId = 'agent-47';
    mocks.selectedDeploymentConfiguration = multiModelSchema;
    mocks.favoriteIds = new Set(['agent-47']);
    mocks.getDeploymentConfiguration.mockResolvedValue(multiModelSchema);

    render(<Harness onSelectOrchestratorModel={onSelectOrchestratorModel} />);

    await userEvent.click(
      await screen.findByRole('button', { name: 'Pick Model B' }),
    );

    expect(onSelectOrchestratorModel).toHaveBeenCalledWith(
      'agent-47',
      'model-b',
    );
    expect(mocks.setSelectedItemId).not.toHaveBeenCalled();
  });
});
