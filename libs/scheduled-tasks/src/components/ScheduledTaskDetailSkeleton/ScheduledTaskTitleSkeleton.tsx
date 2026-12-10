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

/** Props for `ScheduledTaskTitleSkeleton`. */
export interface ScheduledTaskTitleSkeletonProps {
  /** Typography class of the real title; its line height sets the slot's minimum height to one title line. */
  titleClassName: string;
  /** The `placeholderClassName` of `useSkeletonTiming`. */
  className?: string;
}

/** Placeholder bar standing in for the task title while the task loads; it fills the title slot it is given. */
export const ScheduledTaskTitleSkeleton: FC<
  ScheduledTaskTitleSkeletonProps
> = ({ titleClassName, className }) => (
  <SkeletonShimmer
    className={mergeClasses(
      'flex min-h-lh w-full max-w-full min-w-0 items-center',
      titleClassName,
      className,
    )}
  >
    {/* A title is one dark bar: the shortest kit width of the slot, which the view sizes to the title's width cap. */}
    <Skeleton
      variant={SkeletonVariant.Text}
      width={SKELETON_BAR_WIDTHS[0]}
      height={SKELETON_BAR_HEIGHT}
      tone={SkeletonTone.Sunken}
      className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full min-w-0')}
    />
  </SkeletonShimmer>
);
