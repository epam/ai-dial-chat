import type { DeploymentItem } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ModelSelectorControl } from '../ModelSelectorControl';

const makeDeployments = (): DeploymentItem[] => [
  { id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' },
];

describe('ModelSelectorControl — mobile', () => {
  it('renders the modelPickerOverlay content inside the bottom sheet when provided', async () => {
    const user = userEvent.setup({ delay: null });
    const modelPickerOverlay = vi.fn((onClose: () => void) => (
      <button type="button" onClick={onClose}>
        overlay content
      </button>
    ));

    render(
      <ModelSelectorControl
        deployments={makeDeployments()}
        selectedDeploymentId="gpt-4o"
        onDeploymentChange={vi.fn()}
        modelSelectorLabels={{ ariaLabel: 'Select model' }}
        isStreaming={false}
        isMobile
        style={{}}
        modelPickerOverlay={modelPickerOverlay}
      />,
    );

    expect(screen.queryByText('overlay content')).toBeNull();

    await user.click(screen.getByLabelText(/Select model/));

    expect(await screen.findByText('overlay content')).toBeTruthy();
    // The kit sheet is named by its title heading, through aria-labelledby.
    expect(screen.getByRole('dialog', { name: 'Select model' })).toBeTruthy();
  });

  it('closes the sheet when the overlay calls its onClose callback', async () => {
    const user = userEvent.setup({ delay: null });
    const modelPickerOverlay = (onClose: () => void) => (
      <button type="button" onClick={onClose}>
        overlay content
      </button>
    );

    render(
      <ModelSelectorControl
        deployments={makeDeployments()}
        selectedDeploymentId="gpt-4o"
        onDeploymentChange={vi.fn()}
        modelSelectorLabels={{ ariaLabel: 'Select model' }}
        isStreaming={false}
        isMobile
        style={{}}
        modelPickerOverlay={modelPickerOverlay}
      />,
    );

    await user.click(screen.getByLabelText(/Select model/));
    await user.click(await screen.findByText('overlay content'));

    expect(screen.queryByText('overlay content')).toBeNull();
  });

  it('falls back to the flat deployment list when modelPickerOverlay is not provided', async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <ModelSelectorControl
        deployments={makeDeployments()}
        selectedDeploymentId={null}
        onDeploymentChange={vi.fn()}
        modelSelectorLabels={{ ariaLabel: 'Select model' }}
        isStreaming={false}
        isMobile
        style={{}}
        modelPickerOverlay={undefined}
      />,
    );

    await user.click(screen.getByLabelText(/Select model/));

    expect(
      await screen.findByRole('dialog', { name: 'Select model' }),
    ).toBeTruthy();
    expect(screen.getByText('GPT-4o')).toBeTruthy();
  });
});

describe('ModelSelectorControl — desktop modelPickerOverlay', () => {
  it('renders the host overlay in a named dialog rather than a menu', async () => {
    const user = userEvent.setup({ delay: null });

    render(
      <ModelSelectorControl
        deployments={makeDeployments()}
        selectedDeploymentId="gpt-4o"
        onDeploymentChange={vi.fn()}
        modelSelectorLabels={{ ariaLabel: 'Select model' }}
        isStreaming={false}
        isMobile={false}
        style={{}}
        modelPickerOverlay={() => <input aria-label="Search models" />}
      />,
    );

    const trigger = screen.getByRole('button', { name: /Select model/ });
    await user.click(trigger);

    const dialog = await screen.findByRole('dialog', { name: 'Select model' });
    expect(dialog.contains(screen.getByLabelText('Search models'))).toBe(true);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  describe('while the deployments load', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const renderOverlayChip = (isLoading: boolean) => (
      <ModelSelectorControl
        deployments={isLoading ? [] : makeDeployments()}
        selectedDeploymentId="gpt-4o"
        onDeploymentChange={vi.fn()}
        modelSelectorLabels={{
          ariaLabel: 'Select model',
          loading: isLoading ? 'Loading models…' : undefined,
        }}
        isStreaming={false}
        isMobile={false}
        style={{}}
        modelPickerOverlay={() => <div>overlay content</div>}
      />
    );

    /* The control's own region comes first; the chip's shimmer adds an empty one of its own. */
    const getControlRegion = () => screen.getAllByRole('status')[0];

    it('announces loading from a region mounted before the text, and shows the name once loaded', () => {
      const { rerender } = render(renderOverlayChip(true));
      const region = getControlRegion();
      expect(region.textContent).toBe('');

      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      expect(getControlRegion()).toBe(region);
      expect(region.textContent).toBe('Loading models…');
      expect(screen.queryByText('GPT-4o')).toBeNull();

      rerender(renderOverlayChip(false));
      act(() => {
        vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS);
      });
      expect(region.textContent).toBe('');
      expect(
        screen.getByRole('button', { name: 'Select model: GPT-4o' }),
      ).toBeTruthy();
      expect(screen.getByText('GPT-4o')).toBeTruthy();
    });

    it('holds the chip under one busy shimmer region, out of the accessibility tree, while the skeleton is drawn', () => {
      render(renderOverlayChip(true));
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      expect(screen.queryByRole('button', { name: 'Select model' })).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Select model', hidden: true }),
      ).toBeTruthy();
    });
  });

  describe('orchestrator model pick', () => {
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    it('shows a second line and an extended tooltip when a model is picked', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

      render(
        <ModelSelectorControl
          deployments={makeDeployments()}
          selectedDeploymentId="gpt-4o"
          onDeploymentChange={vi.fn()}
          modelSelectorLabels={{
            ariaLabel: 'Select model',
            pickedModelLabel: 'Claude Sonnet',
            agentModelTooltip: 'Agent: GPT-4o / Model: Claude Sonnet',
          }}
          isStreaming={false}
          isMobile={false}
          style={{}}
          modelPickerOverlay={() => <div>overlay content</div>}
        />,
      );

      expect(screen.getByText('Claude Sonnet')).toBeTruthy();
      expect(
        screen
          .getByRole('button', { name: /Select model/ })
          .innerHTML,
      ).toContain('width: 36px; height: 36px;');

      await user.hover(screen.getByRole('button', { name: /Select model/ }));
      act(() => {
        vi.advanceTimersByTime(600);
      });

      expect(screen.getByRole('tooltip').textContent).toBe(
        'Agent: GPT-4o / Model: Claude Sonnet',
      );
    });

    it('keeps today’s single-line chip and name · version tooltip when there is no pick', async () => {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const deployments: DeploymentItem[] = [
        {
          id: 'gpt-4o',
          displayName: 'GPT-4o',
          displayVersion: '1.0',
          type: 'model',
        },
      ];

      render(
        <ModelSelectorControl
          deployments={deployments}
          selectedDeploymentId="gpt-4o"
          onDeploymentChange={vi.fn()}
          modelSelectorLabels={{ ariaLabel: 'Select model' }}
          isStreaming={false}
          isMobile={false}
          style={{}}
          modelPickerOverlay={() => <div>overlay content</div>}
        />,
      );

      expect(screen.queryByText('Claude Sonnet')).toBeNull();

      await user.hover(screen.getByRole('button', { name: /Select model/ }));
      act(() => {
        vi.advanceTimersByTime(600);
      });

      expect(screen.getByRole('tooltip').textContent).toBe('GPT-4o · 1.0');
    });
  });
});

