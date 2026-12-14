import type { components } from '@epam/ai-dial-typescript-sdk';
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  handleDialFetchError,
  handleDialSdkError,
  mapDialHttpStatus,
} from '../../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import {
  APPLICATION_RESOURCE_PREFIX,
  parseDialApplicationResource,
} from '../../common/utils/dial-application-resource';
import { encodeDialResourcePath } from '../../common/utils/encode-dial-path';
import {
  describeErrorForLog,
  describeUpstreamErrorBodyForLog,
  redactStackForLog,
} from '../../common/utils/log-safe';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import { EnvironmentVariables } from '../../config/environment.config';
import { resolveConversationLocation } from '../../conversations/utils/conversation.utils';
import {
  assertModelNotHidden,
  getConversationModelId,
} from '../../conversations/utils/hidden-model';
import { DeploymentsService } from '../../deployments/deployments.service';
import { DialClientService } from '../../dial/dial-client.service';
import { isPromptResourceUrl } from '../../prompts/utils/prompt-mapper.util';
import { getResourceBucket } from '../../publish/publish-target.util';
import { SkillsLookupService } from '../../skills/lookup/skills-lookup.service';
import { ToolsetsService } from '../../toolsets/toolsets.service';
import { AcceptInvitationResponseDto } from '../dto/accept-invitation-response.dto';
import { CreateShareLinkDto, ShareAccess } from '../dto/create-share-link.dto';
import { ShareLinkResponseDto } from '../dto/share-link-response.dto';
import { ShareInvitationErrorCode } from '../types/share-invitation-error-code.enum';
import {
  CONVERSATION_RESOURCE_PREFIX,
  FILE_RESOURCE_PREFIX,
  collectApplicationIconResourceUrl,
  collectApplicationPromptResourceUrls,
  collectConversationResourceUrls,
  deriveInvitationExpiry,
  getInvitationRoutePath,
  type InvitationExpiry,
  getSharedConversationTitle,
  isAcceptedUsersLimitError,
  isAlreadyOwnedError,
  toPublicItemId,
  toShareResourceUrl,
} from '../utils/share-resource.util';

type ResourceAccessType = components['schemas']['ResourceAccessType'];

const ACCESS_PERMISSIONS: Record<ShareAccess, ResourceAccessType[]> = {
  [ShareAccess.View]: ['READ'],
  [ShareAccess.Edit]: ['READ', 'WRITE'],
};

/** Creates and consumes share invitations for DIAL Core resources (catalog entities, prompts, or conversations) by proxying DIAL Core's resource-sharing API. */
@Injectable()
export class ShareInvitationService {
  private readonly logger = new Logger(ShareInvitationService.name);
  private readonly appOrigin: string;

  constructor(
    private readonly dialClient: DialClientService,
    private readonly configService: ConfigService<EnvironmentVariables, true>,
    private readonly deploymentsService: DeploymentsService,
    private readonly toolsetsService: ToolsetsService,
    private readonly skillsLookupService: SkillsLookupService,
  ) {
    const callbackBaseUrl = this.configService.get('AUTH_CALLBACK_BASE_URL', {
      infer: true,
    });
    this.appOrigin = new URL(callbackBaseUrl).origin;
  }

  /*
   * DIAL Core's `invitationLink` (e.g. `/v1/invitations/{id}`) is an API
   * path, not a page the SPA can render, and it's host-relative to DIAL
   * Core rather than the frontend's public origin. Only the trailing id
   * segment is reused, to build an absolute frontend URL that lands on the
   * SPA's own accept-invitation route.
   */
  private extractInvitationId(invitationLink: string): string {
    const { pathname } = new URL(invitationLink, this.appOrigin);
    const invitationId = pathname.split('/').filter(Boolean).pop();
    if (!invitationId) {
      throw new BadGatewayException(
        'DIAL Core returned an invalid invitation link',
      );
    }
    return invitationId;
  }

  private buildInvitationUrl(invitationId: string, itemId: string): string {
    return `${this.appOrigin}${getInvitationRoutePath(itemId)}/${invitationId}`;
  }

