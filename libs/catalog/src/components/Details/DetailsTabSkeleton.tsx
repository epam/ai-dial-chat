import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { FC } from 'react';
import { DETAILS_PADDING_INLINE_CLASS } from '../../constants/catalog-layout';

/** Label/value groups drawn in the placeholder; the kit asks for at least three lines. */
const SKELETON_GROUP_COUNT = 4;

/** Props for DetailsTabSkeleton. */
export interface DetailsTabSkeletonProps {
  /** Timing class applied to the shimmer, so placeholders hold space during the delay. */
  className?: string;
}

/** Placeholder for the body of a details tab whose data is still being fetched. */
export const DetailsTabSkeleton: FC<DetailsTabSkeletonProps> = ({
  className,
}) => (
  <SkeletonShimmer
    className={mergeClasses(
      'flex flex-col gap-4 py-4',
      DETAILS_PADDING_INLINE_CLASS,
      className,
    )}
  >
    {Array.from({ length: SKELETON_GROUP_COUNT }, (_, index) => (
      <div key={index} className="flex flex-col gap-3">
        <Skeleton
          variant={SkeletonVariant.Text}
          width={SKELETON_SHORT_BAR_WIDTH}
          height={SKELETON_BAR_HEIGHT}
          tone={SkeletonTone.Sunken}
          className={SKELETON_BAR_CLASS_NAME}
        />
        <Skeleton
          variant={SkeletonVariant.Text}
          width={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
          height={SKELETON_BAR_HEIGHT}
          tone={SkeletonTone.Base}
          className={SKELETON_BAR_CLASS_NAME}
        />
      </div>
    ))}
  </SkeletonShimmer>
);
