import {
  SKELETON_BAR_WIDTHS,
  Skeleton,
  SkeletonTone,
} from '@epam/ai-dial-ui-kit';
import { isInaccessible, render, screen, within } from '@testing-library/react';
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
import type {
  SpendingBudgetData,
  SpendingBudgetsSectionProps,
} from '../../../models/spending-budgets-props';
import {
  UsageLimitCardData,
  UsageLimitCardGroupLabels,
  UsageLimitStatus,
} from '../../../models/usage-limit-card-props';
import { SpendingBudgetsSection } from '../SpendingBudgetsSection';

/* The real `Skeleton`, wrapped so a test can read the bar each placeholder line asks for. */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return { ...actual, Skeleton: vi.fn(actual.Skeleton) };
});

/*
 * Whether `from` or an ancestor carries `className`; the reveal class sits on
 * a wrapper that has no role of its own.
 */
const hasAncestorWithClass = (from: Element, className: string): boolean =>
  // eslint-disable-next-line testing-library/no-node-access -- see above
  from.closest(`[class*="${className}"]`) != null;

const cardLabels: UsageLimitCardGroupLabels = {
  defaultBadgeLabel: 'Within limits',
  runningLowBadgeLabel: 'Running low',
  limitReachedBadgeLabel: 'Limit reached',
  usedOfTotalLabel: ({ total }) => `used of ${total}`,
  remainingCaptionLabel: ({ remaining }) => `${remaining} left`,
  usedPercentLabel: ({ percent }) => `${percent}%`,
};

const card = (title: string): UsageLimitCardData => ({
  title,
  periodDescription: title,
  used: 1,
  total: 10,
  usedLabel: '$1.00',
  totalLabel: '$10.00',
  remainingLabel: '$9.00',
  usedPercent: 10,
  status: UsageLimitStatus.Default,
  progressAriaLabel: `${title} progress`,
});

const budgets: SpendingBudgetData[] = [
  {
    id: 'org',
    title: 'Organization-wide',
    coverageLabel: 'All models',
    cards: [card('Today'), card('This month')],
  },
  {
    id: 'team',
    title: 'Team',
    cards: [card('Today'), card('This month')],
  },
];

const renderSection = (props: Partial<SpendingBudgetsSectionProps> = {}) =>
  render(
    <SpendingBudgetsSection
      budgets={budgets}
      labels={{ headingLabel: 'Budgets' }}
      cardLabels={cardLabels}
      {...props}
    />,
  );

