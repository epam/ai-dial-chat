import { SelectOption } from '@epam/ai-dial-ui-kit';
import type { ReactNode } from 'react';
import type { ScheduledTasksSortKey } from '../types/scheduled-tasks-sort-key';
import type {
  ScheduledTaskCardGridLabels,
  ScheduledTaskCardGridLayout,
} from './scheduled-task-card-grid-props';
import type { ScheduledTaskCardStyles } from './scheduled-task-card-props';
import type { ScheduledTaskItem } from './scheduled-task-item';

/** Localized labels used by the {@link ScheduledTasks} component. */
export interface ScheduledTasksLabels {
  /** Page title, e.g. "Scheduled tasks". */
  title: string;
  /** One-line description shown beneath the title. */
  subtitle: string;
  /** Label for the primary "create task" action button. */
  createButtonLabel: string;
  /** Placeholder text for the toolbar search input. */
  searchPlaceholder: string;
  /** Accessible label for the toolbar search input. */
  searchAriaLabel: string;
  /** Accessible label for the toolbar search input's clear action. */
  clearSearchLabel: string;
  /** The sort control's own name, prepended to its accessible name. */
  sortLabel: string;
  /**
   * Values the sort menu lists; each `value` is a `ScheduledTasksSortKey`.
   * Only the values — the component owns which one is marked as applied and
   * what a click does.
   */
  sortOptions: SelectOption[];
  /** Message shown when the fetched task list is empty. */
  emptyStateLabel: string;
  /** Secondary line under `emptyStateLabel`. Omitted when not set. */
  emptyStateDescription?: string;
  /** Message shown when `searchQuery` filters every task out. */
  noResultsLabel: string;
  /** Secondary line under `noResultsLabel`. Omitted when not set. */
  noResultsDescription?: string;
  /** Message shown alongside the retry action when `error` is set. */
  errorLabel: string;
  /** Label for the retry action shown when `error` is set. */
  retryLabel: string;
  /** Announced through the page's status region while the first-page placeholder cards are shown. Defaults to `'Loading scheduled tasks'`. */
  loadingAriaLabel?: string;
  /** Announced via `aria-live` while a load-more fetch is in flight (`isLoadingMore`). Optional — no announcement is made when omitted. */
  loadingMoreLabel?: string;
  loadMoreErrorLabel?: string;
  /** Localized labels forwarded as-is to every card in the grid. */
  cardLabels?: ScheduledTaskCardGridLabels;
}

/**
 * Color overrides for the {@link ScheduledTasks} component, applied as CSS
 * custom properties with app theme fallbacks.
 */
export interface ScheduledTasksColors {
  /** Root container background. Fallback: `--bg-layer-base`. */
  background?: string;
  /** Subtitle and status-message (empty/no-results/error) text color. Fallback: `--text-secondary`. */
  subtitleText?: string;
  /** Sort button glyph color. Fallback: `--text-secondary`. */
  sortButtonText?: string;
  /** Background color of the placeholder card skeleton bars, on the first load and on load-more. Fallback: `--bg-control-disable-primary`. */
  skeletonColor?: string;
}

/** Typography overrides for the {@link ScheduledTasks} component. */
export interface ScheduledTasksTypography {
  /** CSS class applied to the title. Defaults to `'dial-h1-text'`. */
  titleClassName?: string;
  /** CSS class applied to the subtitle and status messages (empty/no-results/error). Defaults to `'dial-body-text'`. */
  subtitleClassName?: string;
}

/** Style overrides for the {@link ScheduledTasks} component. */
export interface ScheduledTasksStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: ScheduledTasksColors;
  /** Typography class overrides. */
  typography?: ScheduledTasksTypography;
}

/** Props for the {@link ScheduledTasks} component. */
export interface ScheduledTasksProps {
  /** Localized labels. */
  labels: ScheduledTasksLabels;
  /** Called when the user activates the primary "create task" action. Omit it to render no create button (the host withdraws the affordance without the lib knowing why). */
  onCreateClick?: () => void;
  /** Current value of the toolbar search input. */
  searchQuery: string;
  /** Called when the toolbar search input value changes. */
  onSearchQueryChange: (query: string) => void;
  /** Key of the currently selected sort option. */
  sortKey: ScheduledTasksSortKey;
  /** Called when the user selects a different sort option. */
  onSortChange: (key: ScheduledTasksSortKey) => void;
  /** Tasks to render as cards, already search-matched and sorted server-side; rendered in the order received. */
  items: ScheduledTaskItem[];
  /** When `true`, the content region shows `skeletonCount` placeholder cards under one shimmer instead of `items`, timed by the kit's `useSkeletonTiming`. Defaults to `false`. */
  isLoading?: boolean;
  /** When set, the content region shows an error message and retry action instead of `items`. */
  error?: Error | null;
  /** Called when the user activates the retry action shown alongside `error`. */
  onRetry?: () => void;
  /** Whether another page of `items` is available beyond what has been loaded so far. Defaults to `false`. */
  hasMore?: boolean;
  /** When `true`, `skeletonCount` placeholder cards render below the loaded cards while the next page is fetched. Defaults to `false`. */
  isLoadingMore?: boolean;
  /** Number of placeholder cards shown while `isLoading` or `isLoadingMore` is `true`. Defaults to `6`. */
  skeletonCount?: number;
  /** Called when the trailing scroll sentinel becomes visible and `hasMore && !isLoadingMore && !isLoading`. */
  onLoadMore?: () => void;
  /** Called with a task id when the user activates a card's body. Omit to render cards with no added interactive root semantics. */
  onCardClick?: (id: string) => void;
  /** Content rendered between the search/sort toolbar and the content region (e.g. a status banner). Renders nothing when omitted. */
  banner?: ReactNode;
  /** Glyph drawn in the icon-only sort button. `undefined` or `null` draws the default `IconArrowsSort`. */
  sortIcon?: ReactNode | null;
  className?: string;
  gridLayout?: ScheduledTaskCardGridLayout;
  cardStyles?: ScheduledTaskCardStyles;
  loadMoreError?: Error | null;
  onRetryLoadMore?: () => void;
  /** Style overrides. */
  styles?: ScheduledTasksStyles;
}
