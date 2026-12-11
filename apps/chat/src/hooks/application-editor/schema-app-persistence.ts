import { type DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import type {
  ApplicationCreateOptions,
  ApplicationEditorContext,
  SchemaApplicationSetup,
} from '../../models/application-editor';
import {
  getSchemaId,
  toLocaleFields,
} from '../../pages/ApplicationEditor/definitions/schemaDefinitionHelpers';
import {
  createApplication,
  updateApplication,
} from '../../server-api/applications';
import { getDeploymentDetails } from '../../server-api/deployments';
import { toFolderPathField } from '../../utils/application-editor';
import { loadApplicationSchema } from './application-schema-request';

/*
 * The schema-form application editor's requests: `schemaAppDefinition`
 * passes them to the shared editor lifecycle as `loadSetup`, `create` and
 * `update`, so the definition never imports `server-api`.
 */

/* The Setup mounts only once this load and the page's skeleton are done, so
   the schema it renders is requested here, alongside the details, and handed
   to the Setup in the loaded setup instead of the Setup starting its own. */
export const loadSchemaAppSetup = async (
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
