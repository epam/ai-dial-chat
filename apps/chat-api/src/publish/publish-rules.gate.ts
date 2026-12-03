import { ForbiddenException, Injectable } from '@nestjs/common';
import { buildFeatureEvalContext } from '../app-config/feature-flags/feature-eval-context';
import { FeatureFlagsService } from '../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import type { SessionUser } from '../auth/session/session.types';
import { UserRolesService } from '../auth/user-roles.service';
import type { PublishRuleDto } from './dto/publish-rule.dto';

/**
 * Refuses publication access rules while org units are enabled for the caller.
 * The two are mutually exclusive: DIAL Core stores no rules inside units, and a
 * deployment with org units manages access through unit rights. A body without
 * `rules` never reaches the flag, so it behaves the same in both modes.
 */
@Injectable()
export class PublishRulesGate {
  constructor(
    private readonly featureFlags: FeatureFlagsService,
    private readonly userRoles: UserRolesService,
  ) {}

  /**
   * @throws {ForbiddenException} When `rules` is defined and `features.orgUnitsEnabled` is on for the caller
   */
  async assertRulesAllowed(
    user: SessionUser,
    rules: PublishRuleDto[] | undefined,
  ): Promise<void> {
    if (rules === undefined) return;
    const isOrgUnitsEnabled = await this.featureFlags.isEnabled(
      FeatureKey.OrgUnitsEnabled,
      buildFeatureEvalContext(user, this.userRoles),
    );
    if (isOrgUnitsEnabled) {
      throw new ForbiddenException(
        `Publication access rules are not available while feature "${FeatureKey.OrgUnitsEnabled}" is enabled`,
      );
    }
  }
}
