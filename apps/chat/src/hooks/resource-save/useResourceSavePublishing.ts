import type { ApplicationValuesDependenciesRequestDto } from '@epam/ai-dial-chat-api-client';
import { mapResourceDependencyDto } from '@epam/ai-dial-chat-hooks/catalog';
import type { PublishDependency } from '@epam/ai-dial-publish-panel';
import { useMemo } from 'react';
import { getPublishRules } from '../../server-api/publish-rules.api';
import {
  publishApiClient,
  publishCatalogEntity,
} from '../../server-api/publish.api';
import { usePublishDependencyIconResolver } from '../publish/usePublishDependencyIconResolver';

/* Module scope keeps the identity stable across renders. */
const publishClient = {
  publishCatalogEntity,
  checkPublishTarget: (
    ...args: Parameters<typeof publishApiClient.checkPublishTarget>
  ) => publishApiClient.checkPublishTarget(...args),
  getPublishRules,
};

/** What the Save panel needs from the backend to publish or copy into an Organization folder. */
export interface ResourceSavePublishing {
  /** The catalog publish client `useResourceSavePanel` calls. */
  publishClient: typeof publishClient;
  /** Lists the private dependencies of the given form values; `undefined` when there are none to list. */
  loadDependencies: (() => Promise<PublishDependency[]>) | undefined;
}

/**
 * Owns the Save panel's publish requests — the catalog publish client and the
 * dependency listing of an application's form values — so
 * `ResourceSavePanelContainer` never imports `server-api`.
 */
export const useResourceSavePublishing = (
  dependencyValues: ApplicationValuesDependenciesRequestDto | undefined,
): ResourceSavePublishing => {
  const resolveDependencyIcon = usePublishDependencyIconResolver();
  const loadDependencies = useMemo(
    () =>
      dependencyValues &&
      (async () =>
        (
          await publishApiClient.getApplicationValuesPublishDependencies(
            dependencyValues,
          )
        ).dependencies.map((dependency) =>
          mapResourceDependencyDto(dependency, resolveDependencyIcon),
        )),
    [dependencyValues, resolveDependencyIcon],
  );

  return { publishClient, loadDependencies };
};
