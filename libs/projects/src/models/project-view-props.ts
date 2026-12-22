import type { ReactNode } from 'react';

/** One file of a project's context, as the {@link ProjectView} renders it. */
export interface ProjectContextFileItem {
  /** File name under the project's context folder. */
  name: string;
  /** MIME type, used for the card's type icon. */
  contentType: string;
}

/** The project content the {@link ProjectView} renders. */
export interface ProjectViewModel {
  /** Project name. */
  name: string;
  /** Plain-text description; the section is omitted when empty. */
  description: string;
  /** Markdown instructions; the section is omitted when empty. */
  instructions: string;
  /** Context files, in display order. */
  contextFiles: ProjectContextFileItem[];
}

/** Localized labels used by the {@link ProjectView} component. */
export interface ProjectViewLabels {
  /** Accessible name of the back button. */
  backLabel: string;
  /** Pin action label, shown while the project is not pinned. */
  pinLabel: string;
  /** Unpin action label, shown while the project is pinned. */
  unpinLabel: string;
  /** Publish action label. */
  publishLabel: string;
  /** Unpublish action label. Defaults to `'Unpublish'`. */
  unpublishLabel?: string;
  /** Edit action label. */
  editLabel: string;
  /** Accessible name of the more-actions menu trigger. */
  moreActionsLabel: string;
  /** Accessible name of the close button of the phone actions sheet. Defaults to `'Close'`. */
  closeLabel?: string;
  /** Share action label. */
  shareLabel: string;
  /** Revoke access action label. Defaults to 'Revoke access'. */
  revokeAccessLabel?: string;
  /** Download action label. */
  downloadLabel: string;
  /** Delete action label. */
  deleteLabel: string;
  /** Remove-from-my-list action label. Defaults to `'Remove from My List'`. */
  removeFromMyListLabel?: string;
  /** Heading and accessible name of the Details panel. */
  detailsLabel: string;
  /** Description section heading. */
  descriptionLabel: string;
  /** Instructions section heading. */
  instructionsLabel: string;
  /** Label of the control that expands collapsed instructions. Defaults to `'Show more'`. */
  showMoreLabel?: string;
  /** Label of the control that collapses expanded instructions. Defaults to `'Show less'`. */
  showLessLabel?: string;
  /** Context section heading. */
  contextLabel: string;
  /** Placeholder of the context search input. */
  contextSearchPlaceholder: string;
  /** Accessible name of the context search input. */
  contextSearchAriaLabel: string;
  /** Accessible name of the search input's clear action. */
  clearSearchLabel: string;
  /** Announced while a context query is active, e.g. "2 files found". */
  contextResultCountLabel: (count: number) => string;
  /** Shown when the project has no context files. */
  emptyContextLabel: string;
  /** Shown when the context query matches no file. */
  noContextMatchesLabel: string;
  /** Accessible name of a context file card, e.g. "Preview tickets.csv". */
  openFileLabel: (name: string) => string;
  /** Accessible name of a context file card's download button; read only when `onContextFileDownload` is set. Defaults to `Download {name}`, e.g. "Download tickets.csv". */
  downloadFileLabel?: (name: string) => string;
  /** Shown when the project could not be loaded. */
  errorLabel: string;
  /** Retry action label. */
  retryLabel: string;
  /** Shown when the project does not exist. */
  notFoundLabel: string;
  /** Label of the action that returns to the projects list. */
  browseProjectsLabel: string;
  /** Title of the access-denied state. Defaults to `'You no longer have access to this project'`. */
  accessDeniedLabel?: string;
  /** Explanation under the access-denied title. Defaults to `'The owner may have stopped sharing it or deleted it.'`. */
  accessDeniedDescription?: string;
  /** Accessible label of the loading spinner. Defaults to `'Loading project'`. */
  loadingAriaLabel?: string;
}

/**
 * Color overrides for the {@link ProjectView} component, applied as CSS
 * custom properties with app theme fallbacks.
 */
export interface ProjectViewColors {
  /** Page background, and the colour collapsed instructions fade into. Fallback: `--bg-layer-base`. */
  background?: string;
  /** Header border and the Details panel's inline-start border. Fallback: `--stroke-tertiary`. */
  border?: string;
  /** The project name and the Details heading. Fallback: `--text-primary`. */
  headingText?: string;
  /** Description and instructions text. Fallback: `--text-primary`. */
  bodyText?: string;
  /** Section labels, status and helper text. Fallback: `--text-secondary`. */
  secondaryText?: string;
}

