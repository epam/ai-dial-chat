import type { components } from '@epam/ai-dial-typescript-sdk';
import { Injectable, Logger } from '@nestjs/common';
import { buildFeatureEvalContext } from '../app-config/feature-flags/feature-eval-context';
import { FeatureFlagsService } from '../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import { AdminRoleService } from '../auth/admin-role.service';
import type { SessionUser } from '../auth/session/session.types';
import { UserRolesService } from '../auth/user-roles.service';
import { getBearerAuthHeaders } from '../common/utils/auth-header';
import {
  dialResourceExists,
  toDialResourceUrl,
} from '../common/utils/dial-resource-transfer';
import { DialClientService } from '../dial/dial-client.service';
import { OrgUnitsService } from '../org-units/org-units.service';
import { UnpublishOutcome } from './dto/unpublish-outcome.enum';
import { PublicationStatus } from './publication.util';
import type { PublishTargetLocation } from './publish-target.util';

/** One `DELETE` publication that was just filed and may be approved in the same call. */
export interface CompleteUnpublicationInput {
  /** The caller; the approver rule needs the roles, `sub`, token and flag context. */
  user: SessionUser;
  /** Plain folder relative to the public bucket the copy is removed from. */
  folderPath: string;
  /** Url of the publication `createPublication` returned, when its body could be read. */
  publicationUrl: string | undefined;
  /** Status of the publication `createPublication` returned; `APPROVED` means Core already approved it. */
  publicationStatus: components['schemas']['PublicationStatus'] | undefined;
  /** The published copy to look for when there is no url; `undefined` for a type with no readable resource. */
  publishedCopy: PublishTargetLocation | undefined;
  /** What is being unpublished, for log lines. */
  context: string;
}

/**
 * Approves an approver's own `DELETE` publication in the same call, so an
 * unpublish by someone who may approve takes effect without the Admin Panel.
 * DIAL Core stays the authority: any failure answers `requested` and the
 * publication stays `PENDING`. Shared by the catalog and conversation
 * unpublish endpoints so they cannot disagree on who may approve.
 */
@Injectable()
export class UnpublishApprovalService {
  private readonly logger = new Logger(UnpublishApprovalService.name);

  constructor(
    private readonly dialClient: DialClientService,
    private readonly adminRoleService: AdminRoleService,
    private readonly orgUnitsService: OrgUnitsService,
    private readonly featureFlags: FeatureFlagsService,
    private readonly userRoles: UserRolesService,
  ) {}

  /**
   * Decides the outcome of an unpublish whose request was just filed. A
   * publication Core already approved is `removed` with no call. Otherwise an
   * approver gets the request approved, or, with no publication body, the
   * published copy is read to see whether it is gone. A non-approver is always
   * `requested`, and never triggers a read: a 404 on their token may mean
   * "cannot see" rather than "gone". Never throws for an approval or existence
   * failure.
   * @param input - the caller, folder, filed publication and published copy
   */
  async completeUnpublication(
    input: CompleteUnpublicationInput,
  ): Promise<UnpublishOutcome> {
    const {
      user,
      folderPath,
      publicationUrl,
      publicationStatus,
      publishedCopy,
      context,
    } = input;
    if (publicationStatus === PublicationStatus.Approved) {
      this.logger.debug(`Core already approved the unpublish of ${context}`);
      return UnpublishOutcome.Removed;
    }
    if (!(await this.canApproveDirectly(user, folderPath))) {
      return UnpublishOutcome.Requested;
    }
    if (publicationUrl == null) {
      return this.readOutcomeFromCopy(user, publishedCopy, context);
    }
    return this.approve(user, publicationUrl, context);
  }

