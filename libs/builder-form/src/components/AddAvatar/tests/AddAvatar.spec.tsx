import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { MetadataFormAvatarAction } from '../../../models/metadata-form-props';
import { AddAvatar } from '../AddAvatar';

const renderAvatar = (action?: MetadataFormAvatarAction, avatarUrl?: string) =>
  render(
    <AddAvatar
      label="Avatar"
      avatarUrl={avatarUrl}
      onAddAvatarClick={vi.fn()}
      action={action}
    />,
  );

describe('AddAvatar action', () => {
  it('renders exactly as before when no action is passed', () => {
    renderAvatar();

    expect(screen.getByRole('button', { name: 'Add avatar' })).toBeTruthy();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('renders the action beside the Add avatar button and calls onClick once', async () => {
    const onClick = vi.fn();
    renderAvatar({ label: 'Generate icon', onClick });

    expect(screen.getByRole('button', { name: 'Add avatar' })).toBeTruthy();
    await userEvent.click(
      screen.getByRole('button', { name: 'Generate icon' }),
    );
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('shows the pending label, disables the action and marks the preview busy while pending', () => {
    const { container } = renderAvatar(
      {
        label: 'Generate icon',
        pendingLabel: 'Generating icon',
        isPending: true,
        onClick: vi.fn(),
      },
      'https://example.com/icon.png',
    );

    expect(
      screen.getByRole<HTMLButtonElement>('button', {
        name: 'Generating icon',
      }).disabled,
    ).toBe(true);
    expect(screen.queryByRole('button', { name: 'Generate icon' })).toBeNull();
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Add avatar' })
        .disabled,
    ).toBe(false);
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- the preview box has no role
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('leaves the preview not busy when the action is idle', () => {
    const { container } = renderAvatar({
      label: 'Generate icon',
      onClick: vi.fn(),
    });

    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- the preview box has no role
    expect(container.querySelector('[aria-busy]')).toBeNull();
  });

  it('disables the action when the host disables it', () => {
    renderAvatar({
      label: 'Generate icon',
      isDisabled: true,
      onClick: vi.fn(),
    });

    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Generate icon' })
        .disabled,
    ).toBe(true);
  });

  it('ties the error text to the action through aria-describedby', () => {
    renderAvatar({
      label: 'Generate icon',
      errorMessage: 'Could not generate the icon.',
      onClick: vi.fn(),
    });

    const error = screen.getByText('Could not generate the icon.');
    expect(
      screen
        .getByRole('button', { name: 'Generate icon' })
        .getAttribute('aria-describedby'),
    ).toBe(error.id);
  });

  it('has no description reference while there is no error', () => {
    renderAvatar({ label: 'Generate icon', onClick: vi.fn() });

    expect(
      screen
        .getByRole('button', { name: 'Generate icon' })
        .hasAttribute('aria-describedby'),
    ).toBe(false);
  });

  it('announces the status through a live region mounted before its text', () => {
    const action = { label: 'Generate icon', onClick: vi.fn() };
    const { rerender } = render(
      <AddAvatar label="Avatar" onAddAvatarClick={vi.fn()} action={action} />,
    );
    const region = screen.getByRole('status');
    expect(region.textContent).toBe('');

    rerender(
      <AddAvatar
        label="Avatar"
        onAddAvatarClick={vi.fn()}
        action={{ ...action, statusAnnouncement: 'Icon generated' }}
      />,
    );

    expect(screen.getByRole('status')).toBe(region);
    expect(region.textContent).toBe('Icon generated');
  });

  it('wraps beside the preview with logical spacing only', () => {
    const { container } = renderAvatar({
      label: 'Generate icon',
      onClick: vi.fn(),
    });

    expect(container.innerHTML).toContain('flex-wrap');
    expect(container.innerHTML).not.toMatch(
      /\b(?:ml|mr|pl|pr|left|right)-|\b(?:sm|md|lg|xl):/,
    );
  });
});
