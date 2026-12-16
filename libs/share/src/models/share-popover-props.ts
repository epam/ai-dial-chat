import type { ReactNode } from 'react';
import type { ShareLinkAccess } from '../types/share';

/** All user-visible strings in {@link SharePopoverProps}, with English defaults. */
export interface SharePopoverLabels {
  /** Popover heading and dialog `aria-label`. Defaults to `"Share"`. */
  title?: string;
  /** QR-tab button label. Defaults to `"QR"`. */
  qrButtonLabel?: string;
  /** Link-tab (back) button label. Defaults to `"Link"`. */
  linkLabel?: string;
  /** Primary row text. Defaults to `"Anyone with the link"`. */
  anyoneWithLinkTitle?: string;
  /** Secondary row text. Defaults to `"in your organization"`. */
  anyoneWithLinkSubtitle?: string;
  /** `aria-label` for the access-level control. Defaults to `"Link access level"`. */
  accessAriaLabel?: string;
  /** Access-dropdown option for view access. Defaults to `"Can view"`. */
  accessViewLabel?: string;
  /** Access-dropdown option for edit access. Defaults to `"Can edit"`. */
  accessEditLabel?: string;
  /** Visibility note shown when access is View. */
  visibilityNote?: string;
  /** Visibility note shown when access is Edit. */
  visibilityNoteEdit?: string;
  /** Extra warning shown below the visibility note when the shared item has nested content (e.g. prompts, files) that is not shared automatically. Omitted when not supplied. */
  nestedItemsNote?: string;
  /** Copy button default label. Defaults to `"Copy"`. */
  copyButtonLabel?: string;
  /** Copy button label after copying. Defaults to `"Copied"`. */
  copiedButtonLabel?: string;
  /** `aria-label` for the share-link URL input. Defaults to `"Share link"`. */
  linkAriaLabel?: string;
  /** Pre-formatted expiry note (e.g. "This link is active for 3 days."). */
  expiryNote?: string;
  /** `aria-label` on the QR placeholder image. Defaults to `"QR code for the share link"`. */
  qrCodeAriaLabel?: string;
  /** QR-view button that copies the QR code image. Defaults to `"Copy"`. */
  qrCopyButtonLabel?: string;
  /** QR-view Copy button label after copying, also announced to screen readers. Defaults to `"Copied"`. */
  qrCopiedButtonLabel?: string;
  /** QR-view button that downloads the QR code as a PNG. Defaults to `"Download"`. */
  qrDownloadButtonLabel?: string;
  /** File name for the downloaded QR code PNG. Defaults to `"share-qr-code.png"`. */
  qrDownloadFileName?: string;
  /** Text announced through the popover's always-mounted status region once the link skeleton is drawn (a link that arrives within the kit's show delay announces nothing); the skeleton itself is `aria-hidden`. Defaults to `"Creating share link…"`. */
  loadingLabel?: string;
  /** Error message shown when share-link creation fails. */
  errorTitle?: string;
  /** Accessible name of the dependency slot's scroll region, set only while its content is taller than the space the popover gives it, so a keyboard user can focus and scroll it. Defaults to `"What the link includes"`. */
  dependenciesRegionLabel?: string;
}

/** CSS custom-property overrides for `SharePopover` and its descendants (`AccessControl`, `LinkView`). */
export interface SharePopoverColors {
  /** Access-trigger button background color. */
  accessTriggerBackground?: string;
  /** Access-trigger button border color. */
  accessTriggerBorder?: string;
  /** Access-trigger button border color on hover. */
  accessTriggerBorderHover?: string;
  /** Access-trigger button border color on focus/open. */
  accessTriggerBorderFocus?: string;
  /** Access-trigger button label text color. */
  accessTriggerText?: string;
  /** Popover header title text color. */
  titleText?: string;
  /** "Anyone with the link" row icon badge background color. */
  linkIconBackground?: string;
  /** "Anyone with the link" row icon badge icon color. */
  linkIconText?: string;
  /** "Anyone with the link" row primary text color. */
  anyoneTitle?: string;
  /** "Anyone with the link" row secondary text color. */
  anyoneSubtitle?: string;
  /** Access-trigger chevron icon color. */
  accessChevron?: string;
  /** Access menu item label text color. */
  menuItemLabel?: string;
  /** Background color of the link pill row. */
  linkRowBackground?: string;
  /** Share-URL text color inside the link pill row. */
  linkText?: string;
  /** Error message text color. */
  errorText?: string;
  /** Visibility/expiry note text color. */
  noteText?: string;
  /** Divider line color below the header. */
  divider?: string;
  /** Popover surface background color. Defaults to `--bg-layer-raised`. */
  background?: string;
}

/** Typography overrides for `SharePopover`. */
export interface SharePopoverTypography {
  /** CSS class applied to the error message. Defaults to `'dial-tiny-text'`. */
  errorClassName?: string;
  /** CSS class applied to the visibility and expiry notes. Defaults to `'dial-tiny-text'`. */
  noteClassName?: string;
  /** CSS class applied to the nested-items warning note. Defaults to `'dial-tiny-semi-text'`. */
  nestedItemsNoteClassName?: string;
  /** CSS class applied to the "Anyone with the link" primary text. Defaults to `'dial-small-semi-text'`. */
  anyoneTitleClassName?: string;
  /** CSS class applied to the "Anyone with the link" secondary text. Defaults to `'dial-small-text'`. */
  anyoneSubtitleClassName?: string;
  /** CSS class applied to the access-trigger label. Defaults to `'dial-small-semi-text'`. */
  accessTriggerLabelClassName?: string;
}

/** Combined color and typography overrides for `SharePopover`. */
export interface SharePopoverStyles {
  /** Color overrides applied as CSS custom properties, cascaded to `AccessControl` and `LinkView`. */
  colors?: SharePopoverColors;
  /** Typography (font utility class) overrides for the error message and notes. */
  typography?: SharePopoverTypography;
}

/** Props for `SharePopover`. */
export interface SharePopoverProps {
  /** Resolved share URL; `undefined` while loading. */
  url: string | undefined;
  /** Whether the share link is still being created. Only the link (URL, QR code, expiry note) is drawn as a skeleton; the access control and the actions stay rendered, the actions disabled. */
  isLoading: boolean;
  /** Set when the share link could not be created. */
  error: Error | null;
  /** Current access levels granted to link holders. */
  access: ShareLinkAccess[];
  /** True for editable entity types (Agent, Application, Skill, Toolset, Project); false for Model and Conversation. */
  canEditAccess: boolean;
  /** Called when the user selects a different access level. */
  onAccessChange: (access: ShareLinkAccess[]) => void;
  /** Called when the popover should close. */
  onClose: () => void;
  /** Content the host places after the expiry note, inside a container capped at `40vh` that never overflows sideways and does not scroll itself, so the host's content scrolls what should scroll, for example the rows of its lists, which need `min-h-0` to give way. The popover knows nothing about it and never repeats its text in its own status region. Omitted means nothing is rendered. */
  dependenciesSlot?: ReactNode;
  /** Overrides for user-visible strings. All fields have English defaults. */
  labels?: SharePopoverLabels;
  /** CSS class applied to the popover container. */
  className?: string;
  /** Color and typography overrides applied as CSS custom properties / utility classes. */
  styles?: SharePopoverStyles;
}
