import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  ErrorText,
  GhostButton,
  Label,
  LiveRegion,
  Spinner,
} from '@epam/ai-dial-ui-kit';
import { IconPhoto, IconPlus, IconSparkles } from '@tabler/icons-react';
import { useId, type FC } from 'react';
import type { AddAvatarProps } from '../../models/add-avatar-props';
import styles from './AddAvatar.module.scss';

/** Avatar preview box with an "Add avatar" button and a format/size caption, for entity-icon editing flows. */
export const AddAvatar: FC<AddAvatarProps> = ({
  label,
  avatarUrl,
  avatarAlt = '',
  addAvatarLabel = 'Add avatar',
  captionText = 'PNG, JPG or SVG (max 1 MB)',
  onAddAvatarClick,
  action,
  captionClassName = 'dial-tiny-text',
  styles: stylesProp,
  className,
}) => {
  const cssVars = buildCssVars({
    '--aa-box-bg': stylesProp?.colors?.boxBackgroundColor,
    '--aa-box-border': stylesProp?.colors?.boxBorderColor,
    '--aa-icon': stylesProp?.colors?.placeholderIconColor,
    '--aa-caption': stylesProp?.colors?.captionColor,
  });

  const errorId = useId();
  const isActionPending = action?.isPending === true;

  return (
    <div
      className={mergeClasses('flex flex-col gap-2', className)}
      style={cssVars}
    >
      <Label label={label} />
      <div className="flex items-start gap-3">
        <div
          className={mergeClasses(
            'flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border',
            styles.box,
          )}
          aria-busy={isActionPending || undefined}
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={avatarAlt}
              className="h-16 w-16 object-cover"
            />
          ) : (
            <IconPhoto
              size={DIAL_ICON_SIZE.LG}
              stroke={DIAL_KIT_ICON_STROKE}
              aria-hidden
              className={styles.icon}
            />
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
            <GhostButton
              size={ElementSize.Small}
              iconBefore={
                <IconPlus
                  size={DIAL_ICON_SIZE.SM}
                  stroke={DIAL_KIT_ICON_STROKE}
                  aria-hidden
                />
              }
              className="w-fit"
              label={addAvatarLabel}
              onClick={onAddAvatarClick}
            />
            {action && (
              <GhostButton
                size={ElementSize.Small}
                iconBefore={
                  isActionPending ? (
                    <span aria-hidden>
                      <Spinner size={DIAL_ICON_SIZE.SM} ariaLabel="" />
                    </span>
                  ) : (
                    <IconSparkles
                      size={DIAL_ICON_SIZE.SM}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                    />
                  )
                }
                className="w-fit"
                label={
                  isActionPending
                    ? (action.pendingLabel ?? action.label)
                    : action.label
                }
                disabled={action.isDisabled === true || isActionPending}
                aria-describedby={action.errorMessage ? errorId : undefined}
                onClick={action.onClick}
              />
            )}
          </div>
          {action && (
            <>
              <ErrorText id={errorId} text={action.errorMessage ?? ''} />
              <LiveRegion visuallyHidden>
                {action.statusAnnouncement}
              </LiveRegion>
            </>
          )}
          <span className={mergeClasses(captionClassName, styles.caption)}>
            {captionText}
          </span>
        </div>
      </div>
    </div>
  );
};
