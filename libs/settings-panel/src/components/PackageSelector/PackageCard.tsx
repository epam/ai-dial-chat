import { mergeClasses } from '@epam/ai-dial-chat-shared';
import {
  DIAL_ICON_SIZE,
  DIAL_KIT_ICON_STROKE,
  ElementSize,
  EllipsisTooltip,
  GhostIconButton,
  ProgressBar,
  ProgressBarRole,
  Tooltip,
} from '@epam/ai-dial-ui-kit';
import {
  IconCalendarEvent,
  IconCheck,
  IconInfoCircle,
  IconPackage,
  IconTrendingUp,
} from '@tabler/icons-react';
import { useId, type CSSProperties, type FC } from 'react';
import { PACKAGE_SELECTOR_CLASS } from '../../constants/public-class-names';
import type {
  PackageCardItem,
  PackageSelectorLabels,
  PackageSelectorTypography,
} from '../../models/package-selector-props';
import { PackageStatus } from '../../types/package-status';
import styles from './PackageSelector.module.scss';

const PROGRESS_FILL_CLASS: Record<PackageStatus, string> = {
  [PackageStatus.WithinLimits]: styles.progressFillDefault,
  [PackageStatus.RunningLow]: styles.progressFillWarning,
  [PackageStatus.LimitReached]: styles.progressFillError,
};

const PERCENT_CLASS: Record<PackageStatus, string | undefined> = {
  [PackageStatus.WithinLimits]: undefined,
  [PackageStatus.RunningLow]: styles.percentWarning,
  [PackageStatus.LimitReached]: styles.percentError,
};

interface PackageCardProps {
  item: PackageCardItem;
  /** `name` shared by the radios of the group. */
  groupName: string;
  isSelected: boolean;
  onSelect: (id: string) => void;
  labels: Required<PackageSelectorLabels>;
  typography: Required<PackageSelectorTypography>;
}

/** One selectable package: a radio card with the month figures, the projection and the reset date. */
export const PackageCard: FC<PackageCardProps> = ({
  item,
  groupName,
  isSelected,
  onSelect,
  labels,
  typography,
}) => {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const subtitleId = `${baseId}-subtitle`;
  const monthId = `${baseId}-month`;
  const status = item.status ?? PackageStatus.WithinLimits;
  const sliceLines = item.sliceLines ?? [];
  const resetLabel =
    item.resetLabel && item.isPerModel
      ? `${item.resetLabel} · ${labels.perModel}`
      : item.resetLabel;
  const tintVars: CSSProperties | undefined = item.iconTint
    ? ({
        '--sp-package-icon-bg': item.iconTint.background,
        '--sp-package-icon-fg': item.iconTint.foreground,
      } as CSSProperties)
    : undefined;

  return (
    <div
      className={mergeClasses(
        'relative flex min-w-0 rounded-xl border-2 border-solid outline-offset-2 focus-within:outline-2',
        styles.card,
        isSelected && styles.selected,
        PACKAGE_SELECTOR_CLASS.card,
        isSelected && PACKAGE_SELECTOR_CLASS.cardSelected,
      )}
    >
      <label className="flex min-w-0 grow cursor-pointer items-start gap-3 p-4">
        <input
          type="radio"
          name={groupName}
          value={item.id}
          checked={isSelected}
          onChange={() => onSelect(item.id)}
          aria-labelledby={titleId}
          aria-describedby={`${subtitleId} ${monthId}`}
          className="sr-only"
        />
        <span
          aria-hidden
          className={mergeClasses(
            'flex size-10 shrink-0 items-center justify-center rounded-lg',
            styles.iconTile,
          )}
          style={tintVars}
        >
          <IconPackage
            size={DIAL_ICON_SIZE.MD}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
          />
        </span>
        <span className="flex min-w-0 grow flex-col gap-2">
          <span
            className={mergeClasses(
              'flex min-w-0 items-center gap-1',
              sliceLines.length > 0 && 'pe-18',
            )}
          >
            <EllipsisTooltip
              id={titleId}
              text={item.title}
              className={mergeClasses(typography.titleClassName, styles.title)}
            />
          </span>
          <span
            id={subtitleId}
            className={mergeClasses(
              'wrap-break-word',
              typography.detailClassName,
              styles.detail,
            )}
          >
            {item.subtitle}
          </span>
          <span id={monthId} className="flex min-w-0 flex-col gap-2">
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
                      'h-1! w-full',
                      styles.progressTrack,
                      PROGRESS_FILL_CLASS[status],
                    )}
                    aria-label={item.title}
                    aria-valuetext={item.progress.valueText}
                  />
                )}
              </>
            )}
            {item.onPaceLabel && (
              <span
                className={mergeClasses(
                  'flex items-start gap-1',
                  typography.detailClassName,
                  styles.detail,
                )}
              >
                <IconTrendingUp
                  size={DIAL_ICON_SIZE.SM}
                  stroke={DIAL_KIT_ICON_STROKE}
                  aria-hidden
                  className="mt-0.5 shrink-0 rtl:scale-x-[-1]"
                />
                <span className="wrap-break-word">{item.onPaceLabel}</span>
              </span>
            )}
            {resetLabel && (
              <span
                className={mergeClasses(
                  'flex items-start gap-1',
                  typography.detailClassName,
                  styles.detail,
                )}
              >
                <IconCalendarEvent
                  size={DIAL_ICON_SIZE.SM}
                  stroke={DIAL_KIT_ICON_STROKE}
                  aria-hidden
                  className="mt-0.5 shrink-0"
                />
                <span className="wrap-break-word">{resetLabel}</span>
              </span>
            )}
          </span>
        </span>
        {isSelected && (
          <IconCheck
            size={DIAL_ICON_SIZE.MD}
            stroke={DIAL_KIT_ICON_STROKE}
            aria-hidden
            className={mergeClasses('shrink-0', styles.checkMark)}
          />
        )}
      </label>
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
            className="absolute inset-e-12 top-3"
          />
        </Tooltip>
      )}
    </div>
  );
};
