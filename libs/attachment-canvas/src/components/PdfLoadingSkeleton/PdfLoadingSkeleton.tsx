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
  PDF_SKELETON_FULL_LINES_PER_PARAGRAPH,
  PDF_SKELETON_PARAGRAPH_COUNT,
} from '../../constants/canvas-loading-skeleton';

/** Props for {@link PdfLoadingSkeleton}. */
interface PdfLoadingSkeletonProps {
  /** Classes merged onto the shimmer container, e.g. the timing hook's `placeholderClassName`. */
  className?: string;
}

/** Lightweight PDF page placeholder that does not load the PDF rendering engine. */
export const PdfLoadingSkeleton: FC<PdfLoadingSkeletonProps> = ({
  className,
}) => {
  const fullWidth = SKELETON_BAR_WIDTHS[SKELETON_BAR_WIDTHS.length - 1];
  return (
    <SkeletonShimmer
      className={mergeClasses(
        'flex w-full flex-col gap-10 px-5 pt-10 desktop:px-15',
        className,
      )}
    >
      <Skeleton
        variant={SkeletonVariant.Text}
        tone={SkeletonTone.Sunken}
        width={SKELETON_BAR_WIDTHS[0]}
        height={SKELETON_BAR_HEIGHT}
        className={mergeClasses('mx-auto', SKELETON_BAR_CLASS_NAME)}
      />
      {Array.from({ length: PDF_SKELETON_PARAGRAPH_COUNT }, (_, paragraph) => (
        <div key={paragraph} className="flex flex-col gap-4">
          {Array.from(
            { length: PDF_SKELETON_FULL_LINES_PER_PARAGRAPH },
            (_, line) => (
              <Skeleton
                key={line}
                variant={SkeletonVariant.Text}
                tone={SkeletonTone.Sunken}
                width={fullWidth}
                height={SKELETON_BAR_HEIGHT}
                className={SKELETON_BAR_CLASS_NAME}
              />
            ),
          )}
          {/* The short closing line of each paragraph, lighter and of a varying width. */}
          <Skeleton
            variant={SkeletonVariant.Text}
            tone={SkeletonTone.Base}
            width={SKELETON_BAR_WIDTHS[paragraph % SKELETON_BAR_WIDTHS.length]}
            height={SKELETON_BAR_HEIGHT}
            className={SKELETON_BAR_CLASS_NAME}
          />
        </div>
      ))}
    </SkeletonShimmer>
  );
};
