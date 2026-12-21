import type { BudgetOptionLabelColors } from '@epam/ai-dial-chat-shared';
import type { ReactNode } from 'react';
import type { ScheduledTaskRunStatus } from '../types/scheduled-task-run-status';
import type { ScheduledTaskBudgetDisplay } from './scheduled-task-budget-props';
import type { ScheduledTaskInstructionsMarkdownLabels } from './scheduled-task-instructions';
import type { ScheduledTaskRunItem } from './scheduled-task-run-item';

/** Localized labels used by the {@link ScheduledTaskDetailView} component. */
export interface ScheduledTaskDetailViewLabels extends ScheduledTaskInstructionsMarkdownLabels {
  /** Accessible label for the back-navigation control. */
  backAriaLabel: string;
  /** Label for the header's Edit action. Shown only when `onEdit` is supplied. */
  editButtonLabel: string;
  /** Label for the header's manual execution action. Shown only when `onStartNow` is supplied. */
  startNowButtonLabel?: string;
  /** Label displayed while a manual execution request is pending. */
  startingLabel?: string;
  /** Reason shown as the tooltip and accessible description of the disabled manual execution action while `isStartNowBusy` is `true`. When omitted, no reason is exposed. */
  startNowBusyLabel?: string;
  /** Label for the header's destructive Delete action. Shown only when `onDelete` is supplied. */
  deleteButtonLabel: string;
  /** Label of the read-only indicator shown next to the title when `isDeleted` is `true`. */
  deletedStateLabel: string;
  /** Message shown alongside the page-level retry action when `error` is set, and announced by the view's status region once the error is shown. */
  errorLabel: string;
  /** Announced while the task skeleton is shown (`isLoading`). Defaults to `'Loading scheduled task'`. */
  loadingAriaLabel?: string;
  /** Announced while the model/agent field's placeholder value is shown (`isModelLoading`). Defaults to `'Loading model or agent'`. */
  modelLoadingLabel?: string;
  /** Announced while the skill field's placeholder value is shown (`isSkillsLoading`). Defaults to `'Loading skills'`. */
  skillsLoadingLabel?: string;
  /** Title of the Details section. */
  detailsTitle: string;
  /** Label for the description field. */
  descriptionLabel: string;
  /** Label for the model/agent field. */
  modelLabel: string;
  /** Label for the recurrence field, e.g. "Repeats". */
  repeatsLabel: string;
  /** Label for the activity-window field, e.g. "Active". Shown only for a recurring task whose window is bounded. */
  activeWindowLabel: string;
  /** Accessible name and visible label of the header's Active switch. Distinct from `activeWindowLabel`, which describes the cron activity date window. Shown only when `isActive` is defined and `isCompleted`/`isDeleted` are not `true`. */
  activeStatusLabel: string;
  /** Label for the completed-state field in the Details section, e.g. "Status". */
  completedFieldLabel: string;
  /** Label for the budget field in the Details section. Defaults to `'Budget'`. */
  budgetLabel?: string;
  /** Announced via `aria-live` after a pause/resume mutation completes, separate from the switch's own accessible name. Empty string announces nothing. */
  activeStatusAnnouncement?: string;
  /** Announced via `aria-live` after a manual run is accepted. Empty string announces nothing. */
  startStatusAnnouncement?: string;
  /** Title of the Configuration section. */
  configurationTitle: string;
  /** Label for the instructions field. */
  instructionsLabel: string;
  /** Label of the optional skill field in Configuration. */
  skillLabel?: string;
  /** Label for the page-level retry action shown alongside `error`. */
  retryLabel: string;
  /** Title of the History panel. */
  historyTitle: string;
  /** Message shown when the task has no runs yet. */
  historyEmptyLabel: string;
  /** Secondary line under `historyEmptyLabel`. Omitted when not set. */
  historyEmptyDescription?: string;
  /** Message shown alongside the retry action when `runsError` is set. */
  historyErrorLabel: string;
  /** Next-page failure message; falls back to historyErrorLabel. */
  historyLoadMoreErrorLabel?: string;
  /** Label for the History retry action. */
  historyRetryLabel: string;
  /** Announced via `aria-live` while a load-more runs fetch is in flight. */
  historyLoadingMoreLabel?: string;
  /** Announced while the History panel's first-page skeleton is shown. Defaults to `'Loading run history'`. */
  historyLoadingLabel?: string;
  /** Label for the "Show more" button rendered below the loaded runs when `runsHasMore` is `true`. Required when `onRunsLoadMore` is supplied. */
  historyShowMoreLabel?: string;
  /** Per-status label used to build each run row's accessible name, e.g. `{ success: 'Succeeded', ... }`. */
  runStatusLabels: Record<ScheduledTaskRunStatus, string>;
  /** `sr-only` label announced alongside the unread-dot indicator on a run row whose `isUnread` is `true`. Defaults to `'Unread'`. */
  unreadIndicatorLabel?: string;
  /** Label of the link inside an expanded failed run's details that opens its conversation. Defaults to `'Open conversation'`. */
  openConversationLabel?: string;
  /** Accessible name for the mobile/tablet body's tab row. Defaults to `'Scheduled task sections'`. */
  tabsAriaLabel?: string;
}

