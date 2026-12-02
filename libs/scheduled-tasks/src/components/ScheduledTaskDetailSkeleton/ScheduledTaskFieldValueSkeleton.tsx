import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';

/** Props for `ScheduledTaskFieldValueSkeleton`. */
export interface ScheduledTaskFieldValueSkeletonProps {
  /** Text announced by the shimmer's status region; omit it during the timing delay. */
  label?: string;
  /** The `placeholderClassName` of `useSkeletonTiming`, so the value holds the space during its delay. */
  className?: string;
}

/** Placeholder bar standing in for one field value whose display name is still resolving; the field label stays real. */
export const ScheduledTaskFieldValueSkeleton: FC<
  ScheduledTaskFieldValueSkeletonProps
> = ({ label, className }) => (
  <SkeletonShimmer label={label} className={mergeClasses('min-w-0', className)}>
    <Skeleton
      variant={SkeletonVariant.Text}
      width={SKELETON_BAR_WIDTHS[0]}
      height={SKELETON_BAR_HEIGHT}
      tone={SkeletonTone.Sunken}
      className={SKELETON_BAR_CLASS_NAME}
    />
  </SkeletonShimmer>
);
