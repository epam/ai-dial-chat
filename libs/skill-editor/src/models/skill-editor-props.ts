import type {
  DescriptionGenerationCallback,
  TextRefinementLabels,
} from '@epam/ai-dial-chat-shared';
import type { EditorThemes } from '@epam/ai-dial-ui-kit';
import type { ReactNode } from 'react';
import type { SkillFileNodeKind } from '../types/skill-file-node-kind';

/**
 * One supporting file or folder in the skill's file tree. The mandatory root
 * `SKILL.md` manifest node is synthesised internally by `SkillEditor` and is
 * never part of this list.
 */
export interface SkillFileTreeNode {
  /** Relative path from the skill root, using `/` separators. */
  path: string;
  /** Display name — the final path segment. */
  name: string;
  /** Whether this node is a file or a folder. */
  kind: SkillFileNodeKind;
}

/** The skill fields the editor form holds. */
export interface SkillEditorValues {
  /** Skill name, as typed by the user (host normalizes it on submit). */
  name: string;
  /** Short description of what the skill does. */
  description: string;
  /** The skill's instructions body (Markdown). */
  instructions: string;
}

/**
 * Inline validation messages, keyed by field. Resolved by the host, which owns
 * the DIAL naming/storage contract the values must satisfy.
 */
export interface SkillEditorErrors {
  /** Message shown under the Name field. */
  name?: string;
  /** Message shown under the Description field. */
  description?: string;
  /** Message shown under the Instructions editor. */
  instructions?: string;
}

/** Whether a staged upload candidate is the Skill manifest or an ordinary supporting file. */
export enum SkillFileCandidateKind {
  /** An ordinary supporting file, added to the tree on commit. */
  SupportingFile = 'supporting-file',
  /** The root `SKILL.md` manifest, handled by the host as a metadata import rather than a tree entry. */
  Manifest = 'manifest',
}

/** Whether a staged upload candidate's latest host validation passed. */
export enum SkillFileValidationStatus {
  /** The candidate may be included in a commit. */
  Valid = 'valid',
  /** The candidate is blocked from commit; see the result's `error`. */
  Invalid = 'invalid',
}

/** One file staged in the upload dialog, not yet committed to the editor. */
export interface SkillFileUploadCandidate {
  /** Stable id for React keys and remove targeting, independent of path edits. */
  id: string;
  /** The raw selected or dropped file. */
  file: File;
  /** Resolved relative path (`webkitRelativePath` falling back to `File.name`, `/`-normalized). */
  path: string;
  /** Set when the user chose to replace the file already at `path`; the commit then overwrites it instead of adding a node. */
  replacesExisting?: boolean;
}

/** Host validation outcome for one staged candidate. */
export interface SkillFileValidationResult {
  /** The `SkillFileUploadCandidate.id` this result applies to. */
  candidateId: string;
  /** Whether the candidate currently passes host validation. */
  status: SkillFileValidationStatus;
  /** Whether this candidate is the Skill manifest or an ordinary supporting file. */
  kind: SkillFileCandidateKind;
  /** Error message to render on the candidate's row. Present when `status` is `Invalid`. */
  error?: string;
}

/** A validation problem attributable to the whole staged batch, not one row (e.g. total size/count). */
export interface SkillFileBatchError {
  /** Message rendered in the dialog's batch-level error region. */
  message: string;
}

/** Outcome of committing a staged batch to the editor. */
export interface SkillFileCommitResult {
  /** Present when the commit failed; the dialog stays open with the batch intact and shows this message. */
  error?: string;
}

/**
 * Host-owned operations on the in-memory supporting-file set. The library
 * calls these when the user stages files in the upload dialog or removes an
 * entry; it never mutates `files` itself.
 */
