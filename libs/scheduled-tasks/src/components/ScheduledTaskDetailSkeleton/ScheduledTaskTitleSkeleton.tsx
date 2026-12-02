import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';

/* A title is a single dark bar, wide enough to read as a task name. */
const TITLE_BAR_WIDTH = 240;

/** Props for `ScheduledTaskTitleSkeleton`. */
export interface ScheduledTaskTitleSkeletonProps {
  /** Typography class of the real title; its line height sets the slot's minimum height to one title line. */
  titleClassName: string;
  /** Classes from the view: the title width cap, the desktop copy's visibility class, and the `placeholderClassName` of `useSkeletonTiming`. */
  className?: string;
}

/** Placeholder bar standing in for the task title while the task loads. */
export const ScheduledTaskTitleSkeleton: FC<
  ScheduledTaskTitleSkeletonProps
> = ({ titleClassName, className }) => (
  <SkeletonShimmer
    className={mergeClasses(
      'flex min-h-lh max-w-full min-w-0 items-center',
      titleClassName,
      className,
    )}
  >
    <Skeleton
      variant={SkeletonVariant.Text}
      width={TITLE_BAR_WIDTH}
      height={SKELETON_BAR_HEIGHT}
      tone={SkeletonTone.Sunken}
      className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full min-w-0')}
    />
  </SkeletonShimmer>
);
