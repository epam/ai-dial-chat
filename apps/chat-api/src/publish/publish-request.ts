import type { SessionUser } from '../auth/session/session.types';
import type { CatalogEntityType } from './dto/catalog-entity-params.dto';
import type { PublishRuleDto } from './dto/publish-rule.dto';

/** One publish of a catalog entity into an Organization folder, as `PublishService.publish` receives it. */
export interface PublishRequest {
  /** Caller's bearer token. */
  accessToken: string;
  /** Caller's own bucket. */
  bucket: string;
  /** Caller's session subject; scopes cached schemas and lists when an application is published with its dependencies. */
  userSub: string;
  /** Catalog entity kind being published. */
  entityType: CatalogEntityType;
  /** The entity's plain, unencoded resource path. */
  entityId: string;
  /** Plain publish target folder. */
  folderPath: string;
  /** Optional display version, which names the published copy of an application or toolset. */
  version?: string;
  /** Display author, already resolved by the controller (`resolveDisplayAuthor`). */
  author: string;
  /**
   * When true, asks DIAL Core to copy the publisher's own credential for the
   * entity onto the published copy so members of the organization use it
   * without authorising individually. Carries the publisher's intent only —
   * it changes no authorization here or in Core.
   */
  publishCredentials?: boolean;
  /** Access rules for the target folder; omitted means "leave the folder's stored rules untouched". */
  rules?: PublishRuleDto[];
}

/** One request to remove a published catalog entity from a folder, as `PublishService.unpublish` receives it. */
export interface UnpublishRequest {
  /** The whole session user: `canUnpublish` needs its admin role, token and bucket. */
  user: SessionUser;
  /** Catalog entity kind being unpublished. */
  entityType: CatalogEntityType;
  /** The entity's plain, unencoded resource path. */
  entityId: string;
  /** Plain folder the entity is unpublished from. */
  folderPath: string;
  /** Optional version of the published copy to remove. */
  version?: string;
  /** Display author of the removal request. */
  author: string;
}

/**
 * The caller and the application whose dependencies are planned and staged,
 * shared by `ApplicationPublishPreparationService.prepare`, `plan` and `stage`.
 * Both `PublishService` and `OrgUnitCopyService` build one.
 */
export interface ApplicationPublicationScope {
  /** Caller's session subject; scopes cached schemas and lists. */
  userSub: string;
  /** Caller's bearer token. */
  accessToken: string;
  /** Caller's own bucket; only an application in it has dependencies planned. */
  bucket: string;
  /** The application's full resource path. */
  entityId: string;
  /** Plain target folder. */
  folderPath: string;
  /** Last segment of the application's own target, under which its dependencies are placed. */
  targetResourceName: string;
}
