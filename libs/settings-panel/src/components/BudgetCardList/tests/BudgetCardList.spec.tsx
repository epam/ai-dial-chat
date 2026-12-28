/* eslint-disable testing-library/no-node-access, testing-library/no-container --
   the icons are aria-hidden SVGs and the layout checks target classes, neither has an accessible role to query by */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it } from 'vitest';
import { BUDGET_ASSIGNMENTS_CLASS } from '../../../constants/public-class-names';
import type {
  BudgetCardItem,
  BudgetCardListProps,
} from '../../../models/budget-card-list-props';
import { BudgetStatus } from '../../../types/budget-status';
import { BudgetCardList } from '../BudgetCardList';

const personal: BudgetCardItem = {
  id: 'ORG/personal',
  title: 'Personal',
  subtitle: 'ORG',
  amountLabel: '$420',
  amountCaption: 'used of $500 this month',
  percentLabel: '84%',
  progress: { fillPercent: 84, valueText: '$420 of $500 used, 84%' },
  status: BudgetStatus.RunningLow,
  onPaceLabel: 'On pace for about $504 by Dec 1',
  resetLabel: 'Resets Dec 1',
};
const team: BudgetCardItem = {
  id: 'PRJ/team-a',
  title: 'Team A',
  subtitle: 'PRJ',
  amountLabel: '$290',
  amountCaption: 'used of $300 this month',
  percentLabel: '97%',
  progress: { fillPercent: 97, valueText: '$290 of $300 used, 97%' },
  status: BudgetStatus.RunningLow,
  resetLabel: 'Resets Dec 1 · Per model',
  sliceLines: ['gpt-4o: $61 of $300', 'claude: $290 of $300'],
};
const unlimited: BudgetCardItem = {
  id: 'ORG/free',
  title: 'Free',
  subtitle: 'ORG',
  amountLabel: '$12',
  amountCaption: 'spent this month',
};
const empty: BudgetCardItem = {
  id: 'PRJ/new',
  title: 'New',
  subtitle: 'PRJ',
  hasNoSpend: true,
};

const renderList = (props: Partial<BudgetCardListProps> = {}) =>
  render(<BudgetCardList items={[personal, team, unlimited]} {...props} />);

const hasClass = (node: Element | null | undefined, name: string): boolean =>
  node?.classList.contains(name) ?? false;

