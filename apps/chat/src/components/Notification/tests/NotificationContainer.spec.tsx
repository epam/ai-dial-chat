import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useSyncExternalStore, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NotificationItem } from '../../../context/NotificationContext';
import NotificationContainer from '../NotificationContainer';

const dismissNotification = vi.fn();
let notifications: NotificationItem[] = [];
const listeners = new Set<() => void>();

/* Replaces the queue and re-renders subscribers, like the real provider's state update. */
const setNotifications = (next: NotificationItem[]) => {
  notifications = next;
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

vi.mock('../../../context/NotificationContext', () => ({
  useNotification: () => {
    useSyncExternalStore(subscribe, () => notifications);
    return { notifications, dismissNotification };
  },
}));

vi.mock('@epam/ai-dial-ui-kit', async () => {
  const actual = await vi.importActual<typeof import('@epam/ai-dial-ui-kit')>(
    '@epam/ai-dial-ui-kit',
  );
  return {
    LiveRegion: actual.LiveRegion,
    LiveRegionElement: actual.LiveRegionElement,
    DIAL_KIT_ICON_STROKE: 1.5,
    mergeClasses: (...args: (string | undefined)[]) =>
      args.filter(Boolean).join(' '),
    DIAL_ICON_SIZE: { SM: 16, LG: 24 },
    NotificationVariant: {
      Error: 'error',
      Warning: 'warning',
      Info: 'info',
      Success: 'success',
      Loading: 'loading',
    },
    Notification: ({
      variant,
      title,
      message,
      action,
      closable,
      onClose,
    }: {
      variant: string;
      title?: string;
      message: ReactNode;
      action?: ReactNode;
      closable?: boolean;
      onClose?: () => void;
    }) => (
      /* The kit reserves the assertive `alert` role for error/warning; the rest are polite. */
      <div
        role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
        data-variant={variant}
      >
        {title && <div>{title}</div>}
        <div>{message}</div>
        {action}
        {closable && (
          <button aria-label="Close notification" onClick={onClose} />
        )}
      </div>
    ),
    GhostIconButton: ({
      icon,
      onClick,
      ...rest
    }: {
      icon?: ReactNode;
      onClick?: () => void;
      'aria-label'?: string;
    }) => (
      <button onClick={onClick} {...rest}>
        {icon}
      </button>
    ),
  };
});

const makeItem = (overrides: Partial<NotificationItem>): NotificationItem => ({
  id: '1',
  variant: 'info' as NotificationItem['variant'],
  message: 'Test message',
  ...overrides,
});

describe('NotificationContainer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    notifications = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders nothing when there are no notifications', () => {
    const { container } = render(<NotificationContainer />);
    expect(container.innerHTML).toBe('');
  });

  it.each(['error', 'warning', 'info', 'success', 'loading'])(
    'renders the %s severity with its own message',
    (variant) => {
      notifications = [
        makeItem({
          variant: variant as NotificationItem['variant'],
          message: `${variant} message`,
        }),
      ];
      render(<NotificationContainer />);
      expect(screen.getByText(`${variant} message`)).toBeTruthy();
      const role =
        variant === 'error' || variant === 'warning' ? 'alert' : 'status';
      expect(screen.getByRole(role).getAttribute('data-variant')).toBe(variant);
    },
  );

  it('renders one entry per stacked notification, in order', () => {
    notifications = [
      makeItem({ id: 'a', message: 'First' }),
      makeItem({ id: 'b', message: 'Second' }),
      makeItem({ id: 'c', message: 'Third' }),
    ];
    render(<NotificationContainer />);
    const alerts = screen.getAllByRole('status');
    expect(alerts).toHaveLength(3);
    expect(alerts[0].textContent).toContain('First');
    expect(alerts[1].textContent).toContain('Second');
    expect(alerts[2].textContent).toContain('Third');
  });

  describe('scrolling the stack', () => {
    /*
     * jsdom has no layout, so stub an overflowing stack's scroll metrics.
     * Call it after render(), so the mount effect runs on unstubbed metrics
     * and a test can only pass on the change it makes.
     */
    const stubScrollMetrics = (stack: HTMLElement) => {
      let scrollTop = 0;
      Object.defineProperty(stack, 'scrollHeight', {
        configurable: true,
        get: () => 500,
      });
      Object.defineProperty(stack, 'scrollTop', {
        configurable: true,
        get: () => scrollTop,
        set: (value: number) => {
          scrollTop = value;
        },
      });
    };

    /* The stack has no role of its own; it is the toasts' shared scroll parent. */
    const getStack = (): HTMLElement => {
      // eslint-disable-next-line testing-library/no-node-access -- scroll position lives on the unnamed stack element
      const stack = screen.getAllByRole('status')[0].parentElement;
      if (!stack) throw new Error('toast stack not rendered');
      return stack;
    };

    it('scrolls the newest toast into view when one is added', () => {
      const first = makeItem({ id: 'a', message: 'First' });
      const second = makeItem({ id: 'b', message: 'Second' });
      notifications = [first, second];
      render(<NotificationContainer />);
      const stack = getStack();
      stubScrollMetrics(stack);

      act(() =>
        setNotifications([
          first,
          second,
          makeItem({ id: 'c', message: 'Third' }),
        ]),
      );

      expect(stack.scrollTop).toBe(500);
    });

    it('scrolls when a toast is added in the same update as a dismissal', () => {
      const first = makeItem({ id: 'a', message: 'First' });
      const second = makeItem({ id: 'b', message: 'Second' });
      notifications = [first, second];
      render(<NotificationContainer />);
      const stack = getStack();
      stubScrollMetrics(stack);

      act(() =>
        setNotifications([second, makeItem({ id: 'c', message: 'Third' })]),
      );

      expect(stack.scrollTop).toBe(500);
    });

    it('does not scroll when a toast is dismissed', () => {
      const first = makeItem({ id: 'a', message: 'First' });
      const second = makeItem({ id: 'b', message: 'Second' });
      notifications = [first, second];
      render(<NotificationContainer />);
      const stack = getStack();
      stubScrollMetrics(stack);
      stack.scrollTop = 120;

      act(() => setNotifications([second]));

      expect(stack.scrollTop).toBe(120);
    });
  });

  it('renders the dismiss button by default (closable is always true for toasts)', () => {
    notifications = [makeItem({})];
    render(<NotificationContainer />);
    expect(
      screen.getByRole('button', { name: 'Close notification' }),
    ).toBeTruthy();
  });

  it('calls dismissNotification with the item id when the dismiss button is clicked', () => {
    notifications = [makeItem({ id: 'item-1' })];
    render(<NotificationContainer />);
    fireEvent.click(screen.getByRole('button', { name: 'Close notification' }));
    expect(dismissNotification).toHaveBeenCalledWith('item-1');
  });

  it('auto-dismisses after the fixed delay', () => {
    notifications = [makeItem({ id: 'item-1' })];
    render(<NotificationContainer />);
    expect(dismissNotification).not.toHaveBeenCalled();
    vi.advanceTimersByTime(5000);
    expect(dismissNotification).toHaveBeenCalledWith('item-1');
  });

  it('passes the title through unchanged when provided', () => {
    notifications = [makeItem({ title: 'Saved', message: 'Changes saved.' })];
    render(<NotificationContainer />);
    expect(screen.getByText('Saved')).toBeTruthy();
    expect(screen.getByText('Changes saved.')).toBeTruthy();
  });
});

