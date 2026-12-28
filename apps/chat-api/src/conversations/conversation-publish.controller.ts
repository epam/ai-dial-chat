import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import {
  getUserDisplayName,
  resolveDisplayAuthor,
} from '../common/utils/user-display-name';
import { type HttpRequest } from '../http';
import { PublishRulesGate } from '../publish/publish-rules.gate';
import { ConversationPublishService } from './conversation-publish.service';
import { ConversationAttachmentMissingErrorDto } from './dto/conversation-attachment-missing-error.dto';
import { ConversationModelHiddenErrorDto } from './dto/conversation-model-hidden-error.dto';
import { ConversationPathDto } from './dto/conversation-path.dto';
import { PublishConversationResultDto } from './dto/publish-conversation-result.dto';
import { PublishConversationDto } from './dto/publish-conversation.dto';
import { UnpublishConversationResultDto } from './dto/unpublish-conversation-result.dto';
import { UnpublishConversationDto } from './dto/unpublish-conversation.dto';

/**
 * Publishes conversations to an Organization folder and reads their publish
 * history, both proxied through DIAL Core's Publication API. A sibling of
 * `ConversationController` rather than a merged set of methods on it (kept
 * separate for file-size reasons — see `openspec/changes/archive/2026-07-15-add-conversation-publish/design.md` D1) and a sibling of
 * `apps/chat-api/src/publish/publish.controller.ts` rather than an extension
 * of its `entityType` enum, since conversation paths don't fit that
 * controller's single-URL-segment `entityId` shape.
 */
@ApiTags('conversations')
@Controller({ path: 'conversations', version: '1' })
export class ConversationPublishController {
  constructor(
    private readonly conversationPublishService: ConversationPublishService,
    private readonly publishRulesGate: PublishRulesGate,
  ) {}

  @Post('publish')
  @HttpCode(201)
  @ApiOperation({
    operationId: 'publishConversation',
    summary: 'Publish a conversation to an Organization folder',
    description:
      'Publishes an owned conversation to a folder under the Organization/public bucket by proxying ' +
      "DIAL Core's Publication API (`createPublication`). This endpoint keeps no publish records of " +
      'its own — DIAL Core is the sole source of truth. The conversation title is re-fetched ' +
      'server-side and used as the publication name. The optional `author` sets the publication’s ' +
      "displayed author; when it is omitted or blank the caller's own session display name is used, " +
      'as it always was.',
  })
  @ApiBody({ type: PublishConversationDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 201,
    description: 'Conversation published successfully',
    type: PublishConversationResultDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — invalid path or folderPath',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      "Caller lacks write access to the target folder, sent `rules` while the `features.orgUnitsEnabled` flag is on, or (`code: conversationModelHidden`) the conversation's model is hidden through HIDDEN_ENTITY_TAGS",
    type: ConversationModelHiddenErrorDto,
  })
  @ApiResponse({ status: 404, description: 'Conversation not found' })
  @ApiResponse({
    status: 409,
    description:
      'An answer in the conversation is still being generated in the background; publish after it finishes',
  })
  @ApiResponse({
    status: 413,
    description:
      'The conversation attachments (files plus every file inside attached folders) exceed PUBLISH_ATTACHMENTS_MAX_FILES',
  })
  @ApiResponse({
    status: 422,
    description:
      'A file the conversation attachments reference no longer exists (`code: conversationAttachmentMissing`, `missingFiles` lists the urls); nothing is published',
    type: ConversationAttachmentMissingErrorDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async publish(
    @Req() req: HttpRequest,
    @Query() { path }: ConversationPathDto,
    @Body() { folderPath, author, rules }: PublishConversationDto,
  ): Promise<PublishConversationResultDto> {
    const user = req.user as SessionUser;
    await this.publishRulesGate.assertRulesAllowed(user, rules);
    const { at, bucket, claims } = user;
    return this.conversationPublishService.publish(
      at,
      bucket,
      path,
      folderPath,
      resolveDisplayAuthor(author, claims),
      rules,
    );
  }

  @Post('unpublish')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'unpublishConversation',
    summary:
      'Remove a published conversation from a folder, or request its removal',
    description:
      'Files a removal request for one already-published folder of an owned conversation by proxying ' +
      "DIAL Core's Publication API (`createPublication`) with a single `DELETE`-action resource. " +
      'A caller who may approve publications into the folder (an administrator, or, while org units are ' +
      'enabled, a DIAL Core administrator or the folder’s org-unit approver) has the request approved in ' +
      'the same call, and the response carries `outcome: removed`. **For anyone else, and whenever the ' +
      'approval fails, the removal takes effect only after an administrator approves the request** ' +
      '(`outcome: requested`): until then the published copy stays visible to everyone who could already ' +
      'see it, and the folder continues to appear in the conversation’s publish history. The conversation ' +
      'title is re-fetched server-side and used as the publication name, so the request is legible in the ' +
      'admin queue.',
  })
  @ApiBody({ type: UnpublishConversationDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description:
      'Unpublish done: `outcome` is `removed` when the caller’s request was approved in the same call, or `requested` when it awaits administrator approval',
    type: UnpublishConversationResultDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — invalid path or folderPath',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: 'Caller lacks write access to the target folder',
  })
  @ApiResponse({ status: 404, description: 'Conversation not found' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  unpublish(
    @Req() req: HttpRequest,
    @Query() { path }: ConversationPathDto,
    @Body() { folderPath }: UnpublishConversationDto,
  ): Promise<UnpublishConversationResultDto> {
    const user = req.user as SessionUser;
    return this.conversationPublishService.unpublish(
      user,
      path,
      folderPath,
      getUserDisplayName(user.claims),
    );
  }

  @Get('publish-history')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'getConversationPublishHistory',
    summary: 'Get publish history for a conversation',
    description:
      'Returns every folder this conversation has been published to, most recent first, derived from ' +
      "DIAL Core's Publication API (`getPublications`) — never from chat-api-side storage.",
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Publish history for the conversation',
    type: PublishConversationResultDto,
    isArray: true,
  })
  @ApiResponse({ status: 400, description: 'Validation error — invalid path' })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  getPublishHistory(
    @Req() req: HttpRequest,
    @Query() { path }: ConversationPathDto,
  ): Promise<PublishConversationResultDto[]> {
    const { at, bucket } = req.user as SessionUser;
    return this.conversationPublishService.getPublishHistory(at, bucket, path);
  }
}
