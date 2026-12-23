import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { describe, expect, it, vi } from 'vitest';
import {
  SendOnEnter,
  type CommandMenuConfig,
  type CommandMenuContext,
} from '../../../models/Input';
import { Input } from '../Input';
import inputStyles from '../Input.module.scss';

vi.mock('@epam/ai-dial-ui-kit', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@epam/ai-dial-ui-kit')>();
  return {
    ...actual,
    /*
     * The real Dropdown renders its overlay through a FloatingPortal, so it
     * lands outside the caret-anchored `aria-hidden` wrapper this component
     * places around Dropdown's zero-size reference element. Rendering the
     * overlay via `createPortal` here (instead of inline as a child) keeps
     * that same escape so the mock doesn't hide the menu from the
     * accessibility tree.
     */
    Dropdown: ({
      children,
      open,
      renderOverlay,
      overlayRole = actual.DropdownOverlayRole.Menu,
    }: {
      children: ReactNode;
      open?: boolean;
      renderOverlay?: () => ReactNode;
      overlayRole?: string;
    }) => (
      <div>
        {children}
        {open &&
          renderOverlay &&
          createPortal(
            /*
             * Mirrors the kit: the overlay takes `overlayRole`, and `none`
             * leaves it without one.
             */
            <div
              role={
                overlayRole === actual.DropdownOverlayRole.None
                  ? undefined
                  : overlayRole
              }
            >
              {renderOverlay()}
            </div>,
            document.body,
          )}
      </div>
    ),
  };
});

const OPTIONS = ['alpha', 'beta', 'gamma'];

/*
 * A minimal host menu honoring the `CommandMenuContext` contract: a listbox
 * under `listboxId`, one option per matching name, `aria-selected` on the
 * active one, and selection through the option's `onClick`.
 */
const buildCommandMenu = (
  onSelect: (name: string) => void,
): CommandMenuConfig => ({
  triggerPrefix: '/',
  menuLabel: 'Skills',
  renderMenu: ({
    query,
    close,
    listboxId,
    activeOptionId,
  }: CommandMenuContext) => (
    <ul role="listbox" id={listboxId} aria-label="Skills list">
      {OPTIONS.filter((name) => name.includes(query)).map((name) => {
        const id = `${listboxId}-${name}`;
        return (
          /* The keyboard reaches options through the textarea, not through key listeners on the option. */
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events
          <li
            key={name}
            role="option"
            id={id}
            aria-selected={id === activeOptionId}
            onClick={() => {
              close({ consumeQuery: true });
              onSelect(name);
            }}
          >
            {name}
          </li>
        );
      })}
    </ul>
  ),
});

const renderWithMenu = (sendOnEnter?: SendOnEnter) => {
  const onSend = vi.fn();
  const onSelect = vi.fn();
  render(
    <Input
      onSend={onSend}
      sendOnEnter={sendOnEnter}
      commandMenu={buildCommandMenu(onSelect)}
      messageHistory={['previous message']}
    />,
  );
  const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
  return { onSend, onSelect, textarea };
};

const openMenu = (textarea: HTMLTextAreaElement, query = '') => {
  fireEvent.change(textarea, { target: { value: '/' } });
  if (query !== '') {
    fireEvent.change(textarea, { target: { value: `/${query}` } });
  }
};

const getSelectedOptionNames = () =>
  screen
    .getAllByRole('option')
    .filter((option) => option.getAttribute('aria-selected') === 'true')
    .map((option) => option.textContent);