describe('NotificationContainer — action button', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    notifications = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders the action inside the notification', () => {
    notifications = [
      makeItem({
        message: 'Save failed',
        action: <button type="button">Log in and retry</button>,
      }),
    ];
    render(<NotificationContainer />);
    expect(
      screen.getByRole('button', { name: 'Log in and retry' }),
    ).toBeTruthy();
  });

  it('does not auto-dismiss an actionable notification', () => {
    notifications = [
      makeItem({
        id: 'action-1',
        action: <button type="button">Log in and retry</button>,
      }),
    ];
    render(<NotificationContainer />);

    vi.advanceTimersByTime(10000);

    expect(dismissNotification).not.toHaveBeenCalled();
  });

  it('keeps auto-dismiss for plain notifications alongside an actionable one', () => {
    notifications = [
      makeItem({ id: 'plain-1' }),
      makeItem({
        id: 'action-1',
        action: <button type="button">Log in and retry</button>,
      }),
    ];
    render(<NotificationContainer />);

    vi.advanceTimersByTime(5000);

    expect(dismissNotification).toHaveBeenCalledWith('plain-1');
    expect(dismissNotification).not.toHaveBeenCalledWith('action-1');
  });
});

const TRACE_ID = '4bf92f3577b34da6a3ce929d0e0e4736';

