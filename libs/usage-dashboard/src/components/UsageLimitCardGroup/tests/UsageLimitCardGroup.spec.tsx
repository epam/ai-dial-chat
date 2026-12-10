import { render, screen } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  advancePastSkeletonDelay,
  advancePastSkeletonMinDuration,
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
  getSkeletonRevealClassName,
} from '../../../../../../tools/testing/skeleton.mjs';
import { USAGE_DASHBOARD_CLASS } from '../../../constants/public-class-names';
import {
  UsageLimitCardData,
  UsageLimitCardGroupLabels,
  UsageLimitStatus,
} from '../../../models/usage-limit-card-props';
import { UsageLimitCardGroup } from '../UsageLimitCardGroup';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return {
    ...actual,
    ProgressBar: ({
      value,
      max,
      'aria-label': ariaLabel,
    }: {
      value: number;
      max?: number;
      'aria-label'?: string;
    }) => (
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuenow={value}
        aria-valuemax={max}
      />
    ),
  };
});

const labels: UsageLimitCardGroupLabels = {
  defaultBadgeLabel: 'Within limits',
  runningLowBadgeLabel: 'Running low',
  limitReachedBadgeLabel: 'Limit reached',
  usedOfTotalLabel: ({ total }) => `used of ${total}`,
  remainingCaptionLabel: ({ remaining }) => `${remaining} left`,
  usedPercentLabel: ({ percent }) => `${percent}%`,
};

const daily: UsageLimitCardData = {
  title: 'Today',
  periodDescription: 'Last 24 hours',
  used: 3.6,
  total: 4,
  usedLabel: '$3.60',
  totalLabel: '$4.00',
  remainingLabel: '$0.40',
  usedPercent: 90,
  status: UsageLimitStatus.RunningLow,
  progressAriaLabel: '$3.60 of $4.00, 90% used',
};

const weekly: UsageLimitCardData = {
  title: 'This week',
  periodDescription: 'Last 7 days',
  used: 11.2,
  total: 20,
  usedLabel: '$11.20',
  totalLabel: '$20.00',
  remainingLabel: '$8.80',
  usedPercent: 56,
  status: UsageLimitStatus.Default,
  progressAriaLabel: '$11.20 of $20.00, 56% used',
};

const monthly: UsageLimitCardData = {
  title: 'This month',
  periodDescription: 'Last 30 days',
  used: 41,
  total: 120,
  usedLabel: '$41.00',
  totalLabel: '$120.00',
  remainingLabel: '$79.00',
  usedPercent: 34,
  status: UsageLimitStatus.Default,
  progressAriaLabel: '$41.00 of $120.00, 34% used',
};

/*
 * Walking up to an unlabeled container is the only way to assert a class on it:
 * the element has no role or text of its own, and querying *by* the class would
 * still pass with the class on the wrong node.
 */
const closestWithClass = (from: Element, className: string): Element | null =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  from.closest(`.${className}`);

describe('UsageLimitCardGroup', () => {
  it('renders one independent box per card, in order', () => {
    render(
      <UsageLimitCardGroup cards={[daily, weekly, monthly]} labels={labels} />,
    );

    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.getByText('This week')).toBeTruthy();
    expect(screen.getByText('This month')).toBeTruthy();
    const grid = closestWithClass(
      screen.getByText('Today'),
      USAGE_DASHBOARD_CLASS.cardGroup,
    );
    // eslint-disable-next-line testing-library/no-node-access -- each card is its own box directly in the grid
    expect(grid?.children).toHaveLength(3);
  });

  it('renders a single full-width card when only one is provided', () => {
    render(<UsageLimitCardGroup cards={[daily]} labels={labels} />);

    expect(screen.getByText('Today')).toBeTruthy();
    expect(screen.queryByText('This week')).toBeNull();
    expect(screen.queryByText('This month')).toBeNull();
  });

  it('renders nothing when no cards are provided', () => {
    const { container } = render(
      <UsageLimitCardGroup cards={[]} labels={labels} />,
    );

    // Component renders null; no semantic query can assert total absence of output.
    // eslint-disable-next-line testing-library/no-node-access
    expect(container.firstChild).toBeNull();
  });

  it('uses the mobile-first grid classes with a card-count-driven desktop column count', () => {
    render(
      <UsageLimitCardGroup cards={[daily, weekly, monthly]} labels={labels} />,
    );

    const root = closestWithClass(
      screen.getByText('Today'),
      USAGE_DASHBOARD_CLASS.cardGroup,
    ) as HTMLElement;
    expect(root.className).toContain('grid-cols-1');
    expect(root.style.getPropertyValue('--uld-card-count')).toBe('3');
  });
});

