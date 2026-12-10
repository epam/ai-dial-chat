import { createPublishDependencyIconResolver } from '@epam/ai-dial-chat-hooks/catalog';
import { useMemo } from 'react';
import { useDeployments } from '../../context/DeploymentsContext';
import { useResolveCatalogIconUrl } from '../catalog/useResolveCatalogIconUrl';

/**
 * Returns the lookup that gives a publish dependency the icon of the
 * application or toolset it names, read from the deployments and toolsets the
 * catalog has already loaded. It makes no request: an entity the user cannot
 * see in the catalog simply has no icon and shows its initials.
 */
export const usePublishDependencyIconResolver = () => {
  const { items: deployments, toolsets } = useDeployments();
  const resolveCatalogIconUrl = useResolveCatalogIconUrl();

  return useMemo(
    () =>
      createPublishDependencyIconResolver({
        deployments,
        toolsets,
        resolveIconUrl: resolveCatalogIconUrl,
      }),
    [deployments, toolsets, resolveCatalogIconUrl],
  );
};
