import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { SkeletonShimmer, useSkeletonTiming } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import {
  FormFieldSkeletonControl,
  type FormControlSkeletonFallbackProps,
} from '../../models/form-field-skeleton';
import { FormFieldSkeleton } from '../FormFieldSkeleton/FormFieldSkeleton';

/**
 * `Suspense` fallback for a form control whose chunk is still loading: the
 * control's skeleton, under its real label.
 */
export const FormControlSkeletonFallback: FC<
  FormControlSkeletonFallbackProps
> = ({
  control = FormFieldSkeletonControl.Editor,
  loadingLabel = 'Loading editor',
  className,
}) => {
  /*
   * A fallback unmounts the moment its chunk resolves, so the skeleton's
   * minimum display time cannot apply here and nothing crossfades. The delay
   * still does: a chunk that is already cached never flashes a placeholder.
   */
  const { showSkeleton, placeholderClassName } = useSkeletonTiming(true);

  return (
    <SkeletonShimmer
      label={showSkeleton ? loadingLabel : undefined}
      className={mergeClasses(placeholderClassName, className)}
    >
      <FormFieldSkeleton control={control} hasLabel={false} />
    </SkeletonShimmer>
  );
};
