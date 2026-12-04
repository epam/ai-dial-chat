import { createHash, randomUUID } from 'crypto';
import {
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
import { AuthCallbackService } from './callback/auth-callback.service';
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
import { SessionService } from './session/session.service';
import {
  getPictureClaim,
  InlinePictureType,
  parseInlinePicture,
  type SessionPayload,
  type SessionUser,
} from './session/session.types';
import { resolveCallbackUrl } from './utils/callback-url.util';
import {
  buildAuthRedirectUri,
  findPublicBaseUrl,
  parseOrigin,
  readPublicBaseUrls,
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
    private readonly adminRoleService: AdminRoleService,
    private readonly callbackService: AuthCallbackService,
  ) {}

  private isOriginAllowed(origin: string): boolean {
    const corsOrigin = this.config.get('CORS_ORIGIN', { infer: true });

    const allowed = new Set<string>();
    for (const baseUrl of readPublicBaseUrls(this.config)) {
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

    const publicBaseUrls = readPublicBaseUrls(this.config);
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
    const cookies = req.cookies as Record<string, string> | undefined;
    const result = await this.callbackService.completeCallback({
      providerId: params.providerId,
      query,
      cookies,
      request: req,
    });

    setCookieValue(
      res,
      getSessionCookieName(this.config),
      result.sessionToken,
      {
        ...getCookieOptions(this.config),
        maxAge: result.sessionCookieMaxAge,
      },
      cookies,
    );
    res.cookie(getTransactionCookieName(this.config), '', {
      ...getCookieOptions(this.config),
      maxAge: 0,
    });

    res.redirect(result.redirectUrl);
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
            const baseUrls = readPublicBaseUrls(this.config);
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
