import { useCallback, useState } from 'react';

/** Result of {@link usePreviewSkeletonAnnouncement}. */
export interface PreviewSkeletonAnnouncement {
  /** Whether any tile of the list has its preview skeleton drawn. */
  hasDrawnPreviewSkeleton: boolean;
  /** Pass to every `AttachmentCard` of the list as `onPreviewSkeletonChange`; stable. */
  handlePreviewSkeletonChange: (id: string, isShown: boolean) => void;
}

/**
 * Collects the image tiles of one list whose preview skeleton is drawn, so
 * the list announces its images' loading once, from one always-mounted
 * status region, instead of every tile announcing its own: a conversation
 * opened with many images would otherwise queue one announcement per tile.
 */
export const usePreviewSkeletonAnnouncement =
  (): PreviewSkeletonAnnouncement => {
    const [drawnIds, setDrawnIds] = useState<ReadonlySet<string>>(
      () => new Set(),
    );
    const handlePreviewSkeletonChange = useCallback(
      (id: string, isShown: boolean) => {
        setDrawnIds((previous) => {
          if (previous.has(id) === isShown) return previous;
          const next = new Set(previous);
          if (isShown) next.add(id);
          else next.delete(id);
          return next;
        });
      },
      [],
    );
    return {
      hasDrawnPreviewSkeleton: drawnIds.size > 0,
      handlePreviewSkeletonChange,
    };
  };
