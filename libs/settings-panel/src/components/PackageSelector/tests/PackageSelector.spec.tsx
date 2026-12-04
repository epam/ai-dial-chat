/* eslint-disable testing-library/no-node-access, testing-library/no-container --
   the icons are aria-hidden SVGs and the layout checks target classes, neither has an accessible role to query by */
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState, type FC } from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { PACKAGE_SELECTOR_CLASS } from '../../../constants/public-class-names';
import type {
  PackageCardItem,
  PackageSelectorProps,
} from '../../../models/package-selector-props';
import { PackageStatus } from '../../../types/package-status';
import { PackageSelector } from '../PackageSelector';

const personal: PackageCardItem = {
  id: 'ORG/personal',
  title: 'Personal',
  subtitle: 'ORG',
  amountLabel: '$420',
  amountCaption: 'used of $500 this month',
  percentLabel: '84%',
  progress: { fillPercent: 84, valueText: '$420 of $500 used, 84%' },
  status: PackageStatus.RunningLow,
  onPaceLabel: 'On pace for about $504 by Dec 1',
  resetLabel: 'Resets Dec 1',
};
const team: PackageCardItem = {
  id: 'PRJ/team-a',
  title: 'Team A',
  subtitle: 'PRJ',
  amountLabel: '$290',
  amountCaption: 'used of $300 this month',
  percentLabel: '97%',
  progress: { fillPercent: 97, valueText: '$290 of $300 used, 97%' },
  status: PackageStatus.RunningLow,
  resetLabel: 'Resets Dec 1',
  isPerModel: true,
  sliceLines: ['gpt-4o: $61 of $300', 'claude: $290 of $300'],
};
const unlimited: PackageCardItem = {
  id: 'ORG/free',
  title: 'Free',
  subtitle: 'ORG',
  amountLabel: '$12',
  amountCaption: 'spent this month',
};
const empty: PackageCardItem = {
  id: 'PRJ/new',
  title: 'New',
  subtitle: 'PRJ',
  hasNoSpend: true,
  isPerModel: true,
};

const Harness: FC<
  Partial<PackageSelectorProps> & { initial?: string | null }
> = ({
  initial = null,
  items = [personal, team, unlimited],
  onChange,
  ...rest
}) => {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <PackageSelector
      items={items}
      value={value}
      onChange={(id) => {
        onChange?.(id);
        setValue(id);
      }}
      {...rest}
    />
  );
};

