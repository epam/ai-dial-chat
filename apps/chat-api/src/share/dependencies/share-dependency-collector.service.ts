import { Injectable, Logger } from '@nestjs/common';
import { APPLICATION_RESOURCE_PREFIX } from '../../common/utils/dial-application-resource';
import type { DependencyResolverContext } from '../../publish/dependencies/dependency-resolver';
import { isResourceInBucket } from '../../publish/dependencies/publish-dependency.util';
import {
  ResourceDependencyType,
  type ResourceDependencyDto,
} from '../../publish/dto/resource-dependency.dto';
import { getResourceBucket } from '../../publish/publish-target.util';
import { createShareDependencyException } from '../dto/share-dependency-error.dto';
import { ApplicationReadStatus } from '../types/application-read-status.enum';
import { ShareDependencyErrorCode } from '../types/share-dependency-error-code.enum';
import {
  CONVERSATION_RESOURCE_PREFIX,
  hasDotPathSegment,
  toComparableResourceUrl,
} from '../utils/share-resource.util';
import {
  ApplicationShareDependenciesReader,
  type ApplicationShareDependencies,
} from './application-share-dependencies.reader';
import { ConversationShareDependenciesReader } from './conversation-share-dependencies.reader';
import { DependencyApplicationExistenceCheck } from './dependency-application-existence.check';
import {
  buildShareDependencyPlan,
  ShareItemKind,
  type ShareDependencyPlan,
  type ShareResourcePermissions,
} from './share-dependency-plan.util';

/** The sharer's credentials and session bucket. */
export interface ShareDependencyCollectorContext extends DependencyResolverContext {
  /** The sharer's own bucket, in which the hidden-model check resolves the conversation's model. */
  bucket: string;
}

/** What was collected for one share: the plan and the applications that reading it already confirmed to exist. */
interface CollectedShareDependencies {
  plan: ShareDependencyPlan;
  /** Dependency applications read successfully while the plan was built; the existence check does not read them again. */
  confirmedApplicationUrls: string[];
}

/** A dependency application of a conversation with the result of its read. */
interface DependencyApplicationRead extends ApplicationShareDependencies {
  applicationUrl: string;
}

/**
 * Decides what a share link grants besides its item: dispatches to the reader of the item's kind,
 * checks that dependency applications exist and turns what was read into one plan.
 */
@Injectable()
export class ShareDependencyCollector {
  private readonly logger = new Logger(ShareDependencyCollector.name);

  constructor(
    private readonly applicationReader: ApplicationShareDependenciesReader,
    private readonly conversationReader: ConversationShareDependenciesReader,
    private readonly existenceCheck: DependencyApplicationExistenceCheck,
  ) {}

  /**
   * @param context - the sharer's credentials and session bucket
   * @param itemUrl - DIAL Core resource url of the shared item
   * @param permissions - permissions the link grants on the item
   * @returns the plan, or `undefined` when the item's kind has no dependencies in the sharing model
   * @throws {UnprocessableEntityException} `code: shareDependencyNotFound` when a dependency application in the bucket that owns the item no longer exists
   * @throws {ForbiddenException} `code: conversationModelHidden` when the conversation's model is hidden
   * @throws {BadGatewayException} When the read of a conversation fails, so no incomplete set is ever shared
   */
  async collect(
    context: ShareDependencyCollectorContext,
    itemUrl: string,
    permissions: ShareResourcePermissions,
  ): Promise<ShareDependencyPlan | undefined> {
    const collected = await this.buildPlan(context, itemUrl, permissions);
    if (collected == null) return undefined;

    const { plan, confirmedApplicationUrls } = collected;
    const missingApplicationUrl =
      await this.existenceCheck.findMissingApplication(
        context.accessToken,
        plan.shared,
        confirmedApplicationUrls,
      );
    if (missingApplicationUrl != null) {
      throw createShareDependencyException(
        ShareDependencyErrorCode.NotFound,
        missingApplicationUrl,
      );
    }

    this.logger.debug(
      `Share dependencies for ${itemUrl}: shared=${plan.shared.length}, notShared=${plan.notShared.length}, isComplete=${plan.isComplete}`,
    );
    return plan;
  }

