import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  LinkButton,
} from '@epam/ai-dial-ui-kit';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { memo, type FC } from 'react';
import styles from './GroupFooter.module.scss';

/** Props for `GroupFooter`. */
export interface GroupFooterProps {
  /** Whether the group is cut to its limit now, so the button offers the rest. */
  isLimited: boolean;
  /** Whether the last chat above the button fades into the panel background; `false` when that chat is one the list keeps in view. */
  isFaded: boolean;
  /** Called when the button is activated; the host flips `isLimited`. */
  onToggle: () => void;
  /** Text of the button while the group is cut. */
  showMoreLabel: string;
  /** Text of the button while the group shows every chat. */
  showLessLabel: string;
  /** `id` of the chat list the button expands, for `aria-controls`. */
  listId: string;
}

/**
 * The Show more / Show less button that closes a group over its limit. While the group is cut,
 * the last chat above the button fades into the panel background, hinting that more follows,
 * unless `isFaded` is `false` (the open or just-dropped chat, whose title must stay readable).
 */
const GroupFooterComponent: FC<GroupFooterProps> = ({
  isLimited,
  isFaded,
  onToggle,
  showMoreLabel,
  showLessLabel,
  listId,
}) => {
  const ToggleIcon = isLimited ? IconChevronDown : IconChevronUp;

  return (
    <div className="relative h-8">
      {isLimited && isFaded && (
        <div
          aria-hidden
          className={mergeClasses(
            'pointer-events-none absolute inset-x-0 bottom-full h-12',
            styles.fade,
          )}
        />
      )}
      <div className="flex h-8 items-center ps-3">
        <LinkButton
          label={isLimited ? showMoreLabel : showLessLabel}
          iconBefore={
            <ToggleIcon
              size={DIAL_ICON_SIZE.SM}
              stroke={DIAL_KIT_ICON_STROKE}
              aria-hidden
            />
          }
          size={ElementSize.Small}
          className={styles.toggle}
          aria-expanded={!isLimited}
          aria-controls={listId}
          onClick={onToggle}
        />
      </div>
    </div>
  );
};

/** Group footer button of `ConversationList`. */
export const GroupFooter = memo(GroupFooterComponent);