describe('BudgetCardList', () => {
  beforeAll(() => {
    /* jsdom lacks it; the kit tooltip needs an observer. */
    globalThis.IntersectionObserver ??= class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
      takeRecords = () => [];
    } as unknown as typeof IntersectionObserver;
  });

  it('shows the heading and a named list with one item per budget', () => {
    renderList();

    expect(screen.getByRole('heading', { name: 'Budgets' })).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Budgets' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  });

  it('exposes title, subtitle and the month line as text', () => {
    renderList({ items: [personal] });

    for (const text of [
      'Personal',
      'ORG',
      '$420',
      'used of $500 this month',
      '84%',
      'On pace for about $504 by Dec 1',
      'Resets Dec 1',
    ]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
  });

  it('is read-only: no radio, no selection, no focus stop on the card', () => {
    renderList();

    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(
      screen
        .getAllByRole('listitem')
        .every((item) => item.querySelector('[tabindex]') === null),
    ).toBe(true);
  });

  it('cancels the hover lift of the card shell', () => {
    renderList({ items: [personal] });

    const card = screen.getByRole('article');
    expect(card.className).toMatch(/card/);
    expect(hasClass(card, BUDGET_ASSIGNMENTS_CLASS.card)).toBe(true);
  });

  it('trims the shell block padding to 18px so a desktop card is 112px tall', () => {
    renderList({ items: [personal] });

    const card = screen.getByRole('article');
    expect(hasClass(card, 'py-4.5')).toBe(true);
    expect(hasClass(card, 'desktop:min-h-28')).toBe(true);
  });

  it('draws the bar of a limited card with its accessible value', () => {
    render(<BudgetCardList items={[personal, team, unlimited]} />);

    const bar = screen.getByRole('meter', { name: 'Personal' });
    expect(bar.getAttribute('aria-valuenow')).toBe('84');
    expect(bar.getAttribute('aria-valuetext')).toBe('$420 of $500 used, 84%');
  });

  it('draws no bar, percent or On pace line for an unlimited card', () => {
    render(<BudgetCardList items={[unlimited]} />);

    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.getByText('$12')).toBeTruthy();
    expect(screen.getByText('spent this month')).toBeTruthy();
    expect(screen.queryByText(/On pace/)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it('shows "No spend yet" with no figures, bar or info button for a card with no spend', () => {
    render(<BudgetCardList items={[empty]} />);

    expect(screen.getByText('No spend yet')).toBeTruthy();
    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the reset line exactly as the host words it', () => {
    render(<BudgetCardList items={[personal, team, unlimited]} />);

    expect(screen.getByText('Resets Dec 1 · Per model')).toBeTruthy();
    expect(screen.getByText('Resets Dec 1')).toBeTruthy();
  });

  it('shows the slice lines in the tooltip when the info button gets focus', async () => {
    render(<BudgetCardList items={[personal, team, unlimited]} />);

    await userEvent.tab();
    const info = screen.getByRole('button', { name: 'Limits per model' });
    expect(document.activeElement).toBe(info);

    expect(await screen.findByText('gpt-4o: $61 of $300')).toBeTruthy();
    expect(screen.getByText('claude: $290 of $300')).toBeTruthy();
  });

  it('places the info button beside the title, outside the label, and only with slice lines', () => {
    render(
      <BudgetCardList
        items={[
          { ...personal, id: 'a', title: 'With slices', sliceLines: ['x: 1'] },
          { ...personal, id: 'b', title: 'Without slices', sliceLines: [] },
        ]}
      />,
    );

    const info = screen.getByRole('button', { name: 'Limits per model' });
    const titleRow = info.parentElement as HTMLElement;
    expect(titleRow.contains(screen.getByText('With slices'))).toBe(true);
    expect(hasClass(info, 'shrink-0')).toBe(true);
    expect(
      hasClass(screen.getByText('With slices').parentElement, 'min-w-0'),
    ).toBe(true);
    expect(
      screen.getAllByRole('button', { name: 'Limits per model' }),
    ).toHaveLength(1);
  });

  it('offers an info button only on a card with slice lines', () => {
    render(<BudgetCardList items={[personal, team, unlimited]} />);

    expect(
      screen.getAllByRole('button', { name: 'Limits per model' }),
    ).toHaveLength(1);
  });

  it('takes its texts from labels', () => {
    render(
      <BudgetCardList
        items={[team, empty]}
        labels={{
          title: 'Budgets DE',
          listLabel: 'Pakete',
          perModelInfo: 'Limits je Modell',
          noSpend: 'Noch keine Ausgaben',
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Budgets DE' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Pakete' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Limits je Modell' }),
    ).toBeTruthy();
    expect(screen.getByText('Noch keine Ausgaben')).toBeTruthy();
  });

  it('applies colors and the icon tint as CSS custom properties', () => {
    const { container } = render(
      <BudgetCardList
        items={[
          { ...personal, iconTint: { background: '#111', foreground: '#eee' } },
        ]}
        styles={{
          colors: {
            cardBackground: '#123456',
            progressError: '#ff0000',
            iconBackground: '#abcdef',
            iconForeground: '#fedcba',
          },
        }}
      />,
    );

    const root = screen.getByRole('list').parentElement as HTMLElement;
    expect(root.style.getPropertyValue('--sp-budget-bg')).toBe('#123456');
    expect(root.style.getPropertyValue('--sp-budget-progress-error')).toBe(
      '#ff0000',
    );
    expect(root.style.getPropertyValue('--sp-budget-icon-bg')).toBe('#abcdef');
    expect(root.style.getPropertyValue('--sp-budget-icon-fg')).toBe('#fedcba');
    expect(
      (
        container.querySelector(
          '[aria-hidden][style*="--sp-budget-icon-bg"]',
        ) as HTMLElement
      ).style.getPropertyValue('--sp-budget-icon-fg'),
    ).toBe('#eee');
  });

  it('puts the public class names on the list and the cards', () => {
    renderList();

    expect(
      hasClass(screen.getByRole('list'), BUDGET_ASSIGNMENTS_CLASS.list),
    ).toBe(true);
    for (const card of screen.getAllByRole('article')) {
      expect(hasClass(card, BUDGET_ASSIGNMENTS_CLASS.card)).toBe(true);
    }
  });

  describe('right-to-left', () => {
    it('mirrors the trending-up icon and leaves the reset icon alone', () => {
      const { container } = render(
        <div dir="rtl">
          <BudgetCardList items={[personal]} />
        </div>,
      );

      expect(
        hasClass(
          container.querySelector('.tabler-icon-trending-up'),
          'rtl:scale-x-[-1]',
        ),
      ).toBe(true);
      expect(
        container.querySelector('.tabler-icon-refresh')?.getAttribute('class'),
      ).not.toContain('scale-x');
    });

    it('uses logical classes only', () => {
      const { container } = renderList();

      const classes = Array.from(container.querySelectorAll('[class]'))
        .map((node) => node.getAttribute('class') ?? '')
        .join(' ');
      expect(classes).not.toMatch(
        /(^|\s)(ml|mr|pl|pr|left|right|text-left|text-right)-/,
      );
    });
  });

  describe('narrow screens', () => {
    it('stacks the cards in one column', () => {
      renderList();

      const list = screen.getByRole('list');
      expect(hasClass(list, 'flex')).toBe(true);
      expect(hasClass(list, 'flex-col')).toBe(true);
    });

    it('wraps the month, On pace and reset lines instead of truncating them', () => {
      renderList({ items: [personal] });

      for (const text of [
        'used of $500 this month',
        'On pace for about $504 by Dec 1',
        'Resets Dec 1',
      ]) {
        expect(hasClass(screen.getByText(text), 'wrap-break-word')).toBe(true);
      }
      expect(
        hasClass(screen.getByText('$420').parentElement, 'flex-wrap'),
      ).toBe(true);

      for (const text of [
        'ORG',
        'used of $500 this month',
        'On pace for about $504 by Dec 1',
        'Resets Dec 1',
      ]) {
        expect(screen.getByText(text).className).not.toMatch(
          /truncate|line-clamp|whitespace-nowrap|text-ellipsis/,
        );
      }
    });
  });
});