const getDescription = (node: Element): string =>
  (node.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');

const hasClass = (node: Element | null | undefined, name: string): boolean =>
  node?.classList.contains(name) ?? false;

describe('PackageSelector', () => {
  beforeAll(() => {
    /* jsdom lacks both; user-event's radio walk needs CSS.escape and the kit tooltip an observer. */
    globalThis.CSS ??= { escape: (value: string) => value } as typeof CSS;
    globalThis.IntersectionObserver ??= class {
      observe = () => undefined;
      unobserve = () => undefined;
      disconnect = () => undefined;
      takeRecords = () => [];
    } as unknown as typeof IntersectionObserver;
  });

  it('is a named radio group with one radio per card, named by the title and described by the details', () => {
    render(<Harness />);

    const group = screen.getByRole('radiogroup', { name: 'Packages' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(3);
    const personalRadio = screen.getByRole('radio', { name: 'Personal' });
    expect(getDescription(personalRadio)).toMatch(
      /ORG.*\$420.*84%.*On pace for about \$504 by Dec 1.*Resets Dec 1/,
    );
  });

  it('checks no card while nothing is picked, and only the picked card otherwise', () => {
    const { rerender } = render(
      <PackageSelector
        items={[personal, team]}
        value={null}
        onChange={vi.fn()}
      />,
    );
    expect(
      screen.getAllByRole('radio').filter((radio) => radio.matches(':checked')),
    ).toHaveLength(0);

    rerender(
      <PackageSelector
        items={[personal, team]}
        value="PRJ/team-a"
        onChange={vi.fn()}
      />,
    );

    expect(
      (screen.getByRole('radio', { name: 'Team A' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(
      (screen.getByRole('radio', { name: 'Personal' }) as HTMLInputElement)
        .checked,
    ).toBe(false);
  });

  it('shows no selection icon on the picked card; only its border differs', () => {
    const { container } = render(<Harness initial="ORG/personal" />);

    expect(container.querySelector('.tabler-icon-check')).toBeNull();
    const card = screen
      .getByRole('radio', { name: 'Personal' })
      .closest('.dial-settings-panel-package-card');
    expect(card?.className).toMatch(/selected/);
  });

  it('draws the focus ring only for keyboard focus, outside the border', () => {
    render(<Harness />);

    const card = screen
      .getByRole('radio', { name: 'Personal' })
      .closest('.dial-settings-panel-package-card');
    expect(hasClass(card, 'has-focus-visible:outline-2')).toBe(true);
    expect(hasClass(card, 'outline-offset-2')).toBe(true);
    expect(card?.className).not.toContain('focus-within');
  });

  it('keeps a border on every card so picking does not shift the layout', () => {
    render(<Harness initial="ORG/personal" />);

    for (const radio of screen.getAllByRole('radio')) {
      const card = radio.closest('.dial-settings-panel-package-card');
      expect(hasClass(card, 'border-2')).toBe(true);
    }
  });

  it('picks a card on click and reports its id', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await userEvent.click(screen.getByRole('radio', { name: 'Team A' }));

    expect(onChange).toHaveBeenCalledExactlyOnceWith('PRJ/team-a');
    expect(
      (screen.getByRole('radio', { name: 'Team A' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it('moves the pick with the arrow keys', async () => {
    const onChange = vi.fn();
    render(<Harness initial="ORG/personal" onChange={onChange} />);

    screen.getByRole('radio', { name: 'Personal' }).focus();
    await userEvent.keyboard('{ArrowDown}');

    expect(onChange).toHaveBeenLastCalledWith('PRJ/team-a');
    expect(
      (screen.getByRole('radio', { name: 'Team A' }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    await userEvent.keyboard('{ArrowUp}');
    expect(
      (screen.getByRole('radio', { name: 'Personal' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it('does not unselect the picked card when it is activated again', async () => {
    const onChange = vi.fn();
    render(<Harness initial="ORG/personal" onChange={onChange} />);

    await userEvent.click(screen.getByRole('radio', { name: 'Personal' }));
    screen.getByRole('radio', { name: 'Personal' }).focus();
    await userEvent.keyboard(' ');

    expect(onChange).not.toHaveBeenCalled();
    expect(
      (screen.getByRole('radio', { name: 'Personal' }) as HTMLInputElement)
        .checked,
    ).toBe(true);
  });

  it('draws the bar of a limited card with its accessible value', () => {
    render(<Harness />);

    const bar = screen.getByRole('meter', { name: 'Personal' });
    expect(bar.getAttribute('aria-valuenow')).toBe('84');
    expect(bar.getAttribute('aria-valuetext')).toBe('$420 of $500 used, 84%');
  });

  it('draws no bar, percent or On pace line for an unlimited card', () => {
    render(<Harness items={[unlimited]} />);

    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.getByText('$12')).toBeTruthy();
    expect(screen.getByText('spent this month')).toBeTruthy();
    expect(screen.queryByText(/On pace/)).toBeNull();
    expect(screen.queryByText(/%/)).toBeNull();
  });

  it('shows "No spend yet" with no figures, bar or info button for a card with no spend', () => {
    render(<Harness items={[empty]} />);

    expect(screen.getByText('No spend yet')).toBeTruthy();
    expect(screen.queryByRole('meter')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('adds "Per model" to the reset line of a per-model card', () => {
    render(<Harness />);

    expect(screen.getByText('Resets Dec 1 · Per model')).toBeTruthy();
    expect(screen.getByText('Resets Dec 1')).toBeTruthy();
  });

  it('shows the slice lines in the tooltip when the info button gets focus', async () => {
    render(<Harness />);

    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    const info = screen.getByRole('button', { name: 'Limits per model' });
    info.focus();

    expect(await screen.findByText('gpt-4o: $61 of $300')).toBeTruthy();
    expect(screen.getByText('claude: $290 of $300')).toBeTruthy();
  });

  it('places the info button beside the title, outside the label, and only with slice lines', () => {
    render(
      <Harness
        items={[
          { ...personal, id: 'a', title: 'With slices', sliceLines: ['x: 1'] },
          { ...personal, id: 'b', title: 'Without slices', sliceLines: [] },
        ]}
      />,
    );

    const info = screen.getByRole('button', { name: 'Limits per model' });
    const titleRow = info.parentElement as HTMLElement;
    expect(titleRow.contains(screen.getByText('With slices'))).toBe(true);
    expect(info.closest('label')).toBeNull();
    expect(hasClass(info, 'shrink-0')).toBe(true);
    expect(
      hasClass(screen.getByText('With slices').parentElement, 'min-w-0'),
    ).toBe(true);
    expect(
      screen.getAllByRole('button', { name: 'Limits per model' }),
    ).toHaveLength(1);
  });

  it('offers an info button only on a card with slice lines', () => {
    render(<Harness />);

    expect(
      screen.getAllByRole('button', { name: 'Limits per model' }),
    ).toHaveLength(1);
  });

  it('takes its texts from labels', () => {
    render(
      <Harness
        items={[team, empty]}
        labels={{
          listLabel: 'Pakete',
          perModelInfo: 'Limits je Modell',
          perModel: 'Je Modell',
          noSpend: 'Noch keine Ausgaben',
        }}
      />,
    );

    expect(screen.getByRole('radiogroup', { name: 'Pakete' })).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Limits je Modell' }),
    ).toBeTruthy();
    expect(screen.getByText('Resets Dec 1 · Je Modell')).toBeTruthy();
    expect(screen.getByText('Noch keine Ausgaben')).toBeTruthy();
  });

  it('applies colors and the icon tint as CSS custom properties', () => {
    const { container } = render(
      <Harness
        items={[
          { ...personal, iconTint: { background: '#111', foreground: '#eee' } },
        ]}
        styles={{
          colors: {
            selectedGradientStart: '#123456',
            cardShadow: '#00000020',
            progressError: '#ff0000',
            iconBackground: '#abcdef',
            iconForeground: '#fedcba',
          },
        }}
      />,
    );

    const group = screen.getByRole('radiogroup');
    expect(group.style.getPropertyValue('--sp-package-gradient-start')).toBe(
      '#123456',
    );
    expect(group.style.getPropertyValue('--sp-package-shadow')).toBe(
      '#00000020',
    );
    expect(group.style.getPropertyValue('--sp-package-progress-error')).toBe(
      '#ff0000',
    );
    expect(group.style.getPropertyValue('--sp-package-icon-bg')).toBe(
      '#abcdef',
    );
    expect(group.style.getPropertyValue('--sp-package-icon-fg')).toBe(
      '#fedcba',
    );
    expect(
      (
        container.querySelector(
          '[aria-hidden][style*="--sp-package-icon-bg"]',
        ) as HTMLElement
      ).style.getPropertyValue('--sp-package-icon-fg'),
    ).toBe('#eee');
  });

  describe('public class names', () => {
    it('puts the list class on the radio group and the card classes on the cards', () => {
      render(<Harness initial="PRJ/team-a" />);

      expect(
        hasClass(screen.getByRole('radiogroup'), PACKAGE_SELECTOR_CLASS.list),
      ).toBe(true);
      const personalCard = screen
        .getByRole('radio', { name: 'Personal' })
        .closest('label')?.parentElement;
      const teamCard = screen
        .getByRole('radio', { name: 'Team A' })
        .closest('label')?.parentElement;
      expect(hasClass(personalCard, PACKAGE_SELECTOR_CLASS.card)).toBe(true);
      expect(hasClass(personalCard, PACKAGE_SELECTOR_CLASS.cardSelected)).toBe(
        false,
      );
      expect(hasClass(teamCard, PACKAGE_SELECTOR_CLASS.card)).toBe(true);
      expect(hasClass(teamCard, PACKAGE_SELECTOR_CLASS.cardSelected)).toBe(
        true,
      );
    });

    it('marks no card selected while nothing is picked', () => {
      const { container } = render(<Harness initial={null} />);

      expect(
        container.getElementsByClassName(PACKAGE_SELECTOR_CLASS.cardSelected),
      ).toHaveLength(0);
    });
  });

  describe('right-to-left', () => {
    it('mirrors the trending-up icon and leaves the reset icon alone', () => {
      const { container } = render(
        <div dir="rtl">
          <Harness items={[personal]} />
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
      const { container } = render(<Harness initial="PRJ/team-a" />);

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
      render(<Harness />);

      const group = screen.getByRole('radiogroup');
      expect(hasClass(group, 'flex')).toBe(true);
      expect(hasClass(group, 'flex-col')).toBe(true);
    });

    it('wraps the month, On pace and reset lines instead of truncating them', () => {
      render(<Harness items={[personal]} />);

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

      const detailLines = [
        'ORG',
        'used of $500 this month',
        'On pace for about $504 by Dec 1',
        'Resets Dec 1',
      ];
      for (const text of detailLines) {
        const node = screen.getByText(text);
        expect(node.className).not.toMatch(
          /truncate|line-clamp|whitespace-nowrap|text-ellipsis/,
        );
      }
    });
  });
});
