import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import { getFieldValueLineWidth } from '../../utils/skeleton';

/** Props for `ScheduledTaskFieldsSkeleton`. */
export interface ScheduledTaskFieldsSkeletonProps {
  /** Number of label-and-value fields. Defaults to `1`. */
  fieldCount?: number;
  /** Number of value lines under each field label. Defaults to `1`. */
  linesPerField?: number;
  /** The `placeholderClassName` of `useSkeletonTiming`, so the fields hold the space during its delay. */
  className?: string;
}

/** Placeholder field list (a short label bar over one or more value bars) under one shimmer. Value lines alternate `Sunken` and `Base`, starting dark. */
export const ScheduledTaskFieldsSkeleton: FC<
  ScheduledTaskFieldsSkeletonProps
> = ({ fieldCount = 1, linesPerField = 1, className }) => (
  <SkeletonShimmer
    className={mergeClasses('flex min-w-0 flex-col gap-5', className)}
  >
    {Array.from({ length: fieldCount }, (_, fieldIndex) => (
      <div key={fieldIndex} className="flex min-w-0 flex-col gap-2">
        <Skeleton
          variant={SkeletonVariant.Text}
          width={SKELETON_SHORT_BAR_WIDTH}
          height={SKELETON_BAR_HEIGHT}
          tone={SkeletonTone.Base}
          className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full')}
        />
        {Array.from({ length: linesPerField }, (_, lineIndex) => (
          <Skeleton
            key={lineIndex}
            variant={SkeletonVariant.Text}
            width={getFieldValueLineWidth(fieldIndex, lineIndex, linesPerField)}
            height={SKELETON_BAR_HEIGHT}
            tone={lineIndex % 2 === 0 ? SkeletonTone.Sunken : SkeletonTone.Base}
            className={SKELETON_BAR_CLASS_NAME}
          />
        ))}
      </div>
    ))}
  </SkeletonShimmer>
);
