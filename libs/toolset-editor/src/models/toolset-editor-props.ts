import type {
  DeploymentCreationFormLocaleOption,
  MetadataFormAvatarGeneration,
  MetadataFormAvatarPicker,
} from '@epam/ai-dial-builder-form';
import type { ToolsetCredentialsLevel } from '@epam/ai-dial-chat-hooks/oauth';
import type {
  DescriptionGenerationCallback,
  TextRefinementCallback,
  TextRefinementLabels,
} from '@epam/ai-dial-chat-shared';
import type { GeneralFormLabels } from './general-form-labels';
import type {
  SettingsFormColors,
  SettingsFormLabels,
  SettingsFormTypography,
} from './settings-form-props';
import type {
  ToolsetAuthActions,
  ToolsetAuthFormData,
  ToolsetFormData,
  ToolsetPersistReason,
} from './toolset-form';
import type { ToolsetOAuthLoginHandler } from './toolset-oauth-login';

/** Validation messages surfaced under the fields, all optional with English defaults. */
export interface ToolsetEditorValidationLabels {
  /** Message for a missing name. Defaults to `'Name is required'`. */
  nameRequired?: string;
  /** Message for a name over the shared length limit. Defaults to `'Use 256 characters or fewer.'`. */
  nameTooLong?: string;
  /** Message for a name containing control characters. Defaults to `'Remove line breaks, tabs and other control characters.'`. */
  nameControlCharacters?: string;
  /** Message for a description over the shared length limit. Defaults to `'Use 2000 characters or fewer.'`. */
  descriptionTooLong?: string;
  /** Message for a malformed version. Defaults to `'Version may only contain letters, digits, dots, underscores, plus signs and hyphens, up to 64 characters; it cannot end with a dot, contain two underscores in a row, or start with an underscore'`. */
  versionInvalid?: string;
  /** Message for a missing endpoint. Defaults to `'Endpoint is required'`. */
  endpointRequired?: string;
  /** Message for a malformed endpoint. Defaults to `'Enter a valid http(s) URL'`. */
  endpointInvalid?: string;
  /** Message for a missing API key parameter name. Defaults to `'Key name is required'`. */
  keyHeaderRequired?: string;
  /** Message for a missing API key value. Defaults to `'API key is required'`. */
  apiKeyRequired?: string;
  /** Message for a missing OAuth client id. Defaults to `'Client ID is required'`. */
  clientIdRequired?: string;
  /** Message for a missing OAuth client secret in create mode. Defaults to `'Client secret is required'`. */
  clientSecretRequired?: string;
  /** Message for a missing OAuth authorization endpoint. Defaults to `'Authorization endpoint is required'`. */
  authorizationEndpointRequired?: string;
  /** Message for a missing OAuth token endpoint. Defaults to `'Token endpoint is required'`. */
  tokenEndpointRequired?: string;
  /** Message for an OAuth resource that is not an absolute URI or carries a fragment. Defaults to `'Enter an absolute URI without a fragment'`. */
  resourceInvalid?: string;
}

/** Labels for the editor chrome (header, actions, section titles), all optional with English defaults. */
export interface ToolsetEditorLayoutLabels {
  /** Header title in create mode. Defaults to `'Create toolset'`. */
  createTitle?: string;
  /** Header title in edit mode. Defaults to `'Edit toolset'`. */
  editTitle?: string;
  /** Accessible name of the header back button. Defaults to `'Back to catalog'`. */
  backAriaLabel?: string;
  /** Saving status text shown in the header. Defaults to `'Saving'`. */
  savingStatusLabel?: string;
  /** Title of the Metadata (general) section. Defaults to `'Metadata'`. */
  metadataSectionTitle?: string;
  /** Title of the Setup section. Defaults to `'Setup'`. */
  setupSectionTitle?: string;
  /** Label of the cancel action. Defaults to `'Cancel'`. */
  cancelLabel?: string;
  /** Label of the save action in edit mode. Defaults to `'Save'`. */
  saveLabel?: string;
  /** Label of the save action in create mode. Defaults to `'Create'`. */
  createLabel?: string;
  /** Announced once the skeleton shown while `isLoading` is drawn. Defaults to `'Loading toolset'`. */
  loadingLabel?: string;
}

/**
 * Pre-translated labels for the whole editor. Each group is optional and
 * replaced as a whole; omitting one falls back to the library's English
 * defaults.
 */
export interface ToolsetEditorLabels {
  /** Refine-with-AI action, status, and error copy for the Description field. */
  refinement?: TextRefinementLabels;
  /** Header/action/section labels. */
  layout?: ToolsetEditorLayoutLabels;
  /** Labels threaded to the embedded general (metadata) form. */
  general?: GeneralFormLabels;
  /** Labels threaded to the embedded Setup section form. */
  settings?: SettingsFormLabels;
  /** Validation messages keyed by field. */
  validation?: ToolsetEditorValidationLabels;
  /** Tooltip over the Version field while `isVersionReadOnly` is set. Defaults to `MetadataForm`'s own. */
  versionReadOnlyTooltip?: string;
}

/** Color overrides for the composed Toolset editor, grouped like its labels. */
export interface ToolsetEditorColors {
  /** Colors of the Setup section form. */
  settings?: SettingsFormColors;
}

/** Typography class overrides for the composed Toolset editor, grouped like its labels. */
export interface ToolsetEditorTypography {
  /** Typography of the Setup section form. */
  settings?: SettingsFormTypography;
}

