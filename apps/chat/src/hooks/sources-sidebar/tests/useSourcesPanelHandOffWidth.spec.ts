import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StorageKey } from '../../../types/storage-key';
import { useSourcesPanelHandOffWidth } from '../useSourcesPanelHandOffWidth';

interface HookProps {
  isCanvasOpen: boolean;
  isSourcesPanelOpen: boolean;
}

const renderHandOff = (initialProps: HookProps) =>
  renderHook(
    ({ isCanvasOpen, isSourcesPanelOpen }: HookProps) =>
      useSourcesPanelHandOffWidth(isCanvasOpen, isSourcesPanelOpen),
    { initialProps },
  );

describe('useSourcesPanelHandOffWidth', () => {
  beforeEach(() => {
    localStorage.setItem(StorageKey.ConversationSourcesWidth, '814');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('returns nothing while the canvas is closed', () => {
    const { result } = renderHandOff({
      isCanvasOpen: false,
      isSourcesPanelOpen: true,
    });

    expect(result.current).toBeUndefined();
  });

  it('returns the panel width when the canvas replaces the panel in one update', () => {
    const { result, rerender } = renderHandOff({
      isCanvasOpen: false,
      isSourcesPanelOpen: true,
    });

    rerender({ isCanvasOpen: true, isSourcesPanelOpen: false });

    expect(result.current).toBe(814);
  });

  it('returns the panel width when the panel closes one update after the canvas opens', () => {
    const { result, rerender } = renderHandOff({
      isCanvasOpen: false,
      isSourcesPanelOpen: true,
    });

    rerender({ isCanvasOpen: true, isSourcesPanelOpen: true });
    rerender({ isCanvasOpen: true, isSourcesPanelOpen: false });

    expect(result.current).toBe(814);
  });

  it('keeps the width while the canvas stays open', () => {
    const { result, rerender } = renderHandOff({
      isCanvasOpen: false,
      isSourcesPanelOpen: true,
    });
    rerender({ isCanvasOpen: true, isSourcesPanelOpen: false });

    localStorage.setItem(StorageKey.ConversationSourcesWidth, '500');
    rerender({ isCanvasOpen: true, isSourcesPanelOpen: false });

    expect(result.current).toBe(814);
  });

  it('returns nothing when the canvas opens with the panel closed', () => {
    const { result, rerender } = renderHandOff({
      isCanvasOpen: false,
      isSourcesPanelOpen: true,
    });
    rerender({ isCanvasOpen: true, isSourcesPanelOpen: false });
    rerender({ isCanvasOpen: false, isSourcesPanelOpen: false });

    rerender({ isCanvasOpen: true, isSourcesPanelOpen: false });

    expect(result.current).toBeUndefined();
  });

  it('returns nothing when the user never resized the panel', () => {
    localStorage.removeItem(StorageKey.ConversationSourcesWidth);
    const { result, rerender } = renderHandOff({
      isCanvasOpen: false,
      isSourcesPanelOpen: true,
    });

    rerender({ isCanvasOpen: true, isSourcesPanelOpen: false });

    expect(result.current).toBeUndefined();
  });
});