describe('NotificationContainer — Request ID dismiss timing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    notifications = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders no Request ID row when requestId is absent', () => {
    notifications = [makeItem({ message: 'Plain error' })];
    render(<NotificationContainer />);
    expect(
      screen.queryByRole('button', {
        name: 'notification.requestId.copyAriaLabel',
      }),
    ).toBeNull();
  });

  it('does not auto-dismiss a trace-bearing notification', () => {
    notifications = [makeItem({ id: 'trace-1', requestId: TRACE_ID })];
    render(<NotificationContainer />);

    vi.advanceTimersByTime(10000);

    expect(dismissNotification).not.toHaveBeenCalled();
  });

  it('keeps auto-dismiss for non-trace notifications alongside a trace-bearing one', () => {
    notifications = [
      makeItem({ id: 'plain-1' }),
      makeItem({ id: 'trace-1', requestId: TRACE_ID }),
    ];
    render(<NotificationContainer />);

    vi.advanceTimersByTime(5000);

    expect(dismissNotification).toHaveBeenCalledWith('plain-1');
    expect(dismissNotification).not.toHaveBeenCalledWith('trace-1');
  });
});

describe('NotificationContainer — Request ID row and Copy control', () => {
  const mockWriteText = vi.fn();

  /*
   * `navigator.clipboard` must be (re)stubbed AFTER `userEvent.setup()` runs — user-event
   * installs its own clipboard stub during setup, which silently shadows ours if we stub first
   * (0 calls to `mockWriteText` even though the component reads `navigator.clipboard`).
   */
  const setupUser = () => {
    const user = userEvent.setup({ delay: null });
    mockWriteText.mockReset();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: mockWriteText },
    });
    return user;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    notifications = [];
  });

  it('renders the Request ID row with the value forced to LTR', () => {
    notifications = [makeItem({ message: 'Save failed', requestId: TRACE_ID })];
    render(<NotificationContainer />);

    const value = screen.getByText(TRACE_ID);
    expect(value.getAttribute('dir')).toBe('ltr');
    expect(
      screen.getByRole('button', {
        name: 'notification.requestId.copyAriaLabel',
      }),
    ).toBeTruthy();
  });

  it('copies exactly the trace ID and announces success without a new notification', async () => {
    const user = setupUser();
    mockWriteText.mockResolvedValue(undefined);
    notifications = [makeItem({ requestId: TRACE_ID })];
    render(<NotificationContainer />);

    await user.click(
      screen.getByRole('button', {
        name: 'notification.requestId.copyAriaLabel',
      }),
    );

    expect(mockWriteText).toHaveBeenCalledWith(TRACE_ID);
    expect(
      await screen.findByText('notification.requestId.copiedStatus'),
    ).toBeTruthy();
    /*
     * The copy announcement is its own `status` region, so count notification
     * bodies rather than roles to assert no second notification was pushed.
     */
    expect(screen.getAllByText('Test message')).toHaveLength(1);
  });

  it('is keyboard accessible via Enter', async () => {
    const user = setupUser();
    mockWriteText.mockResolvedValue(undefined);
    notifications = [makeItem({ requestId: TRACE_ID })];
    render(<NotificationContainer />);

    screen
      .getByRole('button', { name: 'notification.requestId.copyAriaLabel' })
      .focus();
    await user.keyboard('{Enter}');

    expect(mockWriteText).toHaveBeenCalledWith(TRACE_ID);
  });

  it('announces failure without dismissing the notification when the clipboard write rejects', async () => {
    const user = setupUser();
    mockWriteText.mockRejectedValue(new Error('denied'));
    notifications = [makeItem({ id: 'trace-1', requestId: TRACE_ID })];
    render(<NotificationContainer />);

    await user.click(
      screen.getByRole('button', {
        name: 'notification.requestId.copyAriaLabel',
      }),
    );

    expect(
      await screen.findByText('notification.requestId.copyFailedStatus'),
    ).toBeTruthy();
    expect(dismissNotification).not.toHaveBeenCalled();
  });
});
