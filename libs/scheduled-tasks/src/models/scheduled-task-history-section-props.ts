import type { ScheduledTaskHistorySectionVariant } from '../types/scheduled-task-history-section-variant';
import type { ScheduledTaskRunStatus } from '../types/scheduled-task-run-status';
import type { ScheduledTaskRunItem } from './scheduled-task-run-item';

/** Localized labels used by the {@link ScheduledTaskHistorySection} component. */
export interface ScheduledTaskHistorySectionLabels {
  /** Title of the History panel, rendered in the card variant's sticky header. */
  historyTitle: string;
  /** Message shown when the task has no runs yet. */
  historyEmptyLabel: string;
  /** Secondary line under `historyEmptyLabel`. Omitted when not set. */
  historyEmptyDescription?: string;
  /** Message shown alongside the retry action when `error` is set. */
  historyErrorLabel: string;
  /** Next-page failure message; falls back to historyErrorLabel. */
  historyLoadMoreErrorLabel?: string;
  /** Label for the retry action shown alongside `error`. */
  historyRetryLabel: string;
  /** Announced via `aria-live` while a load-more runs fetch is in flight. */
  historyLoadingMoreLabel?: string;
  /** Announced while the first-page skeleton is shown. Defaults to `'Loading run history'`. */
  historyLoadingLabel?: string;
  /** Label for the "Show more" button rendered below the loaded runs when `hasMore` is `true`. Required when `onLoadMore` is supplied. */
  historyShowMoreLabel?: string;
  /** Per-status label used to build each run row's accessible name, e.g. `{ success: 'Succeeded', ... }`. */
  runStatusLabels: Record<ScheduledTaskRunStatus, string>;
  /** `sr-only` label announced alongside the unread-dot indicator on a run row whose `isUnread` is `true`. Defaults to `'Unread'`. */
  unreadIndicatorLabel?: string;
  /** Label of the link inside an expanded failed run's details that opens its conversation. Defaults to `'Open conversation'`. */
  openConversationLabel?: string;
}

/** Status-icon and unread-dot color overrides forwarded to the run list. */
export interface ScheduledTaskHistorySectionColors {
  /** Success status icon color. Fallback: `--text-secondary`. */
  successIconColor?: string;
  /** Error status icon color. Fallback: `--text-error`. */
  errorIconColor?: string;
  /** Missed status icon color. Fallback: `--text-secondary`. */
  missedIconColor?: string;
  /** Unread-dot indicator fill color. Fallback: `--text-accent`. */
  unreadDotColor?: string;
  /** Error text color inside an expanded failed run's details. Fallback: `--text-secondary`. */
  errorDetailsTextColor?: string;
  /** Expand/collapse chevron color on a failed run's row. Fallback: `--text-secondary`. */
  chevronIconColor?: string;
}

export interface ScheduledTaskHistorySectionStyles {
  colors?: ScheduledTaskHistorySectionColors;
  /** Maximum height of the scrollable History card. Fallback: `70vh`. */
  maxHeight?: string;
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

/** Props for the {@link ScheduledTaskHistorySection} component. */
export interface ScheduledTaskHistorySectionProps {
  /** Chrome the section renders: the desktop card or the mobile/tablet page flow. */
  variant: ScheduledTaskHistorySectionVariant;
  /** Localized labels. */
  labels: ScheduledTaskHistorySectionLabels;
  /** Pre-formatted "Next run" label shown under the History title. Omit to hide (e.g. when the schedule is paused or inactive). */
  nextRunLabel?: string;
  /** Runs to render, in the order they should display (server order, newest first). */
  items: ScheduledTaskRunItem[];
  /** When `true` and `items` is empty, shows `skeletonCount` placeholder rows instead of `labels.historyEmptyLabel`. Defaults to `false`. */
  isLoading?: boolean;
  /** When `true`, `skeletonCount` placeholder rows render below the loaded rows while the next page is fetched, timed by the kit's `useSkeletonTiming` (none drawn for a page that arrives within its delay). Defaults to `false`. */
  isLoadingMore?: boolean;
  /** Number of placeholder rows shown during `isLoading`/`isLoadingMore`. Defaults to `6`. */
  skeletonCount?: number;
  /** When set, shows an error message and retry action instead of `items`. */
  error?: Error | null;
  /** Called when the user activates the retry action shown alongside `error`. */
  onRetry?: () => void;
  /** Next-page failure, displayed beneath existing runs. */
  loadMoreError?: Error | null;
  /** Retries the failed page without clearing existing runs. */
  onRetryLoadMore?: () => void;
  /** Whether another page of `items` is available beyond what has been loaded. Defaults to `false`. */
  hasMore?: boolean;
  /** Called when the user activates the "Show more" button, rendered while `hasMore` is `true`. Omit to hide the button entirely. */
  onLoadMore?: () => void;
  /** Called with the run when the user clicks a row whose `conversationId` is set, or the "Open conversation" link in an expanded failed run that has one. Rows without a `conversationId` never invoke this, regardless of whether it is supplied. */
  onRunClick?: (run: ScheduledTaskRunItem) => void;
  /** CSS class applied to the "Next run" label. Defaults to `'dial-small-text'`. */
  runTimestampClassName?: string;
  /** CSS class applied to each not-yet-viewed run row's timestamp, one step up from `runTimestampClassName`'s weight on the same 14/20 scale. Defaults to `'dial-small-semi-text'`. */
  runTimestampUnreadClassName?: string;
  /** CSS class applied to the error text inside an expanded failed run's details. Defaults to `'dial-tiny-text'`. */
  errorDetailsClassName?: string;
  /** CSS class applied to the section title in the card variant. Defaults to `'dial-body-semi-text'`. */
  sectionTitleClassName?: string;
  /** Status-icon and unread-dot color overrides forwarded to the run list. */
  colors?: ScheduledTaskHistorySectionColors;
  styles?: ScheduledTaskHistorySectionStyles;
}
