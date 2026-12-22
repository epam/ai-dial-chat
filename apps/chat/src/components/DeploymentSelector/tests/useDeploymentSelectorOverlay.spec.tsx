import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useAppConfig as mockUseAppConfig,
  useFeatureFlag as mockUseFeatureFlag,
} from '../../../context/tests/app-config-context-mock';
import { isProjectDeployment } from '../../../utils/deployments';
import { useDeploymentSelectorFieldOverlay } from '../useDeploymentSelectorFieldOverlay';
import { useDeploymentSelectorOverlay } from '../useDeploymentSelectorOverlay';

const mocks = vi.hoisted(() => ({
  defaultDeploymentId: 'default-model',
  isDefaultDeploymentPinned: true,
  favoriteIds: new Set<string>(),
  items: [] as DeploymentItemDto[],
  selectedItemId: 'conversation-model' as string | null,
  isAfterLoadIdle: false,
  overlayProps: vi.fn(),
  catalogProps: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock(
  '../../../context/AppConfigContext',
  async () => import('../../../context/tests/app-config-context-mock'),
);
mockUseAppConfig.mockImplementation(() => ({
  config: { defaultDeploymentId: mocks.defaultDeploymentId },
}));
mockUseFeatureFlag.mockImplementation(() => mocks.isDefaultDeploymentPinned);
vi.mock('../../../context/DeploymentsContext', () => ({
  useDeployments: () => ({
    items: mocks.items,
    selectedItemId: mocks.selectedItemId,
    setSelectedItemId: vi.fn(),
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
vi.mock('../../../hooks/language/useLanguage', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../../hooks/language/useLanguage')
    >();
  return {
    ...actual,
    useLanguage: () => ({ language: 'en' }),
  };
});
vi.mock('../../../hooks/useIsAfterLoadIdle', () => ({
  useIsAfterLoadIdle: () => mocks.isAfterLoadIdle,
}));
vi.mock('../DeploymentSelectorOverlay', () => ({
  default: ({
    pinnedItem,
    searchQuery,
    onSearchQueryChange,
    onBrowseCatalog,
    ...props
  }: {
    pinnedItem?: { id: string };
    searchQuery?: string;
    onSearchQueryChange: (value: string) => void;
    onBrowseCatalog: () => void;
  }) => {
    mocks.overlayProps({ pinnedItem, ...props });
    return (
      <>
        <div data-testid="pinned-item">{pinnedItem?.id}</div>
        <input
          aria-label="Model search"
          value={searchQuery}
          onChange={(event) => onSearchQueryChange(event.target.value)}
        />
        <button onClick={onBrowseCatalog}>Browse catalog</button>
      </>
    );
  },
}));
vi.mock('../CatalogModal', () => ({
  default: ({ isOpen, ...props }: { isOpen: boolean }) => {
    mocks.catalogProps(props);
    return <p>{isOpen ? 'Model catalog open' : 'Model catalog closed'}</p>;
  },
}));

const makeDeployment = (id: string): DeploymentItemDto =>
  ({ id, displayName: id, type: 'model' }) as DeploymentItemDto;

const resetMocks = () => {
  vi.clearAllMocks();
  mocks.defaultDeploymentId = 'default-model';
  mocks.isDefaultDeploymentPinned = true;
  mocks.favoriteIds = new Set();
  mocks.items = [
    makeDeployment('default-model'),
    makeDeployment('conversation-model'),
  ];
  mocks.selectedItemId = 'conversation-model';
  mocks.isAfterLoadIdle = false;
};

describe('useDeploymentSelectorOverlay', () => {
  beforeEach(resetMocks);

  it('keeps models in favorites while filtering incompatible agent selections and the full catalog', async () => {
    const quickApp = {
      ...makeDeployment('quick-app'),
      type: 'application',
      applicationTypeSchemaId: 'schemas/quickapps2',
    };
    mocks.items.push(
      quickApp as DeploymentItemDto,
      {
        ...makeDeployment('code-app'),
        type: 'application',
        applicationTypeSchemaId: 'custom_app',
      } as DeploymentItemDto,
      { id: 'custom-app', displayName: 'Custom App', type: 'application' },
    );
    mocks.defaultDeploymentId = 'code-app';
    mocks.selectedItemId = 'custom-app';
    mocks.favoriteIds = new Set(mocks.items.map(({ id }) => id));
    mocks.isAfterLoadIdle = true;
    const { result } = renderHook(() =>
      useDeploymentSelectorOverlay({ deploymentFilter: isProjectDeployment }),
    );
    render(
      <>
        {result.current.renderOverlay(vi.fn())}
        {result.current.catalogModal}
      </>,
    );

    await screen.findByRole('button', { name: 'Browse catalog' });
    expect(mocks.overlayProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        favorites: [
          expect.objectContaining({ id: 'default-model' }),
          expect.objectContaining({ id: 'conversation-model' }),
          expect.objectContaining({ id: 'quick-app' }),
        ],
        pinnedItem: undefined,
        selectedItem: undefined,
        selectedId: null,
      }),
    );
    await screen.findByText('Model catalog closed');
    expect(mocks.catalogProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ deploymentFilter: isProjectDeployment }),
    );
  });

  it('retains pinned and currently selected models in the project picker', async () => {
    const { result } = renderHook(() =>
      useDeploymentSelectorOverlay({ deploymentFilter: isProjectDeployment }),
    );
    render(result.current.renderOverlay(vi.fn()));
    await screen.findByRole('button', { name: 'Browse catalog' });
    expect(mocks.overlayProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pinnedItem: expect.objectContaining({ id: 'default-model' }),
        selectedItem: expect.objectContaining({ id: 'conversation-model' }),
        selectedId: 'conversation-model',
      }),
    );
  });

  it('does not reinterpret an excluded selected or pinned application as a model reference', async () => {
    mocks.items.push(
      { id: 'custom-app', displayName: 'Custom App', type: 'application' },
      {
        id: 'other-model',
        displayName: 'Other Model',
        type: 'model',
        reference: 'custom-app',
      },
    );
    mocks.selectedItemId = 'custom-app';
    mocks.defaultDeploymentId = 'custom-app';
    const { result } = renderHook(() =>
      useDeploymentSelectorOverlay({ deploymentFilter: isProjectDeployment }),
    );
    render(result.current.renderOverlay(vi.fn()));

    await screen.findByRole('button', { name: 'Browse catalog' });
    expect(mocks.overlayProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        selectedItem: undefined,
        selectedId: null,
        pinnedItem: undefined,
      }),
    );
  });

  it('retains search across overlay remounts and clears it on dismissal', async () => {
    const user = userEvent.setup();
    function Harness({ generation }: { generation: number }) {
      const picker = useDeploymentSelectorOverlay();
      return (
        <>
          <button onClick={() => picker.onOpenChange(false)}>
            Dismiss picker
          </button>
          <div key={generation}>{picker.renderOverlay(vi.fn())}</div>
        </>
      );
    }
    const { rerender } = render(<Harness generation={0} />);
    await user.type(
      await screen.findByRole('textbox', { name: 'Model search' }),
      'model',
    );
    rerender(<Harness generation={1} />);
    expect(
      (
        (await screen.findByRole('textbox', {
          name: 'Model search',
        })) as HTMLInputElement
      ).value,
    ).toBe('model');
    await user.click(screen.getByRole('button', { name: 'Dismiss picker' }));
    expect(
      (
        screen.getByRole('textbox', {
          name: 'Model search',
        }) as HTMLInputElement
      ).value,
    ).toBe('');
  });

  it('passes the operator default to the quick selector when another conversation model is selected', async () => {
    const { result } = renderHook(() => useDeploymentSelectorOverlay());

    render(result.current.renderOverlay(vi.fn()));

    expect((await screen.findByTestId('pinned-item')).textContent).toBe(
      'default-model',
    );
  });

  it('does not pin the operator default when the feature is disabled', async () => {
    mocks.isDefaultDeploymentPinned = false;
    const { result } = renderHook(() => useDeploymentSelectorOverlay());

    render(result.current.renderOverlay(vi.fn()));

    expect((await screen.findByTestId('pinned-item')).textContent).toBe('');
  });
});

