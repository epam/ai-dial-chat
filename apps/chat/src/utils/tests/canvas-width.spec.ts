import { afterEach, describe, expect, it } from 'vitest';
import { StorageKey } from '../../types/storage-key';
import {
  getNavigationSidebarWidth,
  readStoredSourcesPanelWidth,
  resolveCanvasHandOffWidth,
  resolveCanvasWidth,
  resolveSourcesPanelWidth,
} from '../canvas-width';

const fileManager = (viewportWidth: number, maxWidth = viewportWidth - 400) =>
  resolveCanvasWidth({
    isFileManagerRoute: true,
    isMobile: false,
    viewportWidth,
    maxWidth,
  });

describe('resolveCanvasWidth', () => {
  describe('file manager route', () => {
    it.each([
      [
        'opens at a third of a typical viewport',
        { viewportWidth: 1440, expected: 475 },
      ],
      [
        'never opens narrower than 400 px',
        { viewportWidth: 1000, expected: 400 },
      ],
      ['never opens wider than 640 px', { viewportWidth: 2560, expected: 640 }],
    ])('%s', (_name, { viewportWidth, expected }) => {
      expect(fileManager(viewportWidth).defaultWidth).toBe(expected);
    });

    it('stays within the maximum width the main content allows', () => {
      expect(fileManager(1440, 300).defaultWidth).toBe(300);
    });

    it('allows resizing down to 400 px', () => {
      expect(fileManager(1440).minWidth).toBe(400);
    });
  });

  describe('conversation routes', () => {
    it('opens at half the viewport and keeps the canvas minimum', () => {
      expect(
        resolveCanvasWidth({
          isFileManagerRoute: false,
          isMobile: false,
          viewportWidth: 1440,
          maxWidth: 1040,
        }),
      ).toEqual({ defaultWidth: 720, minWidth: undefined });
    });

    it('stays within the maximum width', () => {
      expect(
        resolveCanvasWidth({
          isFileManagerRoute: false,
          isMobile: false,
          viewportWidth: 1440,
          maxWidth: 500,
        }).defaultWidth,
      ).toBe(450);
    });
  });

  describe('mobile', () => {
    it('fills the viewport on every route', () => {
      for (const isFileManagerRoute of [true, false]) {
        expect(
          resolveCanvasWidth({
            isFileManagerRoute,
            isMobile: true,
            viewportWidth: 390,
            maxWidth: 0,
          }).defaultWidth,
        ).toBe(390);
      }
    });
  });
});

describe('getNavigationSidebarWidth', () => {
  it('returns the expanded column width', () => {
    expect(getNavigationSidebarWidth(true)).toBe(336);
  });

  it('returns the collapsed rail width', () => {
    expect(getNavigationSidebarWidth(false)).toBe(72);
  });
});

describe('resolveSourcesPanelWidth', () => {
  it.each([
    ['keeps a width within the bounds', { stored: 500, expected: 500 }],
    ['never goes below the panel minimum', { stored: 100, expected: 312 }],
    ['never goes above the maximum', { stored: 2000, expected: 1000 }],
  ])('%s', (_name, { stored, expected }) => {
    expect(resolveSourcesPanelWidth(stored, 1000)).toBe(expected);
  });
});

describe('readStoredSourcesPanelWidth', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('returns the width the user resized the panel to', () => {
    localStorage.setItem(StorageKey.ConversationSourcesWidth, '640');

    expect(readStoredSourcesPanelWidth()).toBe(640);
  });

  it.each([
    ['nothing is stored', null],
    ['the stored value is not JSON', '{'],
    ['the stored value is not a number', '"wide"'],
  ])('returns the default width when %s', (_name, stored) => {
    if (stored != null) {
      localStorage.setItem(StorageKey.ConversationSourcesWidth, stored);
    }

    expect(readStoredSourcesPanelWidth()).toBe(360);
  });
});

describe('resolveCanvasHandOffWidth', () => {
  const handOff = (sourcesPanelWidth: number, canvasMinWidth?: number) =>
    resolveCanvasHandOffWidth({
      sourcesPanelWidth,
      sourcesPanelMaxWidth: 1200,
      canvasMinWidth,
      canvasMaxWidth: 900,
    });

  it('opens the canvas at the width of the sources panel', () => {
    expect(handOff(814)).toBe(814);
  });

  it('never opens narrower than the conversation canvas minimum', () => {
    expect(handOff(400)).toBe(600);
  });

  it('honours a route-specific canvas minimum', () => {
    expect(handOff(450, 400)).toBe(450);
  });

  it('never opens wider than the canvas maximum', () => {
    expect(handOff(1100)).toBe(900);
  });
});
