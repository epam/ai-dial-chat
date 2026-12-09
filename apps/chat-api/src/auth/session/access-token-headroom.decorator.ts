import { SetMetadata } from '@nestjs/common';

export const REQUIRE_ACCESS_TOKEN_HEADROOM_KEY = 'requireAccessTokenHeadroom';

/**
 * Marks a handler whose cookie session `SessionGuard` refreshes once more than half of
 * the access token's lifetime has passed, instead of only within 60 s of expiry, so a
 * long-running generation it starts begins with nearly a full token lifetime
 * (`generation-credential-freshness`).
 */
export const RequireAccessTokenHeadroom = () =>
  SetMetadata(REQUIRE_ACCESS_TOKEN_HEADROOM_KEY, true);
