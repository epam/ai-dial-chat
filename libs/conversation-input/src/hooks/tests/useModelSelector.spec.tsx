import type { DeploymentItem } from '@epam/ai-dial-chat-shared';
import {
  DropdownItemType,
  SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS,
  SKELETON_REVEAL_DURATION_MS,
} from '@epam/ai-dial-ui-kit';
import {
  act,
  render,
  renderHook,
  screen,
  waitFor,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONVERSATION_INPUT_CLASS } from '../../constants/public-class-names';
import { useModelSelector } from '../useModelSelector';

/* The kit's reveal class, which the hook must drop once the reveal has played. */
const REVEAL_CLASS_NAME = 'animate-skeleton-reveal';

const mockDeployments = [
  { id: 'gpt-4o', displayName: 'GPT-4o', type: 'model' as const },
  { id: 'claude-3', displayName: 'Claude 3', type: 'model' as const },
  { id: 'my-app', displayName: 'My App', type: 'application' as const },
];

const getLabelText = (label: unknown): string | undefined => {
  if (typeof label === 'string') {
    return label;
  }

  if (
    label == null ||
    typeof label !== 'object' ||
    !('props' in label) ||
    label.props == null ||
    typeof label.props !== 'object'
  ) {
    return undefined;
  }

  const props = label.props as Record<string, unknown>;

  if ('text' in props && typeof props.text === 'string') {
    return props.text;
  }

  // label is a wrapper element (e.g. <span>) — look for text in the first child
  if ('children' in props) {
    const children = Array.isArray(props.children)
      ? props.children
      : [props.children];
    for (const child of children) {
      const text = getLabelText(child);
      if (text !== undefined) return text;
    }
  }

  return undefined;
};

describe('useModelSelector — selectorAriaLabel', () => {
  it('uses default label when no deployment is selected', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
        selectedDeploymentId: undefined,
      }),
    );
    expect(result.current.selectorAriaLabel).toBe('Select model');
  });

  it('appends selected item displayName to the label', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
        selectedDeploymentId: 'gpt-4o',
      }),
    );
    expect(result.current.selectorAriaLabel).toBe('Select model: GPT-4o');
  });

  it('uses custom ariaLabel from modelSelectorLabels', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
        selectedDeploymentId: 'gpt-4o',
        modelSelectorLabels: { ariaLabel: 'Model' },
      }),
    );
    expect(result.current.selectorAriaLabel).toBe('Model: GPT-4o');
  });

  it('includes the picked orchestrator model in the selector accessible name', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
        selectedDeploymentId: 'gpt-4o',
        modelSelectorLabels: {
          ariaLabel: 'Select model',
          pickedModelLabel: 'Claude Sonnet',
        },
      }),
    );

    expect(result.current.selectorAriaLabel).toBe(
      'Select model: GPT-4o, Claude Sonnet',
    );
  });

  it('falls back to item id when displayName is absent', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: [
          { id: 'raw-id', type: 'model' as const },
        ] as unknown as DeploymentItem[],
        selectedDeploymentId: 'raw-id',
      }),
    );
    expect(result.current.selectorAriaLabel).toBe('Select model: raw-id');
  });
});

