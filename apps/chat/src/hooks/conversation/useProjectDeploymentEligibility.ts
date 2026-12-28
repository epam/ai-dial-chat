import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import { useCallback, useMemo } from 'react';
import { useDeployments } from '../../context/DeploymentsContext';
import { isProjectConversationId } from '../../utils/conversation-id-match';
import { isProjectDeployment } from '../../utils/deployments';

interface UseProjectDeploymentEligibilityOptions {
  /** Canonical route or draft id, preferred over a stored body's relative id. */
  conversationId?: string;
  /** Explicit project scope for a composer that has no conversation yet. */
  isProjectConversation?: boolean;
  /** Fixed app-editor previews do not apply the project restriction. */
  fixedModelId?: string;
  /** A host's additional picker restriction. */
  deploymentFilter?: (deployment: DeploymentItemDto) => boolean;
}

/** Owns the deployment filter and selection eligibility shared by project generation and every picker. */
export const useProjectDeploymentEligibility = ({
  conversationId,
  isProjectConversation = isProjectConversationId(conversationId ?? ''),
  fixedModelId,
  deploymentFilter: suppliedFilter,
}: UseProjectDeploymentEligibilityOptions = {}) => {
  const { items: allItems, schemas, selectedItemId } = useDeployments();
  const projectFilter = useCallback(
    (deployment: DeploymentItemDto) => isProjectDeployment(deployment, schemas),
    [schemas],
  );
  const deploymentFilter = fixedModelId
    ? undefined
    : (suppliedFilter ?? (isProjectConversation ? projectFilter : undefined));
  const items = useMemo(
    () =>
      deploymentFilter
        ? allItems.filter((item) => deploymentFilter(item))
        : allItems,
    [allItems, deploymentFilter],
  );
  const selectedDeployment = useMemo(() => {
    const selected = findDeploymentByIdOrReference(
      allItems,
      fixedModelId ?? selectedItemId,
    );
    return selected && (!deploymentFilter || deploymentFilter(selected))
      ? selected
      : undefined;
  }, [allItems, fixedModelId, selectedItemId, deploymentFilter]);
  let activeDeploymentId = fixedModelId ?? selectedItemId;
  if (!fixedModelId && deploymentFilter)
    activeDeploymentId = selectedDeployment?.id ?? null;
  return {
    items,
    deploymentFilter,
    selectedDeployment,
    activeDeploymentId,
    isGenerationDisabled: !!deploymentFilter && !selectedDeployment,
  };
};
