import { type DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import {
  CatalogCreationType,
  type DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import type { TFunction } from 'i18next';
import { AppsEditorI18nKeys } from '../../../constants/translation-keys';
import type {
  ApplicationCreateOptions,
  ApplicationEditorContext,
  ApplicationSetupErrors,
  SchemaApplicationSetup,
} from '../../../models/application-editor';
import {
  createApplication,
  updateApplication,
} from '../../../server-api/applications';
import { getDeploymentDetails } from '../../../server-api/deployments';
import {
  ApplicationCreateStrategy,
  ApplicationEditorKind,
} from '../../../types/application-editor';
import { AppsEditorQuery } from '../../../types/apps-editor';
import { NotifiableEntity } from '../../../types/entity-notification';
import {
  defineApplicationEditor,
  getMissingRequiredProperties,
  resolveSchemaNotificationTarget,
  toFolderPathField,
} from '../../../utils/application-editor';
import { loadApplicationSchema } from '../setup/application-schema-request';
import SchemaAppSetup from '../setup/SchemaAppSetup';
import {
  SCHEMA_APP_DEFAULT_METADATA,
  getSchemaAppMetadataLabelOverrides,
  getSchemaAppTitle,
  getSchemaAppTypeName,
  getSchemaId,
  getVersionLockedInEditMode,
  toLocaleFields,
} from './schemaDefinitionHelpers';

const EMPTY_SETUP: SchemaApplicationSetup = { requiredProperties: [] };

/* The Setup mounts only once this load and the page's skeleton are done, so
   the schema it renders is requested here, alongside the details, and handed
   to the Setup in the loaded setup instead of the Setup starting its own. */
const loadSetup = async (
  appId: string,
  deployment: DeploymentItemDto | undefined,
): Promise<SchemaApplicationSetup> => {
  const [dto, loadedSchema] = await Promise.all([
    getDeploymentDetails(appId),
    loadApplicationSchema(deployment?.applicationTypeSchemaId),
  ]);
  return {
    properties: dto.applicationDetails?.applicationProperties ?? {},
    requiredProperties: [],
    ...(loadedSchema ? { loadedSchema } : {}),
  };
};

const validateSetup = (
  setup: SchemaApplicationSetup,
  t: TFunction,
): ApplicationSetupErrors<SchemaApplicationSetup> =>
  getMissingRequiredProperties(setup.properties, setup.requiredProperties)
    .length > 0
    ? { properties: t(AppsEditorI18nKeys.SchemaFormRequiredMissing) }
    : {};

/** Returns the schema and form values to list the private dependencies of, or `undefined` while the form holds no values (the endpoint answers 400 to an empty object) or the schema is unknown. */
const getDependencyValues = (
  setup: SchemaApplicationSetup,
  ctx: ApplicationEditorContext,
) => {
  const schemaId = getSchemaId(ctx);
  if (!schemaId || setup.properties == null) return undefined;
  if (Object.keys(setup.properties).length === 0) return undefined;
  return { schemaId, properties: setup.properties };
};

const create = (
  metadata: DeploymentCreationFormValues,
  setup: SchemaApplicationSetup,
  ctx: ApplicationEditorContext,
  options?: ApplicationCreateOptions,
) =>
  createApplication({
    name: metadata.name.trim(),
    type: getSchemaId(ctx),
    description: metadata.description.trim() || undefined,
    iconUrl: metadata.iconUrl.trim() || undefined,
    version: metadata.version.trim() || undefined,
    topics: metadata.topics.length > 0 ? metadata.topics : undefined,
    applicationProperties: setup.properties ?? {},
    ...toLocaleFields(metadata),
    ...toFolderPathField(options),
  });

const update = (
  appId: string,
  metadata: DeploymentCreationFormValues,
  setup: SchemaApplicationSetup,
) =>
  updateApplication(appId, {
    name: metadata.name.trim(),
    description: metadata.description.trim() || undefined,
    iconUrl: metadata.iconUrl.trim() || undefined,
    version: metadata.version.trim() || undefined,
    topics: metadata.topics,
    applicationProperties: setup.properties ?? {},
    ...toLocaleFields(metadata),
  });

/** Schema-based application without an embedded editor: Metadata plus a form rendered from the schema, created in one request. */
export const schemaAppDefinition =
  defineApplicationEditor<SchemaApplicationSetup>({
    kind: ApplicationEditorKind.SchemaApp,
    creationType: CatalogCreationType.SchemaApp,
    // Fallback only: `getNotificationTarget` always resolves the entity from the schema.
    notifiableEntity: NotifiableEntity.Agent,
    getNotificationTarget: resolveSchemaNotificationTarget,
    createStrategy: ApplicationCreateStrategy.AllAtOnce,
    idQueryParam: AppsEditorQuery.AppId,
    messageKeys: {
      createTitle: AppsEditorI18nKeys.CreateTitle,
      editTitle: AppsEditorI18nKeys.EditTitle,
      createFailed: AppsEditorI18nKeys.ErrorCreateFailed,
      saveFailed: AppsEditorI18nKeys.ErrorSaveFailed,
      loadFailed: AppsEditorI18nKeys.SchemaFormLoadFailed,
      savingOverlay: AppsEditorI18nKeys.SavingOverlayLabel,
      loadingOverlay: AppsEditorI18nKeys.SettingsStepLoadingLabel,
    },
    getTitle: getSchemaAppTitle,
    metadataValidation: {
      validateNamePattern: true,
      validateVersionPattern: true,
    },
    getMetadataLabelOverrides: getSchemaAppMetadataLabelOverrides,
    defaultMetadata: SCHEMA_APP_DEFAULT_METADATA,
    defaultSetup: EMPTY_SETUP,
    loadSetup,
    validateSetup,
    Setup: SchemaAppSetup,
    create,
    update,
    savePanel: { getTypeLabel: getSchemaAppTypeName, getDependencyValues },
    getMetadataFieldState: getVersionLockedInEditMode,
  });
