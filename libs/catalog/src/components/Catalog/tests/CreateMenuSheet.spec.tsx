import type { DropdownItem } from '@epam/ai-dial-ui-kit';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CATALOG_CLASS } from '../../../constants/public-class-names';
import { CreateMenuSheet } from '../CreateMenuSheet';

const onPrompt = vi.fn();
const onWrite = vi.fn();
const onClose = vi.fn();

const OPTIONS: DropdownItem[] = [
  { key: 'prompt', label: 'Prompt', onClick: onPrompt },
  {
    key: 'skill',
    label: 'Skill',
    children: [
      { key: 'skill-write', label: 'Write instructions', onClick: onWrite },
    ],
  },
];

/* Filters the options by the query, as a host does. */
const SearchableSheet = () => {
  const [value, setValue] = useState('');
  const options = OPTIONS.filter((option) =>
    String(option.label).toLowerCase().includes(value.toLowerCase()),
  );
  return (
    <CreateMenuSheet
      open
      onClose={onClose}
      title="Create"
      options={options}
      search={{ value, onChange: setValue }}
      searchPlaceholder="Find"
      searchClearLabel="Clear"
      noResultsLabel="Nothing matches"
      backLabel="Back"
      closeLabel="Close"
    />
  );
};

describe('CreateMenuSheet', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('marks the menu and its search row with their public classes', async () => {
    render(<SearchableSheet />);

    const sheet = await screen.findByRole('dialog', { name: 'Create' });
    const menu = within(sheet).getByRole('menu');
    expect(menu.classList).toContain(CATALOG_CLASS.createMenu);

    const searchInput = within(sheet).getByLabelText('Find');
    // The public class is a styling contract; no Testing Library query reaches it.
    // eslint-disable-next-line testing-library/no-node-access
    const searchRow = searchInput.closest(`.${CATALOG_CLASS.createMenuSearch}`);
    // The class sits on the search row itself, not on a wrapper of the menu.
    expect(searchRow).not.toBeNull();
    expect(searchRow?.contains(menu)).toBe(false);
  });

  it('renders each option as a menu item', async () => {
    render(<SearchableSheet />);

    const sheet = await screen.findByRole('dialog', { name: 'Create' });
    expect(
      within(sheet)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Prompt', 'Skill']);
  });

  it('keeps the no-results status mounted and fills it when the search matches nothing', async () => {
    const user = userEvent.setup();
    render(<SearchableSheet />);

    const sheet = await screen.findByRole('dialog', { name: 'Create' });
    const status = within(sheet).getByRole('status');
    expect(status.textContent).toBe('');
    /* The sheet takes initial focus a frame after opening; typing before that loses the keystrokes. */
    await waitFor(() =>
      // Focus is a document-level fact; no Testing Library query reports it.
      // eslint-disable-next-line testing-library/no-node-access
      expect(document.activeElement).toBe(sheet),
    );

    await user.type(within(sheet).getByLabelText('Find'), 'zzz');

    expect(within(sheet).getByRole('status')).toBe(status);
    expect(status.textContent).toBe('Nothing matches');
    expect(within(sheet).queryByRole('menu')).toBeNull();
  });

  it('runs the chosen option and closes the sheet', async () => {
    const user = userEvent.setup();
    render(<SearchableSheet />);

    await user.click(await screen.findByRole('menuitem', { name: 'Prompt' }));

    expect(onPrompt).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('drills into a nested option before running its child', async () => {
    const user = userEvent.setup();
    render(<SearchableSheet />);

    await user.click(await screen.findByRole('menuitem', { name: 'Skill' }));
    expect(onClose).not.toHaveBeenCalled();

    await user.click(
      await screen.findByRole('menuitem', { name: 'Write instructions' }),
    );

    expect(onWrite).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
