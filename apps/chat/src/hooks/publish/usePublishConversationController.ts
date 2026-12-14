import {
  mapResourceDependencyDto,
  usePublishDependencies,
} from '@epam/ai-dial-chat-hooks/catalog';
import type {
  PublicationRule,
  PublishDependency,
} from '@epam/ai-dial-publish-panel';
import { useCallback } from 'react';
import {
  getConversationPublishDependencies,
  publishConversation as requestConversationPublish,
} from '../../server-api/conversation-publish.api';
import { fetchPublishFolderRules } from './publish-folder-rules';
import { usePublishDependencyIconResolver } from './usePublishDependencyIconResolver';

/** Inputs of `usePublishConversationController`. */
export interface PublishConversationControllerOptions {
  /** Whether the publish panel is open; dependencies load while it is. */
  isOpen: boolean;
  /** The conversation's DIAL Core path. */
  conversationPath: string;
}

/** What the conversation publish panel needs from the backend. */
export interface PublishConversationController {
  /** The conversation's publish dependencies; empty until they load. */
  dependencies: PublishDependency[];
  /** Whether the first dependency read is still running while the panel is open. */
  isDependenciesLoading: boolean;
  /** Sends the publish request for the conversation. */
  publishConversation: (
    folderPath: string[],
    author: string,
    rules: PublicationRule[] | undefined,
  ) => Promise<void>;
  /** Reads the access rules already stored on a publish folder. */
  fetchExistingRules: typeof fetchPublishFolderRules;
}

/**
 * Owns the publish requests of one conversation — dependencies and the
 * publish itself — so `PublishConversationPanelContainer` never imports
 * `server-api`.
 */
export const usePublishConversationController = ({
  isOpen,
  conversationPath,
}: PublishConversationControllerOptions): PublishConversationController => {
  const resolveDependencyIcon = usePublishDependencyIconResolver();
  const loadDependencies = useCallback(
    async (path: string) =>
      (await getConversationPublishDependencies(path)).dependencies.map(
        (dependency) =>
          mapResourceDependencyDto(dependency, resolveDependencyIcon),
      ),
    [resolveDependencyIcon],
  );
  const { dependencies, isLoading: isDependenciesLoading } =
    usePublishDependencies({
      isOpen,
      entityId: conversationPath,
      loadDependencies,
    });

  const publishConversation = useCallback(
    async (
      folderPath: string[],
      author: string,
      rules: PublicationRule[] | undefined,
    ) => {
      await requestConversationPublish(
        conversationPath,
        folderPath.join('/'),
        author,
        rules,
      );
    },
    [conversationPath],
  );

  return {
    dependencies,
    isDependenciesLoading,
    publishConversation,
    fetchExistingRules: fetchPublishFolderRules,
  };
};