/**
 * Color overrides for the {@link ScheduledTaskDetailView} component, applied
 * as CSS custom properties with app theme fallbacks.
 */
export interface ScheduledTaskDetailViewColors {
  /** Root container background. Fallback: `--bg-layer-base`. */
  background?: string;
  /** Header divider: below the header at desktop, above it at mobile/tablet. Fallback: `--stroke-tertiary`. */
  headerBorder?: string;
  /** Details/Configuration column end border. Fallback: `--stroke-tertiary`. */
  detailsColumnBorder?: string;
  /** Section subtitle and status-message text color. Fallback: `--text-secondary`. */
  subtitleText?: string;
  /** Description text color in the Details section. Fallback: `--text-primary` (`#161b2d` when no theme token is defined). */
  descriptionText?: string;
  /** Success status icon color. Fallback: `--text-success`. */
  successIconColor?: string;
  /** Error status icon color. Fallback: `--text-error`. */
  errorIconColor?: string;
  /** Missed status icon color. Fallback: `--text-secondary`. */
  missedIconColor?: string;
  /** History card background. Fallback: `--bg-layer-raised`. */
  historyCardBackground?: string;
  /** Unread-dot indicator fill color. Fallback: `--text-accent`. */
  unreadDotColor?: string;
}

/** Typography overrides for the {@link ScheduledTaskDetailView} component. */
export interface ScheduledTaskDetailViewTypography {
  /** CSS class applied to the header title. Defaults to `'dial-h2-text'`. */
  titleClassName?: string;
  /** CSS class applied to section titles. Defaults to `'dial-body-semi-text'`. */
  sectionTitleClassName?: string;
  /** CSS class applied to field labels. Defaults to `'dial-tiny-text'`. */
  fieldLabelClassName?: string;
  /** CSS class applied to field values. Defaults to `'dial-small-text'`. */
  fieldValueClassName?: string;
  /** CSS class applied to each run row's timestamp text. Defaults to `'dial-small-text'`. */
  runTimestampClassName?: string;
}

/** Style overrides for the {@link ScheduledTaskDetailView} component. */
export interface ScheduledTaskDetailViewStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: ScheduledTaskDetailViewColors;
  /** Typography class overrides. */
  typography?: ScheduledTaskDetailViewTypography;
}

export interface ScheduledTaskDetailViewLayout {
  detailsWidth?: string;
  historyWidth?: string;
  historyMaxHeight?: string;
  configurationMinWidth?: string;
}

