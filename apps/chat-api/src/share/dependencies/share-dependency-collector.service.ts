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

/** What was read for one share, before any application is left out. */
interface CollectedShareDependencies {
  /** Builds the plan without the given applications, from what was already read. Pure: it never asks DIAL Core. */
  buildPlan: (unavailableApplicationUrls: string[]) => ShareDependencyPlan;
  /** Dependency applications read successfully; the existence check does not read them again. */
  confirmedApplicationUrls: string[];
  /** Applications already known to be missing from their own read (`404`). */
  unavailableApplicationUrls: string[];
  /** Whether a missing or refused dependency application is left out of the link (a conversation) instead of failing it (an application). */
  canLeaveOutApplications: boolean;
  /** Whether the dependency applications of the plan are checked for existence; `false` when the plan holds none because they were not asked for. */
  isExistenceChecked: boolean;
}

/** Choices of the sharer that change what is collected. */
export interface ShareDependencyCollectOptions {
  /** Whether a conversation's agents, toolsets and skills are collected with it; defaults to `true` and is ignored for any other item. When `false` its attachment files are still collected. */
  includeDependencies?: boolean;
}

/** The plan of a share link, with a way to rebuild it when DIAL Core refuses a dependency application. */
export interface ShareDependencyCollection {
  plan: ShareDependencyPlan;
  /**
   * Rebuilds the plan from the data already read without the given dependency applications and what only they contributed; reports them as `unavailable`.
   * Applications left out already (missing ones) stay out. Absent for an application share, which a missing or refused dependency application fails.
   * @param applicationUrls - resource urls of the dependency applications DIAL Core refused
   */
  withoutApplications?: (applicationUrls: string[]) => ShareDependencyPlan;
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
   * @param options - what the sharer asked to leave out
   * @returns the plan with a way to rebuild it, or `undefined` when the item's kind has no dependencies in the sharing model
   * @throws {UnprocessableEntityException} `code: shareDependencyNotFound` when a dependency application of an application share no longer exists; a conversation leaves such an application out and reports it
   * @throws {ForbiddenException} `code: conversationModelHidden` when the conversation's model is hidden
   * @throws {BadGatewayException} When the read of a conversation fails, so no incomplete set is ever shared
   */
  async collect(
    context: ShareDependencyCollectorContext,
    itemUrl: string,
    permissions: ShareResourcePermissions,
    options: ShareDependencyCollectOptions = {},
  ): Promise<ShareDependencyCollection | undefined> {
    const collected = await this.read(context, itemUrl, permissions, options);
    if (collected == null) return undefined;

    const {
      buildPlan,
      confirmedApplicationUrls,
      canLeaveOutApplications,
      isExistenceChecked,
    } = collected;
    let unavailableApplicationUrls = collected.unavailableApplicationUrls;
    let plan = buildPlan(unavailableApplicationUrls);
    const missingApplicationUrls = isExistenceChecked
      ? await this.existenceCheck.findMissingApplications(
          context.accessToken,
          plan.shared,
          confirmedApplicationUrls,
        )
      : [];
    if (missingApplicationUrls.length > 0) {
      if (!canLeaveOutApplications) {
        throw createShareDependencyException(
          ShareDependencyErrorCode.NotFound,
          missingApplicationUrls[0],
        );
      }
      for (const url of missingApplicationUrls) {
        this.logger.warn(
          `Leaving the missing dependency application ${url} out of the share link of ${itemUrl}`,
        );
      }
      unavailableApplicationUrls = [
        ...unavailableApplicationUrls,
        ...missingApplicationUrls,
      ];
      plan = buildPlan(unavailableApplicationUrls);
    }

    this.logger.debug(
      `Share dependencies for ${itemUrl}: shared=${plan.shared.length}, notShared=${plan.notShared.length}, isComplete=${plan.isComplete}`,
    );
    const knownUnavailableApplicationUrls = unavailableApplicationUrls;
    return {
      plan,
      ...(canLeaveOutApplications && {
        withoutApplications: (applicationUrls: string[]) =>
          buildPlan([...knownUnavailableApplicationUrls, ...applicationUrls]),
      }),
    };
  }

  /**
   * Reads the item's dependencies with the reader of its kind.
   * @param context - the sharer's credentials and session bucket
   * @param itemUrl - DIAL Core resource url of the shared item
   * @param permissions - permissions the link grants on the item
   * @param options - what the sharer asked to leave out
   * @returns what was read with a builder of its plan, or `undefined` when the item's kind has no dependencies in the sharing model
   */
  private async read(
    context: ShareDependencyCollectorContext,
    itemUrl: string,
    permissions: ShareResourcePermissions,
    options: ShareDependencyCollectOptions,
  ): Promise<CollectedShareDependencies | undefined> {
    const includeDependencies = options.includeDependencies !== false;
    if (itemUrl.startsWith(APPLICATION_RESOURCE_PREFIX)) {
      const { dependencies, iconUrl, isComplete } =
        await this.applicationReader.read(
          { accessToken: context.accessToken, userSub: context.userSub },
          itemUrl,
        );
      const plan = buildShareDependencyPlan({
        itemKind: ShareItemKind.Application,
        itemUrl,
        ownerBucket: getResourceBucket(itemUrl),
        permissions,
        dependencies,
        itemIconUrl: iconUrl,
        isComplete,
      });
      return {
        buildPlan: () => plan,
        confirmedApplicationUrls: [],
        unavailableApplicationUrls: [],
        canLeaveOutApplications: false,
        isExistenceChecked: true,
      };
    }

    if (itemUrl.startsWith(CONVERSATION_RESOURCE_PREFIX)) {
      const {
        ownerBucket,
        attachmentFileUrls,
        dependencies: readDependencies,
      } = await this.conversationReader.read(context, itemUrl);
      const dependencies = includeDependencies
        ? readDependencies
        : readDependencies.filter(
            ({ type }) => type === ResourceDependencyType.File,
          );
      const reads = includeDependencies
        ? await this.readDependencyApplications(
            context,
            dependencies,
            ownerBucket,
          )
        : [];
      const unavailableApplicationUrls = reads
        .filter(({ status }) => status === ApplicationReadStatus.NotFound)
        .map(({ applicationUrl }) => applicationUrl);
      for (const url of unavailableApplicationUrls) {
        this.logger.warn(
          `Leaving the missing dependency application ${url} out of the share link of ${itemUrl}`,
        );
      }
      return {
        buildPlan: (unavailable) => {
          const leftOut = new Set(unavailable.map(toComparableResourceUrl));
          return buildShareDependencyPlan({
            itemKind: ShareItemKind.Conversation,
            itemUrl,
            ownerBucket,
            permissions,
            dependencies,
            attachmentFileUrls,
            agents: reads,
            unavailableApplicationUrls: unavailable,
            isComplete: reads
              .filter(
                ({ applicationUrl }) =>
                  !leftOut.has(toComparableResourceUrl(applicationUrl)),
              )
              .every(({ isComplete }) => isComplete),
          });
        },
        confirmedApplicationUrls: reads
          .filter(({ status }) => status === ApplicationReadStatus.Read)
          .map(({ applicationUrl }) => applicationUrl),
        unavailableApplicationUrls,
        canLeaveOutApplications: true,
        isExistenceChecked: includeDependencies,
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
