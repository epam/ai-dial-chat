import { createHash, randomUUID } from 'crypto';
import {
  BadRequestException,
  BadGatewayException,
  Controller,
  ForbiddenException,
  Get,
  Logger,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { decodeJwt } from 'jose';
import { generators, type AuthorizationParameters } from 'openid-client';
import { Public } from '../common/decorators/public.decorator';
import type { EnvironmentVariables } from '../config/environment.config';
import {
  ProviderInfoDto,
  UserProfileDto,
} from '../openapi/openapi-response.dto';
import { AdminRoleService } from './admin-role.service';
import {
  AUTH_OUTCOME_ATTRIBUTE,
  AUTH_PROVIDER_ATTRIBUTE,
  AUTH_RESULT_ATTRIBUTE,
  AUTH_REVOCATION_ATTRIBUTE,
  AuthCallbackOutcome,
  AuthLogoutResult,
  AuthLogoutRevocation,
  authCallbackDuration,
  authLoginStarted,
  authLogout,
  classifyCallbackFailure,
  elapsedSeconds,
  resolveAuthProvider,
} from './auth-metrics';
import { AuthSource } from './auth-source.enum';
import { BucketService } from './bucket/bucket.service';
import {
  clearCookieValue,
  getCookieOptions,
  getSessionCookieName,
  getTransactionCookieName,
  readCookieValue,
  setCookieValue,
} from './cookies/cookie-options';
import { AuthCallbackQueryDto } from './dto/auth-callback.query.dto';
import { LoginQueryDto } from './dto/login-query.dto';
import { ProviderIdParamDto } from './dto/provider-id-param.dto';
import { ProviderRegistryService } from './providers/provider-registry.service';
import { AuthProviderId } from './providers/provider.types';
import {
  getSessionCookieMaxAge,
  resolveRefreshTokenExpiry,
} from './session/session-expiration';
import { SessionService } from './session/session.service';
import {
  getJobTitleClaim,
  getPictureClaim,
  InlinePictureType,
  JOB_TITLE_CLAIM,
  parseInlinePicture,
  PICTURE_CLAIM,
  type SessionPayload,
  type SessionUser,
} from './session/session.types';
import { resolveCallbackUrl } from './utils/callback-url.util';
import { resolveClaimPath } from './utils/claims.util';
import {
  buildAuthRedirectUri,
  findPublicBaseUrl,
  listPublicBaseUrls,
  parseOrigin,
  resolvePostLogoutRedirectUri,
} from './utils/public-base-url.util';

/** Same-origin URL `GET /auth/me` advertises as `pictureUrl` for an inline picture. */
const CURRENT_USER_PICTURE_PATH = '/api/v1/auth/me/picture';

/*
 * The picture path is the same for every user and the response is cached for
 * an hour, so a second user signing in on the same browser would get the first
 * user's cached image (#9890). A query keyed to the user gives each one their
 * own cache entry; the handler ignores it and always serves the session's
 * picture.
 */
const getCurrentUserPictureUrl = (user: SessionUser): string => {
  const userKey = createHash('sha256')
    .update(`${user.providerId}:${user.sub}`)
    .digest('base64url')
    .slice(0, 16);
  return `${CURRENT_USER_PICTURE_PATH}?u=${userKey}`;
};

@ApiTags('auth')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  private readonly logger = new Logger(AuthController.name);

  constructor(
    private readonly registry: ProviderRegistryService,
    private readonly session: SessionService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly bucketService: BucketService,
    private readonly adminRoleService: AdminRoleService,
  ) {}

  /** `AUTH_CALLBACK_BASE_URL` first, then `AUTH_ADDITIONAL_CALLBACK_BASE_URLS`. */
  private getPublicBaseUrls(): string[] {
    return listPublicBaseUrls(
      this.config.get('AUTH_CALLBACK_BASE_URL', { infer: true }),
      this.config.get('AUTH_ADDITIONAL_CALLBACK_BASE_URLS', { infer: true }),
    );
  }

  private isOriginAllowed(origin: string): boolean {
    const corsOrigin = this.config.get('CORS_ORIGIN', { infer: true });

    const allowed = new Set<string>();
    for (const baseUrl of this.getPublicBaseUrls()) {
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
  }

  @Get('providers')
  @Public()
  @ApiOperation({ summary: 'List configured identity providers' })
  @ApiResponse({
    status: 200,
    description: 'Array of provider descriptors',
    type: [ProviderInfoDto],
  })
  listProviders() {
    return this.registry.listProviders();
  }

  @Get('login/:providerId')
  @Public()
  @ApiOperation({ summary: 'Start OIDC login flow' })
  @ApiParam({
    name: 'providerId',
    description: 'Configured identity provider ID',
    type: String,
    example: 'local',
  })
  @ApiResponse({ status: 302, description: 'Redirect to identity provider' })
  @ApiResponse({ status: 400, description: 'Unsafe callback URL' })
  @ApiResponse({ status: 404, description: 'Unknown provider' })
  async login(
    @Param() params: ProviderIdParamDto,
    @Query() query: LoginQueryDto,
    @Res() res: Response,
  ): Promise<void> {
    const { client, config: providerConfig } = this.registry.getProvider(
      params.providerId,
    );

    const state = generators.state();
    const nonce = generators.nonce();
    const codeVerifier = generators.codeVerifier();
    const codeChallenge = generators.codeChallenge(codeVerifier);

    const publicBaseUrls = this.getPublicBaseUrls();
    const [callbackBase, ...additionalCallbackBases] = publicBaseUrls;
    const corsOrigin = this.config.get('CORS_ORIGIN', { infer: true });
    const callbackUrl = resolveCallbackUrl(query.callbackUrl, {
      authCallbackBaseUrl: callbackBase,
      additionalCallbackBaseUrls: additionalCallbackBases,
      corsOrigin,
    });
    /*
     * The IdP must return the browser to the host it started on: the `tx`
     * and session cookies are host-only. The validated callbackUrl carries
     * the SPA's own origin; any origin that is not a public base URL (a
     * separately served frontend in CORS_ORIGIN) logs in through
     * AUTH_CALLBACK_BASE_URL.
     */
    const redirectBase =
      findPublicBaseUrl(publicBaseUrls, new URL(callbackUrl).origin) ??
      callbackBase;
    const redirectUri = buildAuthRedirectUri(redirectBase, params.providerId);

    const authorizationParams: AuthorizationParameters = {
      redirect_uri: redirectUri,
      scope: providerConfig.scope,
      state,
      nonce,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      ...(providerConfig.audience ? { audience: providerConfig.audience } : {}),
    };

    const authUrl = client.authorizationUrl(authorizationParams);

    const txPayload = {
      state,
      nonce,
      codeVerifier,
      providerId: params.providerId,
      callbackUrl,
      redirectUri,
    };
    const txToken = await this.session.encrypt({
      v: 2,
      sid: randomUUID(),
      providerId: params.providerId,
      sub: '',
      at: JSON.stringify(txPayload),
      rt: '',
      at_exp: Math.floor(Date.now() / 1000) + 600,
      session_exp: Math.floor(Date.now() / 1000) + 600,
      iat: Math.floor(Date.now() / 1000),
      csrf: randomUUID(),
      claims: {},
      bucket: '',
    });

    res.cookie(getTransactionCookieName(this.config), txToken, {
      ...getCookieOptions(this.config),
      maxAge: 600 * 1000,
    });
    /*
     * Counted only once the redirect is actually issued, so this is "the BFF started a
     * login" and not "someone requested the login route". A request for an unconfigured
     * provider throws out of `getProvider` above and is visible in the HTTP metrics as a
     * 404 instead of inflating this counter.
     */
    authLoginStarted.add(1, {
      [AUTH_PROVIDER_ATTRIBUTE]: resolveAuthProvider(params.providerId),
    });
    res.redirect(authUrl);
  }

  @Get('callback/:providerId')
  @Public()
  @ApiOperation({ summary: 'OIDC authorization callback' })
  @ApiParam({
    name: 'providerId',
    description: 'Configured identity provider ID',
    type: String,
    example: 'local',
  })
  @ApiResponse({ status: 302, description: 'Redirect to app after login' })
  @ApiResponse({
    status: 400,
    description: 'State mismatch or missing tx cookie',
  })
  @ApiResponse({ status: 502, description: 'Token exchange failed' })
  async callback(
    @Param() params: ProviderIdParamDto,
    @Query() query: AuthCallbackQueryDto,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const startedAt = process.hrtime.bigint();
    const provider = resolveAuthProvider(params.providerId);
    let outcome = AuthCallbackOutcome.Success;
    try {
      await this.processCallback(params, query, req, res);
    } catch (err) {
      outcome = classifyCallbackFailure(err);
      throw err;
    } finally {
      authCallbackDuration.record(elapsedSeconds(startedAt), {
        [AUTH_PROVIDER_ATTRIBUTE]: provider,
        [AUTH_OUTCOME_ATTRIBUTE]: outcome,
      });
    }
  }

  /*
   * The measured body of `callback()`. Kept as a separate method so the one terminal
   * duration observation is recorded on every exit path — including the exceptions the
   * validation steps throw — without threading a timer through the flow.
   */
  private async processCallback(
    params: ProviderIdParamDto,
    query: AuthCallbackQueryDto,
    req: Request,
    res: Response,
  ): Promise<void> {
    if (query.error) {
      this.logger.warn(
        `IdP returned error for provider=${params.providerId}: ${query.error} - ${query.error_description ?? 'no description'}`,
      );
      throw new BadRequestException(
        `Authentication failed: ${query.error_description ?? query.error}`,
      );
    }

    if (!query.code || !query.state) {
      throw new BadRequestException(
        'Missing required callback parameters (code, state)',
      );
    }

    const txToken: string | undefined = (
      req.cookies as Record<string, string> | undefined
    )?.[getTransactionCookieName(this.config)];
    if (!txToken) {
      throw new BadRequestException('Missing transaction cookie');
    }

    let txData: {
      state: string;
      nonce: string;
      codeVerifier: string;
      providerId: string;
      callbackUrl: string;
      redirectUri?: string;
    };
    try {
      const txPayload = await this.session.decrypt(txToken);
      if (
        !Number.isSafeInteger(txPayload.at_exp) ||
        txPayload.at_exp <= Math.floor(Date.now() / 1000)
      ) {
        throw new BadRequestException('Transaction expired');
      }
      txData = JSON.parse(txPayload.at) as typeof txData;
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException('Invalid transaction cookie');
    }

    if (txData.state !== query.state) {
      throw new BadRequestException('State mismatch');
    }

    if (txData.providerId !== params.providerId) {
      throw new BadRequestException('Provider mismatch');
    }

    const { client, config: providerConfig } = this.registry.getProvider(
      params.providerId,
    );

    /*
     * RFC 9207: if the IdP advertises iss in the callback, it MUST match the
     * configured issuer for this provider. Defends against IdP mix-up attacks.
     */
    if (query.iss && query.iss !== providerConfig.issuer) {
      this.logger.warn(
        `Issuer mismatch on callback: expected ${providerConfig.issuer}, got ${query.iss}`,
      );
      throw new BadRequestException('Issuer mismatch');
    }

    const [callbackBase, ...additionalCallbackBases] = this.getPublicBaseUrls();
    const corsOrigin = this.config.get('CORS_ORIGIN', { infer: true });
    /*
     * The tx cookie is encrypted by this server, so its redirect URI is
     * trusted as is: re-checking it against the current configuration would
     * only fail logins on a pod whose AUTH_ADDITIONAL_CALLBACK_BASE_URLS
     * differs mid-rollout. A transaction that recorded none started on
     * AUTH_CALLBACK_BASE_URL.
     */
    const redirectUri =
      txData.redirectUri ??
      buildAuthRedirectUri(callbackBase, params.providerId);
    const callbackUrl = resolveCallbackUrl(txData.callbackUrl, {
      authCallbackBaseUrl: callbackBase,
      additionalCallbackBaseUrls: additionalCallbackBases,
      corsOrigin,
    });

    const exchangeStartedAt = Math.floor(Date.now() / 1000);
    let tokenSet;
    try {
      const params2 = client.callbackParams(req);
      tokenSet = await client.callback(redirectUri, params2, {
        state: txData.state,
        nonce: txData.nonce,
        code_verifier: txData.codeVerifier,
      });
    } catch (err) {
      this.logger.error('Token exchange failed', err);
      throw new BadGatewayException('Token exchange failed');
    }

    const claims = tokenSet.claims();
    const now = Math.floor(Date.now() / 1000);

    /*
     * Only store a defined allowlist of OIDC claims — never spread all claims,
     * which could include sensitive IdP-specific data (phone, address, etc.).
     */
    const ALLOWED_CLAIM_KEYS = new Set([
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
    const allClaims = claims as Record<string, unknown>;
    const filteredClaims: Record<string, unknown> = {};
    for (const key of ALLOWED_CLAIM_KEYS) {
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

    const accessToken = tokenSet.access_token ?? '';
    let bucket = '';
    try {
      ({ bucket } = await this.bucketService.getUserBucket(accessToken));
    } catch (err) {
      this.logger.warn(
        'Bucket fetch failed during callback — will retry on first authenticated request',
        err,
      );
    }

    const payload: SessionPayload = {
      v: 2,
      sid: randomUUID(),
      providerId: params.providerId,
      sub: claims.sub,
      at: accessToken,
      rt: tokenSet.refresh_token ?? '',
      it: tokenSet.id_token,
      at_exp: tokenSet.expires_at ?? now + 3600,
      session_exp:
        now + this.config.get('AUTH_SESSION_MAX_AGE_SECONDS', { infer: true }),
      rt_exp: resolveRefreshTokenExpiry(
        params.providerId,
        tokenSet,
        exchangeStartedAt,
      ),
      iat: now,
      csrf: randomUUID(),
      claims: filteredClaims,
      bucket,
      ...(hasInlinePicture ? { pic: true as const } : {}),
    };

    const sessionToken = await this.session.encrypt(payload);
    const cookieName = getSessionCookieName(this.config);
    const cookieMaxAge = getSessionCookieMaxAge(payload);

    setCookieValue(
      res,
      cookieName,
      sessionToken,
      {
        ...getCookieOptions(this.config),
        maxAge: cookieMaxAge,
      },
      req.cookies as Record<string, string> | undefined,
    );
    res.cookie(getTransactionCookieName(this.config), '', {
      ...getCookieOptions(this.config),
      maxAge: 0,
    });

    res.redirect(callbackUrl);
  }

  @Post('logout')
  @Public()
  @ApiOperation({ summary: 'Log out and clear session cookie' })
  @ApiResponse({ status: 302, description: 'Redirect after logout' })
  @ApiResponse({
    status: 200,
    description:
      'No-op success for a header-authenticated caller (no session to clear)',
  })
  async logout(@Req() req: Request, @Res() res: Response): Promise<void> {
    /*
     * A header-authenticated caller never had a session created for it — no
     * cookie to clear, no RP-initiated logout flow tied to a stored ID token.
     * Respond as a plain no-op success rather than the CSRF-protected
     * cookie/redirect flow below, which assumes a browser caller.
     */
    if (req.headers['authorization']) {
      authLogout.add(1, {
        [AUTH_RESULT_ATTRIBUTE]: AuthLogoutResult.HeaderNoop,
        [AUTH_REVOCATION_ATTRIBUTE]: AuthLogoutRevocation.NotAttempted,
      });
      res.status(200).send();
      return;
    }

    /*
     * Protect against CSRF logout even though this route is @Public().
     * Native HTML form POSTs always carry an Origin header the browser sets.
     */
    const origin = req.headers['origin'];
    const referer = req.headers['referer'];
    const candidate =
      origin ?? (referer ? new URL(referer as string).origin : undefined);
    if (!candidate || !this.isOriginAllowed(candidate)) {
      authLogout.add(1, {
        [AUTH_RESULT_ATTRIBUTE]: AuthLogoutResult.OriginRejected,
        [AUTH_REVOCATION_ATTRIBUTE]: AuthLogoutRevocation.NotAttempted,
      });
      throw new ForbiddenException('Origin check failed');
    }

    const cookieName = getSessionCookieName(this.config);
    const requestCookies = req.cookies as Record<string, string> | undefined;

    const sessionToken = readCookieValue(requestCookies, cookieName);

    // Clear the session cookie unconditionally so even an expired session can log out.
    clearCookieValue(
      res,
      cookieName,
      getCookieOptions(this.config),
      requestCookies,
    );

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
            const baseUrls = this.getPublicBaseUrls();
            endSessionUrl = client.endSessionUrl({
              post_logout_redirect_uri: resolvePostLogoutRedirectUri(
                providerConfig.postLogoutRedirectUri,
                baseUrls[0],
                findPublicBaseUrl(baseUrls, candidate),
              ),
              ...(payload.it ? { id_token_hint: payload.it } : {}),
            });
          }
        }
      }

      res.redirect(endSessionUrl ?? '/');
    } finally {
      authLogout.add(1, {
        [AUTH_RESULT_ATTRIBUTE]: AuthLogoutResult.CookieCleared,
        [AUTH_REVOCATION_ATTRIBUTE]: revocation,
      });
    }
  }

  @Get('me')
  @ApiCookieAuth('session')
  @ApiSecurity('bearer')
  @ApiOperation({ summary: 'Get current user profile' })
  @ApiResponse({
    status: 200,
    description: 'Current user profile',
    type: UserProfileDto,
  })
  @ApiResponse({ status: 401, description: 'No valid session' })
  getCurrentUser(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const user = req.user as SessionUser;
    if (req.authSource === AuthSource.Cookie && user.csrf) {
      res.setHeader('X-CSRF-Token', user.csrf);
    }
    const pictureUrl = user.hasInlinePicture
      ? getCurrentUserPictureUrl(user)
      : getPictureClaim(user.claims);
    return {
      sub: user.sub,
      providerId: user.providerId,
      claims: user.claims,
      bucket: user.bucket,
      isAdmin: this.adminRoleService.isAdmin(user),
      ...(pictureUrl ? { pictureUrl } : {}),
    };
  }

  @Get('me/picture')
  @ApiCookieAuth('session')
  @ApiOperation({
    summary: 'Get current user profile picture',
    description:
      'Serves the inline (data: URL) profile picture the identity provider ' +
      'returns from UserInfo. Only advertised through `pictureUrl` on ' +
      '`GET /auth/me` when the session has one.',
  })
  @ApiResponse({
    status: 200,
    description: 'Profile picture bytes',
    content: Object.fromEntries(
      Object.values(InlinePictureType).map((type) => [
        type,
        { schema: { type: 'string', format: 'binary' } },
      ]),
    ),
  })
  @ApiResponse({ status: 401, description: 'No valid session' })
  @ApiResponse({
    status: 404,
    description: 'The session has no inline profile picture',
  })
  @ApiResponse({
    status: 502,
    description: 'The identity provider UserInfo lookup failed',
  })
  async getCurrentUserPicture(@Req() req: Request, @Res() res: Response) {
    const user = req.user as SessionUser;
    if (!user.hasInlinePicture) {
      throw new NotFoundException('No profile picture');
    }
    const { client } = this.registry.getProvider(user.providerId);
    if (!client.issuer.metadata.userinfo_endpoint) {
      throw new NotFoundException('No profile picture');
    }

    let userInfo: Record<string, unknown>;
    try {
      userInfo = await client.userinfo(user.at);
    } catch {
      this.logger.warn('userinfo: picture lookup failed');
      throw new BadGatewayException('Profile picture lookup failed');
    }
    const picture =
      userInfo['sub'] === user.sub ? parseInlinePicture(userInfo) : undefined;
    if (!picture) {
      throw new NotFoundException('No profile picture');
    }

    res.setHeader('Content-Type', picture.contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(picture.data);
  }
}