  /*
   * `shareResource` returns only `{ invitationLink }` — no expiry in the body
   * or headers — while DIAL Core expires the link on a per-role TTL. The
   * invitation's own `expireAt` is the only authoritative value, so it is
   * read with a non-accepting peek (no `accept` param: accepting would accept
   * the sharer's own invitation).
   *
   * Best-effort: the link itself was already created, so any failure here
   * resolves to `undefined` and the caller omits the expiry fields rather than
   * failing the share or showing a guessed number.
   */
  private async peekInvitationExpiry(
    accessToken: string,
    invitationId: string,
  ): Promise<InvitationExpiry | undefined> {
    let result;
    try {
      result = await this.dialClient.client.getInvitation(invitationId, {
        headers: getBearerAuthHeaders(accessToken),
      });
    } catch (err) {
      this.logger.warn(
        `Failed to peek invitation expiry for invitationId=${invitationId}; omitting the expiry`,
        redactStackForLog(err),
      );
      return undefined;
    }

    if (result.error != null || result.data == null) {
      this.logger.warn(
        `DIAL Core returned ${
          result.error != null
            ? `an error (status ${result.response?.status})`
            : 'an empty body'
        } when peeking invitationId=${invitationId}; omitting the expiry`,
      );
      return undefined;
    }

    const expiry = deriveInvitationExpiry(result.data, Date.now());
    if (expiry == null) {
      this.logger.warn(
        `DIAL Core invitation invitationId=${invitationId} has no usable future expireAt; omitting the expiry`,
      );
    }
    return expiry;
  }

  private async getRelatedResourceUrls(
    accessToken: string,
    sessionBucket: string,
    resourceUrl: string,
  ): Promise<string[]> {
    if (resourceUrl.startsWith(CONVERSATION_RESOURCE_PREFIX)) {
      return this.getConversationRelatedResourceUrls(
        accessToken,
        sessionBucket,
        resourceUrl,
      );
    }

    if (resourceUrl.startsWith(APPLICATION_RESOURCE_PREFIX)) {
      return this.getApplicationRelatedResourceUrls(accessToken, resourceUrl);
    }

    return [];
  }

