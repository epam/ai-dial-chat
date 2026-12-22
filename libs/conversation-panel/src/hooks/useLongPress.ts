import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  type MouseEvent,
  type PointerEvent,
} from 'react';

/** How long a touch must stay down before it counts as a long-press. */
export const LONG_PRESS_DELAY_MS = 500;

/** How far, in pixels, a touch may drift from where it landed and still count as a long-press. */
export const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

/** How long after a touch ends a long-press still swallows the click the browser sends for it. */
const CLICK_GUARD_MS = 400;

/** Parameters of `useLongPress`. */
interface UseLongPressParams {
  /** Called once when a touch has stayed down for `LONG_PRESS_DELAY_MS`. When absent, nothing is recognised. */
  onLongPress?: () => void;
  /** Called with the pointer-down event; returning `true` leaves that press unrecognised, for a press that starts on a control inside the element. */
  shouldIgnorePress?: (event: PointerEvent) => boolean;
}

/** Handlers to spread on the element that recognises the gesture. */
interface LongPressHandlers {
  onPointerDown: (event: PointerEvent) => void;
  onPointerMove: (event: PointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
  onClickCapture: (event: MouseEvent) => void;
  onContextMenu: (event: MouseEvent) => void;
}

/** Result of `useLongPress`. */
interface LongPress {
  /** Pointer, click and context-menu handlers for the pressed element. */
  handlers: LongPressHandlers;
  /** Abandons a press in progress, for example when a drag of the element starts. */
  cancel: () => void;
}

/**
 * Recognises a long touch on an element. Only touch pointers count. A
 * completed press also swallows the click and the context menu the browser
 * sends for that same touch, so it neither follows a link nor opens a menu;
 * the guard lasts only for that touch.
 */
export const useLongPress = ({
  onLongPress,
  shouldIgnorePress,
}: UseLongPressParams): LongPress => {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const guardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const originRef = useRef({ x: 0, y: 0 });
  /* Set when a press has fired, until its click is swallowed or the touch is over. */
  const isConsumedRef = useRef(false);
  const onLongPressRef = useRef(onLongPress);
  const shouldIgnorePressRef = useRef(shouldIgnorePress);

  useEffect(() => {
    onLongPressRef.current = onLongPress;
    shouldIgnorePressRef.current = shouldIgnorePress;
  }, [onLongPress, shouldIgnorePress]);

  const clearTimers = useCallback(() => {
    if (timerRef.current != null) clearTimeout(timerRef.current);
    if (guardTimerRef.current != null) clearTimeout(guardTimerRef.current);
    timerRef.current = null;
    guardTimerRef.current = null;
  }, []);

  const cancel = useCallback(() => {
    if (timerRef.current != null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  /* Ends the touch: a fired press keeps guarding the click that follows it for a moment. */
  const finish = useCallback(() => {
    cancel();
    if (!isConsumedRef.current) return;
    if (guardTimerRef.current != null) clearTimeout(guardTimerRef.current);
    guardTimerRef.current = setTimeout(() => {
      isConsumedRef.current = false;
      guardTimerRef.current = null;
    }, CLICK_GUARD_MS);
  }, [cancel]);

  useEffect(() => clearTimers, [clearTimers]);

  const handlers = useMemo<LongPressHandlers>(
    () => ({
      onPointerDown: (event) => {
        clearTimers();
        isConsumedRef.current = false;
        if (
          event.pointerType !== 'touch' ||
          !event.isPrimary ||
          onLongPressRef.current == null ||
          shouldIgnorePressRef.current?.(event)
        ) {
          return;
        }
        originRef.current = { x: event.clientX, y: event.clientY };
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          isConsumedRef.current = true;
          onLongPressRef.current?.();
        }, LONG_PRESS_DELAY_MS);
      },
      onPointerMove: (event) => {
        if (timerRef.current == null) return;
        const { x, y } = originRef.current;
        if (
          Math.hypot(event.clientX - x, event.clientY - y) >
          LONG_PRESS_MOVE_TOLERANCE_PX
        ) {
          cancel();
        }
      },
      onPointerUp: finish,
      onPointerCancel: finish,
      onPointerLeave: finish,
      onClickCapture: (event) => {
        if (!isConsumedRef.current) return;
        isConsumedRef.current = false;
        event.preventDefault();
        event.stopPropagation();
      },
      onContextMenu: (event) => {
        if (isConsumedRef.current || timerRef.current != null) {
          event.preventDefault();
        }
      },
    }),
    [cancel, clearTimers, finish],
  );

  return { handlers, cancel };
};
