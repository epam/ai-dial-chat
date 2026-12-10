import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { FC } from 'react';

/** Text lines drawn in the placeholder; the kit asks for at least three. */
const SKELETON_LINE_COUNT = 6;

/** Props for ContentPreviewSkeleton. */
export interface ContentPreviewSkeletonProps {
  /** Timing class from `useSkeletonTiming`, so the lines hold the preview's height, invisibly, during the show delay, plus the caller's padding. */
  className?: string;
}

/**
 * Text-line placeholder for the Content tab while its body is fetched with
 * the item details, and for its file preview while a picked file loads. The
 * caller's always-mounted live region announces the loading state, so the
 * shimmer carries no `label`.
 */
export const ContentPreviewSkeleton: FC<ContentPreviewSkeletonProps> = ({
  className,
}) => (
  <SkeletonShimmer className={className}>
    <div className="flex flex-col gap-3">
      {Array.from({ length: SKELETON_LINE_COUNT }, (_, index) => (
        <Skeleton
          key={index}
          variant={SkeletonVariant.Text}
          width={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
          height={SKELETON_BAR_HEIGHT}
          tone={index % 2 === 0 ? SkeletonTone.Sunken : SkeletonTone.Base}
          className={SKELETON_BAR_CLASS_NAME}
        />
      ))}
    </div>
  </SkeletonShimmer>
);
