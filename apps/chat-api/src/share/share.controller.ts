import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { SessionUser } from '../auth/session/session.types';
import { ApiDialCoreErrors } from '../common/dial/api-dial-core-errors.decorator';
import { ConversationModelHiddenErrorDto } from '../conversations/dto/conversation-model-hidden-error.dto';
import { type HttpRequest } from '../http';
import { AcceptInvitationErrorDto } from './dto/accept-invitation-error.dto';
import { AcceptInvitationQueryDto } from './dto/accept-invitation-query.dto';
import { AcceptInvitationResponseDto } from './dto/accept-invitation-response.dto';
import { CreateShareLinkDto } from './dto/create-share-link.dto';
import {
  DiscardSharedCatalogItemDto,
  DiscardSharedCatalogItemResponseDto,
} from './dto/discard-shared-catalog-item.dto';
import { GetInvitationDto } from './dto/get-invitation.dto';
import {
  RevokeSharedAccessDto,
  RevokeSharedAccessResponseDto,
} from './dto/revoke-shared-access.dto';
import { ShareDependencyErrorDto } from './dto/share-dependency-error.dto';
import { ShareLinkResponseDto } from './dto/share-link-response.dto';
import {
  GetShareRecipientsDto,
  ShareRecipientsResponseDto,
} from './dto/share-recipients.dto';
import { ShareService } from './share.service';

