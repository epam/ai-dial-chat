import {
  buildCssVars,
  mergeClasses,
  useIsMobile,
} from '@epam/ai-dial-chat-shared';
import { CardShell, FolderPath, Highlight } from '@epam/ai-dial-ui-kit';
import type { FC } from 'react';
import { SCHEDULED_TASKS_CLASS } from '../../constants/public-class-names';
import type { ScheduledTaskCardProps } from '../../models/scheduled-task-card-props';
import { ScheduledTaskStatus } from '../../types/scheduled-task-status';
import { getScheduledTaskStatus } from '../../utils/scheduled-task-status';
import { ScheduledTaskStatusPill } from '../ScheduledTaskStatusPill/ScheduledTaskStatusPill';
import styles from './ScheduledTaskCard.module.scss';

/**
 * Single scheduled-task card: title, optional "new" badge and description,
 * status pill (the schedule label, or a "Paused"/"Completed" badge when the
 * resolved status is paused/completed — via `getScheduledTaskStatus`), and
 * location breadcrumb. Renders on the shared `CardShell` from
 * `@epam/ai-dial-ui-kit` (radius, padding, shadow, hover lift), the same
 * shell the Catalog browse card uses. From the desktop breakpoint up the card
 * has a fixed height and a one-line title; below it the card sizes to its
 * content with a two-line title. A long description is clamped with an
 * ellipsis (three lines on desktop, two below) — values too long to break at
 * a space (a long URL and the like) wrap inside the card instead of
 * stretching it past its grid track — and the status pill (plus the
 * location breadcrumb, when present) is pinned to the bottom regardless of
 * description length.
 */
