import {
  ItemHeader,
  mergeClasses,
  useIsMobile,
} from '@epam/ai-dial-chat-shared';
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
import { useFavColumns } from '../../utils/use-fav-columns';
import styles from './Favorites.module.scss';

/** Number of placeholder cards shown in the mobile swipe row. */
const ROW_SKELETON_COUNT = 3;

/** Props for FavoritesSkeleton. */
export interface FavoritesSkeletonProps {
  /** Section heading shown above the placeholders. Default: 'Your Favorites'. */
  title?: string;
  /** Text announced while the placeholders are shown. Default: 'Loading…'. */
  loadingLabel?: string;
  /** Typography class for the heading. Default: `'dial-body-semi-text'`. */
  titleClassName?: string;
}

/** Placeholder for the Favorites strip while the favorites load: one row of card-shaped skeletons. */
export const FavoritesSkeleton: FC<FavoritesSkeletonProps> = ({
  title = 'Your Favorites',
  loadingLabel = 'Loading…',
  titleClassName = 'dial-body-semi-text',
}) => {
  const isRow = useIsMobile();
  const favColumns = useFavColumns();
  const count = isRow ? ROW_SKELETON_COUNT : favColumns;

  return (
    <section className="flex shrink-0 flex-col gap-4 pt-2 pb-2">
      <ItemHeader
        title={title}
        titleClassName={mergeClasses(titleClassName, styles.titleText)}
      />
      <div
        className={mergeClasses(
          'grid content-start',
          isRow
            ? 'auto-cols-[328px] grid-flow-col gap-2 overflow-hidden'
            : 'gap-5',
        )}
        style={{
          gridTemplateColumns: isRow
            ? undefined
            : `repeat(${favColumns}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: count }, (_, index) => (
          <CardShell
            key={index}
            className="box-border min-w-0 flex-row items-center p-5"
          >
            {/* One shimmer per card keeps the wave on the placeholders, off the gaps between cards. The label sits on the first card so it is announced once. */}
            <SkeletonShimmer
              label={index === 0 ? loadingLabel : undefined}
              className="flex min-w-0 flex-1 items-center gap-3"
            >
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
            </SkeletonShimmer>
          </CardShell>
        ))}
      </div>
    </section>
  );
};
