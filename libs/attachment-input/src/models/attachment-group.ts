import type {
  AttachmentErrorReason,
  DisplayAttachment,
} from '@epam/ai-dial-chat-shared';
import type { AttachmentTypeLabels } from './attachment-card';

/** Localised accessible labels for the `AttachmentGroup` component. */
export interface AttachmentGroupLabels extends AttachmentTypeLabels {
  /** Accessible label for the group region. Defaults to `'Attachments'`. */
  ariaLabel?: string;
  /** Accessible label for each tile/row's click action. Defaults to `'Download attachment'`. */
  clickLabel?: string;
  /** Accessible label for each tile's own download button (rendered when `onDownloadAll` is given). Defaults to `'Download attachment'`. */
  downloadLabel?: string;
  /** Accessible label for each row's retry action. Defaults to `'Retry upload'`. */
  retryLabel?: string;
  /** Label for the "download all" header action, shown whenever the group has 2+ attachments. Defaults to `'Download all'`. */
  downloadAllLabel?: string;
  /** Accessible label for each tile's open-in-new-tab button. Defaults to `'Open in new tab'`. */
  openInNewTabLabel?: string;
  /** Announced once by the group, in one status region, while any image tile's preview skeleton is drawn (a preview that loads within the kit's show delay announces nothing); the tiles announce nothing themselves. Defaults to `'Loading image'`. */
  loadingLabel?: string;
  /**
   * Resolves the header count label (e.g. `'3 attachments'`) for a given
   * attachment count. Defaults to English `'{count} attachment'` /
   * `'{count} attachments'` pluralization.
   */
  getHeaderLabel?: (count: number) => string;
  /** Error title of a failed file tile with no `errorReason`; announced and describes its retry button. Defaults to `'Upload failed'`. */
  genericErrorLabel?: string;
  /** Per-`AttachmentErrorReason` error title of a failed file tile. Defaults to built-in English reason text. */
  errorReasonLabels?: Partial<Record<AttachmentErrorReason, string>>;
}

/** CSS custom-property overrides for the `AttachmentGroup` component. */
export interface AttachmentGroupColors {
  /** Header icon/label/download-all button text color. */
  text?: string;
}

/** Typography overrides for the `AttachmentGroup` component. */
export interface AttachmentGroupTypography {
  /** Typography class applied to the header's attachment-count label. Defaults to `'dial-tiny-semi-text'`. */
  headerLabelClassName?: string;
}

/** Style overrides for the `AttachmentGroup` component. */
export interface AttachmentGroupStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: AttachmentGroupColors;
  /** Typography overrides for the header label. */
  typography?: AttachmentGroupTypography;
  /** Extra class name(s) merged onto the root element. */
  className?: string;
  /** Extra class name(s) merged after the default layout classes of the attachment list, so a host can change the column layout. */
  listClassName?: string;
}

/** Props accepted by the `AttachmentGroup` component. */
export interface AttachmentGroupProps {
  /** The message's full attachment list (images and files together). */
  attachments: DisplayAttachment[];
  /** Called when the user clicks/activates a previewable image tile or a file row (downloads it). */
  onAttachmentClick?: (id: string) => void;
  /**
   * Called with every currently downloadable attachment when the user
   * activates the "download all" header action. Falls back to invoking
   * `onAttachmentClick` once per downloadable attachment when omitted.
   */
  onDownloadAll?: (attachments: DisplayAttachment[]) => void;
  /** Whether an attachment can be downloaded; `false` hides its tile's download button and leaves it out of "download all". Defaults to every attachment being downloadable. */
  isAttachmentDownloadable?: (attachment: DisplayAttachment) => boolean;
  /** Called when the user retries a failed upload. */
  onRetry?: (id: string) => void;
  /** Localised accessible labels for the group region, its actions, and the non-extension attachment type names (prompt/pasted/image), forwarded to each tile. */
  labels?: AttachmentGroupLabels;
  /** Style overrides for the group. */
  styles?: AttachmentGroupStyles;
  /** ID of the attachment currently open in the canvas panel, if any. Renders that tile's selected visual state. */
  selectedAttachmentId?: string;
}
