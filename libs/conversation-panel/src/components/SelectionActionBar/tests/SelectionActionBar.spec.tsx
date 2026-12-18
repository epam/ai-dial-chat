import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { ConversationSelectionAction } from '../../../models/conversation-selection';
import type { ConversationItem } from '../../../models/panel-props';
import { ConversationSelectionActionVariant } from '../../../types/conversation-selection-action-variant';
import {
  SelectionActionBar,
  type SelectionActionBarProps,
} from '../SelectionActionBar';

const owned: ConversationItem = { id: 'a', title: 'Owned' };
const shared: ConversationItem = { id: 's', title: 'Shared' };

const makeAction = (
  key: string,
  extra?: Partial<ConversationSelectionAction>,
): ConversationSelectionAction => ({
  key,
  label: key,
  onAction: vi.fn(),
  ...extra,
});

const renderBar = (props?: Partial<SelectionActionBarProps>) =>
  render(
    <SelectionActionBar
      actions={[makeAction('Export'), makeAction('Delete')]}
      selectedItems={[owned]}
      {...props}
    />,
  );

describe('SelectionActionBar', () => {
  beforeAll(() => {
    class ObserverStub {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      takeRecords = () => [];
    }
    vi.stubGlobal('IntersectionObserver', ObserverStub);
    vi.stubGlobal('ResizeObserver', ObserverStub);
  });

  it('renders a named group with one button per action in the given order', () => {
    renderBar();

    const group = screen.getByRole('group', { name: 'Selection actions' });
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Export', 'Delete']);
  });

  it('uses the host label for the group name', () => {
    renderBar({ groupLabel: 'Bulk actions' });

    expect(screen.getByRole('group', { name: 'Bulk actions' })).toBeTruthy();
  });

  it('calls onAction with the applicable rows and the whole selection', async () => {
    const onlyOwned = makeAction('Delete', {
      isApplicable: (item) => item.id === 'a',
    });
    renderBar({ actions: [onlyOwned], selectedItems: [owned, shared] });

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onlyOwned.onAction).toHaveBeenCalledOnce();
    expect(onlyOwned.onAction).toHaveBeenCalledWith([owned], [owned, shared]);
  });

  it('passes every selected row when the action sets no isApplicable', async () => {
    const exportAction = makeAction('Export');
    renderBar({ actions: [exportAction], selectedItems: [owned, shared] });

    await userEvent.click(screen.getByRole('button', { name: 'Export' }));

    expect(exportAction.onAction).toHaveBeenCalledWith(
      [owned, shared],
      [owned, shared],
    );
  });

  it('disables every action while nothing is selected', () => {
    renderBar({ selectedItems: [] });

    expect(
      (screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('keeps a disabled action focusable and explained once rows are selected but none applies', () => {
    renderBar({
      actions: [makeAction('Delete', { isApplicable: () => false })],
      selectedItems: [shared],
    });

    const button = screen.getByRole('button', { name: 'Delete' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it('does not run an action that is not applicable', async () => {
    const action = makeAction('Delete', { isApplicable: () => false });
    renderBar({ actions: [action], selectedItems: [shared] });

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));

    expect(action.onAction).not.toHaveBeenCalled();
  });

  it('disables every action while loading', () => {
    renderBar({ isLoading: true });

    expect(
      (screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('renders a single action', () => {
    renderBar({ actions: [makeAction('Export')] });

    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('moves every action after the first into the More menu when there are three', async () => {
    const pin = makeAction('Pin');
    renderBar({
      actions: [
        makeAction('Export'),
        makeAction('Delete', {
          variant: ConversationSelectionActionVariant.Danger,
        }),
        pin,
      ],
    });

    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Export' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Pin' }));

    expect(pin.onAction).toHaveBeenCalledWith([owned], [owned]);
  });

  it('uses the host label for the More button', () => {
    renderBar({
      actions: [makeAction('A'), makeAction('B'), makeAction('C')],
      moreLabel: 'Other actions',
    });

    expect(screen.getByRole('button', { name: 'Other actions' })).toBeTruthy();
  });

  it('disables a More-menu action that applies to none of the selected rows', async () => {
    renderBar({
      actions: [
        makeAction('Export'),
        makeAction('Delete'),
        makeAction('Pin', { isApplicable: () => false }),
      ],
    });

    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));

    expect(
      (await screen.findByRole('menuitem', { name: 'Pin' })).getAttribute(
        'aria-disabled',
      ),
    ).toBe('true');
  });
});
