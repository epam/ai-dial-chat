import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { pickAvatarColor } from '../../../utils/avatar-color';
import { BudgetOptionIcon, BudgetOptionLabel } from '../BudgetOptionLabel';

/*
 * The root and the icons are decorative and aria-hidden, so every assertion on
 * them is CSS-level (style, markup) and reaches them from the text node.
 */
/* eslint-disable testing-library/no-container, testing-library/no-node-access -- see above */
describe('BudgetOptionLabel', () => {
  it('renders the title and the cost object as text', () => {
    render(<BudgetOptionLabel title="Team A" costObject="PRJ" />);

    expect(screen.getByText('Team A')).toBeTruthy();
    expect(screen.getByText('PRJ')).toBeTruthy();
  });

  it('renders only the raw id for a budget that is not held', () => {
    render(<BudgetOptionLabel title="PRJ/old" />);

    expect(screen.getByText('PRJ/old')).toBeTruthy();
    expect(screen.queryByText('PRJ')).toBeNull();
  });

  it('wraps the title in the host prefix and suffix', () => {
    const { container } = render(
      <BudgetOptionLabel
        title="Team A"
        costObject="PRJ"
        prefix="Default ("
        suffix=")"
      />,
    );

    expect(container.textContent).toBe('Default (Team A PRJ)');
  });

  it('is bounded by its container so a long id is cut instead of overflowing', () => {
    const { container } = render(
      <BudgetOptionLabel title={'a'.repeat(120)} costObject="ORG" />,
    );

    expect(container.firstElementChild?.className).toContain('max-w-full');
    expect(container.firstElementChild?.className).toContain('min-w-0');
  });

  it('leads with no icon by default', () => {
    const { container } = render(<BudgetOptionLabel title="Team A" />);

    expect(container.querySelector('svg')).toBeNull();
  });

  it.each([BudgetOptionIcon.Neutral, BudgetOptionIcon.Tinted])(
    'hides the %s icon from assistive technology',
    (icon) => {
      const { container } = render(
        <BudgetOptionLabel
          title="Team A"
          icon={icon}
          iconTint={pickAvatarColor('PRJ/team-a')}
        />,
      );

      const svg = container.querySelector('svg');
      expect(svg?.getAttribute('aria-hidden')).toBe('true');
    },
  );

  it('applies the tile colors and the color overrides as CSS custom properties', () => {
    const { container } = render(
      <BudgetOptionLabel
        title="Team A"
        icon={BudgetOptionIcon.Tinted}
        iconTint={{ background: '#aabbcc', foreground: '#112233' }}
        colors={{ title: '#010203', costObject: '#040506' }}
      />,
    );

    const root = container.firstElementChild as HTMLElement;
    expect(root.style.getPropertyValue('--bol-icon-bg')).toBe('#aabbcc');
    expect(root.style.getPropertyValue('--bol-icon-fg')).toBe('#112233');
    expect(root.style.getPropertyValue('--bol-title')).toBe('#010203');
    expect(root.style.getPropertyValue('--bol-cost-object')).toBe('#040506');
  });

  it('uses no physical direction utilities and does not mirror the icon in RTL', () => {
    const { container } = render(
      <div dir="rtl">
        <BudgetOptionLabel
          title="Team A"
          costObject="PRJ"
          icon={BudgetOptionIcon.Neutral}
        />
      </div>,
    );

    const markup = container.innerHTML;
    expect(markup).not.toMatch(/\b(ml|mr|pl|pr|text-left|text-right)-/);
    expect(markup).not.toContain('scale-x-[-1]');
    expect(container.textContent).toBe('Team A PRJ');
  });
});