export interface SkillEditorFileActions {
  /**
   * Validates the complete currently staged batch. Called on every staged-set
   * change and again immediately before a commit. Never mutates any state.
   */
  validateBatch: (candidates: SkillFileUploadCandidate[]) => Promise<{
    /** One result per candidate, in the same order as `candidates`. */
    results: SkillFileValidationResult[];
    /** Errors attributable to the batch as a whole. */
    batchErrors: SkillFileBatchError[];
  }>;
  /**
   * Called once, with the full currently-valid staged batch, when the user
   * confirms the upload dialog. Resolves without an `error` to close the
   * dialog and clear staged state; resolves with an `error` to keep the
   * dialog open with the batch intact.
   */
  commitBatch: (
    candidates: SkillFileUploadCandidate[],
  ) => Promise<SkillFileCommitResult>;
  /** Called after the user confirms removing a non-protected node already present in the tree. */
  onRemoveNode: (path: string) => void;
  /**
   * Called with the full relative path of a folder the user named inline via
   * "Create folder". Omit to hide every "Create folder" entry. The host adds
   * the folder node to `files`; the library never mutates `files` itself.
   */
  onCreateFolder?: (path: string) => void;
  /**
   * Host path rule for a folder being named inline, run after the library's
   * own empty/separator/duplicate checks. Returns an error message to block
   * the name, or `undefined` to accept it.
   */
  validateFolderPath?: (path: string) => string | undefined;
  /**
   * Expands a picked `.zip` into its files, with paths relative to the
   * archive root. Rejects for an unreadable archive. Omit to hide every
   * "Upload archive from device" entry. The returned entries are staged in
   * the upload dialog and go through `validateBatch`/`commitBatch` like any
   * device file.
   */
  extractArchive?: (archive: File) => Promise<SkillFileSourceEntry[]>;
  /**
   * Opens the host's file-system picker and resolves with the picked files,
   * or `undefined` when the user cancels. Omit to hide every "Open DIAL file
   * system" entry. The returned entries are staged in the upload dialog.
   */
  pickFromFileSystem?: () => Promise<SkillFileSourceEntry[] | undefined>;
}

/** A file supplied by a host source (an archive entry or a file-system pick), with its path relative to the add target. */
export interface SkillFileSourceEntry {
  /** Relative path, using `/` separators, below the folder the user is adding to. */
  path: string;
  /** The file's content. */
  file: File;
}