  /**
   * Whether an unpublish from `folderPath` is approved in the same call: the
   * `features.orgUnitsEnabled` flag is on for the caller, the folder lies inside
   * an org unit and DIAL Core's rights make the caller an approver there (Core
   * admin access, or `publications` read and write in the owning unit). The chat
   * administrator role does not count here, so this is the same rule the client
   * applies in `canUnpublishDirectly`; a plain public folder is never direct,
   * and the removal stays a request for the Admin Panel.
   * @param user - the caller
   * @param folderPath - plain folder relative to the public bucket
   */
  private async canApproveDirectly(
    user: SessionUser,
    folderPath: string,
  ): Promise<boolean> {
    if (!(await this.isOrgUnitsEnabled(user))) return false;
    const isInsideOrgUnit = await this.orgUnitsService.isInsideOrgUnit(
      user.sub,
      user.at,
      folderPath,
    );
    if (!isInsideOrgUnit) return false;
    return this.orgUnitsService.canApprovePublications(
      user.sub,
      user.at,
      folderPath,
    );
  }

  /**
   * Whether the caller may approve publications into `folderPath`: the chat
   * admin rule, or, only while `features.orgUnitsEnabled` is on for the caller,
   * Core admin access or the `publications` read and write rights of the org
   * unit owning the folder. Decides who may *ask* to unpublish; whether the
   * request is approved in the same call is `canApproveDirectly`.
   * @param user - the caller
   * @param folderPath - plain folder relative to the public bucket
   */
  async canApprove(user: SessionUser, folderPath: string): Promise<boolean> {
    if (this.adminRoleService.isAdmin(user)) return true;
    if (!(await this.isOrgUnitsEnabled(user))) return false;
    return this.orgUnitsService.canApprovePublications(
      user.sub,
      user.at,
      folderPath,
    );
  }

  /**
   * Whether `features.orgUnitsEnabled` is on for the caller.
   * @param user - the caller
   */
  private isOrgUnitsEnabled(user: SessionUser): Promise<boolean> {
    return this.featureFlags.isEnabled(
      FeatureKey.OrgUnitsEnabled,
      buildFeatureEvalContext(user, this.userRoles),
    );
  }

  /**
   * Approves the filed publication and reports `removed` only when Core answers `APPROVED`.
   * @param user - the caller, whose token approves
   * @param publicationUrl - url of the publication to approve
   * @param context - what is being unpublished, for log lines
   */
  private async approve(
    user: SessionUser,
    publicationUrl: string,
    context: string,
  ): Promise<UnpublishOutcome> {
    try {
      const result = await this.dialClient.client.approvePublication({
        headers: getBearerAuthHeaders(user.at),
        body: { url: publicationUrl },
      });
      if (
        result.response.ok &&
        result.data?.status === PublicationStatus.Approved
      ) {
        this.logger.debug(`Approved the unpublish of ${context}`);
        return UnpublishOutcome.Removed;
      }
      this.logger.warn(
        `Unpublish of ${context} stays requested: approval answered ${result.response.status}` +
          (result.data?.status ? ` with status ${result.data.status}` : ''),
      );
    } catch (err) {
      this.logger.warn(
        `Unpublish of ${context} stays requested: approval failed (${
          err instanceof Error ? err.name : 'unknown error'
        })`,
      );
    }
    return UnpublishOutcome.Requested;
  }

  /** With no publication body nothing says whether Core approved on its own, so an approver's copy is read; a failed read counts as "still there". */
  /**
   * `removed` when the published copy is gone, `requested` when it is still there, unreadable or has no readable type.
   * @param user - the caller, whose token reads
   * @param publishedCopy - the copy to look for, if its type can be read
   * @param context - what is being unpublished, for log lines
   */
  private async readOutcomeFromCopy(
    user: SessionUser,
    publishedCopy: PublishTargetLocation | undefined,
    context: string,
  ): Promise<UnpublishOutcome> {
    if (publishedCopy == null) return UnpublishOutcome.Requested;
    try {
      const exists = await dialResourceExists(
        this.dialClient.client,
        publishedCopy.type,
        publishedCopy.location,
        getBearerAuthHeaders(user.at),
        `unpublish check of ${context}`,
        this.logger,
      );
      return exists ? UnpublishOutcome.Requested : UnpublishOutcome.Removed;
    } catch {
      this.logger.warn(
        `Could not tell whether the published copy of ${context} ("${toDialResourceUrl(
          publishedCopy.type,
          publishedCopy.location,
        )}") is gone; reporting the unpublish as requested`,
      );
      return UnpublishOutcome.Requested;
    }
  }
}