export const ScheduledTaskCard: FC<ScheduledTaskCardProps> = ({
  item,
  searchQuery = '',
  onCardClick,
  labels,
  styles: cardStyles,
  className,
}) => {
  /*
   * `Highlight` takes a numeric `maxLines`, so the two-line mobile title
   * branches in JS rather than CSS.
   */
  const isMobile = useIsMobile();
  const newBadgeLabel = item.newBadgeLabel ?? labels?.newBadgeLabel ?? 'NEW';
  const pausedBadgeLabel = labels?.pausedBadgeLabel ?? 'Paused';
  const completedBadgeLabel = labels?.completedBadgeLabel ?? 'Completed';

  const { colors, typography } = cardStyles ?? {};
  const titleClassName = typography?.titleClassName ?? 'dial-body-semi-text';
  const descriptionClassName =
    typography?.descriptionClassName ?? 'dial-small-paragraph-text';
  const scheduleLabelClassName =
    typography?.scheduleLabelClassName ?? 'dial-tiny-text';
  const pausedBadgeClassName =
    typography?.pausedBadgeClassName ?? 'dial-tiny-text';
  const completedBadgeClassName =
    typography?.completedBadgeClassName ?? 'dial-tiny-text';

  const locationLabelClassName =
    typography?.locationLabelClassName ?? 'dial-tiny-text';
  const locationLeafClassName =
    typography?.locationLeafClassName ?? 'dial-tiny-semi-text';
  const newBadgeClassName =
    typography?.newBadgeClassName ?? 'dial-tiny-semi-text';

  /*
   * Status resolution: the pill takes a pre-resolved status/text pair, so the
   * card maps each status to its text and typography class here. Enum-keyed,
   * so adding a status member without an entry fails to compile — no inline
   * per-status branches. Built per render, unlike the pill's module-scope
   * presentation record, because the values are per-render props (the item's
   * schedule label and the caller's labels/typography classes), not static.
   */
  const status = getScheduledTaskStatus(item);
  const statusSources: Record<
    ScheduledTaskStatus,
    { text: string; textClassName: string }
  > = {
    [ScheduledTaskStatus.Scheduled]: {
      text: item.scheduleLabel,
      textClassName: scheduleLabelClassName,
    },
    [ScheduledTaskStatus.Paused]: {
      text: pausedBadgeLabel,
      textClassName: pausedBadgeClassName,
    },
    [ScheduledTaskStatus.Completed]: {
      text: completedBadgeLabel,
      textClassName: completedBadgeClassName,
    },
  };
  const { text: statusText, textClassName: statusTextClassName } =
    statusSources[status];

  const cssVars = buildCssVars({
    '--stc-title-text': colors?.titleText,
    '--stc-desc-text': colors?.descriptionText,
    '--stc-pill-bg': colors?.schedulePillBackground,
    '--stc-pill-border': colors?.schedulePillBorder,
    '--stc-schedule-label-text': colors?.scheduleLabelText,
    '--stc-location-label-text': colors?.locationLabelText,
    '--stc-location-leaf-text': colors?.locationLeafText,
    '--stc-new-badge-bg': colors?.newBadgeBackground,
    '--stc-new-badge-text': colors?.newBadgeText,
    '--stc-location-divider-border': colors?.locationDividerBorder,
    '--stc-paused-bg': colors?.pausedBadgeBackground,
    '--stc-paused-border': colors?.pausedBadgeBorder,
    '--stc-paused-text': colors?.pausedBadgeText,
    '--stc-completed-bg': colors?.completedBadgeBackground,
    '--stc-completed-border': colors?.completedBadgeBorder,
    '--stc-completed-text': colors?.completedBadgeText,
    '--stc-focus-outline': colors?.focusOutline,
  });

  const title = (
    <Highlight
      text={item.displayName}
      query={searchQuery}
      maxLines={isMobile ? 2 : 1}
      className={mergeClasses(
        titleClassName,
        styles.title,
        onCardClick && styles.aboveButton,
      )}
    />
  );

  /*
   * `CardShell` renders an `<article>`, which may not take `role="button"`
   * (axe `aria-allowed-role`), so a clickable card is a stretched button: the
   * title's `<button>` covers the card through its `::after`.
   */
  return (
    <CardShell
      aria-label={item.displayName}
      style={cssVars}
      className={mergeClasses(
        /*
         * min-w-0 lets the card shrink below its content's min-content width
         * inside its grid track, so an unbreakable description value wraps
         * instead of stretching the card past the grid.
         */
        'h-(--st-card-height,232px) min-w-0',
        styles.card,
        onCardClick &&
          'relative has-focus-visible:translate-y-[-3px] has-focus-visible:shadow-lg motion-reduce:has-focus-visible:translate-y-0',
        onCardClick && styles.interactive,
        className,
        SCHEDULED_TASKS_CLASS.card,
      )}
    >
      <div className="flex min-w-0 shrink-0 items-start gap-2 desktop:items-center">
        {onCardClick ? (
          <button
            type="button"
            onClick={() => onCardClick(item.id)}
            className={mergeClasses('min-w-0 text-start', styles.cardButton)}
          >
            {title}
          </button>
        ) : (
          title
        )}
        {item.isNew && (
          <span
            className={mergeClasses(
              'shrink-0 rounded-full px-2 py-0.5',
              newBadgeClassName,
              styles.newBadge,
            )}
          >
            {newBadgeLabel}
          </span>
        )}
      </div>

      {item.descriptionPreview && (
        /*
         * min-w-0 + anywhere-wrapping so the clamp truncates with an
         * ellipsis instead of overflowing the card when the preview
         * contains a token too long to break at a space (a URL or the
         * like). Whitespace collapses (the default, no pre-wrap) — the
         * preview is the raw textarea description, and preserved blank
         * lines would spend the whole clamp budget before any text. No
         * flex-1: the clamp hides lines past the ellipsis only while the
         * box keeps its auto height, and the footer's mt-auto already pins
         * it to the bottom.
         */
        <p
          className={mergeClasses(
            'line-clamp-3 min-h-0 min-w-0 overflow-hidden wrap-anywhere',
            descriptionClassName,
            styles.description,
          )}
        >
          {item.descriptionPreview}
        </p>
      )}

      <div className="mt-auto flex shrink-0 flex-col gap-3">
        <div className="flex min-h-[28px] items-center">
          <ScheduledTaskStatusPill
            status={status}
            text={statusText}
            textClassName={statusTextClassName}
          />
        </div>

        {item.locationSegments && item.locationSegments.length > 0 && (
          <FolderPath
            segments={item.locationSegments}
            labelClassName={mergeClasses(
              locationLabelClassName,
              styles.locationLabel,
            )}
            leafClassName={mergeClasses(
              locationLeafClassName,
              styles.locationLeaf,
            )}
            className={mergeClasses('pt-3', styles.locationDivider)}
          />
        )}
      </div>
    </CardShell>
  );
};