describe('useModelSelector — menuItems', () => {
  it('returns empty array when deployments is undefined', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: undefined,
      }),
    );
    expect(result.current.menuItems).toEqual([]);
  });

  it('returns empty array when deployments is empty and no state label', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: [],
      }),
    );
    expect(result.current.menuItems).toEqual([]);
  });

  it('returns one plain-text item holding the skeleton block when deployments are loading', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: [],
        modelSelectorLabels: { loading: 'Loading…' },
      }),
    );
    expect(result.current.menuItems).toHaveLength(1);
    expect(result.current.menuItems[0].type).toBe(DropdownItemType.PlainText);
    expect(result.current.menuItems[0].label).toBeTruthy();
  });

  it('prefers loading label over error and empty labels', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: [],
        modelSelectorLabels: {
          loading: 'Loading…',
          error: 'Error',
          empty: 'Empty',
        },
      }),
    );
    expect(result.current.menuItems.map((item) => item.key)).toEqual([
      '__loading',
    ]);
  });

  it('shows skeleton items during a reload even when deployments already exist', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
        modelSelectorLabels: { loading: 'Loading…' },
      }),
    );
    expect(result.current.menuItems.map((item) => item.key)).toEqual([
      '__loading',
    ]);
    expect(result.current.menuHeader).toBeUndefined();
  });

  describe('skeleton timing', () => {
    const renderLoadingHook = () =>
      renderHook(
        (props: { isLoading: boolean }) =>
          useModelSelector({
            deployments: mockDeployments,
            modelSelectorLabels: props.isLoading
              ? { loading: 'Loading…' }
              : undefined,
          }),
        { initialProps: { isLoading: true } },
      );

    afterEach(() => {
      vi.useRealTimers();
    });

    it('announces loading only once the skeleton is drawn, and not at all for a fast load', () => {
      vi.useFakeTimers();
      const { result, rerender } = renderLoadingHook();
      expect(result.current.loadingAnnouncement).toBe('');

      rerender({ isLoading: false });
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS + SKELETON_MIN_DURATION_MS);
      });
      expect(result.current.loadingAnnouncement).toBe('');

      rerender({ isLoading: true });
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      expect(result.current.loadingAnnouncement).toBe('Loading…');
    });

    it('keeps the skeleton item until its minimum display time has passed', () => {
      vi.useFakeTimers();
      const { result, rerender } = renderLoadingHook();
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      rerender({ isLoading: false });
      act(() => {
        vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
      });
      expect(result.current.menuItems.map((item) => item.key)).toEqual([
        '__loading',
      ]);

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current.menuItems.map((item) => item.key)).toEqual(
        mockDeployments.map((item) => item.id),
      );
    });

    it('holds a name placeholder for the trigger with the same timing as its icon skeleton', () => {
      vi.useFakeTimers();
      const { result, rerender } = renderLoadingHook();
      /* Mounted (invisible) from the start, so the name slot keeps its width during the delay. */
      expect(result.current.selectedLabelPlaceholder).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      rerender({ isLoading: false });
      act(() => {
        vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS - 1);
      });
      expect(result.current.selectedLabelPlaceholder).toBeTruthy();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(result.current.selectedLabelPlaceholder).toBeUndefined();
    });

    it('draws the trigger placeholders static, since no shimmer guards their motion', () => {
      vi.useFakeTimers();
      const { result } = renderLoadingHook();
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });

      const { container } = render(
        <>
          {result.current.selectorIcon}
          {result.current.selectedLabelPlaceholder}
        </>,
      );
      /* The placeholders are aria-hidden, so no Testing Library query reaches them. */
      // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
      const placeholders = container.querySelectorAll('[aria-hidden="true"]');
      expect(placeholders).toHaveLength(2);
      for (const placeholder of placeholders) {
        expect(placeholder.className).not.toContain('animate-pulse');
      }
    });

    it('fades the rows in once after the skeleton, not again on later renders', () => {
      vi.useFakeTimers();
      const { result, rerender } = renderLoadingHook();
      act(() => {
        vi.advanceTimersByTime(SKELETON_DELAY_MS);
      });
      rerender({ isLoading: false });
      act(() => {
        vi.advanceTimersByTime(SKELETON_MIN_DURATION_MS);
      });
      const getRowClassNames = () =>
        result.current.menuItems.map((item) => item.className ?? '');
      const revealingClassNames = getRowClassNames();

      act(() => {
        vi.advanceTimersByTime(SKELETON_REVEAL_DURATION_MS);
      });

      /* The kit's reveal class is on every row first, then dropped from each. */
      revealingClassNames.forEach((className) => {
        expect(className).toContain(REVEAL_CLASS_NAME);
      });
      getRowClassNames().forEach((settled) => {
        expect(settled).not.toContain(REVEAL_CLASS_NAME);
      });
    });
  });

  it('falls back to error label when loading is absent', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: [],
        modelSelectorLabels: { error: 'Failed', empty: 'Empty' },
      }),
    );
    expect(result.current.menuItems[0].label).toBe('Failed');
  });

  it('returns one item per deployment preserving input order', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
      }),
    );
    expect(result.current.menuItems).toHaveLength(3);
    expect(result.current.menuItems[0].key).toBe('gpt-4o');
    expect(getLabelText(result.current.menuItems[0].label)).toBe('GPT-4o');
    expect(result.current.menuItems[1].key).toBe('claude-3');
    expect(getLabelText(result.current.menuItems[1].label)).toBe('Claude 3');
    expect(result.current.menuItems[2].key).toBe('my-app');
    expect(getLabelText(result.current.menuItems[2].label)).toBe('My App');
  });

  it('updates the active item when selectedDeploymentId changes', () => {
    const { result, rerender } = renderHook(
      ({ selectedDeploymentId }) =>
        useModelSelector({
          deployments: mockDeployments,
          selectedDeploymentId,
        }),
      { initialProps: { selectedDeploymentId: 'gpt-4o' } },
    );

    /*
     * Every row carries the public `modelMenuItem` class; only the selected one
     * additionally carries `modelMenuItemSelected`.
     */
    expect(result.current.menuItems[0].className).toContain(
      CONVERSATION_INPUT_CLASS.modelMenuItemSelected,
    );
    expect(result.current.menuItems[1].className).toContain(
      CONVERSATION_INPUT_CLASS.modelMenuItem,
    );
    expect(result.current.menuItems[1].className).not.toContain(
      CONVERSATION_INPUT_CLASS.modelMenuItemSelected,
    );

    rerender({ selectedDeploymentId: 'claude-3' });

    expect(result.current.menuItems[1].className).toContain(
      CONVERSATION_INPUT_CLASS.modelMenuItemSelected,
    );
    expect(result.current.menuItems[0].className).not.toContain(
      CONVERSATION_INPUT_CLASS.modelMenuItemSelected,
    );
  });

  it('item onClick calls onDeploymentChange with item id', () => {
    const onDeploymentChange = vi.fn();
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
        onDeploymentChange,
      }),
    );
    result.current.menuItems[2].onClick?.({
      key: 'my-app',
      domEvent: {} as ReactMouseEvent,
    });
    expect(onDeploymentChange).toHaveBeenCalledWith('my-app');
  });

  it('uses pre-resolved iconUrl directly from deployment item', () => {
    const deployments = [
      {
        id: 'gpt-4o',
        displayName: 'GPT-4o',
        type: 'model' as const,
        iconUrl: '/api/v1/files/download?path=icon.png',
      },
    ];
    const { result } = renderHook(() => useModelSelector({ deployments }));
    expect(result.current.menuItems[0].key).toBe('gpt-4o');
    expect(result.current.menuItems[0].icon).not.toBeNull();
    expect(result.current.menuItems[0].icon).not.toBeUndefined();
  });
});