describe('Input — command menu keyboard navigation', () => {
  it('wires the textarea to the open menu as a list autocomplete', () => {
    const { textarea } = renderWithMenu();
    expect(textarea.getAttribute('aria-autocomplete')).toBe('list');
    expect(textarea.getAttribute('aria-controls')).toBeNull();

    openMenu(textarea);

    expect(textarea.getAttribute('aria-controls')).toBe(
      screen.getByRole('listbox').id,
    );
    expect(textarea.getAttribute('aria-activedescendant')).toBeNull();
    expect(screen.getByRole('group', { name: 'Skills' })).toBeTruthy();
  });

  it('wraps the host listbox in an overlay with no role of its own', () => {
    const { textarea } = renderWithMenu();
    openMenu(textarea);

    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('listbox', { name: 'Skills list' })).toBeTruthy();
  });

  it('moves the active option with ArrowDown/ArrowUp, wrapping at both ends', () => {
    const { textarea } = renderWithMenu();
    openMenu(textarea);

    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    expect(getSelectedOptionNames()).toEqual(['alpha']);
    expect(textarea.getAttribute('aria-activedescendant')).toBe(
      screen.getByRole('option', { name: 'alpha' }).id,
    );

    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    expect(getSelectedOptionNames()).toEqual(['gamma']);

    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    expect(getSelectedOptionNames()).toEqual(['alpha']);

    fireEvent.keyDown(textarea, { key: 'ArrowUp' });
    expect(getSelectedOptionNames()).toEqual(['gamma']);
  });

  it('starts ArrowUp from the last option', () => {
    const { textarea } = renderWithMenu();
    openMenu(textarea);

    fireEvent.keyDown(textarea, { key: 'ArrowUp' });

    expect(getSelectedOptionNames()).toEqual(['gamma']);
  });

  it('keeps the arrows away from message history while the menu is open', () => {
    const { textarea } = renderWithMenu();
    openMenu(textarea, 'a');

    fireEvent.keyDown(textarea, { key: 'ArrowUp' });

    expect(textarea.value).toBe('/a');
  });

  it('takes the active option on Enter, consuming the query without sending', () => {
    const { textarea, onSend, onSelect } = renderWithMenu();
    openMenu(textarea, 'b');

    fireEvent.keyDown(textarea, { key: 'ArrowDown' });
    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(onSelect).toHaveBeenCalledWith('beta');
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe('');
    expect(screen.queryByRole('listbox')).toBeNull();
    // eslint-disable-next-line testing-library/no-node-access -- Focus has no role query.
    expect(screen.getByRole('textbox')).toBe(document.activeElement);
    expect(textarea.getAttribute('aria-activedescendant')).toBeNull();
  });

  it('does nothing on Enter while no option is active', () => {
    const { textarea, onSend, onSelect } = renderWithMenu();
    openMenu(textarea, 'a');

    fireEvent.keyDown(textarea, { key: 'Enter' });

    expect(onSend).not.toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
    expect(textarea.value).toBe('/a');
    expect(screen.getByRole('listbox')).toBeTruthy();
  });

  it('blocks the MetaEnter send gesture while the menu is open', () => {
    const { textarea, onSend } = renderWithMenu(SendOnEnter.MetaEnter);
    openMenu(textarea, 'a');

    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true });

    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe('/a');
  });

  it('clears the active option when the query changes', () => {
    const { textarea } = renderWithMenu();
    openMenu(textarea, 'a');
    fireEvent.keyDown(textarea, { key: 'ArrowDown' });

    fireEvent.change(textarea, { target: { value: '/al' } });

    expect(getSelectedOptionNames()).toEqual([]);
    expect(textarea.getAttribute('aria-activedescendant')).toBeNull();
  });

  it('keeps mouse selection working', async () => {
    const { textarea, onSend, onSelect } = renderWithMenu();
    openMenu(textarea);

    await userEvent.click(screen.getByRole('option', { name: 'gamma' }));

    expect(onSelect).toHaveBeenCalledWith('gamma');
    expect(onSend).not.toHaveBeenCalled();
    expect(textarea.value).toBe('');
  });

  it('keeps Enter sending and the arrows navigating history with no menu open', () => {
    const { textarea, onSend } = renderWithMenu();

    fireEvent.keyDown(textarea, { key: 'ArrowUp' });
    expect(textarea.value).toBe('previous message');

    fireEvent.keyDown(textarea, { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('previous message', []);
  });
});

