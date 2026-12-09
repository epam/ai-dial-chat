import type {
  DeploymentCreationFormLabels,
  DeploymentCreationFormValidationOptions,
  DeploymentCreationFormValues,
} from '@epam/ai-dial-builder-form';
import type {
  ApplicationSchemaSummaryDto,
  ApplicationValuesDependenciesRequestDto,
  CatalogCreationType,
  DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import type { JsonSchema } from '@epam/ai-dial-ui-kit';
import type { ParseKeys, TFunction } from 'i18next';
import type { ComponentType, ReactNode, Ref } from 'react';
import type {
  ApplicationCreateStrategy,
  ApplicationEditorKind,
} from '../types/application-editor';
import type { NotifiableEntity } from '../types/entity-notification';

/** Setup-field error messages, keyed by setup field. */
export type ApplicationSetupErrors<TSetup> = Partial<
  Record<Extract<keyof TSetup, string>, string>
>;

/** Props every kind's Setup component receives from `ApplicationEditorPage`. */
export interface ApplicationSetupProps<TSetup> {
  /** Current setup values. */
  value: TSetup;
  /** Setup errors to show, already translated. */
  errors: ApplicationSetupErrors<TSetup>;
  /** Merges a patch into the setup values. */
  onChange: (patch: Partial<TSetup>) => void;
  /**
   * Merges a patch the Setup applies while initialising itself — schema
   * defaults, a synced required list — into both the values and the
   * unsaved-changes baseline, so it never counts as a user edit. Setups that
   * initialise nothing ignore it.
   */
  onInitialize?: (patch: Partial<TSetup>) => void;
  /**
   * Reports unsaved edits the Setup tracks outside `value` — the Quick App's
   * embedded editor. Setups whose state lives in `value` leave it unused.
   */
  onDirtyChange?: (isDirty: boolean) => void;
  /** Re-validates one setup field when it loses focus. */
  onFieldBlur: (field: Extract<keyof TSetup, string>) => void;
  /** Whether an existing application is being edited. */
  isEditMode: boolean;
  /** Id of the edited application; `undefined` until it exists. */
  appId?: string;
  /** Current Metadata values, read-only for the Setup component. */
  metadata: DeploymentCreationFormValues;
  /** Asks the page to discard the preview session, e.g. after a save that changed the configuration. */
  onPreviewReset: () => void;
  /** Runs the page's primary action, the same as the header's Create/Save button. */
  onSubmit: () => void;
  /** Whether the page is persisting right now. */
  isSubmitting: boolean;
  /** Reports whether the Setup can be saved right now; `false` disables the primary button, e.g. while the Setup still loads what validation needs. */
  onReadyChange: (isReady: boolean) => void;
  /** Reports whether the Setup shows a successfully loaded embedded editor, which the page renders edge to edge without section padding. */
  onEmbeddedEditorLoadedChange?: (isLoaded: boolean) => void;
  /** Handle a kind whose Setup saves itself exposes to the page. */
  ref?: Ref<ApplicationSetupHandle>;
}

/** Imperative handle a Setup component exposes when it persists its own configuration. */
export interface ApplicationSetupHandle {
  /** Persists the Setup together with the given Metadata; rejects when the save fails. */
  save: (metadata: DeploymentCreationFormValues) => Promise<void>;
  /** Saves the Setup for a preview; resolves once the preview can open. */
  startPreview?: (metadata: DeploymentCreationFormValues) => Promise<void>;
}

/** Props every kind's full-page Preview component receives from `ApplicationEditorPage`. */
export interface ApplicationPreviewProps {
  /** Id of the edited application. */
  appId: string;
  /** Current Metadata values, read-only for the Preview component. */
  metadata: DeploymentCreationFormValues;
  /** Whether the preview is the visible surface of the page. */
  isVisible: boolean;
  /** Leaves preview and returns to the editor. */
  onExit: () => void;
}

/** Page context a definition can read to resolve kind-specific values. */
export interface ApplicationEditorContext {
  searchParams: URLSearchParams;
  schemas: ApplicationSchemaSummaryDto[];
  t: TFunction;
}

/** What a kind's `create` resolves to; `MetadataFirst` kinds must return the new id. */
export type ApplicationCreateResult = { id?: string } | void;

/** Where a create writes, for a create that saves an edited application as a new version. */
export interface ApplicationCreateOptions {
  /** Personal folder to create the application in; omitted is the bucket root. */
  folderPath?: string[];
}

/** A key of the app's translation resources. */
export type ApplicationEditorI18nKey = ParseKeys<'translation'>;

/** Notifiable entities an application editor reports on. */
export type ApplicationNotifiableEntity =
  | NotifiableEntity.Agent
  | NotifiableEntity.CustomApp
  | NotifiableEntity.QuickApp
  | NotifiableEntity.SchemaApp
  | NotifiableEntity.Toolset;

/** What an application editor's success notification names. */
export interface ApplicationNotificationTarget {
  /** Entity whose copy is used. */
  entity: ApplicationNotifiableEntity;
  /** Schema display name the `SchemaApp` copy interpolates as `{{type}}`. */
  type?: string;
}

/** i18n keys of the confirmation popup a kind may show before persisting. */
export interface ApplicationEditorConfirmation {
  titleKey: ApplicationEditorI18nKey;
  descriptionKey: ApplicationEditorI18nKey;
  confirmKey: ApplicationEditorI18nKey;
}

/** i18n keys a kind supplies for its page-level messages. */
export interface ApplicationEditorMessageKeys {
  createTitle: ApplicationEditorI18nKey;
  editTitle: ApplicationEditorI18nKey;
  createFailed: ApplicationEditorI18nKey;
  saveFailed: ApplicationEditorI18nKey;
  loadFailed: ApplicationEditorI18nKey;
  /** Announced, with the saving overlay shown, while a save is in flight. */
  savingOverlay: ApplicationEditorI18nKey;
  /** Announced once the loading skeleton of an edited application is drawn; named for the overlay it replaced. */
  loadingOverlay: ApplicationEditorI18nKey;
  /** Header Preview button label; set only by kinds that support a preview. */
  preview?: ApplicationEditorI18nKey;
}

/** An application kind rendered through the shared Metadata | Setup page. */
export interface ApplicationEditorFormDefinition<TSetup> {
  kind: ApplicationEditorKind;
  /** The creation-policy type a new application of this kind is checked against. */
  creationType: CatalogCreationType;
  notifiableEntity: ApplicationNotifiableEntity;
  /** Resolves what the notifications name from the page context when it depends on it, e.g. on the schema; overrides `notifiableEntity`. */
  getNotificationTarget?: (
    ctx: ApplicationEditorContext,
  ) => ApplicationNotificationTarget;
  createStrategy: ApplicationCreateStrategy;
  /** Query param holding the edited application's id. */
  idQueryParam: string;
  messageKeys: ApplicationEditorMessageKeys;
  /** Resolves the title when it needs interpolation, e.g. the schema's display name; defaults to the plain title keys. */
  getTitle?: (ctx: ApplicationEditorContext, isEditMode: boolean) => string;
  /** Pattern checks applied to the Metadata section. */
  metadataValidation: DeploymentCreationFormValidationOptions;
  /** Per-field Metadata label overrides, e.g. kind-specific placeholders. */
  getMetadataLabelOverrides?: (
    t: TFunction,
  ) => Partial<DeploymentCreationFormLabels>;
  defaultMetadata: DeploymentCreationFormValues;
  defaultSetup: TSetup;
  /** Loads the setup of an edited application; absent when setup comes from the deployment list. */
  loadSetup?: (
    appId: string,
    deployment: DeploymentItemDto | undefined,
  ) => Promise<TSetup>;
  /** Returns the setup errors that block persisting. */
  validateSetup: (
    setup: TSetup,
    t: TFunction,
  ) => ApplicationSetupErrors<TSetup>;
  /** Whether the valid setup still needs the user's confirmation before persisting. */
  needsConfirmation?: (setup: TSetup) => boolean;
  confirmation?: ApplicationEditorConfirmation;
  Setup: ComponentType<ApplicationSetupProps<TSetup>>;
  /** Whether `Setup` renders an embedded editor that carries its own heading, so the Setup section heading is hidden; defaults to `false`. */
  isSetupEmbedded?: (
    ctx: ApplicationEditorContext,
    appId: string | undefined,
  ) => boolean;
  /** Full-page preview of an edited application; absent for kinds without a preview. */
  Preview?: ComponentType<ApplicationPreviewProps>;
  /** Whether `Preview` applies to the application being edited, e.g. only to some schemas of the kind; defaults to `true`. */
  isPreviewAvailable?: (ctx: ApplicationEditorContext) => boolean;
  /** Creates the application. Calls `apps/chat/src/server-api` wrappers only. */
  create: (
    metadata: DeploymentCreationFormValues,
    setup: TSetup,
    ctx: ApplicationEditorContext,
    options?: ApplicationCreateOptions,
  ) => Promise<ApplicationCreateResult>;
  /** Updates the application; absent when the Setup handle saves an edited application. */
  update?: (
    appId: string,
    metadata: DeploymentCreationFormValues,
    setup: TSetup,
  ) => Promise<unknown>;
  /** Opts the kind into the Save panel for edit-mode Save; absent keeps Save in place. */
  savePanel?: ApplicationSavePanelConfig<TSetup>;
  /** Metadata field state that depends on the mode, e.g. a version that is read-only while editing. */
  getMetadataFieldState?: (
    isEditMode: boolean,
  ) => ApplicationMetadataFieldState;
}

/** How an application kind presents itself in the Save panel. */
export interface ApplicationSavePanelConfig<TSetup = ApplicationSetupValues> {
  /** Returns the translated resource type the panel title names, e.g. the schema's display name. */
  getTypeLabel: (ctx: ApplicationEditorContext) => string;
  /** Returns the schema and form values whose private dependencies the panel lists for an Organization destination; absent for kinds whose form state lives outside the page (an embedded editor) or that have no schema. */
  getDependencyValues?: (
    setup: TSetup,
    ctx: ApplicationEditorContext,
  ) => ApplicationValuesDependenciesRequestDto | undefined;
  /** Whether the kind's form state lives inside an embedded editor, so the panel cannot list the dependencies of the current values and shows one sentence instead. Defaults to `false`. */
  isFormStateEmbedded?: boolean;
}

/** Metadata field state an application kind derives from the editor mode. */
export interface ApplicationMetadataFieldState {
  /** Renders the Version field read-only. */
  isVersionReadOnly?: boolean;
}

/** An application kind that renders its own page body (the toolset's auth flow). */
export interface ApplicationEditorPageDefinition {
  kind: ApplicationEditorKind;
  /** The creation-policy type a new entity of this kind is checked against. */
  creationType: CatalogCreationType;
  /** Query param holding the edited entity's id; its absence means create mode. */
  idQueryParam: string;
  renderPage: () => ReactNode;
}

/** Setup values of a kind whose configuration lives outside the page, e.g. in an embedded editor. */
export type EmptyApplicationSetup = Record<string, never>;

/** Setup values of a schema-based application configured through a form rendered from its JSON schema. */
export interface SchemaApplicationSetup {
  /** The application's `applicationProperties`; `undefined` until the form or the loaded application provides them. */
  properties?: Record<string, unknown>;
  /** Top-level property names the schema marks as required; filled in once the schema loads. */
  requiredProperties: string[];
  /** The schema an edited app's `loadSetup` requested alongside its details, for the Setup to render; never saved. */
  loadedSchema?: LoadedApplicationSchema;
}

/** The outcome of the schema request an edited schema app's `loadSetup` made. */
export interface LoadedApplicationSchema {
  /** The schema id that was requested. */
  schemaId: string;
  /** The schema; `undefined` when the request failed, which the Setup reports as its load error. */
  schema?: JsonSchema;
}

/** Setup values as the page handles them once a kind's own type is erased. */
export type ApplicationSetupValues = object;

/** Any registered application kind. */
export type ApplicationEditorDefinition =
  | ApplicationEditorFormDefinition<ApplicationSetupValues>
  | ApplicationEditorPageDefinition;
