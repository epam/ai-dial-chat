import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LONG_PRESS_DELAY_MS,
  LONG_PRESS_MOVE_TOLERANCE_PX,
  useLongPress,
} from '../useLongPress';

interface HarnessProps {
  onLongPress?: () => void;
  onClick?: () => void;
}

const Harness = ({ onLongPress, onClick }: HarnessProps) => {
  const { handlers, cancel } = useLongPress({ onLongPress });
  return (
    <ul>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <li {...handlers} onDragStart={cancel} draggable>
        <button type="button" onClick={onClick}>
          Row
        </button>
      </li>
    </ul>
  );
};

const touch = { pointerType: 'touch', isPrimary: true, clientX: 5, clientY: 5 };

const getRow = () => screen.getByRole('button', { name: 'Row' });

const pressRow = (init: Record<string, unknown> = touch) =>
  fireEvent.pointerDown(getRow(), init);

describe('useLongPress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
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

  it('fires once a touch has stayed down for the delay', () => {
    const onLongPress = vi.fn();
    render(<Harness onLongPress={onLongPress} />);

    pressRow();
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS - 1));
    expect(onLongPress).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(onLongPress).toHaveBeenCalledOnce();
  });

  it('does not fire when the touch ends early', () => {
    const onLongPress = vi.fn();
    render(<Harness onLongPress={onLongPress} />);

    pressRow();
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS - 1));
    fireEvent.pointerUp(getRow(), touch);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not fire when the touch drifts past the tolerance', () => {
    const onLongPress = vi.fn();
    render(<Harness onLongPress={onLongPress} />);

    pressRow();
    fireEvent.pointerMove(getRow(), {
      ...touch,
      clientY: touch.clientY + LONG_PRESS_MOVE_TOLERANCE_PX + 1,
    });
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('still fires when the touch drifts within the tolerance', () => {
    const onLongPress = vi.fn();
    render(<Harness onLongPress={onLongPress} />);

    pressRow();
    fireEvent.pointerMove(getRow(), {
      ...touch,
      clientY: touch.clientY + LONG_PRESS_MOVE_TOLERANCE_PX,
    });
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).toHaveBeenCalledOnce();
  });

  it('does not fire when the browser cancels the pointer, as it does for a scroll', () => {
    const onLongPress = vi.fn();
    render(<Harness onLongPress={onLongPress} />);

    pressRow();
    fireEvent.pointerCancel(getRow(), touch);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('does not fire when a drag of the element starts', () => {
    const onLongPress = vi.fn();
    render(<Harness onLongPress={onLongPress} />);

    pressRow();
    fireEvent.dragStart(getRow());
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it.each(['mouse', 'pen'])('ignores a %s pointer', (pointerType) => {
    const onLongPress = vi.fn();
    render(<Harness onLongPress={onLongPress} />);

    pressRow({ ...touch, pointerType });
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS * 2));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('ignores a second finger', () => {
    const onLongPress = vi.fn();
    render(<Harness onLongPress={onLongPress} />);

    pressRow({ ...touch, isPrimary: false });
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });

  it('recognises nothing without a callback', () => {
    const onClick = vi.fn();
    render(<Harness onClick={onClick} />);

    pressRow();
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));
    fireEvent.pointerUp(getRow(), touch);
    fireEvent.click(getRow());

    expect(onClick).toHaveBeenCalledOnce();
  });

  it('swallows exactly the click that follows a fired press', () => {
    const onClick = vi.fn();
    render(<Harness onLongPress={vi.fn()} onClick={onClick} />);

    pressRow();
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));
    fireEvent.pointerUp(getRow(), touch);
    fireEvent.click(getRow());
    expect(onClick).not.toHaveBeenCalled();

    fireEvent.click(getRow());
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('lets a tap through after an earlier press fired and its click never came', () => {
    const onClick = vi.fn();
    render(<Harness onLongPress={vi.fn()} onClick={onClick} />);
    pressRow();
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));
    fireEvent.pointerUp(getRow(), touch);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    pressRow();
    fireEvent.pointerUp(getRow(), touch);
    fireEvent.click(getRow());

    expect(onClick).toHaveBeenCalledOnce();
  });

  it('prevents the context menu of a touch that is being or was held, and keeps the right-click menu', () => {
    render(<Harness onLongPress={vi.fn()} />);

    pressRow();
    expect(fireEvent.contextMenu(getRow())).toBe(false);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));
    expect(fireEvent.contextMenu(getRow())).toBe(false);
    fireEvent.pointerUp(getRow(), touch);
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(fireEvent.contextMenu(getRow())).toBe(true);
  });

  it('does not fire after the component unmounts', () => {
    const onLongPress = vi.fn();
    const { unmount } = render(<Harness onLongPress={onLongPress} />);

    pressRow();
    unmount();
    act(() => vi.advanceTimersByTime(LONG_PRESS_DELAY_MS));

    expect(onLongPress).not.toHaveBeenCalled();
  });
});

/* Keeps the real-timer user path honest: a plain click goes through. */
describe('useLongPress with a pointer user', () => {
  it('passes an ordinary click through', async () => {
    const onClick = vi.fn();
    render(<Harness onLongPress={vi.fn()} onClick={onClick} />);

    await userEvent.click(getRow());

    expect(onClick).toHaveBeenCalledOnce();
  });
});
