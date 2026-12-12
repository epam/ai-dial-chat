import type {
  ApplicationsApi,
  CreatePromptDto,
  PromptsApi,
  ResourceFoldersResponseDto,
  SkillsApi,
  ToolsetBodyDto,
  ToolsetsApi,
  UpdatePromptDto,
} from '@epam/ai-dial-chat-api-client';
import type { PublishApiClient } from './create-publish-api';
import type { CatalogPublishEntityType } from './publish';
import {
  ResourceSaveError,
  type ResourceCreateSaveAdapter,
  type ResourceEditSaveAdapter,
  type ResourceOrgUnitWriter,
  type SavedResource,
} from './resource-save';

/** The org-unit copy operation the adapters' direct write calls. */
export type ResourceSavePublishClient = Pick<
  PublishApiClient,
  'copyCatalogEntityToOrgUnit'
>;

/** The application operations the application save adapters call. */
export type ResourceSaveApplicationsApi = Pick<
  ApplicationsApi,
  | 'moveApplication'
  | 'forkApplicationVersion'
  | 'commitApplicationVersion'
  | 'deleteApplication'
>;

/** The toolset operations {@link createToolsetSaveAdapter} calls. */
export type ResourceSaveToolsetsApi = Pick<
  ToolsetsApi,
  'updateToolset' | 'createToolset' | 'moveToolset'
>;

/** The prompt operations the prompt save adapters and {@link createPromptFolderLister} call. */
export type ResourceSavePromptsApi = Pick<
  PromptsApi,
  'listPrompts' | 'createPrompt' | 'updatePrompt' | 'movePrompt'
>;

/** Parameters for {@link createEmbeddedApplicationSaveAdapter}. */
export interface EmbeddedApplicationSaveAdapterParams {
  /** Configured applications client. */
  applicationsApi: ResourceSaveApplicationsApi;
  /** Full id of the edited application. */
  applicationId: string;
  /** Runs the embedded editor's own save of the edited application. */
  runEmbeddedSave: () => Promise<void>;
  /** Translated message for a fork whose commit failed, naming the new version. */
  getCommitFailedMessage: (version: string) => string;
  /** Client whose `copyCatalogEntityToOrgUnit` the direct write into an org unit calls; without it the adapter offers no direct write. */
  publishClient?: ResourceSavePublishClient;
}

/** Parameters for {@link createHostApplicationSaveAdapter}. */
export interface HostApplicationSaveAdapterParams {
  /** Configured applications client. */
  applicationsApi: Pick<ResourceSaveApplicationsApi, 'moveApplication'>;
  /** Full id of the edited application. */
  applicationId: string;
  /** Writes the edited values to the application in place. */
  update: () => Promise<unknown>;
  /** Creates the edited values as a new application with `version` in `folderPath`, never overwriting. */
  createVersion: (
    version: string,
    folderPath: string[],
  ) => Promise<{ id?: string } | void>;
  /** Translated message for a created version that came back without an id. */
  getMissingIdMessage: () => string;
  /** Client whose `copyCatalogEntityToOrgUnit` the direct write into an org unit calls; without it the adapter offers no direct write. */
  publishClient?: ResourceSavePublishClient;
}

/** Parameters for {@link createToolsetSaveAdapter}. */
export interface ToolsetSaveAdapterParams {
  /** Configured toolsets client. */
  toolsetsApi: ResourceSaveToolsetsApi;
  /** Full id of the edited toolset. */
  toolsetId: string;
  /** The edited values, already mapped to the write body. */
  body: ToolsetBodyDto;
  /** Client whose `copyCatalogEntityToOrgUnit` the direct write into an org unit calls; without it the adapter offers no direct write. */
  publishClient?: ResourceSavePublishClient;
}

/** Parameters for {@link createPromptSaveAdapter}. */
export interface PromptSaveAdapterParams {
  /** Configured prompts client. */
  promptsApi: Pick<ResourceSavePromptsApi, 'updatePrompt' | 'movePrompt'>;
  /** Full id of the edited prompt. */
  promptId: string;
  /** The edited values. */
  body: UpdatePromptDto;
  /** Client whose `copyCatalogEntityToOrgUnit` the direct write into an org unit calls; without it the adapter offers no direct write. */
  publishClient?: ResourceSavePublishClient;
}

/**
 * The direct write of a saved resource into an org-unit folder, for every
 * adapter of the resource type `entityType`. It never overwrites: a
 * same-named resource already in the folder answers 409. Without a client it
 * is empty, so the adapter keeps offering only the publish path.
 * @param publishClient - client with the generic org-unit copy, or `undefined` for none
 * @param entityType - publish API entity type of the resource
 */
export const createOrgUnitWriter = (
  publishClient: ResourceSavePublishClient | undefined,
  entityType: CatalogPublishEntityType,
): ResourceOrgUnitWriter =>
  publishClient
    ? {
        saveIntoOrgUnit: (id, folderPath) =>
          publishClient.copyCatalogEntityToOrgUnit(entityType, id, {
            folderPath: folderPath.join('/'),
          }),
      }
    : {};

