import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { NavigationMenuGroup } from '../../../models/navigation-menu';
import type { NavigationUserProfile } from '../../../models/user-profile';
import { UserMenu } from '../UserMenu';

interface MockDropdownItem {
  key: string;
  type?: string;
  label?: ReactNode;
  mark?: string;
  checked?: boolean;
  onClick?: () => void;
  children?: MockDropdownItem[];
}

/* The real Dropdown renders its items in a floating overlay on open; the mock
   renders them inline so assertions stay about content, not positioning. The
   submenu rows mirror the role and aria-checked the kit derives from
   `mark` + `checked`, so the test asserts the marking is delegated to it. */
/* The trigger is the real kit `Button`, so its role, name and tooltip wiring are what a user gets. */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const { Avatar, Button } =
    await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return {
    Avatar,
    Button,
    DIAL_KIT_ICON_STROKE: 1.5,
    DIAL_ICON_SIZE: { SM: 16 },
    DropdownItemType: { PlainText: 'plainText', Divider: 'divider' },
    MenuItemMark: { Check: 'check', Highlight: 'highlight' },
    EllipsisTooltip: ({ text }: { text: ReactNode }) => <span>{text}</span>,
    Dropdown: ({
      children,
      items,
    }: {
      children: ReactNode;
      items: MockDropdownItem[];
    }) => (
      <>
        {children}
        <ul>
          {items.map(({ children: subItems, ...item }) =>
            item.type === 'divider' ? (
              <li key={item.key} role="separator" />
            ) : (
              <li key={item.key}>
                <button type="button" onClick={item.onClick}>
                  {item.label}
                </button>
                {subItems && (
                  <ul>
                    {subItems.map((child) => (
                      <li key={child.key}>
                        <button
                          type="button"
                          role={
                            child.mark === 'check'
                              ? 'menuitemradio'
                              : 'menuitem'
                          }
                          aria-checked={
                            child.mark === 'check' ? !!child.checked : undefined
                          }
                          onClick={child.onClick}
                        >
                          {child.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ),
          )}
        </ul>
      </>
    ),
  };
});

const labels = {
  trigger: 'Signed in as john.doe@example.com',
  avatarAlt: 'User avatar',
  logOut: 'Log out',
};

const profile: NavigationUserProfile = {
  email: 'john.doe@example.com',
  displayName: 'John Doe',
  shortName: 'JD',
};

describe('UserMenu', () => {
  it('labels the avatar trigger', () => {
    render(<UserMenu profile={profile} labels={labels} onLogout={vi.fn()} />);
    expect(screen.getByRole('button', { name: labels.trigger })).toBeTruthy();
  });

  it('renders the avatar image when an image URL is supplied', () => {
    render(
      <UserMenu
        profile={{ ...profile, imageUrl: 'https://example.com/a.png' }}
        labels={labels}
        onLogout={vi.fn()}
      />,
    );
    const avatar = screen.getByRole('img', { name: labels.avatarAlt });
    expect(avatar.getAttribute('src')).toBe('https://example.com/a.png');
  });

  it('falls back to initials when no image URL is supplied', () => {
    render(<UserMenu profile={profile} labels={labels} onLogout={vi.fn()} />);
    expect(screen.queryByRole('img', { name: labels.avatarAlt })).toBeNull();
    expect(screen.getAllByText('JD').length).toBeGreaterThan(0);
  });

  it('reports a broken avatar image through onImageError', () => {
    const onImageError = vi.fn();
    render(
      <UserMenu
        profile={{
          ...profile,
          imageUrl: 'https://example.com/broken.png',
          onImageError,
        }}
        labels={labels}
        onLogout={vi.fn()}
      />,
    );
    fireEvent.error(screen.getByRole('img', { name: labels.avatarAlt }));
    expect(onImageError).toHaveBeenCalledOnce();
  });

  it('renders each settings group with its options', () => {
    const groups: NavigationMenuGroup[] = [
      {
        id: 'language',
        label: 'Language',
        options: [
          { id: 'en', label: 'English', isActive: true, onSelect: vi.fn() },
          { id: 'de', label: 'Deutsch', isActive: false, onSelect: vi.fn() },
        ],
      },
    ];
    render(
      <UserMenu
        profile={profile}
        labels={labels}
        groups={groups}
        onLogout={vi.fn()}
      />,
    );
    expect(screen.getByText('Language')).toBeTruthy();
    expect(screen.getByText('English')).toBeTruthy();
    expect(screen.getByText('Deutsch')).toBeTruthy();
  });

  it('marks the applied option as the checked single choice of the menu', () => {
    const groups: NavigationMenuGroup[] = [
      {
        id: 'language',
        label: 'Language',
        options: [
          { id: 'en', label: 'English', isActive: true, onSelect: vi.fn() },
          { id: 'de', label: 'Deutsch', isActive: false, onSelect: vi.fn() },
        ],
      },
    ];
    render(
      <UserMenu
        profile={profile}
        labels={labels}
        groups={groups}
        onLogout={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('menuitemradio', { name: 'English', checked: true }),
    ).toBeTruthy();
    expect(
      screen.getByRole('menuitemradio', { name: 'Deutsch', checked: false }),
    ).toBeTruthy();
  });

  it('applies an option through its onSelect callback', () => {
    const onSelect = vi.fn();
    render(
      <UserMenu
        profile={profile}
        labels={labels}
        groups={[
          {
            id: 'language',
            label: 'Language',
            options: [
              { id: 'de', label: 'Deutsch', isActive: false, onSelect },
            ],
          },
        ]}
        onLogout={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByText('Deutsch'));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('skips groups that have no options', () => {
    render(
      <UserMenu
        profile={profile}
        labels={labels}
        groups={[{ id: 'language', label: 'Language', options: [] }]}
        onLogout={vi.fn()}
      />,
    );
    expect(screen.queryByText('Language')).toBeNull();
  });

  it('calls onLogout when the log-out entry is clicked', () => {
    const onLogout = vi.fn();
    render(<UserMenu profile={profile} labels={labels} onLogout={onLogout} />);
    fireEvent.click(screen.getByText(labels.logOut));
    expect(onLogout).toHaveBeenCalledOnce();
  });

  it('renders a settings entry when onSettings is provided', () => {
    render(
      <UserMenu
        profile={profile}
        labels={{ ...labels, settings: 'Settings' }}
        onLogout={vi.fn()}
        onSettings={vi.fn()}
      />,
    );
    expect(screen.getByText('Settings')).toBeTruthy();
  });

  it('does not render a settings entry when onSettings is omitted', () => {
    render(<UserMenu profile={profile} labels={labels} onLogout={vi.fn()} />);
    expect(screen.queryByText('Settings')).toBeNull();
  });

  it('calls onSettings when the settings entry is clicked', () => {
    const onSettings = vi.fn();
    render(
      <UserMenu
        profile={profile}
        labels={{ ...labels, settings: 'Settings' }}
        onLogout={vi.fn()}
        onSettings={onSettings}
      />,
    );
    fireEvent.click(screen.getByText('Settings'));
    expect(onSettings).toHaveBeenCalledOnce();
  });

  it('renders each action and runs its onSelect when clicked', () => {
    const onSelect = vi.fn();
    render(
      <UserMenu
        profile={profile}
        labels={labels}
        onLogout={vi.fn()}
        actions={[{ id: 'reset-tour', label: 'Reset tour progress', onSelect }]}
      />,
    );
    fireEvent.click(screen.getByText('Reset tour progress'));
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('lists actions above the settings and log-out entries', () => {
    render(
      <UserMenu
        profile={profile}
        labels={{ ...labels, settings: 'Settings' }}
        onLogout={vi.fn()}
        onSettings={vi.fn()}
        actions={[
          { id: 'reset-tour', label: 'Reset tour progress', onSelect: vi.fn() },
        ]}
      />,
    );
    const order = screen
      .getAllByRole('button')
      .map((button) => button.textContent);
    expect(order.indexOf('Reset tour progress')).toBeLessThan(
      order.indexOf('Settings'),
    );
    expect(order.indexOf('Settings')).toBeLessThan(order.indexOf('Log out'));
  });

  describe('identity row', () => {
    const languageGroup: NavigationMenuGroup = {
      id: 'language',
      label: 'Language',
      options: [
        { id: 'en', label: 'English', isActive: true, onSelect: vi.fn() },
      ],
    };

    it('shows the display name and a divider by default', () => {
      render(<UserMenu profile={profile} labels={labels} onLogout={vi.fn()} />);
      expect(screen.getByText(profile.displayName)).toBeTruthy();
      expect(screen.getByRole('separator')).toBeTruthy();
    });

    it('omits the display name when isIdentityHidden is set and keeps the trigger name', () => {
      render(
        <UserMenu
          profile={profile}
          labels={labels}
          onLogout={vi.fn()}
          isIdentityHidden
        />,
      );
      expect(screen.queryByText(profile.displayName)).toBeNull();
      expect(screen.getByRole('button', { name: labels.trigger })).toBeTruthy();
    });

    it('drops the divider when nothing precedes it', () => {
      render(
        <UserMenu
          profile={profile}
          labels={{ ...labels, settings: 'Settings' }}
          onLogout={vi.fn()}
          onSettings={vi.fn()}
          isIdentityHidden
        />,
      );
      expect(screen.queryByRole('separator')).toBeNull();
      expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
      expect(screen.getByRole('button', { name: labels.logOut })).toBeTruthy();
    });

    it('keeps the divider after a preference group', () => {
      render(
        <UserMenu
          profile={profile}
          labels={labels}
          groups={[languageGroup]}
          onLogout={vi.fn()}
          isIdentityHidden
        />,
      );
      const separator = screen.getByRole('separator');
      const group = screen.getByRole('button', { name: 'Language' });
      expect(
        group.compareDocumentPosition(separator) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });
});
