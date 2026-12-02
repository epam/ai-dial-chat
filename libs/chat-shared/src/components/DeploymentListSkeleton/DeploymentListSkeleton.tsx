import {
  SKELETON_BAR_WIDTHS,
  SkeletonListRow,
  SkeletonShimmer,
  SkeletonTone,
} from '@epam/ai-dial-ui-kit';
import { FC } from 'react';
import { mergeClasses } from '../../utils/merge-class';

/** Placeholder rows drawn; the kit asks for at least three. */
const SKELETON_ROW_COUNT = 4;

/** Props for DeploymentListSkeleton. */
export interface DeploymentListSkeletonProps {
  /** Text announced while the rows are shown; pass it only once the skeleton is visible, and omit it when the host announces loading. */
  loadingLabel?: string;
  /** Additional classes merged over the wrapper's defaults. */
  className?: string;
}

/** Placeholder icon, name and version rows for the model/agent picker list while its data or code loads. */
export const DeploymentListSkeleton: FC<DeploymentListSkeletonProps> = ({
  loadingLabel,
  className,
}) => (
  <SkeletonShimmer
    label={loadingLabel}
    className={mergeClasses('flex flex-col gap-4 px-3 py-3', className)}
  >
    {Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => (
      <SkeletonListRow
        key={index}
        textWidth={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
        textTone={index % 2 === 0 ? SkeletonTone.Sunken : SkeletonTone.Base}
        showSecondaryLine
      />
    ))}
  </SkeletonShimmer>
);