const moveApplicationToFolder =
  (applicationsApi: Pick<ResourceSaveApplicationsApi, 'moveApplication'>) =>
  (id: string, folderPath: string[]): Promise<SavedResource> =>
    applicationsApi.moveApplication({
      applicationName: id,
      moveResourceDto: { folderPath: folderPath.join('/') },
    });

/**
 * Save operations for an application whose embedded editor is the single
 * writer (Quick Apps). A new version is a fork of the stored application,
 * the editor's save to the original, then a commit that swaps the two
 * bodies, so the edits land in the new version and the original keeps its
 * last saved content.
 */
export const createEmbeddedApplicationSaveAdapter = ({
  applicationsApi,
  applicationId,
  runEmbeddedSave,
  getCommitFailedMessage,
  publishClient,
}: EmbeddedApplicationSaveAdapterParams): ResourceEditSaveAdapter => ({
  publishEntityType: 'application',
  isVersioned: true,
  saveInPlace: async () => {
    await runEmbeddedSave();
    return { id: applicationId };
  },
  saveAsNewVersion: async (version, folderPath) => {
    const { id: snapshotId } = await applicationsApi.forkApplicationVersion({
      applicationName: applicationId,
      forkApplicationVersionDto: { version, folderPath: folderPath.join('/') },
    });
    try {
      await runEmbeddedSave();
    } catch (error) {
      // Nothing was committed, so the snapshot must not survive as a stray version.
      await applicationsApi
        .deleteApplication({ applicationName: snapshotId })
        .catch(() => undefined);
      throw error;
    }
    try {
      return await applicationsApi.commitApplicationVersion({
        applicationName: applicationId,
        commitApplicationVersionDto: { snapshotId },
      });
    } catch {
      throw new ResourceSaveError(getCommitFailedMessage(version));
    }
  },
  move: moveApplicationToFolder(applicationsApi),
  ...createOrgUnitWriter(publishClient, 'application'),
});

/**
 * Save operations for an application the host writes itself (schema-form
 * and custom apps). A new version is a create-only write of the edited
 * values, so the stored current version is never touched.
 */
export const createHostApplicationSaveAdapter = ({
  applicationsApi,
  applicationId,
  update,
  createVersion,
  getMissingIdMessage,
  publishClient,
}: HostApplicationSaveAdapterParams): ResourceEditSaveAdapter => ({
  publishEntityType: 'application',
  isVersioned: true,
  saveInPlace: async () => {
    await update();
    return { id: applicationId };
  },
  saveAsNewVersion: async (version, folderPath) => {
    const created = await createVersion(version, folderPath);
    if (!created?.id) throw new ResourceSaveError(getMissingIdMessage());
    return { id: created.id };
  },
  move: moveApplicationToFolder(applicationsApi),
  ...createOrgUnitWriter(publishClient, 'application'),
});

/** Save operations for a toolset; a new version is a create-only write into the chosen folder. */
export const createToolsetSaveAdapter = ({
  toolsetsApi,
  toolsetId,
  body,
  publishClient,
}: ToolsetSaveAdapterParams): ResourceEditSaveAdapter => ({
  publishEntityType: 'toolset',
  isVersioned: true,
  saveInPlace: () =>
    toolsetsApi.updateToolset({ toolsetName: toolsetId, toolsetBodyDto: body }),
  saveAsNewVersion: (version, folderPath) =>
    toolsetsApi.createToolset({
      createToolsetBodyDto: {
        ...body,
        version,
        createOnly: true,
        ...(folderPath.length > 0 ? { folderPath: folderPath.join('/') } : {}),
      },
    }),
  move: (id, folderPath) =>
    toolsetsApi.moveToolset({
      toolsetName: id,
      moveResourceDto: { folderPath: folderPath.join('/') },
    }),
  ...createOrgUnitWriter(publishClient, 'toolset'),
});

/** Save operations for a prompt: unversioned, so it is updated in place and then moved when its folder changes. */
export const createPromptSaveAdapter = ({
  promptsApi,
  promptId,
  body,
  publishClient,
}: PromptSaveAdapterParams): ResourceEditSaveAdapter => ({
  publishEntityType: 'prompt',
  isVersioned: false,
  // A rename changes the prompt's id, so the id the update returns is the one moved next.
  saveInPlace: () =>
    promptsApi.updatePrompt({ id: promptId, updatePromptDto: body }),
  move: (id, folderPath) =>
    promptsApi.movePrompt({
      id,
      movePromptDto: { targetFolderId: folderPath.join('/') },
    }),
  ...createOrgUnitWriter(publishClient, 'prompt'),
});