/** Props for the {@link ScheduledTaskDetailView} component. */
export interface ScheduledTaskDetailViewProps {
  /** Localized labels. */
  labels: ScheduledTaskDetailViewLabels;
  /** Called when the user activates the back-navigation control. */
  onBack: () => void;
  /** Called when the user activates the header's Edit action. When omitted, no Edit action renders. Suppressed while `isDeleted` is `true`. */
  onEdit?: () => void;
  /** Called when the user activates the header's manual execution action. When omitted, no Start now action renders. */
  onStartNow?: () => void;
  /** When `true`, the manual execution action is pending and renders disabled. Defaults to `false`. */
  isStarting?: boolean;
  /** When `true`, the manual execution action renders disabled for host-owned eligibility state. Defaults to `false`. */
  isStartNowDisabled?: boolean;
  /** When `true`, a run is already in progress: the manual execution action renders disabled and exposes `labels.startNowBusyLabel` as its reason. Defaults to `false`. */
  isStartNowBusy?: boolean;
  /** Called when the user activates the header's destructive Delete action. When omitted, no Delete action renders. Suppressed while `isDeleted` is `true`. The component opens no dialog and performs no network call itself. */
  onDelete?: () => void;
  /** When `true`, the Delete action, Edit action, and Active switch render disabled rather than being removed. Defaults to `false`. */
  isDeleting?: boolean;
  /** When `true`, the header renders a read-only deleted-state indicator instead of the Delete, Edit, and Active controls, regardless of whether `onDelete`/`onEdit`/`isActive` are supplied. Defaults to `false`. */
  isDeleted?: boolean;
  /** When `true`, the Active switch does not render at all — the task can no longer produce a future run, and the completed line in the Details summary carries the state. Defaults to `false`. */
  isCompleted?: boolean;
  /** Whether the schedule is currently active (resumed) or paused. When `undefined`, the Active switch does not render unless `isLoading` is `true`. Suppressed while `isDeleted` or `isCompleted` is `true`. */
  isActive?: boolean;
  /** When `true`, the Active switch renders disabled while a pause/resume request is in flight. Defaults to `false`. */
  isActiveUpdating?: boolean;
  /** When `true`, the Active switch renders disabled (e.g. a completed one-time schedule that cannot be resumed), independent of `isActiveUpdating`. Defaults to `false`. */
  isActiveDisabled?: boolean;
  /** Pre-formatted reason text shown next to the Active switch when `isActiveDisabled` is `true`, explaining why resuming is unavailable (e.g. a one-time schedule that already ran). Per-task value, not a stable label. Omit to hide. */
  activeDisabledReason?: string;
  /** Called with the newly requested value when the user toggles the Active switch. The component performs no network call or optimistic update itself. */
  onActiveChange?: (nextActive: boolean) => void;
  /** Task title shown in the header and used as the page's accessible name. */
  displayName: string;
  /** When `true`, the title and the Details and Configuration fields show placeholder bars, timed by the kit's `useSkeletonTiming`; the back control, the header actions whose callbacks are supplied (disabled), section titles, mobile tabs and History stay rendered. The Active switch renders disabled and off while `isActive` is still `undefined`. Defaults to `false`. */
  isLoading?: boolean;
  /** When set, the entire body (Details, Configuration, and History) shows an error message and retry action instead of the fields below, once any drawn task skeleton has met its minimum display time. */
  error?: Error | null;
  /** Called when the user activates the retry action shown alongside `error`. */
  onRetry?: () => void;
  /** Task description. Omit to hide the field. */
  description?: string;
  /** Resolved "Model or Agent" display value (already resolved to a display name, or the raw id as a fallback). */
  modelLabel?: string;
  /** Optional host renderer for model availability and its explanation. */
  renderModelName?: (name: string) => ReactNode;
  /** When `true`, the model/agent field keeps its label and shows a placeholder bar while the host resolves `modelLabel`. Defaults to `false`. */
  isModelLoading?: boolean;
  /** Pre-formatted recurrence label, e.g. "Every Monday 12:00". */
  repeatsLabel?: string;
  /** Pre-formatted activity-window label, e.g. "Aug 1, 2026 – Dec 31, 2026". Omit to hide (unbounded or one-shot schedule). */
  activeWindowLabel?: string;
  /** Pre-formatted completed-state value shown as a field in the Details section, e.g. "Completed" — for a task that can no longer produce a future run. Omit to hide. */
  completedLabel?: string;
  /** The task's budget, already prepared by the host. Omit to hide the field. */
  budget?: ScheduledTaskBudgetDisplay;
  /** Whether the host will show a Budget row once the task loads. Known before the task, so the Details skeleton holds a row for it: 5 placeholder rows with it, 4 without. Defaults to `false`. */
  showBudgetRow?: boolean;
  /** Color overrides of the budget value. */
  budgetColors?: BudgetOptionLabelColors;
  /** Raw instructions markdown, passed to `renderInstructions` when supplied, or rendered via the default `MDMessageViewer` otherwise. Omit to hide the field entirely. */
  instructionsMarkdown?: string;
  /** Resolved skill names or full saved references, in selection order; omit or pass [] to hide the field. */
  skillDisplayNames?: string[];
  /** Optional host renderer for a skill name and its availability, in selection order. */
  renderSkillName?: (name: string, index: number) => ReactNode;
  /** When `true`, the skill field keeps its label and shows a placeholder bar while the host resolves `skillDisplayNames`. Defaults to `false`. */
  isSkillsLoading?: boolean;
  /** Renders `instructionsMarkdown` as a ReactNode. When omitted, `instructionsMarkdown` is rendered via `MDMessageViewer` (the same markdown stack chat assistant messages use). */
  renderInstructions?: (markdown: string) => ReactNode;
  /** Pre-formatted "Next run" label shown under the History title, e.g. "Next run: Jul 31 at 9:00 AM". Omit to hide (e.g. when the schedule is paused or inactive). */
  nextRunLabel?: string;
  /** Runs to render in the History panel, in the order they should display (server order, newest first). */
  runs: ScheduledTaskRunItem[];
  /** When `true` and `runs` is empty, the History panel shows `runsSkeletonCount` skeleton rows under one shimmer, timed by the kit's `useSkeletonTiming`, instead of `historyEmptyLabel`. Defaults to `false`. */
  runsIsLoading?: boolean;
  /** When `true`, `runsSkeletonCount` placeholder rows render below the loaded runs while the next page is fetched, timed by the kit's `useSkeletonTiming` (none drawn for a page that arrives within its delay). Defaults to `false`. */
  runsIsLoadingMore?: boolean;
  /** Number of placeholder rows shown during initial load and load-more. Defaults to `6`. */
  runsSkeletonCount?: number;
  /** When set, the History panel shows an error message and retry action instead of `runs`. */
  runsError?: Error | null;
  /** Called when the user activates the History retry action shown alongside `runsError`. */
  onRunsRetry?: () => void;
  /** Next-page failure, displayed beneath existing runs. */
  runsLoadMoreError?: Error | null;
  /** Retries the failed history page. */
  onRunsRetryLoadMore?: () => void;
  /** Whether another page of `runs` is available beyond what has been loaded so far. Defaults to `false`. */
  runsHasMore?: boolean;
  /** Called when the user activates the "Show more" button, rendered below the loaded runs while `runsHasMore` is `true`. Omit to hide the button entirely. */
  onRunsLoadMore?: () => void;
  /** Called with the run when the user clicks a row whose `conversationId` is set. Rows without a `conversationId` never invoke this, regardless of whether it is supplied. */
  onRunClick?: (run: ScheduledTaskRunItem) => void;
  /** Style overrides. */
  styles?: ScheduledTaskDetailViewStyles;
  /** Additional class names on the view root. */
  className?: string;
  /** Replacement for the directional default back icon. `null` hides it. */
  backIcon?: ReactNode | null;
  /** Desktop column and history sizing. */
  layout?: ScheduledTaskDetailViewLayout;
  /** Forwarded history presentation settings. */
  historyStyles?: import('./scheduled-task-history-section-props').ScheduledTaskHistorySectionStyles;
}
