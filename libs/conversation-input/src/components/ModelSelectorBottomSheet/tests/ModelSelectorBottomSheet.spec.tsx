import type { DeploymentItem } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ModelSelectorBottomSheet,
  type ModelSelectorBottomSheetProps,
} from '../ModelSelectorBottomSheet';

const deployments: DeploymentItem[] = [
  { id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' },
];

const renderSheet = (props?: Partial<ModelSelectorBottomSheetProps>) =>
  render(
    <ModelSelectorBottomSheet
      isOpen
      title="Select model"
      closeLabel="Close"
      onClose={vi.fn()}
      onSelect={vi.fn()}
      {...props}
    />,
  );

describe('ModelSelectorBottomSheet — loading', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  /* The shimmer adds a status region of its own beside the sheet's, so regions are read by what they announce. */
  const getStatusRegions = () => screen.getAllByRole('status');
  const getAnnouncements = () =>
    getStatusRegions().map((region) => region.textContent);

  const loadedSheet = (
    <ModelSelectorBottomSheet
      isOpen
      title="Select model"
      closeLabel="Close"
      onClose={vi.fn()}
      onSelect={vi.fn()}
      deployments={deployments}
    />
  );

  it('announces nothing during the show delay and the loading label once the skeleton is drawn', () => {
    vi.useFakeTimers();
    renderSheet({ loadingLabel: 'Loading models' });
    const regions = getStatusRegions();
    expect(getAnnouncements()).not.toContain('Loading models');

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });

    /* The announcing region was mounted before its text arrived. */
    const announcing = getStatusRegions().find(
      (region) => region.textContent === 'Loading models',
    );
    expect(announcing).toBeTruthy();
    expect(regions).toContain(announcing);
  });

  it('never announces a load that ends within the show delay', () => {
    vi.useFakeTimers();
    const { rerender } = renderSheet({ loadingLabel: 'Loading models' });
    const regions = getStatusRegions();

    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS / 4);
    });
    rerender(loadedSheet);
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS + SKELETON_MIN_DURATION_MS);
    });

    const status = screen.getByRole('status');
    expect(regions).toContain(status);
    expect(status.textContent).toBe('');
    expect(screen.getByText('GPT-4o')).toBeTruthy();
  });

  it('keeps the skeleton until the minimum display time has passed, then shows the list', () => {
    vi.useFakeTimers();
    const { rerender } = renderSheet({ loadingLabel: 'Loading models' });
    act(() => {
      vi.advanceTimersByTime(SKELETON_DELAY_MS);
    });
    const regions = getStatusRegions();
    expect(getAnnouncements()).toContain('Loading models');

    rerender(loadedSheet);
    act(() => {
      vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
    });

    expect(screen.queryByText('GPT-4o')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(1);
    });

    const status = screen.getByRole('status');
    expect(regions).toContain(status);
    expect(status.textContent).toBe('');
    expect(screen.getByText('GPT-4o')).toBeTruthy();
  });
});

