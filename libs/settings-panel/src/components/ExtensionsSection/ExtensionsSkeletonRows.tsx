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
import {
  EXTENSIONS_AVATAR_SIZE,
  EXTENSIONS_GRID_COLUMNS,
} from './ExtensionServiceRow';
import styles from './ExtensionsSection.module.scss';

/** Props for `ExtensionsSkeletonRows`. */
export interface ExtensionsSkeletonRowsProps {
  /** Number of placeholder rows. */
  rowCount: number;
  /** Text announced by the shimmer's status region; omit it during the timing delay. */
  label?: string;
  /** The `placeholderClassName` of `useSkeletonTiming`, so the rows hold the space during its delay. */
  className?: string;
}

/** Placeholder service rows (avatar circle, name bar, two description bars) under one shimmer. */
export const ExtensionsSkeletonRows: FC<ExtensionsSkeletonRowsProps> = ({
  rowCount,
  label,
  className,
}) => (
  <SkeletonShimmer label={label} className={className}>
    {Array.from({ length: rowCount }, (_, index) => (
      <div
        key={index}
        className={mergeClasses(
          'grid grid-cols-1 gap-2 px-4 py-3 desktop:min-h-16 desktop:items-center desktop:gap-4 desktop:px-6',
          EXTENSIONS_GRID_COLUMNS,
          styles.row,
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <Skeleton
            variant={SkeletonVariant.Circular}
            width={EXTENSIONS_AVATAR_SIZE}
            height={EXTENSIONS_AVATAR_SIZE}
            tone={SkeletonTone.Sunken}
            className="shrink-0"
          />
          {/* Name widths cycle the kit scale and the rows alternate dark and light, so several rows read like text. */}
          <Skeleton
            variant={SkeletonVariant.Text}
            width={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
            height={SKELETON_BAR_HEIGHT}
            tone={index % 2 === 0 ? SkeletonTone.Sunken : SkeletonTone.Base}
            className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'min-w-0')}
          />
        </div>
        {/* A description is a full-width line, then the kit scale's middle width (index 1 of the three it has). */}
        <div className="flex min-w-0 flex-col gap-2">
          <Skeleton
            variant={SkeletonVariant.Text}
            width="100%"
            height={SKELETON_BAR_HEIGHT}
            tone={SkeletonTone.Base}
            className={SKELETON_BAR_CLASS_NAME}
          />
          <Skeleton
            variant={SkeletonVariant.Text}
            width={SKELETON_BAR_WIDTHS[1]}
            height={SKELETON_BAR_HEIGHT}
            tone={SkeletonTone.Base}
            className={SKELETON_BAR_CLASS_NAME}
          />
        </div>
        {/* The action cell stays empty: controls never load. */}
        <div />
      </div>
    ))}
  </SkeletonShimmer>
);