const ConversationPicker = () => {
  const picker = useDeploymentSelectorOverlay();
  return (
    <>
      {picker.renderOverlay(vi.fn())}
      {picker.catalogModal}
    </>
  );
};

const FieldPicker = () => {
  const picker = useDeploymentSelectorFieldOverlay(null, vi.fn());
  return (
    <>
      {picker.renderOverlay(vi.fn())}
      {picker.catalogModal}
    </>
  );
};

describe.each([
  ['useDeploymentSelectorOverlay', ConversationPicker],
  ['useDeploymentSelectorFieldOverlay', FieldPicker],
])('%s — catalog modal mounting', (_, Harness) => {
  beforeEach(() => {
    resetMocks();
    mocks.isDefaultDeploymentPinned = false;
    mocks.items = [];
    mocks.selectedItemId = null;
  });

  it('does not mount the catalog modal while the page loads and the catalog is closed', async () => {
    render(<Harness />);
    await screen.findByRole('button', { name: 'Browse catalog' });

    expect(screen.queryByText(/Model catalog/)).toBeNull();
  });

  it('mounts the catalog modal when the catalog is browsed', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(
      await screen.findByRole('button', { name: 'Browse catalog' }),
    );

    expect(await screen.findByText('Model catalog open')).toBeTruthy();
  });

  it('mounts the catalog modal closed once the page has loaded', async () => {
    mocks.isAfterLoadIdle = true;
    render(<Harness />);

    expect(await screen.findByText('Model catalog closed')).toBeTruthy();
  });
});