describe('ModelSelectorBottomSheet — orchestrator "Use with" stacked view', () => {
  const multiModelItem: DeploymentItem = {
    id: 'agent-47',
    displayName: 'Agent 47',
    type: 'application',
    orchestratorModelOptions: [
      { const: 'model-a', title: 'Model A' },
      { const: 'model-b', title: 'Model B' },
    ],
    selectedOrchestratorModelId: 'model-b',
  };
  const singleModelItem: DeploymentItem = {
    id: 'agent-single',
    displayName: 'Agent Single',
    type: 'application',
    orchestratorModelOptions: [{ const: 'model-a', title: 'Model A' }],
  };

  it('shows a chevron only on a row with two or more orchestrator model options', () => {
    renderSheet({ deployments: [multiModelItem, singleModelItem] });

    expect(screen.getAllByRole('button', { name: 'Use with' })).toHaveLength(1);
  });

  it('tapping the row away from the chevron runs the deployment with its current pick', async () => {
    const user = userEvent.setup({ delay: null });
    const onSelect = vi.fn();
    const onClose = vi.fn();
    renderSheet({ deployments: [multiModelItem], onSelect, onClose });

    await user.click(screen.getByRole('button', { name: /Agent 47/ }));

    expect(onSelect).toHaveBeenCalledWith('agent-47');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('tapping the chevron opens a stacked view listing the options with the current pick marked, and a back control', async () => {
    const user = userEvent.setup({ delay: null });
    const onSelect = vi.fn();
    renderSheet({ deployments: [multiModelItem], onSelect });

    await user.click(screen.getByRole('button', { name: 'Use with' }));

    const modelA = await screen.findByRole('menuitemradio', {
      name: 'Model A',
    });
    const modelB = screen.getByRole('menuitemradio', { name: 'Model B' });
    expect(modelB.className.split(' ')).toContain('bg-control-accent-alpha');
    expect(modelB.getAttribute('aria-checked')).toBe('true');
    expect(modelA.getAttribute('aria-checked')).toBe('false');
    expect(modelA.className.split(' ')).not.toContain(
      'bg-control-accent-alpha',
    );
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('focuses Back when opened and restores focus to the originating chevron', async () => {
    const user = userEvent.setup({ delay: null });
    const secondAgent: DeploymentItem = {
      ...multiModelItem,
      id: 'agent-48',
      displayName: 'Agent 48',
    };
    renderSheet({ deployments: [multiModelItem, secondAgent] });
    const trigger = screen.getAllByRole('button', { name: 'Use with' })[1];

    await user.click(trigger);
    expect(await screen.findByText('Model A')).toBeTruthy();
    const backButton = screen.getByRole('button', { name: 'Back' });
    await waitFor(() =>
      // eslint-disable-next-line testing-library/no-node-access -- focus placement is the behavior under test.
      expect(document.activeElement).toBe(backButton),
    );

    await user.click(backButton);

    expect(screen.queryByText('Model A')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Use with' })).toHaveLength(2);
    await waitFor(() =>
      // eslint-disable-next-line testing-library/no-node-access -- focus placement is the behavior under test.
      expect(document.activeElement).toBe(
        screen.getAllByRole('button', { name: 'Use with' })[1],
      ),
    );
  });

  it('restores focus to a chevron from a virtualized row below the first screen', async () => {
    const user = userEvent.setup({ delay: null });
    const items = Array.from({ length: 16 }, (_, index): DeploymentItem => ({
      id: `agent-${index + 1}`,
      displayName: `Agent ${index + 1}`,
      type: 'application',
      orchestratorModelOptions: [
        { const: `model-${index + 1}-a`, title: `Model ${index + 1} A` },
        { const: `model-${index + 1}-b`, title: `Model ${index + 1} B` },
      ],
    }));
    renderSheet({ deployments: items });

    const virtualizedList = screen.getByRole('list');
    fireEvent.scroll(virtualizedList, {
      target: { scrollTop: 1000 },
    });
    expect(await screen.findByText('Agent 16')).toBeTruthy();

    const triggers = screen.getAllByRole('button', { name: 'Use with' });
    const lastTrigger = triggers[triggers.length - 1];
    await user.click(lastTrigger);
    expect(await screen.findByText('Model 16 A')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('list')).toBe(virtualizedList);
    expect(virtualizedList.scrollTop).toBe(1000);
    await waitFor(() =>
      // eslint-disable-next-line testing-library/no-node-access -- focus return is the behavior under test.
      expect(document.activeElement).toBe(lastTrigger),
    );
    await user.keyboard('{Enter}');

    expect(await screen.findByText('Model 16 A')).toBeTruthy();
  });

  it('picking a model in the stacked view updates the pick and closes the sheet', async () => {
    const user = userEvent.setup({ delay: null });
    const onOrchestratorModelChange = vi.fn();
    const onClose = vi.fn();
    renderSheet({
      deployments: [multiModelItem],
      onOrchestratorModelChange,
      onClose,
    });

    await user.click(screen.getByRole('button', { name: 'Use with' }));
    await user.click(
      await screen.findByRole('menuitemradio', { name: 'Model A' }),
    );

    expect(onOrchestratorModelChange).toHaveBeenCalledWith(
      'agent-47',
      'model-a',
    );
    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByText('Model A')).toBeNull();
    expect(screen.getByRole('button', { name: /Agent 47/ })).toBeTruthy();
  });

  it('mirrors the back chevron for RTL', async () => {
    const user = userEvent.setup({ delay: null });
    renderSheet({ deployments: [multiModelItem] });

    await user.click(screen.getByRole('button', { name: 'Use with' }));
    const backButton = await screen.findByRole('button', { name: 'Back' });

    expect(backButton.innerHTML).toContain('rtl:scale-x-[-1]');
  });
});
