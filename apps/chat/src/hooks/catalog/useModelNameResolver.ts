import { normalizeDeploymentId } from '@epam/ai-dial-chat-hooks/catalog';
import { useMemo } from 'react';
import { useDeployments } from '../../context/DeploymentsContext';
import { resolveLocalizedText } from '../../utils/locale';
import { useLanguage } from '../language/useLanguage';

/**
 * Returns a lookup from a deployment id to its localized display name (the id when the deployment has
 * none), or `undefined` for a deployment the catalog does not list. Ids are compared normalized.
 */
export const useModelNameResolver = (): ((
  deploymentId: string,
) => string | undefined) => {
  const { items: deploymentItems } = useDeployments();
  const { language: activeLocale } = useLanguage();

  return useMemo(() => {
    const names = new Map(
      deploymentItems.map((item) => [
        normalizeDeploymentId(item.id),
        resolveLocalizedText(item.displayName, activeLocale) || item.id,
      ]),
    );
    return (deploymentId: string) =>
      names.get(normalizeDeploymentId(deploymentId));
  }, [deploymentItems, activeLocale]);
};