/** Text overrides for `SkillEditor`. Every field has an English default. */
export interface SkillEditorLabels extends TextRefinementLabels {
  /** Files pane heading. Defaults to `'Files'`. */
  filesHeading?: string;
  /** Accessible name of the file tree region. Defaults to `'Skill files'`. */
  filesTreeAriaLabel?: string;
  /** Label of the Files pane's Add dropdown trigger. Defaults to `'Add'`. */
  addLabel?: string;
  /** Add-menu entry that creates a folder — inline on desktop, in a dialog of the same title below the `desktop` breakpoint. Defaults to `'Create folder'`. */
  createFolderLabel?: string;
  /** Name field label of the mobile Create folder dialog. Defaults to `'Name'`. */
  createFolderNameLabel?: string;
  /** Name field placeholder of the mobile Create folder dialog. Defaults to `'Enter folder name'`. */
  createFolderNamePlaceholder?: string;
  /** Accessible label of the mobile Create folder dialog's close control. Defaults to `'Close'`. */
  createFolderCloseAriaLabel?: string;
  /** Confirm button label of the mobile Create folder dialog. Defaults to `'Create'`. */
  createFolderConfirmLabel?: string;
  /** Add-menu entry that opens the upload dialog for device files. Defaults to `'Upload files from device'`. */
  uploadFilesLabel?: string;
  /** Add-menu entry that opens the upload dialog for a `.zip` archive. Defaults to `'Upload archive from device'`. */
  uploadArchiveLabel?: string;
  /** Add-menu entry that opens the host's file-system picker. Defaults to `'Open DIAL file system'`. */
  openFileSystemLabel?: string;
  /** Node context-menu action that removes the node. Defaults to `'Delete'`. */
  deleteLabel?: string;
  /** Name prefilled in a folder being created inline. Defaults to `'New folder'`. */
  newFolderDefaultName?: string;
  /** Inline error for an empty folder name. Defaults to `'Enter a folder name'`. */
  folderNameRequiredError?: string;
  /** Inline error for a folder name containing a separator or equal to `.`/`..`. Defaults to `"Folder name can't contain / or \, or be . or .."`. */
  folderNameInvalidError?: string;
  /** Inline error for a folder name that matches a sibling. Defaults to `'An item with this name already exists here'`. */
  folderNameDuplicateError?: string;
  /** Upload dialog title in archive mode. Defaults to `'Upload archive from device'`. */
  uploadArchiveDialogTitle?: string;
  /** Archive-mode drop-zone copy at the `desktop` breakpoint. Defaults to `'Drag and drop a .zip archive or click here to upload'`. */
  uploadArchiveDropZoneLabel?: string;
  /** Archive-mode drop-zone copy at the `mobile` breakpoint. Defaults to `'Click here to upload a .zip archive'`. */
  uploadArchiveDropZoneMobileLabel?: string;
  /** Error shown when an archive can't be read. Defaults to `"Couldn't read this archive"`. */
  uploadArchiveErrorMessage?: string;
  /** Error shown when an archive contains no files. Defaults to `'This archive has no files'`. */
  uploadArchiveEmptyMessage?: string;
  /** Accessible label of the spinner shown while an archive is expanded. Defaults to `'Reading archive'`. */
  uploadArchiveExtractingAriaLabel?: string;
  /** Collapsed mobile summary label. Defaults to `'Editing file'`. */
  editingFileLabel?: string;
  /** Setup-section heading for a selected supporting file or folder, given its name. Defaults to the name itself; `SKILL.md` is always headed by its path. */
  selectedFileHeading?: (name: string) => string;
  /** Name field label. Defaults to `'Name'`. */
  nameLabel?: string;
  /** Name field placeholder. Defaults to `'good-morning-breakfast'`. */
  namePlaceholder?: string;
  /** Tooltip over the Name field while it is read-only. Defaults to `"The skill name can't be changed after creation"`. */
  nameReadOnlyTooltip?: string;
  /** Name field helper text. Defaults to `"Lowercase letters and hyphens only, no spaces. We'll reformat automatically if needed."`. */
  nameCaption?: string;
  /** Description field label. Defaults to `'Description'`. */
  descriptionLabel?: string;
  /** Description field placeholder. Defaults to `'What this skill does and when to use it'`. */
  descriptionPlaceholder?: string;
  /** Instructions editor label. Defaults to `'Instructions'`. */
  instructionsLabel?: string;
  /** Instructions editor placeholder. Defaults to `'Write the skill instructions in Markdown'`. */
  instructionsPlaceholder?: string;
  /** Create button label. Defaults to `'Create'`. */
  createLabel?: string;
  /** Cancel button label. Defaults to `'Cancel'`. */
  cancelLabel?: string;
  /** Retry button label shown in the load-error state. Defaults to `'Retry'`. */
  retryLabel?: string;
  /** Message shown when the skill could not be loaded. Defaults to `"Couldn't load this skill. Please try again."`. */
  loadErrorMessage?: string;
  /** Status announced while a save is in flight. Defaults to `'Saving'`. */
  savingStatusLabel?: string;
  /** Announced once the skeleton shown while `isLoading` is `true` is drawn. Defaults to `'Loading skill'`. */
  loadingAriaLabel?: string;
  /** Announced once the skeleton shown while the Instructions Markdown editor's chunk loads is drawn. Defaults to `'Loading instructions editor'`. */
  instructionsLoadingAriaLabel?: string;
  /** Label of the folder preview's root breadcrumb, which returns to `SKILL.md`. Defaults to `'Skill'`. */
  folderPreviewRootLabel?: string;
  /** Accessible name of the folder preview's breadcrumb trail. Defaults to `'Folder path'`. */
  folderPreviewBreadcrumbAriaLabel?: string;
  /** Accessible name of the folder preview's "show hidden path segments" button, which appears once the trail is long. Defaults to `'Show hidden path segments'`. */
  folderPreviewOverflowAriaLabel?: string;
  /** Accessible name of the folder preview's list of entries. Defaults to `'Folder content'`. */
  folderPreviewListAriaLabel?: string;
  /** Headline of the empty-folder state. Defaults to `'This folder is empty'`. */
  folderEmptyTitle?: string;
  /** Secondary line of the empty-folder state. Defaults to `'Use Add to upload files or create a subfolder.'`. */
  folderEmptyDescription?: string;
  /** Item count shown on a folder row in the preview, given the count. Defaults to `'1 item'` or `'n items'`. */
  folderItemCountLabel?: (count: number) => string;
  /** Note shown in the main pane when a supporting file (not `SKILL.md` or a folder) is selected. Defaults to a sentence explaining content isn't editable here. */
  supportingFileNote?: string;
  /** Label of the "Reload latest" button rendered next to the host-supplied `conflict.message` in the conflict state. Defaults to `'Reload latest'`. */
  reloadLatestLabel?: string;
  /** Upload dialog title. Defaults to `'Upload files from device'`. */
  uploadDialogTitle?: string;
  /** Accessible label of the upload dialog's close control. Defaults to `'Close'`. */
  uploadDialogCloseAriaLabel?: string;
  /** Drop-zone copy shown at the `desktop` breakpoint. Defaults to `'Drag and drop it or click here to upload'`. */
  uploadDropZoneLabel?: string;
  /** Drop-zone copy shown at the `mobile` breakpoint (no drag surface). Defaults to `'Click here to upload'`. */
  uploadDropZoneMobileLabel?: string;
  /** Accessible label of the drop zone / native-picker trigger. Defaults to `'Upload files'`. */
  uploadDropZoneAriaLabel?: string;
  /** Secondary drop-zone line, e.g. the accepted formats. Hidden by default. */
  uploadDropZoneDescription?: string;
  /** Secondary archive-mode drop-zone line, e.g. the accepted formats. Hidden by default. */
  uploadArchiveDropZoneDescription?: string;
  /** Title of the step that asks how to resolve an upload whose path already holds a file. Defaults to `'Replace or duplicate it?'`. */
  uploadConflictTitle?: string;
  /** Builds that step's message, given the conflicting path. Defaults to a sentence naming the path. */
  uploadConflictMessage?: (path: string) => string;
  /** Option that overwrites the existing file. Defaults to `'Replace'`. */
  uploadConflictReplaceLabel?: string;
  /** Option that keeps both files, staging the upload as `name (n).ext`. Defaults to `'Duplicate'`. */
  uploadConflictDuplicateLabel?: string;
  /** Confirm button label of that step. Defaults to `'Confirm'`. */
  uploadConflictConfirmLabel?: string;
  /** Note on a staged row that will overwrite an existing file. Defaults to `'Will replace the existing file'`. */
  uploadReplaceRowNote?: string;
  /** Builds the accessible label of a staged row's remove control, given its path. Defaults to a sentence naming the path. */
  uploadRemoveCandidateLabel?: (path: string) => string;
  /** Explanatory copy on a manifest-kind staged row. Defaults to a sentence explaining it will populate/replace the Skill's metadata. */
  uploadManifestRowNote?: string;
  /** Confirm ("Add"/"Upload") button label in the upload dialog. Defaults to `'Add'`. */
  uploadConfirmLabel?: string;
  /** Cancel button label in the upload dialog. Defaults to `'Cancel'`. */
  uploadCancelLabel?: string;
  /** Prefix announced in the `aria-live` region before each batch-level or staged-row error. Defaults to `'Upload error: '`. */
  uploadBatchErrorAriaPrefix?: string;
  /** Title shown in the full-surface overlay while a file-bearing drag is over the editor and the upload dialog isn't open yet. Defaults to `'Upload files'`. */
  dropOverlayTitle?: string;
  /** Subtitle shown below `dropOverlayTitle`. Defaults to `'Drop files here to add them to this skill'`. */
  dropOverlaySubtitle?: string;
}

