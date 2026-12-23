import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ConditionalResizableContainer,
  GhostIconButton,
  ResizableContainerSide,
} from '@epam/ai-dial-ui-kit';
import { IconX } from '@tabler/icons-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FC,
} from 'react';
import { SIDEBAR_CLASS } from '../../constants/public-class-names';
import { type SidebarPanelProps } from '../../models/panel-props';
import { SidebarOrientation } from '../../types/orientation';
import { resolvePanelWidth } from '../../utils/panel-width';
import { Header } from '../Header/Header';
import styles from './SidebarPanel.module.scss';

/** Collapsible, optionally resizable side panel with a header bar, used as the shell for sidebar content. */
export const SidebarPanel: FC<SidebarPanelProps> = ({
  isOpen,
  orientation,
  title,
  leftActions,
  rightActions,
  onClose,
  labels,
  children,
  styles: panelStyles,
  resizable,
  isResizeLocked = false,
  isOverlay = false,
  isBoundedOverlay = false,
  defaultWidth = 360,
  minWidth = 280,
  maxWidth = 600,
  onResizeStop,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const focusReturnRef = useRef<HTMLElement | null>(null);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [isRtl, setIsRtl] = useState(false);
  useEffect(() => {
    if (!isBoundedOverlay) return;
    const parent = wrapperRef.current?.parentElement;
    const updateWidth = () => {
      const viewport = document.documentElement.clientWidth;
      if (wrapperRef.current)
        setIsRtl(getComputedStyle(wrapperRef.current).direction === 'rtl');
      setAvailableWidth(Math.min(parent?.clientWidth || viewport, viewport));
    };
    updateWidth();
    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(updateWidth)
        : undefined;
    if (parent) observer?.observe(parent);
    const directionObserver = new MutationObserver(updateWidth);
    let ancestor: HTMLElement | null = parent ?? null;
    while (ancestor) {
      directionObserver.observe(ancestor, {
        attributes: true,
        attributeFilter: ['dir', 'class', 'style'],
      });
      ancestor = ancestor.parentElement;
    }
    window.addEventListener('resize', updateWidth);
    return () => {
      observer?.disconnect();
      directionObserver.disconnect();
      window.removeEventListener('resize', updateWidth);
    };
  }, [isBoundedOverlay]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const wrapper = wrapperRef.current;
    if (
      document.activeElement instanceof HTMLElement &&
      !wrapper?.contains(document.activeElement) &&
      document.activeElement !== document.body
    ) {
      focusReturnRef.current = document.activeElement;
    }
    return () => {
      if (
        isBoundedOverlay &&
        (wrapper?.contains(document.activeElement) ||
          document.activeElement === document.body)
      ) {
        focusReturnRef.current?.focus();
      }
    };
  }, [isOpen, isBoundedOverlay]);
  const handleClose = useCallback(() => {
    if (isBoundedOverlay) focusReturnRef.current?.focus();
    onClose?.();
  }, [isBoundedOverlay, onClose]);
  useEffect(() => {
    if (!isBoundedOverlay || !isOpen) return;
    const wrapper = wrapperRef.current;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.stopPropagation();
        handleClose();
      }
    };
    wrapper?.addEventListener('keydown', handleKeyDown);
    return () => wrapper?.removeEventListener('keydown', handleKeyDown);
  }, [isBoundedOverlay, isOpen, handleClose]);
  const {
    colors,
    typography,
    bodyClassName,
    cssVars,
    titleClassName,
    className,
    headerClassName,
    headerActionsClassName,
  } = panelStyles ?? {};

  const panelCssVars = useMemo(
    () =>
      buildCssVars({
        '--sb-bg': colors?.background,
        '--sb-border': colors?.border,
        '--sb-text': colors?.text,
        '--sb-resize-handler': colors?.resizeHandler,
      }),
    [colors],
  );

  /*
   * Track actual panel width so the closing animation matches the real size,
   * not the defaultWidth prop (relevant when the panel has been resized).
   */
  const currentWidthRef = useRef(defaultWidth);
  const [animationMaxWidth, setAnimationMaxWidth] = useState(
    isOpen ? defaultWidth : 0,
  );

  /*
   * Suppress the width transition while the user is actively dragging so the
   * outer div tracks the inner re-resizable element without lag.  The
   * transition is still applied for the open/close animation.
   */
  const [isResizing, setIsResizing] = useState(false);

  /*
   * Crossing a breakpoint swaps a closed panel between a zero-width column and
   * an off-screen overlay. Animating that swap slid the closed panel across the
   * screen, so the transition stays off from the commit that changes the mode
   * until two frames later: only opening and closing animate.
   */
  const previousModeRef = useRef({ isOverlay, isBoundedOverlay });
  const [isModeSwitching, setIsModeSwitching] = useState(false);
  useLayoutEffect(() => {
    const previousMode = previousModeRef.current;
    if (
      previousMode.isOverlay !== isOverlay ||
      previousMode.isBoundedOverlay !== isBoundedOverlay
    ) {
      previousModeRef.current = { isOverlay, isBoundedOverlay };
      setIsModeSwitching(true);
    }
    let innerFrame = 0;
    const outerFrame = requestAnimationFrame(() => {
      innerFrame = requestAnimationFrame(() => setIsModeSwitching(false));
    });
    return () => {
      cancelAnimationFrame(outerFrame);
      cancelAnimationFrame(innerFrame);
    };
  }, [isOverlay, isBoundedOverlay]);

  /*
   * Stores the user's manually chosen width together with the defaultWidth it
   * was set for. On breakpoint crossing the stored width is restored only when
   * defaultWidth returns to the same value (e.g. desktop→mobile→desktop
   * brings back the desktop custom size). Cleared on panel close.
   */
  const userChosenWidthRef = useRef<{
    forDefault: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setAnimationMaxWidth(defaultWidth);
      currentWidthRef.current = defaultWidth;
      setIsResizing(false);
      userChosenWidthRef.current = null;
    } else {
      const stored = userChosenWidthRef.current;
      const targetWidth =
        stored?.forDefault === defaultWidth ? stored.width : defaultWidth;
      setAnimationMaxWidth(targetWidth);
      currentWidthRef.current = targetWidth;
    }
  }, [isOpen, defaultWidth]);

  const clampWidth = useCallback(
    (width: number) =>
      isBoundedOverlay
        ? resolvePanelWidth(width, minWidth, maxWidth, availableWidth).width
        : width,
    [isBoundedOverlay, minWidth, maxWidth, availableWidth],
  );
  const handleResize = useCallback(
    (width: number) => {
      setIsResizing(true);
      setAnimationMaxWidth(clampWidth(width));
    },
    [clampWidth],
  );

  const handleResizeStop = useCallback(
    (nextWidth: number) => {
      const width = clampWidth(nextWidth);
      userChosenWidthRef.current = { forDefault: defaultWidth, width };
      currentWidthRef.current = width;
      setAnimationMaxWidth(width);
      setIsResizing(false);
      onResizeStop?.(width);
    },
    [defaultWidth, onResizeStop, clampWidth],
  );

  const panelWidth = isOpen ? animationMaxWidth || currentWidthRef.current : 0;
  const boundedSize = resolvePanelWidth(
    animationMaxWidth || currentWidthRef.current,
    minWidth,
    maxWidth,
    availableWidth,
  );

  /*
   * Check if the className contains w-full to allow full-width override.
   * When w-full is present, don't set inline width so the class takes effect.
   */
  const hasFullWidthClass = className?.includes('w-full');

  /*
   * An overlay panel keeps its full size in both states and only moves, so no
   * inline width may be applied - a width animating towards 0 would reflow the
   * header actions and the list rows on every frame of the transition.
   */
  const shouldSetInlineWidth = !isOverlay && !hasFullWidthClass;

  /*
   * Resting positions of an overlay panel. A closed one leaves through the edge
   * it is anchored to, which flips with the writing direction; the open state
   * declares translate-x-0 explicitly so a transform is present in both states
   * and the browser has two transform lists to interpolate between.
   */
  const getOverlayTransformClass = () => {
    if (isOpen) {
      return 'translate-x-0';
    }
    return orientation === SidebarOrientation.Left
      ? 'ltr:-translate-x-full rtl:translate-x-full'
      : 'ltr:translate-x-full rtl:-translate-x-full';
  };

  /*
   * Only one property animates per mode, so the transition-property utility
   * is never left unset - the CSS default (`all`) would otherwise animate
   * every computed change, including the ones a resize drag makes per frame.
   */
  const getTransitionClass = () => {
    if (isModeSwitching) {
      return 'transition-none';
    }
    if (isOverlay || isBoundedOverlay) {
      return 'transition-transform duration-200 ease-in-out motion-reduce:transition-none';
    }
    if (isResizing) {
      return undefined;
    }
    return 'transition-[width] duration-200 ease-in-out motion-reduce:transition-none';
  };

  /*
   * A Left-anchored panel sits next to the navigation rail with no divider
   * of its own on that edge; add one (reusing the same --sb-border /
   * --stroke-tertiary token the wrapper's border-color already resolves to)
   * once the panel is open, so the rail and the panel read as two distinct
   * surfaces. The panel's other edge (facing the main content) stays
   * divider-less.
   */
  const navDividerClass =
    orientation === SidebarOrientation.Left && isOpen ? 'border-s' : undefined;
  const resizableSide =
    (orientation === SidebarOrientation.Right) !== (isBoundedOverlay && isRtl)
      ? ResizableContainerSide.Left
      : ResizableContainerSide.Right;
  const closeButton = onClose ? (
    <GhostIconButton
      icon={
        <IconX
          size={DIAL_ICON_SIZE.LG}
          stroke={DIAL_KIT_ICON_STROKE}
          aria-hidden
        />
      }
      aria-label={labels.closeLabel}
      tooltipProps={{ tooltip: labels.closeLabel }}
      onClick={handleClose}
    />
  ) : null;

  const resolveWrapperStyle = () => {
    if (isBoundedOverlay) return { width: boundedSize.width };
    return shouldSetInlineWidth ? { width: panelWidth } : undefined;
  };
  const resolveResizableWidth = () => {
    if (isBoundedOverlay) return boundedSize.width;
    return isOpen ? animationMaxWidth || currentWidthRef.current : undefined;
  };

  return (
    <div
      ref={wrapperRef}
      inert={isBoundedOverlay && !isOpen}
      style={resolveWrapperStyle()}
      className={mergeClasses(
        'h-full shrink-0 gap-3 overflow-hidden shadow-sm',
        orientation === SidebarOrientation.Left &&
          '[clip-path:inset(-24px_-24px_-24px_0)] rtl:[clip-path:inset(-24px_0_-24px_-24px)]',
        getTransitionClass(),
        /*
         * The stacking context has to outlive the close transition. Tying it to
         * isOpen dropped the panel a layer the moment the animation started, so
         * the main content painted over the still-visible panel for its whole
         * duration.
         */
        'relative z-50',
        className,
        /*
         * Applied after className so an overlay panel keeps its full width in
         * both states: it slides out of view instead of collapsing in place.
         */
        isOverlay && mergeClasses('w-full', getOverlayTransformClass()),
        isBoundedOverlay &&
          mergeClasses(
            'absolute inset-y-0 inset-e-0 overflow-visible',
            getOverlayTransformClass(),
            !isOpen && 'pointer-events-none',
          ),
        styles.panel,
      )}
    >
      {/*
       * keepMounted holds the wrapper while the resize is locked, so locking
       * and unlocking never remount the panel content.
       */}
      <ConditionalResizableContainer
        enabled={(resizable ?? false) && isOpen && !isResizeLocked}
        keepMounted={(resizable ?? false) && isOpen}
        side={resizableSide}
        ariaLabel={labels.resizeLabel ?? 'Resize panel'}
        width={resolveResizableWidth()}
        defaultWidth={isBoundedOverlay ? boundedSize.width : defaultWidth}
        minWidth={isBoundedOverlay ? boundedSize.minWidth : minWidth}
        maxWidth={isBoundedOverlay ? boundedSize.maxWidth : maxWidth}
        resizeHandlerClassName={styles.resizeHandler}
        onResizeStop={handleResizeStop}
        onResize={handleResize}
      >
        <aside
          role="complementary"
          aria-label={labels.ariaLabel}
          inert={!isOpen}
          style={{ ...cssVars, ...panelCssVars }}
          className={mergeClasses(
            styles.wrapper,
            'flex h-full w-full flex-col gap-3',
            navDividerClass,
            typography?.fontClassName,
            SIDEBAR_CLASS.aside,
          )}
        >
          <Header
            title={title}
            className={headerClassName}
            actionsClassName={headerActionsClassName}
            titleClassName={titleClassName}
            leftActions={leftActions}
            rightActions={
              <>
                {rightActions}
                {closeButton}
              </>
            }
          />
          <div
            className={mergeClasses(
              'flex-1 overflow-y-auto p-4 pt-0',
              bodyClassName,
            )}
          >
            {children}
          </div>
        </aside>
      </ConditionalResizableContainer>
    </div>
  );
};
