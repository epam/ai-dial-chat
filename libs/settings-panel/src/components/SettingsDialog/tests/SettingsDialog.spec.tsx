import { ButtonVariant } from '@epam/ai-dial-ui-kit';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SettingsDialogProps } from '../../../models/settings-dialog-props';
import type { SettingsPanelItem } from '../../../models/settings-panel-props';
import { SettingsDialog } from '../SettingsDialog';

const items: SettingsPanelItem[] = [
  { id: 'preferences', label: 'Preferences' },
  { id: 'extensions', label: 'Extensions' },
];

const renderDialog = (props?: Partial<SettingsDialogProps>) =>
  render(
    <SettingsDialog
      title="Settings"
      items={items}
      activeId="extensions"
      onSelect={vi.fn()}
      onClose={vi.fn()}
      mainButtons={[
        { label: 'Close', variant: ButtonVariant.Primary, onClick: vi.fn() },
      ]}
      {...props}
    >
      {props?.children ?? <section aria-label="Extensions section" />}
    </SettingsDialog>,
  );

describe('SettingsDialog', () => {
  it('renders the named dialog with the rail, the active section and the host buttons', () => {
    renderDialog();

    expect(screen.getByRole('dialog', { name: 'Settings' })).toBeTruthy();
    expect(screen.getByRole('tablist', { name: 'Settings' })).toBeTruthy();
    expect(
      screen
        .getByRole('tab', { name: 'Extensions' })
        .getAttribute('aria-selected'),
    ).toBe('true');
    expect(
      screen.getByRole('region', { name: 'Extensions section' }),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
  });

  it('reports the selected section to the host', async () => {
    const onSelect = vi.fn();
    renderDialog({ onSelect });

    await userEvent.click(screen.getByRole('tab', { name: 'Preferences' }));

    expect(onSelect).toHaveBeenCalledWith('preferences');
  });

  it('closes on Escape and through the header close control', async () => {
    const onClose = vi.fn();
    renderDialog({ onClose, labels: { closeAriaLabel: 'Close settings' } });

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();

    await userEvent.click(
      screen.getByRole('button', { name: 'Close settings' }),
    );
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('keeps the dialog open while dismissal is blocked', async () => {
    const onClose = vi.fn();
    renderDialog({
      onClose,
      isDismissBlocked: true,
      labels: { closeAriaLabel: 'Close settings' },
    });

    await userEvent.keyboard('{Escape}');

    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Close settings' })).toBeNull();
  });

  it('hides the rail on a phone when there is only one section', () => {
    renderDialog({ items: [items[1]] });

    /* jsdom does no layout, so the breakpoint rule is asserted by its class. */
    // eslint-disable-next-line testing-library/no-node-access
    const rail = screen.getByRole('tablist').closest('.hidden');
    expect(rail).toBeTruthy();
  });

  it('keeps the rail visible with two sections', () => {
    renderDialog();

    const tabList = screen.getByRole('tablist');
    // eslint-disable-next-line testing-library/no-node-access
    expect(tabList.closest('.hidden')).toBeNull();
  });

  it('renders its rail and section under a right-to-left document', () => {
    render(
      <div dir="rtl">
        <SettingsDialog
          title="الإعدادات"
          items={items}
          activeId="preferences"
          onSelect={vi.fn()}
          onClose={vi.fn()}
        >
          <section aria-label="Preferences section" />
        </SettingsDialog>
      </div>,
    );

    expect(screen.getByRole('dialog', { name: 'الإعدادات' })).toBeTruthy();
    expect(screen.getByRole('tablist', { name: 'الإعدادات' })).toBeTruthy();
    expect(
      screen.getByRole('region', { name: 'Preferences section' }),
    ).toBeTruthy();
  });
});
