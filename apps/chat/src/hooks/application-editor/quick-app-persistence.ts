import { type DeploymentCreationFormValues } from '@epam/ai-dial-builder-form';
import { isQuickAppSchema } from '@epam/ai-dial-chat-hooks';
import type {
  ApplicationCreateOptions,
  ApplicationEditorContext,
  EmptyApplicationSetup,
} from '../../models/application-editor';
import {
  getSchemaId,
  toLocaleFields,
} from '../../pages/ApplicationEditor/definitions/schemaDefinitionHelpers';
import { createApplication } from '../../server-api/applications';
import { toFolderPathField } from '../../utils/application-editor';

/**
 * Creates a schema application from its Metadata (the Quick App editor's
 * `create`), seeding an empty orchestrator for a Quick Apps schema, so
 * `quickAppDefinition` never imports `server-api`.
 */
export const createQuickApp = async (
  metadata: DeploymentCreationFormValues,
  _setup: EmptyApplicationSetup,
  ctx: ApplicationEditorContext,
  options?: ApplicationCreateOptions,
) => {
  const schemaId = getSchemaId(ctx);
  const applicationProperties = isQuickAppSchema({ id: schemaId })
    ? {
        orchestrator: {
          system_prompt: { type: 'custom', variables: {}, content: '' },
        },
        contexts: [],
        tool_sets: [],
      }
    : undefined;
  const result = await createApplication({
    name: metadata.name.trim(),
    type: schemaId,
    description: metadata.description.trim() || undefined,
    iconUrl: metadata.iconUrl.trim() || undefined,
    version: metadata.version.trim() || undefined,
    topics: metadata.topics.length > 0 ? metadata.topics : undefined,
    applicationProperties,
    ...toLocaleFields(metadata),
    ...toFolderPathField(options),
  });
  return { id: result.id };
};
