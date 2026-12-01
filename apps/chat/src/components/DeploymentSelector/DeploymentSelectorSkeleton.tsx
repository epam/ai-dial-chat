import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { SkeletonListRows, useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import { memo, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { DeploymentSelectorI18nKeys } from '../../constants/translation-keys';

/* A typical list; a content-sized popup needs at least three rows to hold its height. */
const ROW_COUNT = 5;

/*
 * `Suspense` fallback of the model picker overlay, which is already open while
 * its chunk loads. The kit guide asks for `{ delay: 0 }` here: a blank popup for
 * the default `SKELETON_DELAY_MS` reads as broken, so the rows are drawn at once.
 * They are mounted from the first render (`showPlaceholder`), so the popup never
 * opens at 0 px; the label is announced once `showSkeleton` is true.
 *
 * As a `Suspense` fallback it unmounts the moment the chunk resolves, so the
 * hook's `SKELETON_MIN_DURATION_MS` cannot apply. That is accepted: it happens
 * only on the first open before the chunk is cached, and holding the real
 * content back to honour the minimum would make the first open slower.
 */
const DeploymentSelectorSkeleton: FC = () => {
  const { t } = useTranslation();
  const { showSkeleton, placeholderClassName } = useSkeletonTiming(true, {
    delay: 0,
  });

  return (
    <SkeletonListRows
      rowCount={ROW_COUNT}
      label={showSkeleton ? t(DeploymentSelectorI18nKeys.Loading) : undefined}
      className={mergeClasses('p-3', placeholderClassName)}
    />
  );
};

export default memo(DeploymentSelectorSkeleton);
