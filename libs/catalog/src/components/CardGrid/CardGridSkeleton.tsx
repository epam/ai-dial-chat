import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  CardShell,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_CIRCLE_SIZE_CARD,
  Skeleton,
  SkeletonListRow,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { FC, Ref } from 'react';
import { CARD_HEIGHT, SKELETON_ROW_COUNT } from '../../constants/virtual-grid';
import { useScrollVirtualizer } from '../../utils/use-scroll-virtualizer';

/*
 * Widths of the two description lines: a full-width line, then the kit
 * scale's middle width. Only indexes 0–2 exist from ui-kit 0.17.5, whose
 * scale is 40% / 70% / 100%.
 */
const DESCRIPTION_LINE_WIDTHS = ['100%', SKELETON_BAR_WIDTHS[1]];

/** Props for CardGridSkeleton. */
export interface CardGridSkeletonProps {
  /** Columns of the grid; omitted, the same container measurement as the loaded grid determines them. */
  columnCount?: number;
  /** Whether the grid spans the full available width. Defaults to `false`. */
  isFullWidth?: boolean;
  /** Height in px of each placeholder card. Default: the built-in card height. */
  cardHeight?: number;
  /** Text announced while the placeholders are shown; omitted when the host announces loading. */
  loadingLabel?: string;
  /** Timing class applied to the placeholder grid. */
  className?: string;
}

/** Card-shaped placeholders for the Browse grid while the catalog loads. */
export const CardGridSkeleton: FC<CardGridSkeletonProps> = ({
  columnCount,
  ...props
}) =>
  /* A caller that already knows its columns skips the measurement and its scroll and resize listeners. */
  columnCount != null ? (
    <CardGridSkeletonCards {...props} columnCount={columnCount} />
  ) : (
    <MeasuredCardGridSkeleton {...props} />
  );

type MeasuredCardGridSkeletonProps = Omit<CardGridSkeletonProps, 'columnCount'>;

const MeasuredCardGridSkeleton: FC<MeasuredCardGridSkeletonProps> = ({
  isFullWidth = false,
  cardHeight = CARD_HEIGHT,
  ...props
}) => {
  const { containerRef, columnCount } = useScrollVirtualizer(0, {
    isFullWidth,
    cardHeight,
  });

  return (
    <CardGridSkeletonCards
      {...props}
      containerRef={containerRef}
      columnCount={columnCount}
      cardHeight={cardHeight}
    />
  );
};

interface CardGridSkeletonCardsProps extends Omit<
  CardGridSkeletonProps,
  'columnCount' | 'isFullWidth'
> {
  columnCount: number;
  containerRef?: Ref<HTMLDivElement>;
}

const CardGridSkeletonCards: FC<CardGridSkeletonCardsProps> = ({
  columnCount,
  containerRef,
  cardHeight = CARD_HEIGHT,
  loadingLabel,
  className,
}) => {
  const count = columnCount * SKELETON_ROW_COUNT;

  return (
    <div
      ref={containerRef}
      className={mergeClasses('grid gap-5', className)}
      style={{
        gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
      }}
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
            <SkeletonListRow
              iconSize={SKELETON_CIRCLE_SIZE_CARD}
              textWidth={
                SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]
              }
              showSecondaryLine
            />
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
