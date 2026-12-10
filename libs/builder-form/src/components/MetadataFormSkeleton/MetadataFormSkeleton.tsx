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
import { FormFieldSkeletonControl } from '../../models/form-field-skeleton';
import type { MetadataFormSkeletonProps } from '../../models/form-field-skeleton';
import {
  ALL_METADATA_FIELDS,
  MetadataField,
} from '../../models/metadata-field';
import { FormFieldSkeleton } from '../FormFieldSkeleton/FormFieldSkeleton';

/* Layout-derived: `AddAvatar`'s preview box is `h-16 w-16`. */
const AVATAR_PREVIEW_SIZE = 64;

/** Placeholders shaped like `MetadataForm`'s fields, drawn inside a `SkeletonShimmer`. */
export const MetadataFormSkeleton: FC<MetadataFormSkeletonProps> = ({
  fields = ALL_METADATA_FIELDS,
  hasLocales = true,
}) => {
  const shows = (field: MetadataField) =>
    fields.includes(field) && (hasLocales || field !== MetadataField.Locales);
  const showsName = shows(MetadataField.Name);
  const showsVersion = shows(MetadataField.Version);

  /* Same gaps, rows and column ratios as `DeploymentCreationForm`. */
  return (
    <div className="flex flex-col gap-4">
      {shows(MetadataField.Avatar) && (
        <div className="flex flex-col gap-2">
          <Skeleton
            variant={SkeletonVariant.Text}
            width={SKELETON_SHORT_BAR_WIDTH}
            height={SKELETON_BAR_HEIGHT}
            tone={SkeletonTone.Sunken}
            className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full')}
          />
          <Skeleton
            variant={SkeletonVariant.Circular}
            width={AVATAR_PREVIEW_SIZE}
            height={AVATAR_PREVIEW_SIZE}
            tone={SkeletonTone.Base}
            className="shrink-0"
          />
        </div>
      )}

      {(showsName || showsVersion) && (
        <div className="flex items-start gap-4">
          {showsName && (
            <FormFieldSkeleton
              className={
                showsVersion ? 'min-w-0 grow-2 basis-0' : 'min-w-0 flex-1'
              }
            />
          )}
          {showsVersion && (
            <FormFieldSkeleton
              className={showsName ? 'min-w-0 grow basis-0' : 'min-w-0 flex-1'}
            />
          )}
        </div>
      )}

      {shows(MetadataField.Description) && (
        <FormFieldSkeleton control={FormFieldSkeletonControl.Textarea} />
      )}

      {shows(MetadataField.Locales) && (
        <Skeleton
          variant={SkeletonVariant.Text}
          width={SKELETON_SHORT_BAR_WIDTH}
          height={SKELETON_BAR_HEIGHT}
          tone={SkeletonTone.Base}
          className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full')}
        />
      )}

      {shows(MetadataField.Tags) && <FormFieldSkeleton />}
    </div>
  );
};
