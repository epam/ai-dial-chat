import type { AttachResult } from '@epam/ai-dial-chat-shared';
import type { ComponentType, ReactNode } from 'react';
import type { MetadataFormAvatarGeneration } from './avatar-generation';
import type {
  AvatarPickerFileManagerModalProps,
  AvatarPickerModalLabels,
} from './avatar-picker-modal';
import type {
  DeploymentCreationFormFieldErrors,
  DeploymentCreationFormLabels,
  DeploymentCreationFormLocaleOption,
  DeploymentCreationFormValues,
} from './deployment-creation-form';
import type { MetadataField } from './metadata-field';

/**
 * Pre-translated labels for `MetadataForm`. Each group is optional and
 * replaced as a whole; omitting one falls back to the library's English defaults.
 */
export interface MetadataFormLabels {
  /** Labels for the embedded `DeploymentCreationForm` fields. */
  form?: DeploymentCreationFormLabels;
  /** Labels for the avatar picker modal. */
  avatarPicker?: AvatarPickerModalLabels;
}

/** Host-supplied wiring for the avatar picker; every value is resolved by the host. */
export interface MetadataFormAvatarPicker {
  /** Storage bucket whose files the avatar picker browses. */
  bucket: string;
  /** Host file-manager modal rendered inside the avatar picker. */
  FileManagerModal: ComponentType<AvatarPickerFileManagerModalProps>;
  /** Resolves the current icon value into the previewable URL the form renders. */
  resolveIconUrl: (url: string) => string;
  /** Returns the icon value to store for a picked file, or `undefined` to leave the icon unchanged. */
  resolveAttachedIconUrl: (result: AttachResult) => string | undefined;
  /** MIME types the avatar picker accepts. */
  allowedMimeTypes: string[];
  /** Maximum avatar file size in bytes. */
  maxFileSizeBytes: number;
}

/** Props of `MetadataForm`. */
export interface MetadataFormProps {
  /** Current metadata values. The component holds no field state of its own. */
  values: DeploymentCreationFormValues;
  /** Field error messages, already translated by the host. */
  errors: DeploymentCreationFormFieldErrors;
  /** Called with the changed subset of metadata values. */
  onChange: (patch: Partial<DeploymentCreationFormValues>) => void;
  /** Called when the Name field loses focus. */
  onNameBlur?: () => void;
  /** Called when the Version field loses focus. */
  onVersionBlur?: () => void;
  /** Avatar picker wiring. The Avatar field renders only when this is set and `fields` includes `Avatar`. */
  avatarPicker?: MetadataFormAvatarPicker;
  /** "Generate icon" beside the Avatar control. Renders only when the Avatar field renders; see `MetadataFormAvatarGeneration`. */
  avatarGeneration?: MetadataFormAvatarGeneration;
  /** Locale options offered by the "Add locale" popup. Defaults to an empty list. */
  availableLocaleOptions?: DeploymentCreationFormLocaleOption[];
  /** Labels a stored locale code that is not in `availableLocaleOptions`. Defaults to `code.toUpperCase()`. */
  formatLocaleLabel?: (code: string) => string;
  /** Fields to render, in fixed order. Defaults to every field. */
  fields?: readonly MetadataField[];
  /** Renders the Name field disabled. Defaults to `false`. */
  isNameReadOnly?: boolean;
  /** Tooltip shown over the Name field while `isNameReadOnly` is set. Defaults to the field value. */
  nameReadOnlyTooltip?: string;
  /** Renders the Version field read-only (still focusable); typing and `onVersionBlur` are ignored. Defaults to `false`. */
  isVersionReadOnly?: boolean;
  /** Tooltip shown over the Version field while `isVersionReadOnly` is set. Defaults to `'The version is changed with "Save as new version"'`. */
  versionReadOnlyTooltip?: string;
  /** Helper text rendered under the Name field. */
  nameCaption?: string;
  /** Marks the Description field as required. Defaults to `false`. */
  isDescriptionRequired?: boolean;
  /** Helper text rendered under the Description field, e.g. a character counter. */
  descriptionCaption?: string;
  /** Wraps the Description textarea, which then renders without its own label; see `DeploymentCreationFormProps.renderDescription`. */
  renderDescription?: (textarea: ReactNode, fieldId: string) => ReactNode;
  /** Changes on every submit attempt to move focus to the first invalid field; see `DeploymentCreationFormProps.focusRequestKey`. */
  focusRequestKey?: number;
  /** Pre-translated labels; each group falls back to English defaults. */
  labels?: MetadataFormLabels;
}
