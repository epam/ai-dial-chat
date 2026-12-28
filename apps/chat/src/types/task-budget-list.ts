import type { ScheduledTasksLoginBannerState } from '@epam/ai-dial-chat-hooks/offline-credentials';
import type { TaskBudgetDrafts } from '../hooks/budgets/useTaskBudgetDrafts';

/** How the scheduler access shows in the per-task view. */
export interface TaskListAccess {
  /** Whether the administrator's consent for the scheduler is missing. */
  isLimitedAccess: boolean;
  /** What the sign-in banner shows, or `undefined` when no sign-in is required. */
  loginBannerState: ScheduledTasksLoginBannerState | undefined;
  /** Transient status the sign-in banner announces. */
  liveAnnouncement: string;
  /** Starts the sign-in; `undefined` when no offline OAuth client is available. */
  onLogIn: (() => void) | undefined;
}

/** What the per-task view shows and reports. */
export interface TaskListView {
  /** Whether the view replaces the Assignments view. */
  isOpen: boolean;
  /** The tasks with their drafts. */
  tasks: TaskBudgetDrafts['rows'];
  /** The budget id the Default option stands for, or `null` when none resolves. */
  defaultBudgetId: string | null;
  /** Whether the list or the scheduler access is still loading. */
  isLoading: boolean;
  /** Whether the tasks are shown as text because saving them needs a consent or a sign-in the user lacks. */
  isReadOnly: boolean;
  /** The scheduler access, shown as a banner above the tasks while the view is read-only. */
  access: TaskListAccess;
  /** Whether the last load failed. */
  hasError: boolean;
  /** Called with the task id and the picked budget id, `null` meaning Default. */
  onTaskChange: (taskId: string, budgetId: string | null) => void;
  /** Called when the user resets every task to Default. */
  onResetToDefault: () => void;
  /** Called when the user goes back to the Assignments view. */
  onBack: () => void;
  /** Called when the user asks for the list again after a failure. */
  onRetry: () => void;
}
