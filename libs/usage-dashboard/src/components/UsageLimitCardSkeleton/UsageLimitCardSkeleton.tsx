import { buildCssVars, mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  SKELETON_BAR_CLASS_NAME,
  SKELETON_BAR_HEIGHT,
  SKELETON_BAR_WIDTHS,
  SKELETON_SHORT_BAR_WIDTH,
  Skeleton,
  SkeletonTone,
  SkeletonVariant,
} from '@epam/ai-dial-ui-kit';
import { CSSProperties, FC, ReactNode } from 'react';
import type { UsageLimitCardGroupStyles } from '../../models/usage-limit-card-props';
import cardStyles from '../UsageLimitCard/UsageLimitCard.module.scss';

/** Props for `UsageLimitCardSkeleton`. */
export interface UsageLimitCardSkeletonProps {
  /** Number of placeholder cards. */
  count: number;
  /** The card styles, so host typography and card background apply to the placeholders too. */
  styles?: UsageLimitCardGroupStyles;
}

/** Props for `UsageSkeletonLine`. */
export interface UsageSkeletonLineProps {
  /** Typography class of the real line, so the placeholder line has its height. */
  className: string;
  /** The skeleton bar. */
  children: ReactNode;
}

/** One placeholder text line as tall as the real line: `min-h-lh` takes the typography class's line height, and the bar is centred in it. */
export const UsageSkeletonLine: FC<UsageSkeletonLineProps> = ({
  className,
  children,
}) => (
  <div className={mergeClasses('flex min-h-lh items-center', className)}>
    {children}
  </div>
);

/** Placeholder usage cards (title, amount, caption and reset bars) laid out like `UsageLimitCardGroup`; the caller supplies the shimmer. */
export const UsageLimitCardSkeleton: FC<UsageLimitCardSkeletonProps> = ({
  count,
  styles,
}) => {
  const {
    titleClassName = 'dial-body-semi-text',
    amountClassName = 'dial-display1-text',
    secondaryAmountClassName = 'dial-small-text',
    resetLabelClassName = 'dial-tiny-text',
  } = styles?.typography ?? {};
  const cssVars = buildCssVars({
    '--uld-card-bg': styles?.colors?.cardBackground,
  });

  return (
    <div
      className="grid grid-cols-1 gap-4 desktop:grid-cols-[repeat(var(--uld-card-count),minmax(0,1fr))]"
      style={{ '--uld-card-count': count } as CSSProperties}
    >
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className={mergeClasses(
            'flex min-w-0 flex-col gap-4 rounded-xl px-6 py-5 shadow-md',
            cardStyles.card,
          )}
          style={cssVars}
        >
          <UsageSkeletonLine className={titleClassName}>
            <Skeleton
              variant={SkeletonVariant.Text}
              width={SKELETON_BAR_WIDTHS[index % SKELETON_BAR_WIDTHS.length]}
              height={SKELETON_BAR_HEIGHT}
              tone={SkeletonTone.Sunken}
              className={SKELETON_BAR_CLASS_NAME}
            />
          </UsageSkeletonLine>
          <div className="flex flex-col gap-2">
            <UsageSkeletonLine className={amountClassName}>
              <Skeleton
                variant={SkeletonVariant.Text}
                width={
                  SKELETON_BAR_WIDTHS[(index + 1) % SKELETON_BAR_WIDTHS.length]
                }
                height={SKELETON_BAR_HEIGHT}
                tone={SkeletonTone.Sunken}
                className={SKELETON_BAR_CLASS_NAME}
              />
            </UsageSkeletonLine>
            <UsageSkeletonLine className={secondaryAmountClassName}>
              <Skeleton
                variant={SkeletonVariant.Text}
                width="100%"
                height={SKELETON_BAR_HEIGHT}
                tone={SkeletonTone.Base}
                className={SKELETON_BAR_CLASS_NAME}
              />
            </UsageSkeletonLine>
            <UsageSkeletonLine className={resetLabelClassName}>
              <Skeleton
                variant={SkeletonVariant.Text}
                width={SKELETON_SHORT_BAR_WIDTH}
                height={SKELETON_BAR_HEIGHT}
                tone={SkeletonTone.Base}
                className={mergeClasses(SKELETON_BAR_CLASS_NAME, 'max-w-full')}
              />
            </UsageSkeletonLine>
          </div>
        </div>
      ))}
    </div>
  );
};
