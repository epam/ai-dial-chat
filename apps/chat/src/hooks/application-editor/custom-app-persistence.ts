import { type DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import type {
  CreateApplicationBodyDto,
  DeploymentItemDto,
} from '@epam/ai-dial-chat-api-client';
import {
  composeLocalePayload,
  parseFeaturesData,
} from '@epam/ai-dial-chat-hooks';
import type {
  ApplicationCreateOptions,
  ApplicationEditorContext,
} from '../../models/application-editor';
import type { CustomAppFormData } from '../../models/custom-apps';
import {
  createApplication,
  updateApplication,
} from '../../server-api/applications';
import { getDeploymentDetails } from '../../server-api/deployments';
import { toFolderPathField } from '../../utils/application-editor';
import { PRIMARY_LOCALE } from '../../utils/locale';

/*
 * The custom application editor's requests: `customAppDefinition` passes them
 * to the shared editor lifecycle as `loadSetup`, `create` and `update`, so
 * the definition never imports `server-api`.
 */

/** Reads an edited custom app's Setup values from its deployment details. */
export const loadCustomAppSetup = async (
  appId: string,
  deployment: DeploymentItemDto | undefined,
): Promise<CustomAppFormData> => {
  const dto = await getDeploymentDetails(appId);
  const customAppFeatures = dto.applicationDetails?.customAppFeatures;
  return {
    completionUrl: dto.applicationDetails?.endpoint ?? '',
    featuresData: customAppFeatures
      ? JSON.stringify(customAppFeatures, null, '\t')
      : '',
    inputAttachmentTypes:
      dto.applicationDetails?.inputAttachmentTypes ??
      deployment?.inputAttachmentTypes ??
      [],
    maxInputAttachments:
      dto.applicationDetails?.maxInputAttachments ??
      deployment?.maxInputAttachments ??
      '',
  };
};

const toLocaleFields = (metadata: DeploymentCreationFormValues) => {
  const locales = composeLocalePayload(metadata.otherLocales, PRIMARY_LOCALE);
  return { locales, primaryLocale: locales ? PRIMARY_LOCALE : undefined };
};

/** Creates a custom app from the Metadata and Setup values. */
export const createCustomApp = async (
  metadata: DeploymentCreationFormValues,
  setup: CustomAppFormData,
  _ctx: ApplicationEditorContext,
  options?: ApplicationCreateOptions,
) => {
  const appProperties: Record<string, unknown> = {
    endpoint: setup.completionUrl,
    inputAttachmentTypes:
      setup.inputAttachmentTypes.length > 0
        ? setup.inputAttachmentTypes
        : undefined,
    maxInputAttachments:
      setup.maxInputAttachments !== '' ? setup.maxInputAttachments : undefined,
  };
  const parsedFeatures = parseFeaturesData(setup.featuresData);
  if (parsedFeatures !== undefined) {
    appProperties.features = parsedFeatures;
  }
  const body: CreateApplicationBodyDto = {
    name: metadata.name,
    description: metadata.description || undefined,
    iconUrl: metadata.iconUrl || undefined,
    version: metadata.version || undefined,
    topics: metadata.topics,
    applicationProperties: appProperties,
    ...toLocaleFields(metadata),
    ...toFolderPathField(options),
  };
  return createApplication(body);
};

/** Saves a custom app's Metadata and Setup values in place. */
export const updateCustomApp = (
  appId: string,
  metadata: DeploymentCreationFormValues,
  setup: CustomAppFormData,
) =>
  updateApplication(appId, {
    name: metadata.name,
    description: metadata.description || undefined,
    iconUrl: metadata.iconUrl || undefined,
    version: metadata.version || undefined,
    topics: metadata.topics,
    endpoint: setup.completionUrl.trim() || undefined,
    features: parseFeaturesData(setup.featuresData),
    inputAttachmentTypes:
      setup.inputAttachmentTypes.length > 0
        ? setup.inputAttachmentTypes
        : undefined,
    maxInputAttachments:
      typeof setup.maxInputAttachments === 'number'
        ? setup.maxInputAttachments
        : undefined,
    ...toLocaleFields(metadata),
  });
