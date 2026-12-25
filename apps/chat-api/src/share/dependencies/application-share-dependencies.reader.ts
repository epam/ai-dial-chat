import { Injectable, Logger } from '@nestjs/common';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { parseDialApplicationResource } from '../../common/utils/dial-application-resource';
import {
  describeErrorForLog,
  redactStackForLog,
} from '../../common/utils/log-safe';
import { DialClientService } from '../../dial/dial-client.service';
import { CoreDependencyGraphResolver } from '../../publish/dependencies/core-dependency-graph.resolver';
import type { DependencyResolverContext } from '../../publish/dependencies/dependency-resolver';
import { toResourceDependency } from '../../publish/dependencies/publish-dependency.util';
import type { ResourceDependencyDto } from '../../publish/dto/resource-dependency.dto';
import { ApplicationReadStatus } from '../types/application-read-status.enum';
import {
  hasDotPathSegment,
  collectApplicationIconResourceUrl,
  collectApplicationPromptResourceUrls,
} from '../utils/share-resource.util';

/** What an application refers to, as read before its share link is created. */
export interface ApplicationShareDependencies {
  /** Prompts attached as `dial-prompt` skills, then the first-level resources DIAL Core's dependency listing names under `/application_properties/` (files and folders under either schema marker included). */
  dependencies: ResourceDependencyDto[];
  /** Uploaded icon as a DIAL file resource url, when the application has one. */
  iconUrl?: string;
  /** `false` when the application could not be read or DIAL Core's dependency listing failed. */
  isComplete: boolean;
  /** How the read of the application itself ended; a failed listing does not change it. */
  status: ApplicationReadStatus;
}

/**
 * Reads the first-level dependencies of an application for sharing: one read of the application,
 * for the prompts and icon its body carries, and one DIAL Core dependency listing for the
 * references in its `application_properties`.
 * This reader and `ConversationShareDependenciesReader` are the one place where the `.`/`..` path-segment rule is enforced for share urls, because untrusted stored references enter there; every later stage (the existence check, the plan builder, the collector) trusts it.
 */
@Injectable()
export class ApplicationShareDependenciesReader {
  private readonly logger = new Logger(ApplicationShareDependenciesReader.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly dependencyResolver: CoreDependencyGraphResolver,
  ) {}

  /**
   * Best-effort: a failed application read gives no dependencies and a failed listing gives
   * the prompts and the icon only, both with `isComplete: false`, so the application itself can still be shared.
   * The listing is asked for only when the application has `application_properties`: the references it
   * reads live nowhere else, so a plain custom application is complete without it.
   * `status` tells a `404` from any other failure, so a caller that needs to know whether the application exists does not read it again.
   * @param context - the caller's credentials
   * @param applicationUrl - `applications/{bucket}/{path}` of the shared application
   * @throws {BadRequestException} When the bucket segment of the application id is not a bucket name
   */
  async read(
    context: DependencyResolverContext,
    applicationUrl: string,
  ): Promise<ApplicationShareDependencies> {
    const resource = parseDialApplicationResource(applicationUrl);
    if (resource == null) {
      return {
        dependencies: [],
        isComplete: true,
        status: ApplicationReadStatus.Read,
      };
    }

    let result;
    try {
      result = await this.dialClient.client.getCustomApplication(
        resource.bucket,
        resource.path,
        { headers: getBearerAuthHeaders(context.accessToken) },
      );
    } catch (err) {
      this.logger.warn(
        `Failed to load application resources before sharing resourceUrl=${applicationUrl}; sharing without dependencies`,
        redactStackForLog(err),
      );
      return {
        dependencies: [],
        isComplete: false,
        status: ApplicationReadStatus.Failed,
      };
    }

    if (result.error != null || result.data == null) {
      this.logger.warn(
        `DIAL Core returned ${
          result.error != null
            ? `an error (status ${result.response?.status})`
            : 'an empty body'
        } for resourceUrl=${applicationUrl}; sharing without dependencies`,
      );
      return {
        dependencies: [],
        isComplete: false,
        status:
          result.response?.status === 404
            ? ApplicationReadStatus.NotFound
            : ApplicationReadStatus.Failed,
      };
    }

    const application = result.data;
    const promptDependencies = collectApplicationPromptResourceUrls(
      application,
    ).flatMap((url) => toResourceDependency(url) ?? []);
    const iconUrl = collectApplicationIconResourceUrl(application);

    const properties = application.application_properties;
    let listedDependencies: ResourceDependencyDto[] = [];
    let isComplete = true;
    if (properties != null) {
      try {
        listedDependencies = await this.dependencyResolver.resolve(
          context,
          applicationUrl,
        );
      } catch (err) {
        isComplete = false;
        this.logger.warn(
          `Failed to list the dependencies before sharing resourceUrl=${applicationUrl}; sharing its prompts and icon only: ${describeErrorForLog(err)}`,
        );
      }
    }

    return {
      dependencies: [...promptDependencies, ...listedDependencies].filter(
        ({ id }) => !hasDotPathSegment(id),
      ),
      ...(iconUrl != null && !hasDotPathSegment(iconUrl) && { iconUrl }),
      isComplete,
      status: ApplicationReadStatus.Read,
    };
  }
}
