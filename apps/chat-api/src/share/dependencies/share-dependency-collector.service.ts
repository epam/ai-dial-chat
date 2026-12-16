import { Injectable, Logger } from '@nestjs/common';
import { APPLICATION_RESOURCE_PREFIX } from '../../common/utils/dial-application-resource';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import type { DependencyResolverContext } from '../../publish/dependencies/dependency-resolver';
import {
  isResourceInBucket,
  normalizeResourceUrl,
} from '../../publish/dependencies/publish-dependency.util';
import {
  ResourceDependencyType,
  type ResourceDependencyDto,
} from '../../publish/dto/resource-dependency.dto';
import { getResourceBucket } from '../../publish/publish-target.util';
import { createShareDependencyException } from '../dto/share-dependency-error.dto';
import { ShareDependencyErrorCode } from '../types/share-dependency-error-code.enum';
import {
  CONVERSATION_RESOURCE_PREFIX,
  hasDotPathSegment,
} from '../utils/share-resource.util';
import { ApplicationShareDependenciesReader } from './application-share-dependencies.reader';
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
    const plan = await this.buildPlan(context, itemUrl, permissions);
    if (plan == null) return undefined;

    const missingApplicationUrl =
      await this.existenceCheck.findMissingApplication(
        context.accessToken,
        plan.shared,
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
   * @returns the plan, or `undefined` when the item's kind has no dependencies in the sharing model
   */
  private async buildPlan(
    context: ShareDependencyCollectorContext,
    itemUrl: string,
    permissions: ShareResourcePermissions,
  ): Promise<ShareDependencyPlan | undefined> {
    if (itemUrl.startsWith(APPLICATION_RESOURCE_PREFIX)) {
      const { dependencies, iconUrl, isComplete } =
        await this.applicationReader.read(
          { accessToken: context.accessToken, userSub: context.userSub },
          itemUrl,
        );
      return buildShareDependencyPlan({
        itemKind: ShareItemKind.Application,
        itemUrl,
        ownerBucket: getResourceBucket(itemUrl),
        permissions,
        dependencies,
        iconUrls: iconUrl == null ? [] : [iconUrl],
        isComplete,
      });
    }

    if (itemUrl.startsWith(CONVERSATION_RESOURCE_PREFIX)) {
      const { ownerBucket, attachmentFileUrls, dependencies } =
        await this.conversationReader.read(context, itemUrl);
      const agents = await this.readDependencyApplications(
        context,
        dependencies,
        ownerBucket,
      );
      return buildShareDependencyPlan({
        itemKind: ShareItemKind.Conversation,
        itemUrl,
        ownerBucket,
        permissions,
        dependencies,
        attachmentFileUrls,
        nestedDependencies: agents.flatMap((agent) => agent.dependencies),
        iconUrls: agents.flatMap(({ iconUrl }) => iconUrl ?? []),
        isComplete: agents.every((agent) => agent.isComplete),
      });
    }

    return undefined;
  }

  /**
   * Reads, one level and in parallel, what each dependency application of a conversation in the bucket that owns it (for a normal share, the sharer's own) refers to:
   * a conversation that runs on an agent is unusable for the recipient without the agent's own skills, toolsets and files.
   * The applications found this way are listed but not read further.
   * @param context - the sharer's credentials
   * @param dependencies - the conversation's first-level dependencies
   * @param ownerBucket - bucket that owns the conversation
   */
  private readDependencyApplications(
    context: ShareDependencyCollectorContext,
    dependencies: ResourceDependencyDto[],
    ownerBucket: string,
  ) {
    const applicationUrls = new Map<string, string>();
    for (const { id, type } of dependencies) {
      if (
        type === ResourceDependencyType.Application &&
        !hasDotPathSegment(id) &&
        isResourceInBucket(id, ownerBucket)
      ) {
        const key = safeDecodeURIComponent(normalizeResourceUrl(id));
        if (!applicationUrls.has(key)) applicationUrls.set(key, id);
      }
    }
    return Promise.all(
      [...applicationUrls.values()].map((applicationUrl) =>
        this.applicationReader.read(
          { accessToken: context.accessToken, userSub: context.userSub },
          applicationUrl,
        ),
      ),
    );
  }
}