describe('SpendingBudgetsSection', () => {
  it('renders a section named by its heading', () => {
    renderSection();

    const section = screen.getByRole('region', { name: 'Budgets' });
    expect(
      within(section).getByRole('heading', { level: 2, name: 'Budgets' }),
    ).toBeTruthy();
    expect(section.classList.contains(USAGE_DASHBOARD_CLASS.budgets)).toBe(
      true,
    );
  });

  it('renders one named group per budget in array order', () => {
    renderSection();

    // Each card is a group of its own, so only the budget groups are compared.
    const groups = screen
      .getAllByRole('group')
      .filter((group) =>
        group.classList.contains(USAGE_DASHBOARD_CLASS.budget),
      );
    expect(groups).toHaveLength(2);
    expect(screen.getByRole('group', { name: 'Organization-wide' })).toBe(
      groups[0],
    );
    expect(screen.getByRole('group', { name: 'Team' })).toBe(groups[1]);
    expect(
      within(groups[0]).getByRole('heading', {
        level: 3,
        name: 'Organization-wide',
      }),
    ).toBeTruthy();
    expect(groups[0].classList.contains(USAGE_DASHBOARD_CLASS.budget)).toBe(
      true,
    );
  });

  it('renders the coverage line only when given', () => {
    renderSection();

    expect(
      within(
        screen.getByRole('group', { name: 'Organization-wide' }),
      ).getByText('All models'),
    ).toBeTruthy();
    expect(
      within(screen.getByRole('group', { name: 'Team' })).queryByText(
        'All models',
      ),
    ).toBeNull();
  });

  it("renders each budget's cards", () => {
    renderSection();

    const team = screen.getByRole('group', { name: 'Team' });
    expect(within(team).getByText('Today')).toBeTruthy();
    expect(within(team).getByText('This month')).toBeTruthy();
  });

  it('renders the description and notice when given', () => {
    renderSection({
      labels: {
        headingLabel: 'Budgets',
        descriptionLabel: 'Charged in this order.',
        noticeLabel: 'Not enforced yet.',
      },
    });

    expect(screen.getByText('Charged in this order.')).toBeTruthy();
    const notice = screen.getByRole('note');
    expect(within(notice).getByText('Not enforced yet.')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders the heading and empty-state text for an empty list with an empty-state label', () => {
    renderSection({
      budgets: [],
      labels: { headingLabel: 'Budgets', emptyStateLabel: 'No budget.' },
    });

    expect(screen.getByRole('heading', { name: 'Budgets' })).toBeTruthy();
    expect(screen.getByText('No budget.')).toBeTruthy();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('renders nothing for an empty list without an empty-state label', () => {
    renderSection({ budgets: [] });

    expect(screen.queryByRole('region')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('applies color overrides as CSS custom properties', () => {
    renderSection({
      styles: { colors: { titleColor: '#123456', headingColor: '#654321' } },
    });

    const section = screen.getByRole('region', { name: 'Budgets' });
    expect(section.style.getPropertyValue('--uld-budgets-title')).toBe(
      '#123456',
    );
    expect(section.style.getPropertyValue('--uld-budgets-heading')).toBe(
      '#654321',
    );
  });

  it('applies typography overrides in place of the defaults', () => {
    renderSection({
      styles: { typography: { titleClassName: 'dial-h2-text' } },
    });

    const title = screen.getByRole('heading', {
      level: 3,
      name: 'Organization-wide',
    });
    expect(title.classList.contains('dial-h2-text')).toBe(true);
    expect(title.classList.contains('dial-body-semi-text')).toBe(false);
  });

  it('forwards card styles to every card', () => {
    renderSection({
      styles: { cards: { colors: { cardBackground: '#abcdef' } } },
    });

    const cards = screen
      .getAllByRole('group')
      .filter((group) => group.classList.contains(USAGE_DASHBOARD_CLASS.card));
    expect(cards).toHaveLength(4);
    for (const element of cards) {
      expect(element.style.getPropertyValue('--uld-card-bg')).toBe('#abcdef');
    }
  });
});

describe('SpendingBudgetsSection — loading skeleton', () => {
  const LOADING_LABEL = 'Loading budgets';
  const loadingLabels = {
    headingLabel: 'Budgets',
    descriptionLabel: 'How budgets are charged',
    noticeLabel: 'Budgets are being tested',
    emptyStateLabel: 'No budget is assigned',
    loadingLabel: LOADING_LABEL,
  };
  const queryFirstBudget = () =>
    screen.queryByRole('heading', { level: 3, name: 'Organization-wide' });
  let rerenderSection: (ui: React.ReactElement) => void = () => undefined;

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the heading, description and notice usable while the budgets load when an empty-state label makes the section certain', () => {
    renderSection({ budgets: [], labels: loadingLabels, isLoading: true });

    expect(
      screen.getByRole('heading', { level: 2, name: 'Budgets' }),
    ).toBeTruthy();
    expect(screen.getByText('How budgets are charged')).toBeTruthy();
    expect(screen.getByRole('note')).toBeTruthy();
    expect(screen.queryByText('No budget is assigned')).toBeNull();
  });

  it('holds the loaded budgets behind the skeleton until it has met its minimum time', () => {
    vi.useFakeTimers();

    expectDrawnSkeletonLifecycle({
      renderLoading: () => {
        rerenderSection = renderSection({
          budgets: [],
          labels: loadingLabels,
          isLoading: true,
        }).rerender;
      },
      settle: () =>
        rerenderSection(
          <SpendingBudgetsSection
            budgets={budgets}
            labels={loadingLabels}
            cardLabels={cardLabels}
          />,
        ),
      loadingLabel: LOADING_LABEL,
      crossfade: true,
      querySettled: queryFirstBudget,
    });
  });

  it('holds the empty-state text behind the skeleton until it has met its minimum time', () => {
    vi.useFakeTimers();

    expectDrawnSkeletonLifecycle({
      renderLoading: () => {
        rerenderSection = renderSection({
          budgets: [],
          labels: loadingLabels,
          isLoading: true,
        }).rerender;
      },
      settle: () =>
        rerenderSection(
          <SpendingBudgetsSection
            budgets={[]}
            labels={loadingLabels}
            cardLabels={cardLabels}
          />,
        ),
      loadingLabel: LOADING_LABEL,
      crossfade: true,
      querySettled: () => screen.queryByText('No budget is assigned'),
    });
  });

  it('removes the section only after the skeleton when the list is empty and has no empty-state label', () => {
    vi.useFakeTimers();
    const labelsWithoutEmpty = {
      headingLabel: 'Budgets',
      loadingLabel: LOADING_LABEL,
    };
    const { rerender } = renderSection({
      budgets: [],
      labels: labelsWithoutEmpty,
      isLoading: true,
    });
    advancePastSkeletonDelay();
    rerender(
      <SpendingBudgetsSection
        budgets={[]}
        labels={labelsWithoutEmpty}
        cardLabels={cardLabels}
      />,
    );

    expect(screen.getByRole('status').textContent).toBe(LOADING_LABEL);

    advancePastSkeletonMinDuration();

    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('holds the space of the heading, description and notice, unexposed, while the existence of the section is unknown', () => {
    vi.useFakeTimers();
    const { emptyStateLabel: _omitted, ...labelsWithoutEmpty } = loadingLabels;

    renderSection({
      budgets: [],
      labels: labelsWithoutEmpty,
      isLoading: true,
    });
    advancePastSkeletonDelay();

    expect(screen.getByRole('status').textContent).toBe(LOADING_LABEL);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.queryByRole('region')).toBeNull();
    /*
     * Mounted, so nothing moves down when the budgets arrive, but hidden
     * from sight and from assistive technology.
     */
    for (const text of [
      'Budgets',
      'How budgets are charged',
      'Budgets are being tested',
    ]) {
      expect(isInaccessible(screen.getByText(text))).toBe(true);
    }
  });

  it('reveals the heading, description and notice with the budgets when the section exists after loading', () => {
    vi.useFakeTimers();
    const { emptyStateLabel: _omitted, ...labelsWithoutEmpty } = loadingLabels;
    const { rerender } = renderSection({
      budgets: [],
      labels: labelsWithoutEmpty,
      isLoading: true,
    });
    advancePastSkeletonDelay();
    rerender(
      <SpendingBudgetsSection
        budgets={budgets}
        labels={labelsWithoutEmpty}
        cardLabels={cardLabels}
      />,
    );
    advancePastSkeletonMinDuration();

    expect(screen.getByRole('region', { name: 'Budgets' })).toBeTruthy();
    expect(isInaccessible(screen.getByText('How budgets are charged'))).toBe(
      false,
    );
    expect(screen.getByRole('note')).toBeTruthy();
    expect(queryFirstBudget()).toBeTruthy();

    const revealClassName = getSkeletonRevealClassName();
    expect(revealClassName).toBeTruthy();
    expect(
      hasAncestorWithClass(
        screen.getByRole('heading', { level: 2, name: 'Budgets' }),
        revealClassName,
      ),
    ).toBe(true);
  });

  it('keeps the heading real, with no reveal, when an empty-state label makes the section certain', () => {
    vi.useFakeTimers();
    const { rerender } = renderSection({
      budgets: [],
      labels: loadingLabels,
      isLoading: true,
    });
    advancePastSkeletonDelay();
    rerender(
      <SpendingBudgetsSection
        budgets={budgets}
        labels={loadingLabels}
        cardLabels={cardLabels}
      />,
    );
    advancePastSkeletonMinDuration();

    expect(
      hasAncestorWithClass(
        screen.getByRole('heading', { level: 2, name: 'Budgets' }),
        getSkeletonRevealClassName(),
      ),
    ).toBe(false);
  });

  it('draws the budget title as the longer, darker bar above a shorter, lighter coverage bar', () => {
    const skeletonSpy = vi.mocked(Skeleton);
    skeletonSpy.mockClear();

    renderSection({ budgets: [], labels: loadingLabels, isLoading: true });

    /* The title and coverage bars are the first two the placeholder draws. */
    const [titleBar, coverageBar] = skeletonSpy.mock.calls.map(
      ([props]) => props,
    );
    expect(titleBar).toMatchObject({
      width: SKELETON_BAR_WIDTHS[1],
      tone: SkeletonTone.Sunken,
    });
    expect(coverageBar).toMatchObject({
      width: SKELETON_BAR_WIDTHS[0],
      tone: SkeletonTone.Base,
    });
  });

  it('announces nothing for a load that ends within the show delay', () => {
    vi.useFakeTimers();

    expectFastLoadWithoutSkeleton({
      renderLoading: () => {
        rerenderSection = renderSection({
          budgets: [],
          labels: loadingLabels,
          isLoading: true,
        }).rerender;
      },
      settle: () =>
        rerenderSection(
          <SpendingBudgetsSection
            budgets={budgets}
            labels={loadingLabels}
            cardLabels={cardLabels}
          />,
        ),
      loadingLabel: LOADING_LABEL,
      querySettled: queryFirstBudget,
    });
  });

  it('announces the English default label, and not the cards label, when the host passes none', () => {
    vi.useFakeTimers();
    renderSection({
      budgets: [],
      labels: { headingLabel: 'Budgets' },
      cardLabels: { ...cardLabels, loadingLabel: 'Loading cards' },
      isLoading: true,
    });
    advancePastSkeletonDelay();

    expect(
      screen.getAllByRole('status').map((region) => region.textContent),
    ).toEqual(['Loading spending budgets']);
  });
});
