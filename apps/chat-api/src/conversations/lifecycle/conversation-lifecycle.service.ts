import {
  BadGatewayException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { handleDialSdkError } from '../../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { encodeDialResourcePath } from '../../common/utils/encode-dial-path';
import { generateUUID } from '../../common/utils/generate-uuid';
import {
  describeErrorForLog,
  describeUpstreamFailureForLog,
  redactStackForLog,
} from '../../common/utils/log-safe';
import { DeploymentsService } from '../../deployments/deployments.service';
import { DialClientService } from '../../dial/dial-client.service';
import { ConversationResponseDto } from '../../openapi/openapi-response.dto';
import { ConversationReadStateService } from '../../scheduled-task-unread/conversation-read-state.service';
import { UserConfigService } from '../../user-config/user-config.service';
import { SCHEDULER_SEGMENT } from '../constants/conversation.constants';
import {
  ConditionalUpdateStatus,
  type ConditionalUpdateResult,
} from '../conversation-persistence.port';
import {
  ConversationDeletionFailureDto,
  ConversationDeletionResultDto,
} from '../dto/delete-conversations.dto';
import { DuplicateConversationResponseDto } from '../dto/duplicate-conversation.dto';
import { MessageCustomContentDto } from '../dto/message-custom-content.dto';
import { RenameConversationResponseDto } from '../dto/rename-conversation.dto';
import {
  neutralizeForeignPendingMessages,
  updateConversationUnlessPending,
} from '../generation/background-message';
import { neutralizeForegroundMarkers } from '../generation/foreground-generation';
import { ConversationTitleCacheService } from '../listing/conversation-title-cache.service';
import { ConversationPersistenceService } from '../persistence/conversation-persistence.service';
import { PublishedFolderAttachmentsService } from '../published-folder-attachments.service';
import { ConversationErrorCode } from '../types/conversation-error-code.enum';
import type { MetadataResult } from '../types/conversation.types';
import {
  buildConversationUrl,
  buildNewConversation,
  getConversationTitleFromName,
  getConversationTitleMaxBytes,
  getDeploymentKey,
  isApplicationDeploymentPath,
  prepareEntityName,
  toConversationRequestPath,
} from '../utils/conversation.utils';
import { parseScheduledTaskConversationPath } from '../utils/parse-scheduled-task-conversation-path';

const isHttpLikeError = (e: unknown): e is { status: number } =>
  typeof e === 'object' &&
  e != null &&
  'status' in e &&
  typeof (e as Record<string, unknown>).status === 'number';

@Injectable()
export class ConversationLifecycleService {
  private readonly logger = new Logger(ConversationLifecycleService.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly userConfigService: UserConfigService,
    private readonly persistenceService: ConversationPersistenceService,
    private readonly deploymentsService: DeploymentsService,
    private readonly publishedFolderAttachments: PublishedFolderAttachmentsService,
    private readonly titleCache: ConversationTitleCacheService,
    private readonly conversationReadStateService: ConversationReadStateService,
  ) {}

  async createConversation(
    firstMessage: string,
    token: string,
    bucket: string,
    deploymentId: string,
    customContent?: MessageCustomContentDto,
  ): Promise<ConversationResponseDto> {
    const { fileName: conversationPath, conversation } = buildNewConversation({
      firstMessage,
      deploymentId,
      customContent,
      folderId: bucket,
      toId: (fileName) => `${bucket}/${fileName}`,
    });

    try {
      const encodedConversationPath = encodeDialResourcePath(conversationPath);
      const { data, error, response } =
        await this.dialClient.client.saveConversation(
          bucket,
          encodedConversationPath,
          {
            headers: getBearerAuthHeaders(token),
            body: conversation as never,
          },
        );
      if (error != null || !data) {
        this.logger.error(
          `DIAL Core rejected saveConversation: ${describeUpstreamFailureForLog(error)}`,
        );
        return handleDialSdkError(
          error,
          'conversations.createConversation',
          this.logger,
          response,
        );
      }

      this.titleCache.set(
        token,
        `conversations/${bucket}/${encodedConversationPath}`,
        conversation,
      );
      return { ...data, ...conversation } as ConversationResponseDto;
    } catch (error) {
      this.logger.error(
        `DIAL Core rejected saveConversation: ${describeErrorForLog(error)}`,
        redactStackForLog(error),
      );
      return handleDialSdkError(
        error,
        'conversations.createConversation',
        this.logger,
      );
    }
  }

  async pinConversation(
    conversationId: string,
    isPinned: boolean,
    token: string,
    bucket: string,
  ): Promise<void> {
    return this.userConfigService.updatePin(
      conversationId,
      isPinned,
      token,
      bucket,
    );
  }

  async deleteConversation(
    conversationPath: string,
    token: string,
    bucket: string,
  ): Promise<void> {
    try {
      const { error, response } =
        await this.dialClient.client.deleteConversation(
          bucket,
          toConversationRequestPath(conversationPath),
          { headers: getBearerAuthHeaders(token) },
        );
      if (error != null) {
        this.logger.error(
          `DIAL Core rejected deleteConversation: ${describeUpstreamFailureForLog(error)}`,
        );
        handleDialSdkError(
          error,
          'conversations.deleteConversation',
          this.logger,
          response,
        );
      }
    } catch (error) {
      this.logger.error(
        `DIAL Core rejected deleteConversation: ${describeErrorForLog(error)}`,
        redactStackForLog(error),
      );
      handleDialSdkError(
        error,
        'conversations.deleteConversation',
        this.logger,
      );
    }

    this.titleCache.invalidate(
      token,
      `conversations/${bucket}/${toConversationRequestPath(conversationPath)}`,
    );

    // Remove from pins if present — fire-and-forget, non-fatal
    void this.pinConversation(
      buildConversationUrl(bucket, toConversationRequestPath(conversationPath)),
      false,
      token,
      bucket,
    ).catch((err) =>
      this.logger.error(
        `Failed to clean up pin on delete: ${describeErrorForLog(err)}`,
        redactStackForLog(err),
      ),
    );
  }

  async renameConversation(
    conversationPath: string,
    newTitle: string,
    token: string,
    bucket: string,
  ): Promise<RenameConversationResponseDto> {
    const sanitisedTitle = prepareEntityName(newTitle);
    const shouldKeepRead = await this.isOldChatToKeepRead(
      conversationPath,
      token,
      bucket,
    );

    /*
     * Conditional, so a rename never restores a pending background message over a final
     * answer saved between its read and its write. Without a pending message, persistent
     * conflicts end in the previous last-writer-wins save.
     */
    let isRead = false;
    let result: ConditionalUpdateResult;
    try {
      result = await updateConversationUnlessPending(
        this.persistenceService,
        conversationPath,
        token,
        bucket,
        (stored) => {
          isRead = true;
          return stored
            ? {
                ...stored.conversation,
                name: sanitisedTitle,
                llmNamingDone: true,
              }
            : null;
        },
      );
    } catch (error) {
      if (isRead) throw error;
      this.logger.error(
        `DIAL Core rejected getConversation (rename): ${describeErrorForLog(error)}`,
        redactStackForLog(error),
      );
      throw new NotFoundException('Conversation not found');
    }
    switch (result.status) {
      case ConditionalUpdateStatus.Saved:
        if (shouldKeepRead) {
          await this.keepChatRead(conversationPath, token, bucket);
        }
        return { name: sanitisedTitle };
      case ConditionalUpdateStatus.Skipped:
        throw new NotFoundException('Conversation not found');
      default:
        throw new ServiceUnavailableException(
          'The conversation changed concurrently; retry shortly.',
        );
    }
  }

  /*
   * Saving a rename moves the chat's DIAL Core `updatedAt` past the read-before
   * baseline, which alone would turn a chat the user has long read into an
   * unread one. True only for a regular chat last updated at or before the
   * baseline; a chat already in the viewed ids or already unread needs nothing.
   * Best effort: any failure answers false, so a rename is never blocked.
   */
  private async isOldChatToKeepRead(
    conversationPath: string,
    token: string,
    bucket: string,
  ): Promise<boolean> {
    if (
      parseScheduledTaskConversationPath(
        buildConversationUrl(
          bucket,
          toConversationRequestPath(conversationPath),
        ),
      )
    ) {
      return false;
    }
    try {
      const readBefore = await this.conversationReadStateService.getReadBefore(
        token,
        bucket,
      );
      if (readBefore === null) return false;
      const { data } = await this.dialClient.client.getConversationMetadata(
        bucket,
        toConversationRequestPath(conversationPath),
        { headers: getBearerAuthHeaders(token) },
      );
      const updatedAt = (data as { updatedAt?: unknown } | null)?.updatedAt;
      return typeof updatedAt === 'number' && updatedAt <= readBefore;
    } catch (error) {
      this.logger.warn(
        `Failed to read the read state before rename: ${describeErrorForLog(error)}`,
      );
      return false;
    }
  }

  /*
   * Runs after the rename saved. If a new generation started on this chat since
   * `isOldChatToKeepRead` looked at it, this write adds the chat back to the
   * viewed ids and hides the dot of that answer. The window is the rename's own
   * duration, the cost is one missing dot, and read state is last-writer-wins
   * everywhere else too, so it is accepted instead of paying for a second
   * metadata read on every rename.
   */
  private async keepChatRead(
    conversationPath: string,
    token: string,
    bucket: string,
  ): Promise<void> {
    try {
      await this.conversationReadStateService.addViewed(
        buildConversationUrl(
          bucket,
          toConversationRequestPath(conversationPath),
        ),
        token,
        bucket,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to keep the renamed chat read: ${describeErrorForLog(error)}`,
      );
    }
  }

  /*
   * A copy would hand an operator-hidden model (HIDDEN_ENTITY_TAGS) a fresh
   * conversation (Issue #9183). The check reads the model the conversation
   * uses now: the path keeps the model it was created with, so a chat switched
   * to a hidden model afterwards would slip past a path-based check.
   *
   * A model the caller has no access to (DIAL Core answers 403) is not hidden:
   * the copy is still the caller's to keep, and they pick another model to
   * continue it (Issues #9895, #9893).
   */
  private async assertDuplicateModelVisible(
    conversation: ConversationResponseDto,
    token: string,
    bucket: string,
  ): Promise<void> {
    const modelId = conversation.assistantModelId || conversation.model?.id;
    if (!modelId) return;
    let deployment: Awaited<
      ReturnType<DeploymentsService['resolveDeploymentItem']>
    >;
    try {
      deployment = await this.deploymentsService.resolveDeploymentItem(
        modelId,
        token,
        bucket,
      );
    } catch (error) {
      if (!(error instanceof ForbiddenException)) throw error;
      this.logger.warn(
        `Duplicating a conversation whose model "${modelId}" the caller cannot access`,
      );
      return;
    }
    if (!deployment?.isHidden) return;
    this.logger.warn(
      `Refusing to duplicate a conversation whose model "${modelId}" is hidden`,
    );
    throw new ForbiddenException({
      statusCode: 403,
      error: 'Forbidden',
      code: ConversationErrorCode.DuplicateModelHidden,
      message:
        "The conversation's model is not available for new conversations",
    });
  }

  async duplicateConversation(
    sourcePath: string,
    token: string,
    sessionBucket: string,
  ): Promise<DuplicateConversationResponseDto> {
    const slashIndex = sourcePath.indexOf('/');
    const sourceBucket =
      slashIndex === -1 ? sessionBucket : sourcePath.slice(0, slashIndex);
    const subPath =
      slashIndex === -1 ? sourcePath : sourcePath.slice(slashIndex + 1);

    /*
     * `subPath` is the plain path the front-end sent (decoded once from the
     * listed id), so its segments are used as they are; decoding them again
     * would rewrite a file name that literally contains `%2F` or `%25`.
     */
    const segments = subPath.split('/');
    const decodedFilename = segments.at(-1) ?? subPath;
    const decodedFolderSegments = segments.slice(0, -1);

    /*
     * Read source first so we can use its `name` field (which may have been
     * updated by LLM naming without renaming the storage path).
     */
    const {
      data: sourceData,
      error: readError,
      response: readResponse,
    } = (await this.dialClient.client.getConversation(
      sourceBucket,
      toConversationRequestPath(subPath),
      { headers: getBearerAuthHeaders(token) },
    )) as {
      data?: ConversationResponseDto;
      error?: unknown;
      response: globalThis.Response;
    };
    if (readError != null || !sourceData) {
      this.logger.error(
        `Could not read source conversation for duplicate: ${describeUpstreamFailureForLog(readError)}`,
      );
      return handleDialSdkError(
        readError,
        'conversations.duplicateConversation',
        this.logger,
        readResponse,
      );
    }

    await this.assertDuplicateModelVisible(sourceData, token, sessionBucket);

    /*
     * A conversation published with a folder attachment still points at the
     * author's private folder; the copy must carry the published folder or
     * it cannot be sent to an agent by the user who duplicated it.
     */
    const resolvedSource = await this.publishedFolderAttachments.resolve(
      sourceData,
      sourcePath,
      token,
      sessionBucket,
    );

    /*
     * Prefer the stored `name` field (set by LLM naming) over the path-derived
     * title so that conversations renamed by the model keep that name in the copy.
     */
    const isApplicationDeployment = isApplicationDeploymentPath(
      decodedFolderSegments.join('/'),
    );
    const pathTitle = getConversationTitleFromName(
      decodedFilename,
      isApplicationDeployment,
    );
    const sourceTitle = sourceData.name?.trim() || pathTitle;
    const deploymentKey = getDeploymentKey(
      decodedFilename,
      isApplicationDeployment,
    );
    /*
     * Cut to what the file name leaves, with room for the collision UUID, so
     * the copy of a chat with a long title still fits on DIAL Core's disk.
     */
    const uniqueTitle = prepareEntityName(
      sourceTitle,
      getConversationTitleMaxBytes(deploymentKey),
    );

    const decodedRenamedFilename = `${deploymentKey}__${uniqueTitle}`;
    /*
     * A UUID-suffixed copy left under `.scheduler/{scheduleId}` would be read
     * as a scheduled run, so the reserved prefix is not carried over.
     */
    const destinationFolderSegments =
      decodedFolderSegments[0] === SCHEDULER_SEGMENT &&
      decodedFolderSegments.length > 1
        ? decodedFolderSegments.slice(2)
        : decodedFolderSegments;
    const pathExists = await this.conversationPathExists(
      token,
      sessionBucket,
      [...destinationFolderSegments, decodedRenamedFilename].join('/'),
    );
    const decodedFinalFilename = pathExists
      ? `${decodedRenamedFilename}__${generateUUID()}`
      : decodedRenamedFilename;
    const decodedDestinationSubPath = [
      ...destinationFolderSegments,
      decodedFinalFilename,
    ].join('/');
    const encodedDestinationSubPath = [
      ...destinationFolderSegments.map(encodeURIComponent),
      encodeURIComponent(decodedFinalFilename),
    ].join('/');

    const destinationUrl = buildConversationUrl(
      sessionBucket,
      encodedDestinationSubPath,
    );

    const folderId = destinationFolderSegments.length
      ? `${sessionBucket}/${destinationFolderSegments.join('/')}`
      : sessionBucket;

    const { error: saveError, response: saveResponse } =
      await this.dialClient.client.saveConversation(
        sessionBucket,
        encodedDestinationSubPath,
        {
          headers: getBearerAuthHeaders(token),
          body: {
            ...resolvedSource,
            messages: neutralizeForegroundMarkers(
              neutralizeForeignPendingMessages(resolvedSource.messages),
            ),
            id: `${sessionBucket}/${decodedDestinationSubPath}`,
            folderId,
            name: uniqueTitle,
            updatedAt: Date.now(),
          } as never,
        },
      );
    if (saveError != null) {
      this.logger.error(
        `Could not save duplicated conversation: ${describeUpstreamFailureForLog(saveError)}`,
      );
      return handleDialSdkError(
        saveError,
        'conversations.duplicateConversation',
        this.logger,
        saveResponse,
      );
    }

    this.titleCache.set(token, destinationUrl, {
      name: uniqueTitle,
      llmNamingDone: resolvedSource.llmNamingDone,
    });
    return { newPath: destinationUrl };
  }

  async deleteConversations(
    ids: string[],
    token: string,
    bucket: string,
  ): Promise<ConversationDeletionResultDto> {
    const uniqueIds = [...new Set(ids)];
    const ownedIds: string[] = [];
    const failed: ConversationDeletionFailureDto[] = [];

    for (const id of uniqueIds) {
      if (this.isOwnedBySessionBucket(id, bucket)) {
        ownedIds.push(id);
      } else {
        failed.push({ id, code: 'FORBIDDEN' });
      }
    }

    const prefix = `conversations/${bucket}/`;
    this.logger.debug(
      `deleteConversations: bucket=${bucket} total=${uniqueIds.length} owned=${ownedIds.length}`,
    );

    const pathsForDelete = ownedIds.map((id) => id.slice(prefix.length));

    const results = await Promise.allSettled(
      pathsForDelete.map((path, i) => {
        const encodedPath = encodeDialResourcePath(path);
        this.logger.debug(
          `deleteConversations[${i}]: decodedPath=${path} encodedPath=${encodedPath}`,
        );
        return this.dialClient.client.deleteConversation(bucket, encodedPath, {
          headers: getBearerAuthHeaders(token),
        });
      }),
    );

    let deleted = 0;
    let alreadyAbsent = 0;

    for (const [i, id] of ownedIds.entries()) {
      const result = results[i];

      if (result.status === 'fulfilled') {
        const { error, response } = result.value as {
          error?: unknown;
          response?: Response;
        };
        /*
         * The SDK's `error` is the parsed DIAL Core error body and carries no
         * `status`; the HTTP status lives on `response`. An empty error body
         * also leaves `error` undefined, so `response.ok` decides success.
         */
        const status =
          response?.status ??
          (isHttpLikeError(error) ? error.status : undefined);
        if (error == null && (response?.ok ?? true)) {
          deleted++;
          this.titleCache.invalidate(token, id);
          void this.pinConversation(id, false, token, bucket).catch((err) =>
            this.logger.error(
              `Failed to clean up pin on bulk delete: ${describeErrorForLog(err)}`,
              redactStackForLog(err),
            ),
          );
        } else if (status === 404) {
          alreadyAbsent++;
          this.titleCache.invalidate(token, id);
        } else if (status === 403) {
          failed.push({ id, code: 'FORBIDDEN' });
        } else {
          this.logger.error(
            `deleteConversations[${i}] UPSTREAM_ERROR id=${id} errorStatus=${status ?? 'n/a'} error=${describeUpstreamFailureForLog(error)}`,
          );
          failed.push({ id, code: 'UPSTREAM_ERROR' });
        }
      } else {
        this.logger.error(
          `deleteConversations[${i}] threw unexpectedly id=${id}`,
          redactStackForLog(result.reason),
        );
        failed.push({ id, code: 'UPSTREAM_ERROR' });
      }
    }

    return { requested: uniqueIds.length, deleted, alreadyAbsent, failed };
  }

  async deleteAllConversations(
    token: string,
    bucket: string,
  ): Promise<ConversationDeletionResultDto> {
    const allIds: string[] = [];
    let cursor: string | undefined;

    try {
      do {
        const { data, error } =
          (await this.dialClient.client.getConversationMetadata(bucket, '', {
            headers: getBearerAuthHeaders(token),
            params: {
              query: {
                recursive: true,
                limit: 1000,
                ...(cursor ? { token: cursor } : {}),
              },
            },
          })) as MetadataResult;

        if (error != null || !data) {
          this.logger.error(
            'DIAL Core metadata listing failed during deleteAll',
            redactStackForLog(error),
          );
          throw new BadGatewayException('DIAL Core metadata listing failed');
        }

        for (const item of data?.items ?? []) {
          if (item.nodeType !== 'FOLDER') {
            const id =
              item.url ?? `${item.parentPath ?? ''}/${item.name ?? ''}`;
            allIds.push(id);
          }
        }

        cursor = data?.nextToken ?? undefined;
      } while (cursor != null && cursor !== '');
    } catch (err) {
      if (
        err instanceof BadGatewayException ||
        err instanceof ServiceUnavailableException
      ) {
        throw err;
      }
      this.logger.error(
        'DIAL Core metadata listing threw during deleteAll',
        redactStackForLog(err),
      );
      if (
        err instanceof TypeError ||
        (err instanceof Error &&
          (err.name === 'TimeoutError' ||
            err.message.includes('ECONNREFUSED') ||
            err.message.includes('ENOTFOUND') ||
            err.message.includes('fetch failed')))
      ) {
        throw new ServiceUnavailableException('DIAL Core is unreachable');
      }
      throw new BadGatewayException('DIAL Core metadata listing failed');
    }

    this.logger.debug(
      `deleteAllConversations: listed ${allIds.length} item(s) from bucket=${bucket}`,
    );

    if (allIds.length === 0) {
      return { requested: 0, deleted: 0, alreadyAbsent: 0, failed: [] };
    }

    return this.deleteConversations(allIds, token, bucket);
  }

  private async conversationPathExists(
    token: string,
    bucket: string,
    relativePath: string,
  ): Promise<boolean> {
    try {
      const { data, error, response } =
        (await this.dialClient.client.getConversationMetadata(
          bucket,
          toConversationRequestPath(relativePath),
          { headers: getBearerAuthHeaders(token) },
        )) as {
          data?: unknown;
          error?: unknown;
          response?: globalThis.Response;
        };

      if (error != null) {
        if (response?.status === 404) {
          return false;
        }
        this.logger.warn(
          `Path collision check failed for "${relativePath}"; using UUID suffix: ${describeUpstreamFailureForLog(error)}`,
        );
        return true;
      }

      return data != null;
    } catch (error) {
      this.logger.warn(
        `Path collision check threw for "${relativePath}"; using UUID suffix: ${describeErrorForLog(error)}`,
      );
      return true;
    }
  }

  private isOwnedBySessionBucket(id: string, sessionBucket: string): boolean {
    const prefix = `conversations/${sessionBucket}/`;
    if (!id.startsWith(prefix)) return false;
    const rawPath = id.slice(prefix.length);
    return !rawPath.split('/').some((seg) => seg === '..');
  }
}
