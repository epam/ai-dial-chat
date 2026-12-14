import type { components } from '@epam/ai-dial-typescript-sdk';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Cache } from 'cache-manager';
import { mapDialHttpStatus } from '../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import { describeErrorForLog } from '../common/utils/log-safe';
import { withCachedDialRequest } from '../dial/cached-dial-request.helper';
import { DialClientService } from '../dial/dial-client.service';
import type { OrgUnitDto, OrgUnitsResponseDto } from './dto/org-unit.dto';
import {
  canApprovePublicationsAt,
  canWriteIntoOrgUnitAt,
  findOwningOrgUnit,
} from './org-unit-rights.util';

const CACHE_TTL_MS = 60 * 1000;
const NOT_FOUND = 404;
const CONTEXT = 'list org units';

const DISABLED: OrgUnitsResponseDto = {
  enabled: false,
  hasAdminAccess: false,
  units: [],
};

type CoreOrgUnitItem = components['schemas']['UserOrgUnitsUnit'];

@Injectable()
export class OrgUnitsService {
  private readonly logger = new Logger(OrgUnitsService.name);

  constructor(
    private readonly dialClient: DialClientService,
    @Inject(CACHE_MANAGER) private readonly cacheManager: Cache,
  ) {}

  /**
   * The org units DIAL Core shows the caller (all of them for a DIAL admin)
   * with the caller's permissions in each, flat in Core's order. Core answers
   * 404 while org units are off; that is a deployment state, not a failure,
   * so it becomes `enabled: false`.
   */
  async listOrgUnits(
    userSub: string,
    accessToken: string,
  ): Promise<OrgUnitsResponseDto> {
    return withCachedDialRequest({
      cacheManager: this.cacheManager,
      cacheKey: `org-units:list:${userSub}`,
      ttlMs: CACHE_TTL_MS,
      context: CONTEXT,
      logger: this.logger,
      fetch: async () => {
        const result = await this.dialClient.client.getUserRoleAssignments({
          headers: getBearerAuthHeaders(accessToken),
        });
        if (result.error) {
          if (result.response.status === NOT_FOUND) return DISABLED;
          return mapDialHttpStatus(
            result.response.status,
            CONTEXT,
            this.logger,
          );
        }
        /* A preview API: tolerate a body without an `items` array instead of failing the list. */
        const rawItems = result.data?.items;
        const items = Array.isArray(rawItems) ? rawItems : [];
        return {
          enabled: true,
          hasAdminAccess: result.data?.adminAccess === 'FULL',
          units: items.flatMap((item) => this.toDto(item)),
        };
      },
    });
  }

  /**
   * The namespaces the caller may not write in the org unit that owns
   * `folderPath`. Answers `undefined` (unknown, DIAL Core decides) when org
   * units are off, the caller's rights cannot be read, or no unit owns the
   * folder.
   * @param userSub - caller's session subject
   * @param accessToken - caller's bearer token
   * @param folderPath - plain target folder relative to the public bucket
   * @param namespaces - Core namespaces that need `write` (`applications`, `skills`, `files`, ...)
   * @returns the missing namespaces in the order given, `[]` when all are writable, `undefined` when unknown
   */
  async findMissingWriteNamespaces(
    userSub: string,
    accessToken: string,
    folderPath: string,
    namespaces: readonly string[],
  ): Promise<string[] | undefined> {
    const rights = await this.readRights(
      userSub,
      accessToken,
      'org-unit write',
    );
    if (rights == null || !rights.enabled) return undefined;
    if (findOwningOrgUnit(rights.units, folderPath) == null) return undefined;
    return [...new Set(namespaces)].filter(
      (namespace) => !canWriteIntoOrgUnitAt(rights, folderPath, namespace),
    );
  }

  /**
   * Whether the caller is a DIAL admin, from the same cached listing the unit
   * rights come from. Answers `undefined` (unknown, DIAL Core decides) when org
   * units are off or the caller's rights cannot be read.
   * @param userSub - caller's session subject
   * @param accessToken - caller's bearer token
   */
  async isDialAdmin(
    userSub: string,
    accessToken: string,
  ): Promise<boolean | undefined> {
    const rights = await this.readRights(userSub, accessToken, 'DIAL admin');
    return rights?.enabled ? rights.hasAdminAccess : undefined;
  }

  /**
   * Whether `folderPath` lies inside a listed org unit. Answers `false` when
   * org units are off or the caller's rights cannot be read, so a caller is
   * never treated as inside a unit on missing data.
   * @param userSub - caller's session subject
   * @param accessToken - caller's bearer token
   * @param folderPath - plain folder relative to the public bucket
   */
  async isInsideOrgUnit(
    userSub: string,
    accessToken: string,
    folderPath: string,
  ): Promise<boolean> {
    const rights = await this.readRights(
      userSub,
      accessToken,
      'org-unit scope',
    );
    if (rights == null || !rights.enabled) return false;
    return findOwningOrgUnit(rights.units, folderPath) != null;
  }

  /**
   * Whether the caller may approve publications into `folderPath`: a DIAL admin,
   * or the unit owning the folder grants `read` and `write` on `publications`.
   * Answers `false` when org units are off or the caller's rights cannot be read.
   * @param userSub - caller's session subject
   * @param accessToken - caller's bearer token
   * @param folderPath - plain folder relative to the public bucket
   */
  async canApprovePublications(
    userSub: string,
    accessToken: string,
    folderPath: string,
  ): Promise<boolean> {
    const rights = await this.readRights(
      userSub,
      accessToken,
      'publication approval',
    );
    if (rights == null || !rights.enabled) return false;
    return canApprovePublicationsAt(rights, folderPath);
  }

  /**
   * The cached listing, or `undefined` after one warning when it cannot be read,
   * so a check that only narrows what DIAL Core decides can be skipped.
   * @param userSub - caller's session subject
   * @param accessToken - caller's bearer token
   * @param checkName - what the skipped check is called in the warning
   */
  private async readRights(
    userSub: string,
    accessToken: string,
    checkName: string,
  ): Promise<OrgUnitsResponseDto | undefined> {
    try {
      return await this.listOrgUnits(userSub, accessToken);
    } catch (err) {
      this.logger.warn(
        `Skipping the ${checkName} check, rights could not be read: ${describeErrorForLog(err)}`,
      );
      return undefined;
    }
  }

  private toDto(item: CoreOrgUnitItem): OrgUnitDto[] {
    const { id, name, displayName, path, folder, permissions } = item;
    if (!id || !name || !path || !folder) {
      this.logger.warn(
        `Dropping a DIAL Core org unit without id, name, path or folder (id: ${id ?? 'none'})`,
      );
      return [];
    }
    return [
      {
        id,
        name,
        displayName: displayName || name,
        path,
        folder,
        permissions: permissions ?? {},
      },
    ];
  }
}
