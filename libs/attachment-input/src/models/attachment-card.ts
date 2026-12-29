import type {
  AttachmentErrorReason,
  DisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import type { Icon } from '@tabler/icons-react';

/** Localised labels for the non-extension attachment type names derived by `getAttachmentCardState`. */
export interface AttachmentTypeLabels {
  /** Label shown for a prompt-type attachment. Defaults to `'Prompt'`. */
  promptLabel?: string;
  /** Label shown for a pasted-text attachment. Defaults to `'Pasted'`. */
  pastedLabel?: string;
  /** Label shown for an image attachment. Defaults to `'Image'`. */
  imageLabel?: string;
  /** Text shown on a tile whose image the host refused to show. Defaults to `'External image blocked'`. */
  blockedImageLabel?: string;
}

/** Derived display state an AttachmentCard needs to render a given attachment. */
export interface AttachmentCardState {
  /** Whether the attachment is currently uploading. */
  isLoading: boolean;
  /** Whether the host refused to show this image (`attachment.isPreviewBlocked`); the tile is read-only text with no image source or action. */
  isBlocked: boolean;
  /** Whether the attachment's upload failed. */
  isError: boolean;
  /** Whether the attachment should render as a previewable image tile. */
  isImage: boolean;
  /** Whether the attachment should render as a link tile. */
  isLink: boolean;
  /** Icon component representing the attachment's type. */
  BottomIcon: Icon | null;
  /** Human-readable type/status label rendered next to `BottomIcon`. */
  typeLabel: string | null;
}

/** CSS custom-property overrides for the `AttachmentCard` component. */
export interface AttachmentCardColors {
  /** Tile background color in the default state. */
  background?: string;
  /** Tile border color in the default state. */
  border?: string;
  /** Tile background color on hover. */
  backgroundHover?: string;
  /** Tile border color on hover. */
  borderHover?: string;
  /** Tile background color in the selected state. */
  backgroundSelected?: string;
  /** Tile border color in the selected state. */
  borderSelected?: string;
  /** Tile focus ring color. Defaults to `--stroke-focus`. */
  focusOutline?: string;
  /** Tile background color in the error state. */
  backgroundError?: string;
  /** Tile border color in the error state. */
  borderError?: string;
  /** Corner action icon color in the error state. Defaults to `--text-error`. */
  errorText?: string;
  /** File name text color. */
  nameText?: string;
  /** Type/meta text color. */
  typeText?: string;
  /** Icon color of an image tile whose preview failed to load. Defaults to `--text-secondary`. */
  placeholderIcon?: string;
  /** Corner action button background, overriding the default of matching the tile's current background (not applied in the error state). */
  hoverIconBackground?: string;
  /** Corner action icon color on image tiles and during upload. Defaults to `--text-secondary`. */
  hoverIconColor?: string;
  /** Upload progress track background color. */
  trackBackground?: string;
}

/** Typography overrides for the `AttachmentCard` component. */
export interface AttachmentCardTypography {
  /** Utility class applied to the file name text. Defaults to `'dial-tiny-text'`. */
  fontClassName?: string;
  /** Utility class applied to the bottom meta label (file type / status). Defaults to `'dial-tiny-text'`. */
  metaClassName?: string;
}

/** Combined style overrides (colors, typography, and shape) for the `AttachmentCard` component. */
export interface AttachmentCardStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: AttachmentCardColors;
  /** Typography overrides for text elements inside the card. */
  typography?: AttachmentCardTypography;
  /** Extra class name(s) merged onto the root element. */
  className?: string;
}

/** Localised accessible labels for the `AttachmentCard` component. */
export interface AttachmentCardLabels extends AttachmentTypeLabels {
  /** Accessible label for the remove button. Defaults to `'Remove attachment'`. */
  removeLabel?: string;
  /** Accessible label for the retry button (error state only). Defaults to `'Retry upload'`. */
  retryLabel?: string;
  /** Error title of a file card in the error state when `attachment.errorReason` is absent; describes its remove and retry buttons and is announced. Defaults to `'Upload failed'`. */
  genericErrorLabel?: string;
  /** Per-`AttachmentErrorReason` error title of a file card in the error state, announced like `genericErrorLabel`. Defaults to built-in English reason text (`'Upload failed · network error'`, …). */
  errorReasonLabels?: Partial<Record<AttachmentErrorReason, string>>;
  /** Accessible name of the card root when it is interactive via `onClick`. Defaults to `'Open attachment'` on an image tile and `'Download attachment'` on a file, link or pasted-text tile. Unused when the card has no `onClick`. */
  clickLabel?: string;
  /** Accessible name of the card root when it is interactive via `onExpand` (pasted-text cards; takes precedence over `clickLabel`). Defaults to `'Expand pasted text'`. */
  expandLabel?: string;
  /** Announced once an image tile's preview skeleton is drawn (a preview that loads within the kit's show delay announces nothing). Defaults to `'Loading image'`. */
  loadingLabel?: string;
  /** Accessible label for the file card's in-progress upload progress bar. Defaults to `'Uploading'`. */
  uploadingLabel?: string;
  /** Accessible label for the corner download button on image and file tiles (rendered when `onDownload` is given). Defaults to `'Download attachment'`. */
  downloadLabel?: string;
  /** Accessible label for the open-in-new-tab button. Defaults to `'Open in new tab'`. */
  openInNewTabLabel?: string;
}

/** Props accepted by the `AttachmentCard` component. */
export interface AttachmentCardProps {
  /** The attachment data to display. */
  attachment: DisplayAttachment;
  /** Current search query — when set, matches in the file name are highlighted. Defaults to `''`. */
  searchQuery?: string;
  /** Called when the user activates the remove button. */
  onRemove?: (id: string) => void;
  /** Called when the user activates the retry button (error state only). */
  onRetry?: (id: string) => void;
  /** Called when the user clicks or keyboard-activates (Enter/Space) a pasted-text card to expand its content back into the input. Takes precedence over `onClick` on pasted-text cards. */
  onExpand?: (id: string) => void;
  /** Called when the user clicks or keyboard-activates (Enter/Space) the card. Receives the attachment `id`. When neither this nor an applicable `onExpand` is given, the card renders as a non-interactive element (no `role="button"`, no Tab stop). */
  onClick?: (id: string) => void;
  /** Localised accessible labels for the remove/retry actions, the interactive card root, and the non-extension attachment type names (prompt/pasted/image). */
  labels?: AttachmentCardLabels;
  /** Color, typography, and shape overrides for the card. */
  styles?: AttachmentCardStyles;
  /** Called when the user activates the download button. Receives the attachment `id`. */
  onDownload?: (id: string) => void;
  /** Whether this attachment is the one currently open in the canvas panel. Renders the tile's selected visual state. */
  isSelected?: boolean;
  /**
   * Called with the attachment `id` and whether the image tile's preview
   * skeleton is drawn, each time that changes. When it is given the tile
   * announces nothing itself, so a list of tiles can announce its images'
   * loading once (`AttachmentGroup` does). Unused by non-image cards.
   */
  onPreviewSkeletonChange?: (id: string, isShown: boolean) => void;
}