describe('Input — selection highlight while a /query is typed', () => {
  /*
   * [#9231](https://github.com/epam/ai-dial-chat/issues/9231): an open `/query` puts the textarea in mirror mode (its own
   * text and `::selection` are invisible), so the replacement highlight must
   * be drawn even though no mention is tracked yet. jsdom does no layout, so
   * `Range.getClientRects()` is stubbed to report one selected line.
   */
  it('draws the replacement selection highlight over a selected /query', () => {
    const originalGetClientRects = Range.prototype.getClientRects;
    Range.prototype.getClientRects = () =>
      [new DOMRect(0, 0, 40, 20)] as unknown as DOMRectList;
    try {
      const { textarea } = renderWithMenu();
      openMenu(textarea, 'al');

      /* React's `onSelect` polyfill fires on keyup for the focused element, not on the native `select` event. */
      textarea.focus();
      textarea.setSelectionRange(0, textarea.value.length);
      fireEvent.keyUp(textarea, { key: 'a', ctrlKey: true });

      // eslint-disable-next-line testing-library/no-node-access -- the highlight is a decorative overlay with no role or text
      const highlight = document.querySelector<HTMLElement>(
        `.${inputStyles.selectionHighlight}`,
      );
      expect(highlight).toBeTruthy();
      expect(highlight?.style.width).toBe('40px');
    } finally {
      Range.prototype.getClientRects = originalGetClientRects;
    }
  });
});

describe('Input — command menu opened by a paste', () => {
  it('opens filtered by the pasted query when the textarea was empty', async () => {
    const { textarea } = renderWithMenu();
    await userEvent.click(textarea);

    await userEvent.paste('/al');

    expect(textarea.value).toBe('/al');
    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['alpha']);
  });

  it('opens filtered by the pasted query when the textarea already held text', async () => {
    const { textarea } = renderWithMenu();
    await userEvent.type(textarea, 'hello ');

    await userEvent.paste('/al');

    expect(textarea.value).toBe('hello /al');
    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['alpha']);
  });

  it('opens nothing when the paste leaves a non-command word at the caret', async () => {
    const { textarea } = renderWithMenu();
    await userEvent.click(textarea);

    await userEvent.paste('/s sdf');

    expect(textarea.value).toBe('/s sdf');
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});

describe('Input — command menu toggling', () => {
  it('keeps the same textarea node when the command menu is added and removed', () => {
    const onSend = vi.fn();
    const { rerender } = render(<Input onSend={onSend} />);
    const textarea = screen.getByRole('textbox');

    rerender(<Input onSend={onSend} commandMenu={buildCommandMenu(vi.fn())} />);
    expect(screen.getByRole('textbox')).toBe(textarea);

    rerender(<Input onSend={onSend} />);
    expect(screen.getByRole('textbox')).toBe(textarea);
  });
});

describe('Input — commandMenu.onTextPaste (issue #9354)', () => {
  const renderWithPasteHandler = (pasteTextThreshold?: number) => {
    const calls: string[] = [];
    const onTextPaste = vi.fn((text: string) => calls.push(`paste:${text}`));
    const onChange = vi.fn((value: string) => calls.push(`change:${value}`));
    render(
      <Input
        onSend={vi.fn()}
        onChange={onChange}
        pasteTextThreshold={pasteTextThreshold}
        commandMenu={{ ...buildCommandMenu(vi.fn()), onTextPaste }}
      />,
    );
    const textarea = screen.getByRole('textbox') as HTMLTextAreaElement;
    return { calls, onTextPaste, textarea };
  };

  it('reports an inline paste before the change that carries it', async () => {
    const { calls, textarea } = renderWithPasteHandler();
    await userEvent.click(textarea);

    await userEvent.paste('Run /alpha');

    expect(calls).toEqual(['paste:Run /alpha', 'change:Run /alpha']);
  });

  it('reports the pasted text with line endings normalized to \n', async () => {
    const { onTextPaste, textarea } = renderWithPasteHandler();
    await userEvent.click(textarea);

    await userEvent.paste('one\r\ntwo');

    expect(onTextPaste).toHaveBeenCalledWith('one\ntwo');
  });

  it('does not report a paste that becomes an attachment', async () => {
    const { onTextPaste, textarea } = renderWithPasteHandler(5);
    await userEvent.click(textarea);

    await userEvent.paste('a long pasted text');

    expect(textarea.value).toBe('');
    expect(onTextPaste).not.toHaveBeenCalled();
  });
});
