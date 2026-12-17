import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ConversationListHeaderProps } from '../../../models/conversation-list-header';
import { ConversationListHeader } from '../ConversationListHeader';

const labels = {
  title: 'Chats',
  searchOpenLabel: 'Open search',
  searchCloseLabel: 'Close search',
  searchPlaceholder: 'Search chats',
  filterLabels: {
    all: 'All',
    myChats: 'My',
    shared: 'Shared',
    organization: 'Org',
  },
};

const idleState = {
  selectedCount: 0,
  isAllSelected: false,
  isPartiallySelected: false,
  isDisabled: false,
};

const renderHeader = (props?: Partial<ConversationListHeaderProps>) => {
  const onToggleSelectAll = vi.fn();
  const onExitSelection = vi.fn();
  const view = render(
    <ConversationListHeader
      labels={labels}
      onToggleExpanded={vi.fn()}
      onSearchChange={vi.fn()}
      onSearchOpenChange={vi.fn()}
      actions={<button type="button">Host menu</button>}
      isSelectionMode
      selectionState={idleState}
      onToggleSelectAll={onToggleSelectAll}
      onExitSelection={onExitSelection}
      {...props}
    />,
  );
  return { ...view, onToggleSelectAll, onExitSelection };
};

describe('ConversationListHeader — select mode', () => {
  it('shows Select all, the count and Exit instead of the title and host actions', () => {
    renderHeader({ selectionState: { ...idleState, selectedCount: 3 } });

    expect(screen.getByRole('checkbox', { name: 'Select all' })).toBeTruthy();
    expect(screen.getByText('3 selected')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'Cancel selection' }),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Chats/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Host menu' })).toBeNull();
  });

  it('keeps the search toggle in select mode', () => {
    renderHeader();

    expect(screen.getByRole('button', { name: 'Open search' })).toBeTruthy();
  });

  it('renders the Select all checkbox unchecked when nothing is selected', () => {
    renderHeader();

    const checkbox = screen.getByRole('checkbox', { name: 'Select all' });
    expect(checkbox.getAttribute('aria-checked')).toBe('false');
  });

  it('renders the Select all checkbox mixed when some rows are selected', () => {
    renderHeader({
      selectionState: {
        ...idleState,
        selectedCount: 1,
        isPartiallySelected: true,
      },
    });

    expect(
      screen
        .getByRole('checkbox', { name: 'Select all' })
        .getAttribute('aria-checked'),
    ).toBe('mixed');
  });

  it('renders the Select all checkbox checked when every row is selected', () => {
    renderHeader({
      selectionState: { ...idleState, selectedCount: 2, isAllSelected: true },
    });

    expect(
      screen
        .getByRole('checkbox', { name: 'Select all' })
        .getAttribute('aria-checked'),
    ).toBe('true');
  });

  it('disables the Select all checkbox when the state says so', () => {
    renderHeader({ selectionState: { ...idleState, isDisabled: true } });

    expect(
      (screen.getByRole('checkbox', { name: 'Select all' }) as HTMLInputElement)
        .disabled,
    ).toBe(true);
  });

  it('calls onToggleSelectAll when Select all is activated', async () => {
    const { onToggleSelectAll } = renderHeader();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));

    expect(onToggleSelectAll).toHaveBeenCalledOnce();
  });

  it('calls onExitSelection when Exit is activated', async () => {
    const { onExitSelection } = renderHeader();

    await userEvent.click(
      screen.getByRole('button', { name: 'Cancel selection' }),
    );

    expect(onExitSelection).toHaveBeenCalledOnce();
  });

  it('uses the host labels for the checkbox, the count and Exit', () => {
    renderHeader({
      labels: {
        ...labels,
        selectAllLabel: 'Pick all',
        selectedCountLabel: (count) => `${count} picked`,
        exitSelectionLabel: 'Leave picking',
      },
      selectionState: { ...idleState, selectedCount: 2 },
    });

    expect(screen.getByRole('checkbox', { name: 'Pick all' })).toBeTruthy();
    expect(screen.getByText('2 picked')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Leave picking' })).toBeTruthy();
  });

  it('moves focus to Select all when select mode turns on', async () => {
    const { rerender } = render(
      <ConversationListHeader labels={labels} onToggleExpanded={vi.fn()} />,
    );

    rerender(
      <ConversationListHeader
        labels={labels}
        onToggleExpanded={vi.fn()}
        isSelectionMode
        selectionState={idleState}
      />,
    );

    await waitFor(() =>
      // eslint-disable-next-line testing-library/no-node-access
      expect(document.activeElement).toBe(
        screen.getByRole('checkbox', { name: 'Select all' }),
      ),
    );
  });

  it('keeps focus on Select all when a closing menu drops focus as the mode turns on', async () => {
    const { rerender } = render(
      <ConversationListHeader labels={labels} onToggleExpanded={vi.fn()} />,
    );

    rerender(
      <ConversationListHeader
        labels={labels}
        onToggleExpanded={vi.fn()}
        isSelectionMode
        selectionState={idleState}
      />,
    );
    /* What the kit menu does as it closes: its trigger is gone, so focus falls to <body>. */
    // eslint-disable-next-line testing-library/no-node-access
    (document.activeElement as HTMLElement | null)?.blur();

    await waitFor(() =>
      // eslint-disable-next-line testing-library/no-node-access
      expect(document.activeElement).toBe(
        screen.getByRole('checkbox', { name: 'Select all' }),
      ),
    );
  });

  it('returns focus to the search field when select mode turns off with search open', () => {
    const { rerender } = renderHeader({ isSearchOpen: true });

    rerender(
      <ConversationListHeader
        labels={labels}
        onToggleExpanded={vi.fn()}
        onSearchChange={vi.fn()}
        onSearchOpenChange={vi.fn()}
        isSearchOpen
      />,
    );

    // eslint-disable-next-line testing-library/no-node-access
    expect(document.activeElement).toBe(
      screen.getByRole('textbox', { name: /Search chats/ }),
    );
  });

  it('returns focus to the title when select mode turns off', () => {
    const { rerender } = renderHeader();

    rerender(
      <ConversationListHeader labels={labels} onToggleExpanded={vi.fn()} />,
    );

    // eslint-disable-next-line testing-library/no-node-access
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Chats/ }),
    );
  });

  it('keeps Select all in the search row and brings the count back when the search closes', async () => {
    const Harness = () => {
      const [isSearchOpen, setIsSearchOpen] = useState(false);
      return (
        <ConversationListHeader
          labels={labels}
          isSelectionMode
          selectionState={{ ...idleState, selectedCount: 2 }}
          isSearchOpen={isSearchOpen}
          onSearchChange={vi.fn()}
          onSearchOpenChange={setIsSearchOpen}
        />
      );
    };
    render(<Harness />);

    await userEvent.click(screen.getByRole('button', { name: 'Open search' }));
    expect(screen.getByRole('checkbox', { name: 'Select all' })).toBeTruthy();
    expect(screen.queryByText('2 selected')).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Close search' }));
    expect(screen.getByText('2 selected')).toBeTruthy();
  });

  it('leaves the normal header untouched outside select mode', () => {
    renderHeader({ isSelectionMode: false });

    expect(screen.getByRole('button', { name: /Chats/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Host menu' })).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});
