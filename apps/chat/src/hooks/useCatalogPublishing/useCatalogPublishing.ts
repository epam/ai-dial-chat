import {
  UnpublishOutcome as CatalogUnpublishOutcome,
  type CatalogItem,
} from '@epam/ai-dial-catalog';
import {
  UnpublishOutcome,
  type ApplicationSchemaSummaryDto,
  type DeploymentItemDto,
  type DialToolsetDto,
} from '@epam/ai-dial-chat-api-client';
import {
  createPublishDependencyIconResolver,
  findDeploymentByIdOrReference,
  isPublicCatalogEntityId,
  mapPublishHistoryEntryDto,
  mapResourceDependencyDto,
  resolveUnpublishableFolders,
  toPublishEntityType,
  toPublishRuleDto,
  findSchemaDisplayName,
  usePublishTargetGuard,
  type PublishTargetEntity,
  type UnpublishableFoldersClient,
} from '@epam/ai-dial-chat-hooks';
import { CatalogEntityType } from '@epam/ai-dial-chat-shared';
import type {
  PublicationRule,
  PublishDependency,
  PublishHistoryEntry,
} from '@epam/ai-dial-publish-panel';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PublishI18nKeys,
  ResourceSavePanelI18nKeys,
} from '../../constants/translation-keys';
import { getPublishRules } from '../../server-api/publish-rules.api';
import {
  copyCatalogEntityToOrgUnit,
  getCatalogPublishDependencies,
  getCatalogPublishHistory,
  getCatalogUnpublishAccess,
  publishApiClient,
  publishCatalogEntity,
  unpublishCatalogEntity,
} from '../../server-api/publish.api';
import { EntityOperation } from '../../types/entity-notification';
import { resolveCatalogItemEntity } from '../../utils/entity-notification';
import { getPublishFolderLabel } from '../../utils/publish';
import { useResolveCatalogIconUrl } from '../catalog/useResolveCatalogIconUrl';
import type { PublishErrorOptions } from '../publish/usePublishErrorNotification';
import type { useOperationNotification } from '../useOperationNotification';

/* Built from the named wrappers, not `publishApiClient`, so tests that mock those wrappers keep covering this path. */
const unpublishableFoldersClient: UnpublishableFoldersClient = {
  getCatalogPublishHistory,
  getCatalogUnpublishAccess,
};

const NO_TOOLSETS: DialToolsetDto[] = [];

/** The entity a catalog item publishes, or `undefined` for a type that cannot be published. */
const getPublishTargetEntity = (
  item: CatalogItem,
): PublishTargetEntity | undefined => {
  const entityType = toPublishEntityType(item.type);
  return entityType ? { entityType, entityId: item.id } : undefined;
};

/**
 * The publish entity type of an item and the request fields both publish
 * calls share: the folder joined with `/` and the item's version when it has one.
 * @param item - the catalog item being published
 * @param folderPath - destination folder segments
 * @throws {Error} When the item's type cannot be published
 */
const getPublishRequestBase = (item: CatalogItem, folderPath: string[]) => {
  const entityType = toPublishEntityType(item.type);
  if (!entityType) {
    throw new Error(`Entity type "${item.type}" is not publishable`);
  }
  return {
    entityType,
    body: {
      folderPath: folderPath.join('/'),
      ...(item.version ? { version: item.version } : {}),
    },
  };
};

interface UseCatalogPublishingParams {
  deployments: DeploymentItemDto[];
  /** Toolsets the catalog has loaded; their icons are shown beside the private dependencies of a publication. */
  toolsets?: DialToolsetDto[];
  /** Application schemas, used to name a schema app by its schema in notifications. */
  schemas: ApplicationSchemaSummaryDto[];
  rememberPublishFolder: (folderPath: string[]) => void;
  notifyOperationSuccess: ReturnType<
    typeof useOperationNotification
  >['notifyOperationSuccess'];
  /** Shows a success notification with a ready message; used for a direct write into an org-unit folder and for a completed unpublish. */
  showSuccessNotification: (notification: {
    message: string;
    title?: string;
  }) => void;
  /** Reloads the toolset list; called after an unpublish removed a toolset. */
  refetchToolsets: () => Promise<void>;
  /** Reloads the skill list; called after an unpublish removed a skill. */
  refetchSkills: () => Promise<void>;
  /** Reloads the prompt list; called after an unpublish removed a prompt. */
  refetchPrompts: () => Promise<void>;
  /** Reloads the deployment list; called after an unpublish removed any other entity. */
  refetchDeployments: () => Promise<void>;
  showPublishError: (
    error: unknown,
    operation?: EntityOperation,
    options?: PublishErrorOptions,
  ) => void;
  /** Whether the signed-in user is an administrator. */
  isAdmin: boolean;
}

