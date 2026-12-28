import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { SkeletonShimmer, useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { CSSProperties, FC } from 'react';
import {
  DEFAULT_COST_LIMITS_LOADING_LABEL,
  SKELETON_CARD_COUNT,
} from '../../constants/loading-labels';
import { USAGE_DASHBOARD_CLASS } from '../../constants/public-class-names';
import { UsageLimitCardGroupProps } from '../../models/usage-limit-card-props';
import { UsageLimitCard } from '../UsageLimitCard/UsageLimitCard';
import { UsageLimitCardSkeleton } from '../UsageLimitCardSkeleton/UsageLimitCardSkeleton';

/** Renders each card as its own independent, equally-sized box: stacked on mobile, side by side on desktop. Renders nothing when `cards` is empty. */
export const UsageLimitCardGroup: FC<UsageLimitCardGroupProps> = ({
  cards,
  labels,
  styles: stylesProp,
  isLoading = false,
}) => {
  const hasCards = cards.length > 0;
  const {
    showPlaceholder,
    showSkeleton,
    placeholderClassName,
    showContent,
    contentClassName,
  } = useSkeletonTiming(isLoading, {
    /* With no cards once loaded there is nothing to fade over, so the skeleton goes at once. */
    crossfade: hasCards,
  });
  const showCards = showContent && hasCards;

  if (!showPlaceholder && !showCards) {
    return null;
  }

  return (
    /*
     * One slot for the skeleton and the cards, so the leaving skeleton fades
     * out over them; it is `relative` and has no padding of its own.
     */
    <div className="relative">
      {showPlaceholder && (
        /*
         * The shimmer clips its overflow; the equal negative margin and padding
         * leave room for the cards' shadow without changing the layout.
         */
        <SkeletonShimmer
          label={
            showSkeleton
              ? (labels.loadingLabel ?? DEFAULT_COST_LIMITS_LOADING_LABEL)
              : undefined
          }
          className={mergeClasses('-m-3 p-3', placeholderClassName)}
        >
          <UsageLimitCardSkeleton
            count={SKELETON_CARD_COUNT}
            styles={stylesProp}
          />
        </SkeletonShimmer>
      )}
      {showCards && (
        <div
          className={mergeClasses(
            'grid grid-cols-1 gap-4 desktop:grid-cols-[repeat(var(--uld-card-count),minmax(0,1fr))]',
            USAGE_DASHBOARD_CLASS.cardGroup,
            contentClassName,
          )}
          style={{ '--uld-card-count': cards.length } as CSSProperties}
        >
          {cards.map((card) => (
            <UsageLimitCard
              key={card.title}
              data={card}
              labels={labels}
              styles={stylesProp}
            />
          ))}
        </div>
      )}
    </div>
  );
};
