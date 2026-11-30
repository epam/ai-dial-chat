import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  CardShell,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_CIRCLE_SIZE_CARD,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { FC } from 'react';
import { CARD_HEIGHT, SKELETON_ROW_COUNT } from '../../constants/virtual-grid';

/** Widths of the two description lines: a full-width line, then a shorter one from the kit scale. */
const DESCRIPTION_LINE_WIDTHS = ['100%', SKELETON_BAR_WIDTHS[3]];

/** Placeholder cards rendered when the column count is not known. */
const DEFAULT_SKELETON_COUNT = 6;

/** Props for CardGridSkeleton. */
export interface CardGridSkeletonProps {
  /** Columns of the grid; with it set the skeleton fills `SKELETON_ROW_COUNT` rows, otherwise the columns follow the viewport. */
  columnCount?: number;
  /** Height in px of each placeholder card. Default: the built-in card height. */
  cardHeight?: number;
  /** Text announced while the placeholders are shown. Default: 'Loading…'. */
  loadingLabel?: string;
}

/** Card-shaped placeholders for the Browse grid while the catalog loads. */
export const CardGridSkeleton: FC<CardGridSkeletonProps> = ({
  columnCount,
  cardHeight = CARD_HEIGHT,
  loadingLabel = 'Loading…',
}) => {
  const count =
    columnCount != null
      ? columnCount * SKELETON_ROW_COUNT
      : DEFAULT_SKELETON_COUNT;

  return (
    <div
      className={mergeClasses(
        'grid gap-5',
        columnCount == null &&
          'grid-cols-1 min-[620px]:grid-cols-2 min-[1110px]:grid-cols-3',
      )}
      style={
        columnCount != null
          ? { gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }
          : undefined
      }
    >
      {Array.from({ length: count }, (_, index) => (
        <CardShell
          key={index}
          className="box-border p-3"
          style={{ height: cardHeight }}
        >
          {/* One shimmer per card keeps the wave on the placeholders, off the gaps between cards. The label sits on the first card so it is announced once. */}
          <SkeletonShimmer
            label={index === 0 ? loadingLabel : undefined}
            className="flex flex-col gap-3"
          >
            <div className="flex items-center gap-3">
              <Skeleton
                variant={SkeletonVariant.Circular}
                width={SKELETON_CIRCLE_SIZE_CARD}
                height={SKELETON_CIRCLE_SIZE_CARD}
                tone={SkeletonTone.Sunken}
                className="shrink-0"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-3">
                <Skeleton
                  variant={SkeletonVariant.Text}
                  width={
                    SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]
                  }
                  height={SKELETON_BAR_HEIGHT}
                  tone={SkeletonTone.Sunken}
                  className={SKELETON_BAR_CLASS_NAME}
                />
                <Skeleton
                  variant={SkeletonVariant.Text}
                  width={SKELETON_SHORT_BAR_WIDTH}
                  height={SKELETON_BAR_HEIGHT}
                  tone={SkeletonTone.Base}
                  className={SKELETON_BAR_CLASS_NAME}
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              {DESCRIPTION_LINE_WIDTHS.map((width) => (
                <Skeleton
                  key={width}
                  variant={SkeletonVariant.Text}
                  width={width}
                  height={SKELETON_BAR_HEIGHT}
                  tone={SkeletonTone.Base}
                  className={SKELETON_BAR_CLASS_NAME}
                />
              ))}
            </div>
          </SkeletonShimmer>
        </CardShell>
      ))}
    </div>
  );
};