  private async getConversationRelatedResourceUrls(
    accessToken: string,
    sessionBucket: string,
    resourceUrl: string,
  ): Promise<string[]> {
    const conversationPath = resourceUrl.slice(
      CONVERSATION_RESOURCE_PREFIX.length,
    );
    const { bucket, subPath } = resolveConversationLocation(
      conversationPath,
      sessionBucket,
    );

    let result;
    try {
      result = await this.dialClient.client.getConversation(
        bucket,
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
        `DIAL Core returned an empty conversation for resourceUrl=${resourceUrl}`,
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
      `share "${resourceUrl}"`,
    );

    /* See openspec/specs/conversation-share/spec.md — "Related file resources outside the conversation's own bucket are dropped". */
    return collectConversationResourceUrls(result.data).filter(
      (url) => getResourceBucket(url) === bucket,
    );
  }

  /*
   * Loads a quick app and returns the prompt resource urls it references via
   * `application_properties.skills[]` (`type: 'dial-prompt'`), plus its
   * uploaded `files/...` icon, so both are granted alongside the app itself —
   * otherwise the recipient hits "Access denied to the prompt" when they open
   * the shared app ([#8529](https://github.com/epam/ai-dial-chat/issues/8529))
   * and sees no icon ([#9317](https://github.com/epam/ai-dial-chat/issues/9317)). Reuses the same `applications/{bucket}/{path}` →
   * `getCustomApplication` resolution `buildApplicationDetails` uses.
   *
   * Best-effort: the pre-read MUST NOT block sharing the application itself.
   * Before this related-resource lookup existed, an `applications/...` itemId
   * could be shared as long as `shareResource` succeeded — the app itself was
   * never gated on a prior read. Any failure here (network error, upstream
   * error, empty body, malformed `application_properties`) is logged as a
   * warning and degrades to sharing the application alone, so a transient
   * DIAL Core hiccup or token issue on the pre-read never regresses the
   * baseline "share the app" path. The attached prompts are an enhancement
   * on top of that baseline, not a precondition for it.
   *
   * Same cross-bucket rule as conversations: DIAL Core rejects a single share
   * request mixing more than one owning bucket, and the caller cannot grant
   * access to a prompt or icon in another user's private bucket, so a related
   * resource whose bucket is not the app's own is silently dropped rather than
   * failing the whole share. See openspec/specs/conversation-share/spec.md.
   *
   * An application id whose bucket segment is not a bucket name (a raw space,
   * `?` or `#`) is the exception: it fails the share with a 400, because the
   * bucket would reach the SDK as it stands.
   */
  private async getApplicationRelatedResourceUrls(
    accessToken: string,
    resourceUrl: string,
  ): Promise<string[]> {
    const resource = parseDialApplicationResource(resourceUrl);
    if (resource == null) return [];

    let result;
    try {
      result = await this.dialClient.client.getCustomApplication(
        resource.bucket,
        resource.path,
        { headers: getBearerAuthHeaders(accessToken) },
      );
    } catch (err) {
      this.logger.warn(
        `Failed to load application resources before sharing resourceUrl=${resourceUrl}; sharing without related prompts`,
        redactStackForLog(err),
      );
      return [];
    }

    if (result.error != null || result.data == null) {
      this.logger.warn(
        `DIAL Core returned ${
          result.error != null
            ? `an error (status ${result.response?.status})`
            : 'an empty body'
        } for resourceUrl=${resourceUrl}; sharing without related prompts`,
      );
      return [];
    }

    const iconResourceUrl = collectApplicationIconResourceUrl(result.data);
    const relatedResourceUrls = [
      ...collectApplicationPromptResourceUrls(result.data),
      ...(iconResourceUrl != null ? [iconResourceUrl] : []),
    ];

    return relatedResourceUrls.filter((url) => {
      /*
       * `collectApplicationPromptResourceUrls` normalizes each url through
       * `toShareResourceUrl`, so the bucket segment read here is the encoded
       * form (e.g. `My%20Bucket`). `resource.bucket` is the raw bucket
       * segment from the application's itemId, which may itself be encoded or
       * unencoded depending on the caller. Decode both before comparing so a
       * percent-encoded bucket name (S3-style) matches regardless of which
       * side carries the encoding.
       */
      const relatedBucket = safeDecodeURIComponent(getResourceBucket(url));
      const appBucket = safeDecodeURIComponent(resource.bucket);
      return relatedBucket === appBucket;
    });
  }

  /**
   * Creates a share link for a DIAL Core resource (catalog entity, prompt, or conversation).
   *
   * @throws {BadGatewayException} When DIAL Core returns an error response
   * @throws {ServiceUnavailableException} When DIAL Core is unreachable or times out
   */
  async createShareLink(
    accessToken: string,
    bucket: string,
    { itemId, access }: CreateShareLinkDto,
  ): Promise<ShareLinkResponseDto> {
    const resourceUrl = toShareResourceUrl(itemId);
    const permissions = Array.from(
      new Set(access.flatMap((level) => ACCESS_PERMISSIONS[level])),
    );
    const relatedResourceUrls = await this.getRelatedResourceUrls(
      accessToken,
      bucket,
      resourceUrl,
    );
    /*
     * Each related url is normalized through `toShareResourceUrl` for the same
     * reason the primary `itemId` is: a prompt resource url may be stored in
     * `application_properties.skills[].url` in the raw, human-readable form
     * (e.g. `prompts/owner-bucket/My prompt`) that DIAL Core rejects with 400
     * when sent unencoded. `toShareResourceUrl` encodes prompt urls and passes
     * every other kind through unchanged; `encodeDialResourcePath` is
     * idempotent, so already-encoded urls are not double-encoded.
     */
    const requestBody = {
      invitationType: 'LINK' as const,
      resources: [
        resourceUrl,
        ...relatedResourceUrls.map(toShareResourceUrl),
      ].map((url) => ({
        url,
        permissions,
      })),
    };
    this.logger.debug(
      `Requesting share link from DIAL Core: ${JSON.stringify(requestBody)}`,
    );

    let result;
    try {
      result = await this.dialClient.client.shareResource({
        headers: getBearerAuthHeaders(accessToken),
        body: requestBody,
      });
    } catch (err) {
      return handleDialFetchError(err, 'create share link', this.logger, 0);
    }

    if (result.error) {
      return mapDialHttpStatus(
        result.response.status,
        'create share link',
        this.logger,
        result.error,
      );
    }

    this.logger.debug(
      `DIAL Core share link response for itemId=${resourceUrl}: ${JSON.stringify(result.data)}`,
    );

    const invitationLink = result.data?.invitationLink;
    if (invitationLink == null) {
      this.logger.error(
        `DIAL Core returned an empty invitation link for itemId=${resourceUrl}`,
      );
      throw new BadGatewayException(
        'DIAL Core returned an empty invitation link',
      );
    }

    const invitationId = this.extractInvitationId(invitationLink);

    this.logger.debug(`Created share link for itemId=${resourceUrl}`);

    const expiry = await this.peekInvitationExpiry(accessToken, invitationId);

    return {
      url: this.buildInvitationUrl(invitationId, resourceUrl),
      ...expiry,
      access,
    };
  }

  /**
   * Accepts a share invitation via DIAL Core, granting the authenticated
   * user its access level, and returns the shared entity's identifier.
   *
   * @throws {NotFoundException} `code: shareInvitationNotFound` when the invitation expired, was revoked, or never existed
   * @throws {BadRequestException} `code: shareInvitationAcceptedUsersLimitReached` when the share's maximum number of users is reached
   * @throws {BadGatewayException} When DIAL Core returns an error response
   * @throws {ServiceUnavailableException} When DIAL Core is unreachable or times out
   */
  async acceptInvitation(
    accessToken: string,
    invitationId: string,
    userSub: string,
    bucket: string,
  ): Promise<AcceptInvitationResponseDto> {
    this.logger.debug(
      `Peeking invitation from DIAL Core for invitationId=${invitationId}`,
    );

    /*
     * DIAL Core's `?accept=true` performs the accept side effect but returns
     * an empty 200 body rather than the `Invitation` payload its OpenAPI
     * schema declares — confirmed by logging the raw response body, which
     * came back empty. So the shared resource's itemId has to be read from a
     * separate, non-accepting peek call before the accepting call runs.
     */
    let peekResult;
    try {
      peekResult = await this.dialClient.client.getInvitation(invitationId, {
        headers: getBearerAuthHeaders(accessToken),
      });
    } catch (err) {
      return handleDialFetchError(err, 'peek invitation', this.logger, 0);
    }

    if (peekResult.error) {
      if (peekResult.response.status === 404) {
        this.throwInvitationNotFound(invitationId, peekResult.error);
      }
      return mapDialHttpStatus(
        peekResult.response.status,
        'peek invitation',
        this.logger,
        peekResult.error,
      );
    }

    const resources = peekResult.data?.resources ?? [];
    const sharedResource =
      resources.find(
        (r) => r.url != null && !r.url.startsWith(FILE_RESOURCE_PREFIX),
      ) ?? resources[0];
    const itemId = sharedResource?.url;
    if (itemId == null) {
      this.logger.error(
        `DIAL Core returned an invitation with no shared resource for invitationId=${invitationId}`,
      );
      throw new BadGatewayException(
        'DIAL Core returned an invitation with no shared resource',
      );
    }

    this.logger.debug(
      `Accepting invitation from DIAL Core for invitationId=${invitationId}, itemId=${itemId}`,
    );

    let acceptResult;
    try {
      acceptResult = await this.dialClient.client.getInvitation(invitationId, {
        headers: getBearerAuthHeaders(accessToken),
        params: { query: { accept: true } },
      });
    } catch (err) {
      return handleDialFetchError(err, 'accept invitation', this.logger, 0);
    }

    if (
      acceptResult.error &&
      !(
        acceptResult.response.status === 400 &&
        isAlreadyOwnedError(acceptResult.error)
      )
    ) {
      /*
       * The invitation can expire between the peek and the accept, so a 404
       * here means the same as one from the peek.
       */
      if (acceptResult.response.status === 404) {
        this.throwInvitationNotFound(invitationId, acceptResult.error);
      }
      if (
        acceptResult.response.status === 400 &&
        isAcceptedUsersLimitError(acceptResult.error)
      ) {
        this.logger.warn(
          `DIAL Core refused invitationId=${invitationId}: accepted users limit reached`,
        );
        const itemName = getSharedConversationTitle(itemId);
        throw new BadRequestException({
          statusCode: 400,
          error: 'Bad Request',
          code: ShareInvitationErrorCode.AcceptedUsersLimitReached,
          message:
            'The shared resource has already been shared with the maximum number of users',
          ...(itemName != null && { itemName }),
        });
      }
      return mapDialHttpStatus(
        acceptResult.response.status,
        'accept invitation',
        this.logger,
        acceptResult.error,
      );
    }

    this.logger.debug(
      acceptResult.error
        ? `Invitation invitationId=${invitationId} resolves to a resource the user already owns; treating as accepted`
        : `Accepted invitation for invitationId=${invitationId}`,
    );

    /*
     * The deployments/toolsets lists are cached per user for 30s
     * (`DeploymentsService`/`ToolsetsService`). Without invalidating them
     * here, the frontend's post-accept refetch can still serve the
     * pre-share snapshot, so the catalog's details panel silently fails to
     * find the newly shared item.
     */
    await Promise.all([
      this.deploymentsService.invalidateListCache(userSub),
      this.toolsetsService.invalidateListCache(userSub),
    ]);

    const summary = await this.resolveSharedItemSummary(
      itemId,
      accessToken,
      userSub,
      bucket,
      sharedResource?.permissions,
    );

    /*
     * The frontend matches this against its own catalog item ids, which for
     * prompts are the decoded form — see `toPublicItemId`.
     */
    return { itemId: toPublicItemId(itemId), ...summary };
  }

  /**
   * DIAL Core answers 404 for an invitation that expired (it purges it on
   * read), was revoked, or never existed — it does not tell them apart, so
   * neither can the client.
   */
  private throwInvitationNotFound(
    invitationId: string,
    errorBody: unknown,
  ): never {
    this.logger.warn(
      `DIAL Core has no live invitation for invitationId=${invitationId}: ${describeUpstreamErrorBodyForLog(errorBody)}`,
    );
    throw new NotFoundException({
      statusCode: 404,
      error: 'Not Found',
      code: ShareInvitationErrorCode.NotFound,
      message: 'The share link has expired or does not exist',
    });
  }

  /**
   * Resolves the just-accepted item's list-item summary by id, so the
   * frontend can show it immediately instead of depending on a subsequent
   * bulk deployments/toolsets list refresh reflecting the grant — DIAL Core
   * does not guarantee that a `listDeployments`/`getSharedResources` call
   * immediately after an accept already includes the newly shared resource.
   *
   * Best-effort: any failure here (resolution error, or DIAL Core genuinely
   * has no match yet) resolves to an empty object rather than throwing — the
   * invitation was already successfully accepted upstream, so a summary
   * lookup failure must not fail the whole `acceptInvitation` call.
   */
  private async resolveSharedItemSummary(
    itemId: string,
    accessToken: string,
    userSub: string,
    bucket: string,
    grantedPermissions?: ResourceAccessType[],
  ): Promise<
    Pick<
      AcceptInvitationResponseDto,
      'sharedDeployment' | 'sharedToolset' | 'sharedSkill'
    >
  > {
    try {
      if (itemId.startsWith('skills/')) {
        const sharedSkill = await this.skillsLookupService.resolveSkillItem(
          itemId,
          accessToken,
          bucket,
          grantedPermissions,
        );
        return sharedSkill ? { sharedSkill } : {};
      }

      /*
       * A prompt has no deployments/toolsets list entry to summarise — the
       * frontend picks it up from its own prompts refetch instead.
       */
      if (isPromptResourceUrl(itemId)) return {};
      /* Nor does a project: its landing page loads it by id. */
      if (itemId.startsWith('projects/')) return {};

      if (itemId.startsWith('toolsets/')) {
        const sharedToolset = await this.toolsetsService.resolveToolsetItem(
          userSub,
          accessToken,
          itemId,
        );
        return sharedToolset ? { sharedToolset } : {};
      }

      const sharedDeployment =
        await this.deploymentsService.resolveDeploymentItem(
          itemId,
          accessToken,
          bucket,
        );
      if (sharedDeployment) return { sharedDeployment };

      if (!itemId.startsWith('applications/')) {
        const sharedToolset = await this.toolsetsService.resolveToolsetItem(
          userSub,
          accessToken,
          itemId,
        );
        if (sharedToolset) return { sharedToolset };
      }

      return {};
    } catch (err) {
      this.logger.warn(
        `Failed to resolve shared item summary for itemId=${itemId}: ${describeErrorForLog(err)}`,
      );
      return {};
    }
  }

  /**
   * Withdraws one invitation through Core's `DELETE /v1/invitations/{id}`. What was already accepted
   * from it stays shared; only the link stops working. An invitation that is already gone (404) is the
   * state a withdrawal wants, so it is success.
   */
  async withdrawInvitation(
    accessToken: string,
    invitationId: string,
  ): Promise<void> {
    this.logger.debug(`Withdrawing invitation ${invitationId}`);
    try {
      const result = await this.dialClient.client.deleteInvitation(
        invitationId,
        { headers: getBearerAuthHeaders(accessToken) },
      );
      if (result.error && result.response.status !== 404) {
        return mapDialHttpStatus(
          result.response.status,
          `withdraw invitation ${invitationId}`,
          this.logger,
        );
      }
    } catch (err) {
      return handleDialFetchError(
        err,
        `withdraw invitation ${invitationId}`,
        this.logger,
        0,
      );
    }
  }
}
