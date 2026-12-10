import type { ReactNode } from 'react';
import type { ScheduledTaskRunStatus } from '../types/scheduled-task-run-status';
import type { ScheduledTaskRunItem } from './scheduled-task-run-item';

/** Localized labels used by the {@link ScheduledTaskRunHistoryList} component. */
export interface ScheduledTaskRunHistoryListLabels {
  /** Accessible label applied to the row list, e.g. "History". */
  historyTitle: string;
  /** Message shown when `items` is empty and `isLoading` is `false`. */
  emptyLabel: string;
  /** Announced while the first-page skeleton is shown. Defaults to `'Loading run history'`. */
  loadingLabel?: string;
  /** Secondary line under `emptyLabel`. Omitted when not set. */
  emptyDescription?: string;
  /** Message shown alongside the retry action when `error` is set. */
  errorLabel: string;
  /** Label for the retry action shown alongside `error`. */
  retryLabel: string;
  /** Per-status label used to build each run row's accessible name, e.g. `{ success: 'Succeeded', ... }`. */
  runStatusLabels: Record<ScheduledTaskRunStatus, string>;
  /** Appended to the current run row's accessible name, e.g. "Current run". Omit to skip the accessible current-run suffix. */
  currentRunLabel?: string;
  /** `sr-only` label announced alongside the unread-dot indicator on a row whose `isUnread` is `true`. Defaults to `'Unread'`. */
  unreadIndicatorLabel?: string;
  /** Label of the link inside an expanded failed run's details that opens its conversation. Defaults to `'Open conversation'`. */
  openConversationLabel?: string;
}

/**
 * Color overrides for the {@link ScheduledTaskRunHistoryList} component, applied
 * as CSS custom properties with app theme fallbacks.
 */
export interface ScheduledTaskRunHistoryListColors {
  /** Success status icon color. Fallback: `--text-secondary`. */
  successIconColor?: string;
  /** Error status icon color. Fallback: `--text-error`. */
  errorIconColor?: string;
  /** Missed status icon color. Fallback: `--text-secondary`. */
  missedIconColor?: string;
  /** Error/empty message text color. Fallback: `--text-secondary`. */
  subtitleTextColor?: string;
  /** Current-run row background. Fallback: `--bg-control-accent-alpha-active`. */
  currentRunBackground?: string;
  /** Duration text color on the current-run row. Fallback: `--text-primary`. */
  currentRunSubtitleTextColor?: string;
  /** Unread-dot indicator fill color. Fallback: `--text-accent`. */
  unreadDotColor?: string;
  /** Error text color inside an expanded failed run's details. Fallback: `--text-secondary`. */
  errorDetailsTextColor?: string;
  /** Expand/collapse chevron color on a failed run's row. Fallback: `--text-secondary`. */
  chevronIconColor?: string;
}

/** Typography overrides for the {@link ScheduledTaskRunHistoryList} component. */
export interface ScheduledTaskRunHistoryListTypography {
  /** CSS class applied to each viewed run row's timestamp text. Defaults to `'dial-small-paragraph-text'`. */
  runTimestampClassName?: string;
  /** CSS class applied to each not-yet-viewed run row's (`isUnread`) timestamp text, rendered semibold by default. Defaults to `'dial-small-paragraph-semi-text'`. */
  runTimestampUnreadClassName?: string;
  /** CSS class applied to the error and empty-state messages. Defaults to `'dial-body-text'`. */
  subtitleClassName?: string;
  /** CSS class applied to the error text inside an expanded failed run's details. Defaults to `'dial-tiny-text'`. */
  errorDetailsClassName?: string;
}

/** Style overrides for the {@link ScheduledTaskRunHistoryList} component. */
export interface ScheduledTaskRunHistoryListStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: ScheduledTaskRunHistoryListColors;
  /** Typography class overrides. */
  typography?: ScheduledTaskRunHistoryListTypography;
  /** Minimum row height. Fallback: `32px`. */
  rowMinHeight?: string;
  /** Background of an interactive run row on hover. Defaults to `--bg-control-accent-alpha-hover-subtle`. */
  rowHoverBackground?: string;
  /** Background of an interactive run row on keyboard focus. Defaults to `rowHoverBackground`. */
  rowFocusBackground?: string;
  /** Outline color of an interactive run row on keyboard focus. Defaults to `--text-accent`. */
  rowFocusOutline?: string;
  /** Header background of an expanded failed run row. Defaults to `--bg-control-accent-alpha-active`. */
  rowExpandedBackground?: string;
}

/** Props for the {@link ScheduledTaskRunHistoryList} component. */
export interface ScheduledTaskRunHistoryListProps {
  /** Runs to render, in the order they should display (server order, newest first). */
  items: ScheduledTaskRunItem[];
  /** When `true` and `items` is empty, shows `skeletonCount` placeholder rows under one shimmer instead of `labels.emptyLabel`, timed by the kit's `useSkeletonTiming` (shown only after its delay, then kept for its minimum display time). Defaults to `false`. */
  isLoading?: boolean;
  /** When `true`, `skeletonCount` placeholder rows render below the loaded rows, timed by their own `useSkeletonTiming`: a page that arrives within the kit's delay draws none (the rows hold their space invisibly), and drawn rows stay for its minimum display time. Defaults to `false`. */
  isLoadingMore?: boolean;
  /** Number of placeholder rows shown during `isLoading`/`isLoadingMore`. Defaults to `6`. */
  skeletonCount?: number;
  /** When set, shows an error message and retry action instead of `items`. */
  error?: Error | null;
  /** Called when the user activates the retry action shown alongside `error`. */
  onRetry?: () => void;
  /** The `id` of the run to render with the current-run visual and accessible treatment. Omit to mark no row as current. */
  currentRunId?: string;
  /** Called with the run when the user clicks a row whose `conversationId` is set, or the "Open conversation" link in an expanded failed run that has one. Rows without a `conversationId` never invoke this, regardless of whether it is supplied. */
  onRunClick?: (run: ScheduledTaskRunItem) => void;
  /** Localized labels. */
  labels: ScheduledTaskRunHistoryListLabels;
  /**
   * Rendered after the loaded rows (and any load-more skeletons). Hosts supply
   * their own pagination trigger here — a scroll sentinel, a "Show more"
   * button, or nothing — the component has no built-in pagination mechanism.
   */
  footer?: ReactNode;
  /** Style overrides. */
  styles?: ScheduledTaskRunHistoryListStyles;
}
