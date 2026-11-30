import { mergeClasses } from '../../utils/merge-class';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_CIRCLE_SIZE_LIST,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { FC } from 'react';

/** Placeholder rows drawn; the kit asks for at least three. */
const SKELETON_ROW_COUNT = 4;

/** Props for DeploymentListSkeleton. */
export interface DeploymentListSkeletonProps {
  /** Text announced while the rows are shown. Default: 'Loading…'. */
  loadingLabel?: string;
  /** Additional classes merged over the wrapper's defaults. */
  className?: string;
}

/** Placeholder rows (icon, name, version) for the model/agent picker list while its data or code loads. */
export const DeploymentListSkeleton: FC<DeploymentListSkeletonProps> = ({
  loadingLabel = 'Loading…',
  className,
}) => (
  <SkeletonShimmer
    label={loadingLabel}
    className={mergeClasses('flex flex-col gap-4 px-3 py-3', className)}
  >
    {Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => (
      <div key={index} className="flex items-center gap-3">
        <Skeleton
          variant={SkeletonVariant.Circular}
          width={SKELETON_CIRCLE_SIZE_LIST}
          height={SKELETON_CIRCLE_SIZE_LIST}
          tone={SkeletonTone.Sunken}
          className="shrink-0"
        />
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Skeleton
            variant={SkeletonVariant.Text}
            width={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
            height={SKELETON_BAR_HEIGHT}
            tone={SkeletonTone.Sunken}
            className={SKELETON_BAR_CLASS_NAME}
          />
          <Skeleton
            variant={SkeletonVariant.Text}
            width={SKELETON_SHORT_BAR_WIDTH / 3}
            height={SKELETON_BAR_HEIGHT}
            tone={SkeletonTone.Base}
            className={SKELETON_BAR_CLASS_NAME}
          />
        </div>
      </div>
    ))}
  </SkeletonShimmer>
);
