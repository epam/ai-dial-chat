import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  CardShell,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { type FC } from 'react';
import type { ScheduledTaskCardSkeletonProps } from '../../models/scheduled-task-card-skeleton-props';
import styles from './ScheduledTaskCardSkeleton.module.scss';

/* A description is a two-line paragraph: a full line, then the kit's middle width. */
const DESCRIPTION_LINE_WIDTHS = [
  SKELETON_BAR_WIDTHS[2],
  SKELETON_BAR_WIDTHS[1],
];

/**
 * A card-shaped placeholder for a scheduled task card while the cards load.
 */
export const ScheduledTaskCardSkeleton: FC<ScheduledTaskCardSkeletonProps> = ({
  index = 0,
  className,
}) => (
  /* The bars are static on their own: the loading region's one `SkeletonShimmer` moves them. */
  <CardShell
    aria-hidden
    className={mergeClasses(
      'h-(--st-card-height,232px)',
      styles.card,
      className,
    )}
  >
    <Skeleton
      variant={SkeletonVariant.Text}
      width={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
      height={SKELETON_BAR_HEIGHT}
      tone={SkeletonTone.Sunken}
      active={false}
      className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'shrink-0')}
    />

    <div className="flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden">
      {DESCRIPTION_LINE_WIDTHS.map((width) => (
        <Skeleton
          key={width}
          variant={SkeletonVariant.Text}
          width={width}
          height={SKELETON_BAR_HEIGHT}
          tone={SkeletonTone.Base}
          active={false}
          className={SKELETON_BAR_CLASS_NAME}
        />
      ))}
    </div>

    {/* The status line sits at the card's foot, in the real card's 28px pill row. */}
    <div className="mt-auto flex min-h-[28px] shrink-0 items-center">
      <Skeleton
        variant={SkeletonVariant.Text}
        width={SKELETON_SHORT_BAR_WIDTH}
        height={SKELETON_BAR_HEIGHT}
        tone={SkeletonTone.Base}
        active={false}
        className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full')}
      />
    </div>
  </CardShell>
);
