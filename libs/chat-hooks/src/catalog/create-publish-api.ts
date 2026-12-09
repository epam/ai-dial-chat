import type {
  ApplicationValuesDependenciesRequestDto,
  CopyCatalogEntityToOrgUnitDto,
  PublishApi,
  PublishCatalogEntityDto,
  PublishHistoryEntryDto,
  PublishResultDto,
  PublishRuleDto,
  PublishTargetCheckDto,
  ResourceIdResponseDto,
  ResourceDependenciesResultDto,
  UnpublishAccessDto,
  UnpublishCatalogEntityDto,
  UnpublishResultDto,
  VersionStatusEntryDto,
} from '@epam/ai-dial-chat-api-client';
import type {
  PublicationRule,
  PublicationRuleFunction,
} from '@epam/ai-dial-publish-panel';
import type { CatalogPublishEntityType } from './publish';

/**
 * Converts a `PublicationRule` (publish-panel lib model) to the generated
 * client's `PublishRuleDto` shape. The two differ only in how the comparison
 * function is typed, so the value passes through unchanged.
 */
export const toPublishRuleDto = (rule: PublicationRule): PublishRuleDto => ({
  source: rule.source,
  targets: rule.targets,
  function: rule.function as unknown as PublishRuleDto['function'],
});

/** The DIAL publish API surface produced by {@link createPublishApiClient}. */
export interface PublishApiClient {
  /** Submits a publication request for one catalog entity into `folderPath`. */
  publishCatalogEntity: (
    entityType: CatalogPublishEntityType,
    entityId: string,
    body: PublishCatalogEntityDto,
  ) => Promise<PublishResultDto>;
  /**
   * Copies one own catalog entity into an org-unit folder of the public bucket
   * without a publication request; DIAL Core decides the right and its 403 and
   * 409 reject the promise. Resolves to the id of the copy.
   */
  copyCatalogEntityToOrgUnit: (
    entityType: CatalogPublishEntityType,
    entityId: string,
    body: CopyCatalogEntityToOrgUnitDto,
  ) => Promise<ResourceIdResponseDto>;
  /**
   * Removes one already-published folder of a catalog entity, or requests its
   * removal. A caller who may approve has the request approved in the same call
   * (`outcome: removed`); for anyone else the removal takes effect only after an
   * administrator approves it (`outcome: requested`), so callers must report a
   * pending request rather than a completed removal unless `outcome` says
   * `removed`.
   */
  unpublishCatalogEntity: (
    entityType: CatalogPublishEntityType,
    entityId: string,
    body: UnpublishCatalogEntityDto,
  ) => Promise<UnpublishResultDto>;
  /** Reads a destination folder's already-configured access rules. The BFF answers 403 while org units are enabled. */
  getPublishRules: (folderPath: string) => Promise<PublicationRule[]>;
  /** Reads the folders one catalog entity is already published to. */
  getCatalogPublishHistory: (
    entityType: CatalogPublishEntityType,
    entityId: string,
  ) => Promise<PublishHistoryEntryDto[]>;
  /**
   * Reads the direct dependencies of one catalog entity that are not in the
   * public bucket. Advisory: the backend answers an empty list when it cannot
   * resolve them.
   */
  getCatalogPublishDependencies: (
    entityType: CatalogPublishEntityType,
    entityId: string,
  ) => Promise<ResourceDependenciesResultDto>;
  /**
   * Reads the private dependencies of application property values that are not
   * saved yet, from the values alone; the backend reads no application. Advisory
   * like {@link PublishApiClient.getCatalogPublishDependencies}.
   */
  getApplicationValuesPublishDependencies: (
    body: ApplicationValuesDependenciesRequestDto,
  ) => Promise<ResourceDependenciesResultDto>;
  /** Reads whether the caller may request removal of one catalog entity. */
  getCatalogUnpublishAccess: (
    entityType: CatalogPublishEntityType,
    entityId: string,
  ) => Promise<UnpublishAccessDto>;
  /** Reads the publication status of every saved version of one application or toolset. */
  getCatalogVersionStatuses: (
    entityType: CatalogPublishEntityType,
    entityId: string,
  ) => Promise<VersionStatusEntryDto[]>;
  /**
   * Reads whether the published copy of one catalog entity would land on a path
   * that is already taken, for `folderPath` (plain, `/`-joined) and `version`.
   * Advisory: a copy hidden from the caller, or still pending approval, is not
   * found, and the publish request still answers `409` for it.
   */
  checkPublishTarget: (
    entityType: CatalogPublishEntityType,
    entityId: string,
    folderPath: string,
    version?: string,
  ) => Promise<PublishTargetCheckDto>;
}

/**
 * Wraps the generated `PublishApi` in the positional-argument surface the
 * catalog and conversation publish flows call, so each host app re-exports one
 * client instead of re-declaring the same four wrappers. Mirrors
 * {@link createFilesApiClient}.
 */
export const createPublishApiClient = (
  publishApi: PublishApi,
): PublishApiClient => ({
  getPublishRules: async (folderPath) => {
    const response = await publishApi.getPublishRules({ folderPath });
    return response.rules.map(({ function: ruleFunction, ...rule }) => ({
      ...rule,
      function: ruleFunction as unknown as PublicationRuleFunction,
    }));
  },
  publishCatalogEntity: (entityType, entityId, body) =>
    publishApi.publishCatalogEntity({
      entityType,
      entityId,
      publishCatalogEntityDto: body,
    }),
  copyCatalogEntityToOrgUnit: (entityType, entityId, body) =>
    publishApi.copyCatalogEntityToOrgUnit({
      entityType,
      entityId,
      copyCatalogEntityToOrgUnitDto: body,
    }),
  unpublishCatalogEntity: (entityType, entityId, body) =>
    publishApi.unpublishCatalogEntity({
      entityType,
      entityId,
      unpublishCatalogEntityDto: body,
    }),
  getCatalogPublishHistory: (entityType, entityId) =>
    publishApi.getCatalogPublishHistory({ entityType, entityId }),
  getCatalogPublishDependencies: (entityType, entityId) =>
    publishApi.getCatalogPublishDependencies({ entityType, entityId }),
  getApplicationValuesPublishDependencies: (body) =>
    publishApi.getApplicationValuesPublishDependencies({
      applicationValuesDependenciesRequestDto: body,
    }),
  getCatalogUnpublishAccess: (entityType, entityId) =>
    publishApi.getCatalogUnpublishAccess({ entityType, entityId }),
  getCatalogVersionStatuses: (entityType, entityId) =>
    publishApi.getCatalogVersionStatuses({ entityType, entityId }),
  checkPublishTarget: (entityType, entityId, folderPath, version) =>
    publishApi.getCatalogPublishTarget({
      entityType,
      entityId,
      folderPath,
      version,
    }),
});