/** Parameters for {@link createToolsetCreateAdapter}. */
export interface ToolsetCreateAdapterParams {
  /** Configured toolsets client. */
  toolsetsApi: Pick<ResourceSaveToolsetsApi, 'createToolset'>;
  /** The new toolset's values, already mapped to the write body. */
  body: ToolsetBodyDto;
  /** Client whose `copyCatalogEntityToOrgUnit` the direct write into an org unit calls; without it the adapter offers no direct write. */
  publishClient?: ResourceSavePublishClient;
}

/** Parameters for {@link createPromptCreateAdapter}. */
export interface PromptCreateAdapterParams {
  /** Configured prompts client. */
  promptsApi: Pick<ResourceSavePromptsApi, 'createPrompt'>;
  /** The new prompt's values; its folder comes from the panel. */
  body: Omit<CreatePromptDto, 'folderId'>;
  /** Client whose `copyCatalogEntityToOrgUnit` the direct write into an org unit calls; without it the adapter offers no direct write. */
  publishClient?: ResourceSavePublishClient;
}

/** Creates a new toolset in the chosen Personal folder, never overwriting an existing one. */
export const createToolsetCreateAdapter = ({
  toolsetsApi,
  body,
  publishClient,
}: ToolsetCreateAdapterParams): ResourceCreateSaveAdapter => ({
  publishEntityType: 'toolset',
  isVersioned: false,
  createIn: (folderPath) =>
    toolsetsApi.createToolset({
      createToolsetBodyDto: {
        ...body,
        createOnly: true,
        ...(folderPath.length > 0 ? { folderPath: folderPath.join('/') } : {}),
      },
    }),
  ...createOrgUnitWriter(publishClient, 'toolset'),
});

/** Creates a new prompt in the chosen Personal folder. */
export const createPromptCreateAdapter = ({
  promptsApi,
  body,
  publishClient,
}: PromptCreateAdapterParams): ResourceCreateSaveAdapter => ({
  publishEntityType: 'prompt',
  isVersioned: false,
  createIn: (folderPath) =>
    promptsApi.createPrompt({
      createPromptDto: {
        ...body,
        ...(folderPath.length > 0 ? { folderId: folderPath.join('/') } : {}),
      },
    }),
  ...createOrgUnitWriter(publishClient, 'prompt'),
});

/** Returns a lister of the caller's prompt folders directly under `path` (plain text, `''` for the root). */
export const createPromptFolderLister =
  (promptsApi: Pick<ResourceSavePromptsApi, 'listPrompts'>) =>
  async (path: string): Promise<ResourceFoldersResponseDto> => {
    // The prompt listing returns every folder at once, each id being its plain path.
    const { folders } = await promptsApi.listPrompts();
    const prefix = path ? `${path}/` : '';
    return {
      folders: folders
        .filter(
          (folder) =>
            folder.id.startsWith(prefix) &&
            folder.id.length > prefix.length &&
            !folder.id.slice(prefix.length).includes('/'),
        )
        .map((folder) => ({ name: folder.name, path: folder.id })),
    };
  };

/** The skill operation {@link createSkillFolderLister} calls. */
export type ResourceSaveSkillsApi = Pick<SkillsApi, 'listSkills'>;

/** Returns a lister of the grouping folders directly under `path` (plain text, `''` for the root) of the caller's skills in `bucket`. */
export const createSkillFolderLister =
  (skillsApi: ResourceSaveSkillsApi, bucket: string) =>
  async (path: string): Promise<ResourceFoldersResponseDto> => {
    const folders: ResourceFoldersResponseDto['folders'] = [];
    const visitedTokens = new Set<string>();
    let token: string | undefined;
    do {
      const page = await skillsApi.listSkills({
        bucket,
        path: path || undefined,
        token,
      });
      for (const item of page.items) {
        // Skills list as `item` nodes; only the grouping folders above them are `folder`.
        if (item.nodeType !== 'folder') continue;
        const folderPath = item.path.replace(/\/$/, '');
        folders.push({ name: item.name, path: folderPath });
      }
      token = page.nextToken;
      if (token != null) {
        if (visitedTokens.has(token)) break;
        visitedTokens.add(token);
      }
    } while (token != null);
    return { folders };
  };

/** Returns a lister that lists `path` through every given lister at once and merges their folders, each path once, sorted by name. */
export const createMergedFolderLister =
  (
    listers: ReadonlyArray<
      (path: string) => Promise<ResourceFoldersResponseDto>
    >,
  ) =>
  async (path: string): Promise<ResourceFoldersResponseDto> => {
    // `Promise.all` rejects on the first failure, so a level is never cached half-listed.
    const responses = await Promise.all(listers.map((list) => list(path)));
    const byPath = new Map<
      string,
      ResourceFoldersResponseDto['folders'][number]
    >();
    for (const { folders } of responses) {
      for (const folder of folders) {
        if (!byPath.has(folder.path)) byPath.set(folder.path, folder);
      }
    }
    return {
      folders: [...byPath.values()].sort((first, second) =>
        first.name.localeCompare(second.name, undefined, {
          numeric: true,
          sensitivity: 'base',
        }),
      ),
    };
  };
