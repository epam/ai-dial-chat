import { CatalogCreationType } from '@epam/ai-dial-chat-api-client';
import {
  isValidAbsoluteUrl,
  isValidFeaturesData,
} from '@epam/ai-dial-chat-hooks/utils';
import type { TFunction } from 'i18next';
import {
  DEFAULT_CUSTOM_APP_GENERAL_FORM,
  DEFAULT_CUSTOM_APP_SETTINGS_FORM,
  MIME_TYPE_REGEX,
} from '../../../constants/custom-apps';
import {
  ButtonsI18nKeys,
  CatalogI18nKeys,
  CustomAppI18nKeys,
  EditorI18nKeys,
} from '../../../constants/translation-keys';
import {
  createCustomApp,
  loadCustomAppSetup,
  updateCustomApp,
} from '../../../hooks/application-editor/custom-app-persistence';
import type { ApplicationSetupErrors } from '../../../models/application-editor';
import type { CustomAppFormData } from '../../../models/custom-apps';
import {
  ApplicationCreateStrategy,
  ApplicationEditorKind,
} from '../../../types/application-editor';
import { EditorQuery } from '../../../types/editor-query';
import { NotifiableEntity } from '../../../types/entity-notification';
import { defineApplicationEditor } from '../../../utils/application-editor';
import CustomAppSetup from '../setup/CustomAppSetup';
import { getVersionLockedInEditMode } from './schemaDefinitionHelpers';

const getMetadataLabelOverrides = (t: TFunction) => ({
  name: {
    label: t(EditorI18nKeys.NameLabel),
    placeholder: t(CustomAppI18nKeys.NamePlaceholder),
  },
  description: {
    label: t(EditorI18nKeys.DescriptionLabel),
    placeholder: t(CustomAppI18nKeys.DescriptionPlaceholder),
  },
});

const validateSetup = (
  setup: CustomAppFormData,
  t: TFunction,
): ApplicationSetupErrors<CustomAppFormData> => {
  const errors: ApplicationSetupErrors<CustomAppFormData> = {};
  const trimmedUrl = setup.completionUrl.trim();
  if (!trimmedUrl) {
    errors.completionUrl = t(CustomAppI18nKeys.CompletionUrlRequired);
  } else if (!isValidAbsoluteUrl(trimmedUrl)) {
    errors.completionUrl = t(CustomAppI18nKeys.CompletionUrlInvalid);
  }
  if (setup.inputAttachmentTypes.some((tag) => !MIME_TYPE_REGEX.test(tag))) {
    errors.inputAttachmentTypes = t(CustomAppI18nKeys.InvalidMimeType);
  }
  return errors;
};

/** Schema-less custom application: Metadata plus completion URL, features, and attachment limits. */
export const customAppDefinition = defineApplicationEditor<CustomAppFormData>({
  kind: ApplicationEditorKind.CustomApp,
  creationType: CatalogCreationType.CustomApp,
  notifiableEntity: NotifiableEntity.CustomApp,
  createStrategy: ApplicationCreateStrategy.AllAtOnce,
  idQueryParam: EditorQuery.Id,
  messageKeys: {
    createTitle: CustomAppI18nKeys.CreateTitle,
    editTitle: CustomAppI18nKeys.EditTitle,
    createFailed: CustomAppI18nKeys.ErrorCreateFailed,
    saveFailed: CustomAppI18nKeys.ErrorSaveFailed,
    loadFailed: CustomAppI18nKeys.ErrorLoadFailed,
    savingOverlay: CustomAppI18nKeys.SavingOverlayLabel,
    loadingOverlay: CustomAppI18nKeys.LoadingOverlayLabel,
  },
  metadataValidation: { validateVersionPattern: true },
  getMetadataLabelOverrides,
  defaultMetadata: DEFAULT_CUSTOM_APP_GENERAL_FORM,
  defaultSetup: DEFAULT_CUSTOM_APP_SETTINGS_FORM,
  loadSetup: loadCustomAppSetup,
  validateSetup,
  needsConfirmation: (setup) => !isValidFeaturesData(setup.featuresData),
  confirmation: {
    titleKey: CustomAppI18nKeys.SaveConfirmTitle,
    descriptionKey: CustomAppI18nKeys.SaveConfirmDescription,
    confirmKey: ButtonsI18nKeys.Save,
  },
  Setup: CustomAppSetup,
  create: createCustomApp,
  update: updateCustomApp,
  savePanel: { getTypeLabel: (ctx) => ctx.t(CatalogI18nKeys.CreateCustomApp) },
  getMetadataFieldState: getVersionLockedInEditMode,
});
