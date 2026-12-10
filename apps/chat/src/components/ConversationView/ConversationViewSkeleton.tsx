import {
  mergeClasses,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_CIRCLE_SIZE_LIST,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { FC, Fragment, memo } from 'react';
import { useTranslation } from 'react-i18next';
import { CONVERSATION_MESSAGE_COLUMN_CLASS } from '../../constants/layout';
import { ChatI18nKeys } from '../../constants/translation-keys';

interface Props {
  /**
   * `placeholderClassName` of `useSkeletonTiming`: hides the skeleton during
   * the show delay and lays it over the content while it fades out.
   */
  className?: string;
  /**
   * Announce the loading text. Pass `showSkeleton`, so a load that ends within
   * the show delay announces nothing.
   */
  isAnnounced: boolean;
}

/* Enough user/assistant pairs to fill the message area of a usual viewport; the page clips the rest. */
const MESSAGE_PAIR_COUNT = 4;

/**
 * The loading state of a conversation: the message column of
 * `ConversationView`, with the same width, padding and gap, holding
 * alternating user and assistant messages under one shimmer. A user message is
 * a bar at the inline end, padded like the user bubble so a one-line row is as
 * tall as a one-line message; an assistant reply is the model icon beside a
 * paragraph whose lines shorten through `SKELETON_BAR_WIDTHS`.
 */
const ConversationViewSkeleton: FC<Props> = ({ className, isAnnounced }) => {
  const { t } = useTranslation();

  return (
    <SkeletonShimmer
      label={isAnnounced ? t(ChatI18nKeys.LoadingConversation) : undefined}
      className={mergeClasses(CONVERSATION_MESSAGE_COLUMN_CLASS, className)}
    >
      {Array.from({ length: MESSAGE_PAIR_COUNT }, (_, pair) => (
        <Fragment key={pair}>
          <div className="flex w-full justify-end py-4">
            <Skeleton
              variant={SkeletonVariant.Text}
              width={SKELETON_BAR_WIDTHS[pair % 2]}
              height={SKELETON_BAR_HEIGHT}
              tone={SkeletonTone.Sunken}
              className={SKELETON_BAR_CLASS_NAME}
            />
          </div>
          <div className="flex w-full items-start gap-3">
            <Skeleton
              variant={SkeletonVariant.Circular}
              width={SKELETON_CIRCLE_SIZE_LIST}
              height={SKELETON_CIRCLE_SIZE_LIST}
              tone={SkeletonTone.Sunken}
              className="shrink-0"
            />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              {Array.from({ length: pair % 2 === 0 ? 3 : 2 }, (_, line) => (
                <Skeleton
                  key={line}
                  variant={SkeletonVariant.Text}
                  width={
                    SKELETON_BAR_WIDTHS[SKELETON_BAR_WIDTHS.length - 1 - line]
                  }
                  height={SKELETON_BAR_HEIGHT}
                  tone={
                    line % 2 === 0 ? SkeletonTone.Sunken : SkeletonTone.Base
                  }
                  className={SKELETON_BAR_CLASS_NAME}
                />
              ))}
            </div>
          </div>
        </Fragment>
      ))}
    </SkeletonShimmer>
  );
};

export default memo(ConversationViewSkeleton);
