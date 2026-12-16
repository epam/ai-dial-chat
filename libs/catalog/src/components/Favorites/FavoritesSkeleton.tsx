import {
  ItemHeader,
  mergeClasses,
  useIsMobile,
} from '@epam/ai-dial-chat-shared';
import {
  CardShell,
  SKELETON_BAR_WIDTHS,
  SKELETON_CIRCLE_SIZE_CARD,
  SkeletonListRow,
  SkeletonShimmer,
} from '@epam/ai-dial-ui-kit';
import { FC } from 'react';
import { CATALOG_CLASS } from '../../constants/public-class-names';
import { useFavColumns } from '../../utils/use-fav-columns';
import styles from './Favorites.module.scss';

/** Number of placeholder cards shown in the mobile swipe row. */
const ROW_SKELETON_COUNT = 3;

/** Props for FavoritesSkeleton. */
export interface FavoritesSkeletonProps {
  /** Section heading shown above the placeholders. Default: 'Your Favorites'. */
  title?: string;
  /** Text announced while the placeholders are shown; omitted when the host announces loading. */
  loadingLabel?: string;
  /** Timing class applied to the whole section, heading included, so nothing is drawn during the skeleton delay. */
  className?: string;
  /** Typography class for the heading. Default: `'dial-body-semi-text'`. */
  titleClassName?: string;
}

/** Placeholder for the Favorites strip while the favorites load: one row of card-shaped skeletons. */
export const FavoritesSkeleton: FC<FavoritesSkeletonProps> = ({
  title = 'Your Favorites',
  loadingLabel,
  className,
  titleClassName = 'dial-body-semi-text',
}) => {
  const isRow = useIsMobile();
  const favColumns = useFavColumns();
  const count = isRow ? ROW_SKELETON_COUNT : favColumns;

  return (
    <section
      className={mergeClasses(
        'flex shrink-0 flex-col gap-4 pt-2 pb-2',
        className,
        CATALOG_CLASS.favorites,
      )}
    >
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
              className="flex min-w-0 flex-1"
            >
              <SkeletonListRow
                iconSize={SKELETON_CIRCLE_SIZE_CARD}
                textWidth={
                  SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]
                }
                showSecondaryLine
                className="min-w-0 flex-1"
              />
            </SkeletonShimmer>
          </CardShell>
        ))}
      </div>
    </section>
  );
};
