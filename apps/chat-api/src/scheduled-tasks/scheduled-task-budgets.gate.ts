import { ForbiddenException, Injectable } from '@nestjs/common';
import { buildFeatureEvalContext } from '../app-config/feature-flags/feature-eval-context';
import { FeatureFlagsService } from '../app-config/feature-flags/feature-flags.service';
import { FeatureKey } from '../app-config/feature-flags/feature-key.enum';
import type { SessionUser } from '../auth/session/session.types';
import { UserRolesService } from '../auth/user-roles.service';

/**
 * Reads `features.scheduledTaskBudgetsEnabled` for the caller. The flag states that the deployed
 * DIAL Scheduler resolves task budgets, so it decides how a task's budget is stored and whether the
 * per-task budgets routes are open. It sits next to the class-level `ScheduledTasksEnabled` guard,
 * which a handler-level `@RequireFeature` would replace instead of add to.
 */
@Injectable()
export class ScheduledTaskBudgetsGate {
  constructor(
    private readonly featureFlags: FeatureFlagsService,
    private readonly userRoles: UserRolesService,
  ) {}

  /**
   * Whether the scheduled-task budget behaviour is on for the caller.
   * @param user - the session user the request belongs to
   */
  isEnabled(user: SessionUser): Promise<boolean> {
    return this.featureFlags.isEnabled(
      FeatureKey.ScheduledTaskBudgetsEnabled,
      buildFeatureEvalContext(user, this.userRoles),
    );
  }

  /**
   * Refuses a request while the scheduled-task budget behaviour is off.
   * @param user - the session user the request belongs to
   * @throws {ForbiddenException} When `features.scheduledTaskBudgetsEnabled` is off for the caller
   */
  async assertEnabled(user: SessionUser): Promise<void> {
    if (!(await this.isEnabled(user))) {
      throw new ForbiddenException(
        `Feature "${FeatureKey.ScheduledTaskBudgetsEnabled}" is not enabled`,
      );
    }
  }
}
