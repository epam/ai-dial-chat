import { randomUUID } from 'crypto';
import type { IncomingMessage } from 'http';
import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { decodeJwt } from 'jose';
import type { Client, IdTokenClaims, TokenSet } from 'openid-client';
import {
  describeErrorForLog,
  sanitizeLogText,
} from '../../common/utils/log-safe';
import type { EnvironmentVariables } from '../../config/environment.config';
import { BucketService } from '../bucket/bucket.service';
import { getTransactionCookieName } from '../cookies/cookie-options';
import type { AuthCallbackQueryDto } from '../dto/auth-callback.query.dto';
import { ProviderRegistryService } from '../providers/provider-registry.service';
import {
  AuthProviderId,
  type ProviderConfig,
} from '../providers/provider.types';
import {
  getSessionCookieMaxAge,
  resolveRefreshTokenExpiry,
} from '../session/session-expiration';
import { SessionService } from '../session/session.service';
import {
  getJobTitleClaim,
  getPictureClaim,
  JOB_TITLE_CLAIM,
  parseInlinePicture,
  PICTURE_CLAIM,
  type SessionPayload,
} from '../session/session.types';
import { resolveCallbackUrl } from '../utils/callback-url.util';
import { resolveClaimPath } from '../utils/claims.util';
import {
  buildAuthRedirectUri,
  readPublicBaseUrls,
} from '../utils/public-base-url.util';
import type { AuthTransaction } from './auth-transaction';

/** What the controller hands the callback flow; the service never writes the response. */
export interface AuthCallbackInput {
  providerId: string;
  query: AuthCallbackQueryDto;
  cookies: Record<string, string> | undefined;
  /* Only for `client.callbackParams(request)`. Never written. */
  request: IncomingMessage;
}

/** What the controller turns into the session cookie, the expired transaction cookie and the redirect. */
export interface AuthCallbackResult {
  redirectUrl: string;
  sessionToken: string;
  sessionCookieMaxAge: number;
}

/*
 * Only store a defined allowlist of OIDC claims — never spread all claims,
 * which could include sensitive IdP-specific data (phone, address, etc.).
 */
export const ALLOWED_SESSION_CLAIM_KEYS: ReadonlySet<string> = new Set([
  'sub',
  'email',
  'email_verified',
  'name',
  'given_name',
  'family_name',
  'middle_name',
  'nickname',
  'preferred_username',
  'picture',
  'locale',
  'zoneinfo',
  'job_title',
]);

const IDP_ERROR_CODE_MAX_LENGTH = 64;
/* RFC 6749 error codes are short ASCII tokens such as `access_denied`. */
const IDP_ERROR_CODE_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

/**
 * The 400 message for an IdP `error` callback. Only an `error` that looks
 * like an OAuth error code is echoed; `error_description` and any other
 * IdP-supplied text never reach the response.
 */
export const buildIdpErrorMessage = (error: string): string =>
  IDP_ERROR_CODE_PATTERN.test(error)
    ? `Authentication failed: ${error}`
    : 'Authentication failed';

interface CodeExchange {
  tokenSet: TokenSet;
  claims: IdTokenClaims;
  exchangeStartedAt: number;
  now: number;
}

interface SessionClaims {
  filteredClaims: Record<string, unknown>;
  hasInlinePicture: boolean;
}

interface SessionContents extends SessionClaims {
  accessToken: string;
  bucket: string;
}

/**
 * The OIDC authorization callback: validates the transaction, exchanges the
 * code, builds and encrypts the session. Every response write stays in
 * `AuthController`, after `completeCallback` resolves.
 */
@Injectable()
export class AuthCallbackService {
  private readonly logger = new Logger(AuthCallbackService.name);

  constructor(
    private readonly registry: ProviderRegistryService,
    private readonly session: SessionService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly bucketService: BucketService,
  ) {}

  async completeCallback(
    input: AuthCallbackInput,
  ): Promise<AuthCallbackResult> {
    const { providerId, query } = input;
    this.assertCallbackParams(providerId, query);
    const txData = await this.readTransaction(providerId, query, input.cookies);

    const { client, config: providerConfig } =
      this.registry.getProvider(providerId);
    this.assertIssuer(query, providerConfig);
    const { redirectUri, callbackUrl } = this.resolveRedirects(
      providerId,
      txData,
    );

    const exchange = await this.exchangeCode(
      client,
      redirectUri,
      txData,
      input.request,
    );
    const sessionClaims = await this.buildSessionClaims(
      client,
      providerConfig,
      exchange,
    );
    const accessToken = exchange.tokenSet.access_token ?? '';
    const bucket = await this.resolveBucket(accessToken);
    const payload = this.buildSessionPayload(providerId, exchange, {
      ...sessionClaims,
      accessToken,
      bucket,
    });

    const sessionToken = await this.session.encrypt(payload);
    return {
      redirectUrl: callbackUrl,
      sessionToken,
      sessionCookieMaxAge: getSessionCookieMaxAge(payload),
    };
  }