describe('useModelSelector — search filtering', () => {
  it('returns all items when search query is empty', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
      }),
    );
    expect(result.current.menuItems).toHaveLength(3);
  });

  it('filters items by displayName (case-insensitive)', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
      }),
    );
    act(() => {
      result.current.onSearchQueryChange('CLAUDE');
    });
    expect(result.current.menuItems.map((item) => item.key)).toEqual([
      'claude-3',
    ]);
  });
});

describe('useModelSelector — onOpenChange', () => {
  it('menuHeader is rendered when deployments is non-empty', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
      }),
    );
    expect(result.current.menuHeader).not.toBeNull();
    expect(result.current.menuHeader).not.toBeUndefined();
  });

  it('menuHeader is undefined when deployments is empty', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: [],
      }),
    );
    expect(result.current.menuHeader).toBeUndefined();
  });

  it('menuHeader is undefined when deployments is undefined', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: undefined,
      }),
    );
    expect(result.current.menuHeader).toBeUndefined();
  });
});

describe('useModelSelector — selectorIcon', () => {
  it('returns a ReactNode (not null/undefined) for the trigger icon', () => {
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: mockDeployments,
        selectedDeploymentId: 'gpt-4o',
      }),
    );
    expect(result.current.selectorIcon).not.toBeNull();
    expect(result.current.selectorIcon).not.toBeUndefined();
  });
});

