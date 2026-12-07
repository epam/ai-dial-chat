import type {
  LocaleOption,
  LocalizedTextEntry,
} from '@epam/ai-dial-chat-shared';
import type { ReactNode } from 'react';
import type { MetadataField } from './metadata-field';
import type { MetadataFormAvatarAction } from './metadata-form-props';

/** One additional (non-primary) locale's name/description translation, edited via the "Add locale" popup. */
export type DeploymentCreationFormLocaleEntry = LocalizedTextEntry;

/** A selectable language option for an additional-locale row. */
export type DeploymentCreationFormLocaleOption = LocaleOption;

/** Field values shared by Quick App and Toolset creation's General step. */
export interface DeploymentCreationFormValues {
  /** Display name of the entity being created. */
  name: string;
  /** Long-form description of the entity. */
  description: string;
  /** Icon/avatar reference (a DIAL file id or absolute URL), set by the host once a file is picked. */
  iconUrl: string;
  /** Version string (e.g. `'1.0.0'`). */
  version: string;
  /** Free-entry topic tags. */
  topics: string[];
  /** Additional (non-primary) locale entries for name/description, edited via the "Add locale" popup. */
  otherLocales: DeploymentCreationFormLocaleEntry[];
}

/** Translated, display-ready field errors for the shared form. */
export interface DeploymentCreationFormFieldErrors {
  /** Error message for the name field. */
  name?: string;
  /** Error message for the version field. */
  version?: string;
  /** Error message for the description field. */
  description?: string;
}

/** Label and placeholder text for a single field, supplied by the host app. */
export interface DeploymentCreationFormFieldLabels {
  /** Field label text. */
  label: string;
  /** Placeholder text shown when the field is empty. */
  placeholder?: string;
}

/** Text labels for the icon/avatar field, supplied by the host app. */
export interface DeploymentCreationFormIconLabels {
  /** Field label rendered above the avatar preview and button (e.g. `'Avatar'`). */
  label: string;
  /** Label for the "Add avatar" button. */
  addAvatarLabel: string;
  /** Caption describing the accepted formats and max size (e.g. `'PNG, JPG or SVG (max 1 MB)'`). */
  captionText: string;
}

/** Pre-translated labels/placeholders for the "Add locale" summary row and popup, supplied by the host app. */
export interface DeploymentCreationFormLocaleLabels {
  /** Text preceding the list of configured locale codes, e.g. `'Locales'`. */
  summaryLabel: string;
  /** Label for the link that opens the popup when no locale has been added yet, e.g. `'Add locales'`. */
  addLabel: string;
  /** Label for the link that opens the popup once at least one locale exists, e.g. `'Edit locales'`. */
  editLabel: string;
  /** Title of the "Add locale" popup. */
  popupTitle: string;
  /** Label for the button that adds a new locale row. */
  addLocaleLabel: string;
  /** Label prefix for each row's heading (e.g. `'Locale'` -> `'Locale 1'`). Defaults to `'Locale'`. */
  localeRowLabel?: string;
  /** Label for the language select field. */
  languageLabel: string;
  /** Label for the per-locale name field. */
  nameLabel: string;
  /** Placeholder for the per-locale name field. */
  namePlaceholder?: string;
  /** Label for the per-locale description field. */
  descriptionLabel: string;
  /** Placeholder for the per-locale description field. */
  descriptionPlaceholder?: string;
  /** Accessible name for a row's delete button. */
  deleteAriaLabel: string;
  /** Label for the popup's cancel button. */
  cancelLabel?: string;
  /** Label for the popup's save button. */
  saveLabel?: string;
}

/** Pre-translated labels/placeholders for every field, supplied by the host app. */
export interface DeploymentCreationFormLabels {
  /** Labels for the name field. */
  name: DeploymentCreationFormFieldLabels;
  /** Labels for the description field. */
  description: DeploymentCreationFormFieldLabels;
  /** Labels for the icon/avatar field. */
  iconUrl: DeploymentCreationFormIconLabels;
  /** Labels for the version field. */
  version: DeploymentCreationFormFieldLabels;
  /** Labels for the topics field. */
  topics: DeploymentCreationFormFieldLabels;
  /** Labels for the additional-locales summary row and popup. */
  otherLocales: DeploymentCreationFormLocaleLabels;
  /** Accessible name for the field set group. */
  ariaLabel?: string;
}

