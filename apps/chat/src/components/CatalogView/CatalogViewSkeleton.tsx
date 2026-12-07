import { CardGridSkeleton } from '@epam/ai-dial-catalog';
import { mergeClasses, useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { memo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { CatalogI18nKeys } from '../../constants/translation-keys';

/*
 * `Suspense` fallback of the model and prompt catalog dialogs, which are
 * already open while the `CatalogView` chunk loads. It draws the catalog's own
 * results skeleton (`CardGridSkeleton`, one shimmering region) with the
 * results padding, and announces the catalog's own loading label, so the
 * chunk wait and a data wait read as one skeleton. The kit guide asks for
 * `{ delay: 0 }` here: a blank dialog for the default `SKELETON_DELAY_MS`
 * reads as broken, so the cards are drawn at once. They are mounted from the
 * first render (`showPlaceholder`); the label is announced once `showSkeleton`
 * is true.
 *
 * As a `Suspense` fallback it unmounts the moment the chunk resolves, so the
 * hook's `SKELETON_MIN_DURATION_MS` cannot apply. That is accepted: it happens
 * only on the first open before the chunk is cached, and holding the catalog
 * back to honour the minimum would make the first open slower.
 */
const CatalogViewSkeleton: FC = () => {
  const { t } = useTranslation();
  const { showSkeleton, placeholderClassName } = useSkeletonTiming(true, {
    delay: 0,
  });

  return (
    <CardGridSkeleton
      loadingLabel={showSkeleton ? t(CatalogI18nKeys.Loading) : undefined}
      className={mergeClasses('px-4 py-6 desktop:px-8', placeholderClassName)}
    />
  );
};

export default memo(CatalogViewSkeleton);