interface UseCatalogPublishingResult {
  getPublishHistory: (item: CatalogItem) => Promise<PublishHistoryEntry[]>;
  getPublishDependencies: (item: CatalogItem) => Promise<PublishDependency[]>;
  /** Files the publication request; `rules` are sent only when defined (the catalog passes them only while access rules are enabled). */
  handlePublish: (
    item: CatalogItem,
    folderPath: string[],
    author: string,
    publishCredentials: boolean,
    rules?: PublicationRule[],
  ) => Promise<void>;
  /** Reads a destination folder's existing access rules for the publish panel. */
  handleFetchExistingRules: (
    folderPath: string[],
  ) => Promise<PublicationRule[]>;
  /** Writes the item straight into the folder through the copy operation, rejecting a taken path as a `PublishTargetTakenError`. */
  handlePublishDirectly: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<void>;
  /** Files the removal; resolves with `Removed` when the BFF approved it in the same call, otherwise `Requested`. */
  handleUnpublish: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<CatalogUnpublishOutcome>;
  handlePublishSuccess: (
    item: CatalogItem,
    folderPath: string[],
    isDirectWrite?: boolean,
  ) => void;
  handlePublishError: (
    item: CatalogItem,
    folderPath: string[],
    error: unknown,
  ) => void;
  /** Asks the backend whether another resource already holds the item's published path in a folder. */
  checkTargetExists: (
    item: CatalogItem,
    folderPath: string[],
  ) => Promise<boolean>;
  /** Whether a publish rejection means the published path is taken. */
  isTargetTakenError: (error: unknown) => boolean;
  isPublishVisible: (item: CatalogItem) => boolean;
  isUnpublishVisible: (item: CatalogItem) => boolean;
}

/**
 * Owns the catalog's publish/unpublish flow: publish history lookup, and the
 * publish/unpublish mutations and their success/error notifications.
 */
