import {
  mergeClasses,
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonShimmer,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { memo, type FC } from 'react';

interface Props {
  /** `placeholderClassName` of `useSkeletonTiming`: hides the row during the show delay. */
  className?: string;
}

/**
 * The mobile breadcrumb bar of `ProjectChatHeader` (`libs/projects`) while the
 * project loads: the same row classes and the same height, so the
 * conversation's skeleton below it does not move down when the breadcrumb
 * arrives. The back button's slot stays empty — the button is not data — and
 * the project name is a short bar. It announces nothing: the conversation's
 * skeleton already says what is loading.
 */
const ProjectChatHeaderSkeleton: FC<Props> = ({ className }) => (
  <SkeletonShimmer
    className={mergeClasses(
      'flex max-w-full min-w-0 shrink-0 items-center gap-2 border-b border-tertiary px-4 py-2',
      className,
    )}
  >
    {/* The slot of the kit's standard `GhostIconButton`, which sets the bar's height. */}
    <span className="size-[40px] shrink-0" />
    <Skeleton
      variant={SkeletonVariant.Text}
      width={SKELETON_SHORT_BAR_WIDTH}
      height={SKELETON_BAR_HEIGHT}
      tone={SkeletonTone.Sunken}
      className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full min-w-0')}
    />
  </SkeletonShimmer>
);

export default memo(ProjectChatHeaderSkeleton);
