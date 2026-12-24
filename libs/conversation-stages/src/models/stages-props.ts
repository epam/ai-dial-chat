import type {
  AttachmentDisplayResolvers,
  DisplayAttachment,
  Stage,
} from '@epam/ai-dial-chat-shared';
import type { ReactNode } from 'react';

/** Renders a `<cit data-id="…">` element found in stage content, given its `data-id` value and children. */
export type StageCitationRenderer = (
  dataId: string | undefined,
  children: ReactNode,
) => ReactNode;

/** Typography class overrides for stage name and expanded content elements in `StagesPanel`. */
export interface StageTypography {
  /** CSS utility class applied to the stage/step name. Defaults to `'dial-small-text'`. */
  fontClassName?: string;
  /** CSS utility class applied, instead of `fontClassName`, to a stage name that is a bare identifier (e.g. a tool name). Defaults to `'dial-code-text'`. */
  monoFontClassName?: string;
  /** CSS utility class applied to expanded content text elements (paragraphs, lists, blockquotes, links, table cells). Defaults to `'dial-tiny-text'`. */
  contentClassName?: string;
  /** CSS utility class applied to `<strong>` (bold markdown) inside expanded content. Falls back to `contentClassName`, then `'dial-tiny-text'`. */
  strongClassName?: string;
  /** CSS utility class applied to every heading level (`h1`–`h6`) inside expanded content. Defaults to `'dial-small-semi-text'`. */
  headingClassName?: string;
  /** CSS utility class applied to inline code elements. Defaults to `'dial-tiny-code-text rounded-md'`. */
  codeClassName?: string;
  /** CSS utility class applied to fenced code blocks. Defaults to `'dial-code-text'`. */
  codeBlockClassName?: string;
  /** CSS utility class applied to a stage's duration label. Defaults to `'dial-tiny-text'`. */
  countFontClassName?: string;
  /** CSS utility class applied to a stage's tag label. Defaults to `'dial-tiny-lead-text'`, which uppercases the label itself. */
  tagClassName?: string;
}

/** CSS custom property color overrides for the `StagesPanel` component. */
export interface StagesPanelColors {
  /** General text color. Defaults to `--text-primary`. */
  text?: string;
  /** Background tint on row hover. Defaults to `--bg-layer-sunken`. */
  rowHoverColor?: string;
  /** Text color of each stage name. Defaults to `--text-secondary`. */
  stageTextColor?: string;
  /** Text and icon color for a failed stage. Defaults to `--text-warning`. */
  failedColor?: string;
  /** Background color of the collapse button. Defaults to transparent. */
  collapsedButtonBg?: string;
  /** Text color of stage tag labels. Defaults to `--text-tertiary`. */
  tagTextColor?: string;
  /** Text color of the total-duration label. Defaults to `--text-tertiary`. */
  durationTextColor?: string;
  /** Color of secondary (non-status) icons. Defaults to `--text-secondary` at 70% opacity. */
  iconSecondaryColor?: string;
  /** Color of the completed-check icon. Defaults to `--text-success`. */
  iconCompletedColor?: string;
  /** Color of the error/exception icon. Defaults to `--text-warning`. */
  iconErrorColor?: string;
  /** Background color of fenced code blocks and inline code. Defaults to `--bg-layer-raised`. */
  codeBg?: string;
  /** Border color of fenced code blocks and inline code. Defaults to `--stroke-secondary`. */
  codeBorderColor?: string;
  /** Text color inside code blocks. Defaults to `--text-primary`. */
  codeTextColor?: string;
  /** Border color used for table cells and blockquotes. Defaults to `--stroke-secondary`. */
  borderColor?: string;
}

/** Combined style overrides (colors and typography) for the `StagesPanel` component. */
export interface StagesPanelStyles {
  /** Color overrides applied as CSS custom properties. */
  colors?: StagesPanelColors;
  /** Typography applied to the stage name and expanded content. */
  typography?: StageTypography;
}

/** User-visible strings for the `StagesPanel` component. */
export interface StagesPanelLabels {
  /** Accessible label for the copy button on each stage content code block. Defaults to `'Copy stage content'`. */
  copyAriaLabel?: string;
  /** Status announced after a stage content code block has been copied. Defaults to `'Copied!'`. */
  codeBlockCopiedLabel?: string;
  /** Accessible label for a table's horizontally scrollable region in stage content. Defaults to `'Scrollable table'`. */
  tableScrollRegionAriaLabel?: string;
  /** Accessible label for a block formula's horizontally scrollable region in stage content. Defaults to `'Scrollable formula'`. */
  mathScrollRegionAriaLabel?: string;
  /** Accessible label announced for a running stage's spinner. Defaults to `'Running'`. */
  runningAriaLabel?: string;
  /** Visually-hidden label announced alongside a failed stage's icon. Defaults to `'Failed'`. */
  failedAriaLabel?: string;
  /** Accessible label for a stage attachment tile's interactive click action. Defaults to `'Preview search result'`. */
  attachmentClickLabel?: string;
  /** Accessible label for a stage attachment tile's download button. Defaults to `'Download attachment'`. */
  attachmentDownloadLabel?: string;
  /** Announced once per stage, from one status region, while any of its image tiles' preview skeleton is drawn. Defaults to `'Loading image'`. */
  attachmentImageLoadingLabel?: string;
  /** Text for a refused image tile. Defaults to 'External image blocked'. */
  blockedImageLabel?: string;
}

/** Props accepted by the `StagesPanel` component. */
export interface StagesPanelProps {
  /** Ordered list of stages to display. */
  stages: Stage[];
  /** When `true`, every stage with `status: null` shows a live spinner. */
  isStreaming: boolean;
  /** Extra class name(s) merged onto the outer wrapper. */
  className?: string;
  /** Color and typography overrides applied as CSS custom properties. */
  styles?: StagesPanelStyles;
  /** User-visible strings. */
  labels?: StagesPanelLabels;
  /** Called when a stage attachment tile is clicked/activated. Receives the mapped display attachment. */
  onAttachmentClick?: (attachment: DisplayAttachment) => void;
  /** Called when a stage attachment tile's download button is activated. Receives the mapped display attachment; the button renders only when this is given. */
  onAttachmentDownload?: (attachment: DisplayAttachment) => void;
  /** Whether a stage attachment can be downloaded; `false` hides that tile's download button. Defaults to every attachment being downloadable. */
  isAttachmentDownloadable?: (attachment: DisplayAttachment) => boolean;
  /** Host-owned URL resolvers applied when mapping stage attachments; without them an image tile previews its raw `url`. */
  attachmentDisplayResolvers?: AttachmentDisplayResolvers;
  /** Host-owned renderer for `<cit data-id="…">` elements in stage content; without it they render as literal text. */
  renderCitation?: StageCitationRenderer;
}
