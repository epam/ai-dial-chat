import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  CardShell,
  ElementSize,
  EllipsisTooltip,
  GhostIconButton,
  ProgressBar,
  ProgressBarRole,
  Tooltip,
} from '@epam/ai-dial-ui-kit';
import {
  IconInfoCircle,
  IconPackage,
  IconRefresh,
  IconTrendingUp,
} from '@tabler/icons-react';
import type { CSSProperties, FC } from 'react';
import { BUDGET_ASSIGNMENTS_CLASS } from '../../constants/public-class-names';
import type {
  BudgetCardItem,
  BudgetCardListLabels,
  BudgetCardListTypography,
} from '../../models/budget-card-list-props';
import { BudgetStatus } from '../../types/budget-status';
import styles from './BudgetCardList.module.scss';

const PROGRESS_FILL_CLASS: Record<BudgetStatus, string> = {
  [BudgetStatus.WithinLimits]: styles.progressFillDefault,
  [BudgetStatus.RunningLow]: styles.progressFillWarning,
  [BudgetStatus.LimitReached]: styles.progressFillError,
};

const PERCENT_CLASS: Record<BudgetStatus, string | undefined> = {
  [BudgetStatus.WithinLimits]: undefined,
  [BudgetStatus.RunningLow]: styles.percentWarning,
  [BudgetStatus.LimitReached]: styles.percentError,
};

interface BudgetCardProps {
  item: BudgetCardItem;
  labels: Required<BudgetCardListLabels>;
  typography: Required<BudgetCardListTypography>;
}

/** One read-only budget: a card with the month figures, the projection and the reset date. */
export const BudgetCard: FC<BudgetCardProps> = ({
  item,
  labels,
  typography,
}) => {
  const status = item.status ?? BudgetStatus.WithinLimits;
  const sliceLines = item.sliceLines ?? [];
  const { resetLabel } = item;
  const tintVars: CSSProperties | undefined = item.iconTint
    ? ({
        '--sp-budget-icon-bg': item.iconTint.background,
        '--sp-budget-icon-fg': item.iconTint.foreground,
      } as CSSProperties)
    : undefined;

  return (
    <CardShell
      className={mergeClasses(
        // Radius, the transparent 2px border and the resting shadow are `CardShell`'s own; its hover lift and stronger shadow are cancelled in the stylesheet. `py-4.5` (18px) replaces its 20px block padding so the content row (72px) plus padding and border lands on 112px.
        'min-w-0 flex-row items-center gap-3 py-4.5 desktop:min-h-28',
        styles.card,
        BUDGET_ASSIGNMENTS_CLASS.card,
      )}
    >
      <div className="relative flex min-w-0 grow items-center gap-3">
        <div className="flex min-w-0 grow flex-col gap-3 desktop:flex-row desktop:items-center desktop:gap-6">
          <div className="flex min-w-0 items-center gap-3 desktop:w-60 desktop:shrink-0">
            <span
              aria-hidden
              className={mergeClasses(
                'flex size-13 shrink-0 items-center justify-center rounded-lg',
                styles.iconTile,
              )}
              style={tintVars}
            >
              <IconPackage
                size={DIAL_ICON_SIZE.LG}
                stroke={DIAL_KIT_ICON_STROKE}
                aria-hidden
              />
            </span>
            <div className="flex min-w-0 grow flex-col gap-1">
              <div className="flex min-w-0 items-center gap-1">
                <EllipsisTooltip
                  text={item.title}
                  className={mergeClasses(
                    typography.titleClassName,
                    styles.title,
                  )}
                />
                {sliceLines.length > 0 && (
                  <Tooltip
                    asChild
                    tooltip={
                      <ul className="m-0 list-none p-0">
                        {sliceLines.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    }
                  >
                    <GhostIconButton
                      icon={
                        <IconInfoCircle
                          size={DIAL_ICON_SIZE.SM}
                          stroke={DIAL_KIT_ICON_STROKE}
                          aria-hidden
                        />
                      }
                      aria-label={labels.perModelInfo}
                      className="shrink-0"
                    />
                  </Tooltip>
                )}
              </div>
              <span
                className={mergeClasses(
                  'wrap-break-word',
                  typography.subtitleClassName,
                  styles.detail,
                )}
              >
                {item.subtitle}
              </span>
            </div>
          </div>
          <div className="flex min-w-0 grow flex-col gap-2">
            {item.hasNoSpend ? (
              <span
                className={mergeClasses(
                  'wrap-break-word',
                  typography.detailClassName,
                  styles.detail,
                )}
              >
                {labels.noSpend}
              </span>
            ) : (
              <>
                {item.amountLabel !== undefined && (
                  <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span
                      className={mergeClasses(
                        typography.amountClassName,
                        styles.amount,
                      )}
                    >
                      {item.amountLabel}
                    </span>
                    {item.amountCaption && (
                      <span
                        className={mergeClasses(
                          'wrap-break-word',
                          typography.captionClassName,
                          styles.detail,
                        )}
                      >
                        {item.amountCaption}
                      </span>
                    )}
                    {item.percentLabel && (
                      <span
                        className={mergeClasses(
                          'ms-auto',
                          typography.captionClassName,
                          styles.detail,
                          PERCENT_CLASS[status],
                        )}
                      >
                        {item.percentLabel}
                      </span>
                    )}
                  </span>
                )}
                {item.progress && (
                  <ProgressBar
                    role={ProgressBarRole.Meter}
                    value={item.progress.fillPercent}
                    max={100}
                    size={ElementSize.Small}
                    className={mergeClasses(
                      'w-full',
                      styles.progressTrack,
                      PROGRESS_FILL_CLASS[status],
                    )}
                    aria-label={item.title}
                    aria-valuetext={item.progress.valueText}
                  />
                )}
              </>
            )}
            {(item.onPaceLabel || resetLabel) && (
              <span className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                {item.onPaceLabel && (
                  <span
                    className={mergeClasses(
                      'flex items-start gap-1',
                      typography.detailClassName,
                      styles.detail,
                    )}
                  >
                    <IconTrendingUp
                      size={DIAL_ICON_SIZE.MD}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                      className="shrink-0 rtl:scale-x-[-1]"
                    />
                    <span className="wrap-break-word">{item.onPaceLabel}</span>
                  </span>
                )}
                {resetLabel && (
                  <span
                    className={mergeClasses(
                      'ms-auto flex items-start gap-1',
                      typography.detailClassName,
                      styles.detail,
                    )}
                  >
                    <IconRefresh
                      size={DIAL_ICON_SIZE.MD}
                      stroke={DIAL_KIT_ICON_STROKE}
                      aria-hidden
                      className="shrink-0"
                    />
                    <span className="wrap-break-word">{resetLabel}</span>
                  </span>
                )}
              </span>
            )}
          </div>
        </div>
      </div>
    </CardShell>
  );
};