/** Typography overrides for the {@link ProjectView} component. */
export interface ProjectViewTypography {
  /** CSS class applied to the project name. Defaults to `'dial-h1-text'`. */
  titleClassName?: string;
  /** CSS class applied to the Details panel heading. Defaults to `'dial-body-semi-text'`. */
  panelTitleClassName?: string;
  /** CSS class applied to the Description, Instructions and Context labels. Defaults to `'dial-tiny-text'`. */
  sectionTitleClassName?: string;
  /** CSS class applied to the description and instructions. Defaults to `'dial-small-text'`. */
  bodyClassName?: string;
  /** CSS class applied to the status text. Defaults to `'dial-tiny-text'`. */
  helperClassName?: string;
  /** CSS class applied to every markdown heading inside the instructions. Defaults to `'dial-small-semi-text'`. */
  instructionsHeadingClassName?: string;
}

/** Style overrides for the {@link ProjectView} component. */
export interface ProjectViewStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: ProjectViewColors;
  /** Typography class overrides. */
  typography?: ProjectViewTypography;
  /** Extra class name(s) merged after the default layout classes of the context files list, so a host can change the column layout. */
  contextListClassName?: string;
}

/** Props for the {@link ProjectView} component. */
export interface ProjectViewProps {
  /** The loaded project, or `null` while loading or after a failure. */
  project: ProjectViewModel | null;
  /** Shows the loading state. Defaults to `false`. */
  isLoading?: boolean;
  /** Shows the error state with a retry action. Defaults to `false`. */
  hasError?: boolean;
  /** Shows the not-found state. Defaults to `false`. */
  isNotFound?: boolean;
  /** Shows the access-denied state, with a way back to the list and no retry; it wins over `hasError`. Defaults to `false`. */
  isAccessDenied?: boolean;
  /** Whether the project is pinned. */
  isPinned: boolean;
  /** Ignores Pin toggle activations while a pin change is saved; the toggle stays focusable. Defaults to `false`. */
  isPinPending?: boolean;
  /** Context search query (controlled). Defaults to `''`. Ignored when `filesContent` is supplied. */
  contextSearchQuery?: string;
  /** Called with the new query when the user types or clears the context search. */
  onContextSearchQueryChange?: (query: string) => void;
  /** Called when the user activates the back button. */
  onBack: () => void;
  /** Host-rendered control at the start of the header, such as a panel toggle; replaces the back button. Defaults to the back button. */
  headerLeading?: ReactNode;
  /** Called when the user toggles Pin. */
  onTogglePin: () => void;
  /** Called from the Publish action; the action is hidden when omitted. */
  onPublish?: () => void;
  /** Called from the Unpublish action, which replaces Publish; the action is hidden when omitted. */
  onUnpublish?: () => void;
  /** Called from the Edit action; the action is hidden when omitted. */
  onEdit?: () => void;
  /** Called from the Share action; the action is hidden when omitted. */
  onShare?: () => void;
  /** Opens the owner's revoke confirmation; hidden when omitted. */
  onRevokeAccess?: () => void;
  /** Notifies the host when either actions menu opens or closes, for fresh action eligibility. */
  onActionMenuOpenChange?: (isOpen: boolean) => void;
  /** Called from the Delete action; the action is hidden when omitted. */
  onDelete?: () => void;
  /** Called from the Remove from My List action, offered to a recipient in place of Delete; the action is hidden when omitted. */
  onRemoveFromMyList?: () => void;
  /** Called from the Download action. */
  onDownload: () => void;
  /** Called with a file name when the user activates its context card; the host decides what that opens. */
  onContextFileClick?: (id: string) => void;
  /** Called with a file name from its context card's download button; the cards show no download button when omitted. */
  onContextFileDownload?: (id: string) => void;
  /** Name of the context file whose card renders selected; no card is selected when unset. */
  selectedContextFileId?: string;
  /** Host-rendered files section in the Details panel. Defaults to the built-in context cards. */
  filesContent?: ReactNode;
  /** Renders the Details panel below the main column at every width instead of beside it on desktop. Defaults to `false`. */
  isDetailsStacked?: boolean;
  /** Called from the retry action of the error state. */
  onRetry: () => void;
  /** Called from the action of the not-found and access-denied states. */
  onBrowseProjects: () => void;
  /** Content of the main column, before the Details panel (stacked above it on mobile); the column is omitted when unset. */
  mainContent?: ReactNode;
  /** Accessible name of the main column. Defaults to `'Project content'`. */
  mainContentLabel?: string;
  /** Localized labels. */
  labels: ProjectViewLabels;
  /** Color and typography overrides. */
  styles?: ProjectViewStyles;
}
