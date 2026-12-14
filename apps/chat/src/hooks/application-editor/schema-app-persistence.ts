import { type DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import type {
  ApplicationCreateOptions,
  ApplicationEditorContext,
  SchemaApplicationSetup,
} from '../../models/application-editor';
import {
  createApplication,
  updateApplication,
} from '../../server-api/applications';
import { getDeploymentDetails } from '../../server-api/deployments';
import {
  getSchemaId,
  toFolderPathField,
  toLocaleFields,
} from '../../utils/application-editor';

/*
 * The schema-form application editor's requests: `schemaAppDefinition`
 * passes them to the shared editor lifecycle as `loadSetup`, `create` and
 * `update`, so the definition never imports `server-api`.
 */

/** Reads a schema-form application's Setup values from its deployment details. */
export const loadSchemaAppSetup = async (
  appId: string,
): Promise<SchemaApplicationSetup> => {
  const dto = await getDeploymentDetails(appId);
  return {
    properties: dto.applicationDetails?.applicationProperties ?? {},
    requiredProperties: [],
  };
};

/** Creates a schema-form application from the Metadata and Setup values. */
export const createSchemaApp = (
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

/** Saves a schema-form application's Metadata and Setup values in place. */
export const updateSchemaApp = (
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
