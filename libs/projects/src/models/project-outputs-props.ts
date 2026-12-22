/** One output of a project, as the {@link ProjectOutputs} section renders it. */
export interface ProjectOutputItem {
  /** Opaque card identity, used for keys and activation; defaults to `name`. */
  id?: string;
  /** File name shown on the card. */
  name: string;
  /** MIME type, used for the card's type icon; empty when unknown. */
  contentType: string;
}

/** Localized labels used by the {@link ProjectOutputs} component. */
export interface ProjectOutputsLabels {
  /** Section heading. Defaults to `'Outputs'`. */
  title?: string;
  /** Label of the action that shows every output, e.g. "See all (9)". Defaults to `` (count) => `See all (${count})` ``. */
  seeAllLabel?: (count: number) => string;
  /** Label of the action that returns to the preview row. Defaults to `'Show less'`. */
  showLessLabel?: string;
  /** Accessible name of an output card; receives its display name and optional opaque id. Defaults to `` (name) => `Preview ${name}` ``. */
  openOutputLabel?: (name: string, id?: string) => string;
  /** Accessible name of an output card's download button; receives its display name and optional opaque id, and is read only when `onDownloadOutput` is set. Defaults to `` (name) => `Download ${name}` ``. */
  downloadOutputLabel?: (name: string, id?: string) => string;
  /** Shown when the outputs could not be loaded. Defaults to `'Could not load outputs'`. */
  errorLabel?: string;
  /** Retry action label. Defaults to `'Retry'`. */
  retryLabel?: string;
  /** Announced when the loading skeleton appears. Defaults to `'Loading outputs'`. */
  loadingLabel?: string;
  /** Empty-state title. Defaults to `'No outputs yet'`. */
  emptyTitle?: string;
  /** Empty-state description. Defaults to `"Outputs from this project's chats will appear here."`. */
  emptyDescription?: string;
}

/**
 * Color overrides for the {@link ProjectOutputs} component, applied as CSS
 * custom properties with app theme fallbacks.
 */
export interface ProjectOutputsColors {
  /** The section heading. Fallback: `--text-primary`. */
  headingText?: string;
  /** The error text. Fallback: `--text-secondary`. */
  secondaryText?: string;
}

/** Typography overrides for the {@link ProjectOutputs} component. */
export interface ProjectOutputsTypography {
  /** CSS class applied to the section heading. Defaults to `'dial-body-semi-text'`. */
  titleClassName?: string;
  /** CSS class applied to the error text. Defaults to `'dial-tiny-text'`. */
  helperClassName?: string;
}

/** Style overrides for the {@link ProjectOutputs} component. */
export interface ProjectOutputsStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: ProjectOutputsColors;
  /** Typography class overrides. */
  typography?: ProjectOutputsTypography;
  /** Extra class name(s) merged after the default layout classes of the outputs list, so a host can change the column layout. */
  listClassName?: string;
}

/** Props for the {@link ProjectOutputs} component. */
export interface ProjectOutputsProps {
  /** Outputs, in display order. */
  items: ProjectOutputItem[];
  /** Called with `item.id ?? item.name` when the user activates its card; the host decides what that opens. */
  onOpenOutput: (id: string) => void;
  /** Called with `item.id ?? item.name` from its card's download button; the cards show no download button when omitted. */
  onDownloadOutput?: (id: string) => void;
  /** Identity (`item.id ?? item.name`) of the selected output, retained under its legacy property name. No card is selected when unset. */
  selectedOutputName?: string;
  /** Shows the loading skeleton while the first read is pending. Defaults to `false`. */
  isLoading?: boolean;
  /** Shows the Outputs heading and empty state after an empty read. Defaults to `false`. */
  isEmptyStateShown?: boolean;
  /** Shows error text and the retry action when `onRetry` is set; retry focus stays on the heading during loading and returns to Retry on failure unless moved elsewhere. Defaults to `false`. */
  hasError?: boolean;
  /** Called from the retry action of the error state; the action is hidden when omitted. */
  onRetry?: () => void;
  /** Number of cards shown before "See all". Defaults to `6`. */
  previewLimit?: number;
  /** Localized labels. */
  labels?: ProjectOutputsLabels;
  /** Color and typography overrides. */
  styles?: ProjectOutputsStyles;
}
