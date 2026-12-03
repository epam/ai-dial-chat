import type { SessionUser } from '../../auth/session/session.types';
import type { UserRolesService } from '../../auth/user-roles.service';
import { CHAT_APP_ID } from '../../config/env/app-ids';
import type { AppConfigEvalContext } from '../app-config.types';

/**
 * The context a feature flag is evaluated in for one request. `FeatureGuard`
 * and handlers that check a flag themselves share it, so both always resolve
 * the same value for the same caller.
 */
export const buildFeatureEvalContext = (
  sessionUser: SessionUser | undefined,
  userRoles: UserRolesService,
): AppConfigEvalContext => ({
  appId: CHAT_APP_ID,
  userId: sessionUser?.sub,
  roles: sessionUser ? userRoles.getRoles(sessionUser) : undefined,
});
