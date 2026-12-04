import type { IncomingHttpHeaders } from 'http';
import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/environment.config';
import {
  AUTH_RESULT_ATTRIBUTE,
  AUTH_REVOCATION_ATTRIBUTE,
  AuthLogoutResult,
  AuthLogoutRevocation,
  authLogout,
} from '../auth-metrics';
import { ProviderRegistryService } from '../providers/provider-registry.service';
import { SessionService } from '../session/session.service';
import type { SessionPayload } from '../session/session.types';
import {
  findPublicBaseUrl,
  parseOrigin,
  readPublicBaseUrls,
  resolvePostLogoutRedirectUri,
} from '../utils/public-base-url.util';

/**
 * Whether `origin` may trigger a cookie logout: the origin of a public base
 * URL or a `CORS_ORIGIN` entry. `*` and unparseable entries are skipped.
 */
export const isAllowedLogoutOrigin = (
  origin: string,
  publicBaseUrls: string[],
  corsOrigin: string | undefined,
): boolean => {
  const allowed = new Set<string>();
  for (const baseUrl of publicBaseUrls) {
    const baseOrigin = parseOrigin(baseUrl);
    if (baseOrigin) allowed.add(baseOrigin);
  }
  for (const candidate of (corsOrigin ?? '').split(',')) {
    const trimmed = candidate.trim();
    if (trimmed && trimmed !== '*') {
      try {
        allowed.add(new URL(trimmed).origin);
      } catch {
        /* skip unparseable entries */
      }
    }
  }
  return allowed.has(origin);
};

/**
 * The cookie logout flow: the header-auth no-op metric, the CSRF origin check
 * and the end-session flow. `AuthController` clears the session cookie between
 * `resolveTrustedOrigin` and `endSession`, and issues every response write.
 */
@Injectable()
export class AuthLogoutService {
  private readonly logger = new Logger(AuthLogoutService.name);

  constructor(
    private readonly registry: ProviderRegistryService,
    private readonly session: SessionService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Counts a logout from a header-authenticated caller, which has no session to clear. */
  recordHeaderNoop(): void {
    authLogout.add(1, {
      [AUTH_RESULT_ATTRIBUTE]: AuthLogoutResult.HeaderNoop,
      [AUTH_REVOCATION_ATTRIBUTE]: AuthLogoutRevocation.NotAttempted,
    });
  }

  /**
   * Returns the request's `Origin` (or the origin of its `Referer`) when it is
   * allowed; otherwise counts the rejection and throws `403`.
   */
  resolveTrustedOrigin(headers: IncomingHttpHeaders): string {
    /*
     * Protect against CSRF logout even though this route is @Public().
     * Native HTML form POSTs always carry an Origin header the browser sets.
     */
    const origin = headers['origin'];
    const referer = headers['referer'];
    const candidate =
      origin ?? (referer ? new URL(referer as string).origin : undefined);
    if (
      !candidate ||
      !isAllowedLogoutOrigin(
        candidate,
        readPublicBaseUrls(this.config),
        this.config.get('CORS_ORIGIN', { infer: true }),
      )
    ) {
      authLogout.add(1, {
        [AUTH_RESULT_ATTRIBUTE]: AuthLogoutResult.OriginRejected,
        [AUTH_REVOCATION_ATTRIBUTE]: AuthLogoutRevocation.NotAttempted,
      });
      throw new ForbiddenException('Origin check failed');
    }
    return candidate;
  }

  /**
   * Revokes the refresh token (best effort) and returns where to send the
   * browser: the provider's end-session URL, or `/`. Records the
   * `cookie_cleared` logout once, also when it throws.
   */
  async endSession(
    sessionToken: string | undefined,
    origin: string,
  ): Promise<string> {
    let endSessionUrl: string | undefined;
    /*
     * The cookie is already cleared at this point, so the local result is settled; only
     * the best-effort revocation outcome is still open. Recorded in `finally` so an
     * unexpected failure below (an unconfigured provider on a still-valid cookie, say)
     * cannot leave this logout uncounted.
     */
    let revocation = AuthLogoutRevocation.NotAttempted;

    try {
      if (sessionToken) {
        let payload: SessionPayload | undefined;
        try {
          payload = await this.session.decrypt(sessionToken);
        } catch {
          // Expired or tampered cookie — proceed to plain redirect.
        }

        if (payload) {
          const { client, config: providerConfig } = this.registry.getProvider(
            payload.providerId,
          );

          // Best-effort revocation — do not block logout on failure.
          const revocationEndpoint =
            client.issuer.metadata['revocation_endpoint'];
          if (revocationEndpoint && payload.rt) {
            try {
              await client.revoke(payload.rt);
              revocation = AuthLogoutRevocation.Success;
            } catch (err) {
              revocation = AuthLogoutRevocation.Failed;
              this.logger.warn('Token revocation failed (non-fatal)', err);
            }
          }

          const endSession = client.issuer.metadata['end_session_endpoint'];
          if (endSession) {
            const baseUrls = readPublicBaseUrls(this.config);
            endSessionUrl = client.endSessionUrl({
              post_logout_redirect_uri: resolvePostLogoutRedirectUri(
                providerConfig.postLogoutRedirectUri,
                baseUrls[0],
                findPublicBaseUrl(baseUrls, origin),
              ),
              ...(payload.it ? { id_token_hint: payload.it } : {}),
            });
          }
        }
      }

      return endSessionUrl ?? '/';
    } finally {
      authLogout.add(1, {
        [AUTH_RESULT_ATTRIBUTE]: AuthLogoutResult.CookieCleared,
        [AUTH_REVOCATION_ATTRIBUTE]: revocation,
      });
    }
  }
}
