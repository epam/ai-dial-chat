import { DIAL_ICON_SIZE, DIAL_KIT_ICON_STROKE } from '@epam/ai-dial-ui-kit';
import { IconPhotoOff } from '@tabler/icons-react';
import type { FC } from 'react';
import { CHAT_SHARED_CLASS } from '../../../constants/public-class-names';
import { useMarkdownImagePolicy } from '../../../hooks/useMarkdownImagePolicy';
import { mergeClasses } from '../../../utils/merge-class';
import { DEFAULT_MARKDOWN_IMAGE_POLICY } from '../../MarkdownImagePolicy/markdown-image-policy-context';
import styles from './BlockedMarkdownImage.module.scss';

/** Props for {@link BlockedMarkdownImage}. */
export interface BlockedMarkdownImageProps {
  /** Alt text of the blocked image, appended to the label when non-empty. */
  alt?: string;
  /** Typography class of the placeholder text. Defaults to `'dial-tiny-text'`. */
  textClassName?: string;
}

/** Non-interactive inline placeholder rendered instead of an image the policy blocks. */
export const BlockedMarkdownImage: FC<BlockedMarkdownImageProps> = ({
  alt,
  textClassName = 'dial-tiny-text',
}) => {
  const { labels } = useMarkdownImagePolicy();
  const label =
    labels?.blockedImage ?? DEFAULT_MARKDOWN_IMAGE_POLICY.labels.blockedImage;
  const altText = alt?.trim();

  return (
    <span
      className={mergeClasses(
        'inline-flex items-center gap-1 align-middle',
        styles.blockedImage,
        textClassName,
        CHAT_SHARED_CLASS.blockedImage,
      )}
    >
      <IconPhotoOff
        size={DIAL_ICON_SIZE.SM}
        stroke={DIAL_KIT_ICON_STROKE}
        className="shrink-0"
        aria-hidden
      />
      <span>{altText ? `${label}: ${altText}` : label}</span>
    </span>
  );
};
