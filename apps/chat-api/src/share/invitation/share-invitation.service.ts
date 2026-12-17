import type { components } from '@epam/ai-dial-typescript-sdk';
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MAX_CALLBACK_URL_LENGTH } from '../../auth/dto/login-query.dto';
import {
  handleDialFetchError,
  mapDialHttpStatus,
} from '../../common/dial/dial-error.mapper';
import { getBearerAuthHeaders } from '../../common/utils/auth-header';
import { APPLICATION_RESOURCE_PREFIX } from '../../common/utils/dial-application-resource';
import {
  describeErrorForLog,
  describeUpstreamErrorBodyForLog,
  redactStackForLog,
} from '../../common/utils/log-safe';
import { safeDecodeURIComponent } from '../../common/utils/uri';
import { EnvironmentVariables } from '../../config/environment.config';
import { DeploymentsService } from '../../deployments/deployments.service';
import { DialClientService } from '../../dial/dial-client.service';
import { isPromptResourceUrl } from '../../prompts/utils/prompt-mapper.util';
import { ResourceDependencyType } from '../../publish/dto/resource-dependency.dto';
import { SkillsLookupService } from '../../skills/lookup/skills-lookup.service';
import { ToolsetsService } from '../../toolsets/toolsets.service';
import { ShareDependencyCollector } from '../dependencies/share-dependency-collector.service';
import type { ShareDependencyPlan } from '../dependencies/share-dependency-plan.util';
import { findRefusedApplication } from '../dependencies/share-dependency-refusal.util';
import { AcceptInvitationResponseDto } from '../dto/accept-invitation-response.dto';
import { CreateShareLinkDto, ShareAccess } from '../dto/create-share-link.dto';
import { createShareDependencyException } from '../dto/share-dependency-error.dto';
import { ShareLinkResponseDto } from '../dto/share-link-response.dto';
import { ShareDependencyErrorCode } from '../types/share-dependency-error-code.enum';
import { ShareInvitationErrorCode } from '../types/share-invitation-error-code.enum';
import {
  deriveInvitationExpiry,
  getInvitationRoutePath,
  type InvitationExpiry,
  getSharedConversationTitle,
  isAcceptedUsersLimitError,
  isAlreadyOwnedError,
  selectSharedResource,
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
    private readonly dependencyCollector: ShareDependencyCollector,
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

  /**
   * The frontend url of an invitation. An application link also names its item (`?item=`), because the invitation then holds the application and its
   * dependency applications and DIAL Core keeps no order; every other kind holds one resource, or lands by priority, so its link stays bare and the title of a conversation stays out of the url.
   * The id is encoded once from its decoded form, and the hint is left out when the link would be longer than a login callback url may be.
   * @param invitationId - id of the DIAL Core invitation
   * @param itemId - DIAL Core resource url of the shared item, in any encoding
   */
  private buildInvitationUrl(invitationId: string, itemId: string): string {
    const invitationUrl = `${this.appOrigin}${getInvitationRoutePath(itemId)}/${invitationId}`;
    if (!itemId.startsWith(APPLICATION_RESOURCE_PREFIX)) return invitationUrl;

    const urlWithItem = `${invitationUrl}?item=${encodeURIComponent(safeDecodeURIComponent(itemId))}`;
    return urlWithItem.length > MAX_CALLBACK_URL_LENGTH
      ? invitationUrl
      : urlWithItem;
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

  /**
   * Asks DIAL Core for one invitation holding the item and the plan's resources.
   * @param accessToken - the sharer's bearer token
   * @param resourceUrl - DIAL Core resource url of the shared item
   * @param permissions - permissions the link grants on the item
   * @param plan - what the link grants besides the item, if the item has dependencies
   * @throws {ServiceUnavailableException} When DIAL Core is unreachable or times out
   */
  private async requestShare(
    accessToken: string,
    resourceUrl: string,
    permissions: ResourceAccessType[],
    plan: ShareDependencyPlan | undefined,
  ) {
    const requestBody = {
      invitationType: 'LINK' as const,
      resources: [
        { url: resourceUrl, permissions },
        ...(plan?.resources ?? []),
      ],
    };
    this.logger.debug(
      `Requesting share link from DIAL Core: ${JSON.stringify(requestBody)}`,
    );
    try {
      return await this.dialClient.client.shareResource({
        headers: getBearerAuthHeaders(accessToken),
        body: requestBody,
      });
    } catch (err) {
      return handleDialFetchError(err, 'create share link', this.logger, 0);
    }
  }

  /**
   * Creates a share link for a DIAL Core resource (catalog entity, prompt, or conversation).
   * An application is shared together with its first-level dependencies in the bucket that owns it (normally the sharer's own), a conversation also with
   * the first-level dependencies of its dependency applications, and the answer lists them.
   * `includeDependencies: false` shares a conversation with its attachment files only, without its agents, toolsets and skills.
   * The item (and a conversation's attachment files) get the permissions of `access`; every dependency gets `READ` only.
   *
   * A dependency application of a conversation that no longer exists, or that DIAL Core refuses over a file its schema names, is left out and reported in `notShared`, together with what only it refers to: after each refusal the request is sent again without the application DIAL Core named,
   * so the number of requests is at most the number of dependency applications plus one.
   *
   * @throws {UnprocessableEntityException} For an application share, `code: shareDependencyNotFound` when a dependency application no longer exists, `shareDependencyRejected` when DIAL Core refuses one of them, and `shareApplicationFileRejected` when it refuses the shared application over a file
   * @throws {ForbiddenException} `code: conversationModelHidden` when the conversation's model is hidden, or when DIAL Core refuses the sharer
   * @throws {BadGatewayException} When DIAL Core returns an error response
   * @throws {ServiceUnavailableException} When DIAL Core is unreachable or times out
   */
  async createShareLink(
    accessToken: string,
    bucket: string,
    { itemId, access, includeDependencies }: CreateShareLinkDto,
    userSub: string,
  ): Promise<ShareLinkResponseDto> {
    const resourceUrl = toShareResourceUrl(itemId);
    const permissions = Array.from(
      new Set(access.flatMap((level) => ACCESS_PERMISSIONS[level])),
    );
    const collection = await this.dependencyCollector.collect(
      { accessToken, userSub, bucket },
      resourceUrl,
      permissions,
      { includeDependencies },
    );
    let plan = collection?.plan;

    const refusedApplicationUrls: string[] = [];
    let result = await this.requestShare(
      accessToken,
      resourceUrl,
      permissions,
      plan,
    );
    for (;;) {
      const refusedApplicationUrl =
        plan != null && result.error && result.response.status === 400
          ? findRefusedApplication(
              result.error,
              plan.shared
                .filter(
                  ({ type }) => type === ResourceDependencyType.Application,
                )
                .map(({ id }) => id),
            )
          : undefined;
      if (
        refusedApplicationUrl == null ||
        refusedApplicationUrls.includes(refusedApplicationUrl) ||
        collection?.withoutApplications == null
      ) {
        break;
      }
      this.logger.warn(
        `DIAL Core refused to share ${resourceUrl} because of the dependency application ${refusedApplicationUrl}; leaving it out and asking again`,
      );
      refusedApplicationUrls.push(refusedApplicationUrl);
      plan = collection.withoutApplications(refusedApplicationUrls);
      result = await this.requestShare(
        accessToken,
        resourceUrl,
        permissions,
        plan,
      );
    }

    if (result.error) {
      if (plan != null && result.response.status === 400) {
        const refusedApplicationUrl = findRefusedApplication(
          result.error,
          plan.shared
            .filter(({ type }) => type === ResourceDependencyType.Application)
            .map(({ id }) => id),
        );
        if (refusedApplicationUrl != null) {
          this.logger.warn(
            `DIAL Core refused to share ${resourceUrl} because of the dependency application ${refusedApplicationUrl}`,
          );
          throw createShareDependencyException(
            ShareDependencyErrorCode.Rejected,
            refusedApplicationUrl,
          );
        }
        if (findRefusedApplication(result.error, [resourceUrl]) != null) {
          this.logger.warn(
            `DIAL Core refused to share ${resourceUrl} because a file its schema names is public or belongs to another user`,
          );
          throw createShareDependencyException(
            ShareDependencyErrorCode.ApplicationFileRejected,
            resourceUrl,
          );
        }
      }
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
      ...(plan != null && {
        dependencies: {
          isComplete: plan.isComplete,
          shared: plan.shared,
          notShared: plan.notShared,
          hasUnexpandedApplications: plan.hasUnexpandedApplications,
        },
      }),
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
    itemIdHint?: string,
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

    const sharedResource = selectSharedResource(
      peekResult.data?.resources ?? [],
      itemIdHint,
    );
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
