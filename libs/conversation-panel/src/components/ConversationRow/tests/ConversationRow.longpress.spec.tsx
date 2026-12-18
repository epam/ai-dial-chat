import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LONG_PRESS_DELAY_MS,
  LONG_PRESS_MOVE_TOLERANCE_PX,
} from '../../../hooks/useLongPress';
import type { ConversationItem } from '../../../models/panel-props';
import { ConversationRowVariant } from '../../../types/conversation-row-variant';
import { ConversationRow } from '../ConversationRow';

const item: ConversationItem = {
  id: 'c1',
  title: 'Trip plan',
  href: '/conversation/c1',
};

const touch = { pointerType: 'touch', isPrimary: true, clientX: 4, clientY: 4 };

const renderRow = (
  props?: Partial<React.ComponentProps<typeof ConversationRow>>,
) => {
  const onSelectConversation = vi.fn();
  const onLongPress = vi.fn();
  const view = render(
    <ul>
      <ConversationRow
        item={item}
        isActive={false}
        variant={ConversationRowVariant.Indicator}
        onSelectConversation={onSelectConversation}
        onLongPress={onLongPress}
        {...props}
      />
    </ul>,
  );
  return { ...view, onSelectConversation, onLongPress };
};

const getRowLink = () => screen.getByRole('link', { name: /Trip plan/ });

const holdRow = () => {
  fireEvent.pointerDown(getRowLink(), touch);
  act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));
};

describe('ConversationRow — long-press', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    /* The kit Dropdown observes its trigger, which jsdom does not implement. */
    class ObserverStub {
      observe = vi.fn();
      unobserve = vi.fn();
      disconnect = vi.fn();
      takeRecords = () => [];
    }
    vi.stubGlobal('IntersectionObserver', ObserverStub);
    vi.stubGlobal('ResizeObserver', ObserverStub);
    /* jsdom has no PointerEvent, so fireEvent.pointer* would drop pointerType and isPrimary. */
    vi.stubGlobal(
      'PointerEvent',
      class extends MouseEvent {
        pointerType: string;
        isPrimary: boolean;

        constructor(type: string, init: PointerEventInit = {}) {
          super(type, init);
          this.pointerType = init.pointerType ?? '';
          this.isPrimary = init.isPrimary ?? false;
        }
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('reports the conversation id when a touch is held on the row', () => {
    const { onLongPress } = renderRow();

    holdRow();

    expect(onLongPress).toHaveBeenCalledOnce();
    expect(onLongPress).toHaveBeenCalledWith('c1');
  });

  it('does not open the conversation when the held touch is released', () => {
    const { onSelectConversation } = renderRow();

    holdRow();
    fireEvent.pointerUp(getRowLink(), touch);
    fireEvent.click(getRowLink());

    expect(onSelectConversation).not.toHaveBeenCalled();
  });

  it('still opens the conversation on a quick tap', () => {
    const { onSelectConversation, onLongPress } = renderRow();

    fireEvent.pointerDown(getRowLink(), touch);
    fireEvent.pointerUp(getRowLink(), touch);
    fireEvent.click(getRowLink());

    expect(onSelectConversation).toHaveBeenCalledWith('c1');
    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not report a touch that scrolls the list', () => {
    const { onLongPress } = renderRow();

    fireEvent.pointerDown(getRowLink(), touch);
    fireEvent.pointerMove(getRowLink(), {
      ...touch,
      clientY: touch.clientY + LONG_PRESS_MOVE_TOLERANCE_PX + 1,
    });
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not report a touch held on the actions trigger', () => {
    const { onLongPress } = renderRow({
      getActions: () => [{ key: 'delete', label: 'Delete' }],
    });

    fireEvent.pointerDown(
      screen.getByRole('button', { name: 'More actions' }),
      touch,
    );
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not report a touch held inside the open actions menu', () => {
    const { onLongPress } = renderRow({
      getActions: () => [{ key: 'delete', label: 'Delete' }],
    });
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

    fireEvent.pointerDown(
      screen.getByRole('menuitem', { name: 'Delete' }),
      touch,
    );
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not report a mouse button held on the row', () => {
    const { onLongPress } = renderRow();

    fireEvent.pointerDown(getRowLink(), { ...touch, pointerType: 'mouse' });
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not report a long-press without a callback', () => {
    const { onSelectConversation } = renderRow({ onLongPress: undefined });

    holdRow();
    fireEvent.pointerUp(getRowLink(), touch);
    fireEvent.click(getRowLink());

    expect(onSelectConversation).toHaveBeenCalledWith('c1');
  });

  it('does not report a long-press on a nested row', () => {
    const { onLongPress } = renderRow({
      nesting: {
        posInSet: 1,
        setSize: 2,
        isFirstNested: true,
        isLastNested: false,
      },
    });

    holdRow();

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not report a long-press in select mode', () => {
    const { onLongPress } = renderRow({ isSelectionMode: true });

    fireEvent.pointerDown(screen.getByRole('checkbox'), touch);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not toggle the row the held touch just picked once the row is in select mode', () => {
    const onToggleSelected = vi.fn();
    const { rerender, onLongPress } = renderRow({ onToggleSelected });
    holdRow();
    expect(onLongPress).toHaveBeenCalledOnce();

    rerender(
      <ul>
        <ConversationRow
          item={item}
          isActive={false}
          variant={ConversationRowVariant.Indicator}
          onSelectConversation={vi.fn()}
          isSelectionMode
          isSelected
          onToggleSelected={onToggleSelected}
        />
      </ul>,
    );
    fireEvent.pointerUp(screen.getByRole('checkbox'), touch);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(onToggleSelected).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox'));
    expect(onToggleSelected).toHaveBeenCalledWith('c1');
  });
});