describe('UsageLimitCardGroup — public class names', () => {
  it('stamps the grid the cards are laid out in', () => {
    render(<UsageLimitCardGroup cards={[daily, weekly]} labels={labels} />);

    expect(
      closestWithClass(
        screen.getByText('Today'),
        USAGE_DASHBOARD_CLASS.cardGroup,
      ),
    ).toBeTruthy();
  });
});

describe('UsageLimitCardGroup — loading skeleton', () => {
  const LOADING_LABEL = 'Loading usage cards';
  const loadingLabels = { ...labels, loadingLabel: LOADING_LABEL };
  const queryFirstCard = () => screen.queryByText('Today');

  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds the loaded cards behind the skeleton until it has met its minimum time', () => {
    vi.useFakeTimers();
    let rerenderGroup: (ui: React.ReactElement) => void = () => undefined;

    expectDrawnSkeletonLifecycle({
      renderLoading: () => {
        rerenderGroup = render(
          <UsageLimitCardGroup cards={[]} labels={loadingLabels} isLoading />,
        ).rerender;
      },
      settle: () =>
        rerenderGroup(
          <UsageLimitCardGroup
            cards={[daily, weekly, monthly]}
            labels={loadingLabels}
          />,
        ),
      loadingLabel: LOADING_LABEL,
      crossfade: true,
      querySettled: queryFirstCard,
    });
  });

  it('renders nothing once a load with no cards has met its minimum time', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <UsageLimitCardGroup cards={[]} labels={loadingLabels} isLoading />,
    );
    advancePastSkeletonDelay();
    rerender(<UsageLimitCardGroup cards={[]} labels={loadingLabels} />);

    expect(screen.getByText(LOADING_LABEL)).toBeTruthy();

    advancePastSkeletonMinDuration();

    expect(screen.queryByText(LOADING_LABEL)).toBeNull();
    expect(screen.queryAllByRole('group')).toHaveLength(0);
  });

  it('announces nothing for a load that ends within the show delay', () => {
    vi.useFakeTimers();
    let rerenderGroup: (ui: React.ReactElement) => void = () => undefined;

    expectFastLoadWithoutSkeleton({
      renderLoading: () => {
        rerenderGroup = render(
          <UsageLimitCardGroup cards={[]} labels={loadingLabels} isLoading />,
        ).rerender;
      },
      settle: () =>
        rerenderGroup(
          <UsageLimitCardGroup cards={[daily]} labels={loadingLabels} />,
        ),
      loadingLabel: LOADING_LABEL,
      querySettled: queryFirstCard,
    });
  });

  it('announces the English default label when the host passes none', () => {
    vi.useFakeTimers();
    let rerenderGroup: (ui: React.ReactElement) => void = () => undefined;

    expectDrawnSkeletonLifecycle({
      renderLoading: () => {
        rerenderGroup = render(
          <UsageLimitCardGroup cards={[]} labels={labels} isLoading />,
        ).rerender;
      },
      settle: () =>
        rerenderGroup(<UsageLimitCardGroup cards={[daily]} labels={labels} />),
      loadingLabel: 'Loading cost limits',
      crossfade: true,
      querySettled: queryFirstCard,
    });
  });

  it('fades the card grid in once after the skeleton', () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <UsageLimitCardGroup cards={[]} labels={loadingLabels} isLoading />,
    );
    advancePastSkeletonDelay();
    rerender(<UsageLimitCardGroup cards={[daily]} labels={loadingLabels} />);
    advancePastSkeletonMinDuration();

    const revealClassName = getSkeletonRevealClassName();
    expect(revealClassName).toBeTruthy();
    expect(
      closestWithClass(
        screen.getByText('Today'),
        USAGE_DASHBOARD_CLASS.cardGroup,
      )?.className,
    ).toContain(revealClassName);
  });
});
