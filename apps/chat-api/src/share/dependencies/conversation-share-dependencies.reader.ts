import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { handleDialSdkError } from '../../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { encodeDialResourcePath } from '../../common/utils/encode-dial-path';
import { collectConversationDependencies } from '../../conversations/utils/conversation-dependencies.util';
import { resolveConversationLocation } from '../../conversations/utils/conversation.utils';
import {
  assertModelNotHidden,
  getConversationModelId,
} from '../../conversations/utils/hidden-model';
import { DeploymentsService } from '../../deployments/deployments.service';
import { DialClientService } from '../../dial/dial-client.service';
import { isResourceInBucket } from '../../publish/dependencies/publish-dependency.util';
import type { ResourceDependencyDto } from '../../publish/dto/resource-dependency.dto';
import {
  CONVERSATION_RESOURCE_PREFIX,
  collectConversationResourceUrls,
  hasDotPathSegment,
} from '../utils/share-resource.util';

/** What a conversation refers to, as read before its share link is created. */
export interface ConversationShareDependencies {
  /** Bucket that owns the conversation; only resources in it can be granted. */
  ownerBucket: string;
  /** Attachment files in the conversation's own bucket, to grant and list. */
  attachmentFileUrls: string[];
  /** Applications, toolsets and skills it uses, and attachment files in other buckets. */
  dependencies: ResourceDependencyDto[];
}

/** The caller's credentials and session bucket. */
export interface ConversationShareContext {
  /** Caller's bearer token. */
  accessToken: string;
  /** Caller's own bucket, which the hidden-model check resolves the model in. */
  bucket: string;
}

/**
 * Reads the first-level dependencies of a conversation for sharing. Unlike an application, the read is fail-closed:
 * DIAL Core is never asked to share on an incomplete set.
 * This reader and `ApplicationShareDependenciesReader` are the one place where the `.`/`..` path-segment rule is enforced for share urls, because untrusted stored references enter there; every later stage (the existence check, the plan builder, the collector) trusts it.
 */
@Injectable()
export class ConversationShareDependenciesReader {
  private readonly logger = new Logger(
    ConversationShareDependenciesReader.name,
  );

  constructor(
    private readonly dialClient: DialClientService,
    private readonly deploymentsService: DeploymentsService,
  ) {}

  /**
   * @param context - the caller's credentials and session bucket
   * @param conversationUrl - `conversations/{bucket}/{path}` of the shared conversation
   * @throws {ForbiddenException} `code: conversationModelHidden` when the conversation's model is hidden through `HIDDEN_ENTITY_TAGS`
   * @throws {BadGatewayException} When DIAL Core fails the read or returns no conversation
   */
  async read(
    { accessToken, bucket: sessionBucket }: ConversationShareContext,
    conversationUrl: string,
  ): Promise<ConversationShareDependencies> {
    const { bucket: ownerBucket, subPath } = resolveConversationLocation(
      conversationUrl.slice(CONVERSATION_RESOURCE_PREFIX.length),
      sessionBucket,
    );

    let result;
    try {
      result = await this.dialClient.client.getConversation(
        ownerBucket,
        encodeDialResourcePath(subPath),
        { headers: getBearerAuthHeaders(accessToken) },
      );
    } catch (err) {
      return handleDialSdkError(
        err,
        'load conversation resources before sharing',
        this.logger,
      );
    }

    if (result.error != null) {
      return handleDialSdkError(
        result.error,
        'load conversation resources before sharing',
        this.logger,
        result.response,
      );
    }
    if (result.data == null) {
      this.logger.error(
        `DIAL Core returned an empty conversation for resourceUrl=${conversationUrl}`,
      );
      throw new BadGatewayException('DIAL Core returned an empty conversation');
    }

    /* A share link would let every recipient keep using a hidden model (#9183). */
    await assertModelNotHidden(
      this.deploymentsService,
      getConversationModelId(result.data),
      accessToken,
      sessionBucket,
      this.logger,
      `share "${conversationUrl}"`,
    );

    return {
      ownerBucket,
      attachmentFileUrls: collectConversationResourceUrls(result.data).filter(
        (url) =>
          !hasDotPathSegment(url) && isResourceInBucket(url, ownerBucket),
      ),
      dependencies: collectConversationDependencies(
        result.data,
        ownerBucket,
      ).filter(({ id }) => !hasDotPathSegment(id)),
    };
  }
}
