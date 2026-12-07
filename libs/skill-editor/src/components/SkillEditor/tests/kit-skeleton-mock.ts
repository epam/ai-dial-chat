import type * as Kit from '@epam/ai-dial-ui-kit';

/** The real kit skeleton primitives, timing and sizes, for a spec that stubs the rest of the kit. */
export const pickKitSkeletonExports = (kit: typeof Kit) => ({
  Skeleton: kit.Skeleton,
  SkeletonShimmer: kit.SkeletonShimmer,
  SkeletonListRow: kit.SkeletonListRow,
  SkeletonTone: kit.SkeletonTone,
  SkeletonVariant: kit.SkeletonVariant,
  useSkeletonTiming: kit.useSkeletonTiming,
  SKELETON_BAR_CLASS_NAME: kit.SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT: kit.SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS: kit.SKELETON_BAR_WIDTHS,
  SKELETON_SHORT_BAR_WIDTH: kit.SKELETON_SHORT_BAR_WIDTH,
  SKELETON_CIRCLE_SIZE_LIST: kit.SKELETON_CIRCLE_SIZE_LIST,
  SKELETON_CIRCLE_SIZE_CARD: kit.SKELETON_CIRCLE_SIZE_CARD,
  SKELETON_DELAY_MS: kit.SKELETON_DELAY_MS,
  SKELETON_MIN_DURATION_MS: kit.SKELETON_MIN_DURATION_MS,
});
