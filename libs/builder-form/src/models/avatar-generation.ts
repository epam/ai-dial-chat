import type { DeploymentCreationFormValues } from './deployment-creation-form';

/** Host callback that generates an icon from the form's current metadata and resolves with the icon reference to store in `iconUrl`. */
export type IconGenerationCallback = (
  values: DeploymentCreationFormValues,
  signal: AbortSignal,
) => Promise<string>;

/** Translatable copy of the "Generate icon" action; every key has an English default. */
export interface MetadataFormAvatarGenerationLabels {
  /** Button text. Defaults to `'Generate icon'`. */
  generateLabel?: string;
  /** Button text while a request runs. Defaults to `'Generating icon'`. */
  generatingLabel?: string;
  /** Error text after a failed request. Defaults to `'Could not generate the icon. Please try again.'`. */
  errorLabel?: string;
  /** Announcement after a successful request. Defaults to `'Icon generated'`. */
  successAriaLabel?: string;
}

/** Host wiring of the "Generate icon" action beside the Avatar control. */
export interface MetadataFormAvatarGeneration {
  /** Generates the icon; the form applies the result through `onChange({ iconUrl })`. */
  onGenerate: IconGenerationCallback;
  /** Disables the action, for example while the editor saves. Defaults to `false`. */
  isDisabled?: boolean;
  /** Copy overrides. */
  labels?: MetadataFormAvatarGenerationLabels;
}

/** Lifecycle of one "Generate icon" request. */
export enum AvatarGenerationState {
  Idle = 'idle',
  Pending = 'pending',
  Success = 'success',
  Error = 'error',
}

/** Options accepted by `useAvatarGeneration`. */
export interface UseAvatarGenerationOptions {
  /** Host wiring; omission hides the action and cancels a running request. */
  generation?: MetadataFormAvatarGeneration;
  /** The form's current values, sent to the host when the action runs. */
  values: DeploymentCreationFormValues;
  /** Applies the generated icon to the form. */
  onChange: (patch: Partial<DeploymentCreationFormValues>) => void;
}

/** Presentational state of an extra action beside the "Add avatar" button. */
export interface AddAvatarAction {
  /** Visible text of the action button. */
  label: string;
  /** Called when the action is activated. */
  onClick: () => void;
  /** Shows a spinner and `pendingLabel`, disables the action and marks the avatar preview busy. Defaults to `false`. */
  isPending?: boolean;
  /** Button text while `isPending`. Defaults to `label`. */
  pendingLabel?: string;
  /** Disables the action. Defaults to `false`. */
  isDisabled?: boolean;
  /** Error text rendered beside the field and referenced by the action's `aria-describedby`. */
  errorMessage?: string;
  /** Text announced through a live region that is mounted before it changes, such as a success message. */
  statusAnnouncement?: string;
}
