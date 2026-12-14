import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { UserMenu } from '../UserMenu';

const renderMenu = (onSelect: () => void) =>
  render(
    <StrictMode>
      <UserMenu
        profile={{
          email: 'user@example.com',
          displayName: 'User',
          shortName: 'U',
        }}
        labels={{
          trigger: 'User menu',
          avatarAlt: 'User avatar',
          logOut: 'Log out',
        }}
        actions={[{ id: 'reset-tour', label: 'Reset tour progress', onSelect }]}
        onLogout={vi.fn()}
      />
    </StrictMode>,
  );

const expectFocused = (element: HTMLElement) =>
  // eslint-disable-next-line testing-library/no-node-access
  expect(document.activeElement).toBe(element);

/* Keep the real Dropdown so these tests cover the floating menu's dismissal
   and keyboard behavior, not just the action callback wired into its items. */
describe('UserMenu actions — real dropdown', () => {
  beforeAll(() => {
    /* jsdom has no viewport observation; tooltip intersection tracking is
       unrelated to the real Dropdown behavior exercised here. */
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
  });

  afterAll(() => vi.unstubAllGlobals());

  it('closes the menu before running a clicked action', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn(() => screen.queryByRole('menu') === null);
    renderMenu(onSelect);

    const trigger = screen.getByRole('button', { name: 'User menu' });
    await user.click(trigger);
    await user.click(
      await screen.findByRole('menuitem', { name: 'Reset tour progress' }),
    );

    expect(onSelect).toHaveBeenCalledOnce();
    expect(onSelect).toHaveReturnedWith(true);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    await waitFor(() => expectFocused(trigger));

    await user.click(trigger);
    await user.click(
      await screen.findByRole('menuitem', { name: 'Reset tour progress' }),
    );
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(onSelect).toHaveLastReturnedWith(true);
  });

  it('closes the menu and runs an action selected with Enter', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn(() => screen.queryByRole('menu') === null);
    renderMenu(onSelect);

    const trigger = screen.getByRole('button', { name: 'User menu' });
    await user.click(trigger);
    const action = await screen.findByRole('menuitem', {
      name: 'Reset tour progress',
    });
    action.focus();
    await user.keyboard('{Enter}');

    expect(onSelect).toHaveBeenCalledOnce();
    expect(onSelect).toHaveReturnedWith(true);
    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => expectFocused(trigger));
  });

  it('dismisses with Escape without running an action', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderMenu(onSelect);

    const trigger = screen.getByRole('button', { name: 'User menu' });
    await user.click(trigger);
    expect(await screen.findByRole('menu')).toBeTruthy();
    await user.keyboard('{Escape}');

    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).toBeNull();
    await waitFor(() => expectFocused(trigger));
  });
});