/** Props of the composed Toolset editor. */
export interface ToolsetEditorProps {
  /**
   * Initial form state, loaded by the host. The editor re-seeds its internal
   * state (form, errors, dirty fields, draft id) whenever this prop's
   * identity changes, so the host must memoize it per loaded entity.
   */
  initialForm: ToolsetFormData;
  /**
   * Whether the host is still loading the toolset. The Metadata and Setup
   * sections then show a skeleton while the title, Back and Cancel stay
   * usable and Save is disabled; pass a stable placeholder `initialForm`
   * meanwhile and the loaded one, a new identity, once it arrives.
   * Defaults to `false`.
   */
  isLoading?: boolean;
  /** Toolset id from the host route; empty in create mode. */
  toolsetId: string;
  /**
   * Persists the form — creating the toolset when `toolsetId` is empty,
   * updating it otherwise. The host owns the request mapping and its own
   * failure notification; resolves the persisted toolset id, or `null` when
   * the request failed. `reason` tells a Save apart from the draft persist
   * Log In runs first, so a host can open its own save step for the one and
   * not the other.
   */
  onPersist: (
    form: ToolsetFormData,
    toolsetId: string,
    reason: ToolsetPersistReason,
  ) => Promise<string | null>;
  /**
   * Runs the post-save automatic login for an API-key toolset configured
   * "With login". Rejections are surfaced by the editor as a login failure
   * without blocking navigation-independent state.
   */
  onPostSaveLogin: (
    toolsetId: string,
    auth: ToolsetAuthFormData,
  ) => Promise<void>;
  /**
   * Re-syncs the host's shared toolset list. Called after every successful
   * persist and whenever the logged-in status changes.
   */
  onToolsetsChanged: () => Promise<void> | void;
  /**
   * Called with the saved form once persistence succeeded, before the
   * post-save login attempt — the host raises its success toast here.
   */
  onSaveSuccess: (form: ToolsetFormData) => void;
  /** Called after the save and the post-save login both succeeded — the host navigates away. */
  onSaveComplete: () => void;
  /** Called for the Cancel button and the header back action. */
  onBack: () => void;
  /** Called with whether the form differs from the values it was seeded with or last persisted, on mount and whenever that changes; `false` right after a Log In draft persist. */
  onDirtyChange?: (isDirty: boolean) => void;
  /**
   * Builds the MCP endpoint URL shown in the Connect section for a toolset
   * id. Omit when the host has no external core URL configured — the
   * section stays hidden.
   */
  buildMcpUrl?: (toolsetId: string) => string;
  /**
   * Resolves the tool names offered by the "Allowed tools" picker from the
   * toolset's own MCP `tools/list`. When omitted, the free-text tag input
   * renders instead.
   */
  listToolNames?: (toolsetId: string) => Promise<string[]>;
  /** Backend calls for login/logout/auth-settings reads, injected by the host. */
  authActions: ToolsetAuthActions;
  /** Runs the host's OAuth login flow and reports how it settled. */
  onOAuthLogin: ToolsetOAuthLoginHandler;
  /**
   * Maps a persisted toolset id to the credentials level of its login and
   * logout. Called with the persisted id the action acts on. Defaults to
   * `ToolsetCredentialsLevel.User`.
   */
  resolveCredentialsLevel?: (toolsetId: string) => ToolsetCredentialsLevel;
  /** Shows a success notification with the given message. */
  onNotifySuccess: (message: string) => void;
  /** Shows an error notification with the given message and optional trace id. */
  onNotifyError: (message: string, requestId?: string) => void;
  /** Host wiring for the avatar picker: bucket, file manager, icon URL resolution, picked-file resolution and file limits. */
  avatarPicker: MetadataFormAvatarPicker;
  /** Locale options offered by the "Add locale" popup. */
  availableLocaleOptions: DeploymentCreationFormLocaleOption[];
  /** Labels a stored locale code that is not in `availableLocaleOptions`. Defaults to `code.toUpperCase()`. */
  formatLocaleLabel?: (code: string) => string;
  /** Optional Description rewrite callback; omission hides the Refine with AI action. */
  onRefineDescription?: TextRefinementCallback;
  /**
   * Optional Description generation callback. When set, an empty Description
   * shows the generate wording from `labels.refinement` and calls it with the
   * current Name and tags; the action is disabled while the Name is blank.
   */
  onGenerateDescription?: DescriptionGenerationCallback;
  /** "Generate icon" beside the Avatar control, forwarded unchanged to the editor's `MetadataForm`. */
  avatarGeneration?: MetadataFormAvatarGeneration;
  /** Pre-translated labels; each group falls back to English defaults. */
  labels?: ToolsetEditorLabels;
  /** Renders the Version field read-only, e.g. while editing, where the host changes versions another way. Defaults to `false`. */
  isVersionReadOnly?: boolean;
  /** Renders the Name field disabled, so a save cannot rename the toolset. Defaults to `false`. */
  isNameReadOnly?: boolean;
  /** Disables the Save button, for a host that knows the user may not save this toolset. Defaults to `false`. */
  isSaveDisabled?: boolean;
  /** Color overrides, applied as CSS custom properties. */
  colors?: ToolsetEditorColors;
  /** Typography class overrides. */
  typography?: ToolsetEditorTypography;
}
