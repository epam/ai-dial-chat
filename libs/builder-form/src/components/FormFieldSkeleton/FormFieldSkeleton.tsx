import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import {
  FormFieldSkeletonControl,
  type FormFieldSkeletonProps,
} from '../../models/form-field-skeleton';

/*
 * Layout-derived heights, so nothing moves when the real field replaces the
 * placeholder: the kit `Input` is 40px high and the kit `Textarea` has a
 * 120px minimum height.
 */
const CONTROL_HEIGHTS: Record<
  Exclude<FormFieldSkeletonControl, FormFieldSkeletonControl.Editor>,
  number
> = {
  [FormFieldSkeletonControl.Input]: 40,
  [FormFieldSkeletonControl.Textarea]: 120,
};

/*
 * Mirrors `MARKDOWN_EDITOR_FILL_HEIGHT_CLASS_NAME` from chat-shared: the
 * editor is as tall as the height `useAvailableHeightCap` writes to
 * `--resizable-field-max-height`, or `70vh` before it has measured. Tailwind
 * only sees class-name literals, so the property name is spelled out here.
 */
const EDITOR_HEIGHT_CLASS_NAME = 'h-(--resizable-field-max-height,70vh)';

/** Label and control placeholders of one form field, drawn inside a `SkeletonShimmer`. */
export const FormFieldSkeleton: FC<FormFieldSkeletonProps> = ({
  control = FormFieldSkeletonControl.Input,
  hasLabel = true,
  className,
}) => {
  const isEditor = control === FormFieldSkeletonControl.Editor;

  return (
    <div className={mergeClasses('flex flex-col gap-2', className)}>
      {hasLabel && (
        <Skeleton
          variant={SkeletonVariant.Text}
          width={SKELETON_SHORT_BAR_WIDTH}
          height={SKELETON_BAR_HEIGHT}
          tone={SkeletonTone.Sunken}
          className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full')}
        />
      )}
      <Skeleton
        variant={SkeletonVariant.Rectangular}
        width="100%"
        height={isEditor ? undefined : CONTROL_HEIGHTS[control]}
        tone={SkeletonTone.Base}
        className={mergeClasses(
          SKELETON_BAR_CLASS_NAME,
          isEditor && EDITOR_HEIGHT_CLASS_NAME,
        )}
      />
    </div>
  );
};