  private assertCallbackParams(
    providerId: string,
    query: AuthCallbackQueryDto,
  ): void {
    if (query.error) {
      /* Both values are IdP-controlled query text: neutralised before logging. */
      const description =
        query.error_description === undefined
          ? 'no description'
          : sanitizeLogText(query.error_description);
      this.logger.warn(
        `IdP returned error for provider=${providerId}: ${sanitizeLogText(query.error, IDP_ERROR_CODE_MAX_LENGTH)} - ${description}`,
      );
      throw new BadRequestException(buildIdpErrorMessage(query.error));
    }

    if (!query.code || !query.state) {
      throw new BadRequestException(
        'Missing required callback parameters (code, state)',
      );
    }
  }

  private async readTransaction(
    providerId: string,
    query: AuthCallbackQueryDto,
    cookies: Record<string, string> | undefined,
  ): Promise<AuthTransaction> {
    const txToken: string | undefined =
      cookies?.[getTransactionCookieName(this.config)];
    if (!txToken) {
      throw new BadRequestException('Missing transaction cookie');
    }

    let txData: AuthTransaction;
    try {
      const txPayload = await this.session.decrypt(txToken);
      if (
        !Number.isSafeInteger(txPayload.at_exp) ||
        txPayload.at_exp <= Math.floor(Date.now() / 1000)
      ) {
        throw new BadRequestException('Transaction expired');
      }
      txData = JSON.parse(txPayload.at) as AuthTransaction;
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException('Invalid transaction cookie');
    }

    if (txData.state !== query.state) {
      throw new BadRequestException('State mismatch');
    }

    if (txData.providerId !== providerId) {
      throw new BadRequestException('Provider mismatch');
    }

    return txData;
  }

  private assertIssuer(
    query: AuthCallbackQueryDto,
    providerConfig: ProviderConfig,
  ): void {
    /*
     * RFC 9207: if the IdP advertises iss in the callback, it MUST match the
     * configured issuer for this provider. Defends against IdP mix-up attacks.
     */
    if (query.iss && query.iss !== providerConfig.issuer) {
      this.logger.warn(
        `Issuer mismatch on callback: expected ${providerConfig.issuer}, got ${sanitizeLogText(query.iss)}`,
      );
      throw new BadRequestException('Issuer mismatch');
    }
  }

  private resolveRedirects(
    providerId: string,
    txData: AuthTransaction,
  ): { redirectUri: string; callbackUrl: string } {
    const [callbackBase, ...additionalCallbackBases] = readPublicBaseUrls(
      this.config,
    );
    const corsOrigin = this.config.get('CORS_ORIGIN', { infer: true });
    /*
     * The tx cookie is encrypted by this server, so its redirect URI is
     * trusted as is: re-checking it against the current configuration would
     * only fail logins on a pod whose AUTH_ADDITIONAL_CALLBACK_BASE_URLS
     * differs mid-rollout. A transaction that recorded none started on
     * AUTH_CALLBACK_BASE_URL.
     */
    const redirectUri =
      txData.redirectUri ?? buildAuthRedirectUri(callbackBase, providerId);
    const callbackUrl = resolveCallbackUrl(txData.callbackUrl, {
      authCallbackBaseUrl: callbackBase,
      additionalCallbackBaseUrls: additionalCallbackBases,
      corsOrigin,
    });
    return { redirectUri, callbackUrl };
  }

  private async exchangeCode(
    client: Client,
    redirectUri: string,
    txData: AuthTransaction,
    request: IncomingMessage,
  ): Promise<CodeExchange> {
    const exchangeStartedAt = Math.floor(Date.now() / 1000);
    let tokenSet;
    try {
      const params2 = client.callbackParams(request);
      tokenSet = await client.callback(redirectUri, params2, {
        state: txData.state,
        nonce: txData.nonce,
        code_verifier: txData.codeVerifier,
      });
    } catch (err) {
      this.logger.error(`Token exchange failed: ${describeErrorForLog(err)}`);
      throw new BadGatewayException('Token exchange failed');
    }

    const claims = tokenSet.claims();
    const now = Math.floor(Date.now() / 1000);
    return { tokenSet, claims, exchangeStartedAt, now };
  }