describe('useModelSelector — orchestrator model submenu', () => {
  const multiModelDeployments: DeploymentItem[] = [
    {
      id: 'agent-1',
      displayName: 'Agent 1',
      type: 'application' as const,
      orchestratorModelOptions: [
        { const: 'model-a', title: 'Model A' },
        { const: 'model-b', title: 'Model B' },
      ],
      selectedOrchestratorModelId: 'model-a',
    },
    {
      id: 'agent-2',
      displayName: 'Agent 2',
      type: 'application' as const,
      orchestratorModelOptions: [{ const: 'model-a', title: 'Model A' }],
    },
    {
      id: 'agent-3',
      displayName: 'Agent 3',
      type: 'application' as const,
    },
  ];

  it('gives a rightControl only to rows with two or more orchestrator model options', () => {
    const { result } = renderHook(() =>
      useModelSelector({ deployments: multiModelDeployments }),
    );
    expect(result.current.menuItems[0].rightControl).toBeTruthy();
    expect(result.current.menuItems[1].rightControl).toBeUndefined();
    expect(result.current.menuItems[2].rightControl).toBeUndefined();
  });

  it('still calls onDeploymentChange when the row itself is clicked', () => {
    const onDeploymentChange = vi.fn();
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: multiModelDeployments,
        onDeploymentChange,
      }),
    );
    result.current.menuItems[0].onClick?.({
      key: 'agent-1',
      domEvent: {} as ReactMouseEvent,
    });
    expect(onDeploymentChange).toHaveBeenCalledWith('agent-1');
  });

  it('opens a "Use with" submenu from the chevron listing each option with the current pick marked, picks one without swallowing the row click, and closes the parent menu', async () => {
    const user = userEvent.setup({ delay: null });
    const onDeploymentChange = vi.fn();
    const onOrchestratorModelChange = vi.fn();
    const onRequestClose = vi.fn();
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: multiModelDeployments,
        onDeploymentChange,
        onOrchestratorModelChange,
        onRequestClose,
        modelSelectorLabels: { useWithLabel: 'Use with' },
      }),
    );

    const { rerender } = render(
      <>{result.current.menuItems[0].rightControl}</>,
    );

    const chevron = screen.getByRole('button', { name: 'Use with' });
    await user.click(chevron);
    expect(onDeploymentChange).not.toHaveBeenCalled();

    /*
     * `open` on the submenu `Dropdown` is controlled by this hook's own
     * state, so the DOM the click just changed is only reflected once the
     * isolated render tree is handed the freshly recomputed `rightControl`.
     */
    rerender(<>{result.current.menuItems[0].rightControl}</>);

    const modelA = await screen.findByRole('menuitemradio', {
      name: /Model A/,
    });
    const modelB = screen.getByRole('menuitemradio', { name: /Model B/ });
    // eslint-disable-next-line testing-library/no-node-access -- the check icon is aria-hidden, so no semantic query reaches it.
    expect(modelA.querySelector('.dial-kit-menuitem-check')).toBeTruthy();
    // eslint-disable-next-line testing-library/no-node-access -- the check icon is aria-hidden, so no semantic query reaches it.
    expect(modelB.querySelector('.dial-kit-menuitem-check')).toBeNull();

    await user.click(modelB);

    expect(onOrchestratorModelChange).toHaveBeenCalledWith(
      'agent-1',
      'model-b',
    );
    expect(onRequestClose).toHaveBeenCalledOnce();
  });

  it('opens the desktop submenu toward inline-end under RTL', async () => {
    const user = userEvent.setup({ delay: null });
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: multiModelDeployments,
        modelSelectorLabels: { useWithLabel: 'Use with' },
      }),
    );
    const { rerender } = render(
      <div dir="rtl">{result.current.menuItems[0].rightControl}</div>,
    );
    const trigger = screen.getByRole('button', { name: 'Use with' });
    // eslint-disable-next-line testing-library/no-node-access -- Stub the floating trigger geometry to verify physical placement under RTL.
    const anchor = trigger.parentElement;
    if (!anchor) throw new Error('Expected a Dropdown trigger wrapper');
    vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(500, 80, 32, 32),
    );

    await user.click(trigger);
    rerender(<div dir="rtl">{result.current.menuItems[0].rightControl}</div>);
    const menu = await screen.findByRole('menu', { name: 'Use with' });

    await waitFor(() => {
      const translatedX = Number.parseFloat(
        menu.style.transform.match(/translate\((-?[\d.]+)px/)?.[1] ?? 'NaN',
      );
      expect(translatedX).toBeLessThan(500);
    });
  });

  it('supports keyboard selection from the model submenu', async () => {
    const user = userEvent.setup({ delay: null });
    const onOrchestratorModelChange = vi.fn();
    const onRequestClose = vi.fn();
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: multiModelDeployments,
        onOrchestratorModelChange,
        onRequestClose,
        modelSelectorLabels: { useWithLabel: 'Use with' },
      }),
    );
    const { rerender } = render(
      <>{result.current.menuItems[0].rightControl}</>,
    );

    await user.click(screen.getByRole('button', { name: 'Use with' }));
    rerender(<>{result.current.menuItems[0].rightControl}</>);
    const modelB = await screen.findByRole('menuitemradio', {
      name: /Model B/,
    });
    modelB.focus();
    await user.keyboard('{Enter}');

    expect(onOrchestratorModelChange).toHaveBeenCalledWith(
      'agent-1',
      'model-b',
    );
    expect(onRequestClose).toHaveBeenCalledOnce();
  });

  it('closes the model submenu on Escape', async () => {
    const user = userEvent.setup({ delay: null });
    const { result } = renderHook(() =>
      useModelSelector({
        deployments: multiModelDeployments,
        modelSelectorLabels: { useWithLabel: 'Use with' },
      }),
    );
    const { rerender } = render(
      <>{result.current.menuItems[0].rightControl}</>,
    );

    await user.click(screen.getByRole('button', { name: 'Use with' }));
    rerender(<>{result.current.menuItems[0].rightControl}</>);
    await screen.findByRole('menuitemradio', { name: /Model A/ });
    await user.keyboard('{Escape}');
    rerender(<>{result.current.menuItems[0].rightControl}</>);

    expect(screen.queryByRole('menuitemradio', { name: /Model A/ })).toBeNull();
  });
});