  /**
   * Reads the item's dependencies with the reader of its kind and turns them into a plan.
   * @param context - the sharer's credentials and session bucket
   * @param itemUrl - DIAL Core resource url of the shared item
   * @param permissions - permissions the link grants on the item
   * @returns the plan with the applications already confirmed to exist, or `undefined` when the item's kind has no dependencies in the sharing model
   * @throws {UnprocessableEntityException} `code: shareDependencyNotFound` when a dependency application of a conversation answered `404` to its read
   */
  private async buildPlan(
    context: ShareDependencyCollectorContext,
    itemUrl: string,
    permissions: ShareResourcePermissions,
  ): Promise<CollectedShareDependencies | undefined> {
    if (itemUrl.startsWith(APPLICATION_RESOURCE_PREFIX)) {
      const { dependencies, iconUrl, isComplete } =
        await this.applicationReader.read(
          { accessToken: context.accessToken, userSub: context.userSub },
          itemUrl,
        );
      return {
        plan: buildShareDependencyPlan({
          itemKind: ShareItemKind.Application,
          itemUrl,
          ownerBucket: getResourceBucket(itemUrl),
          permissions,
          dependencies,
          iconUrls: iconUrl == null ? [] : [iconUrl],
          isComplete,
        }),
        confirmedApplicationUrls: [],
      };
    }

    if (itemUrl.startsWith(CONVERSATION_RESOURCE_PREFIX)) {
      const { ownerBucket, attachmentFileUrls, dependencies } =
        await this.conversationReader.read(context, itemUrl);
      const agents = await this.readDependencyApplications(
        context,
        dependencies,
        ownerBucket,
      );
      const missingAgent = agents.find(
        ({ status }) => status === ApplicationReadStatus.NotFound,
      );
      if (missingAgent != null) {
        throw createShareDependencyException(
          ShareDependencyErrorCode.NotFound,
          missingAgent.applicationUrl,
        );
      }
      return {
        plan: buildShareDependencyPlan({
          itemKind: ShareItemKind.Conversation,
          itemUrl,
          ownerBucket,
          permissions,
          dependencies,
          attachmentFileUrls,
          nestedDependencies: agents.flatMap((agent) => agent.dependencies),
          iconUrls: agents.flatMap(({ iconUrl }) => iconUrl ?? []),
          isComplete: agents.every((agent) => agent.isComplete),
        }),
        confirmedApplicationUrls: agents
          .filter(({ status }) => status === ApplicationReadStatus.Read)
          .map(({ applicationUrl }) => applicationUrl),
      };
    }

    return undefined;
  }

  /**
   * Reads, one level and in parallel, what each dependency application of a conversation in the bucket that owns it (for a normal share, the sharer's own) refers to:
   * a conversation that runs on an agent is unusable for the recipient without the agent's own skills, toolsets and files.
   * The applications found this way are listed but not read further.
   * There is no concurrency cap by design: the number of reads is bounded by the distinct own applications of one conversation (its model and add-ons), which stays small.
   * @param context - the sharer's credentials
   * @param dependencies - the conversation's first-level dependencies
   * @param ownerBucket - bucket that owns the conversation
   */
  private readDependencyApplications(
    context: ShareDependencyCollectorContext,
    dependencies: ResourceDependencyDto[],
    ownerBucket: string,
  ): Promise<DependencyApplicationRead[]> {
    const applicationUrls = new Map<string, string>();
    for (const { id, type } of dependencies) {
      if (
        type === ResourceDependencyType.Application &&
        !hasDotPathSegment(id) &&
        isResourceInBucket(id, ownerBucket)
      ) {
        const key = toComparableResourceUrl(id);
        if (!applicationUrls.has(key)) applicationUrls.set(key, id);
      }
    }
    return Promise.all(
      [...applicationUrls.values()].map(async (applicationUrl) => ({
        applicationUrl,
        ...(await this.applicationReader.read(
          { accessToken: context.accessToken, userSub: context.userSub },
          applicationUrl,
        )),
      })),
    );
  }
}
