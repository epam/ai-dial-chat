import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationItem } from '../../../models/panel-props';
import { ConversationRowVariant } from '../../../types/conversation-row-variant';
import { ConversationRow } from '../ConversationRow';

const item: ConversationItem = { id: 'c1', title: 'Trip plan' };

const renderRow = (
  props?: Partial<React.ComponentProps<typeof ConversationRow>>,
) => {
  const onSelectConversation = vi.fn();
  const onToggleSelected = vi.fn();
  const view = render(
    <ul>
      <ConversationRow
        item={item}
        isActive={false}
        variant={ConversationRowVariant.Indicator}
        onSelectConversation={onSelectConversation}
        getActions={() => [{ key: 'delete', label: 'Delete' }]}
        isSelectionMode
        onToggleSelected={onToggleSelected}
        {...props}
      />
    </ul>,
  );
  return { ...view, onSelectConversation, onToggleSelected };
};

describe('ConversationRow — select mode', () => {
  it('renders the row as an unchecked checkbox named by its title', () => {
    renderRow();

    const checkbox = screen.getByRole('checkbox', { name: /Trip plan/ });
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
  });

  it('reflects the selected state on aria-checked', () => {
    renderRow({ isSelected: true });

    expect(
      screen
        .getByRole('checkbox', { name: /Trip plan/ })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('toggles the conversation on click without selecting it for navigation', async () => {
    const { onSelectConversation, onToggleSelected } = renderRow();

    await userEvent.click(screen.getByRole('checkbox', { name: /Trip plan/ }));

    expect(onToggleSelected).toHaveBeenCalledWith('c1');
    expect(onSelectConversation).not.toHaveBeenCalled();
  });

  it('toggles the conversation with the Space key', async () => {
    const { onToggleSelected } = renderRow();

    screen.getByRole('checkbox', { name: /Trip plan/ }).focus();
    await userEvent.keyboard(' ');

    expect(onToggleSelected).toHaveBeenCalledWith('c1');
  });

  it('renders no actions trigger and no drag handle', () => {
    const { container } = renderRow({ rowGroupKey: undefined });

    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- `draggable` is an attribute with no role query
    expect(container.querySelector('[draggable="true"]')).toBeNull();
  });

  it('still announces the unread state of an unread row', () => {
    renderRow({
      item: { ...item, isUnread: true },
      unreadIndicatorLabel: 'Unread',
    });

    expect(screen.getByText('Unread')).toBeTruthy();
  });

  it('keeps the draft label after the title', () => {
    renderRow({
      item: { ...item, hasDraft: true },
      draftLabel: '(draft)',
    });

    expect(screen.getByText('(draft)')).toBeTruthy();
  });

  it.each([ConversationRowVariant.Indicator, ConversationRowVariant.Avatar])(
    'spaces the checkbox from the title by 8px in the %s variant',
    (variant) => {
      renderRow({ variant });

      const row = screen.getByRole('checkbox', { name: /Trip plan/ });
      expect(row.className).toContain('gap-2');
      expect(row.className).not.toContain('gap-0.5');
    },
  );

  it('marks the open conversation with aria-current on the row', () => {
    renderRow({ isActive: true });

    expect(screen.getByRole('listitem').getAttribute('aria-current')).toBe(
      'page',
    );
  });
});

describe('ConversationRow — outside select mode', () => {
  it('keeps the link behaviour and the actions trigger', async () => {
    const { onSelectConversation, onToggleSelected } = renderRow({
      isSelectionMode: false,
    });

    await userEvent.click(screen.getByRole('button', { name: /Trip plan/ }));

    expect(onSelectConversation).toHaveBeenCalledWith('c1');
    expect(onToggleSelected).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'More actions' })).toBeTruthy();
  });
});
