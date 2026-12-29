import { mergeClasses } from '@epam/ai-dial-chat-shared';
import { DIAL_ICON_SIZE, DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconPhotoOff } from '@tabler/icons-react';
import type { CSSProperties, FC } from 'react';
import {
  ATTACHMENT_TILE_BASE_CLASS,
  ATTACHMENT_TILE_FOCUS_RING_CLASS,
} from '../../../constants/attachment-group';
import { ATTACHMENT_INPUT_CLASS } from '../../../constants/public-class-names';
import type {
  AttachmentCardLabels,
  AttachmentCardStyles,
} from '../../../models/attachment-card';
import { RemoveAction } from './Actions';
import styles from './Attachment.module.scss';

interface BlockedImageAttachmentProps {
  /** Attachment id passed to `onRemove`. */
  id: string;
  /** Localised labels; only `blockedImageLabel` and `removeLabel` are read. */
  labels?: AttachmentCardLabels;
  /** Style overrides; only `className` is read. */
  styles?: AttachmentCardStyles;
  /** CSS custom properties derived from the card colors. */
  cssVars?: CSSProperties;
  /** Called when the separate remove button is activated; the button renders only when given. */
  onRemove?: (id: string) => void;
}

/** Read-only tile for an image the host refused: a label and no image, URL, click or download action. */
export const BlockedImageAttachment: FC<BlockedImageAttachmentProps> = ({
  id,
  labels,
  styles: cardStyles,
  cssVars,
  onRemove,
}) => {
  const {
    blockedImageLabel = 'External image blocked',
    removeLabel = 'Remove attachment',
  } = labels ?? {};

  return (
    <div
      className={mergeClasses(
        ATTACHMENT_TILE_BASE_CLASS,
        'group/attachment-tile',
        styles.tile,
        ATTACHMENT_TILE_FOCUS_RING_CLASS,
        cardStyles?.className,
        ATTACHMENT_INPUT_CLASS.tile,
      )}
      style={cssVars}
    >
      <div className="relative flex h-full w-full flex-col items-center justify-center gap-1 overflow-hidden p-2 text-center">
        {onRemove && (
          <div className="absolute inset-e-1 top-1 z-10 flex">
            <RemoveAction
              ariaLabel={removeLabel}
              onClick={onRemove}
              id={id}
              className={styles.imageActionButton}
            />
          </div>
        )}
        <IconPhotoOff
          size={DIAL_ICON_SIZE.LG}
          className={styles.placeholderIcon}
          aria-hidden
          stroke={DIAL_KIT_ICON_STROKE}
        />
        <span
          className={mergeClasses(
            styles.nameText,
            cardStyles?.typography?.metaClassName ?? 'dial-tiny-text',
            'wrap-break-word',
          )}
        >
          {blockedImageLabel}
        </span>
      </div>
    </div>
  );
};
