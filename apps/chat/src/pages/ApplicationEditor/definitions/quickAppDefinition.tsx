import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import { isQuickAppSchema } from '@epam/ai-dial-chat-hooks/utils';
import {
  AppsEditorI18nKeys,
  BasicI18nKeys,
} from '../../../constants/translation-keys';
import { createQuickApp } from '../../../hooks/application-editor/quick-app-persistence';
import type {
  ApplicationEditorContext,
  EmptyApplicationSetup,
} from '../../../models/application-editor';
import {
  ApplicationCreateStrategy,
  ApplicationEditorKind,
} from '../../../types/application-editor';
import { AppsEditorQuery } from '../../../types/apps-editor';
import { NotifiableEntity } from '../../../types/entity-notification';
import {
  defineApplicationEditor,
  resolveSchemaNotificationTarget,
  getSchemaId,
} from '../../../utils/application-editor';
import QuickAppPreview from '../setup/QuickAppPreview';
import QuickAppSetup from '../setup/QuickAppSetup';
import {
  SCHEMA_APP_DEFAULT_METADATA,
  getSchemaAppMetadataLabelOverrides,
  getSchemaAppTitle,
  getSchemaAppTypeName,
  getVersionLockedInEditMode,
} from './schemaDefinitionHelpers';

const EMPTY_SETUP: EmptyApplicationSetup = {};

/* Any schema with an embedded editor opens here; only the Quick Apps one can be previewed. */
const isPreviewAvailable = (ctx: ApplicationEditorContext) => {
  const schemaId = getSchemaId(ctx);
  return isQuickAppSchema(
    ctx.schemas.find((schema) => schema.id === schemaId) ?? { id: schemaId },
  );
};

/* Mirrors `QuickAppSetup`: the iframe renders only for a saved app whose schema has an editor. */
const isSetupEmbedded = (
  ctx: ApplicationEditorContext,
  appId: string | undefined,
) => {
  const schemaId = getSchemaId(ctx);
  return Boolean(
    appId && ctx.schemas.find((schema) => schema.id === schemaId)?.editorUrl,
  );
};

/** Schema-based application: Metadata first, then the schema's embedded editor as its Setup. */
export const quickAppDefinition =
  defineApplicationEditor<EmptyApplicationSetup>({
    kind: ApplicationEditorKind.QuickApp,
    creationType: CatalogCreationType.SchemaApp,
    notifiableEntity: NotifiableEntity.QuickApp,
    getNotificationTarget: resolveSchemaNotificationTarget,
    createStrategy: ApplicationCreateStrategy.MetadataFirst,
    idQueryParam: AppsEditorQuery.AppId,
    messageKeys: {
      createTitle: AppsEditorI18nKeys.CreateTitle,
      editTitle: AppsEditorI18nKeys.EditTitle,
      createFailed: AppsEditorI18nKeys.ErrorCreateFailed,
      saveFailed: AppsEditorI18nKeys.ErrorSaveFailed,
      loadFailed: AppsEditorI18nKeys.ErrorSaveFailed,
      savingOverlay: AppsEditorI18nKeys.SavingOverlayLabel,
      loadingOverlay: AppsEditorI18nKeys.SettingsStepLoadingLabel,
      preview: BasicI18nKeys.Preview,
    },
    getTitle: getSchemaAppTitle,
    metadataValidation: {
      validateNamePattern: true,
      validateVersionPattern: true,
    },
    getMetadataLabelOverrides: getSchemaAppMetadataLabelOverrides,
    defaultMetadata: SCHEMA_APP_DEFAULT_METADATA,
    defaultSetup: EMPTY_SETUP,
    validateSetup: () => ({}),
    Setup: QuickAppSetup,
    isSetupEmbedded,
    Preview: QuickAppPreview,
    isPreviewAvailable,
    create: createQuickApp,
    savePanel: {
      getTypeLabel: getSchemaAppTypeName,
      isFormStateEmbedded: true,
    },
    getMetadataFieldState: getVersionLockedInEditMode,
  });