/**
 * Describes a save-time conflict (e.g. a stale ETag) distinct from
 * `submitError` (an unrecoverable submit failure). When present, `SkillEditor`
 * renders `conflict.message` plus a "Reload latest" control that calls
 * `onReloadLatest` — the control never clears any field itself.
 */
export interface SkillEditorConflict {
  /** Host-resolved, already-translated conflict message. */
  message: string;
}

/** CSS custom-property color overrides for `SkillEditor`. */
export interface SkillEditorColors {
  /** Refinement status text color. Defaults to the kit `CaptionText` color (`--text-secondary`). */
  refineActionText?: string;
  /** Refinement error color. Defaults to --text-error. */
  refineErrorText?: string;
  /** Color of the "Files" heading, the Metadata and Setup section headings, and the mobile "Editing file" file name. Defaults to `--text-primary`. */
  title?: string;
  /** Color of the hand-rendered Instructions field label and of the mobile "Editing file" caption and caret. Defaults to `--text-secondary`. */
  helperText?: string;
  /** Background of the mobile "Editing file" card. Defaults to `--bg-layer-sunken`. */
  filesCardBackground?: string;
  /** Border color of the mobile "Editing file" card. Defaults to `--stroke-tertiary`. */
  filesCardBorder?: string;
  /** Background of the mobile upload and create-folder sheet footer. Defaults to `--bg-layer-raised`. */
  dialogFooterBackground?: string;
  /** Top border color of the mobile upload and create-folder sheet footer. Defaults to `--stroke-tertiary`. */
  dialogFooterBorder?: string;
  /** Border color of the layout header row and Files sidebar divider. Defaults to `--stroke-tertiary`. */
  border?: string;
  /** Color of the upload icon on the file-drop overlay. Defaults to `--text-accent`. */
  dropOverlayIcon?: string;
  /** Color of the file tree Add-menu entry icons. Defaults to `--text-secondary`. */
  menuIcon?: string;
  /** Border color of the upload dialog's drop zone while every staged file is invalid. Defaults to `--stroke-error`. */
  uploadInvalidDropZoneBorder?: string;
  /** Border color of each staged row in the upload dialog. Defaults to `--stroke-tertiary`. */
  uploadRowBorder?: string;
  /** Border color of the folder preview's list and rows. Defaults to `--stroke-tertiary`. */
  folderRowBorder?: string;
  /** Background of a folder preview row on hover and keyboard focus. Defaults to `--bg-layer-sunken`. */
  folderRowHoverBackground?: string;
}

