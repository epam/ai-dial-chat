import type { IncomingHttpHeaders } from 'http';
import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describeErrorForLog } from '../../common/utils/log-safe';
import type { EnvironmentVariables } from '../../config/environment.config';
import {
  AUTH_RESULT_ATTRIBUTE,
  AUTH_REVOCATION_ATTRIBUTE,
  AuthLogoutResult,
  AuthLogoutRevocation,
  authLogout,
} from '../auth-metrics';
import { GenerationCredentialsService } from '../credentials/generation-credentials.service';
import { ProviderRegistryService } from '../providers/provider-registry.service';
import { cookiePrincipalKey } from '../session/principal-key';
import { SessionService } from '../session/session.service';
import type { SessionPayload } from '../session/session.types';
import {
  findPublicBaseUrl,
  listAllowedOrigins,
  parseOrigin,
  readPublicBaseUrls,
  resolvePostLogoutRedirectUri,
} from '../utils/public-base-url.util';
import {
  AuthLogoutOutcome,
  type AuthLogoutRequest,
  type AuthLogoutResponse,
} from './auth-logout.types';

/**
 * The logout flow, in order: the header-auth no-op, the CSRF origin check,
 * clearing the session cookie and ending the session. Each outcome is counted
 * where it happens. `AuthController` passes the cookie clear in and issues
 * every response write.
 */
@Injectable()
export class AuthLogoutService {
  private readonly logger = new Logger(AuthLogoutService.name);

  constructor(
    private readonly registry: ProviderRegistryService,
    private readonly session: SessionService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly credentials: GenerationCredentialsService,
  ) {}

  /**
   * Logs the caller out. A header-authenticated caller gets a no-op; a browser
   * caller passes the origin check (or gets `403`), has its cookie cleared
   * through `clearSessionCookie` and is redirected to the provider's
   * end-session URL or `/`.
   */
  async logout(
    { headers, sessionToken }: AuthLogoutRequest,
    clearSessionCookie: () => void,
  ): Promise<AuthLogoutResponse> {
    /*
     * A header-authenticated caller never had a session created for it — no
     * cookie to clear, no RP-initiated logout flow tied to a stored ID token.
     */
    if (headers['authorization']) {
      authLogout.add(1, {
        [AUTH_RESULT_ATTRIBUTE]: AuthLogoutResult.HeaderNoop,
        [AUTH_REVOCATION_ATTRIBUTE]: AuthLogoutRevocation.NotAttempted,
      });
      return { outcome: AuthLogoutOutcome.HeaderNoop };
    }

    const origin = this.resolveTrustedOrigin(headers);
    // Clear the session cookie unconditionally so even an expired session can log out.
    clearSessionCookie();
    return {
      outcome: AuthLogoutOutcome.Redirect,
      redirectUrl: await this.endSession(sessionToken, origin),
    };
  }

  /**
   * Returns the request's `Origin` (or the origin of its `Referer`) when it is
   * allowed; otherwise counts the rejection and throws `403`. A `Referer`
   * that does not parse as a URL is treated as an untrusted origin.
   */
  private resolveTrustedOrigin(headers: IncomingHttpHeaders): string {
    /*
     * Protect against CSRF logout even though this route is @Public().
     * Native HTML form POSTs always carry an Origin header the browser sets.
     */
    const origin = headers['origin'];
    const referer = headers['referer'];
    const candidate = origin ?? parseOrigin(referer);
    if (
      !candidate ||
      !listAllowedOrigins(
        readPublicBaseUrls(this.config),
        this.config.get('CORS_ORIGIN', { infer: true }),
      ).includes(candidate)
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
   * `cookie_cleared` logout once, also when it throws. Runs only after
   * `logout` cleared the cookie.
   */
  private async endSession(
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
          /* Generations of this session on this instance keep only their start tokens. */
          this.credentials.forget(cookiePrincipalKey(payload.sid));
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
              this.logger.warn(
                `Token revocation failed (non-fatal): ${describeErrorForLog(err)}`,
              );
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
