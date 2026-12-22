import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { supportsChatInterface } from '@epam/ai-dial-chat-hooks/catalog';
import {
  isQuickAppSchema,
  type QuickAppSchemaLike,
} from '@epam/ai-dial-chat-hooks/utils';

/** Keeps models available while restricting project agents to Quick Apps. Unknown application schemas are excluded. */
export const isProjectDeployment = (
  deployment: Pick<DeploymentItemDto, 'type' | 'applicationTypeSchemaId'>,
  schemas: QuickAppSchemaLike[] = [],
): boolean => {
  if (deployment.type === 'model') return true;
  if (deployment.type !== 'application' || !deployment.applicationTypeSchemaId)
    return false;
  const schema = schemas.find(
    ({ id }) => id === deployment.applicationTypeSchemaId,
  ) ?? { id: deployment.applicationTypeSchemaId };
  return isQuickAppSchema(schema);
};

/**
 * Whether a deployment may be preselected for a new chat from a link: not hidden
 * by the operator, and chat-capable by the same rule as the catalog's
 * `supportsChat`, which hides "Use in chat" for the rest.
 * @param deployment - deployment to check
 */
export const isDeepLinkableDeployment = (
  deployment: Pick<DeploymentItemDto, 'isHidden' | 'interfaces'>,
): boolean => !deployment.isHidden && supportsChatInterface(deployment);