  private async buildSessionClaims(
    client: Client,
    providerConfig: ProviderConfig,
    { tokenSet, claims }: CodeExchange,
  ): Promise<SessionClaims> {
    const allClaims = claims as Record<string, unknown>;
    const filteredClaims: Record<string, unknown> = {};
    for (const key of ALLOWED_SESSION_CLAIM_KEYS) {
      if (key in allClaims) filteredClaims[key] = allClaims[key];
    }
    /*
     * An empty, whitespace-only, or non-string job title is unusable: drop
     * the key so the session never stores it (and the Keycloak UserInfo
     * fallback below can still supply a usable value).
     */
    const idTokenJobTitle = getJobTitleClaim(filteredClaims);
    if (idTokenJobTitle === undefined) {
      delete filteredClaims[JOB_TITLE_CLAIM];
    }
    const idTokenPicture = getPictureClaim(filteredClaims);
    if (idTokenPicture === undefined) {
      delete filteredClaims[PICTURE_CLAIM];
    } else {
      filteredClaims[PICTURE_CLAIM] = idTokenPicture;
    }
    /*
     * Roles are typically issued on the access token, not the ID token —
     * decode it (unverified; it came directly from the IdP over TLS, same
     * trust boundary as the ID token) and prefer that as the roles source.
     */
    let accessTokenClaims: Record<string, unknown> = {};
    try {
      accessTokenClaims = tokenSet.access_token
        ? (decodeJwt(tokenSet.access_token) as Record<string, unknown>)
        : {};
    } catch {
      accessTokenClaims = {};
    }

    const rolesClaim = providerConfig.rolesClaim ?? 'roles';
    const rolesClaimValue =
      resolveClaimPath(accessTokenClaims, rolesClaim) ??
      resolveClaimPath(allClaims, rolesClaim);
    if (rolesClaimValue !== undefined) {
      filteredClaims[rolesClaim] = rolesClaimValue;
    }

    /*
     * The legacy Keycloak provider read the profile (job_title, picture) from
     * UserInfo. Some realms expose these there without including them in
     * either token. Copy only these optional claims, only when the ID token
     * lacks them, and only when the profile belongs to the ID-token user.
     * A picture that carries the image itself (`data:` URL) is too large for
     * the cookie: only a flag is stored and `GET /auth/me/picture` re-reads it.
     */
    let hasInlinePicture = false;
    if (
      providerConfig.id === AuthProviderId.Keycloak &&
      (idTokenJobTitle === undefined || idTokenPicture === undefined) &&
      tokenSet.access_token &&
      client.issuer.metadata.userinfo_endpoint
    ) {
      try {
        const userInfo = await client.userinfo(tokenSet.access_token);
        if (userInfo.sub === claims.sub) {
          const jobTitle = idTokenJobTitle ?? getJobTitleClaim(userInfo);
          if (jobTitle) {
            filteredClaims[JOB_TITLE_CLAIM] = jobTitle;
          }
          const picture = idTokenPicture ?? getPictureClaim(userInfo);
          if (picture) {
            filteredClaims[PICTURE_CLAIM] = picture;
          } else {
            hasInlinePicture = parseInlinePicture(userInfo) !== undefined;
          }
        } else {
          this.logger.warn(
            'userinfo: subject mismatch; ignoring job title and picture',
          );
        }
      } catch {
        this.logger.warn(
          'userinfo: lookup failed; continuing without job title and picture',
        );
      }
    }

    return { filteredClaims, hasInlinePicture };
  }

  private async resolveBucket(accessToken: string): Promise<string> {
    let bucket = '';
    try {
      ({ bucket } = await this.bucketService.getUserBucket(accessToken));
    } catch (err) {
      this.logger.warn(
        `Bucket fetch failed during callback — will retry on first authenticated request: ${describeErrorForLog(err)}`,
      );
    }
    return bucket;
  }

  private buildSessionPayload(
    providerId: string,
    { tokenSet, claims, exchangeStartedAt, now }: CodeExchange,
    { filteredClaims, hasInlinePicture, accessToken, bucket }: SessionContents,
  ): SessionPayload {
    const payload: SessionPayload = {
      v: 2,
      sid: randomUUID(),
      providerId,
      sub: claims.sub,
      at: accessToken,
      rt: tokenSet.refresh_token ?? '',
      it: tokenSet.id_token,
      at_exp: tokenSet.expires_at ?? now + 3600,
      session_exp:
        now + this.config.get('AUTH_SESSION_MAX_AGE_SECONDS', { infer: true }),
      rt_exp: resolveRefreshTokenExpiry(
        providerId,
        tokenSet,
        exchangeStartedAt,
      ),
      iat: now,
      csrf: randomUUID(),
      claims: filteredClaims,
      bucket,
      ...(hasInlinePicture ? { pic: true as const } : {}),
    };
    return payload;
  }
}
