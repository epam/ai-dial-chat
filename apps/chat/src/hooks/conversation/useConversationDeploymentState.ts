import type { DeploymentItemDto } from '@epam/ai-dial-chat-api-client';
import { findDeploymentByIdOrReference } from '@epam/ai-dial-chat-hooks/catalog';
import { useCallback, useMemo } from 'react';
import { useDeployments } from '../../context/DeploymentsContext';
import { useModelSelectorLabels } from '../../hooks/conversation/useModelSelectorLabels';
import { useLanguage } from '../../hooks/language/useLanguage';
import { isProjectDeployment } from '../../utils/deployments';
import { resolveLocalizedText } from '../../utils/locale';
import { useResolveCatalogIconUrl } from '../catalog/useResolveCatalogIconUrl';

interface UseConversationDeploymentStateParams {
  /* Pinned by the app editor's preview pane; otherwise the selected deployment applies. */
  fixedModel:
    { id: string; displayName?: string; iconUrl?: string } | undefined;
  /** Project chats keep models available but only offer Quick Apps as agents. */
  isProjectConversation?: boolean;
}

/**
 * The deployment a conversation runs on and everything derived from it for
 * the composer: the fixed or selected deployment (localized), whether it is
 * hidden, the deployment id for usage limits, the model-selector items and
 * labels, quick-app starters, and whether the deployment disables input.
 * Reads the deployments and language contexts itself.
 */
export const useConversationDeploymentState = ({
  fixedModel,
  isProjectConversation = false,
}: UseConversationDeploymentStateParams) => {
  const { language } = useLanguage();
  const {
    items: allItems,
    schemas,
    selectedItemId,
    setSelectedItemId,
    isLoading,
    error,
    toolsets,
  } = useDeployments();
  const projectDeploymentFilter = useCallback(
    (deployment: DeploymentItemDto) => isProjectDeployment(deployment, schemas),
    [schemas],
  );
  const deploymentFilter =
    isProjectConversation && !fixedModel ? projectDeploymentFilter : undefined;
  const items = useMemo(
    () => (deploymentFilter ? allItems.filter(deploymentFilter) : allItems),
    [allItems, deploymentFilter],
  );
  const activeDeploymentId = useMemo(() => {
    if (fixedModel) return fixedModel.id;
    if (deploymentFilter) {
      const deployment = findDeploymentByIdOrReference(
        allItems,
        selectedItemId,
      );
      return deployment && deploymentFilter(deployment) ? deployment.id : null;
    }
    return selectedItemId;
  }, [fixedModel, deploymentFilter, allItems, selectedItemId]);

  const selectedDeployment = useMemo(() => {
    const deployment = findDeploymentByIdOrReference(items, activeDeploymentId);
    return deployment
      ? {
          ...deployment,
          displayName: resolveLocalizedText(deployment.displayName, language),
          description: resolveLocalizedText(deployment.description, language),
        }
      : undefined;
  }, [items, activeDeploymentId, language]);
  /*
   * A model hidden through HIDDEN_ENTITY_TAGS can no longer be used, even in a
   * conversation that already ran on it (issue #9183). The picker stays
   * enabled: switching to a visible model is how the conversation continues.
   */
  const isSelectedModelHidden = !!selectedDeployment?.isHidden;

  /* Exactly one usage surface is composed: the dial when the flag is on,
   otherwise the banner above the input. */
  const usageDeploymentId =
    selectedDeployment?.id ?? activeDeploymentId ?? undefined;

  const resolveCatalogIconUrl = useResolveCatalogIconUrl();
  const deploymentItems = useMemo(
    () =>
      items.map(
        ({
          id,
          displayName,
          displayVersion,
          iconUrl,
          type,
          inputAttachmentTypes,
          features,
        }) => ({
          id,
          displayName: resolveLocalizedText(displayName, language),
          displayVersion,
          iconUrl: iconUrl ? resolveCatalogIconUrl(iconUrl) : undefined,
          type,
          inputAttachmentTypes,
          features,
        }),
      ),
    [items, language, resolveCatalogIconUrl],
  );

  const fixedDeploymentItems = useMemo(
    () =>
      fixedModel
        ? [
            {
              id: fixedModel.id,
              displayName: fixedModel.displayName,
              iconUrl: fixedModel.iconUrl,
            },
          ]
        : undefined,
    [fixedModel],
  );

  const modelSelectorLabels = useModelSelectorLabels({
    isLoading,
    error,
    itemCount: items.length,
  });

  return {
    items,
    deploymentFilter,
    setSelectedItemId,
    isLoading,
    toolsets,
    activeDeploymentId,
    selectedDeployment,
    isSelectedModelHidden,
    usageDeploymentId,
    deploymentItems,
    fixedDeploymentItems,
    modelSelectorLabels,
  };
};
