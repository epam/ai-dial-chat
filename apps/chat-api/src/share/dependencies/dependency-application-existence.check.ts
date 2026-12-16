import { Injectable, Logger } from '@nestjs/common';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { parseDialApplicationResource } from '../../common/utils/dial-application-resource';
import { describeErrorForLog } from '../../common/utils/log-safe';
import { DialClientService } from '../../dial/dial-client.service';
import {
  ResourceDependencyDto,
  ResourceDependencyType,
} from '../../publish/dto/resource-dependency.dto';
import {
  hasDotPathSegment,
  toComparableResourceUrl,
} from '../utils/share-resource.util';

/**
 * Checks, before DIAL Core is asked to share, that the dependency applications of an item still exist.
 * DIAL Core answers a missing application with `500`, which carries no contract to map.
 */
@Injectable()
export class DependencyApplicationExistenceCheck {
  private readonly logger = new Logger(
    DependencyApplicationExistenceCheck.name,
  );

  constructor(private readonly dialClient: DialClientService) {}

  /**
   * Reads each application among `dependencies` with the sharer's token, except the ones the caller already read successfully. Any failure other than `404` is logged and does not block.
   * @param accessToken - the sharer's bearer token
   * @param dependencies - dependencies in the bucket that owns the item that the link grants
   * @param confirmedApplicationUrls - applications the caller has just read and found, in any encoding; they are not read again
   * @returns the resource urls of the applications DIAL Core does not have, in the order of `dependencies`
   */
  async findMissingApplications(
    accessToken: string,
    dependencies: ResourceDependencyDto[],
    confirmedApplicationUrls: readonly string[] = [],
  ): Promise<string[]> {
    const confirmed = new Set(
      confirmedApplicationUrls.map(toComparableResourceUrl),
    );
    const applications = dependencies.filter(
      ({ type, id }) =>
        type === ResourceDependencyType.Application &&
        !confirmed.has(toComparableResourceUrl(id)),
    );
    const isMissingByUrl = await Promise.all(
      applications.map(({ id }) => this.isMissing(accessToken, id)),
    );
    return applications
      .filter((_, index) => isMissingByUrl[index])
      .map(({ id }) => id);
  }

  /**
   * Whether DIAL Core answers `404` for the application. An application url with a dot segment is never fetched.
   * @param accessToken - the sharer's bearer token
   * @param applicationUrl - `applications/{bucket}/{path}` of a dependency application
   */
  private async isMissing(
    accessToken: string,
    applicationUrl: string,
  ): Promise<boolean> {
    if (hasDotPathSegment(applicationUrl)) return false;
    try {
      const resource = parseDialApplicationResource(applicationUrl);
      if (resource == null) return false;
      const result = await this.dialClient.client.getCustomApplication(
        resource.bucket,
        resource.path,
        { headers: getBearerAuthHeaders(accessToken) },
      );
      if (result.error == null) return false;
      const status = result.response?.status;
      if (status === 404) return true;
      this.logger.warn(
        `Could not check that dependency application ${applicationUrl} exists: DIAL Core returned status ${status}; not blocking the share`,
      );
    } catch (err) {
      this.logger.warn(
        `Could not check that dependency application ${applicationUrl} exists: ${describeErrorForLog(err)}; not blocking the share`,
      );
    }
    return false;
  }
}
