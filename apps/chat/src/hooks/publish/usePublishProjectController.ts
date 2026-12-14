import {
  mapPublishHistoryEntryDto,
  mapResourceDependencyDto,
  type PublishTargetGuard,
  toPublishRuleDto,
  usePublishDependencies,
  usePublishHistory,
  usePublishTargetGuard,
} from '@epam/ai-dial-chat-hooks/catalog';
import type {
  PublicationRule,
  PublishDependency,
  PublishResourceSummary,
} from '@epam/ai-dial-publish-panel';
import { useCallback } from 'react';
import {
  CatalogPublishEntityType,
  getCatalogPublishDependencies,
  getCatalogPublishHistory,
  publishApiClient,
  publishCatalogEntity,
} from '../../server-api/publish.api';
import { fetchPublishFolderRules } from './publish-folder-rules';
import { usePublishDependencyIconResolver } from './usePublishDependencyIconResolver';

/** Inputs of `usePublishProjectController`. */
export interface PublishProjectControllerOptions {
  /** Whether the publish panel is open; history and dependencies load while it is. */
  isOpen: boolean;
  /** The project's DIAL Core id, the publish `entityId`. */
  projectId: string;
}

/** What the project publish panel needs from the backend. */
export interface PublishProjectController {
  /** The project's publication history. */
  history: ReturnType<typeof usePublishHistory>;
  /** The project's publish dependencies; empty until they load. */
  dependencies: PublishDependency[];
  /** Whether the first dependency read is still running while the panel is open. */
  isDependenciesLoading: boolean;
  /** Blocks a publish whose target name is already taken. */
  targetGuard: PublishTargetGuard<PublishResourceSummary>;
  /** Sends the catalog publish request for the project. */
  publishProject: (
    folderPath: string[],
    author: string | undefined,
    rules: PublicationRule[] | undefined,
  ) => Promise<void>;
  /** Reads the access rules already stored on a publish folder. */
  fetchExistingRules: typeof fetchPublishFolderRules;
}

/**
 * Owns the catalog publish requests of one project — history, dependencies,
 * the target check and the publish itself — so `PublishProjectPanelContainer`
 * never imports `server-api`. A project is published whole and unversioned.
 */
export const usePublishProjectController = ({
  isOpen,
  projectId,
}: PublishProjectControllerOptions): PublishProjectController => {
  const loadHistory = useCallback(
    async (id: string) =>
      (
        await getCatalogPublishHistory(CatalogPublishEntityType.Project, id)
      ).map(mapPublishHistoryEntryDto),
    [],
  );
  const history = usePublishHistory({
    isOpen,
    entityId: projectId,
    loadHistory,
  });

  const resolveDependencyIcon = usePublishDependencyIconResolver();
  const loadDependencies = useCallback(
    async (id: string) =>
      (
        await getCatalogPublishDependencies(
          CatalogPublishEntityType.Project,
          id,
        )
      ).dependencies.map((dependency) =>
        mapResourceDependencyDto(dependency, resolveDependencyIcon),
      ),
    [resolveDependencyIcon],
  );
  const { dependencies, isLoading: isDependenciesLoading } =
    usePublishDependencies({
      isOpen,
      entityId: projectId,
      loadDependencies,
    });

  const getPublishTargetEntity = useCallback(
    () => ({
      entityType: CatalogPublishEntityType.Project,
      entityId: projectId,
    }),
    [projectId],
  );
  const targetGuard = usePublishTargetGuard<PublishResourceSummary>({
    client: publishApiClient,
    getEntity: getPublishTargetEntity,
  });

  const publishProject = useCallback(
    async (
      folderPath: string[],
      author: string | undefined,
      rules: PublicationRule[] | undefined,
    ) => {
      const trimmedAuthor = author?.trim();
      await publishCatalogEntity(CatalogPublishEntityType.Project, projectId, {
        folderPath: folderPath.join('/'),
        ...(trimmedAuthor ? { author: trimmedAuthor } : {}),
        /* Omitted when undefined, so the folder keeps the rules DIAL Core already stores. */
        ...(rules ? { rules: rules.map(toPublishRuleDto) } : {}),
      });
    },
    [projectId],
  );

  return {
    history,
    dependencies,
    isDependenciesLoading,
    targetGuard,
    publishProject,
    fetchExistingRules: fetchPublishFolderRules,
  };
};
