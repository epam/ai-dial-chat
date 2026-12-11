import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import type { TFunction } from 'i18next';
import { AppsEditorI18nKeys } from '../../../constants/translation-keys';
import {
  createSchemaApp,
  loadSchemaAppSetup,
  updateSchemaApp,
} from '../../../hooks/application-editor/schema-app-persistence';
import type {
  ApplicationEditorContext,
  ApplicationSetupErrors,
  SchemaApplicationSetup,
} from '../../../models/application-editor';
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
} from '../../../utils/application-editor';
import SchemaAppSetup from '../setup/SchemaAppSetup';
import {
  SCHEMA_APP_DEFAULT_METADATA,
  getSchemaAppMetadataLabelOverrides,
  getSchemaAppTitle,
  getSchemaAppTypeName,
  getSchemaId,
  getVersionLockedInEditMode,
} from './schemaDefinitionHelpers';

const EMPTY_SETUP: SchemaApplicationSetup = { requiredProperties: [] };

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
    loadSetup: loadSchemaAppSetup,
    validateSetup,
    Setup: SchemaAppSetup,
    create: createSchemaApp,
    update: updateSchemaApp,
    savePanel: { getTypeLabel: getSchemaAppTypeName, getDependencyValues },
    getMetadataFieldState: getVersionLockedInEditMode,
  });
