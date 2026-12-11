import {
  ModelLimitsLabels,
  ModelLimitStatus,
} from '../models/model-limits-props';

/* The stylesheet class of each status's badge; `null` where no badge renders. */
const BADGE_CLASS_KEY: Record<
  ModelLimitStatus,
  'defaultBadge' | 'warningBadge' | 'errorBadge' | null
> = {
  [ModelLimitStatus.WithinLimits]: 'defaultBadge',
  [ModelLimitStatus.RunningLow]: 'warningBadge',
  [ModelLimitStatus.LimitReached]: 'errorBadge',
  [ModelLimitStatus.NoLimit]: null,
  [ModelLimitStatus.Unavailable]: null,
};

/* The `ModelLimitsLabels` field holding each status's Status text. */
const BADGE_LABEL_KEY: Record<
  ModelLimitStatus,
  Extract<keyof ModelLimitsLabels, `${string}BadgeLabel`>
> = {
  [ModelLimitStatus.WithinLimits]: 'withinLimitsBadgeLabel',
  [ModelLimitStatus.RunningLow]: 'runningLowBadgeLabel',
  [ModelLimitStatus.LimitReached]: 'limitReachedBadgeLabel',
  [ModelLimitStatus.NoLimit]: 'noLimitBadgeLabel',
  [ModelLimitStatus.Unavailable]: 'unavailableBadgeLabel',
};

/** Returns the badge class from `classes` for a status that renders a badge, or `undefined` for `NoLimit`/`Unavailable`. */
export const getBadgeClassName = (
  status: ModelLimitStatus,
  classes: Readonly<Record<string, string>>,
): string | undefined => {
  const key = BADGE_CLASS_KEY[status];
  return key == null ? undefined : classes[key];
};

/** Returns the host-supplied Status text for `status`. */
export const getBadgeLabel = (
  status: ModelLimitStatus,
  labels: ModelLimitsLabels,
): string => labels[BADGE_LABEL_KEY[status]];