/** Controller for creating share links for DIAL Core resources. */
@ApiTags('share')
@Controller({ path: 'share', version: '1' })
export class ShareController {
  constructor(private readonly shareService: ShareService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({
    operationId: 'createShareLink',
    summary: 'Create a share link',
    description:
      'Creates a share link for a DIAL Core resource (catalog entity — agent, ' +
      'application, skill, toolset, or model — conversation, or prompt) by proxying ' +
      "DIAL Core's resource-sharing API. Returns the share URL (with the shared item in its " +
      '`item` query for an application only, and left out when the link would be too long for a login callback), access level, and expiry. For an application or a conversation the invitation ' +
      "also grants the item's first-level dependencies in the caller's own bucket with `READ` only, " +
      'whatever the access level of the item, and the answer lists in ' +
      '`dependencies` what was shared and what was not. A dependency application of a conversation that ' +
      'no longer exists, or that DIAL Core refuses to share, is left out of the link and listed in `notShared` with the reason `unavailable`.',
  })
  @ApiBody({ type: CreateShareLinkDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 201,
    description: 'Share link created successfully',
    type: ShareLinkResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — invalid itemId or access value',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description:
      "No permission to share the resource, or (`code: conversationModelHidden`) the shared conversation's model is hidden through HIDDEN_ENTITY_TAGS",
    type: ConversationModelHiddenErrorDto,
  })
  @ApiResponse({
    status: 422,
    description:
      'Only for an application share: an application blocks the link and `resourceUrl` names it. `code: shareDependencyNotFound` when an application the shared item uses no longer exists, `code: shareDependencyRejected` when DIAL Core refuses to share one of them, `code: shareApplicationFileRejected` when DIAL Core refuses the shared application itself because its schema names a file that is public or belongs to another user.',
    type: ShareDependencyErrorDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  createShareLink(
    @Req() req: HttpRequest,
    @Body() body: CreateShareLinkDto,
  ): Promise<ShareLinkResponseDto> {
    const { at, bucket, sub } = req.user as SessionUser;
    return this.shareService.createShareLink(at, bucket, body, sub);
  }

  @Get('invitations/:invitationId')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'acceptInvitation',
    summary: 'Accept a share invitation',
    description:
      "Accepts a share invitation via DIAL Core, granting the authenticated user the invitation's " +
      "access level, and returns the shared entity's identifier so the frontend can navigate to it. " +
      'When the invitation holds several resources, the optional `itemId` (the `item` of the share link) picks the item to return.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Invitation accepted',
    type: AcceptInvitationResponseDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Validation error — invalid invitationId or itemId — or (`code: shareInvitationAcceptedUsersLimitReached`) the shared resource has already been accepted by its maximum number of users',
    type: AcceptInvitationErrorDto,
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 404,
    description:
      'Invitation not found, expired, or already revoked (`code: shareInvitationNotFound`)',
    type: AcceptInvitationErrorDto,
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  acceptInvitation(
    @Req() req: HttpRequest,
    @Param() { invitationId }: GetInvitationDto,
    @Query() { itemId }: AcceptInvitationQueryDto,
  ): Promise<AcceptInvitationResponseDto> {
    const { at, sub, bucket } = req.user as SessionUser;
    return this.shareService.acceptInvitation(
      at,
      invitationId,
      sub,
      bucket,
      itemId,
    );
  }

  @Delete('invitations/:invitationId')
  @HttpCode(204)
  @ApiOperation({
    operationId: 'deleteInvitation',
    summary: 'Withdraw a share invitation',
    description:
      'Withdraws one invitation the caller created, by proxying DIAL Core ' +
      '(DELETE /v1/invitations/{id}). Access already accepted from it stays; only the link ' +
      'stops working. Withdrawing an invitation that is already gone succeeds. Unlike ' +
      'POST /api/v1/share/revoke, which revokes every share of a resource at once.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({ status: 204, description: 'Invitation withdrawn' })
  @ApiResponse({
    status: 400,
    description: 'Validation error — invalid invitationId',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: 'The invitation is not the caller’s to withdraw',
  })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  async deleteInvitation(
    @Req() req: HttpRequest,
    @Param() { invitationId }: GetInvitationDto,
  ): Promise<void> {
    const { at } = req.user as SessionUser;
    await this.shareService.withdrawInvitation(at, invitationId);
  }

  @Post('discard')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'discardSharedCatalogItem',
    summary: 'Discard a shared catalog resource, conversation, or prompt',
    description:
      "Discards the authenticated user's own access to a shared catalog " +
      'entity (application or toolset), a skill, a conversation, or a ' +
      "prompt, via DIAL Core's discardSharedResources operation. Only " +
      "affects the caller's own access — removing access for everyone " +
      'else is a separate operation.',
  })
  @ApiBody({ type: DiscardSharedCatalogItemDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Resource discarded successfully',
    type: DiscardSharedCatalogItemResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — invalid itemId',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: 'Resource is not shared with the caller',
  })
  @ApiResponse({ status: 404, description: 'Resource does not exist' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  discardSharedCatalogItem(
    @Req() req: HttpRequest,
    @Body() body: DiscardSharedCatalogItemDto,
  ): Promise<DiscardSharedCatalogItemResponseDto> {
    const { at, sub } = req.user as SessionUser;
    return this.shareService.discardShared(body.itemId, at, sub);
  }

  @Get('recipients')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'getShareRecipientsCount',
    summary: 'Count current recipients of an owned resource',
    description:
      "Returns how many users currently hold shared access to a catalog entity (application or toolset), a skill, a conversation, or a prompt the caller owns, via DIAL Core's " +
      'getSharedResources operation. Intended to be called when an owner opens the menu offering "Revoke access", so the count is never stale. ' +
      'Counts accepted invitations only — an issued but unopened share link is not counted.',
  })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Recipient count resolved',
    type: ShareRecipientsResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — invalid itemId',
  })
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
  getShareRecipientsCount(
    @Req() req: HttpRequest,
    @Query() { itemId }: GetShareRecipientsDto,
  ): Promise<ShareRecipientsResponseDto> {
    const { at } = req.user as SessionUser;
    return this.shareService.getRecipientsCount(itemId, at);
  }

  @Post('revoke')
  @HttpCode(200)
  @ApiOperation({
    operationId: 'revokeSharedAccess',
    summary: 'Revoke all shared access to an owned resource',
    description:
      "Revokes every outstanding share grant on a catalog entity (application or toolset), a skill, a conversation, or a prompt the caller owns, via DIAL Core's " +
      'revokeSharedResources operation. Affects all recipients at once — DIAL Core cannot target a single recipient. Discarding only the ' +
      "caller's own access to a resource shared with them is a separate operation.",
  })
  @ApiBody({ type: RevokeSharedAccessDto })
  @ApiDialCoreErrors()
  @ApiResponse({
    status: 200,
    description: 'Shared access revoked successfully',
    type: RevokeSharedAccessResponseDto,
  })
  @ApiResponse({
    status: 400,
    description: 'Validation error — invalid itemId',
  })
  @ApiResponse({
    status: 401,
    description: 'Not authenticated — valid session cookie required',
  })
  @ApiResponse({
    status: 403,
    description: 'Caller does not own the resource',
  })
  @ApiResponse({ status: 404, description: 'Resource does not exist' })
  @ApiResponse({
    status: 502,
    description: 'DIAL Core returned an error response',
  })
  @ApiResponse({
    status: 503,
    description: 'DIAL Core is unavailable or timed out',
  })
  revokeSharedAccess(
    @Req() req: HttpRequest,
    @Body() body: RevokeSharedAccessDto,
  ): Promise<RevokeSharedAccessResponseDto> {
    const { at, sub, bucket } = req.user as SessionUser;
    return this.shareService.revokeShared(body.itemId, at, sub, bucket);
  }
}
