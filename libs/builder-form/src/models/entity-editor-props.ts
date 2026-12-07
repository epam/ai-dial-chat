import type { ReactNode } from 'react';
import type {
  EditorLayoutLabels,
  EditorLayoutStyles,
  ResizableLeftColumn,
} from './editor-layout-props';
import type { EditorSectionStyles } from './editor-section-props';

/** Text labels for `EntityEditor`. All strings have English defaults. */
export interface EntityEditorLabels extends Pick<
  EditorLayoutLabels,
  'resizeHandleLabel' | 'resizeHandleTooltip'
> {
  /** Heading of the left section. Defaults to `'Metadata'`. */
  metadataTitle?: string;
  /** Heading of the right section when `setupTitle` is not set. Defaults to `'Setup'`. */
  setupTitle?: string;
  /** Label of the Cancel button. Defaults to `'Cancel'`. */
  cancelLabel?: string;
  /** Accessible name of the back-arrow button. Defaults to `'Back'`. */
  backAriaLabel?: string;
  /** SR-only text announced while submitting. Defaults to `'Saving'`. */
  savingStatusLabel?: string;
  /** Announced once the loading skeleton is drawn; name what loads, e.g. `'Loading toolset'`. Defaults to `'Loading'`. */
  loadingLabel?: string;
}

/** Style overrides for `EntityEditor`. */
export interface EntityEditorStyles {
  /** Overrides forwarded to the inner `EditorLayout`. */
  layout?: EditorLayoutStyles;
  /** Overrides forwarded to both inner `EditorSection`s. */
  section?: EditorSectionStyles;
}

/** Props for `EntityEditor`. */
export interface EntityEditorProps {
  /** Heading text rendered as `<h1>` in the header row. */
  title: string;
  /** Called when the back-arrow button is clicked. */
  onBack: () => void;
  /** Called when the Cancel button is clicked. */
  onCancel: () => void;
  /** Called when the primary button is clicked. */
  onSubmit: () => void;
  /** Label of the primary button, resolved by the host (e.g. Create or Save). */
  submitLabel: string;
  /** Disables Cancel and the primary button and announces the saving status. Defaults to `false`. */
  isSubmitting?: boolean;
  /** Disables the primary button for a host-owned readiness reason, never for validation. Defaults to `false`. */
  isSubmitDisabled?: boolean;
  /**
   * Draws a skeleton in place of `metadata` and `setup` while the edited
   * entity loads. The header, section titles, Back, Cancel and `extraActions`
   * stay live; the primary button stays disabled until the content is shown.
   * Defaults to `false`.
   */
  isLoading?: boolean;
  /** Placeholders drawn in the Metadata section while loading, built from kit `Skeleton` primitives with no shimmer of their own. Defaults to `<MetadataFormSkeleton />`. */
  metadataSkeleton?: ReactNode;
  /** Placeholders drawn in the Setup section while loading. Defaults to three `FormFieldSkeleton` inputs. */
  setupSkeleton?: ReactNode;
  /** Header actions rendered before Cancel, e.g. a Preview toggle. */
  extraActions?: ReactNode;
  /** Hides Cancel and the primary button so only `extraActions` remain. Defaults to `false`. */
  hideStandardActions?: boolean;
  /** Content of the Metadata section in the left column, rendered once loading is over. */
  metadata: ReactNode;
  /**
   * Heading of the Metadata section; overrides `labels.metadataTitle`.
   * `null` renders the section without a heading, for a left column whose content carries its own.
   */
  metadataTitle?: string | null;
  /** Extra left-column content rendered below the Metadata section. */
  metadataFooter?: ReactNode;
  /** Content of the Setup section in the right column, rendered once loading is over. When absent, the left column fills the width. */
  setup?: ReactNode;
  /**
   * Heading of the Setup section; overrides `labels.setupTitle`.
   * `null` renders the section without a heading, for Setup content that carries its own (e.g. an embedded editor).
   */
  setupTitle?: string | null;
  /** Inline error or conflict message, rendered in a `role="alert"` region above the Setup section. */
  alert?: ReactNode;
  /** Class added to the Metadata section root, e.g. an embedding editor's own public class. */
  metadataSectionClassName?: string;
  /** Class added to the Setup section root, e.g. an embedding editor's own public class. */
  setupSectionClassName?: string;
  /** Pads the Setup section; `false` lets content (e.g. a loaded embedded editor) run edge to edge. Defaults to `true`. */
  hasSetupSectionPadding?: boolean;
  /**
   * Host-rendered content of an extra Aside section in a third column at the
   * inline end, below the header, on desktop (the Metadata and Setup sections
   * are the first two); stacked after the other content on mobile/tablet.
   * Omit for the default two-column layout.
   */
  asideData?: ReactNode;
  /** Heading of the Aside section. Renders no heading when omitted, for content that carries its own. */
  asideTitle?: string;
  /** Class added to the Aside section root, e.g. to drop its padding for edge-to-edge content. */
  asideSectionClassName?: string;
  /** Makes the left (Metadata) column resizable on desktop when a Setup column exists. Forwarded to `EditorLayout`. */
  resizableLeftColumn?: ResizableLeftColumn;
  /** Text labels with English defaults. */
  labels?: EntityEditorLabels;
  /** Style overrides. */
  styles?: EntityEditorStyles;
  /** `dir` attribute forwarded to the layout root for an explicit direction override. */
  dir?: 'ltr' | 'rtl';
}