export const useCatalogPublishing = ({
  deployments,
  toolsets = NO_TOOLSETS,
  schemas,
  rememberPublishFolder,
  notifyOperationSuccess,
  showSuccessNotification,
  refetchToolsets,
  refetchSkills,
  refetchPrompts,
  refetchDeployments,
  showPublishError,
  isAdmin,
}: UseCatalogPublishingParams): UseCatalogPublishingResult => {
  const { t } = useTranslation();

  /*
   * Publish and Unpublish act on two different items, and each is offered
   * only on the one it applies to ([#8691](https://github.com/epam/ai-dial-chat/issues/8691), where both landed on the wrong
   * side: the personal item offered nothing but Unpublish, and the public
   * copy offered nothing at all).
   *
   * Publish acts on the author's own source item, so it stays available there
   * for as long as the item is publishable — a second publish to another
   * folder, and a re-publish of the same folder after an edit, are both
   * ordinary operations, and a new version of an already-published deployment
   * has never been published at all.
   */
  const isPublishVisible = useCallback(
    (item: CatalogItem) =>
      Boolean(item.isMyApp) && toPublishEntityType(item.type) != null,
    [],
  );

  /*
   * Unpublish acts on the published copy under `public/`, never on the source
   * item it was published from — removing it is a request to delete that
   * copy, and the copy is the thing on screen. Offering it on the source
   * instead is what made it reachable for a personal item that was never
   * published, while leaving the public copy with no way to remove it.
   *
   * Who may ask — administrators and the copy's publisher ([#9180](https://github.com/epam/ai-dial-chat/issues/9180)) — is
   * not decided here but in `getPublishHistory` below, which resolves no
   * folder for anyone else so the panel hides the entry. Folder write access
   * was the earlier rule and said nothing about who published the copy:
   * every unrestricted folder passed it, offering Unpublish to everyone. The
   * backend refuses the request from anyone else regardless; this gate only
   * keeps an action the caller cannot complete off the menu.
   */
  const isUnpublishVisible = useCallback(
    (item: CatalogItem) =>
      isPublicCatalogEntityId(item.id) &&
      toPublishEntityType(item.type) != null,
    [],
  );

  /*
   * Load-bearing beyond the publish panel: this is the only source of the
   * folder list an unpublish request needs, and what makes the details
   * panel's Unpublish action visible at all. The [#7897](https://github.com/epam/ai-dial-chat/issues/7897) `503` this call
   * was stubbed out for was never Core being down: `PublishService` called
   * `.filter` on a `getPublications` response Core returns as an envelope,
   * and the resulting `TypeError` was reported as "DIAL Core is currently
   * unavailable". Fixed in `publication.util.ts`.
   */
  const getPublishHistory = useCallback(
    async (item: CatalogItem): Promise<PublishHistoryEntry[]> => {
      const entityType = toPublishEntityType(item.type);
      if (!entityType) return [];
      /*
       * A public copy's own id already states the one folder it is published
       * to, and asking Core is not merely wasteful but wrong: publications are
       * matched by the *source* url and listed from the caller's own bucket, so
       * a public id matches nothing (the author's publication records the
       * personal path; an administrator's bucket holds no record at all). That
       * empty history is what left the copy with no Unpublish. `publishedAt`
       * falls back to the copy's own timestamp — the details panel reads only
       * `folderPath` off these entries, and the publish panel, the one surface
       * that reads the rest, never opens for a public item.
       *
       * The entry exists only to give Unpublish its folder, so it is offered
       * only to someone who may unpublish the copy — decided by
       * `resolveUnpublishableFolders`, shared with the project view page. A
       * failed lookup rejects, which the panel treats as "hidden, retry next open".
       */
      if (isPublicCatalogEntityId(item.id)) {
        const folders = await resolveUnpublishableFolders(
          unpublishableFoldersClient,
          { entityType, entityId: item.id, isOwner: false },
          isAdmin,
        );
        return folders.map((folderPath) => ({
          version: item.version,
          publishedAt: item.updatedAt ?? Date.now(),
          folderPath,
        }));
      }
      const entries = await getCatalogPublishHistory(entityType, item.id);
      return entries.map(mapPublishHistoryEntryDto);
    },
    [isAdmin],
  );

  /*
   * The catalog item's own id is the entity id the publish routes take. A kind
   * the publish API does not know has nothing to resolve. A public copy is
   * never published again, so it has no dependencies to list either.
   */
  const resolveCatalogIconUrl = useResolveCatalogIconUrl();
  const resolveDependencyIcon = useMemo(
    () =>
      createPublishDependencyIconResolver({
        deployments,
        toolsets,
        resolveIconUrl: resolveCatalogIconUrl,
      }),
    [deployments, toolsets, resolveCatalogIconUrl],
  );
  const getPublishDependencies = useCallback(
    async (item: CatalogItem): Promise<PublishDependency[]> => {
      const entityType = toPublishEntityType(item.type);
      if (!entityType || isPublicCatalogEntityId(item.id)) return [];
      const { dependencies } = await getCatalogPublishDependencies(
        entityType,
        item.id,
      );
      return dependencies.map((dependency) =>
        mapResourceDependencyDto(dependency, resolveDependencyIcon),
      );
    },
    [resolveDependencyIcon],
  );

  const targetGuard = usePublishTargetGuard({
    client: publishApiClient,
    getEntity: getPublishTargetEntity,
  });

  const publishItem = useCallback(
    async (
      item: CatalogItem,
      folderPath: string[],
      author: string,
      publishCredentials: boolean,
      rules?: PublicationRule[],
    ) => {
      const { entityType, body } = getPublishRequestBase(item, folderPath);
      const trimmedAuthor = author.trim();
      await publishCatalogEntity(entityType, item.id, {
        ...body,
        /* Omitted rather than sent empty, so the backend's own session-derived
           fallback applies instead of an empty "Hosted by". */
        ...(trimmedAuthor ? { author: trimmedAuthor } : {}),
        /* Omitted rather than sent as `false`, so a publish without shared
           access sends exactly the request it sent before this field. */
        ...(publishCredentials ? { publishCredentials: true } : {}),
        /* Omitted when undefined, so the folder keeps the rules DIAL Core already stores. */
        ...(rules ? { rules: rules.map(toPublishRuleDto) } : {}),
      });
    },
    [],
  );

  const handleFetchExistingRules = useCallback(
    (folderPath: string[]) => getPublishRules(folderPath.join('/')),
    [],
  );

  /* A `409` for a taken path is rejected as a `PublishTargetTakenError`, which `isTargetTakenError` recognises. */
  const handlePublish = useMemo(
    () => targetGuard.wrapPublish(publishItem),
    [targetGuard, publishItem],
  );

  const publishItemDirectly = useCallback(
    async (item: CatalogItem, folderPath: string[]) => {
      const { entityType, body } = getPublishRequestBase(item, folderPath);
      await copyCatalogEntityToOrgUnit(entityType, item.id, body);
    },
    [],
  );

  /* A `409` for a taken path is rejected as a `PublishTargetTakenError`; any other `409`, such as an application already being published, keeps its own message. */
  const handlePublishDirectly = useMemo(
    () => targetGuard.wrapPublish(publishItemDirectly),
    [targetGuard, publishItemDirectly],
  );

  const refetchItemType = useCallback(
    (type: CatalogItem['type']): Promise<void> => {
      if (type === CatalogEntityType.Toolset) return refetchToolsets();
      if (type === CatalogEntityType.Skill) return refetchSkills();
      if (type === CatalogEntityType.Prompt) return refetchPrompts();
      return refetchDeployments();
    },
    [refetchToolsets, refetchSkills, refetchPrompts, refetchDeployments],
  );

  /*
   * Reports what the BFF says happened: `removed` only when it approved the
   * request in the same call. A response without `outcome` (an older chat-api)
   * is a request, so the published copy is never reported gone on a guess; the
   * list is refreshed only for a removal.
   */
  const handleUnpublish = useCallback(
    async (item: CatalogItem, folderPath: string[]) => {
      const { entityType, body } = getPublishRequestBase(item, folderPath);
      let outcome: UnpublishOutcome | undefined;
      try {
        ({ outcome } = await unpublishCatalogEntity(entityType, item.id, body));
      } catch (error) {
        /* Notified here, then rethrown so the panel's own rejection path runs
         * — matching `handlePublish`, which lets the error reach the lib. */
        showPublishError(error, EntityOperation.UnpublishRequested);
        throw error;
      }
      const folder = getPublishFolderLabel(folderPath, t);
      if (outcome === UnpublishOutcome.Removed) {
        showSuccessNotification({
          title: t(PublishI18nKeys.UnpublishedTitle),
          message: t(PublishI18nKeys.UnpublishedMessage, {
            name: item.name,
            folder,
          }),
        });
        try {
          await refetchItemType(item.type);
        } catch {
          /* The removal already succeeded; a failed refresh must not turn it into a retryable error. */
        }
        return CatalogUnpublishOutcome.Removed;
      }
      const deployment = findDeploymentByIdOrReference(deployments, item.id);
      notifyOperationSuccess(
        resolveCatalogItemEntity(item.type, deployment, schemas),
        EntityOperation.UnpublishRequested,
        {
          name: item.name,
          folder,
          type: findSchemaDisplayName(
            schemas,
            deployment?.applicationTypeSchemaId,
          ),
        },
      );
      return CatalogUnpublishOutcome.Requested;
    },
    [
      deployments,
      notifyOperationSuccess,
      refetchItemType,
      schemas,
      showPublishError,
      showSuccessNotification,
      t,
    ],
  );

  const handlePublishSuccess = useCallback(
    (item: CatalogItem, folderPath: string[], isDirectWrite = false) => {
      rememberPublishFolder(folderPath);
      /* A direct write files no request, so it is reported as a save into the folder. */
      if (isDirectWrite) {
        showSuccessNotification({
          message: t(ResourceSavePanelI18nKeys.SavedToFolder, {
            name: item.name,
            folder: getPublishFolderLabel(folderPath, t),
          }),
        });
        return;
      }
      const deployment = findDeploymentByIdOrReference(deployments, item.id);
      notifyOperationSuccess(
        resolveCatalogItemEntity(item.type, deployment, schemas),
        EntityOperation.PublishRequested,
        {
          name: item.name,
          folder: getPublishFolderLabel(folderPath, t),
          type: findSchemaDisplayName(
            schemas,
            deployment?.applicationTypeSchemaId,
          ),
        },
      );
    },
    [
      deployments,
      rememberPublishFolder,
      notifyOperationSuccess,
      showSuccessNotification,
      schemas,
      t,
    ],
  );

  const handlePublishError = useCallback(
    (item: CatalogItem, _folderPath: string[], error: unknown) =>
      showPublishError(error, undefined, {
        isVersioned: Boolean(item.version),
      }),
    [showPublishError],
  );

  return {
    getPublishHistory,
    getPublishDependencies,
    handlePublish,
    handleFetchExistingRules,
    handlePublishDirectly,
    handleUnpublish,
    handlePublishSuccess,
    handlePublishError,
    checkTargetExists: targetGuard.onCheckTargetExists,
    isTargetTakenError: targetGuard.isTargetTakenError,
    isPublishVisible,
    isUnpublishVisible,
  };
};
