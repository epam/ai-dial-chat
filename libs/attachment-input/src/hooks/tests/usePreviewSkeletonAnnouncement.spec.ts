import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { usePreviewSkeletonAnnouncement } from '../usePreviewSkeletonAnnouncement';

describe('usePreviewSkeletonAnnouncement', () => {
  it('reports a drawn skeleton until every tile that drew one has withdrawn it', () => {
    const { result } = renderHook(() => usePreviewSkeletonAnnouncement());
    expect(result.current.hasDrawnPreviewSkeleton).toBe(false);

    act(() => {
      result.current.handlePreviewSkeletonChange('a', true);
      result.current.handlePreviewSkeletonChange('b', true);
    });
    expect(result.current.hasDrawnPreviewSkeleton).toBe(true);

    act(() => result.current.handlePreviewSkeletonChange('a', false));
    expect(result.current.hasDrawnPreviewSkeleton).toBe(true);

    act(() => result.current.handlePreviewSkeletonChange('b', false));
    expect(result.current.hasDrawnPreviewSkeleton).toBe(false);
  });

  it('keeps a stable callback', () => {
    const { result, rerender } = renderHook(() =>
      usePreviewSkeletonAnnouncement(),
    );
    const first = result.current.handlePreviewSkeletonChange;
    rerender();
    expect(result.current.handlePreviewSkeletonChange).toBe(first);
  });
});
