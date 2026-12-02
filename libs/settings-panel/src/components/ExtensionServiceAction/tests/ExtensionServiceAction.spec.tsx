import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ExtensionServiceActionKind } from '../../../types/extension-service-action';
import { ExtensionServiceAction } from '../ExtensionServiceAction';

const labels = {
  logIn: 'Sign in',
  loggingIn: 'Signing in',
  logOut: 'Sign out',
};

describe('ExtensionServiceAction', () => {
  it('calls onLogOut once when the Log out button is activated', async () => {
    const onLogOut = vi.fn();
    render(
      <ExtensionServiceAction
        kind={ExtensionServiceActionKind.LogOut}
        labels={labels}
        onLogOut={onLogOut}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));

    expect(onLogOut).toHaveBeenCalledOnce();
  });

  it('calls onLogIn when the Log in button is activated', async () => {
    const onLogIn = vi.fn();
    render(
      <ExtensionServiceAction
        kind={ExtensionServiceActionKind.LogIn}
        labels={labels}
        onLogIn={onLogIn}
      />,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(onLogIn).toHaveBeenCalledOnce();
  });

  it('disables and relabels the Log in button while a login is in flight', async () => {
    const onLogIn = vi.fn();
    render(
      <ExtensionServiceAction
        kind={ExtensionServiceActionKind.LogIn}
        labels={labels}
        isLoggingIn
        onLogIn={onLogIn}
      />,
    );

    const button = screen.getByRole('button', { name: 'Signing in' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(button);
    expect(onLogIn).not.toHaveBeenCalled();
  });

  it('renders nothing for None', () => {
    render(<ExtensionServiceAction kind={ExtensionServiceActionKind.None} />);

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('falls back to the English labels', () => {
    const { rerender } = render(
      <ExtensionServiceAction kind={ExtensionServiceActionKind.LogIn} />,
    );
    expect(screen.getByRole('button', { name: 'Log in' })).toBeTruthy();

    rerender(
      <ExtensionServiceAction
        kind={ExtensionServiceActionKind.LogIn}
        isLoggingIn
      />,
    );
    expect(screen.getByRole('button', { name: 'Logging in…' })).toBeTruthy();

    rerender(
      <ExtensionServiceAction kind={ExtensionServiceActionKind.LogOut} />,
    );
    expect(screen.getByRole('button', { name: 'Log out' })).toBeTruthy();
  });
});
