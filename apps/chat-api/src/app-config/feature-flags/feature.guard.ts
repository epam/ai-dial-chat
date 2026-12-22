import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { SessionUser } from '../../auth/session/session.types';
import { UserRolesService } from '../../auth/user-roles.service';
import type { HttpRequest } from '../../http';
import { buildFeatureEvalContext } from './feature-eval-context';
import { FeatureFlagsService } from './feature-flags.service';
import { FeatureKey } from './feature-key.enum';
import { FORBIDDEN_FEATURE_KEYS_METADATA } from './forbid-feature.decorator';
import { FEATURE_KEY_METADATA } from './require-feature.decorator';

@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly featureFlagsService: FeatureFlagsService,
    private readonly userRoles: UserRolesService,
  ) {}

  async canActivate(executionContext: ExecutionContext): Promise<boolean> {
    const targets = [
      executionContext.getHandler(),
      executionContext.getClass(),
    ];
    /* A handler-level @RequireFeature overrides one set on the controller class. */
    const featureKey = this.reflector.getAllAndOverride<
      FeatureKey | FeatureKey[] | undefined
    >(FEATURE_KEY_METADATA, targets);
    /* @ForbidFeature keys of the handler and the class all apply. */
    const forbiddenKeys = this.reflector.getAllAndMerge<FeatureKey[]>(
      FORBIDDEN_FEATURE_KEYS_METADATA,
      targets.filter((target) => target != null),
    );

    if (!featureKey && !forbiddenKeys?.length) {
      return true;
    }

    const request = executionContext.switchToHttp().getRequest<HttpRequest>();
    const context = buildFeatureEvalContext(
      request.user as SessionUser | undefined,
      this.userRoles,
    );

    for (const key of forbiddenKeys ?? []) {
      if (await this.featureFlagsService.isEnabled(key, context)) {
        throw new ForbiddenException(`Feature "${key}" is enabled`);
      }
    }

    if (!featureKey) {
      return true;
    }
    const featureKeys = Array.isArray(featureKey) ? featureKey : [featureKey];
    for (const key of featureKeys) {
      if (await this.featureFlagsService.isEnabled(key, context)) {
        return true;
      }
    }
    throw new ForbiddenException(
      `Feature "${featureKeys.join('" or "')}" is not enabled`,
    );
  }
}