/** Typography class overrides for `SkillEditor`. */
export interface SkillEditorTypography {
  /** Refinement feedback typography. Defaults to the kit `CaptionText` class (`'dial-tiny-text'`). */
  refineFeedbackClassName?: string;
  /** Typography class applied to the "Files" heading. Defaults to `'dial-body-semi-text'`. */
  titleClassName?: string;
  /** Typography class applied to the hand-rendered Instructions field label. Defaults to `'dial-tiny-semi-text'`. */
  helperTextClassName?: string;
  /** Color class applied to the file tree "Delete" context-menu icon. Unset by default, so the icon takes the item's danger color. */
  removeIconClassName?: string;
  /** Typography class applied to the mobile "Editing file" caption. Defaults to `'dial-tiny-lead-text'`. */
  editingFileLabelClassName?: string;
  /** Typography class applied to the mobile "Editing file" file name. Defaults to `'dial-small-text'`. */
  editingFileNameClassName?: string;
  /** Typography class applied to the upload dialog's Replace-or-duplicate message. Defaults to `'dial-small-text'`. */
  uploadMessageClassName?: string;
  /** Typography and color classes merged over a staged upload row's size and notes, which render `'dial-tiny-text text-secondary'` when unset. */
  uploadRowCaptionClassName?: string;
  /** Typography class applied to the file-drop overlay title. Defaults to `'dial-h3-text'`. */
  dropOverlayTitleClassName?: string;
  /** Typography class applied to the file-drop overlay subtitle. Defaults to `'dial-small-text'`. */
  dropOverlaySubtitleClassName?: string;
  /** Typography class applied to the item count on a folder preview row. Defaults to `'dial-tiny-text'`. */
  folderItemCountClassName?: string;
}

/** Grouped style overrides for `SkillEditor`. */
export interface SkillEditorStyles {
  /** Color overrides, applied as CSS custom properties. */
  colors?: SkillEditorColors;
  /** Typography class overrides. */
  typography?: SkillEditorTypography;
}

