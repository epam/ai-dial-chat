import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { NavigationPanelItem } from '../../../models/navigation-item';
import type { NavigationSheetLabels } from '../../../models/navigation-sheet-props';
import type { NavigationUserProfile } from '../../../models/user-profile';
import { NavigationSheet } from '../NavigationSheet';

/*
 * The sheet rows are the real kit `MenuItem`, so their role, name and
 * `aria-current` are what a user gets; the rest stays stubbed.
 */
vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const { Avatar, BottomSheet, MenuItem, MenuItemMark, NotificationVariant } =
    await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return {
    Avatar,
    BottomSheet,
    MenuItem,
    MenuItemMark,
    NotificationVariant,
    DIAL_KIT_ICON_STROKE: 1.5,
    BASE_ICON_SIZE: 20,
    DIAL_ICON_SIZE: { SM: 16, MD: 20, LG: 24 },
    ElementSize: { Standard: 'standard' },
    EllipsisTooltip: ({ text }: { text: string }) => <span>{text}</span>,
    GhostIconButton: ({
      'aria-label': ariaLabel,
      onClick,
    }: {
      'aria-label': string;
      onClick?: () => void;
    }) => <button type="button" aria-label={ariaLabel} onClick={onClick} />,
    CloseButton: ({
      ariaLabel,
      onClose,
    }: {
      ariaLabel: string;
      onClose: () => void;
    }) => <button type="button" aria-label={ariaLabel} onClick={onClose} />,
  };
});

const HomeIcon = () => <svg />;
const CatalogIcon = () => <svg />;

const items: NavigationPanelItem[] = [
  { id: '/', label: 'Home', icon: HomeIcon },
  { id: '/catalog', label: 'Catalog', icon: CatalogIcon },
];

const labels: NavigationSheetLabels = {
  title: 'Menu',
  close: 'Close',
  back: 'Back',
  profile: 'Profile',
  logOut: 'Log out',
};

const profile: NavigationUserProfile = {
  email: 'john.doe@example.com',
  displayName: 'John Doe',
  shortName: 'JD',
};

const renderSheet = (overrides: Record<string, unknown> = {}) =>
  render(
    <NavigationSheet
      isOpen
      onClose={vi.fn()}
      items={items}
      onSelectItem={vi.fn()}
      labels={labels}
      profile={profile}
      onLogout={vi.fn()}
      {...overrides}
    />,
  );

describe('NavigationSheet', () => {
  it('renders nothing while closed', () => {
    const { container } = renderSheet({ isOpen: false });
    expect(container.innerHTML).toBe('');
  });

  it('lists every destination on the root page', () => {
    renderSheet();
    expect(screen.getByRole('button', { name: 'Home' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Catalog' })).toBeTruthy();
  });

  it('marks the open destination as the current page', () => {
    renderSheet({
      items: [
        { id: '/', label: 'Home', icon: HomeIcon },
        {
          id: '/catalog',
          label: 'Catalog',
          icon: CatalogIcon,
          isActive: true,
        },
      ],
    });

    const activeRow = screen.getByRole('button', { name: 'Catalog' });
    const inactiveRow = screen.getByRole('button', { name: 'Home' });

    expect(activeRow.getAttribute('aria-current')).toBe('true');
    expect(inactiveRow.hasAttribute('aria-current')).toBe(false);
  });

  it('closes the sheet and reports the picked destination', async () => {
    const onClose = vi.fn();
    const onSelectItem = vi.fn();
    const user = userEvent.setup();
    renderSheet({ onClose, onSelectItem });

    await user.click(screen.getByRole('button', { name: 'Catalog' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSelectItem).toHaveBeenCalledWith(items[1]);
  });

  it('omits the profile row when no profile is supplied', () => {
    renderSheet({ profile: undefined });
    expect(screen.queryByRole('button', { name: 'Profile' })).toBeNull();
  });

  it('opens the profile page showing the display name and log-out row', async () => {
    const user = userEvent.setup();
    renderSheet();

    await user.click(screen.getByRole('button', { name: 'Profile' }));
    expect(screen.getByText('John Doe')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
  });

  it('closes the sheet and requests log-out from the profile page', async () => {
    const onClose = vi.fn();
    const onLogout = vi.fn();
    const user = userEvent.setup();
    renderSheet({ onClose, onLogout });

    await user.click(screen.getByRole('button', { name: 'Profile' }));
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onLogout).toHaveBeenCalledOnce();
  });

  it('omits the settings row when onSettings is not supplied', async () => {
    const user = userEvent.setup();
    renderSheet({ labels: { ...labels, settings: 'Settings' } });

    await user.click(screen.getByRole('button', { name: 'Profile' }));
    expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull();
  });

  it('closes the sheet and requests settings from the profile page', async () => {
    const onClose = vi.fn();
    const onSettings = vi.fn();
    const user = userEvent.setup();
    renderSheet({
      onClose,
      onSettings,
      labels: { ...labels, settings: 'Settings' },
    });

    await user.click(screen.getByRole('button', { name: 'Profile' }));
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSettings).toHaveBeenCalledOnce();
  });

  it('closes the sheet and runs an action from the profile page', async () => {
    const onClose = vi.fn();
    const onSelect = vi.fn();
    const user = userEvent.setup();
    renderSheet({
      onClose,
      actions: [{ id: 'reset-tour', label: 'Reset tour progress', onSelect }],
    });

    await user.click(screen.getByRole('button', { name: 'Profile' }));
    await user.click(
      screen.getByRole('button', { name: 'Reset tour progress' }),
    );
    expect(onClose).toHaveBeenCalledOnce();
    expect(onSelect).toHaveBeenCalledOnce();
    expect(onClose.mock.invocationCallOrder[0]).toBeLessThan(
      onSelect.mock.invocationCallOrder[0],
    );
  });

  it('omits action rows when no actions are supplied', async () => {
    const user = userEvent.setup();
    renderSheet();

    await user.click(screen.getByRole('button', { name: 'Profile' }));
    expect(
      screen.queryByRole('button', { name: 'Reset tour progress' }),
    ).toBeNull();
  });

  it('drills into a settings group and applies the chosen option', async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    renderSheet({
      groups: [
        {
          id: 'keyboard-shortcuts',
          label: 'Keyboard shortcuts',
          options: [
            { id: 'enter', label: 'Enter', isActive: true, onSelect: vi.fn() },
            {
              id: 'meta-enter',
              label: 'Cmd + Enter',
              isActive: false,
              onSelect,
            },
          ],
        },
      ],
    });

    await user.click(screen.getByRole('button', { name: 'Profile' }));
    await user.click(
      screen.getByRole('button', { name: 'Keyboard shortcuts' }),
    );
    await user.click(screen.getByRole('button', { name: 'Cmd + Enter' }));

    expect(onSelect).toHaveBeenCalledOnce();
    /* Applying an option pops back to the profile page. */
    expect(
      screen.getByRole('button', { name: 'Keyboard shortcuts' }),
    ).toBeTruthy();
  });

  it('hides the settings section when every group is empty', async () => {
    const user = userEvent.setup();
    renderSheet({
      groups: [
        { id: 'keyboard-shortcuts', label: 'Keyboard shortcuts', options: [] },
      ],
    });

    await user.click(screen.getByRole('button', { name: 'Profile' }));
    expect(
      screen.queryByRole('button', { name: 'Keyboard shortcuts' }),
    ).toBeNull();
  });

  it('renders the footer slot on the root page', () => {
    renderSheet({ footer: <span>footer slot</span> });
    expect(screen.getByText('footer slot')).toBeTruthy();
  });
});
