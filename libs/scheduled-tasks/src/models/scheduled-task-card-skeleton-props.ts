/** Props for the {@link ScheduledTaskCardSkeleton} component. */
export interface ScheduledTaskCardSkeletonProps {
  /** Position of the card among the placeholders; it picks the title bar's width from the kit's rhythm, so neighbouring cards differ. Defaults to `0`. */
  index?: number;
  /** Extra classes on the card, such as the `placeholderClassName` of `useSkeletonTiming`, so the card holds its space invisibly during the kit's delay. */
  className?: string;
}