/** Props for `SkillEditor`. */
export interface SkillEditorProps {
  /** Optional Description rewrite callback; omission hides its action. */
  onRefineDescription?: (value: string, signal: AbortSignal) => Promise<string>;
  /**
   * Optional Description generation callback. When set, an empty Description
   * shows the generate wording from the refinement labels and calls it with
   * the current Name; the action is disabled while the Name is blank.
   */
  onGenerateDescription?: DescriptionGenerationCallback;
  /** Optional Instructions rewrite callback; omission hides its action. */
  onRefineInstructions?: (
    value: string,
    signal: AbortSignal,
  ) => Promise<string>;
  /**
   * Values to seed the fields with. Changing this object's identity re-seeds
   * the form, so hosts that load asynchronously should memoise it and only
   * produce a new object once the data has arrived.
   */
  initialValues?: Partial<SkillEditorValues>;
  /** Supporting files/folders, excluding the always-present root `SKILL.md` node, which the component synthesises. */
  files: SkillFileTreeNode[];
  /** Currently selected node path. Defaults to `'SKILL.md'` when omitted. */
  selectedPath?: string;
  /** Called when the selected node changes. Omit to let the component manage selection internally. */
  onSelectedPathChange?: (path: string) => void;
  /** Currently expanded folder paths. Omit to let the component manage expansion internally. */
  expandedPaths?: string[];
  /** Called when the set of expanded folder paths changes. */
  onExpandedPathsChange?: (paths: string[]) => void;
  /** Whether the skill being edited is still loading; the Files and Setup sections show a skeleton and Create is disabled. Defaults to `false`. */
  isLoading?: boolean;
  /** Whether loading the skill failed; renders an error state with a retry in the Setup section instead of the form. Defaults to `false`. */
  hasLoadError?: boolean;
  /** Whether a save is in flight; disables submission and Cancel. Defaults to `false`. */
  isSubmitting?: boolean;
  /** Inline validation messages to render under the fields. */
  errors?: SkillEditorErrors;
  /** General submit-time error (e.g. a naming conflict or a server error) rendered in the `role="alert"` region above the Setup section. */
  submitError?: string;
  /**
   * A save-time conflict (e.g. a stale ETag), distinct from `submitError`.
   * When present, renders `conflict.message` plus a "Reload latest" control
   * calling `onReloadLatest`. Omit when there is no conflict.
   */
  conflict?: SkillEditorConflict;
  /** Called when the conflict state's "Reload latest" control is activated. Required when `conflict` can be set. */
  onReloadLatest?: () => void;
  /**
   * When `true`, the Name field renders disabled — its value is still
   * included in submitted values unchanged. The host sets this in edit mode,
   * since DIAL Core has no rename/move operation for a skill; the library
   * itself has no notion of "edit mode" and infers no policy from this flag
   * beyond rendering the field disabled.
   */
  isNameReadOnly?: boolean;
  /**
   * Called whenever any field value or the file-tree state diverges from its
   * most recently seeded `initialValues`/`files` (`true`), and again once it
   * returns to exactly that seeded state (`false`).
   */
  onDirtyChange?: (isDirty: boolean) => void;
  /**
   * Called with the complete current values whenever the user edits `name`,
   * `description`, or `instructions` — including a paste into the Instructions
   * editor. Not called for file-tree changes (reported through `fileActions`
   * and `onDirtyChange`) and not called while seeding from `initialValues`,
   * since seeding is not a user edit. The component derives no meaning from
   * the values it reports; a host validating them feeds the result back
   * through `errors`.
   */
  onValuesChange?: (values: SkillEditorValues) => void;
  /** File-tree mutation operations. */
  fileActions: SkillEditorFileActions;
  /** Called when the header back button is activated. */
  onBack: () => void;
  /** Accessible label of the header back button. Defaults to `'Back'`. */
  backAriaLabel?: string;
  /** Page title displayed in the header. */
  title: string;
  /**
   * Host-rendered content shown in the main pane in place of `labels.supportingFileNote`
   * whenever the currently selected node is a supporting file (not `SKILL.md`, not a
   * folder). The library renders it verbatim with no knowledge of what it contains — it
   * only decides *when* to show it, mirroring the `headerContent` pattern. Falls back to
   * `labels.supportingFileNote` when omitted.
   */
  supportingFileContent?: ReactNode;
  /**
   * Host-rendered content of an Aside section in an extra column at the
   * inline end, below the header, on desktop; stacked after the form on
   * mobile/tablet. The library renders it verbatim with no knowledge of what
   * it contains. Not rendered while the skill is loading or failed to load.
   * Omit for the default layout.
   */
  asideData?: ReactNode;
  /** Called with the current values when the form is submitted. */
  onSubmit: (values: SkillEditorValues) => void;
  /** Called when the form is dismissed without saving. */
  onCancel: () => void;
  /** Called when the retry button in the load-error state is activated. */
  onRetry?: () => void;
  /**
   * Called when the retry action beside `submitError` is activated. Supply it
   * only for a failure a plain re-send can clear, such as an unavailable
   * service; when omitted, the error renders as text with no action.
   */
  onRetrySubmit?: () => void;
  /** Text overrides. */
  labels?: SkillEditorLabels;
  /** Style overrides. */
  styles?: SkillEditorStyles;
  /** Explicit direction override. Omit to inherit from the ambient `dir` attribute. */
  dir?: 'ltr' | 'rtl';
  /** Theme applied to the Instructions Markdown editor, resolved by the host from its own theme state. Defaults to `EditorThemes.light`. */
  instructionsEditorTheme?: EditorThemes;
}
