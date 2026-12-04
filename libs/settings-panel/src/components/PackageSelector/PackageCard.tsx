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
  const { resetLabel } = item;
  const tintVars: CSSProperties | undefined = item.iconTint
    ? ({
        '--sp-package-icon-bg': item.iconTint.background,
        '--sp-package-icon-fg': item.iconTint.foreground,
      } as CSSProperties)
    : undefined;

  return (
    <CardShell
      className={mergeClasses(
        // Radius, padding, the transparent 2px border, the shadow and the hover lift are `CardShell`'s own.
        'min-w-0 flex-row items-center gap-3 outline-offset-2 has-focus-visible:outline-2 desktop:min-h-28',
        styles.card,
        isSelected && styles.selected,
        PACKAGE_SELECTOR_CLASS.card,
        isSelected && PACKAGE_SELECTOR_CLASS.cardSelected,
      )}
    >
      {/*
        A visually hidden native radio, not the kit `Radio`: the mockup marks the
        pick with the card border only and has no radio circle, while the native
        input still gives the group its arrow-key behaviour. The label covers the
        whole card, so a click anywhere picks it.
      */}
      <label className="absolute inset-0 cursor-pointer rounded-[inherit]">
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
      </label>
      <div className="pointer-events-none relative flex min-w-0 grow items-center gap-3">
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
                {/*
                  The title takes pointer events so its ellipsis tooltip opens on
                  hover, which also keeps clicks from reaching the label below; this
                  handler picks the card for them. Keyboard users pick through the radio.
                */}
                <span
                  className="pointer-events-auto min-w-0"
                  onClick={() => onSelect(item.id)}
                >
                  <EllipsisTooltip
                    id={titleId}
                    text={item.title}
                    className={mergeClasses(
                      typography.titleClassName,
                      styles.title,
                    )}
                  />
                </span>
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
                      className="pointer-events-auto shrink-0"
                    />
                  </Tooltip>
                )}
              </div>
              <span
                id={subtitleId}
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
          <div id={monthId} className="flex min-w-0 grow flex-col gap-2">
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