describe('ModelSelectorControl — streaming', () => {
  const renderControl = (
    overrides: Partial<{ isStreaming: boolean; isMobile: boolean }> = {},
  ) =>
    render(
      <ModelSelectorControl
        deployments={makeDeployments()}
        selectedDeploymentId="gpt-4o"
        onDeploymentChange={vi.fn()}
        modelSelectorLabels={{ ariaLabel: 'Select model' }}
        isStreaming={false}
        isMobile={false}
        style={{}}
        {...overrides}
      />,
    );

  it('opens the built-in desktop menu by keyboard when not streaming', async () => {
    const user = userEvent.setup({ delay: null });
    renderControl();

    screen.getByRole('button', { name: /Select model/ }).focus();
    await user.keyboard('{Enter}');

    expect(
      await screen.findByRole('menuitemradio', { name: /GPT-4o/ }),
    ).toBeTruthy();
  });

  it('marks the built-in desktop trigger disabled and keeps its menu closed while streaming', async () => {
    const user = userEvent.setup({ delay: null });
    renderControl({ isStreaming: true });

    const trigger = screen.getByRole('button', { name: /Select model/ });
    expect(trigger.getAttribute('aria-disabled')).toBe('true');

    trigger.focus();
    await user.keyboard('{Enter}');

    expect(screen.queryByRole('menuitemradio', { name: /GPT-4o/ })).toBeNull();
  });

  it('keeps the mobile sheet closed on keyboard activation while streaming', async () => {
    const user = userEvent.setup({ delay: null });
    renderControl({ isStreaming: true, isMobile: true });

    const trigger = screen.getByRole('button', { name: /Select model/ });
    expect(trigger.getAttribute('aria-disabled')).toBe('true');

    trigger.focus();
    await user.keyboard('{Enter}');

    expect(screen.queryByRole('dialog', { name: 'Select model' })).toBeNull();
  });
});

describe('ModelSelectorControl — unavailable deployment', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderUnavailable = (
    props: Partial<Parameters<typeof ModelSelectorControl>[0]> = {},
  ) =>
    render(
      <ModelSelectorControl
        deployments={makeDeployments()}
        selectedDeploymentId="removed-model"
        onDeploymentChange={vi.fn()}
        modelSelectorLabels={{
          ariaLabel: 'Select model',
          unavailableTooltip: 'Deployment is gone',
        }}
        isStreaming={false}
        isMobile={false}
        style={{}}
        {...props}
      />,
    );

  it.each([
    { presentation: 'desktop menu', props: {} },
    {
      presentation: 'desktop host overlay',
      props: { modelPickerOverlay: () => <div>overlay content</div> },
    },
    { presentation: 'mobile sheet', props: { isMobile: true } },
  ])(
    'shows the unavailable tooltip when the $presentation trigger is hovered',
    async ({ props }) => {
      const user = userEvent.setup({ delay: null });
      renderUnavailable(props);

      await user.hover(screen.getByRole('button', { name: /Select model/ }));

      expect(await screen.findByText('Deployment is gone')).toBeTruthy();
    },
  );

  it('falls back to the English unavailable tooltip without a label', async () => {
    const user = userEvent.setup({ delay: null });
    renderUnavailable({ modelSelectorLabels: { ariaLabel: 'Select model' } });

    await user.hover(screen.getByRole('button', { name: /Select model/ }));

    expect(
      await screen.findByText('This deployment is no longer available'),
    ).toBeTruthy();
  });

  it('shows the deployment name, not the unavailable tooltip, for an available deployment', async () => {
    const user = userEvent.setup({ delay: null });
    renderUnavailable({ selectedDeploymentId: 'gpt-4o' });

    await user.hover(screen.getByRole('button', { name: /Select model/ }));

    expect(await screen.findByRole('tooltip')).toBeTruthy();
    expect(screen.queryByText('Deployment is gone')).toBeNull();
  });
});
