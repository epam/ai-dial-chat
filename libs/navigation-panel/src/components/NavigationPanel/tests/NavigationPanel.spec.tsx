import { render, screen } from '@testing-library/react';
import type { AriaAttributes, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { NAVIGATION_PANEL_CLASS } from '../../../constants/public-class-names';
import type { NavigationPanelItem } from '../../../models/navigation-item';
import { NavigationPanel } from '../NavigationPanel';

vi.mock('@epam/ai-dial-ui-kit', () => ({
  DIAL_KIT_ICON_STROKE: 1.5,
  DIAL_ICON_SIZE: { LG: 24 },
  IconButton: ({
    'aria-label': ariaLabel,
    'aria-current': ariaCurrent,
    icon,
    className,
  }: {
    'aria-label': string;
    'aria-current'?: AriaAttributes['aria-current'];
    icon: ReactNode;
    className?: string;
  }) => (
    /*
     * The real kit button merges `className` onto the rendered element; the
     * stub has to do the same, or a class assertion on it proves nothing.
     */
    <button
      type="button"
      aria-label={ariaLabel}
      aria-current={ariaCurrent}
      className={className}
    >
      {icon}
    </button>
  ),
}));

const HomeIcon = () => <svg />;
const CatalogIcon = () => <svg />;

const items: NavigationPanelItem[] = [
  { id: '/', label: 'Home', icon: HomeIcon, href: '/', isActive: true },
  {
    id: '/catalog',
    label: 'Catalog',
    icon: CatalogIcon,
    href: '/catalog',
  },
];

const labels = { ariaLabel: 'Primary' };

describe('NavigationPanel', () => {
  it('renders the nav landmark with the given accessible name', () => {
    render(<NavigationPanel items={items} labels={labels} />);
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeTruthy();
  });

  it('sets the icon gradient ends from styles.colors on the rail', () => {
    render(
      <NavigationPanel
        items={items}
        labels={labels}
        styles={{
          colors: { itemGradientStart: '#111111', itemGradientEnd: '#222222' },
        }}
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Primary' });

    expect(nav.style.getPropertyValue('--np-gradient-start')).toBe('#111111');
    expect(nav.style.getPropertyValue('--np-gradient-end')).toBe('#222222');
  });

  it('renders one labelled button per item', () => {
    render(<NavigationPanel items={items} labels={labels} />);
    expect(screen.getByRole('button', { name: 'Home' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Catalog' })).toBeTruthy();
  });

  it('marks only the active item with aria-current="page"', () => {
    render(<NavigationPanel items={items} labels={labels} />);
    expect(
      screen.getByRole('button', { name: 'Home' }).getAttribute('aria-current'),
    ).toBe('page');
    expect(
      screen
        .getByRole('button', { name: 'Catalog' })
        .hasAttribute('aria-current'),
    ).toBe(false);
  });

  it('wraps items in plain anchors carrying their href by default', () => {
    render(<NavigationPanel items={items} labels={labels} />);
    const hrefs = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/', '/catalog']);
  });

  it('delegates link rendering to renderLink when provided', () => {
    render(
      <NavigationPanel
        items={items}
        labels={labels}
        renderLink={(item, children) => (
          <a href={`/app${item.href ?? ''}`} className="contents">
            {children}
          </a>
        )}
      />,
    );
    const hrefs = screen
      .getAllByRole('link')
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/app/', '/app/catalog']);
  });

  it('renders the logo link when a logo is supplied', () => {
    render(
      <NavigationPanel
        items={items}
        labels={labels}
        logo={{ iconUrl: '/icon.svg', ariaLabel: 'Brand' }}
      />,
    );
    const logo = screen.getByRole('link', { name: 'Brand' });
    expect(logo.getAttribute('href')).toBe('/');
  });

  it('omits the logo link when no logo is supplied', () => {
    render(<NavigationPanel items={items} labels={labels} />);
    expect(screen.queryByRole('link', { name: 'Brand' })).toBeNull();
  });

  it('scrolls the destination list while the footer stays outside it', () => {
    render(
      <NavigationPanel
        items={items}
        labels={labels}
        footer={<div data-testid="footer" />}
      />,
    );
    /* The list is a layout wrapper with no role or label to query by. */
    const list = screen
      .getByRole('button', { name: 'Home' })
      // eslint-disable-next-line testing-library/no-node-access
      .closest('.overflow-y-auto');

    expect(list).not.toBeNull();
    expect(list?.className).toContain('min-h-0');
    expect(list?.contains(screen.getByTestId('footer'))).toBe(false);
  });

  it('merges styles.itemsClassName onto the destination list', () => {
    render(
      <NavigationPanel
        items={items}
        labels={labels}
        styles={{ itemsClassName: 'px-[7px]' }}
      />,
    );
    const list = screen
      .getByRole('button', { name: 'Home' })
      // eslint-disable-next-line testing-library/no-node-access
      .closest('.overflow-y-auto');

    /*
     * `p-2` stays; `px-[7px]` is emitted after it in Tailwind's output, so
     * it wins on the horizontal axis only.
     */
    expect(list?.classList).toContain('p-2');
    expect(list?.classList).toContain('px-[7px]');
  });

  it('renders the footer slot', () => {
    render(
      <NavigationPanel
        items={items}
        labels={labels}
        footer={<span>footer slot</span>}
      />,
    );
    expect(screen.getByText('footer slot')).toBeTruthy();
  });
});

describe('NavigationPanel — public class names', () => {
  it('stamps the rail and every item', () => {
    render(<NavigationPanel items={items} labels={labels} />);

    expect(
      screen.getByRole('navigation', { name: 'Primary' }).classList,
    ).toContain(NAVIGATION_PANEL_CLASS.rail);

    for (const name of ['Home', 'Catalog']) {
      expect(screen.getByRole('button', { name }).classList).toContain(
        NAVIGATION_PANEL_CLASS.item,
      );
    }
  });
});
