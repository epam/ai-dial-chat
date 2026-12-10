import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonListRow,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';

/* A skill usually holds `SKILL.md` and a few supporting files. */
const TREE_ROW_COUNT = 4;

/** Placeholders shaped like the Files pane — the mobile summary card, or the desktop heading and tree — drawn inside a `SkeletonShimmer`. */
export const SkillFilesPaneSkeleton: FC = () => (
  <>
    {/* Mobile: the collapsed "Editing file" summary card. */}
    <div className="flex flex-col gap-1 py-2 ps-3 pe-2 desktop:hidden">
      <Skeleton
        variant={SkeletonVariant.Text}
        width={SKELETON_SHORT_BAR_WIDTH}
        height={SKELETON_BAR_HEIGHT}
        tone={SkeletonTone.Base}
        className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full')}
      />
      <Skeleton
        variant={SkeletonVariant.Text}
        width={SKELETON_BAR_WIDTHS[0]}
        height={SKELETON_BAR_HEIGHT}
        tone={SkeletonTone.Sunken}
        className={SKELETON_BAR_CLASS_NAME}
      />
    </div>

    {/* Desktop: the Files heading row above the file tree. */}
    <div className="hidden flex-col gap-5 desktop:flex">
      <Skeleton
        variant={SkeletonVariant.Text}
        width={SKELETON_SHORT_BAR_WIDTH}
        height={SKELETON_BAR_HEIGHT}
        tone={SkeletonTone.Sunken}
        className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full')}
      />
      <div className="flex flex-col gap-2">
        {Array.from({ length: TREE_ROW_COUNT }, (_, index) => (
          <SkeletonListRow
            key={index}
            textWidth={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
            textTone={index % 2 === 0 ? SkeletonTone.Sunken : SkeletonTone.Base}
          />
        ))}
      </div>
    </div>
  </>
);
