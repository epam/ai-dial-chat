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
import { TEXT_SKELETON_LINE_COUNT } from '../../constants/canvas-loading-skeleton';
import { CanvasSkeletonKind } from '../../types/attachment-canvas';
import { PdfLoadingSkeleton } from '../PdfLoadingSkeleton/PdfLoadingSkeleton';

/** Props for {@link CanvasLoadingSkeleton}. */
interface CanvasLoadingSkeletonProps {
  /** Shape of the content the skeleton stands in for. */
  kind: CanvasSkeletonKind;
  /** Classes merged onto the shimmer container: its placement in the body and the timing hook's `placeholderClassName`. */
  className?: string;
}

/** One shimmer standing in for the canvas body's content while it loads: a PDF page, lines of text, or a media block. */
export const CanvasLoadingSkeleton: FC<CanvasLoadingSkeletonProps> = ({
  kind,
  className,
}) => {
  if (kind === CanvasSkeletonKind.Document) {
    return <PdfLoadingSkeleton className={className} />;
  }

  if (kind === CanvasSkeletonKind.Media) {
    return (
      /* The body is a sized region, so the block fills it inside the padding an image or visualizer keeps. */
      <SkeletonShimmer className={mergeClasses('flex p-4', className)}>
        <Skeleton
          variant={SkeletonVariant.Rectangular}
          tone={SkeletonTone.Sunken}
          className="size-full rounded-lg"
        />
      </SkeletonShimmer>
    );
  }

  return (
    <SkeletonShimmer
      className={mergeClasses('flex flex-col gap-4 p-4', className)}
    >
      {Array.from({ length: TEXT_SKELETON_LINE_COUNT }, (_, index) => (
        <Skeleton
          key={index}
          variant={SkeletonVariant.Text}
          tone={index % 2 === 0 ? SkeletonTone.Sunken : SkeletonTone.Base}
          width={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
          height={SKELETON_BAR_HEIGHT}
          className={SKELETON_BAR_CLASS_NAME}
        />
      ))}
    </SkeletonShimmer>
  );
};
