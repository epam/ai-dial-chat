import {
  CanvasWidthMode,
  resolveCanvasWidth as resolveWidth,
} from '@epam/ai-dial-chat-hooks/viewport-layout';
import {
  CONVERSATION_CANVAS_MIN_WIDTH,
  FILE_MANAGER_CANVAS_DEFAULT_MAX_WIDTH,
  FILE_MANAGER_CANVAS_MIN_WIDTH,
  FILE_MANAGER_CANVAS_WIDTH_RATIO,
  MIN_CONTENT_AREA_WIDTH,
  NAVIGATION_SIDEBAR_COLLAPSED_WIDTH,
  NAVIGATION_SIDEBAR_EXPANDED_WIDTH,
  SOURCES_PANEL_DEFAULT_WIDTH,
  SOURCES_PANEL_MIN_WIDTH,
} from '../constants/layout';
import { StorageKey } from '../types/storage-key';
import { getFromLocalStorage } from './local-storage';

/** Inputs for {@link resolveCanvasWidth}. */
interface ResolveCanvasWidthParams {
  /** Whether the current route is the file manager page. */
  isFileManagerRoute: boolean;
  /** Whether the viewport is in the mobile breakpoint, where the panel fills it. */
  isMobile: boolean;
  /** Current viewport width in pixels. */
  viewportWidth: number;
  /** Widest the panel may be, leaving the main content its minimum width. */
  maxWidth: number;
}

/** Initial and minimum width, in pixels, for the attachment canvas panel. */
interface CanvasWidth {
  /** Initial width. */
  defaultWidth: number;
  /** Minimum width; `undefined` keeps the canvas's own minimum. */
  minWidth: number | undefined;
}

/**
 * Picks the attachment canvas panel's initial and minimum width. A conversation
 * opens it at half the room the navigation sidebar leaves (`maxWidth` already
 * excludes the sidebar); the file manager page opens it narrower, about a third
 * of the viewport kept within its own bounds, so the grid beside it stays
 * usable. On mobile the panel fills the viewport.
 */
export const resolveCanvasWidth = ({
  isFileManagerRoute,
  ...params
}: ResolveCanvasWidthParams): CanvasWidth =>
  resolveWidth({
    ...params,
    mode: isFileManagerRoute
      ? CanvasWidthMode.BoundedPanel
      : CanvasWidthMode.Conversation,
    policy: {
      minWidth: FILE_MANAGER_CANVAS_MIN_WIDTH,
      defaultMaxWidth: FILE_MANAGER_CANVAS_DEFAULT_MAX_WIDTH,
      widthRatio: FILE_MANAGER_CANVAS_WIDTH_RATIO,
      minContentWidth: MIN_CONTENT_AREA_WIDTH,
    },
  });
/** Desktop navigation sidebar width in pixels for its expanded or collapsed state. */
export const getNavigationSidebarWidth = (isExpanded: boolean): number =>
  isExpanded
    ? NAVIGATION_SIDEBAR_EXPANDED_WIDTH
    : NAVIGATION_SIDEBAR_COLLAPSED_WIDTH;

/**
 * Width the conversation sources panel opens at: the width the user last
 * resized it to, kept within the panel's minimum and `maxWidth`.
 */
export const resolveSourcesPanelWidth = (
  storedWidth: number,
  maxWidth: number,
): number => Math.min(Math.max(storedWidth, SOURCES_PANEL_MIN_WIDTH), maxWidth);

/**
 * Reads the sources panel width the user last resized it to, or the panel's
 * default width when none is stored or the stored value is not a number.
 */
export const readStoredSourcesPanelWidth = (): number => {
  try {
    const stored: unknown = JSON.parse(
      getFromLocalStorage(StorageKey.ConversationSourcesWidth) || 'null',
    );
    return typeof stored === 'number' && Number.isFinite(stored)
      ? stored
      : SOURCES_PANEL_DEFAULT_WIDTH;
  } catch {
    return SOURCES_PANEL_DEFAULT_WIDTH;
  }
};

/** Inputs for {@link resolveCanvasHandOffWidth}. */
interface ResolveCanvasHandOffWidthParams {
  /** Width the user last resized the sources panel to. */
  sourcesPanelWidth: number;
  /** Widest the sources panel may be. */
  sourcesPanelMaxWidth: number;
  /** Narrowest the canvas may be; `undefined` means the conversation minimum. */
  canvasMinWidth: number | undefined;
  /** Widest the canvas may be. */
  canvasMaxWidth: number;
}

/**
 * Width the canvas opens at when it replaces the open sources panel: the width
 * the panel was shown at, so the right-hand column keeps the size the user
 * gave it, kept within the canvas's own bounds.
 */
export const resolveCanvasHandOffWidth = ({
  sourcesPanelWidth,
  sourcesPanelMaxWidth,
  canvasMinWidth = CONVERSATION_CANVAS_MIN_WIDTH,
  canvasMaxWidth,
}: ResolveCanvasHandOffWidthParams): number =>
  Math.min(
    Math.max(
      resolveSourcesPanelWidth(sourcesPanelWidth, sourcesPanelMaxWidth),
      canvasMinWidth,
    ),
    canvasMaxWidth,
  );