/** CSS custom property overrides for `DeploymentLocalesField`. */
export interface DeploymentLocalesFieldColors {
  /** Text color of the "Locales: [DE]" summary. Defaults to `--text-secondary`. */
  summaryText?: string;
  /** Text color of each popup row's "Locale N" heading. Defaults to `--text-secondary`. */
  rowLabelText?: string;
}

/** Optional per-slot class name overrides for visual composition by the host app. */
export interface DeploymentCreationFormStyles {
  /** Class applied to the root container. Defaults to a vertical flex stack. */
  root?: string;
  /** Class applied to each individual field wrapper. */
  field?: string;
  /** Color overrides forwarded to the additional-locales `DeploymentLocalesField`. */
  localesColors?: DeploymentLocalesFieldColors;
}

/** Props accepted by the `DeploymentCreationForm` component. */
export interface DeploymentCreationFormProps {
  /** Current field values. The component holds no state of its own. */
  values: DeploymentCreationFormValues;
  /** Field-level errors to surface, already translated by the host app. */
  errors: DeploymentCreationFormFieldErrors;
  /** Called with a partial patch whenever a field value changes. */
  onChange: (patch: Partial<DeploymentCreationFormValues>) => void;
  /** Called when the name field loses focus, so the host can run on-blur validation. */
  onNameBlur?: () => void;
  /** Called when the version field loses focus, so the host can run on-blur validation. */
  onVersionBlur?: () => void;
  /**
   * URL to display in the avatar preview box. Resolved by the host from
   * `values.iconUrl` (a DIAL file id or absolute URL) — this lib never
   * resolves storage identifiers itself.
   */
  iconPreviewUrl?: string;
  /** Called when the "Add avatar" button is clicked. The host opens its own file picker/manager and reports the result via `onChange({ iconUrl })`. */
  onAddAvatarClick: () => void;
  /** Extra host-owned action beside the avatar control; rendered only when the Avatar field renders. */
  avatarAction?: MetadataFormAvatarAction;
  /** Pre-translated labels/placeholders for every field. */
  labels: DeploymentCreationFormLabels;
  /** Optional per-slot class name overrides. */
  styles?: DeploymentCreationFormStyles;
  /** Selectable language options for additional-locale rows. Defaults to an empty list (no locales addable). */
  availableLocaleOptions?: DeploymentCreationFormLocaleOption[];
  /** Labels a stored locale code that is not in `availableLocaleOptions`. Defaults to `code.toUpperCase()`. */
  formatLocaleLabel?: (code: string) => string;
  /**
   * Fields to render, always in the fixed order Avatar, Name + Version,
   * Description, Locales, Tags. Defaults to every field. When `Version` is
   * absent, Name takes the full row.
   */
  fields?: readonly MetadataField[];
  /** Renders the name field disabled, e.g. when the entity cannot be renamed after creation. */
  isNameReadOnly?: boolean;
  /** Tooltip shown over the name field while `isNameReadOnly` is set. Defaults to the field value. */
  nameReadOnlyTooltip?: string;
  /**
   * Renders the version field read-only (still focusable), e.g. in edit mode
   * where a version changes only by saving a new one. Typing and
   * `onVersionBlur` are ignored while set. Defaults to `false`.
   */
  isVersionReadOnly?: boolean;
  /** Tooltip shown over the version field while `isVersionReadOnly` is set. Defaults to `'The version is changed with "Save as new version"'`. */
  versionReadOnlyTooltip?: string;
  /** Helper text rendered under the name field. */
  nameCaption?: string;
  /** Marks the description field as required. The host still owns the validation. */
  isDescriptionRequired?: boolean;
  /** Helper text rendered under the description field, e.g. a `120/2000` counter. */
  descriptionCaption?: string;
  /**
   * Wraps the Description textarea, e.g. in a label row with extra actions.
   * When set, the textarea renders without its own label, so the returned node
   * must label the control whose id is `fieldId`.
   */
  renderDescription?: (textarea: ReactNode, fieldId: string) => ReactNode;
  /**
   * Changes on every submit attempt; each change moves focus to the first
   * invalid field. When set, errors appearing for any other reason (e.g. on
   * blur) never move focus. When unset, focus moves when errors first appear.
   */
  focusRequestKey?: number;
}
