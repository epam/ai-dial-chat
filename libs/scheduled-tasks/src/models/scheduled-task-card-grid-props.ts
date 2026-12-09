import type {
  ScheduledTaskCardLabels,
  ScheduledTaskCardStyles,
} from './scheduled-task-card-props';
import type { ScheduledTaskItem } from './scheduled-task-item';

/** Localized labels for the {@link ScheduledTaskCardGrid} component's cards. All have English defaults. */
export type ScheduledTaskCardGridLabels = ScheduledTaskCardLabels;

/** Props for the {@link ScheduledTaskCardGrid} component. */
export interface ScheduledTaskCardGridProps {
  /** Items to render as cards, in display order. */
  items: ScheduledTaskItem[];
  /** Current search query — forwarded to each card to highlight the matching title substring. */
  searchQuery?: string;
  /** Called with a task id when the user activates a card's body. Omit to render cards with no added interactive root semantics. */
  onCardClick?: (id: string) => void;
  /** Localized labels forwarded to each card. */
  labels?: ScheduledTaskCardGridLabels;
  /** Style overrides forwarded to each card. */
  cardStyles?: ScheduledTaskCardStyles;
  /** Number of placeholder cards rendered after `items`, inside the same grid, so they continue filling the current row instead of starting a new one. Their bars are static; wrap the grid in one kit `SkeletonShimmer` when it holds only placeholders. */
  trailingSkeletonCount?: number;
  /** Extra classes on each trailing placeholder card, such as the `placeholderClassName` of `useSkeletonTiming`, so the cards hold their space invisibly during the kit's delay. */
  trailingSkeletonClassName?: string;
  layout?: ScheduledTaskCardGridLayout;
}

export interface ScheduledTaskCardGridLayout {
  /** Maximum column count. Defaults to 3; fewer columns fit narrower containers. */
  maxColumns?: 1 | 2 | 3;
  /** Maximum grid width. Defaults to `SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH`. */
  maxWidth?: string;
  minCardWidth?: string;
  gap?: string;
  cardHeight?: string;
}

/** Default `layout.maxWidth` of the card grid; the banner slot falls back to the same width so the banner stays aligned with the cards. */
export const SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH = '1180px';
