import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import {
  CatalogEntityKind,
  resolveCatalogEntityKind,
  supportsChatInterface,
} from '@epam/ai-dial-chat-hooks/catalog';
import type { QuickAppSchemaLike } from '@epam/ai-dial-chat-hooks/utils';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';

/** Keeps models available while restricting project agents to Quick Apps. Unknown application schemas are excluded. */
export const isProjectDeployment = (
  deployment: Pick<DeploymentItemDto, 'type' | 'applicationTypeSchemaId'>,
  schemas: QuickAppSchemaLike[] = [],
): boolean => {
  if (deployment.type === 'model') return true;
  return (
    deployment.type === 'application' &&
    resolveCatalogEntityKind(CatalogEntityType.Agent, deployment, schemas) ===
      CatalogEntityKind.QuickApp
  );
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
