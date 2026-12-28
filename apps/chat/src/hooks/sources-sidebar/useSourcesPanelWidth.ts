import { usePanelMaxWidth } from '@epam/ai-dial-chat-hooks/viewport-layout';
import { useIsTablet } from '@epam/ai-dial-chat-shared';
import { useSyncExternalStore } from 'react';
import { MIN_CONTENT_AREA_WIDTH } from '../../constants/layout';
import { StorageKey } from '../../types/storage-key';

/* A bounded tablet overlay keeps a 32 px gutter; a desktop panel keeps the minimum chat area. */
const TABLET_PANEL_GUTTER = 32;

const listeners = new Set<() => void>();
/* Set only while writing to storage fails, so the resized width survives in memory. */
let unsavedWidth: number | undefined;

/**
 * Decodes a stored sources panel width: a finite number, or a numeric string
 * (`"900"`); anything else, or no value, is `undefined`.
 */
export const decodeSourcesPanelWidth = (
  raw: string | null,
): number | undefined => {
  if (raw == null) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    const width =
      typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
    return typeof width === 'number' && Number.isFinite(width)
      ? width
      : undefined;
  } catch {
    return undefined;
  }
};

/**
 * Reads the width the user last resized the sources panel to, or `undefined`
 * when they never resized it: the panel writes only on resize, never its
 * default.
 */
export const readSourcesPanelWidth = (): number | undefined => {
  if (unsavedWidth != null) return unsavedWidth;
  try {
    return decodeSourcesPanelWidth(
      localStorage.getItem(StorageKey.ConversationSourcesWidth),
    );
  } catch {
    return undefined;
  }
};

const writeSourcesPanelWidth = (width: number): void => {
  try {
    localStorage.setItem(
      StorageKey.ConversationSourcesWidth,
      JSON.stringify(width),
    );
    unsavedWidth = undefined;
  } catch {
    unsavedWidth = width;
  }
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * The width the user gave the sources panel, shared by the panel and the
 * canvas that replaces it, and its setter. `undefined` until the user resizes
 * the panel. A write that storage rejects is kept in memory.
 */
export const useSourcesPanelWidth = (): [
  number | undefined,
  (width: number) => void,
] => [
  useSyncExternalStore(subscribe, readSourcesPanelWidth),
  writeSourcesPanelWidth,
];

/** Widest the sources panel may be at the current viewport. */
export const useSourcesPanelMaxWidth = (): number => {
  const isTablet = useIsTablet();
  return usePanelMaxWidth(
    isTablet ? TABLET_PANEL_GUTTER : MIN_CONTENT_AREA_WIDTH,
  );
};
