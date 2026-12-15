import { Injectable, Logger } from '@nestjs/common';
import { APPLICATION_RESOURCE_PREFIX } from '../../common/utils/dial-application-resource';
import type { DependencyResolverContext } from '../../publish/dependencies/dependency-resolver';
import { getResourceBucket } from '../../publish/publish-target.util';
import { createShareDependencyException } from '../dto/share-dependency-error.dto';
import { ShareDependencyErrorCode } from '../types/share-dependency-error-code.enum';
import { CONVERSATION_RESOURCE_PREFIX } from '../utils/share-resource.util';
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
  /** The sharer's own bucket. */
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
   * @throws {UnprocessableEntityException} `code: shareDependencyNotFound` when a dependency application in the sharer's bucket no longer exists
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
        iconUrl,
        isComplete,
      });
    }

    if (itemUrl.startsWith(CONVERSATION_RESOURCE_PREFIX)) {
      const { ownerBucket, attachmentFileUrls, dependencies } =
        await this.conversationReader.read(context, itemUrl);
      return buildShareDependencyPlan({
        itemKind: ShareItemKind.Conversation,
        itemUrl,
        ownerBucket,
        permissions,
        dependencies,
        attachmentFileUrls,
        isComplete: true,
      });
    }

    return undefined;
  }
}
